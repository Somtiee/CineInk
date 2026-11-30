"""QA + packaging: probe every deliverable (PyAV/libavformat), full-decode integrity check with FFmpeg,
EBU R128 loudness, representative frame extraction, narration stem + SRT export, production manifest."""
import hashlib, json, shutil, subprocess, sys, time
from pathlib import Path

import av
import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).parent))
import compose as C

HERE = Path(__file__).parent; OUT = HERE.parent; SEG = HERE / "segments"; QA = HERE / "frames" / "qa"
QA.mkdir(parents=True, exist_ok=True)


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def probe(p):
    c = av.open(str(p)); info = {"format": c.format.name, "durationSec": round(c.duration / 1e6, 3) if c.duration else None, "streams": []}
    for s in c.streams:
        d = {"type": s.type, "codec": s.codec_context.name}
        if s.type == "video":
            cc = s.codec_context
            d.update(width=cc.width, height=cc.height, fps=float(s.average_rate) if s.average_rate else None, pix_fmt=cc.pix_fmt,
                     profile=cc.profile, frames=s.frames, color_space=str(cc.colorspace), color_range=str(cc.color_range))
        if s.type == "audio":
            d.update(sample_rate=s.codec_context.sample_rate, channels=s.codec_context.channels, layout=s.codec_context.layout.name)
        if s.type == "subtitle":
            d.update(language=s.language)
        info["streams"].append(d)
    c.close()
    return info


def decode_check(p):
    r = subprocess.run([C.FF, "-hide_banner", "-v", "error", "-i", str(p), "-f", "null", "-"], capture_output=True, text=True)
    return {"ok": r.returncode == 0 and not r.stderr.strip(), "errors": r.stderr.strip()[:500]}


def loudness(p):
    r = subprocess.run([C.FF, "-hide_banner", "-i", str(p), "-af", "loudnorm=I=-16:TP=-1.5:print_format=json", "-vn", "-f", "null", "-"], capture_output=True, text=True)
    js = json.loads(r.stderr[r.stderr.rfind("{"): r.stderr.rfind("}") + 1])
    return {"integratedLUFS": float(js["input_i"]), "truePeakDBTP": float(js["input_tp"]), "LRA": float(js["input_lra"])}


def frames(p, times, tag, scale=960):
    out = []
    for t in times:
        f = QA / f"{tag}-{t:06.2f}.jpg"
        subprocess.run([C.FF, "-hide_banner", "-v", "error", "-y", "-ss", str(t), "-i", str(p), "-frames:v", "1", "-vf", f"scale={scale}:-2", "-q:v", "3", str(f)], check=True)
        out.append(str(f.relative_to(OUT)).replace("\\", "/"))
    return out


def entry(p, kind, extra=None):
    p = Path(p)
    e = {"file": p.name, "kind": kind, "bytes": p.stat().st_size, "MB": round(p.stat().st_size / 1e6, 2), "sha256": sha(p)}
    if p.suffix in (".mp4", ".wav"):
        e["probe"] = probe(p); e["decode"] = decode_check(p)
        if any(s["type"] == "audio" for s in e["probe"]["streams"]):
            e["loudness"] = loudness(p)
    if p.suffix in (".jpg", ".png"):
        from PIL import Image
        im = Image.open(p); e["size"] = list(im.size)
    if extra:
        e.update(extra)
    return e


def narration_stem(name, dst):
    tl = json.loads((SEG / f"{name}-timeline.json").read_text())
    N = int(tl["duration"] * C.SR)
    y = C.narration_track(tl, N)
    sf.write(dst, y, C.SR, subtype="PCM_24")
    return tl


