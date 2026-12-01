# X post: GPU Connect launch (Direct HTTPS, v0.3.0)

Attach: `artifacts/gpu-connect-launch/cineink-gpu-connect-tutorial-1080p.mp4`.
- 30 s of the real flow on cineink.vercel.app with a 2× RTX 3090 that the owner rented on Vast.ai.
- The worker address is masked on screen and the key never appears.
- The render wait is sped up 6×, and the video labels that on screen.

Numbers come from the logged test runs on 2026-12-01 (`artifacts/gpu-connect-launch/vast-direct-test/` and `vast-live-test/`).

## Long post (X Premium)

```
CINEINK now has GPU Connect: bring your own GPU 🎬

Rent a GPU on @vast_ai, run one command, click a link. Every render in CINEINK then runs on YOUR GPU. Nothing to install on your PC, works in any modern browser.

No GPU? Nothing changes. The whole studio still works without one.

How to connect (≈30 s, video below):

1. Rent a GPU on your own Vast account (16 GB+ VRAM for SDXL, PyTorch/CUDA image, 40 GB disk)
2. Open the instance's terminal and run:
   git clone --branch gpu-connect-v0.3.0 --depth 1 https://github.com/Somtiee/CineInk.git
   bash CineInk/services/gpu/vast/onstart.sh
3. Open the Connect link it prints → confirm it's your worker → Connect

That's it. Storyboard → Queue GPU render.

Tested live on Vast: an RTX 3090 Ti and a 2× RTX 3090 box. SDXL panels in ~8–9 s, live VRAM/driver stats on the dashboard, every GPU job logged, 0 failed.

Your browser talks straight to your GPU over HTTPS. Nothing goes through my servers.
• the worker only answers requests carrying your private key, and only from CINEINK
• the key never leaves your browser tab (it's after the # in the link)
• CINEINK always asks before connecting to a worker
• treat the link like a password

Disconnecting doesn't stop your rental, so destroy the instance in the Vast console when you're done.

▶ https://cineink.vercel.app/connect
▶ Guide: https://github.com/Somtiee/CineInk/blob/main/docs/GPU_CONNECT.md

#BuiltOnVast
```

## Thread version

1. `CINEINK now has GPU Connect: bring your own GPU. Rent on @vast_ai, run one command, click a link, and every render runs on YOUR GPU. Nothing to install on your PC. No GPU? Everything still works. 🧵 https://cineink.vercel.app/connect #BuiltOnVast` *(attach the video)*
2. `How:\n1. Rent a GPU on your Vast account (16 GB+ VRAM)\n2. In its terminal:\ngit clone --branch gpu-connect-v0.3.0 --depth 1 https://github.com/Somtiee/CineInk.git\nbash CineInk/services/gpu/vast/onstart.sh\n3. Open the link it prints → confirm → Connect`
3. `Tested live on Vast: an RTX 3090 Ti and a 2× RTX 3090. SDXL panels in ~8–9 s, real VRAM/driver stats on the dashboard, every job logged, 0 failed.` *(attach the dashboard screenshot)*
4. `Your browser talks straight to your GPU over HTTPS: nothing goes through my servers. The worker only answers your private key, which never leaves your tab, and CINEINK asks before connecting. Destroy the instance in the Vast console when you're done: disconnecting doesn't stop billing. Guide: https://github.com/Somtiee/CineInk/blob/main/docs/GPU_CONNECT.md`

## Short post

```
Bring your own GPU to CINEINK 🎬

Rent on @vast_ai → run one command → click the link. Every render then runs on your GPU (SDXL panels in ~8–9 s on a 3090). Nothing to install on your PC.

No GPU? Everything still works.

https://cineink.vercel.app/connect #BuiltOnVast
```
