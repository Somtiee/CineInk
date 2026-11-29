"""Validate the pre-rendered flagship media (Prompt 9).

    python services/voice/validate_media.py apps/web/public/media/flagship [--frames OUTDIR]

- Probes each MP4 with PyAV (libavformat; the same library ffprobe uses): container
  duration, codecs, resolution, frame rate, pixel format, audio rate/channels, subtitle
  streams, title/comment metadata.
- Checks A/V sync from the ENCODED audio: for every SRT cue, measures where speech energy
  actually starts relative to the cue start (onset offset in ms).
- Extracts frames at key moments with FFmpeg for visual inspection.
- Opens the PDF with pypdf: page count, physical page size (mm), metadata, images per page.
- Re-hashes every file in manifest.json.
Writes validation.json next to the media. Exit 1 on any failed check.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

import av
import numpy as np
from pypdf import PdfReader


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_srt(text: str) -> list[dict]:
    cues = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = block.strip().splitlines()
        if len(lines) < 3:
            continue
        m = re.match(r"(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)", lines[1])
        if not m:
            continue
        g = [int(x) for x in m.groups()]
        cues.append({"start": g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000, "end": g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000, "text": " ".join(lines[2:])})
    return cues


def probe(path: Path) -> dict:
    with av.open(str(path)) as c:
        info = {"duration": round(float(c.duration) / av.time_base, 3) if c.duration else None, "format": c.format.name,
                "title": c.metadata.get("title"), "comment": c.metadata.get("comment"), "streams": []}
        for s in c.streams:
            d = {"type": s.type, "codec": s.codec_context.name if s.codec_context else None}
            if s.type == "video":
                d.update(width=s.codec_context.width, height=s.codec_context.height, pix_fmt=s.codec_context.pix_fmt,
                         fps=round(float(s.average_rate), 3) if s.average_rate else None, frames=s.frames,
                         duration=round(float(s.duration * s.time_base), 3) if s.duration else None)
            elif s.type == "audio":
                d.update(sample_rate=s.codec_context.sample_rate, channels=s.codec_context.channels,
                         duration=round(float(s.duration * s.time_base), 3) if s.duration else None)
            elif s.type == "subtitle":
                d.update(language=s.metadata.get("language"))
            info["streams"].append(d)
    return info


def decode_audio(path: Path, rate: int = 16000) -> np.ndarray:
    out = []
    with av.open(str(path)) as c:
        a = next(s for s in c.streams if s.type == "audio")
        rs = av.AudioResampler(format="s16", layout="mono", rate=rate)
        for frame in c.decode(a):
            for f in rs.resample(frame):
                out.append(f.to_ndarray().reshape(-1))
        for f in rs.resample(None):
            out.append(f.to_ndarray().reshape(-1))
    return np.concatenate(out).astype(np.float32) / 32768.0


def sync_check(audio: np.ndarray, cues: list[dict], rate: int = 16000) -> dict:
    """Speech onset vs cue start. The bed/music floor is estimated from the quietest 30 % of 20 ms windows."""
    win = int(0.02 * rate)
    n = len(audio) // win
    rms = np.sqrt(np.mean(audio[: n * win].reshape(n, win) ** 2, axis=1))
    floor = float(np.percentile(rms, 30))
    offsets = []
    for c in cues:
        a = max(0, int((c["start"] - 0.5) / 0.02))
        b = min(n, int((c["start"] + 0.8) / 0.02))
        seg = rms[a:b]
        thr = max(floor * 4, float(np.percentile(rms, 75)) * 0.5)
        hits = np.nonzero(seg > thr)[0]
        if hits.size == 0:
            offsets.append(None)
            continue
        onset = (a + int(hits[0])) * 0.02
        offsets.append(round((onset - c["start"]) * 1000))
    measured = [o for o in offsets if o is not None]
    return {
        "cues": len(cues),
        "measured": len(measured),
        "onsetOffsetsMs": offsets,
        "maxAbsOffsetMs": max((abs(o) for o in measured), default=None),
        "medianOffsetMs": float(np.median(measured)) if measured else None,
        "pass": len(measured) == len(cues) and all(abs(o) <= 150 for o in measured),
        "method": "RMS onset of the encoded AAC track vs SRT cue start; ±150 ms tolerance (Kokoro clips are trimmed to 80 ms of lead silence)",
    }


def extract_frames(ffmpeg: str, mp4: Path, times: list[float], outdir: Path, tag: str) -> list[str]:
    outdir.mkdir(parents=True, exist_ok=True)
    saved = []
    for t in times:
        p = outdir / f"{tag}-{t:06.2f}s.png"
        subprocess.run([ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-ss", f"{t:.3f}", "-i", str(mp4), "-frames:v", "1", str(p)], check=True)
        saved.append(p.name)
    return saved


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("media", type=Path)
    ap.add_argument("--frames", type=Path)
    a = ap.parse_args(argv)
    import imageio_ffmpeg

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    media = a.media
    manifest = json.loads((media / "manifest.json").read_text(encoding="utf-8"))
    report: dict = {"tool": f"PyAV {av.__version__} (libavformat {'.'.join(map(str, av.library_versions['libavformat']))}) + pypdf", "checks": {}}
    ok = True

    # Manifest integrity
    bad = []
    for it in manifest["items"]:
        p = media / it["url"].removeprefix("/media/flagship/")
        if not p.exists() or sha256(p) != it["sha256"] or p.stat().st_size != it["bytes"]:
            bad.append(it["id"])
    report["checks"]["manifest"] = {"items": len(manifest["items"]), "mismatched": bad, "pass": not bad}
    ok &= not bad

    # PDF
    pdf = media / "the-last-lighthouse.pdf"
    if pdf.exists():
        r = PdfReader(str(pdf))
        sizes = sorted({(round(float(p.mediabox.width) / 72 * 25.4, 1), round(float(p.mediabox.height) / 72 * 25.4, 1)) for p in r.pages})
        imgs = [len(p.images) for p in r.pages]
        meta = r.metadata or {}
        pdf_ok = len(r.pages) > 0 and len(r.pages) % 4 == 0 and all(i >= 1 for i in imgs) and sizes == [(174.7, 266.8)]
        report["checks"]["pdf"] = {"pages": len(r.pages), "pageSizesMm": sizes, "expectedMm": [174.7, 266.8], "imagesPerPage": imgs,
                                   "title": meta.get("/Title"), "author": meta.get("/Author"), "producer": meta.get("/Producer"),
                                   "encrypted": r.is_encrypted, "pass": pdf_ok}
        ok &= pdf_ok

    # Video
    srt = media / "the-last-lighthouse.srt"
    cues = parse_srt(srt.read_text(encoding="utf-8")) if srt.exists() else []
    for mp4 in sorted(media.glob("*.mp4")):
        info = probe(mp4)
        v = next(s for s in info["streams"] if s["type"] == "video")
        au = next((s for s in info["streams"] if s["type"] == "audio"), None)
        subs = [s for s in info["streams"] if s["type"] == "subtitle"]
        vertical = v["height"] > v["width"]
        expect = (1080, 1920) if vertical else (1920, 1080)
        aud = decode_audio(mp4)
        sync = sync_check(aud, cues)
        checks = {
            "resolution": (v["width"], v["height"]) == expect,
            "h264_yuv420p": v["codec"] == "h264" and v["pix_fmt"] == "yuv420p",
            "fps30": abs((v["fps"] or 0) - 30) < 0.01,
            "aac_48k_stereo": bool(au) and au["codec"] == "aac" and au["sample_rate"] == 48000 and au["channels"] == 2,
            "av_duration_match": bool(au) and abs((au["duration"] or 0) - (v["duration"] or 0)) < 0.1,
            "subtitles": (len(subs) == 1 and subs[0]["codec"] == "mov_text") if not vertical else True,
            "sync": sync["pass"],
            "audioNotSilent": float(np.sqrt(np.mean(aud**2))) > 0.005,
        }
        frames = []
        if a.frames:
            dur = info["duration"] or 0
            times = [2.6, 6.0, 9.5, 20.0, 33.0, 45.0, 60.0, max(0, dur - 3.5)]
            frames = extract_frames(ffmpeg, mp4, [t for t in times if t < dur], a.frames, mp4.stem)
        report["checks"][mp4.name] = {"probe": info, "sync": sync, "checks": checks, "pass": all(checks.values()), "frames": frames}
        ok &= all(checks.values())

    report["pass"] = bool(ok)
    (media / "validation.json").write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print(json.dumps({k: (v.get("pass") if isinstance(v, dict) else v) for k, v in report["checks"].items()}, indent=1), "\nALL PASS" if ok else "\nFAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
