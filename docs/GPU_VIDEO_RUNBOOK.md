# GPU video session: living panels (Prompt 9c)

**Goal:** make real image-to-video clips for the motion comic, and log at least **60 minutes of active GPU work** in this session alone, comfortably clearing the hackathon's "≥ 1 GPU-hour, idle doesn't count" rule even if Prompt 7's 34 minutes are not counted.

**What the GPU makes:**
- Short clips (about 4 s, 24 fps, 720p) of **environment-led shots**: water, clouds, light and dust. Close-ups of Nell and Perch stay as stills.
- Depth maps for parallax.

The film is still a motion comic; the credits say "some backgrounds gently animated. Not character animation".

| | |
|---|---|
| Video model | `Wan-AI/Wan2.2-TI2V-5B-Diffusers`, **Apache-2.0**, not gated, about 34 GB |
| Depth model | `depth-anything/Depth-Anything-V2-Small-hf`, **Apache-2.0** |
| Plan | `services/gpu/production/video.plan.json`: 10 clips in priority order |
| Script | `services/gpu/scripts/produce_video.py` (logs every clip to the evidence log as a `motion` job) |
| Expected | about 9–13 min per clip on an RTX 3090, so priorities 1–8 take about 80–100 min of GPU. At about $0.24/h, the whole session (with setup) is about **$0.50–0.70** of the $4.47 left |

## 0. Before renting (on this PC)
- Free a few GB on C: (it is at 0 GB).
- Note the time: entries close **Sun Nov 29, 11:59 PM PT**. Leave at least 1 h after the GPU run for ingest, rebuild, film render and deploy.

## 1. Rent (the adult account holder, by hand)
- 1× **RTX 3090 or 4090 (24 GB)**, **≥ 100 GB disk**, image `vastai/pytorch` (as in Prompt 7), on-demand, verified host.
- Write down the $/hour that Vast shows.

## 2. Upload and install (over SSH)
```bash
# from this PC (replace HOST/PORT with the instance's SSH details)
scp -P PORT -r services/gpu root@HOST:~/cineink-gpu
scp -P PORT apps/web/public/demo/flagship/*.png root@HOST:~/flagship/
# on the instance
cd ~/cineink-gpu
cp .env.example .env      # set CINEINK_WORKER_TOKEN (32+ chars), CINEINK_GPU_HOURLY_USD=<the $/h>, CINEINK_DATA_DIR=./data
bash scripts/install_worker.sh --use-image-torch
.venv/bin/pip install -q ftfy "diffusers>=0.35"   # Wan's text cleaner; Wan2.2 needs diffusers ≥ 0.35
```

## 3. Smoke test (about 3 min, logged)
```bash
tmux new -s video
.venv/bin/python scripts/produce_video.py --images ~/flagship --out production/video-run --only s1-p1 --smoke
```
This downloads the model (about 34 GB; logged as `warmup`, not inference) and makes a 17-frame, 8-step clip.
- **If `WanImageToVideoPipeline` fails to load:** stop and paste the error into the chat; don't improvise.
- If it runs out of memory, leave offload on (the default). If it's fine and VRAM is under 20 GB, the main run can add `--no-offload` (faster).

## 4. Production run (about 80–100 min)
```bash
.venv/bin/python scripts/produce_video.py --images ~/flagship --out production/video-run --max-priority 8 --depth
```
- It prints active GPU minutes at the end. Add priorities 9–10 (`--only s2-p1,s3-p1`) only if there's time; they contain figures and are experimental.
- Check progress anytime: `tail -n 3 data/evidence.jsonl`.
- Emergency stop: `Ctrl-C`. Every finished clip is already saved and logged.

## 5. Download, then destroy the instance
```bash
cp data/evidence.jsonl production/video-run/
tar czf video-run.tgz production/video-run
# from this PC
scp -P PORT root@HOST:~/cineink-gpu/video-run.tgz services/gpu/production/
```
- Check the archive opens on this PC.
- **Destroy the instance in the Vast console**: that's the only thing that stops billing.
- Note the credit balance before and after.

## 6. Review, ingest, render (on this PC, with Claude)
1. Unpack to `services/gpu/production/video-run/`.
2. Watch every clip. Reject warped faces, morphing, new objects and flicker, and give each a reason.
3. Ingest only the accepted clips:
   ```bash
   cd apps/web
   node scripts/ingest-clips.mjs --run ../../services/gpu/production/video-run --accept s1-p1-seed1147=s1-p1,s5-p1-seed1147=s5-p1,env-the-last-lighthouse-seed1147=opening-16:9,cover-seed1147=opening-9:16,env-lighthouse-exterior-seed1147=credits
   ```
4. Rebuild, run `npm run render:flagship -- --only motion`, run `validate_media.py`, inspect frames, and update BUILD_STATE with the evidence-log totals and the Vast billing figure.
