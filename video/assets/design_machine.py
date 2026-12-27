"""Render illustrative machine motion from the SolidCraft assembly, in spindle coordinates (mm).
Run from video/ after export_lathe.py. No CNC commands are generated or interpreted.
"""

from pathlib import Path
import json
import subprocess
import sys
import math
from collections import defaultdict

from design_scan import scan_pose, smooth

import moderngl as gl
import numpy as np
from PIL import Image, ImageDraw, ImageFont

out = Path("work/design")
out.mkdir(exist_ok=True, parents=True)
W, H = 1280, 720
info = json.loads(Path("work/lathe/lathe.json").read_text())
mesh = np.memmap("work/lathe/lathe.bin", mode="r", dtype="<f4").reshape(-1, 6)
story = json.loads(Path("story-design.json").read_text())
profile = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            """
import {previewProfile} from './film/profile.js';
import fs from 'node:fs';
console.log(JSON.stringify(previewProfile(JSON.parse(fs.readFileSync('assets/pawn.json')))));
""",
        ]
    )
)
ctx = gl.create_standalone_context(backend="egl")
fb = ctx.simple_framebuffer((W, H))
fb.use()
ctx.enable(gl.DEPTH_TEST | gl.BLEND)
ctx.blend_func = gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA
program = ctx.program(
    vertex_shader="""#version 330
uniform mat4 view, model;
in vec3 pos, normal, color;
out vec3 N,C,P,local;
void main(){
  local=pos; P=(model*vec4(pos,1)).xyz;
  N=mat3(model)*normal; C=color;
  gl_Position=view*vec4(P,1);
}""",
    fragment_shader="""#version 330
uniform vec3 eye;
uniform float radius, power, fog;
uniform int kind;
uniform sampler2D screen;
uniform vec3 screenLo,screenSpan;
in vec3 N,C,P,local;
out vec4 result;
void main(){
  vec3 v=normalize(eye-P), n=normalize(N);
  if(dot(n,v)<0.) n=-n;
  vec3 l=normalize(vec3(.32,1.,.51)), h=normalize(l+v);
  vec3 r=reflect(-v,n);
  float sky=dot(n,normalize(vec3(1.,1.,0.)));
  float sheen=pow(max(0.,dot(n,h)),48.);
  float strip=pow(max(0.,1.-abs(dot(r,normalize(vec3(.5,.8,.25)))-.54)),16.);
  vec3 lit=C*(.47+.19*sky+.53*max(dot(l,n),0.))+.16*sheen+.09*strip;
  if(kind==4){
    vec3 uv=(local-screenLo)/screenSpan;
    result=texture(screen,vec2(uv.z,1.-uv.x));return;
  }
  if(kind==1){
    float gold=.41+.28*sky+.78*strip+.5*sheen+.35*pow(1.-abs(r.z),5.);
    lit=vec3(1.,.74,.32)*gold+vec3(.35,.34,.25)*pow(strip,3.);
    if(power>0. && P.x<0.) lit+=vec3(.06,.9,.28)*power*exp(-abs(P.z-radius)*3.)*max(-n.x,0.);
  }
  if(kind==2){
    float y=abs(local.y), reach=sqrt(max(0.,radius*radius-y*y));
    float litRay=local.x<0.?step(reach,-local.x):smoothstep(radius-.14,radius+.14,y);
    float win=exp(-1.5*(66.5-abs(local.x)));
    float alpha=(.19+.81*win)*power*litRay;
    result=vec4(.19,1.,.46,alpha);return;
  }
  if(kind==3) {result=vec4(.56,.78,.88,.15);return;}
  result=vec4(mix(lit,vec3(.065,.083,.11),smoothstep(fog,3.8*fog,length(eye-P))),1.);
}""",
)


def unit(v):
    return v / np.linalg.norm(v)


def move(x=0, y=0, z=0, a=0):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0, x], [s, c, 0, y], [0, 0, 1, z], [0, 0, 0, 1.0]])


def matrix(key, m):
    program[key].write(m.T.astype("f4").tobytes())


