#!/usr/bin/env python3
"""Makes the Intui film from the apps, the lathe and the scanner as they are now.

    python3 make.py                  everything, from today's main branches
    python3 make.py --from record    this step and all after it
    python3 make.py --only film      this step alone
    python3 make.py --list           the steps

What the film says and shows is in story.json (scenes), shots/ (what is clicked in the apps) and
assets/adapter.json (the part). Everything made on the way lands in work/, the film in out/.
See README.md for what has to be installed.
"""
import argparse
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORK, OUT = HERE / "work", HERE / "out"
SRC, PART, SHOTS, LATHE, TOOLS, LOGS = (WORK / n for n in ("src", "part", "shots", "lathe", "tools", "logs"))
REPOS = ("IntuiCAM", "IntuiGUI", "IntuiLATHE", "IntuiSCAN", "linuxcnc-lathe-sim")

# the job in the film
MACHINE, TOOL_SET, MATERIAL = "intui-lathe", "intui-standard", "cuzn39pb3"
PART_NAME = "adapter"
THREADS = ("M20x1.5-6g", "M12-6H")      # not in the STEP file, chosen in IntuiCAM
INI = "configs/intui_lathe/intui_lathe_axis.ini"
JAWS = 100.0        # mm the controller's Z zero lies in front of the chuck jaws' face
MODULES = {"numpy": "numpy", "scipy": "scipy", "yaml": "pyyaml", "shapely": "shapely", "matplotlib": "matplotlib"}   # import name: package
SOLIDCRAFT = "0.72.0"
SOLIDCRAFT_SHA256 = "36f8924ac0a4c47d9ccfd3b9fcbef2289f80ba77c30d433717e03d29c77228e8"
LINUXCNC = "f6d2c4efbe7be7a5d8fd3aef4f9cd42fc2ee022f"   # what linuxcnc-lathe-sim tests with


def run(*cmd, log=None, cwd=None, env=None, ok=(0,)):
    """One program, its output in work/logs/<log>.log; stops the film when it fails."""
    LOGS.mkdir(parents=True, exist_ok=True)
    path = LOGS / f"{log or Path(str(cmd[0])).name}.log"
    with open(path, "a", encoding="utf-8") as f:
        f.write(f"\n$ {' '.join(map(str, cmd))}\n")
        f.flush()
        code = subprocess.run([str(c) for c in cmd], cwd=cwd, env={**os.environ, **(env or {})}, stdout=f, stderr=f).returncode
    if code not in ok:
        tail = "\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[-25:])
        raise SystemExit(f"{Path(str(cmd[0])).name} failed with {code}, see {path}\n{tail}")
    return code


def together(*jobs):
    with ThreadPoolExecutor(len(jobs)) as pool:
        for j in [pool.submit(j) for j in jobs]:
            j.result()


def fresh(folder):
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    return folder


def linuxcnc():
    return Path(os.environ.get("LINUXCNC_DIR", TOOLS / "linuxcnc"))


def solidcraft():
    return Path(os.environ.get("SOLIDCRAFT_CLI", TOOLS / f"solidcraft-{SOLIDCRAFT}/squashfs-root/usr/bin/solidcraft-cli"))


def python():
    """The Python LinuxCNC was built with: its modules only load there."""
    return os.environ.get("LINUXCNC_PYTHON", "/usr/bin/python3")


def recorder(name):
    return SRC / name / "target/release" / f"film-{name.lower()}"


# ---- the steps -----------------------------------------------------------------------------
def fetch():
    """today's main of every repository, into work/src"""
    SRC.mkdir(parents=True, exist_ok=True)
    versions = {}
    for r in REPOS:
        d = SRC / r
        if d.is_symlink():
            print(f"    {r}: your own checkout, left as it is")
        else:
            if not d.exists():
                run("git", "clone", "--filter=blob:none", f"https://github.com/niklasdathe/{r}", d, log="fetch")
            run("git", "fetch", "origin", "main", cwd=d, log="fetch")
            run("git", "checkout", "--detach", "origin/main", cwd=d, log="fetch")
        versions[r] = subprocess.run(["git", "rev-parse", "HEAD"], cwd=d, capture_output=True, text=True, check=True).stdout.strip()
    (WORK / "versions.json").write_text(json.dumps(versions, indent=1))


