# GPU Connect: compatibility

The status column only says "tested" when it was tested in this release (2026-11-30). Everything else is stated as untested.

## GPUs and drivers
| Hardware | Status |
|---|---|
| NVIDIA with a CUDA driver and a CUDA build of PyTorch | **Supported by design.** The worker ran SDXL, OpenCLIP, Kokoro, Wan2.2 and Depth Anything on an RTX 3090 (24 GB) during the showcase (`services/gpu/production/`), but **GPU Connect itself has not yet been run against a real GPU.** |
| AMD (ROCm), Intel, Apple Silicon (MPS) | **Not supported.** Not implemented or tested. The UI and `doctor` say so instead of guessing. |
| No GPU | Supported for testing: run the worker with `CINEINK_PROVIDERS=mock`. The UI labels every result "Mock (no AI)". |

## Feature requirements
VRAM figures come from `services/gpu/models.json` (`vramGb`, enforced by the companion test `test_vram_requirements_match_models_manifest`), plus the measured Wan2.2 peak.

| Feature | Worker provider | VRAM | Studio action |
|---|---|---|---|
| SDXL panel illustration, Character DNA references, IP-Adapter conditioning, scene regeneration | `diffusers` (SDXL base 1.0 + IP-Adapter Plus ViT-H) | ≈ 12 GB | Yes |
| OpenCLIP consistency (ViT-H-14) | `openclip` | ≈ 3 GB | Yes |
| LLM story direction (Qwen2.5-1.5B) | `llm` | ≈ 4 GB | Yes |
| Kokoro-82M narration | `kokoro` | ≈ 1 GB | Worker only. The Studio uses on-device Kokoro. |
| Narrated MP4 (FFmpeg) | `ffmpeg` | none | Worker only. The Studio exports MP4 on-device. |
| Depth Anything V2 Small | batch script | ≈ 2 GB | No (batch only) |
| Wan2.2-TI2V-5B Living Panels, 1280×704 | batch script | **24 GB** (22.3 GB peak measured with CPU offload) | No (batch only) |

**How each feature's status is decided** (`features.py`):
- **ready**: the worker provider is enabled, PyTorch sees CUDA, and the largest GPU has enough VRAM.
- **mock**: the provider is the mock.
- **not_enabled**: the provider is not enabled on the worker.
- **no_cuda**: PyTorch cannot see a CUDA GPU.
- **insufficient_vram**: the GPU has less VRAM than the feature needs.
- **batch_only**: Depth Anything V2 and Wan2.2.

**Model weights**: when the worker reports that weights aren't cached yet, the feature shows a "downloads on first use" warning.

## Operating systems
| OS | Companion | Managed local worker | SSH (Vast / custom) |
|---|---|---|---|
| Windows 11 | **Tested** (Python 3.14, OpenSSH 10.2: unit, integration and process tests, plus the real browser flow) | **Tested with mock providers** (no GPU here) | Arguments validated with `ssh -G`; no live remote tested |
| Linux | Expected to work (pure Python + OpenSSH); not tested in this release | The worker's GPU path is the showcase path (tested on the Vast.ai Ubuntu image, Nov 28–29) | Same as Windows |
| macOS | Companion likely works, but no supported GPU | n/a | Not tested |

**Python versions**:
- **Companion**: 3.10+ (FastAPI, Uvicorn, httpx).
- **GPU worker**: 3.10–3.12, per `models.json`.

## Browsers
GPU Connect needs the browser to reach `http://127.0.0.1:7865` from the CineInk page.

| Setup | Status |
|---|---|
| Chromium from `http://localhost:<port>` (the locally hosted Studio) | **Tested** (Playwright, real companion and worker) |
| Chrome/Edge from `https://cineink.vercel.app` or a preview deployment | **Not yet tested.** Chrome treats `127.0.0.1` as a potentially trustworthy origin, so it isn't blocked as mixed content. Chrome's Local Network Access may show an "access devices on your local network" prompt: choose Allow. If it's denied, the UI reports `permission_denied`. |
| Firefox | Not tested. Firefox also treats loopback as potentially trustworthy, so expected to work. |
| Safari | Not tested. Safari may block HTTP loopback requests from an HTTPS page. If so, use the locally hosted Studio fallback. |

**Locally hosted Studio fallback:**
1. `cd apps/web && npm install && npm run dev`
2. Open `http://localhost:3000/connect`, which is allowed by default.

## Providers
- **Vast.ai**: any instance you can SSH into with a key, running Ubuntu with CUDA and Python 3.10–3.12. Vast shows an `ssh -p <port> root@<host>` command, and the wizard reads host, port and user from it.
- **Any other provider or your own server**: the same requirements, over SSH.
- **Not supported**: password-only SSH logins (`BatchMode=yes`). Use a key or ssh-agent.
