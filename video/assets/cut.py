"""The bar as the recorded LinuxCNC runs turn it, for the film's 3D scenes.

    python3 cut.py <part.json> <G54 Z> <out dir> <run.csv> <program.ngc> [<run.csv> <program.ngc> ...]

The runs follow one another on the same bar. Moves each tool's outline (from IntuiCAM's plan)
along the recorded positions and keeps the bar's outer and inner radius over Z every 0.02 s
(stock.bin), with the slides, the spindle, the tool and the volume cut away at the same moments
(motion.bin, cut.json). Threads are cut at the recorded spindle angle, so their pitch and how
the passes meet come from the run (threads.bin). At the end the turned shape is compared with
the finished part IntuiCAM planned: a film of a wrong cut stops here.
"""
import json
import sys
from pathlib import Path

import numpy as np

STEP, DZ, TURN = 0.02, 0.04, 72              # s between pictures, mm between radii, angles around a thread
LIMIT = 0.02                                 # mm of error allowed


def tool_shape(op):
    """The tool's edge towards the work: (z about the programmed point, radius about it), one per DZ."""
    p = np.array([(q["z"], q["r"]) for q in op["outline"]])
    p = np.vstack([p, p[:1]])
    pick, empty = (np.maximum, -np.inf) if op["internal"] else (np.minimum, np.inf)
    grid = np.arange(np.floor(p[:, 0].min() / DZ) * DZ, p[:, 0].max() + DZ, DZ)
    edge = np.full(len(grid), empty)
    for (z0, r0), (z1, r1) in zip(p[:-1], p[1:]):
        a, b = sorted((z0, z1))
        k = (grid >= a - 1e-9) & (grid <= b + 1e-9)
        if abs(z1 - z0) > 1e-9:
            edge[k] = pick(edge[k], r0 + (r1 - r0) * (grid[k] - z0) / (z1 - z0))
        elif k.any():
            edge[k] = pick(edge[k], pick(r0, r1))
    ok = np.isfinite(edge)
    # the program's point is the corner in front of the nose, the outline's its centre
    nose = op["nose_radius"]
    return grid[ok] + nose, edge[ok] + (-nose if op["internal"] else nose)


class Bar:
    """The stock: a radius outside and one inside for every Z, and the threads around it."""

    def __init__(self, back, front, radius):
        self.z = np.arange(back, front + DZ / 2, DZ)
        self.outer, self.inner = np.full(len(self.z), radius), np.zeros(len(self.z))
        self.threads = {}

    def _bins(self, grid, z):
        k = np.rint((grid + z - self.z[0]) / DZ).astype(int)
        ok = (k >= 0) & (k < len(self.z))
        return k[ok], ok

    def cut(self, shape, x, z, internal):
        k, ok = self._bins(shape[0], z)
        if internal:
            np.maximum.at(self.inner, k, shape[1][ok] + x)
        else:
            np.minimum.at(self.outer, k, np.maximum(shape[1][ok] + x, 0.0))

    def thread(self, shape, x, z, turns, internal):
        """The tool at one spindle angle: it cuts the part's side that faces it then."""
        if internal not in self.threads:
            self.threads[internal] = np.tile(self.inner if internal else self.outer, (TURN, 1))
        k, ok = self._bins(shape[0], z)
        side = self.threads[internal][int(round(turns * TURN)) % TURN]
        (np.maximum if internal else np.minimum).at(side, k, shape[1][ok] + x)

    def volume(self):
        hollow = np.minimum(self.inner, self.outer)
        v = np.pi * float(np.sum(self.outer ** 2 - hollow ** 2)) * DZ
        for internal, t in self.threads.items():
            base = self.inner if internal else self.outer
            deeper = t ** 2 - base ** 2 if internal else base ** 2 - t ** 2
            v -= np.pi * float(np.sum(np.maximum(deeper, 0.0))) * DZ / TURN
        return v


def replay(bar, trace, g54, operations):
    """Cuts one run; yields (time, radius of the tool, machine Z, tool, revolutions, rpm) every STEP."""
    t, x, z, tool, turns = trace["t_s"], trace["x_mm"], trace["z_mm"] - g54, trace["tool"].astype(int), trace["spindle_revs"]
    ops = {}
    for op in operations:
        ops.setdefault(op["tool"], (tool_shape(op), op["internal"], "hread" in op["kind"]))
    last, picture = None, 0
    front, back, high = bar.z[-1] + 1, bar.z[0], bar.outer.max() + 1
    for i in range(len(t)):
        if t[i] >= picture * STEP:
            yield float(t[i]), float(x[i]), float(trace["z_mm"][i]), int(tool[i]), float(turns[i]), float(trace["spindle_rpm"][i])
            picture += 1
        if tool[i] not in ops:
            continue
        shape, internal, thread = ops[tool[i]]
        if thread:
            # synchronised: the angles passed since the last sample, each at its own place
            if i and turns[i] != turns[i - 1] and x[i] < high and z[i] < front + 6:
                a, b = sorted((turns[i - 1] * TURN, turns[i] * TURN))
                for n in range(int(np.ceil(a)), int(np.floor(b)) + 1):
                    k = (n / TURN - turns[i - 1]) / (turns[i] - turns[i - 1])
                    px, pz = x[i - 1] + (x[i] - x[i - 1]) * k, z[i - 1] + (z[i] - z[i - 1]) * k
                    bar.thread(shape, px, pz, n / TURN, internal)
        elif last is None or np.hypot(x[i] - last[0], z[i] - last[1]) > 0.02 or tool[i] != last[2]:
            if x[i] - 1.0 < high and z[i] + shape[0].min() < front:
                bar.cut(shape, x[i], z[i], internal)
            last = (x[i], z[i], tool[i])


