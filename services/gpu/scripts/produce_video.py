"""GPU production of "living panels" and depth maps for the motion comic (Prompt 9c).

Runs ON the rented Vast.ai instance that the supervising adult started by hand. It never
rents, starts, stops or pays for anything.

    .venv/bin/python scripts/produce_video.py --images ~/flagship --out production/video-run \
        [--only s1-p1,s5-p1] [--max-priority 8] [--steps 40] [--frames 97] [--depth] [--smoke]

- Wan2.2-TI2V-5B (Apache-2.0) image-to-video: one clip per plan entry, 1280x704 (landscape)
  or 704x1280 (portrait), 24 fps. Each clip is a "motion" job in the evidence log with
  seconds, peak VRAM, seed, steps and an estimated cost.
- Depth Anything V2 Small (Apache-2.0): 16-bit depth PNG per input image (for parallax).
- Writes MP4 (H.264, CRF 16) + first/last frame PNG per clip and an index.json with
  SHA-256 of every file. Clips are NOT accepted automatically: review them first.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import Settings  # noqa: E402
from app.evidence import EvidenceLog  # noqa: E402

PLAN = ROOT / "production" / "video.plan.json"
SIZES = {"landscape": (1280, 704), "portrait": (704, 1280)}


def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def gpu_name() -> str:
    import torch

    return torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu"


def cover_resize(img, w: int, h: int):
    """Cover-fit then centre-crop to exactly w x h (no letterboxing, no stretching)."""
    from PIL import Image

    s = max(w / img.width, h / img.height)
    im = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x = (im.width - w) // 2
    y = (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def to_pil(frame):
    """Diffusers returns PIL images or float arrays in [0, 1] depending on output_type."""
    import numpy as np
    from PIL import Image

    if hasattr(frame, "save"):
        return frame
    a = np.asarray(frame)
    if a.dtype != np.uint8:
        a = (np.clip(a, 0, 1) * 255).round().astype(np.uint8)
    return Image.fromarray(a)


def write_mp4(frames, path: Path, fps: int) -> None:
    """Frames (PIL or HxWx3 float/uint8) → H.264 yuv420p MP4 via the ffmpeg binary."""
    import numpy as np

    arr = [np.asarray(f) for f in frames]
    if arr[0].dtype != np.uint8:
        arr = [(np.clip(a, 0, 1) * 255).round().astype(np.uint8) for a in arr]
    h, w = arr[0].shape[:2]
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
           "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for a in arr:
        p.stdin.write(a.tobytes())
    p.stdin.close()
    if p.wait() != 0:
        raise RuntimeError("ffmpeg failed")


def load_wan(model_id: str, offload: bool):
    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline

    vae = AutoencoderKLWan.from_pretrained(model_id, subfolder="vae", torch_dtype=torch.float32)
    pipe = WanImageToVideoPipeline.from_pretrained(model_id, vae=vae, torch_dtype=torch.bfloat16)
    # Tiled VAE decode: the fp32 decode of 97 frames at 720p otherwise peaks above 24 GB (smoke test hit the limit at 17).
    if hasattr(pipe.vae, "enable_tiling"):
        pipe.vae.enable_tiling()
    if offload:
        pipe.enable_model_cpu_offload()
    else:
        pipe.to("cuda")
    return pipe


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", type=Path, required=True, help="folder with the accepted flagship PNGs")
    ap.add_argument("--out", type=Path, default=ROOT / "production" / "video-run")
    ap.add_argument("--only", default="")
    ap.add_argument("--max-priority", type=int, default=99)
    ap.add_argument("--steps", type=int)
    ap.add_argument("--frames", type=int)
    ap.add_argument("--seed", type=int)
    ap.add_argument("--no-offload", action="store_true", help="keep the whole pipeline on the GPU (faster if it fits)")
    ap.add_argument("--depth", action="store_true", help="also produce depth maps for every PNG in --images")
    ap.add_argument("--no-video", action="store_true")
    ap.add_argument("--smoke", action="store_true", help="tiny 17-frame, 8-step clip to prove the pipeline (logged)")
    a = ap.parse_args(argv)

    import torch

    if not torch.cuda.is_available():
        print("ERROR: no CUDA GPU. This script is for the rented instance.", file=sys.stderr)
        return 2
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    d = plan["defaults"]
    steps = a.steps or d["steps"]
    frames = a.frames or d["num_frames"]
    if (frames - 1) % 4:
        print("ERROR: --frames must be 4k+1 (e.g. 49, 81, 97, 121)", file=sys.stderr)
        return 2
    seed = a.seed if a.seed is not None else d["seed"]
    if a.smoke:
        steps, frames = 8, 17

    s = Settings()
    ev = EvidenceLog(s.evidence_path, s.budget_usd, s.gpu_hourly_usd)
    gpu = gpu_name()
    a.out.mkdir(parents=True, exist_ok=True)
    index_path = a.out / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {"format": "cineink-video-run@1", "clips": {}, "depth": {}}
    print(f"GPU {gpu} | evidence {s.evidence_path} | hourly ${s.gpu_hourly_usd}/h | spent so far ${ev.spent():.2f}")

    if not a.no_video:
        only = {x for x in a.only.split(",") if x}
        clips = [c for c in plan["clips"] if c["priority"] <= a.max_priority and (not only or c["id"] in only)]
        clips.sort(key=lambda c: c["priority"])
        from PIL import Image

        with ev.job("warmup", "wan2.2-ti2v", plan["model"]["id"], gpu) as rec:
            t0 = time.perf_counter()
            pipe = load_wan(plan["model"]["id"], offload=not a.no_offload)
            rec.meta = {"task": "load", "offload": not a.no_offload, "load_s": round(time.perf_counter() - t0, 1)}
        print(f"Wan2.2 loaded (offload={not a.no_offload})")

        for c in clips:
            w, h = SIZES[c["orientation"]]
            src = a.images / c["image"]
            if not src.exists():
                print(f"SKIP {c['id']}: missing {src}")
                continue
            image = cover_resize(Image.open(src).convert("RGB"), w, h)
            prompt = f"{c['prompt']} {plan['style']}."
            tag = f"{c['id']}{'-smoke' if a.smoke else ''}-seed{seed}"
            print(f"== {tag}: {w}x{h}, {frames} frames, {steps} steps")
            torch.cuda.reset_peak_memory_stats()
            with ev.job("motion", "wan2.2-ti2v", plan["model"]["id"], gpu) as rec:
                g = torch.Generator(device="cuda").manual_seed(seed)
                out = pipe(image=image, prompt=prompt, negative_prompt=plan["negative"], height=h, width=w, num_frames=frames,
                           num_inference_steps=steps, guidance_scale=d["guidance"], generator=g).frames[0]
                rec.vram_peak_mb = round(torch.cuda.max_memory_allocated() / 2**20, 1)
                rec.meta = {"task": "image-to-video", "clip": c["id"], "width": w, "height": h, "frames": frames, "fps": d["fps"],
                            "steps": steps, "seed": seed, "smoke": a.smoke}
            mp4 = a.out / f"{tag}.mp4"
            write_mp4(out, mp4, d["fps"])
            first, last = a.out / f"{tag}-first.png", a.out / f"{tag}-last.png"
            to_pil(out[0]).save(first)
            to_pil(out[-1]).save(last)
            index["clips"][tag] = {
                "clip": c["id"], "use": c["use"], "source": c["image"], "source_sha256": sha256(src), "mp4": mp4.name, "sha256": sha256(mp4),
                "width": w, "height": h, "frames": frames, "fps": d["fps"], "seconds": round(frames / d["fps"], 3),
                "steps": steps, "seed": seed, "prompt": prompt, "negative": plan["negative"], "gpu_seconds": rec.seconds,
                "vram_peak_mb": rec.vram_peak_mb, "model": plan["model"]["id"], "status": "pending-review", "smoke": a.smoke,
            }
            index_path.write_text(json.dumps(index, indent=2))
            print(f"   done in {rec.seconds:.0f} s, peak {rec.vram_peak_mb} MB → {mp4.name}")
            if a.smoke:
                break
        del pipe
        torch.cuda.empty_cache()

    if a.depth:
        from PIL import Image
        from transformers import pipeline

        dm = plan["depth_model"]["id"]
        with ev.job("warmup", "depth-anything-v2", dm, gpu) as rec:
            depth = pipeline("depth-estimation", model=dm, device=0)
            rec.meta = {"task": "load"}
        ddir = a.out / "depth"
        ddir.mkdir(exist_ok=True)
        for src in sorted(a.images.glob("*.png")):
            with ev.job("motion", "depth-anything-v2", dm, gpu) as rec:
                r = depth(Image.open(src).convert("RGB"))
                import numpy as np

                pd = r["predicted_depth"].squeeze().float().cpu().numpy()
                pd = (pd - pd.min()) / max(1e-6, float(pd.max() - pd.min()))
                im = Image.fromarray((pd * 65535).astype(np.uint16)).resize(Image.open(src).size, Image.BICUBIC)
                rec.meta = {"task": "depth", "image": src.name}
            outp = ddir / f"{src.stem}.depth.png"
            im.save(outp)
            index["depth"][src.name] = {"png": f"depth/{outp.name}", "sha256": sha256(outp), "gpu_seconds": rec.seconds}
        index_path.write_text(json.dumps(index, indent=2))
        print(f"depth maps: {len(index['depth'])}")

    act = sum(e.seconds for e in ev.entries() if e.kind != "warmup")
    print(f"Evidence: active GPU seconds so far (all kinds except warmup) = {act:.0f} s ({act/60:.1f} min); est. spend ${ev.spent():.2f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
