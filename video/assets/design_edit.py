"""Assemble the full design film. Run from video/ with the rendered machine and UI clips."""

import json
from pathlib import Path
import subprocess
import sys

story = json.loads(Path("story-design.json").read_text())
out = Path("work/design")
out.mkdir(exist_ok=True, parents=True)
fps = 24
# Reuse only the title, CAD, chessboard and closing scenes of the checked-in 24 fps cut.
# The separate tabletop scanner shot is deliberately excluded.
ranges = {"idea": (0, 107), "cad": (107, 214), "pawn": (347, 454), "end": (454, 560)}
clips = []
for scene in story["scenes"]:
    name = scene["id"]
    clip = out / (name + ".mp4")
    count = round(scene["beats"] * 60 / story["bpm"] * fps)
    if name in ranges:
        start, stop = ranges[name]
        filters = (
            f"trim=start_frame={start}:end_frame={stop},settb=1/24000,"
            f"setpts=(PTS-STARTPTS)*{count}/{stop-start},fps={fps},"
            f"tpad=stop_mode=clone:stop_duration=1,trim=end_frame={count}"
        )
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-i",
                "../docs/images/issues/28/pawn.mp4",
                "-vf",
                filters,
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "16",
                str(clip),
            ],
            check=True,
        )
    if "titles" in sys.argv:
        continue
    actual = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_frames",
            "-of",
            "json",
            str(clip),
        ]
    )
    if int(json.loads(actual)["streams"][0]["nb_frames"]) != count:
        raise ValueError(f"{name} expected {count}, got {actual}")
    clips.append(f"file '{clip.name}'")
if "titles" not in sys.argv:
    (out / "edit.txt").write_text("\n".join(clips) + "\n")
    Path("out").mkdir(exist_ok=True)
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "1",
            "-i",
            str(out / "edit.txt"),
            "-i",
            "work/design.wav",
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            "out/IntuiDATHE.mp4",
        ],
        check=True,
    )