def camera(target, offset, fov):
    # World right = spindle Z, up = (X+Y)/sqrt(2), front = (Y-X)/sqrt(2).
    right, up, front = (
        np.array([0, 0, 1.0]),
        unit(np.array([1.0, 1.0, 0])),
        unit(np.array([-1.0, 1.0, 0])),
    )
    basis = np.stack([right, up, front], axis=1)
    at = basis @ target
    eye = at + basis @ offset
    z = unit(eye - at)
    x = unit(np.cross(up, z))
    y = np.cross(z, x)
    v = np.eye(4)
    v[:3, :3] = np.array([x, y, z])
    v[:3, 3] = -v[:3, :3] @ eye
    f = 1 / math.tan(math.radians(fov / 2))
    matrix(
        "view",
        np.array(
            [[f * H / W, 0, 0, 0], [0, f, 0, 0], [0, 0, -1.0002, -2.0], [0, 0, -1.0, 0]]
        )
        @ v,
    )
    program["eye"].value = tuple(eye)
    program["fog"].value = float(np.linalg.norm(offset) * 1.12)


def buffer(data):
    vbo = ctx.buffer(np.asarray(data, dtype="f4").tobytes())
    vao = ctx.vertex_array(program, [(vbo, "3f 3f 3f", "pos", "normal", "color")])
    return vao, vbo


def draw(batch, m, kind=0):
    matrix("model", m)
    program["kind"].value = kind
    batch[0].render()


parts = defaultdict(list)
for body in info["bodies"]:
    name = body["name"]
    # Wiring inside the drive bays is hidden by the covers. Keep the exposed head cables.
    if name == "scan_beam" or name.startswith("cable_"):
        continue
    i = body["start"]
    a = mesh[i : i + body["count"]]
    group = body["moves"]
    if name == "display_glass":
        group = "screen"
        program["screenLo"].value = tuple(a[:, :3].min(0))
        program["screenSpan"].value = tuple(np.maximum(np.ptp(a[:, :3], axis=0), 0.001))
    elif name.startswith("scan_") and name != "scan_pocket":
        group = "scanner"
    elif body["opacity"] < 1:
        group = "glass"
    color = np.array(list(bytes.fromhex(body["color"].strip("#")))) / 255
    if name in ("scan_rx", "scan_tx"):
        color = [0.26, 0.34, 0.42]
    if "insert" in name:
        color = [0.98, 0.7, 0.21]
    parts[group].append(
        np.column_stack([a, np.broadcast_to(color, (len(a), 3))]).astype("f4")
    )
groups = {k: buffer(np.concatenate(v)) for k, v in parts.items()}
del parts
screen_image = Image.open("../IntuiGUI/docs/images/machine-page-ready.png").convert(
    "RGB"
)
texture = ctx.texture(screen_image.size, 3, screen_image.tobytes())
texture.build_mipmaps()
texture.use(0)
# The scanner CAD contains the housing envelopes. Add the window faces between
# the ±68.5 mm tube faces and the ±66.5 mm optical gap (components.yaml).
windows = []
for sign in [-1, 1]:
    for x0, x1, y0, y1, z0, z1, color in [
        (66.6, 68.5, -10, 57, -4, 4, [0.075, 0.095, 0.105]),
        (66.5, 66.6, -8, 55, -1.2, 1.2, [0.14, 0.28, 0.22]),
    ]:
        for axis in range(3):
            for face in [0, 1]:
                n = np.zeros(3)
                n[axis] = 2 * face - 1
                for a, b in [(0, 0), (1, 0), (1, 1), (0, 0), (1, 1), (0, 1)]:
                    u, v, w = np.roll([face, a, b], axis)
                    windows.append(
                        [
                            sign * (x0 + u * (x1 - x0)),
                            y0 + v * (y1 - y0),
                            z0 + w * (z1 - z0),
                            *n,
                            *color,
                        ]
                    )
window_batch = buffer(windows)
beam = buffer(
    [
        [x, y, 0, 0, 0, 1, 1, 1, 1]
        for x, y in [
            (-66.5, -8),
            (66.5, -8),
            (66.5, 55),
            (-66.5, -8),
            (66.5, 55),
            (-66.5, 55),
        ]
    ]
)
jaw = info["jaw_z"]
end = jaw + 50
mid = end - 21
zs = np.linspace(-51, 0, 511)
radii = np.interp(zs, *np.array(profile[::-1]).T)
radii[zs < -42] = 13
radii[-1] = 2.5


