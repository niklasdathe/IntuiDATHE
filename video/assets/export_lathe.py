"""The lathe from IntuiLATHE's own CAD scripts, as moving parts for the film.

    python3 export_lathe.py <IntuiLATHE checkout> <out dir> <bar radius>

Writes lathe.bin (positions, normals) and lathe.json (bodies: colour, range, what each one
moves with). What moves with the Z or X slide is not listed here: the lathe is built in three
poses and the bodies are compared, so parts added or renamed in the design need no change.
Frame: ISO 841, Z along the spindle (0 at the spindle nose), X radial, mm.
"""
import hashlib
import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

MECH, OUT = Path(sys.argv[1]).resolve() / "mechanics", Path(sys.argv[2]).resolve()
sys.path.insert(0, str(MECH))

from design import enclosure as E  # noqa: E402
from design.photo import FINISH  # noqa: E402
from intuilathe.params import load  # noqa: E402
from intuilathe.sclib import emit, run_script  # noqa: E402
from tools import model as toolset  # noqa: E402
from turret import model as T  # noqa: E402

M = E.M
# The drive poses: same X and other Z, same Z and other X.
CUT, DZ, DX = "cut", "chuck", "bore"
# Envelopes in the lathe model that the detailed turret takes the place of.
ENVELOPE = ("turret_disc", "turret_body", "tool_", "work", "chuck")


def chuck(bar):
    """The chuck of the lathe model with its three jaws closed on the film's bar."""
    c, p = load("components")["chuck"], M.Part("chuck", kind="bought", color="#6f7780")
    p.cyl([0, 0, 0], [0, 0, 1], c["d"], c["l"])
    p.cyl([0, 0, c["l"] - 30], [0, 0, 1], 2 * bar + 1, 31, op="cut")
    for i in range(3):
        a = math.radians(90 + 120 * i)
        u, v = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        for lo, hi, h in ((bar, bar + 12, c["jaws"]), (bar + 11, bar + 26, c["jaws"] * 0.55)):
            p.prism(list(u * lo - v * 7 + [0, 0, c["l"] - 0.5]), list(u), list(v), [(0, 0), (hi - lo, 0), (hi - lo, 14), (0, 14)], h + 0.5)
    return ("chuck", p, None, "spindle")


def cmds(parts):
    return [c for name, p, matrix, _ in parts for c in emit(p, name, matrix)]


def build(tag, parts, chord):
    # SolidCraft retains the operation history for the entire input script. Each
    # body is self-contained, so bound peak memory and reuse identical poses.
    result = {}
    for start in range(0, len(parts), 12):
        batch = cmds(parts[start:start + 12])
        key = hashlib.sha256(json.dumps([chord, batch]).encode()).hexdigest()[:24]
        obj = OUT / f"{key}.obj"
        if not obj.exists():
            tmp = OUT / f"{tag}-{key}.obj"
            run_script(batch, str(OUT / f"{tag}-{key}.cad.json"), outs=[str(tmp)],
                       extra=("--chord", str(chord), "--flat-faces", "compact"))
            tmp.replace(obj)
        result.update(read_obj(obj))
    return result


def read_obj(path):
    """{body: (n x 3 corner positions, n x 3 corner normals)}"""
    v, vn, faces, name = [], [], {}, None
    with open(path, encoding="utf-8") as f:
        for line in f:
            k, _, rest = line.partition(" ")
            if k == "v":
                v.append(rest.split())
            elif k == "vn":
                vn.append(rest.split())
            elif k == "o":
                name = rest.strip()
                faces[name] = []
            elif k == "f":
                faces[name] += [c.split("//") for c in rest.split()]
    v, vn = np.array(v, np.float32), np.array(vn, np.float32)
    out = {}
    for name, f in faces.items():
        if f:
            i = np.array(f, int) - 1
            out[name] = (v[i[:, 0]], vn[i[:, 1]])
    return out


def box(mesh):
    return np.array([mesh[0].min(0), mesh[0].max(0)])


