"""The bar as the recorded LinuxCNC run turns it, for the film's 3D scenes.

    python3 cut.py <run.csv of run_sim.py --trace> <part.json> <G54 Z> <out dir> <program.ngc>

Moves each tool's outline (from IntuiCAM's plan) along the recorded positions and keeps the
bar's radius over Z every 0.1 s (stock.bin), with the slides, the spindle and the tool at the
same moments (motion.bin, cut.json). At the end the turned shape is compared with the finished
part IntuiCAM planned: a film of a wrong cut stops here.
"""
import json
import sys
from pathlib import Path

import numpy as np

run, part, g54, out = sys.argv[1], json.loads(Path(sys.argv[2]).read_text()), float(sys.argv[3]), Path(sys.argv[4])
STEP, DZ, LIMIT = 0.1, 0.04, 0.02            # s between pictures, mm between radii, mm of error allowed

d = np.genfromtxt(run, delimiter=",", names=True)
t, x, z, tool = d["t_s"], d["x_mm"], d["z_mm"] - g54, d["tool"].astype(int)
finished = part["finished"] or part["profile"]
back, bar = -finished["length"] - 12.0, part["stock_radius"]
zs = np.arange(back, 1.0 + DZ / 2, DZ)
r = np.full(len(zs), bar)

shapes = {}
for op in part["operations"]:
    if op["internal"] or op["tool"] in shapes:
        continue
    p = np.array([(q["z"], q["r"]) for q in op["outline"]])
    p = np.vstack([p, p[:1]])
    grid = np.arange(np.floor(p[:, 0].min() / DZ) * DZ, p[:, 0].max() + DZ, DZ)
    low = np.full(len(grid), np.inf)
    for (z0, r0), (z1, r1) in zip(p[:-1], p[1:]):
        a, b = sorted((z0, z1))
        k = (grid >= a) & (grid <= b)
        if abs(z1 - z0) > 1e-9:
            low[k] = np.minimum(low[k], r0 + (r1 - r0) * (grid[k] - z0) / (z1 - z0))
        elif k.any():
            low[k] = np.minimum(low[k], min(r0, r1))
    ok = np.isfinite(low)
    # the program's point is the corner in front of the nose, the outline's its centre
    shapes[op["tool"]] = (grid[ok], low[ok], op["nose_radius"])

frames, motion, last = [], [], None
picture = 0
for i in range(len(t)):
    here = (x[i], z[i], tool[i])
    if tool[i] in shapes and (last is None or np.hypot(here[0] - last[0], here[1] - last[1]) > 0.02 or here[2] != last[2]):
        g, low, nose = shapes[tool[i]]
        k = np.rint((g + z[i] + nose - zs[0]) / DZ).astype(int)
        ok = (k >= 0) & (k < len(zs))
        if ok.any() and x[i] - 1.0 < bar:
            np.minimum.at(r, k[ok], np.maximum(low[ok] + x[i] + nose, 0.0))
        last = here
    if t[i] >= picture * STEP:
        frames.append(r.copy())
        motion.append((x[i], d["z_mm"][i], tool[i], d["spindle_revs"][i], d["spindle_rpm"][i]))
        picture += 1

o = np.array([(q["z"], q["r"]) for q in finished["outer"]])
inside = (zs > -finished["length"] + 0.3) & (zs < -0.3)
steps = np.abs(np.diff(o[:, 1])) > 0.05
flat = np.ones(len(zs), bool)
for a, b in zip(o[:-1][steps], o[1:][steps]):
    if abs(a[0] - b[0]) < 0.3:
        flat &= np.abs(zs - a[0]) > 0.3
want = np.interp(zs, o[::-1, 0] + 1e-9 * np.arange(len(o)), o[::-1, 1])
err = np.abs(r - want)[inside & flat]
print(f"cut: {len(frames)} pictures of {t[-1]:.1f} s; turned shape within {err.max():.3f} mm of the plan (grid {DZ} mm)")
if err.max() > LIMIT + DZ * 0.6:
    sys.exit(f"the recorded run does not cut the planned part: {err.max():.3f} mm off")

# when each operation cuts: from its first feed to its last, by the line the controller was on
starts = [i + 1 for i, q in enumerate(Path(sys.argv[5]).read_text().splitlines()) if q.startswith("(OP")] + [10**9]
line, feed = d["line"].astype(int), np.isin(d["motion_type"].astype(int), (2, 3))
operations = []
for op, a, b in zip(part["operations"], starts, starts[1:]):
    k = np.flatnonzero((line > a) & (line < b) & feed)
    operations.append({"kind": op["kind"], "from": float(t[k[0]]), "to": float(t[k[-1]])})

np.array(frames, "<f4").tofile(out / "stock.bin")
np.array(motion, "<f4").tofile(out / "motion.bin")
(out / "cut.json").write_text(json.dumps({"step": STEP, "z0": float(zs[0]), "dz": DZ, "bins": len(zs), "frames": len(frames), "g54": g54, "length": finished["length"], "bar": bar, "operations": operations}))