def brass(r):
    # Close the flat front face, with normals following the turned surface.
    z = np.r_[zs, 0.0] + end
    rad = np.r_[r, 0.0]
    a = np.linspace(0, math.tau, 65)
    c, s = np.cos(a), np.sin(a)
    dz = np.gradient(z)
    dr = np.gradient(rad)
    norm = np.hypot(dz, dr)
    data = np.ones((len(z), len(a), 9), "f4")
    data[:, :, 0] = rad[:, None] * c
    data[:, :, 1] = rad[:, None] * s
    data[:, :, 2] = z[:, None]
    data[:, :, 3] = (dz / norm)[:, None] * c
    data[:, :, 4] = (dz / norm)[:, None] * s
    data[:, :, 5] = (-dr / norm)[:, None]
    va = ctx.buffer(data.tobytes())
    geo = ctx.vertex_array(
        program, [(va, "3f 3f 3f", "pos", "normal", "color")], indices
    )
    return geo, va


base = (np.arange(len(zs))[:, None] * 65 + np.arange(64)).ravel()
indices = ctx.buffer((base[:, None] + [0, 1, 65, 1, 66, 65]).astype("u4").tobytes())


font = lambda name, n: ImageFont.truetype(
    "/usr/share/fonts/truetype/open-sans/OpenSans-" + name + ".ttf", n
)
big, small, label = font("Bold", 39), font("Regular", 22), font("Bold", 16)


def title(scene):
    im = Image.new("RGBA", (W, H))
    d = ImageDraw.Draw(im)
    for y in range(500, H):
        d.line((0, y, W, y), fill=(6, 12, 19, int(240 * smooth((y - 500) / 190))))
    d.text((55, 593), scene["head"], font=big, fill="#fffaf1")
    note = {
        "lathe": "IntuiLATHE   /   Enclosed desktop CNC lathe",
        "rough": "The first passes leave a small allowance for finishing.",
        "finish": "The tool follows the curved profile from head to base.",
        "scan": "The light curtain sweeps the pawn while it stays in the chuck.",
        "part-off": "A narrow tool cuts through the brass behind the base.",
    }
    d.text((57, 657), note[scene["id"]], font=small, fill="#e4e6eb")
    d.text((1220, 670), "DESIGN ANIMATION", anchor="rm", font=label, fill="#f7c97b")
    return im


