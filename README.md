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

## Licence

Proprietary, all rights reserved: see [`LICENSE`](LICENSE). No permission is given to use,
copy, modify or distribute IntuiDATHE or its submodules without the copyright holder's
written permission. Each submodule has its own `LICENSE` and `THIRD_PARTY_NOTICES.md`;
third-party material in them (for example the MIT-licensed ModuLathe v2 geometry and the
GPL-licensed QtVCP files in IntuiGUI) keeps its own licence. Versions of the submodules
published before 12 December 2026 stay available under the open licences they had then.