if __name__ == "__main__":
    t0 = time.time()
    tl = narration_stem("main", OUT / "cineink-narration.wav")
    shutil.copy(SEG / "main.srt", OUT / "cineink-subtitles.srt")
    for n in ("teaser", "vertical"):
        if (SEG / f"{n}.srt").exists():
            shutil.copy(SEG / f"{n}.srt", HERE / f"cineink-{n}.srt")
    deliv = []
    main = OUT / "cineink-hackathon-demo-1080p.mp4"
    acts = {a["act"]: round(a["start"], 2) for a in tl["acts"]}
    if main.exists():
        times = [1.5, 8, 15.5] + [a["start"] + 1.2 for a in tl["acts"][1:]] + [a["start"] + (a["end"] - a["start"]) * 0.6 for a in tl["acts"][1:]] + [tl["duration"] - 3]
        deliv.append(entry(main, "main video", {"frames": frames(main, sorted(times), "main"), "actStarts": acts}))
    for f, kind, tag in [("cineink-social-teaser-1080p.mp4", "social teaser 16:9", "teaser"), ("cineink-social-vertical.mp4", "social vertical 9:16", "vertical"),
                         ("cineink-live-evidence.mp4", "technical evidence reel (uncut saved outputs)", "evidence")]:
        p = OUT / f
        if p.exists():
            d = probe(p)["durationSec"]
            deliv.append(entry(p, kind, {"frames": frames(p, [1.5, d * 0.25, d * 0.5, d * 0.75, d - 2], tag, 540 if tag == "vertical" else 960)}))
    for f, kind in [("cineink-thumbnail.jpg", "thumbnail"), ("cineink-poster.png", "poster"), ("cineink-subtitles.srt", "subtitles (main)"),
                    ("cineink-narration.wav", "narration stem (main, 48 kHz)"), ("cineink-narration-script.md", "narration script")]:
        if (OUT / f).exists():
            deliv.append(entry(OUT / f, kind))
    narr = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
    lines_meta = json.loads((C.AUD / "lines.json").read_text())
    manifest = {
        "title": "CINEINK — From imagination to motion. Hackathon demo (Vast Fall 2026 Showcase)",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "deliverables": deliv,
        "notProduced": {"cineink-hackathon-demo-4k.mp4": "Skipped on purpose. Source panel art is 832–1344 px per side (SDXL output) and UI captures are 2880×1620, so a 4K master would be an upscale, not native 4K detail."},
        "pipeline": {
            "capture": "Playwright (Chromium) against https://cineink.vercel.app (demo mode) at 1920×1080 @1.5x and 390×844 @3x; scripts production/capture.mjs, cards.mjs, plates.mjs, posters.mjs",
            "composition": "production/compose.py: PIL compositing piped as raw RGB to FFmpeg 9.0.2 (imageio-ffmpeg build) libx264 High, CRF 17, preset slow, BT.709 limited range, yuv420p, 30 fps, AAC-LC 192 kb/s 48 kHz stereo, +faststart",
            "narration": f"Kokoro-82M (hexgrad/Kokoro-82M, Apache-2.0) via kokoro 0.9.4 on CPU, voice {narr['voice']} @ {narr['speed']}; {len(lines_meta)} lines, {sum(v['dur'] for v in lines_meta.values()):.1f} s of speech, {sum(v['cpu_s'] for v in lines_meta.values()):.0f} s CPU synthesis",
            "music": "Original score synthesized in code (production/compose.py score(): D-minor pad, bass, plucked arpeggio, soft pulse, algorithmic reverb). No samples, no third-party music.",
            "sfx": "Code-synthesized whooshes (filtered noise) and impacts (pitched sine). No third-party sound.",
            "loudness": "Two-pass EBU R128 loudnorm to -16 LUFS integrated, -1.5 dBTP",
            "fonts": "Instrument Serif, Instrument Sans, JetBrains Mono (SIL OFL), loaded from the deployed site",
            "tools": "ffprobe is not installed on this machine; probing uses PyAV 19 (libavformat, the library behind ffprobe) plus a full FFmpeg decode pass per file",
        },
        "sources": {
            "appCaptures": "production/captures/*.png — real renders of the public demo build, captured " + time.strftime("%Y-%m-%d"),
            "gpuArt": "apps/web/public/demo/flagship/*.png — SDXL + IP-Adapter Plus renders from the Vast.ai RTX 3090 session (2026-11-29), human-accepted; shown with 'Pre-rendered on Vast.ai — cached'",
            "gpuClips": "services/gpu/production/video-run/*-seed1147.mp4 — raw Wan2.2-TI2V-5B outputs from the second Vast.ai RTX 3090 session; shown at real 24 fps playback speed. Each 4.04 s clip took ~620 s of GPU time to generate",
            "benchmark": "services/gpu/production/run/benchmark/ — 12 real renders, OpenCLIP scores and review.csv",
            "film": "apps/web/public/media/flagship/the-last-lighthouse-1080p.mp4 — the finished motion comic, rendered locally with FFmpeg (Prompt 9/9c)",
            "evidenceLogs": "apps/web/public/demo/evidence.json (233 entries: 228 GPU jobs + 5 warm-ups, 117.9 active min), services/gpu/production/video-run/evidence.jsonl, session/production-nvidia-smi.txt",
        },
        "honesty": [
            "No live GPU was running during production. GPU content is saved output from the 2026-11-29 Vast.ai sessions and is labelled as cached or saved.",
            "No screen recording of a live GPU session exists. The evidence reel replays the raw clip files, the worker log and the nvidia-smi capture, and says so on screen.",
            "Act 9 and the hook are labelled or obviously edited montages. No footage is sped up; Wan clips play at their native speed, and their GPU generation time is stated.",
            "The ≈$0.76 total is the worker's estimate. $0.53 is the Vast-billed amount for session 1. The second session's bill was not recorded.",
            "OpenCLIP similarity is described as a proxy, with human review.",
            "Panel art is upsampled to fill 1080p frames (sources are 832–1344 px).",
            "Not sponsored or endorsed by Vast.ai.",
        ],
        "narration": [{"id": L["id"], "act": L["act"], "text": L["text"], "spokenAs": L["say"], **lines_meta[L["id"]]} for L in narr["lines"]],
        "mainTimeline": {"durationSec": round(tl["duration"], 3), "acts": tl["acts"], "lines": tl["lines"],
                          "shots": [{"start": round(s["start"], 3), "len": round(s["len"], 3), "act": s["act"], "kind": s["kind"], "src": str(s["src"]).replace("\\", "/").replace("D:/CINEINK/", ""), "label": s.get("label")} for s in tl["shots"]],
                          "filmExcerpts": tl["films"]},
    }
    (OUT / "cineink-video-production-manifest.json").write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")
    for d in deliv:
        v = next((s for s in d.get("probe", {}).get("streams", []) if s["type"] == "video"), None)
        print(f"{d['file']:42} {d['MB']:7.2f} MB  {d.get('probe', {}).get('durationSec', '')}  {v and (v['width'], v['height'], v['fps'], v['codec'], v['pix_fmt'])}  decode={d.get('decode', {}).get('ok')}  {d.get('loudness', '')}")
    print("finalize", round(time.time() - t0, 1), "s")