def build():
    """the recorders, IntuiSCAN, and once LinuxCNC and SolidCraft"""
    for key, path in (("LINUXCNC_DIR", linuxcnc() / "bin/rtapi_app"), ("SOLIDCRAFT_CLI", solidcraft())):
        if key in os.environ and (not path.is_file() or not os.access(path, os.X_OK)):
            raise SystemExit(f"{key}: expected an executable at {path}. Unset {key} for automatic setup.")
    if not solidcraft().exists():
        d = fresh(TOOLS / f"solidcraft-{SOLIDCRAFT}")
        image = d / "solidcraft.AppImage"
        name = f"solidcraft-{SOLIDCRAFT}-linux-x86_64.AppImage"
        run("curl", "-fL", "-o", image, f"https://github.com/tangency-labs/solidcraft/releases/download/v{SOLIDCRAFT}/{name}", log="solidcraft")
        digest = hashlib.sha256()
        with image.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        if digest.hexdigest() != SOLIDCRAFT_SHA256:
            raise SystemExit(f"Wrong SHA-256 for {name}")
        image.chmod(0o755)
        run(image, "--appimage-extract", cwd=d, log="solidcraft")
    if not (linuxcnc() / "bin/rtapi_app").exists():
        d = fresh(TOOLS / "linuxcnc")
        run("git", "init", d, log="linuxcnc")
        run("git", "fetch", "--depth", "1", "https://github.com/LinuxCNC/linuxcnc.git", LINUXCNC, cwd=d, log="linuxcnc")
        run("git", "checkout", "FETCH_HEAD", cwd=d, log="linuxcnc")
        env = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "PYTHON": python()}
        run("./autogen.sh", cwd=d / "src", log="linuxcnc", env=env)
        run("./configure", f"--with-python={python()}", "--with-realtime=uspace", "--disable-gtk", "--disable-gui", "--without-libusb-1.0",
            "--disable-check-runtime-deps", "--disable-build-documentation", cwd=d / "src", log="linuxcnc", env=env)
        run("make", f"-j{os.cpu_count()}", cwd=d / "src", log="linuxcnc", env=env)
    if not (HERE / "node_modules").exists():
        run("npm", "ci", cwd=HERE, log="npm")

    # the recorders start from the apps' own lock files: the same packages the apps ship with
    record = fresh(WORK / "record")
    shutil.copytree(HERE / "record", record, dirs_exist_ok=True)
    for app, folder in (("IntuiCAM", "cam"), ("IntuiGUI", "gui")):
        shutil.copy(SRC / app / "Cargo.lock", record / folder)
    pin = re.search(r'intuicam-theme.*rev = "(\w+)"', (SRC / "IntuiGUI/Cargo.toml").read_text())
    toml = record / "gui/Cargo.toml"
    toml.write_text(toml.read_text().replace("@INTUICAM_REV@", pin[1]))
    for folder, app in (("cam", "IntuiCAM"), ("gui", "IntuiGUI")):
        run("cargo", "build", "--release", cwd=record / folder, log="build", env={"CARGO_TARGET_DIR": str(SRC / app / "target")})
    run("cargo", "build", "--release", "-p", "intuicam-cli", cwd=SRC / "IntuiCAM", log="build")
    run("cargo", "build", "--release", cwd=SRC / "IntuiSCAN", log="build")


def g54_z():
    """the work zero on the machine: the bar stands out of the jaws as far as IntuiCAM planned"""
    return -json.loads((PART / "part.json").read_text())["chuck_face"] - JAWS


