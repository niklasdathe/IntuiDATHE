"""Simulated IntuiSCAN scan of the film's part, as profile-v1.json for IntuiCAM.

    python3 scan_part.py <part.json of film-intuicam> <out.json> <IntuiCAM checkout>

Run from a checkout of IntuiSCAN after `cargo build --release`. Everything is simulated: no
scanner has been built. The frames come from IntuiSCAN's sensor and optics model, the edges and
the profile from its real runtime. This is IntuiCAM's own scan of its sample shaft
(tests/reference/scan/scan_collar_shaft.py) with another part in front of the scanner.
"""
import importlib.util
import json
import sys
from pathlib import Path

sys.path.insert(0, ".")
part, out, cam = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]).resolve(), Path(sys.argv[3])
spec = importlib.util.spec_from_file_location("scan", cam / "tests/reference/scan/scan_collar_shaft.py")
S = importlib.util.module_from_spec(spec)
sys.modules["scan"] = S
spec.loader.exec_module(S)

# from the chuck to the front, in the contour's own order: a step has two points at one z
outer = [(p["z"], p["r"]) for p in (part["finished"] or part["profile"])["outer"]]
if outer[0][0] > outer[-1][0]:
    outer.reverse()
# steps straight across get a hair of width, so that the contour is a function of z
S.CONTOUR = [(z + 1e-6 * i, r, 0.0) for i, (z, r) in enumerate(outer)]
S.Z0, S.Z1 = outer[0][0] + 0.1, outer[-1][0] - 0.1
S.FRAMES = int((S.Z1 - S.Z0) / S.VZ * 125)
S.WORK = Path("/tmp/intui-film-scan")
S.main(out)