def machine(scene, t, overlay):
    mode = scene["id"]
    k = smooth(t)
    scan = mode == "scan"
    reveal = mode == "lathe"
    partoff = mode == "part-off"
    fb.clear(0.075, 0.091, 0.115, 1)
    r = radii.copy()
    station = next(
        i
        for i, s in enumerate(info["stations"])
        if s and s["kind"] == ("parting" if partoff else "turning")
    )
    tip = info["stations"][station]["tip"]
    poses = info["pose"]
    speed = math.tau * t * 6
    if reveal:
        r[:] = 13
        camera(
            [165, 30, 0],
            [
                2100 * math.sin(-0.54 + 0.81 * k),
                830 - 260 * k,
                2140 * math.cos(-0.54 + 0.81 * k),
            ],
            29,
        )
        tx, tz = 60, 350
    elif scan:
        # Keep the scanner attached to the Z carriage. Aim down the gap between its arms.
        push = smooth(t / 0.36)
        beam_z, tz, power = scan_pose(t, end, 42, info["beam_dz"])
        tx, z = 65, beam_z - end
        camera(
            [mid + 12, 12, 0], [164 - 39 * push, 234 - 67 * push, 382 - 255 * push], 32
        )
        speed = 0
    else:
        z = -42 * smooth((t - 0.05) / 0.86)
        if mode == "rough":
            # Successive longitudinal roughing passes. Retract before the rapid return.
            passno = min(2, int(t * 3))
            f = t * 3 - passno
            z = 2 - 44 * smooth(f / 0.78) + 44 * smooth((f - 0.83) / 0.17)
            layer = 13 - (passno + 1) * 3
            previous = np.maximum(r + 0.65, layer + 3)
            r = np.where(
                (zs >= z) | (f >= 0.78), np.maximum(r + 0.65, layer), previous
            ).clip(max=13)
            contact = max(layer, float(np.interp(z, zs, radii)) + 0.65)
            tx = contact + (15 - contact) * smooth((f - 0.78) / 0.05)
        elif partoff:
            z = -43.2
            tx = 14 * (1 - smooth((t - 0.08) / 0.89))
            r[(zs >= -44.5) & (zs < -42)] = min(tx, 13)
        else:
            r = np.where(zs >= z, r, np.minimum(13, r + 0.65))
            tx = float(np.interp(z, zs, radii))
        tz = end + z - tip[1]
        camera(
            [mid, 1, 0],
            [62 - 39 * k, 73, 170 - 27 * k] if not partoff else [24, 92, 198],
            26,
        )
    program["power"].value = 0.0
    transforms = {
        "static": move(),
        "z": move(z=tz - poses["z"]),
        "x": move(x=tx - poses["x"], z=tz - poses["z"]),
        "spindle": move(a=speed),
        "turret": move(tx + info["tip_r"], 0, tz),
        "disc": move(tx + info["tip_r"], 0, tz, -station * math.pi / 4),
    }
    for g, m in transforms.items():
        if g in groups:
            draw(groups[g], m)
    if reveal or scan:
        draw(groups["scanner"], transforms["z"])
    if reveal:
        if "screen" in groups:
            draw(groups["screen"], move(), 4)
        x, y = info["hinge"].values()
        lid = move(x, y) @ move(a=-1.36 * smooth((t - 0.46) / 0.46)) @ move(-x, -y)
        if "lid" in groups:
            draw(groups["lid"], lid)
        if "glass" in groups:
            draw(groups["glass"], lid, 3)
    if scan:
        draw(window_batch, move(z=end + z))
        program["power"].value = power
        program["radius"].value = end + z
    bar = brass(r)
    draw(bar, move(), 1)
    for ob in bar:
        ob.release()
    if scan:
        program["radius"].value = float(np.interp(z, zs, r, right=0))
        draw(beam, move(z=end + z), 2)
    image = Image.frombytes("RGB", (W, H), fb.read(components=3), "raw", "RGB", 0, -1)
    image.paste(overlay, (0, 0), overlay)
    if scan and t > 0.15:
        trace = Image.new("RGBA", (312, 146), (0, 0, 0, 0))
        pen = ImageDraw.Draw(trace)
        pen.rounded_rectangle((0, 0, 311, 145), radius=12, fill=(10, 18, 26, 220))
        pen.text((20, 13), "INTUISCAN   /   EDGE PROFILE", fill="#dbf4ea", font=label)
        # Match the orientation of the work in the chuck, base left, face right.
        line = [
            (24 + (q + 42) * 6.25, 121 - rad * 5.6)
            for q, rad in zip(zs, radii)
            if q >= -42
        ]
        pen.line((24, 121, 287, 121), fill="#667780", width=1)
        pen.line(line, fill="#77818b", width=2)
        x = 24 + (min(0, z) + 42) * 6.25
        if z <= 0:
            pen.line(
                [p for p in line if p[0] >= x] + [line[-1]], fill="#65ed9a", width=4
            )
            y = 121 - float(np.interp(z, zs, radii)) * 5.6
            pen.line((x, 43, x, 121), fill="#90fbb0", width=2)
            pen.ellipse((x - 5, y - 5, x + 5, y + 5), fill="#e8fff3")
        alpha = trace.getchannel("A").point(lambda a: a * smooth((t - 0.15) / 0.1))
        image.paste(trace, (920, 42), alpha)
    return image


for scene in story["scenes"]:
    if scene["kind"] != "lathe":
        continue
    name = scene["id"]
    if len(sys.argv) > 1 and name not in sys.argv and "check" not in sys.argv:
        continue
    overlay = title(scene)
    if "check" in sys.argv:
        for i in (
            [0, 75] if name == "lathe" else [8, 36, 57, 79] if name == "scan" else [55]
        ):
            machine(scene, i / 100, overlay).save(out / f"{name}-{i}.jpg", quality=94)
        continue
    count = round(scene["beats"] * 60 / story["bpm"] * 24)
    proc = subprocess.Popen(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            "-s",
            "1280x720",
            "-r",
            "24",
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
            str(out / f"{name}.mp4"),
        ],
        stdin=subprocess.PIPE,
    )
    for i in range(count):
        proc.stdin.write(machine(scene, i / (count - 1), overlay).tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError(name)
    print(name, count, flush=True)
