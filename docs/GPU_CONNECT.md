# CINEINK GPU Connect

*Your compute. Your creative freedom.*

> **Post-showcase release (v0.2, released 2026-12-01, live at https://cineink.vercel.app/connect; worker tag `gpu-connect-v0.2.2`).** GPU Connect did **not** exist at the Vast.ai Fall 2026 Showcase cutoff. The submitted version is the git tag `showcase-submission-2026-11-29` (see `docs/SHOWCASE_ARCHIVE.md`).

GPU Connect is **optional**. CineInk is a complete studio without a GPU. You can:
- write a story and direct it in the browser;
- storyboard and letter it;
- **upload your own artwork** to any panel (Storyboard → panel → *Upload art*);
- voice it with on-device Kokoro;
- export PDF, PNG, WebM and MP4 on your device.

GPU Connect adds model-based generation on a GPU **you** own or rent. CineInk's owner never pays for it and cannot see it.

> **Status (2026-12-01):**
> - **Vast.ai via Direct HTTPS** is live.
> - **Local GPU and custom server** show as *Coming soon* in the app; they'll get the same one-link flow in a later update.
> - The companion/SSH path described below still works from **Connect a Vast.ai GPU → Advanced**.

## Two ways to connect
| | **Direct HTTPS** (recommended for Vast.ai and other cloud GPUs) | **CINEINK Connect companion** (local GPUs, advanced SSH) |
|---|---|---|
| On your PC | Nothing to install | The companion (Python), plus OpenSSH for remote machines |
| Browser support | Any modern browser: it's a normal HTTPS request | Needs the browser to reach `127.0.0.1` (Chrome asks for local-network access; Safari may block it) |
| How the browser reaches the GPU | `https://<random>.trycloudflare.com` → worker on `127.0.0.1` on the instance | `127.0.0.1:7865` companion → SSH tunnel → worker |
| What you do | Run one command on the instance, click the link it prints | Start the companion, pair, enter SSH details, verify the host key |

### Direct HTTPS, in 3 steps
1. Rent a GPU on your own Vast.ai account: 16 GB+ VRAM (24 GB for everything), a PyTorch/CUDA image and 40 GB of disk.
2. In the instance's terminal:
   ```bash
   git clone --branch gpu-connect-v0.3.0 --depth 1 https://github.com/Somtiee/CineInk.git
   bash CineInk/services/gpu/vast/onstart.sh
   ```
   This runs `install_worker.sh` (pinned packages), then `start_direct.sh`. That script:
   - starts the worker on `127.0.0.1:8000`;
   - downloads `cloudflared` 2026.11.2 and **checks its SHA-256** before running it;
   - opens a quick tunnel and checks `/health` through it;
   - prints `https://cineink.vercel.app/connect#worker=<tunnel>&key=<key>`.
3. Open that link. CineInk asks you to confirm the worker address, then connects only after the authenticated health check passes.

**Stopping:**
- `bash CineInk/services/gpu/scripts/stop_direct.sh` stops the worker and the tunnel, and the link stops working.
- A new start gives a new address and link.
- **Destroy the instance in the Vast.ai console to stop billing.**

**As a Vast.ai template:** paste `services/gpu/vast/onstart.sh` into a template's on-start script, so the link appears in the instance log and in `/root/CINEINK_CONNECT_LINK.txt`.

**Treat the link like a password.** Anyone with it can use your GPU while the worker runs.

**About quick tunnels:** they're free and need no account, but Cloudflare intends them for testing and light use. For heavier use, put the worker behind your own named tunnel or domain, and set `CINEINK_SITE` and the CORS origin accordingly.

## What runs where

| Where | What | What it holds |
|---|---|---|
| Your browser tab | The Studio. Projects live in IndexedDB on your device. | A pairing token **in memory only**, sent only to `127.0.0.1`. |
| Your computer: **CINEINK Connect** (`services/connect`) | A loopback-only companion. It pairs tabs, starts or attaches a worker, runs OpenSSH with your key, verifies host keys, proxies **allowlisted** worker routes, enforces session limits and keeps a history. | The worker token (in memory), and its own `known_hosts` in `~/.cineink-connect/`. |
| Your GPU machine: **CINEINK worker** (`services/gpu`) | The same FastAPI worker as the showcase: SDXL with IP-Adapter, OpenCLIP, Kokoro, LLM, FFmpeg, with its own budget guard, rate limits, timeouts, cancellation and emergency stop. | Model weights, generated files, the evidence log. |

**What leaves your device:**
- **Sent to your worker,** through your own SSH tunnel or over loopback: prompts, settings, and the reference images you use.
- **Imported back** into your project as data URLs: the renders.
- **Never leaves your computer:** SSH keys, SSH-agent credentials, passwords, the worker token and provider API keys. Nothing is sent to Vercel or to the project owner.

```
Browser tab ──HTTP 127.0.0.1:7865──► CINEINK Connect ──loopback──► local worker (managed or attached)
 (Vercel or localhost)                     │
                                           └─ ssh -L 127.0.0.1:<rand> → 127.0.0.1:8000 ─► worker on your Vast.ai / own server
```

## Connection options

1. **Local GPU.** Either:
   - *Managed*: the companion starts `services/gpu` on `127.0.0.1` with a fresh random token, and stops it when you disconnect, or if the companion itself dies (parent-process watchdog).
   - *Attach*: point it at a worker you started yourself, with the worker's port and token.
2. **Vast.ai.** You rent the instance **yourself**, on **your own** account, in the [Vast.ai console](https://cloud.vast.ai/) ([pricing](https://vast.ai/pricing), [docs](https://docs.vast.ai/)). The wizard asks you to confirm that you rented it, that you pay for it, and that you will stop it. CineInk never:
   - creates accounts;
   - buys credits;
   - rents, renews, stops or destroys instances;
   - touches billing.
3. **Custom server.** Any Linux machine you control that runs the worker, reached over SSH. There is no general-purpose proxy and no server-side URL fetching: the worker is only ever reached on loopback or through your SSH forward.

## Setup

### 1. Companion (on the computer with your browser)
Windows (PowerShell):
```powershell
git clone https://github.com/Somtiee/CineInk.git
cd CineInk\services\connect
py -3.11 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python -m cineink_connect
```
Linux:
```bash
git clone https://github.com/Somtiee/CineInk.git && cd CineInk/services/connect
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m cineink_connect
```

**Options:**
- `--allow-origin https://<preview>.vercel.app`: allow one more exact site, such as a preview deployment. Repeatable. No wildcards.
- `--worker-dir ../gpu` (auto-detected in the repo): enables the managed local worker.
- `--worker-providers diffusers,openclip,kokoro,llm`: the default. Use `mock` to test without a GPU.
- `doctor`: checks the NVIDIA driver, CUDA, PyTorch in the worker venv, FFmpeg, disk and OpenSSH.

**Pairing is one click:** the companion opens your browser at `https://cineink.vercel.app/connect#pair=CODE` and the page pairs by itself. The code sits after `#`, so browsers never send it to any server; the page removes it from the address bar straight away.
- If the browser doesn't open, the terminal shows the link and the 8-character code: click the link, or type the code in GPU Connect.
- Codes last 5 minutes and work once. The companion prints a fresh code and link as soon as one expires.
- Use `--no-browser` to skip opening the browser, and `--site <url>` to open a different allowed CineInk address.

### 2. Worker on a local NVIDIA PC
Follow the existing worker setup (`docs/GPU_RUNBOOK.md`):
- create `services/gpu/.venv`;
- install `requirements-gpu.lock.txt` (Linux, CUDA) or a CUDA build of PyTorch, then `requirements-gpu.txt`.

Then use **Managed** in the wizard.

### 3. Worker on Vast.ai or your own server (you run these, on that machine)
```bash
git clone --branch gpu-connect-v0.2.2 --depth 1 https://github.com/Somtiee/CineInk.git
cd CineInk && git log -1 --format=%H           # compare with the commit in the release notes
cd services/gpu && cp .env.example .env          # set CINEINK_WORKER_TOKEN (32+ random chars)
python3 -c "import secrets;print(secrets.token_urlsafe(32))"
less scripts/install_worker.sh                   # read it: apt ffmpeg/espeak-ng, pinned pip packages
bash scripts/install_worker.sh
CINEINK_PROVIDERS=diffusers,openclip,kokoro,llm .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**Requirements:**
- an Ubuntu CUDA image with Python 3.10–3.12;
- about 25 GB of disk (the weights download on first use);
- 16 GB+ of VRAM for SDXL, or 24 GB for everything.

**Notes:**
- The worker binds to `127.0.0.1`, so only your tunnel reaches it.
- Use the tag `gpu-connect-v0.2.2`. `git log -1 --format=%H` must match the SHA listed for it in `docs/RELEASE_NOTES_GPU_CONNECT.md`. (v0.2.0 shipped `install_worker.sh` and v0.2.0–v0.2.1 shipped `.env.example` with CRLF line endings, which break them on Linux; fixed in v0.2.2, found during the live Vast.ai test.)
- CineInk never runs anything on your server. There is no curl-to-shell and no remote installer: you run the pinned, reviewable script yourself.

Then, in the wizard:
1. Paste the SSH command (only host, port and user are read; nothing is run) or type them in.
2. Read the host key.
3. Compare its fingerprint with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`, run on the instance itself.
4. Trust the key and connect.

## After connecting
- **Studio**:
  - Storyboard and Art Director renders, consistency scoring and LLM story direction go to your worker when it can run them;
  - each feature falls back to the labelled in-browser engine otherwise;
  - results are imported into the project, so disconnecting loses nothing.
- **Dashboard** (`/connect`):
  - read from the worker: GPU name and count, VRAM used/total, utilization, driver and CUDA, PyTorch, worker version, free disk, cached weights;
  - per-feature readiness;
  - the session's jobs (completed, failed, cancelled, active) and the Studio queue depth;
  - session time, history, cancel, disconnect, unpair.
- **Limits** (per pairing):
  - max generations (default 200);
  - optional *estimated* budget = your $/h × time connected. This is CineInk's estimate, **not a provider cap**.
  - The worker's own `CINEINK_BUDGET_USD`, rate limit, concurrency, timeout and emergency stop still apply.
- **Disconnecting does not stop a rented GPU.** It keeps billing until you stop or destroy it in the provider console, and a stopped Vast.ai instance can still bill for storage. CineInk shows this reminder, and an idle warning after 10 minutes.

## Features and requirements
See `docs/GPU_CONNECT_COMPATIBILITY.md`.
- **Wan2.2 Living Panels and Depth Anything V2** run as the worker's batch script (`scripts/produce_video.py`). They are shown with their hardware requirements but are **not Studio actions yet**.

## Related
- `docs/GPU_CONNECT_SECURITY.md`: the threat model and controls.
- `docs/GPU_CONNECT_TROUBLESHOOTING.md`: every error code and what to do.
- `docs/RELEASE_NOTES_GPU_CONNECT.md`
