# The Intui film

[Watch the full design film (MP4, 1:47)](../docs/images/issues/28/IntuiDATHE.mp4)

The enclosure opens at 0:38. At 1:09 the spindle stops, the camera moves inside, and the
green light curtain travels along the pawn while it is still in the chuck. The inset follows
the shadow edge from the head to the base. The beam fades before parting off.

This edition uses the exported IntuiLATHE CAD assembly, example screens from the linked
projects, and the film's original synthesized score. The cuts and scan illustrate the design.
The inset draws the CAD profile progressively. It contains no sensor readings or accuracy claim.

## Rebuild the design film

From `video/` with the submodules checked out, install NumPy, Shapely, PyYAML, Pillow and
ModernGL. The render uses EGL (Mesa software rendering works), Open Sans in the Debian font
directory, Node.js, ffmpeg and ffprobe. Use SolidCraft CLI 0.72.0 on PATH or set
`SOLIDCRAFT_CLI`. The last step reuses the introduction, chessboard and closing scenes
from the checked-in 24 fps CAD preview. It skips that preview's separate scanner scene.

```sh
python3 assets/export_lathe.py ../IntuiLATHE work/lathe 13
python3 assets/design_screens.py
python3 assets/design_machine.py
python3 film/music.py story-design.json work/design.wav
python3 assets/design_edit.py
```

The result is `out/IntuiDATHE.mp4` (1280 × 720, 24 fps). Use `python3 assets/design_machine.py check`
to inspect stills first. The machine exporter caches small groups of independent CAD bodies
in `work/lathe`. Use a new directory when changing SolidCraft versions.

## Full LinuxCNC recording workflow

From an idea to a finished part: a chess pawn is drawn, planned in
IntuiCAM, run from IntuiGUI on LinuxCNC, turned on the Intui lathe, measured by IntuiSCAN and
parted off. Made anew from the current state of every repository with one command:

```
python3 make.py
```

The film lands in `out/intui-film.mp4` (1920 × 1080, 30 pictures a second). The first run also
builds LinuxCNC and takes well over an hour on four cores; later runs reuse what is built.

## Short CAD preview

[Watch the silent preview (MP4, 720p)](../docs/images/issues/28/pawn.mp4)

Render a 23-second silent cut from the pawn sketch, without LinuxCNC, Rust or recorded
app screens. It shows the dimensioned drawing, the profile revolving into a solid, a scan and
the brass pawns on the board. It makes no claim about machining accuracy.

From `video/` with Node.js 20 or newer and ffmpeg installed, run

```sh
npm ci
npx playwright install chromium
node --test film/preview.test.js
node film/render.js . work/preview --preview
ffmpeg -framerate 30 -i work/preview/%05d.jpg -c:v libx264 -pix_fmt yuv420p -movflags +faststart preview.mp4
```

Set `CHROMIUM_PATH` to an existing Chromium executable to skip the browser installation.
The renderer reuses frames in the output directory. Choose a fresh directory after editing
the film. The preview samples the lines and circular arcs in `assets/pawn.json`. The full
film continues to use the finished profile from IntuiCAM.

### How the light curtain is drawn

The transmitter sends parallel green light across the 133 mm gap between windows.
The radial field runs from −8 to 55 mm, following the scanner in
`IntuiLATHE/mechanics/params/components.yaml`. The green source follows the SST-10-G
in `IntuiSCAN/docs/bom/v3-cost.md`. A ray that meets the brass stops at its first
intersection. Only clear rays illuminate the opposite window.

The full film samples the recorded stock at the scanner position. The preview uses the
CAD profile and simplified window housings. The sheet is made visible to explain the
optical path. Brightness and edge softness are illustrative, with no diffraction or
sensor response calculation in this renderer.

## What is real in it, and what is not

Neither the lathe nor the scanner has been built, so there is no camera footage. The film says so
on each picture and at its end.

| In the film | Where it comes from |
|---|---|
| IntuiCAM, IntuiGUI | the apps themselves, clicked through and recorded picture by picture |
| Program, tool changes, slides | the program IntuiCAM posts, run by LinuxCNC on `linuxcnc-lathe-sim`'s Intui lathe, recorded at the servo rate |
| The part getting its shape | the tools' outlines moved along that recording; `make.py` stops if the result is not the planned part |
| The lathe | IntuiLATHE's own CAD scripts, built with SolidCraft |
| The scan | IntuiSCAN's simulated optics and sensor in front of its real evaluation |
| "within … µm" | `intuicam verify`, comparing the recorded run with the model |
| Music | synthesised by `film/music.py` |
| Pawn drawing, chips, chessboard, spindle speed | drawn for the film; the chuck turns slower than it would, so that it can be seen |

## Changing it

| To change | Edit |
|---|---|
| Scenes, their order and length, titles | `story.json` (lengths in beats of the music) |
| What is clicked in the apps | `shots/*.json`: `[verb, arguments…]`, controls by the name on the screen |
| The part | `assets/pawn.json`, a SolidCraft script |
| Machine, tools, material | the constants at the top of `make.py` |
| Cameras and light | `film/stage.js` |

When a button is renamed, the recorder stops and names the one it could not find. Then:

```
python3 make.py --list          # the steps
python3 make.py --from record   # record the apps again, then render
python3 make.py --only film     # titles, cameras or music only
node film/render.js . work/still 60   # one picture, at 60 s
```

Logs are in `work/logs/`, the versions used in `work/versions.json`. To film local changes, put
a link to your checkout into `work/src/` (for instance `work/src/IntuiCAM`); `make.py` then
leaves it as it is.

## What has to be installed

Linux with Python 3 (`numpy`, `scipy`, `pyyaml`, `shapely`, `matplotlib`), Rust, Node.js with Playwright's
Chromium, ffmpeg, a Vulkan driver (Mesa's software one will do) and LinuxCNC's build packages, as
listed in `linuxcnc-lathe-sim/.github/workflows/ci.yml`. LinuxCNC and SolidCraft are fetched into
`work/tools`. To use your own, set `LINUXCNC_DIR`, `LINUXCNC_PYTHON` (the Python it was built
with) or `SOLIDCRAFT_CLI`. The Python has to be the one the distribution's `libboost-python` is built
for: on Ubuntu 24.04 that is `/usr/bin/python3.12`, also when `python3` is a newer one. Set
`CHROMIUM_PATH` to use a Chromium that is already installed.

The automatic setup checks the SolidCraft 0.72.0 x86-64 AppImage against its published SHA-256
before extraction. Its versioned directory keeps older installations separate. Custom paths
must already contain an executable (`bin/rtapi_app` under `LINUXCNC_DIR`, or the file named by
`SOLIDCRAFT_CLI`). Unset the corresponding variable to let the builder install its own copy.
