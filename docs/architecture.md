# Architecture: the part at the centre

Why: [vision.md](vision.md). This page says which pieces the vision adds, where they go, and what
must not change. *Proposed* means no code exists.

## What changes, and what stays

A job used to be a program with its checks. From now on the **part** is the object that lasts, and
programs are made for it, as often as needed.

| | Lasts | Holds | State |
|---|---|---|---|
| **Record of the part** | as long as the part | wanted, expected and measured shape, requirements, history | proposed, [IntuiCAM #735](https://github.com/niklasdathe/IntuiCAM/issues/735) |
| **Session** | while the part is being worked on | clampings, steps done, what is still open | proposed, part of the record; saved by the screen ([IntuiGUI #248](https://github.com/niklasdathe/IntuiGUI/issues/248)) |
| **Job** (`.intuijob`) | one run | checked programs, their fingerprints and findings | exists, [job-handoff.md](https://github.com/niklasdathe/IntuiCAM/blob/main/docs/job-handoff.md) |

`.intuijob` keeps its meaning: the checked thing that may run. One record leads to several jobs:
first side, second side, correction, parting off.

![What the record holds and what exists](images/vision/record.png)

Rules for the record:

- **Three shapes stay apart:** wanted, expected (simulated) and measured. None is ever written over
  another, and a picture always says which one it shows.
- **Not seen is not the same as good.** Regions the scanner or probe did not reach are marked and
  never filled in.
- **The part has one coordinate system of its own.** Each clamping adds where the part sits in the
  machine. `G54` and `G55` are worked out from that and nobody has to think about them.
- **It knows no screen, file or controller**, so it runs in the browser like the rest of the core.

## One model, many files

STEP, STEP-NC, G-code, scans and `.intui` files are ways in and out. The record is the model, and it
holds five levels that are never mixed:

| Level | Example, collar shaft | Comes from |
|---|---|---|
| Design | cylinder Ø20, 20 mm long | STEP, SolidCraft, a template, a scan |
| Requirement and feature | h6, seat of a bearing | PMI, typed, recognised |
| Steps | roughing, then finish turning with T1 | planner |
| Motion | the lines that cut it | posted program, read back independently |
| Real part | expected and measured diameter | simulation, scan |

![Each program line and the surface it leaves](images/model/surface-to-line.png)

*Prototype on the collar shaft: worked out from the program and the drawing, nothing measured.*

- **A surface has a lasting name.** First SolidCraft's own face name, then the UUID of AP242, then
  comparison of shape and neighbours ([IntuiCAM #754](https://github.com/niklasdathe/IntuiCAM/issues/754)). If two fit equally well, a person
  decides and no program is released.
- **Everything points at that name:** requirements ([IntuiCAM #736](https://github.com/niklasdathe/IntuiCAM/issues/736)), steps and program
  lines ([IntuiCAM #755](https://github.com/niklasdathe/IntuiCAM/issues/755)), measured sizes ([IntuiCAM #759](https://github.com/niklasdathe/IntuiCAM/issues/759)). Never at a diameter or a position in a list.
- **The map from line to surface is worked out by the independent check**, not claimed by the part
  of the software that wrote the program.
- **Every value says where it comes from:** drawing, typed, recognised, calculated, simulated or
  measured. Only *measured* proves a size.
- **A change marks what is out of date.** The whole program is checked again every time.
- **`.intui` is the file to hand on** ([IntuiCAM #757](https://github.com/niklasdathe/IntuiCAM/issues/757)): one ZIP with the record, the
  untouched original, the jobs and the scans. STEP-NC and a changed STEP are written when asked for.

![A split surface keeps its requirement](images/model/identity.png)

### Least technical debt in the format

Code can be changed any time, saved files cannot. So the format is written down first, with a schema
and six example parts, before any code ([IntuiCAM #767](https://github.com/niklasdathe/IntuiCAM/issues/767), all ten rules there).

![Facts that stay, and results that can be made again](images/model/facts-and-results.png)

- **Facts and results are kept apart.** Only facts have to stay readable for ever; results can be
  deleted and made again.
- **The file never holds the program's own types**, nor names of a kernel, controller or CAD program.
- **A surface is named once.** How it was recognised is stored beside the name, so matching can
  improve without touching old files.
- **A fact is stored once**, and each stage removes what it replaces.
- **Version 1 is fixed late:** when the 14 steps run, all 45 real parts survive saving, a second
  reader written from the description alone agrees, and one real part has been cut. Until then files
  are marked *draft*; afterwards they stay readable.

Order of work, in four stages with files split between threads: [IntuiDATHE #48](https://github.com/niklasdathe/IntuiDATHE/issues/48). The whole way
is one test of 14 steps ([IntuiCAM #764](https://github.com/niklasdathe/IntuiCAM/issues/764)).

![Stages A to D](images/model/stages.png)

## The loop

1. **State what is wanted:** shape, sizes that matter, faces to keep ([IntuiCAM #736](https://github.com/niklasdathe/IntuiCAM/issues/736)).
2. **Check what can be proved**, with what, before anything is cut ([IntuiCAM #740](https://github.com/niklasdathe/IntuiCAM/issues/740)).
3. **Rough**, and leave enough for two real cuts.
4. **Measure** where this tool really cut ([IntuiCAM #739](https://github.com/niklasdathe/IntuiCAM/issues/739)).
5. **Finish**, planned from the measurement.
6. **Measure and decide** by ISO 14253-1:
   - *in tolerance*: free to part off
   - *still too big* (bore: too small): a small program for that place only ([IntuiCAM #738](https://github.com/niklasdathe/IntuiCAM/issues/738))
   - *not proved*: clean, measure again or differently
   - *too small* (bore: too big): stop, say why and what is still possible ([IntuiCAM #749](https://github.com/niklasdathe/IntuiCAM/issues/749))
7. **Write it all into the record**, and into what is known about this lathe ([IntuiCAM #745](https://github.com/niklasdathe/IntuiCAM/issues/745)).

![Each size is approached from its safe side](images/vision/correct.png)

Steps 1, 2 and 5 to 7 exist in part, with one measurement at the end; steps 3 and 4 are new.

## Measuring and cutting share errors

Scanner and tool sit on the same saddle and the same warm machine. The scanner does not use the X
slide, which makes its diameters independent of the slide that cut them. Length, temperature and
spindle errors are still shared. So:

- a good reading on the lathe is not a proof by itself; the reference part and an instrument outside
  the lathe are ([IntuiSCAN #239](https://github.com/niklasdathe/IntuiSCAN/issues/239), [IntuiDATHE #46](https://github.com/niklasdathe/IntuiDATHE/issues/46))
- how sure the cut is and how sure the reading is are two numbers, never one
- scanner, probe and hand readings are put together with what they share ([IntuiSCAN #240](https://github.com/niklasdathe/IntuiSCAN/issues/240))

![What the scanner sees, and what needs a probe](images/vision/reach.png)

## Where the new pieces go

They start inside IntuiCAM, the host-independent core that every screen already uses. Only the
record and its file get crates at once. The others begin as modules and become crates when a second user needs
them alone.

| Piece | Job | Starts from | First home |
|---|---|---|---|
| model | the record | `Job`, `ScannedPart`, `MeasuredProfile` | new crate `intui-model`, [IntuiCAM #735](https://github.com/niklasdathe/IntuiCAM/issues/735) |
| session | clampings, steps, way back | `.changes.json`, step numbers in programs | module of it, [IntuiGUI #248](https://github.com/niklasdathe/IntuiGUI/issues/248) |
| intent, constraints | sizes that matter, purposes, faces to keep | PMI, fits, gouge check of `rework` | module of it, [IntuiCAM #736](https://github.com/niklasdathe/IntuiCAM/issues/736) |
| profile | editable turned shape, templates | `revolved_section_step`, `rework` | module of it, [IntuiCAM #758](https://github.com/niklasdathe/IntuiCAM/issues/758) |
| package | the `.intui` file | `.intuicam` | new crate `intui-package`, [IntuiCAM #757](https://github.com/niklasdathe/IntuiCAM/issues/757) |
| registration | find the part again | `scan_part`, two set-ups in `multi_setup` | `intuicam-project`, [IntuiCAM #741](https://github.com/niklasdathe/IntuiCAM/issues/741) |
| metrology | decisions, several sources | `scan`, `gdt`, `dimension`, `intuicam-report` | `intuicam-project`, [IntuiSCAN #240](https://github.com/niklasdathe/IntuiSCAN/issues/240) |
| adaptive | correct, measure in between | IntuiGUI `correction.rs`, `rework` | `intuicam-project`, [IntuiCAM #738](https://github.com/niklasdathe/IntuiCAM/issues/738), [IntuiCAM #739](https://github.com/niklasdathe/IntuiCAM/issues/739) |
| capability | what this lathe holds | machine profile, ISO 286 grades in the planner | `intuicam-tooling`, [IntuiCAM #745](https://github.com/niklasdathe/IntuiCAM/issues/745) |
| inventory | bars, offcuts, tools, holding | tool library, `workholding` | `intuicam-tooling`, [IntuiCAM #748](https://github.com/niklasdathe/IntuiCAM/issues/748) |
| dfm | smallest change that helps | findings, `missing_tool`, `ends` | `intuicam-project`, [IntuiCAM #747](https://github.com/niklasdathe/IntuiCAM/issues/747) |

```mermaid
flowchart TD
    subgraph UI [What people see]
        A[SolidCraft] ~~~ B[IntuiGUI] ~~~ C[IntuiCAM]
    end
    subgraph PART [The part]
        D[Requirements] --> E[Record of the part] --> F[Session]
    end
    subgraph PLAN [Planning]
        G[What the lathe can do, what is in stock] --> H[Planner] --> I[Independent check]
    end
    subgraph RUN [Cutting]
        J[Checked job] --> K[LinuxCNC or a later controller] --> N[IntuiLATHE]
    end
    subgraph MEAS [Measuring]
        M[IntuiSCAN] --> O[Decision with uncertainty]
        P[Probe, proposed] -.-> O
    end
    UI --> D
    F --> H
    I --> J
    N --> M
    N -.-> P
    O --> E
    O --> G
```

## What must not change

- **Every program passes the same gate**, corrections and restarts included: simulated, read back by
  an independent reader, simulated again.
- **The controller keeps real time and safety.** The part's record decides what should happen next,
  never how the machine stops. After a restart nothing moves by itself.
- **Language models stay outside the core.** They may turn words into changes and requirements, and
  explain or point out. They never write G-code, feeds or offsets, and everything works without them
  ([IntuiCAM #750](https://github.com/niklasdathe/IntuiCAM/issues/750)).
- **Screens know a controller, not LinuxCNC**, so it can be replaced.
- **Pure Rust in what ships**, and every test against an outside reference.
- **Measured before modelled.** A cutting model that has met no measurement informs; it does not
  decide.