def part():
    """the part in CAD, its programs from IntuiCAM, and the runs on LinuxCNC"""
    fresh(PART)
    sim, step, ngc, table = SRC / "linuxcnc-lathe-sim", PART / f"{PART_NAME}.step", PART / f"programs/{PART_NAME}.ngc", PART / f"{PART_NAME}.tbl"
    ngc.parent.mkdir()
    run(solidcraft(), "run", HERE / f"assets/{PART_NAME}.json", "--out", step, log="part")
    choice = ("--machine", MACHINE, "--tools", TOOL_SET, "--material", MATERIAL, *(a for t in THREADS for a in ("--thread", t)))
    cli = SRC / "IntuiCAM/target/release/intuicam"
    # parted off by a program of its own: the part is measured on its bar before
    run(cli, "plan", step, *choice, "--part-off-separately", "-o", ngc, "--tool-table", table, "--job", ngc.with_suffix(".intuijob"),
        "--project", PART / f"{PART_NAME}.intuicam", log="part")
    (PART / "job.json").write_text(json.dumps({"threads": THREADS, "part_off_separately": True}))
    run(recorder("IntuiCAM"), PART, step, MACHINE, TOOL_SET, MATERIAL, PART / "job.json", log="part")
    zero = g54_z()
    env = {"LD_LIBRARY_PATH": f"{linuxcnc()}/lib", "RTAPI_UID": os.environ.get("RTAPI_UID", "65534")}
    runs = []
    # and once in one go, for the check against the model: it wants the whole job in one recording
    whole = PART / f"{PART_NAME}_whole.ngc"
    run(cli, "plan", step, *choice, "-o", whole, log="part")
    for program in (ngc, ngc.with_name(f"{PART_NAME}_part_off.ngc"), whole):
        trace = PART / f"{program.stem}.csv"
        # no --stock-diameter: the simulated spindle load is for steel C45 only, and would trip the drive
        run(python(), sim / "runner/run_sim.py", "--linuxcnc-dir", linuxcnc(), "--ini", sim / INI, "--ngc", program, "--tool-table", table,
            "--g54-x", 0, "--g54-z", zero,
            # at the programmed feed: the runner would turn the override up to its limit to save time
            "--feed-override", 1.0, "--timeout", 600, "--result", PART / f"{program.stem}.json", "--trace", trace, log="part", env=env)
        if program != whole:
            runs += [trace, program]
    # not verified (3) is allowed: the 3D collision check has no model of this lathe
    run(cli, "verify", step, *choice, "--trace", whole.with_suffix(".csv"), f"--g54={zero},0", "--out", PART / "verify", log="part", ok=(0, 3))
    run(sys.executable, HERE / "assets/cut.py", PART / "part.json", zero, PART, *runs, log="part")


def lathe():
    """the lathe from its CAD, and a simulated scan of the part"""
    bar = json.loads((PART / "part.json").read_text())["stock_radius"]
    together(
        lambda: run(sys.executable, HERE / "assets/export_lathe.py", SRC / "IntuiLATHE", LATHE, bar, log="lathe", env={"SOLIDCRAFT_CLI": str(solidcraft())}),
        lambda: run(sys.executable, HERE / "assets/scan_part.py", PART / "part.json", PART / "scan.json", SRC / "IntuiCAM", cwd=SRC / "IntuiSCAN", log="scan"))


def record():
    """the apps at work, clicked through by shots/*.json"""
    fresh(SHOTS)
    home = {"HOME": str(fresh(WORK / "home")), "XDG_DATA_HOME": str(WORK / "home")}
    sim = SRC / "linuxcnc-lathe-sim"
    run(recorder("IntuiCAM"), SHOTS / "cam", PART / f"{PART_NAME}.step", MACHINE, TOOL_SET, MATERIAL, PART / "job.json", PART / "scan.json", HERE / "shots/cam.json",
        log="record", env={**home, "LINUXCNC_LATHE_SIM_DIR": str(sim)})
    shots = PART / "gui-run.json"
    shots.write_text((HERE / "shots/gui-run.json").read_text().replace("@G54_Z@", str(g54_z())))
    gui = recorder("IntuiGUI")
    run(python(), HERE / "assets/with_linuxcnc.py", sim, sim / INI, PART / f"{PART_NAME}.tbl", WORK / "linuxcnc",
        gui, "linuxcnc", SHOTS / "gui", PART / "programs", shots, log="record", env={"LINUXCNC_DIR": str(linuxcnc()), **home})
    # a copy: IntuiGUI writes the changes made to a scan beside it
    scans = WORK / "scans"
    shutil.rmtree(scans, ignore_errors=True)
    shutil.copytree(SRC / "IntuiGUI/crates/intuigui-app/tests/programs/scans", scans, ignore=shutil.ignore_patterns("*.changes.json"))
    run(gui, "mock", SHOTS / "gui", scans, HERE / "shots/gui-scan.json", log="record", env=home)


