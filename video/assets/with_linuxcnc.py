"""Runs a command while the simulated lathe runs in LinuxCNC, for IntuiGUI to work on.

    python3 with_linuxcnc.py <linuxcnc-lathe-sim> <config .ini> <tool.tbl> <work dir> command...

LinuxCNC listens on linuxcncrsh's port 5007, as on a machine set up for IntuiGUI. Needs
LINUXCNC_DIR, a built LinuxCNC tree, and to run under the Python it was built with.
"""
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

sim, ini, table, work = (Path(p).resolve() for p in sys.argv[1:5])
lcnc = Path(os.environ["LINUXCNC_DIR"])
sys.path.insert(0, str(sim / "runner"))
import run_headless  # noqa: E402


def listening():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", 5007)) == 0


if listening():
    sys.exit("a LinuxCNC already listens on port 5007")
work.mkdir(parents=True, exist_ok=True)
shutil.copy(table, work / "tool.tbl")
(work / "m.var").write_text("")
# LinuxCNC's scripts call python3, which has to be the Python this runs under
(work / "bin").mkdir(exist_ok=True)
(work / "bin/python3").unlink(missing_ok=True)
(work / "bin/python3").symlink_to(sys.executable)
run_headless.stage_headless_ini(str(ini), str(work / "m.ini"), display_cmd="linuxcncrsh", param_file=str(work / "m.var"), tool_table=str(work / "tool.tbl"))
env = {**os.environ, "PATH": f"{work}/bin:{lcnc}/bin:{lcnc}/scripts:{os.environ['PATH']}", "LD_LIBRARY_PATH": f"{lcnc}/lib", "PYTHONPATH": f"{lcnc}/lib/python"}
env.setdefault("RTAPI_UID", "65534")
env.pop("DISPLAY", None)
with open(work / "linuxcnc.log", "w") as log:
    p = subprocess.Popen([lcnc / "scripts/linuxcnc", work / "m.ini"], cwd=work, env=env, stdout=log, stderr=log)
    try:
        end = time.time() + 60
        while not listening():
            if time.time() > end or p.poll() is not None:
                sys.exit(f"LinuxCNC did not start: {work / 'linuxcnc.log'}")
            time.sleep(0.2)
        code = subprocess.run(sys.argv[5:]).returncode
    finally:
        p.send_signal(signal.SIGTERM)
        try:
            p.wait(5)
        except subprocess.TimeoutExpired:
            p.kill()
        # the script leaves its display and server behind; they are ours by the ini's path
        subprocess.run(["pkill", "-f", str(work / "m.ini")])
        time.sleep(0.5)
        subprocess.run([lcnc / "scripts/realtime", "stop"], env=env, capture_output=True)
sys.exit(code)
