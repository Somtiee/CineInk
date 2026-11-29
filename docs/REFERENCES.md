# References & licensing ledger

## Docs
- Hackathon: https://vast.ai/showcase · https://vast.ai/article/vast-fall-2026-showcase · https://x.com/vast_ai/status/2125668660031443362 (not machine-readable) · https://docs.vast.ai/ · https://cloud.vast.ai/
- Next.js https://nextjs.org/docs · Tailwind https://tailwindcss.com/docs
- Diffusers https://huggingface.co/docs/diffusers/ · IP-Adapter https://huggingface.co/docs/diffusers/using-diffusers/ip_adapter
- OpenCLIP https://github.com/mlfoundations/open_clip · Kokoro https://huggingface.co/hexgrad/Kokoro-82M · FFmpeg https://ffmpeg.org/documentation.html
- Claude memory https://code.claude.com/docs/en/memory

## Planned models (verify license on the model card before first use)
Machine-readable manifest with the exact files, sizes, VRAM and **pinned Hub commit SHAs** (verified 2026-11-28 via the Hub API): `services/gpu/models.json`. Licences confirmed on the model pages: SDXL base 1.0 CreativeML Open RAIL++-M (use restrictions in its Attachment A must be passed on; the card notes the model is "intended for research purposes only" and "cannot render legible text"), h94/IP-Adapter Apache-2.0, laion/CLIP-ViT-H-14 MIT, Kokoro-82M Apache-2.0, Qwen2.5-1.5B-Instruct Apache-2.0, open_clip code MIT. Session details: GPU_SESSION_FLAGSHIP.md §7. File presence was confirmed on the Hub on 2026-11-28 (HEAD → 302).
| Use | Model | License (to verify) |
|---|---|---|
| Image | stabilityai/stable-diffusion-xl-base-1.0 | CreativeML Open RAIL++-M |
| Identity | h94/IP-Adapter (sdxl_models/ip-adapter-plus_sdxl_vit-h) | Apache-2.0 |
| Similarity | OpenCLIP ViT-H-14 laion2b | MIT (code) / model card |
| Story LLM | Qwen/Qwen2.5-1.5B-Instruct (or similar small open model) | Apache-2.0 |
| TTS | hexgrad/Kokoro-82M | Apache-2.0 |
| Video | FFmpeg (LGPL/GPL build, invoked as CLI) | LGPL/GPL |
| IP-Adapter image encoder | h94/IP-Adapter `models/image_encoder` (OpenCLIP ViT-H-14) | Apache-2.0 (adapter) / model card |

Evaluated, not adopted (Prompt 5 — see ART_DIRECTION "Multiple characters in one panel"):
- Regional IP-Adapter masks (`diffusers` `IPAdapterMaskProcessor`): extra adapter VRAM, per-composition masks, identity and style bleed.
- SDXL ControlNet (OpenPose / depth) for pose sheets and staging: extra model and VRAM, does not solve identity. Revisit after the house preset is validated.