def facts():
    """the numbers in the titles, read from the results"""
    p, report = json.loads((PART / "part.json").read_text()), json.loads((PART / "verify/report.json").read_text())
    for stage in report["stages"]:
        if stage["id"] in ("run", "part") and stage["verdict"] not in ("proven", "proven_with_findings"):
            raise SystemExit(f"the film says the part matches its model, but the check says {stage}")
    machine = p["machine"]
    # a thread is a cylinder in the model, so its face says nothing about how well it was turned
    threaded = lambda f: any(f["from"]["r"] >= t[2] - 0.05 and f["to"]["r"] <= t[3] + 0.05 and abs(f["from"]["r"] - f["to"]["r"]) < 1e-6
                             and min(f["from"]["z"], f["to"]["z"]) < t[1] and max(f["from"]["z"], f["to"]["z"]) > t[0]
                             for t in ([*sorted(z[:2]), *sorted(z[2:])] for z in p["thread_zones"]))
    (WORK / "facts.json").write_text(json.dumps({
        "operations": len(p["operations"]), "tools": len({o["tool"] for o in p["operations"]}),
        "cycle": round(p["cycle_time_s"]),
        "turret": machine["stations"], "power": machine["power_kw"], "rpm": round(machine["max_rpm"]),
        # the largest deviation of the turned faces, away from the edges and threads, rounded up
        "error": int(max(abs(f["core"][k]) for f in report["faces"] if f.get("core") and not threaded(f) for k in ("min_mm", "max_mm")) * 1000 + 0.999),
    }, indent=1))


def film():
    """every picture of the film, the music, and the finished video"""
    facts()
    story = json.loads((HERE / "story.json").read_text())
    frames = fresh(WORK / "frames")
    OUT.mkdir(exist_ok=True)
    together(lambda: run("node", HERE / "film/render.js", HERE, frames, log="film"),
             lambda: run(sys.executable, HERE / "film/music.py", HERE / "story.json", WORK / "music.wav", log="music"))
    run("ffmpeg", "-y", "-framerate", story["fps"], "-i", frames / "%05d.jpg", "-i", WORK / "music.wav", "-c:v", "libx264", "-preset", "slow", "-crf", 19,
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", OUT / "intui-film.mp4", log="film")
    print(f"    {OUT / 'intui-film.mp4'}")


STEPS = (fetch, build, part, lathe, record, film)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    names = [s.__name__ for s in STEPS]
    a.add_argument("--from", dest="start", choices=names, default=names[0])
    a.add_argument("--only", choices=names)
    a.add_argument("--list", action="store_true")
    o = a.parse_args()
    if o.list:
        for s in STEPS:
            print(f"{s.__name__:8} {s.__doc__}")
        return
    need = [c for c in ("git", "cargo", "node", "npm", "ffmpeg") if not shutil.which(c)]
    if need:
        raise SystemExit(f"not installed: {', '.join(need)} (see README.md)")
    need = [package for name, package in MODULES.items() if not importlib.util.find_spec(name)]
    if need:
        raise SystemExit(f"Python packages not installed: {', '.join(need)} (see README.md)")
    for s in STEPS if not o.only else [s for s in STEPS if s.__name__ == o.only]:
        if not o.only and names.index(s.__name__) < names.index(o.start):
            continue
        t = time.time()
        print(f"{s.__name__}: {s.__doc__}", flush=True)
        s()
        print(f"    done in {time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