def error(bar, finished, zones):
    """Largest distance (mm) between the turned and the planned shape, away from steep steps, and its Z.

    zones: (z0, z1, r0, r1) of the threads, drawn as cylinders in the model and turned to another size."""
    z, worst = bar.z, (0.0, 0.0)
    for name, have in (("outer", bar.outer), ("inner", bar.inner)):
        o = np.array([(q["z"], q["r"]) for q in finished.get(name) or []])
        if not len(o):
            continue
        o = o[np.argsort(-o[:, 0], kind="stable")] if o[0, 0] < o[-1, 0] else o
        flat = (z > -finished["length"] + 0.3) & (z < -0.3)
        for a, b in zip(o[:-1], o[1:]):
            if abs(a[1] - b[1]) > 0.05 and abs(a[0] - b[0]) < 0.3:
                flat &= np.abs(z - a[0]) > 0.3
        want = np.interp(z, o[::-1, 0] + 1e-9 * np.arange(len(o)), o[::-1, 1])
        for z0, z1, r0, r1 in zones:
            flat &= ~((z > z0 - 0.1) & (z < z1 + 0.1) & (want > r0) & (want < r1))
        off = np.where(flat, np.abs(have - want), 0.0)
        if off.max() > worst[0]:
            worst = float(off.max()), float(z[off.argmax()])
    return worst


def main():
    part, g54, out, runs = json.loads(Path(sys.argv[1]).read_text()), float(sys.argv[2]), Path(sys.argv[3]), sys.argv[4:]
    finished = part["finished"] or part["profile"]
    bar = Bar(-finished["length"] - 12.0, 1.0, part["stock_radius"])
    outer, inner, motion, operations, threads = [], [], [], [], {False: [], True: []}
    start, turns0, full = 0.0, 0.0, bar.volume()
    # IntuiCAM counts a drill, on the axis, as an outside tool; what it cuts is the bore
    todo = [{**o, "internal": o["internal"] or "rill" in o["kind"]} for o in part["operations"]]
    for csv, ngc in zip(runs[::2], runs[1::2]):
        d = np.genfromtxt(csv, delimiter=",", names=True)
        lines = Path(ngc).read_text().splitlines()
        heads = [i + 1 for i, q in enumerate(lines) if q.startswith("(OP")]
        mine, todo = todo[:len(heads)], todo[len(heads):]
        first = len(motion)
        for t, x, z, tool, turns, rpm in replay(bar, d, g54, mine):
            outer.append(bar.outer.astype("<f4"))
            inner.append(bar.inner.astype("<f4"))
            for inside, a in bar.threads.items():
                if not threads[inside] or not np.array_equal(threads[inside][-1][1], a):
                    threads[inside].append((len(motion), a.astype("<f4")))
            motion.append((x, z, tool, turns0 + turns, rpm, bar.volume()))
        # when each operation cuts: from its first feed to its last, by the line the controller was on
        line, feed = d["line"].astype(int), np.isin(d["motion_type"].astype(int), (2, 3))
        for op, a, b in zip(mine, heads, heads[1:] + [10**9]):
            k = np.flatnonzero((line > a) & (line < b) & feed)
            operations.append({"kind": op["kind"], "tool": op["tool"], "internal": op["internal"],
                               "from": first * STEP + float(d["t_s"][k[0]]), "to": first * STEP + float(d["t_s"][k[-1]])})
        turns0 += float(d["spindle_revs"][-1])
    if todo:
        sys.exit(f"operations without a program: {[o['kind'] for o in todo]}")

    err, where = error(bar, finished, part.get("thread_zones", []))
    print(f"cut: {len(motion)} pictures of {len(motion) * STEP:.1f} s; turned shape within {err:.3f} mm of the plan at z {where:.1f} (grid {DZ} mm); {full - bar.volume():.0f} mm3 of chips")
    if err > LIMIT + DZ * 0.6:
        sys.exit(f"the recorded run does not cut the planned part: {err:.3f} mm off at z {where:.2f}")

    np.concatenate([np.array(outer, "<f4"), np.array(inner, "<f4")]).tofile(out / "stock.bin")
    np.array(motion, "<f4").tofile(out / "motion.bin")
    # a thread is stored where it is cut only, every time it changed
    info, chunks, at = [], [], 0
    for inside, shots in threads.items():
        if not shots:
            continue
        plain = bar.inner if inside else bar.outer
        k = np.flatnonzero(np.abs(shots[-1][1] - plain).max(0) > 0.005)
        a, b = int(k[0]), int(k[-1]) + 1
        block = np.array([s[1][:, a:b] for s in shots], "<f4")
        info.append({"internal": inside, "first": a, "bins": b - a, "frames": [s[0] for s in shots], "start": at})
        chunks.append(block.ravel())
        at += block.size
    (np.concatenate(chunks) if chunks else np.zeros(0, "<f4")).tofile(out / "threads.bin")
    (out / "cut.json").write_text(json.dumps({
        "step": STEP, "z0": float(bar.z[0]), "dz": DZ, "bins": len(bar.z), "frames": len(motion), "g54": g54,
        "length": finished["length"], "bar": part["stock_radius"], "turn": TURN, "threads": info, "operations": operations}))


if __name__ == "__main__":
    main()