def finish(name, own):
    return next((c for k, c in FINISH if name.startswith(k)), own)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    scenes = {p: E.scene(p) for p in (CUT, DZ, DX)}
    turret = [("t:" + n, p, m, g) for n, p, m, g in T.scene()]
    closed = chuck(float(sys.argv[3]))
    kept = {k: [p for p in s if not p[0].startswith(ENVELOPE)] for k, s in scenes.items()}
    # the poses are only compared by their boxes, so coarser (1 mm and SolidCraft 0.69 hangs), and of what is replaced only the disc
    pose_of = lambda k: (kept[k] + [p for p in scenes[k] if p[0] == "turret_disc"], 0.3)
    jobs = {"pose_cut": ([closed, *kept[CUT]], 0.08), "pose_ref": pose_of(CUT), "pose_z": pose_of(DZ), "pose_x": pose_of(DX), "turret": (turret, 0.06)}
    with ThreadPoolExecutor(2) as pool:      # SolidCraft takes several GB for each
        got = dict(zip(jobs, pool.map(lambda j: build(j[0], *j[1]), jobs.items())))
    ref = got["pose_ref"]

    # how far the slides move between the poses, read off the turret disc
    d = lambda a: (box(got[a]["turret_disc"]) - box(ref["turret_disc"]))[0]
    dz, dx = d("pose_z")[2], d("pose_x")[0]
    own = box(got["turret"]["t:turret_disc"])
    r0 = box(ref["turret_disc"])
    pose = {"x": float(r0[:, 0].mean() - M.PARTS["turret"]["tip_r"]), "z": float(r0[0, 2] - own[0, 2])}
    lid = {p[0] for p in E.lid()}
    bodies, chunks, at = [], [], 0
    colors = {p[0]: (p[1].color, p[1].opacity) for p in (*scenes[CUT], closed, *turret)}

    def add(name, mesh, moves, stretch=None):
        nonlocal at
        color, opacity = colors[name]
        bodies.append({"name": name, "color": finish(name.removeprefix("t:"), color) if moves not in ("turret", "disc") else color, "opacity": opacity,
                       "moves": moves, "stretch": stretch, "start": at, "count": len(mesh[0])})
        chunks.append(np.hstack([mesh[0], mesh[1]]).astype("<f4"))
        at += len(mesh[0])

    for name, mesh in got["pose_cut"].items():
        if name == "chuck":
            add(name, mesh, "spindle")
            continue
        r = box(ref[name])
        z, x = box(got["pose_z"][name]) - r, box(got["pose_x"][name]) - r
        with_z, with_x = np.abs(z[:, 2] - dz) < 0.5, np.abs(x[:, 0] - dx) < 0.5
        stretch = None
        if name in lid:
            moves = "lid"
        elif name.startswith("spindle_shaft"):
            moves = "spindle"
        elif with_z.all():
            moves = "x" if with_x.all() else "z"
        elif with_z.any():                       # bellows: one end stands still
            moves, stretch = "static", {"axis": "z", "fixed": float(r[int(with_z[0]), 2]), "free": float(r[int(not with_z[0]), 2])}
        else:
            moves = "static"
        if moves == "z" and with_x.any():
            stretch = {"axis": "x", "fixed": float(r[int(with_x[0]), 0]), "free": float(r[int(not with_x[0]), 0])}
        add(name, mesh, moves, stretch)
    group = {p[0]: p[3] for p in turret}
    for name, mesh in got["turret"].items():
        add(name, mesh, "disc" if group[name] == "turning" else "turret")

    np.vstack(chunks).tofile(OUT / "lathe.bin")
    size = load("components")["chuck"]
    hinge = E.xy(E.HB - E.R - 14, E.TOP)
    info = {"bodies": bodies,
            # where the slides stand in lathe.bin: tool tip X (radius) and tool plane Z, read
            # off the turret disc's place against its own model
            "pose": pose,
            "tip_r": M.PARTS["turret"]["tip_r"],
            "jaw_z": size["l"] + size["jaws"],
            "hinge": {"x": hinge[0], "y": hinge[1]},
            "beam_dz": -M.BEAM_D,
            "slant_deg": 45.0,
            "floor": float(E.Q.BENCH),
            "stations": [None if t is None else {"t": t, "kind": toolset.tool(t)["kind"], "id": toolset.tool(t)["id"], "tip": list(T.tip(t))} for t in T.STATIONS]}
    (OUT / "lathe.json").write_text(json.dumps(info, indent=1))
    n = {}
    for q in bodies:
        n[q["moves"]] = n.get(q["moves"], 0) + 1
    print(f"pose {pose}")
    print(f"lathe: {len(bodies)} bodies, {at // 3} triangles, {n}; stretched: {[q['name'] for q in bodies if q['stretch']]}")


main()
