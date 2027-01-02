# Product vision

Put a part in the lathe, or open a drawing, say what you want, press start. The lathe cuts,
measures and corrects until the part is right, or says plainly why it cannot be.

This page holds the vision for all Intui repositories and the order of work. It is the owner's
architecture and product vision of 2 January 2027, held against what the repositories contain
that day. How the pieces fit together is in [architecture.md](architecture.md); each repository
has its own share in its roadmap ([where](#who-does-what)).

> **No lathe and no scanner has been built.** Whatever works today works on virtual lathes and
> simulated scans. Target numbers on this page are aims, not results.

![The part is at the centre, not the program](images/vision/loop.png)

## Why a lathe can be simpler than a 3D printer

A printer assumes that running its program gives the part. A lathe can measure the part, see what
is missing and go on. There are more physical variables, but the user needs to know fewer of them.
For a part the lathe supports, three answers are enough:

1. What shape do I want?
2. What material?
3. Which sizes or functions matter?

Everything else is the lathe's job: tools, speeds, holding, zero, checking, correcting.

## Five promises

| Promise | What it means | State |
|---|---|---|
| **Describe the result** | nobody has to know turning operations to make a supported part | a STEP file is planned without a setting; 21 of 45 real test parts come out complete in simulation, 22 partly, 2 are refused ([bench](https://github.com/niklasdathe/IntuiCAM/blob/main/tests/reference/parts/parts.json)) |
| **Edit real parts** | a part in the chuck can be changed almost like a CAD model | sizes, grooves, chamfers, radii, shoulders, threads and length can be changed from a scan ([rework](https://github.com/niklasdathe/IntuiCAM/blob/main/docs/rework.md)) |
| **Measure what matters** | the lathe knows which sizes decide, and whether it can check them | outside diameters, run-out and some lengths are judged by ISO 14253-1; bores are not seen |
| **Correct by itself** | cutting goes on from the measured part until it is right | one wear correction is offered after the last cut, then the whole program runs again |
| **Remember every part** | shape, measurements and changes stay with the part | changes and cuts are saved beside the scan; there is no common record |

Turning starts from solid bar with known properties, so there is no infill, wall count or layer
height to choose. It also only takes material away: what is too small stays too small. That is why
measuring comes before the last cut, not after it.

## Four ways in

![First page of the lathe screen](images/vision/home.png)

| | You do | You get |
|---|---|---|
| **Make** | open a drawing or a template | the part, with its sizes checked |
| **Modify** | clamp a part, scan it, tap what should change | the same part, changed, everything else untouched |
| **Copy** | scan a part, clamp a bar | another one |
| **Measure** | clamp a part, scan it | its sizes, good or not good |

Manual turning, G-code, cycles and tool tables stay, one press away ([IntuiGUI #245](https://github.com/niklasdathe/IntuiGUI/issues/245)).

Rules for all four:

- **Ask for results, not operations.** *This shaft is too thick*, not *finish turning at 180 m/min*.
- **Every face that exists is to be kept** until someone says otherwise.
- **If it cannot be made, say the smallest change that would make it possible**, and change
  nothing about shape or function without a yes.
- **Say before the start what can be proved.** *In tolerance*, *out of tolerance*, *not proved* and
  *not measured* stay four different answers.
- **The software proposes, a person starts.** While the scanner is a prototype, corrections are
  confirmed by hand, as its file format demands.

## Order of work

![Five phases](images/vision/phases.png)

A phase is done when it works on a real lathe. What needs no hardware may start earlier.

### Phase 1: prove it

*A person without turning knowledge makes a simple part, and its sizes are confirmed by an
instrument that is not part of the lathe.* First part: a stepped shaft ([IntuiDATHE #46](https://github.com/niklasdathe/IntuiDATHE/issues/46)).

| Piece | Today | Issue |
|---|---|---|
| Parts come out complete in simulation | 21 of 45 | [IntuiCAM #632](https://github.com/niklasdathe/IntuiCAM/issues/632), [IntuiCAM #606](https://github.com/niklasdathe/IntuiCAM/issues/606), [IntuiCAM #590](https://github.com/niklasdathe/IntuiCAM/issues/590) |
| Say which sizes can be proved, before the start | known piecemeal | [IntuiCAM #740](https://github.com/niklasdathe/IntuiCAM/issues/740) |
| One card before the start | spread over several steps | [IntuiGUI #246](https://github.com/niklasdathe/IntuiGUI/issues/246) |
| No typed zero | shifted when asked | [IntuiGUI #247](https://github.com/niklasdathe/IntuiGUI/issues/247) |
| Cut again only where it is too big | whole program runs again | [IntuiCAM #738](https://github.com/niklasdathe/IntuiCAM/issues/738) |
| Plans say *proved*, *predicted* or *experimental* | nothing says it | [IntuiCAM #746](https://github.com/niklasdathe/IntuiCAM/issues/746) |
| Standard tools chosen by parts finished without a hand | chosen by a list of jobs | [IntuiLATHE #306](https://github.com/niklasdathe/IntuiLATHE/issues/306), [IntuiLATHE #263](https://github.com/niklasdathe/IntuiLATHE/issues/263) |
| Job goes straight to the lathe | file by hand | [IntuiCAM #676](https://github.com/niklasdathe/IntuiCAM/issues/676) |
| Tools are set | by test cuts, on the virtual lathe | [IntuiLATHE #107](https://github.com/niklasdathe/IntuiLATHE/issues/107) (switch, on hold) |
| Build and characterise the scanner | designed | [IntuiSCAN #135](https://github.com/niklasdathe/IntuiSCAN/issues/135), [IntuiSCAN #177](https://github.com/niklasdathe/IntuiSCAN/issues/177), [IntuiSCAN #209](https://github.com/niklasdathe/IntuiSCAN/issues/209) |
| Build the lathe and its control | designed | [linuxcnc-lathe-sim #84](https://github.com/niklasdathe/linuxcnc-lathe-sim/issues/84), [IntuiLATHE #216](https://github.com/niklasdathe/IntuiLATHE/issues/216), [IntuiLATHE #250](https://github.com/niklasdathe/IntuiLATHE/issues/250) |
| Tests with a lathe that is not perfect | the virtual one is | [linuxcnc-lathe-sim #103](https://github.com/niklasdathe/linuxcnc-lathe-sim/issues/103) |
| User tasks as a lasting test | only geometry is counted | [IntuiDATHE #45](https://github.com/niklasdathe/IntuiDATHE/issues/45) |

### Phase 2: change parts that exist

*A real part is changed without a drawing.*

| Piece | Today | Issue |
|---|---|---|
| Lasting record of the part | separate files | [IntuiCAM #735](https://github.com/niklasdathe/IntuiCAM/issues/735) |
| Requirements and faces to keep, as data | a rule inside the simulation | [IntuiCAM #736](https://github.com/niklasdathe/IntuiCAM/issues/736) |
| From any surface to its size, steps, program lines and measurement | line numbers only | [IntuiDATHE #48](https://github.com/niklasdathe/IntuiDATHE/issues/48) |
| One file to hand on, with everything linked | settings and mesh only | [IntuiCAM #757](https://github.com/niklasdathe/IntuiCAM/issues/757) |
| Find the part again after it was out | zero by hand | [IntuiCAM #741](https://github.com/niklasdathe/IntuiCAM/issues/741) |
| Relative changes, cut here | shorten and move a shoulder | [IntuiCAM #743](https://github.com/niklasdathe/IntuiCAM/issues/743) |
| Clean up a worn face | no | [IntuiCAM #742](https://github.com/niklasdathe/IntuiCAM/issues/742) |
| Copy a part | no | [IntuiCAM #744](https://github.com/niklasdathe/IntuiCAM/issues/744) |
| First page with four results | pages by function | [IntuiGUI #245](https://github.com/niklasdathe/IntuiGUI/issues/245) |

### Phase 3: whole parts that work together

*Inside and outside finished and checked, second side included.*

| Piece | Today | Issue |
|---|---|---|
| Probe for bores, depths, faces | input and moves exist, no probe | [IntuiLATHE #303](https://github.com/niklasdathe/IntuiLATHE/issues/303) |
| Say how parts fit; make the counterpart | ISO 286 classes only | [IntuiCAM #737](https://github.com/niklasdathe/IntuiCAM/issues/737) |
| Measure between roughing and finishing | once, at the end | [IntuiCAM #739](https://github.com/niklasdathe/IntuiCAM/issues/739) |
| Smallest change that makes a part possible | the missing tool is named | [IntuiCAM #747](https://github.com/niklasdathe/IntuiCAM/issues/747) |
| One result from scanner, probe and hand | kept apart | [IntuiSCAN #240](https://github.com/niklasdathe/IntuiSCAN/issues/240) |
| Reference part | chuck rim only | [IntuiSCAN #239](https://github.com/niklasdathe/IntuiSCAN/issues/239) |
| Small set of ways to hold a part | chuck, soft jaws and a generic collet are known | [IntuiLATHE #304](https://github.com/niklasdathe/IntuiLATHE/issues/304) |
| Guided turning round, rear face finished | two set-ups planned, zero by hand | [IntuiCAM #741](https://github.com/niklasdathe/IntuiCAM/issues/741) |

### Phase 4: the lathe looks after itself

| Piece | Issue |
|---|---|
| Learn what this lathe can hold, from its own parts | [IntuiCAM #745](https://github.com/niklasdathe/IntuiCAM/issues/745) |
| Save where the part stands, go on from what is left | [IntuiGUI #248](https://github.com/niklasdathe/IntuiGUI/issues/248), [IntuiCAM #749](https://github.com/niklasdathe/IntuiCAM/issues/749) |
| List of bars and offcuts | [IntuiCAM #748](https://github.com/niklasdathe/IntuiCAM/issues/748) |
| Recognise tools, chucks and bars | [IntuiLATHE #305](https://github.com/niklasdathe/IntuiLATHE/issues/305) |
| Ask in plain words | [IntuiCAM #750](https://github.com/niklasdathe/IntuiCAM/issues/750) |

### Phase 5: small series without a hand

Chuck that closes by itself, bar feed, part catcher, every part measured, wear followed, bad parts
sorted out: [IntuiLATHE #262](https://github.com/niklasdathe/IntuiLATHE/issues/262). Split into issues of its own once phase 3 holds.

### Later than the above

Useful, but they bring a finished real part less close than measuring, holding and correcting.
Their issues stay open and say so in the roadmaps:

- every pass of a thread as real geometry ([IntuiCAM #627](https://github.com/niklasdathe/IntuiCAM/issues/627)); threads are cut and checked without it
- cutting physics at slider speed and chip formation ([IntuiCAM #628](https://github.com/niklasdathe/IntuiCAM/issues/628)), beyond what the planner already uses
- lifelike playback of the cut
- phones and tablets beyond watching ([IntuiCAM #629](https://github.com/niklasdathe/IntuiCAM/issues/629), [IntuiGUI #146](https://github.com/niklasdathe/IntuiGUI/issues/146))
- a controller of our own beyond what the first lathe needs ([IntuiLATHE #258](https://github.com/niklasdathe/IntuiLATHE/issues/258))
- more machines of other makers

## How simple is simple

Aims for the long run. They need real lathes and enough people to be worth anything; how many is
part of [IntuiDATHE #45](https://github.com/niklasdathe/IntuiDATHE/issues/45).

| Measure | Aim |
|---|---|
| **Supported parts finished inside their requirements, without turning knowledge or unplanned help** | **99 % or more** |
| Presses from file to start, lathe ready | 2 or fewer |
| Cutting values, coordinates and tool offsets typed | 0 |
| CAD files needed for a simple change | 0 |
| Operations planned by hand for a supported part | 0 |
| Sizes that matter: check planned, and named when it is not possible | 100 % |
| G-code edited to go on after a stop | 0 |
| First-time users who finish a simple job alone | 95 % or more |

### Twelve user tasks

Every release keeps or improves these. *Today* means on the virtual lathe.

| | Task | Today |
|---|---|---|
| T01 | Make a shaft from a STEP file | yes |
| T02 | Shorten a spacer by 2 mm | yes |
| T03 | Make an existing shaft thinner | yes |
| T04 | Make a shaft fit a measured bushing | with a size worked out by hand |
| T05 | Cut five identical spacers | one at a time |
| T06 | Copy a part | no |
| T07 | Clean up a damaged face | with a size worked out by hand |
| T08 | Make a part that has to be turned round | yes, zero of the second side by hand |
| T09 | Go on after an interruption | planned stops only |
| T10 | Change one face, leave its neighbours alone | yes |
| T11 | Make a part from an odd offcut | no |
| T12 | Correct a size that is too big | yes, by running the whole program again |

## Start small, and say what is proved

The first combination to prove on metal is small on purpose: one aluminium alloy, five bar sizes,
the standard tools, one collet and the 100 mm chuck, one coolant, outside shapes, one clamping.
Brass, plastics, free-cutting steel, stainless and harder steels follow as they are proved.

| Level | Meaning |
|---|---|
| **Proved** | this combination was cut and measured on a real lathe, within its limits |
| **Predicted** | models say it works; not enough measured parts |
| **Experimental** | own values, or no source for them |

Today nothing is proved. This limits what is *promised*, not what the lathe is built for: the
requirement to turn all materials in
[`jobs.yaml`](https://github.com/niklasdathe/IntuiLATHE/blob/main/mechanics/params/jobs.yaml) stays.

## Where the vision meets earlier decisions

Earlier decisions stand until the owner changes them. These are the places where the vision asks
for something else, and what is done until then.

| Vision | Earlier decision | Until decided otherwise |
|---|---|---|
| A probe for workpieces, high on the list, **and** a tool setter | 23 December: wait with buying the touch switch; tools are set with test cuts | designed and simulated, nothing bought. To be checked first: whether the same switch, about EUR 15, can do both ([IntuiLATHE #303](https://github.com/niklasdathe/IntuiLATHE/issues/303)) |
| Collets, soft jaws, mandrel, two fixtures | the whole lathe near EUR 1,000, EUR 2,000 is fine; the estimate is already above it ([price](https://github.com/niklasdathe/IntuiLATHE/blob/main/mechanics/docs/price.md)) | base: the 100 mm chuck and the collet flange that is already in the parts list. Everything else is an extra |
| Recognise accessories, bars and tools | same cost goal | printed codes are looked at first, electronics only if nearly free |
| Deprioritise work on a controller of our own | 27 December: the lathe gets its own controller, the Mesa board is for tests | later than proving the first lathe on the Mesa board; [IntuiLATHE #258](https://github.com/niklasdathe/IntuiLATHE/issues/258) stays open |
| One alloy first | must still turn all materials | order of proving only, see above |
| Second spindle for the rear face | not in the design | later; guided turning round comes first |

## Who does what

| Repository | Share of the vision | Where |
|---|---|---|
| IntuiCAM | the record of the part, requirements, planning, deciding, correcting | [roadmap](https://github.com/niklasdathe/IntuiCAM/blob/main/docs/roadmap.md) |
| IntuiGUI | the four ways in, leading the operator, going on after a stop | [roadmap](https://github.com/niklasdathe/IntuiGUI/blob/main/docs/roadmap.md) |
| IntuiSCAN | independent measurement, reference part, honest uncertainty | [README](https://github.com/niklasdathe/IntuiSCAN#share-of-the-product-vision) |
| IntuiLATHE | holding, probe, tools, recognising, series | [README](https://github.com/niklasdathe/IntuiLATHE#share-of-the-product-vision) |
| linuxcnc-lathe-sim | a virtual lathe with faults, so that correcting and recovering can be tested | [README](https://github.com/niklasdathe/linuxcnc-lathe-sim#share-of-the-product-vision) |
| IntuiDATHE | this page, the user tasks, the first proof on metal | [issues](https://github.com/niklasdathe/IntuiDATHE/issues) |
