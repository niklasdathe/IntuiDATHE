"""Film the published UI examples. The screen labels distinguish them from a live run."""

import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

VIDEO = Path(__file__).resolve().parents[1]
OUT = VIDEO / "work/design"
OUT.mkdir(exist_ok=True, parents=True)
STORY = json.loads((VIDEO / "story-design.json").read_text())
CAM = VIDEO.parent / "IntuiCAM/docs/images"
GUI = VIDEO.parent / "IntuiGUI/docs/images"
# Camera targets are fractions of the uncropped image.
SHOTS = {
    "part": (CAM / "part-3d-thread.png", "Open a STEP model in IntuiCAM.", 0.48, 0.54),
    "material": (
        CAM / "theme/dark.png",
        "Set the material and stock size.",
        0.12,
        0.23,
    ),
    "plan": (CAM / "theme/light.png", "Review the planned operations.", 0.89, 0.27),
    "simulate": (
        CAM / "toolpath-edit.png",
        "Follow the tool around the profile.",
        0.55,
        0.50,
    ),
    "gcode": (CAM / "gcode-verified.png", "Check the exported G-code.", 0.42, 0.37),
    "start": (
        GUI / "program-page-checked.png",
        "Check the job in IntuiGUI.",
        0.60,
        0.46,
    ),
    "run": (
        GUI / "machine-page-running.png",
        "Follow the program as it runs.",
        0.50,
        0.26,
    ),
    "compare": (
        CAM / "scan/app_scan_tab.png",
        "Compare the scan with the model.",
        0.48,
        0.62,
    ),
}
CARDS = [
    (CAM / "part-3d-thread.png", "Threads in 3D"),
    (CAM / "back-turning.png", "Back turning"),
    (GUI / "cycles-fix.png", "Machining cycles"),
    (CAM / "machines/default-intui-lathe.png", "Machine settings"),
    (GUI / "tools-page-linuxcnc.png", "Tool setup"),
    (CAM / "gcode-verified.png", "Program checks"),
]


def font(weight, size):
    return ImageFont.truetype(
        f"/usr/share/fonts/truetype/open-sans/OpenSans-{weight}.ttf", size
    )


title, caption, label = font("Bold", 36), font("Regular", 22), font("Bold", 16)


def smooth(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def render(scene):
    name = scene["id"]
    count = round(scene["beats"] * 60 / STORY["bpm"] * 24)
    base = Image.new("RGB", (1280, 720), "#10151c")
    draw = ImageDraw.Draw(base)
    if name == "more":
        head = "More ways to work."
        cards = []
        for path, text in CARDS:
            tile = Image.new("RGB", (372, 254), "#10151c")
            tile.paste(ImageOps.fit(Image.open(path).convert("RGB"), (372, 209)))
            ImageDraw.Draw(tile).text((0, 215), text, font=caption, fill="#faf6eb")
            cards.append(tile)
    else:
        path, head, cx, cy = SHOTS[name]
        img = Image.open(path).convert("RGB")
        w, h = ImageOps.contain(img, (1160, 564)).size
    draw.text((55, 27), head, font=title, fill="#faf6eb")
    draw.text(
        (1220, 55),
        "EXAMPLE SCREENS" if name == "more" else "EXAMPLE SCREEN",
        anchor="rm",
        font=label,
        fill="#f1c47b",
    )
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
            str(OUT / f"{name}.mp4"),
        ],
        stdin=subprocess.PIPE,
    )
    for i in range(count):
        t = i / (count - 1)
        frame = base.copy()
        if name == "more":
            for j, tile in enumerate(cards):
                y = (
                    110
                    + 285 * (j // 3)
                    + round(680 * (1 - smooth((t - 0.05 * j) / 0.10)))
                )
                frame.paste(tile, (55 + 398 * (j % 3), y))
        else:
            zoom = 1 + 0.38 * smooth((t - 0.10) / 0.82)
            x, y = img.width * (1 - 1 / zoom), img.height * (1 - 1 / zoom)
            crop = (cx * x, cy * y, img.width - (1 - cx) * x, img.height - (1 - cy) * y)
            frame.paste(
                img.resize((w, h), Image.Resampling.BICUBIC, box=crop),
                ((1280 - w) // 2, 101),
            )
        proc.stdin.write(frame.tobytes())
    proc.stdin.close()
    if proc.wait():
        raise RuntimeError(name)


if __name__ == "__main__":
    for scene in STORY["scenes"]:
        if scene["kind"] in ("app", "cards"):
            render(scene)
