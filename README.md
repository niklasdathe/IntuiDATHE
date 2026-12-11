# IntuiDATHE

**IntuiDATHE** (Intuitive Digital Lathe) will be an open-source project aimed at unifying CAM and CNC control into a single, seamless application. By merging the standalone **IntuiCAM** (CAM software with 3D viewer and toolpath generation) and **IntuiGUI** (QtVCP-based LinuxCNC interface), IntuiDATHE will empower CNC operators with an integrated workflow: from CAD import to toolpath generation and machine execution—without ever leaving the GUI.

---

## Repositories

| Submodule | Role |
| --- | --- |
| [`IntuiCAM`](https://github.com/niklasdathe/IntuiCAM) | CAM core, viewer and post-processor (pure Rust) |
| [`IntuiGUI`](https://github.com/niklasdathe/IntuiGUI) | LinuxCNC operator interface |
| [`linuxcnc-lathe-sim`](https://github.com/niklasdathe/linuxcnc-lathe-sim) | Virtual LinuxCNC lathes (ModuLathe v2, 6-station turret, bench, generic) with Vismach models, headless runner and verification tests |

Clone with `git clone --recursive`, or run `git submodule update --init` after cloning.
