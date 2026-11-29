"""Motion comic renderer using the FFmpeg CLI (CPU; available on the Vast image via apt).

Per clip: still image → zoompan camera move → scale/pad to target aspect; optional
narration WAV per clip. Clips are concatenated into one H.264/AAC MP4.
"""
from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

from ..schemas import MotionRequest

SIZES = {"16:9": (1280, 720), "9:16": (720, 1280)}


def zoompan(camera: str, frames: int, w: int, h: int, fps: int) -> str:
    c = "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
    z = {
        "push-in": f"z='1.05+0.15*on/{frames}':{c}",
        "pull-out": f"z='1.2-0.15*on/{frames}':{c}",
        "pan-left": f"z=1.15:x='(iw-iw/zoom)*(1-on/{frames})':y='ih/2-(ih/zoom/2)'",
        "pan-right": f"z=1.15:x='(iw-iw/zoom)*on/{frames}':y='ih/2-(ih/zoom/2)'",
        "tilt-up": f"z=1.15:x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/{frames})'",
        "tilt-down": f"z=1.15:x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*on/{frames}'",
    }.get(camera, f"z=1.05:{c}")
    return f"zoompan={z}:d={frames}:s={w}x{h}:fps={fps}"


class FFmpegMotion:
    name, model, gpu_backed = "ffmpeg", "ffmpeg", False

    def __init__(self) -> None:
        self.bin = shutil.which("ffmpeg")
        if not self.bin:
            raise RuntimeError("ffmpeg not found on PATH")

    def render(self, req: MotionRequest, images: list[Path], audio: list[Optional[Path]], out: Path) -> float:
        w, h = SIZES[req.aspect]
        total = 0.0
        with tempfile.TemporaryDirectory() as td:
            parts: list[Path] = []
            for i, (clip, img, aud) in enumerate(zip(req.clips, images, audio)):
                frames = max(1, round(clip.duration_sec * req.fps))
                part = Path(td) / f"p{i:03d}.mp4"
                # Upscale first so zoompan has pixels to crop into, then cover-crop to target.
                vf = f"scale={w * 2}:{h * 2}:force_original_aspect_ratio=increase,crop={w * 2}:{h * 2},{zoompan(clip.camera, frames, w, h, req.fps)},format=yuv420p"
                cmd = [self.bin, "-y", "-loglevel", "error", "-loop", "1", "-i", str(img)]
                if aud:
                    cmd += ["-i", str(aud)]
                else:
                    cmd += ["-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono"]
                cmd += ["-vf", vf, "-t", f"{clip.duration_sec:.3f}", "-r", str(req.fps), "-c:v", "libx264", "-preset", "veryfast",
                        "-c:a", "aac", "-ar", "24000", "-ac", "1", "-af", "apad", "-shortest", str(part)]
                subprocess.run(cmd, check=True, timeout=300)
                parts.append(part)
                total += clip.duration_sec
            lst = Path(td) / "list.txt"
            lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in parts), encoding="utf-8")
            subprocess.run([self.bin, "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                            "-movflags", "+faststart", str(out)], check=True, timeout=300)
        return total
