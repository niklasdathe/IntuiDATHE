# IntuiDATHE

**IntuiDATHE** (Intuitive Digital Lathe) brings CAM and CNC control for small lathes
together: open a STEP part, let the CAM plan and check every operation, and run the
program from an operator screen that shows the same machine, the same tools and the same
toolpaths. A desktop lathe made for this toolchain and a low-cost optical scanner that
measures the turned part between cuts are in design. This repository ties the pieces
together as git submodules; the work happens in each of them.

> **Experimental.** No part of the toolchain has run on a physical lathe yet. Everything
> is verified against virtual LinuxCNC lathes. Do not run generated programs on a real
> machine without independent simulation, a dry run and supervision.

## Where it is going

Put a part in the lathe, or open a drawing, say what you want, press start. The lathe cuts, measures
and corrects until the part is right, or says plainly why it cannot be. The part is at the centre,
not the program.

![The part at the centre of planning, cutting and measuring](docs/images/vision/loop.png)

- [Product vision](docs/vision.md): promises, order of work, targets, and how far each piece is
- [Architecture](docs/architecture.md): the record of the part and where the new pieces go

**Try it in your browser** (WebAssembly, runs locally, nothing is uploaded):
[IntuiCAM](https://niklasdathe.github.io/IntuiCAM/) and the
[IntuiGUI demo](https://niklasdathe.github.io/IntuiGUI/), which drives a stand-in lathe
(IntuiGUI's mock controller), not LinuxCNC or a machine.

[**Watch the full design film**](docs/images/issues/28/IntuiDATHE.mp4) · 1 min 47 s with music.
The lathe opens at 0:38. At 1:09, IntuiSCAN sweeps a green light curtain over the brass pawn
while it is still in the chuck. The film uses CAD animation and example app screens.
[How the film was made](video/README.md)

[![CAD views of the lathe, turning and in-machine scan](docs/images/issues/28/machine.jpg)](docs/images/issues/28/IntuiDATHE.mp4)

## How the pieces fit

```mermaid
flowchart LR
    STEP[STEP part] --> CAM
    subgraph CAM [IntuiCAM]
        plan[plan + simulate] --> post[post G-code<br/>read back]
    end
    post -->|program, tools,<br/>machine twin| GUI
    subgraph GUI [IntuiGUI]
        screens[operator screens] --> ctrl[Controller trait]
    end
    ctrl -->|linuxcncrsh + halcmd| LCNC[LinuxCNC 2.10]
    ctrl -.->|future| OTHER[own Rust / serial controller]
    LCNC --- SIM[linuxcnc-lathe-sim<br/>virtual lathes + Vismach]
    LCNC --- REAL[real lathe]
    LATHE[IntuiLATHE<br/>desktop lathe, design study] -.->|planned: build it| REAL
    REAL -.->|planned: part between cuts| SCAN[IntuiSCAN<br/>optical profile scanner]
    SCAN -.->|measured profile<br/>simulated so far| CAM
```

1. **CAM: [IntuiCAM](https://github.com/niklasdathe/IntuiCAM)** reads the STEP file,
   finds the spindle axis and the bar stock, plans facing, drilling, roughing,
   finishing, grooving, threading and parting off for the chosen machine and tool set,
   simulates every cut, and posts G-code (ISO 6983, LinuxCNC or Fanuc dialect). The
   program is read back by an independent parser and simulated again before it is
   released. Pure Rust; desktop, CLI, browser (WebAssembly) and a SolidCraft plugin.
2. **Operator screen: [IntuiGUI](https://github.com/niklasdathe/IntuiGUI)** is the
   screen at the machine. It is being rewritten from scratch in Rust on egui/wgpu and
   shares IntuiCAM's crates instead of copying them: the 3D viewport, the machine twin,
   the program reader (`intuicam-nc`) and the job pipeline. The screens talk only to a
   controller-neutral `Controller` trait (`intuigui-controller`, with the
   `intuigui-protocol` types), so LinuxCNC is one backend and a future Rust or serial
   controller plugs in without touching the screens. The LinuxCNC backend is tested live
   against LinuxCNC's own status and linuxcnc-grpc, and the mock backend must pass the same
   conformance suite, whose expected states were recorded from LinuxCNC. At the screen you
   can run a program, have IntuiCAM plan a STEP part, build a program from short forms
   (turning, drilling, threading), change a scanned part and set the tools. The pages are
   prototypes for the usability tests; the plan is in its
   [roadmap](https://github.com/niklasdathe/IntuiGUI/blob/main/docs/roadmap.md).
3. **Controller: LinuxCNC, or its simulation.** The LinuxCNC backend
   (`intuigui-backend-linuxcnc`) runs LinuxCNC as a separate program and speaks its
   documented `linuxcncrsh` protocol and `halcmd`; it never links LinuxCNC's GPL
   libraries. **[linuxcnc-lathe-sim](https://github.com/niklasdathe/linuxcnc-lathe-sim)**
   provides the virtual lathes that stand in for the real one: the Intui lathe with its own
   3D model, eight-station turret, tool set and estimated spindle load, ModuLathe v2, a
   6-station turret desktop lathe, a bench lathe and a generic Fanuc-style lathe. Each has
   headless, AXIS, QtDragon and Gmoccapy configs, the first three also a Vismach 3D
   model. IntuiCAM's CI runs its posted programs on these machines and
   compares the cut part with the model (closed loop); IntuiGUI's controller conformance suite
   records its expected states on the same machines.
4. **Measurement: [IntuiSCAN](https://github.com/niklasdathe/IntuiSCAN)** is an optical
   profile scanner for the lathe's Z carriage: a telecentric line-sensor head that
   measures one edge of the turned part between cuts, independently of the X slide. The
   repository holds the optics, an end-to-end simulation, the Rust runtime (edge fit,
   calibration, profile output), the CAD and the parts list. It is designed and simulated
   only: nothing has been built or measured. Its runtime writes the measured profile in a
   [documented format](https://github.com/niklasdathe/IntuiSCAN/blob/main/docs/formats/edges-v1.md)
   (`profile-v1.json`). IntuiCAM
   [reads it and judges the outside diameters](https://github.com/niklasdathe/IntuiCAM/blob/main/docs/scan-profile.md)
   against their tolerances, writes a measurement report, and can plan changes to an
   existing part from its scan alone. All of that has run on simulated scans only.
5. **Machine: [IntuiLATHE](https://github.com/niklasdathe/IntuiLATHE)** is the mechanical
   design of the lathe this toolchain is meant for: an enclosed 45° slant-bed desktop lathe
   with a 100 mm chuck, an 8-station turret, a tailstock, flood coolant and room for the
   IntuiSCAN head on the Z saddle. The repository holds the requirements, the compared
   concepts, the calculations, the CAD and the cost estimate. It is a design study: nothing
   has been built or measured, and the current design still misses some of its own targets,
   which its [design page](https://github.com/niklasdathe/IntuiLATHE/blob/main/mechanics/design/README.md)
   lists.

The machine profiles match key by key: the IntuiCAM profile ids (`intui-lathe`,
`modulathe-v2`, `haas-desktop-lathe`, `bench-linuxcnc`, `generic-fanuc`) are the ids in the sim's
`machines.json`, and a test in each repository checks the limits, speeds and
accelerations against the other.

## What it looks like today

**IntuiCAM** plans a part on the Intui lathe, here with the Paulimot 12 mm tool set; the
G-code view shows the program after it was read back and simulated again.

![IntuiCAM: toolpaths with the Edit panel](https://raw.githubusercontent.com/niklasdathe/IntuiCAM/main/docs/images/toolpath-edit.png)

![IntuiCAM: the G-code view after read-back](https://raw.githubusercontent.com/niklasdathe/IntuiCAM/main/docs/images/gcode-verified.png)

**linuxcnc-lathe-sim** runs programs on the virtual Intui lathe in LinuxCNC 2.10, here in
AXIS (left) with the 3D model exported from the lathe's own CAD (right).

![linuxcnc-lathe-sim: the Intui lathe in AXIS and Vismach](https://raw.githubusercontent.com/niklasdathe/linuxcnc-lathe-sim/main/docs/images/intui-lathe-axis-vismach.png)

**IntuiGUI** has pages for the machine, programs, cycles, tools, messages and a 3D view of
the lathe, in English or German. The machine page
shows the machine state on top in its IEC 60073 colour, the tool position with X as a
diameter, jogging, spindle and overrides, and the one obvious next step as the blue button.
It runs on the mock controller (here) or on LinuxCNC;
[try the demo in your browser](https://niklasdathe.github.io/IntuiGUI/).

![IntuiGUI: the machine page while a program runs](https://raw.githubusercontent.com/niklasdathe/IntuiGUI/main/docs/images/machine-page-running.png)

The program page runs a program, a STEP file or an IntuiCAM project. For a STEP file,
IntuiCAM plans and checks the part, and the page says how to hold the bar and where to set
the zero. The cycles page builds a program without a drawing, from one short form per step.
Both pictures were taken on the mock controller.

![IntuiGUI: the program page with a STEP part held in the chuck](https://raw.githubusercontent.com/niklasdathe/IntuiGUI/main/docs/images/part-hold.png)

![IntuiGUI: a thread on the cycles page](https://raw.githubusercontent.com/niklasdathe/IntuiGUI/main/docs/images/cycles-thread.png)

**IntuiSCAN** is a design, shown here as a CAD render and not a photo: the transmitter
(left) sends a light curtain past the part, and the receiver (right) images the part's
edge onto a line sensor.

![IntuiSCAN: cutaway render of the scanner head with the light path](https://raw.githubusercontent.com/niklasdathe/IntuiSCAN/main/docs/figures/cad/tls2v2_cutaway.png)

**IntuiLATHE** is a design study, also shown as a CAD render and not a photo: the lathe with
its lid open, the spindle and chuck on the left, the turret behind the part, the tailstock on
the right and the operator screen fixed to the right side.

![IntuiLATHE: render of the desktop lathe with its lid open](https://raw.githubusercontent.com/niklasdathe/IntuiLATHE/main/mechanics/design/photo_open.png)

## Repositories

| Submodule | Role | Build and test |
| --- | --- | --- |
| [`IntuiCAM`](https://github.com/niklasdathe/IntuiCAM) | CAM core, viewer and post-processor (pure Rust) | `cargo run --release -p intuicam-app`, `cargo test --workspace` |
| [`IntuiGUI`](https://github.com/niklasdathe/IntuiGUI) | Operator screen and controller interface (Rust rewrite, early) | `cargo test --workspace` |
| [`linuxcnc-lathe-sim`](https://github.com/niklasdathe/linuxcnc-lathe-sim) | Virtual LinuxCNC lathes (Intui lathe, ModuLathe v2, 6-station turret, bench, generic) with Vismach models, headless runner and verification tests | `python3 -m pytest tests` (live tests need a LinuxCNC build, see its README) |
| [`IntuiSCAN`](https://github.com/niklasdathe/IntuiSCAN) | Optical profile scanner: optics, simulation, Rust runtime, CAD, parts list (design stage) | `cargo test --release --workspace`, `python3 -m pytest sim -q -m "not slow"` |
| [`IntuiLATHE`](https://github.com/niklasdathe/IntuiLATHE) | Mechanical design of the desktop lathe: requirements, concepts, calculations, CAD, cost (design study) | `cd mechanics && python3 -m pytest -q` |

Clone with `git clone --recursive`, or run `git submodule update --init` after cloning.
IntuiCAM, IntuiGUI and IntuiSCAN are separate Cargo workspaces and each is built in its own
directory; there is no top-level workspace. IntuiLATHE is Python and CAD only. The
submodules are pinned to their `main` commits and bumped together.

The `links` workflow checks on every pull request that each pin is a `main` commit with green
checks and that the links and images on this page load. Once a day it also lists the pins that are
behind in one open issue. To see the same list locally, run
`python3 scripts/check_links.py report`.

## Licence

Proprietary, all rights reserved: see [`LICENSE`](LICENSE). No permission is given to use,
copy, modify or distribute IntuiDATHE or its submodules without the copyright holder's
written permission. Each submodule has its own `LICENSE` and `THIRD_PARTY_NOTICES.md`;
third-party material in them (for example the MIT-licensed ModuLathe v2 geometry, and the
GPL-licensed QtVCP files in older IntuiGUI versions in its git history) keeps its own licence. Versions of the submodules
published before 12 December 2026 stay available under the open licences they had then.