SDXL / diffusers references used for the compiler: [SDXL model card](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0) (two text encoders, ~1MP training buckets), [IP-Adapter in diffusers](https://huggingface.co/docs/diffusers/using-diffusers/ip_adapter) (scale, Plus variant, masks), [ControlNet in diffusers](https://huggingface.co/docs/diffusers/using-diffusers/controlnet).

## Design references (reviewed 2026-11-27, principles only — nothing copied)
Framer marketplace pages for Frame, Gaffer, SoftFrame, Sequenc and CINEFRAME, plus the template index, all loaded. These are paid or third-party templates: no code, assets, copy or layouts were taken. Principles adopted in our own form:
- Restrained motion with reduced-motion support.
- Format-aware media labels (16:9 / 9:16).
- Slate and timecode metadata as a typographic device.
- Editorial serif display type.
- Numbered sections.
CINEFRAME's page had little descriptive content. Motion docs: https://motion.dev/docs/react (import from `motion/react`). Lucide: https://lucide.dev/.

## Frontend libraries (all MIT/ISC/Apache unless noted)
next, react, tailwindcss, motion, lucide-react (ISC), zustand, idb (ISC), zod, vitest, @playwright/test (Apache-2.0).
Prompt 6: pdf-lib (MIT, PDF export), @dnd-kit/core + @dnd-kit/sortable (MIT, storyboard reordering). Worker tooling: uv (MIT OR Apache-2.0, used only to compile `requirements-gpu.lock.txt`), huggingface_hub (Apache-2.0, `check_models.py --remote`).
Fonts via Google Fonts (next/font, self-hosted at build): Instrument Serif, Instrument Sans, JetBrains Mono, Comic Neue — SIL OFL 1.1.
Artwork: all current images are original code-drawn SVGs (scripts/generate-temp-art.mjs, draftFrame.ts); no stock or third-party art.

## Rendering & export tooling (Prompt 9)
- **FFmpeg 9.0.2** (gyan.dev "essentials" build, bundled by `imageio-ffmpeg` from PyPI, installed in `services/voice/.venv` on the local machine only). The build includes libx264 (GPL); it is used as a local command-line tool to encode our own files. FFmpeg is not linked into or distributed with Cineink, and Vercel never runs it.
- **PyAV 19** (BSD; libavformat) for ffprobe-style stream inspection in `services/voice/validate_media.py`; **pypdf 7** (BSD) to verify the PDF.
- **Playwright Chromium** (Apache-2.0, already a dev dependency) drives the deterministic renderer for frame export.
- **fflate 0.8** (MIT) builds ZIP exports in the browser.
- **pdf-lib** (MIT) builds the PDF (unchanged from Prompt 6).
- **Remotion: evaluated, not used.** Its licence requires a paid company licence above a small team size. Cineink's own deterministic canvas renderer plus FFmpeg covers the same need, so the motion pipeline stays free and local.
- **Audio in the films:** the measured Kokoro-82M WAVs (Apache-2.0 model, synthetic voices) and the original code-synthesised ambience/drone (Prompt 8). No third-party music or SFX.

## On-device media & GPU living panels (Prompt 9b/9c)
- **Mediabunny 1.66.5** (MPL-2.0, used unmodified) to encode MP4/WebM in the browser via WebCodecs and to decode clips frame-accurately. It replaces `mp4-muxer`, which is now deprecated.
- **kokoro-js 1.2.1** (Apache-2.0): `dist/kokoro.web.js` is vendored unmodified in `apps/web/public/vendor/kokoro-js-1.2.1/` with its LICENSE, and loaded only when a visitor asks for voices. At run time it fetches the model `onnx-community/Kokoro-82M-v1.0-ONNX` (Apache-2.0, q8) from Hugging Face and the ONNX Runtime WebAssembly files from jsDelivr.
  - ⚠️ **Licence note:** its `phonemizer` dependency is published as Apache-2.0, but its README says it is built from **eSpeak NG, which upstream is GPL-3.0**. We ship it unmodified and loaded on demand. The source is public (github.com/xenova/phonemizer.js). Review this before any commercial use.
- **Wan2.2-TI2V-5B** (`Wan-AI/Wan2.2-TI2V-5B-Diffusers`, Apache-2.0, not gated): image-to-video for living panels, run only on the rented GPU.
- **Depth Anything V2 Small** (Apache-2.0): depth maps. (The Large variant is CC-BY-NC, so it is not used.)
- **Rejected:** LTX-Video and Stable Video Diffusion (custom licences; SVD is gated).

## Original content
"The Lantern Cartographer" (demo story, characters Wren Alder, Ember, Captain Sorrel Vane) — original, written for CINEINK in this repo.

## Built vs reused (for the submission post)
Built: everything in `apps/web` and `services/gpu` (pipeline, engines, UI, worker, budget guard, evidence log). Reused: the open models and libraries above. AI coding assistance: Claude Code.
