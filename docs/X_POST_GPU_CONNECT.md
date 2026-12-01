# X post: GPU Connect launch

Attach: `artifacts/gpu-connect-launch/cineink-gpu-connect-tutorial-1080p.mp4` (29.5 s, real flow on a rented RTX 3090 Ti; the waits are sped up and labelled on screen).

Every number below is from the logged test run on 2026-12-01 (`artifacts/gpu-connect-launch/vast-live-test/`).

## Long post (X Premium)

```
CINEINK now has GPU Connect: bring your own GPU.

Connect your own @vast_ai instance (or a local NVIDIA card) to CINEINK and every render runs on YOUR GPU. Your compute, your bill, nothing goes through my servers.

No GPU? Nothing changes. The whole studio still works without one.

How to connect your Vast GPU (≈30 s, video below):

1. Rent a GPU on Vast (16 GB+ VRAM for SDXL) and add your SSH key
2. Start CINEINK Connect on your PC. It opens CINEINK and pairs in one click
3. GPU Connect → Connect a Vast.ai GPU
4. Paste your instance's SSH command + worker token
5. Check the host key matches your instance → Trust & connect
6. Encrypted SSH tunnel + an authenticated health check. Only what your GPU can actually run switches on
7. Create. Storyboard → Queue GPU render

Tested live on an RTX 3090 Ti from Vast: SDXL panels in ~9 s each, live VRAM/driver stats on the dashboard, 5 GPU jobs logged, 0 failed.

The test also caught 2 real bugs: Windows line endings in the installer and the .env template that would've broken setup on every Linux box. Fixed in v0.2.2.

Security, because you're plugging in your own machine:
• companion only listens on 127.0.0.1
• SSH keys + tokens never leave your computer
• a changed host key stops the connection
• disconnecting doesn't stop your rental: destroy it in the Vast console when you're done

▶ https://cineink.vercel.app/connect
▶ Setup guide: https://github.com/Somtiee/CineInk/blob/main/docs/GPU_CONNECT.md

#BuiltOnVast
```

## Thread version

1. `CINEINK now has GPU Connect: bring your own GPU. Connect your own @vast_ai instance and every render runs on YOUR GPU. No GPU? The whole studio still works without one. 🧵 https://cineink.vercel.app/connect #BuiltOnVast` *(attach the video)*
2. `How to connect your Vast GPU:\n1. Rent a GPU (16 GB+ VRAM), add your SSH key\n2. Start CINEINK Connect, it opens CINEINK + pairs in one click\n3. Connect a Vast.ai GPU → paste your SSH command + worker token\n4. Check the host key → Trust & connect`
3. `Then: encrypted SSH tunnel + authenticated health check, and only the features your GPU can actually run switch on. Storyboard → Queue GPU render. Tested on a Vast RTX 3090 Ti: SDXL panels in ~9 s each, 5 GPU jobs, 0 failed.` *(attach the dashboard screenshot)*
4. `Your keys and tokens never leave your PC, the companion only listens on 127.0.0.1, and a changed host key stops the connection. Disconnecting doesn't stop your rental, so destroy it in the Vast console when you're done. Guide: https://github.com/Somtiee/CineInk/blob/main/docs/GPU_CONNECT.md`

## Short post

```
Bring your own GPU to CINEINK 🎬

Connect your @vast_ai instance in ~30 s: one-click pairing, paste your SSH command, check the host key, done. Every render then runs on your GPU (SDXL panels in ~9 s on a 3090 Ti).

No GPU? Everything still works.

https://cineink.vercel.app/connect #BuiltOnVast
```
