# GPU Connect: troubleshooting

Every error shows a code at the bottom of the message, and the codes below match it. **Your projects and imported artwork are never affected by connection problems:** they are stored on your device.

| Code | What it means | What to do |
|---|---|---|
| `companion_missing` | The browser could not reach `127.0.0.1:7865`. | Start the companion with `python -m cineink_connect`, on the **same computer** as the browser. If you changed `--port`, note that the web app expects 7865. |
| `permission_denied` | The browser blocked local network access. | In site settings, allow *Local network access* (Chrome) for this site, then retry. Or use the locally hosted Studio (`npm run dev`, then `http://localhost:3000/connect`). Never turn off browser security. |
| `origin_not_allowed` | This site is not on the companion's allowlist. | Restart the companion with `--allow-origin https://exact-site-address`. |
| `pairing_failed` / `pairing_expired` | Wrong code, or a code older than 5 minutes. | Use the newest code in the companion window. Each code works once. |
| `session_expired` / `auth_required` | The pairing ended: 30 min idle, 4 h total, a page reload, or a companion restart. | Pair again. |
| `origin_mismatch` | The token was created by a different site. | Pair from this tab. |
| `auth_failed` | The worker rejected the token you entered. | Copy `CINEINK_WORKER_TOKEN` exactly from the worker's `services/gpu/.env`. |
| `worker_missing` | Nothing answers on the worker port, or something that isn't a CINEINK worker does. | On the GPU machine, start `uvicorn app.main:app --host 127.0.0.1 --port 8000`, then check the port in the wizard. For a managed worker, run `python -m cineink_connect doctor`. |
| `host_key_unknown` | This host hasn't been verified. | Read the host key, compare its fingerprint with the instance's own output, and trust it. |
| `host_key_mismatch` | **The server shows a different key from the one you trusted.** | Stop. If you **know** the instance was replaced (Vast reuses addresses), verify the new fingerprint on the instance itself, then remove the old key with `ssh-keygen -R "[host]:port" -f ~/.cineink-connect/known_hosts` and verify again. Otherwise, don't connect. |
| `ssh_auth_failed` | SSH refused the login. | Check the user (Vast: `root`) and that your **public** key is on your Vast account or on the server. Password logins are not supported: use a key or ssh-agent. |
| `ssh_unavailable` | OpenSSH isn't installed. | Windows: Settings → Optional features → OpenSSH Client. Linux: install `openssh-client`. |
| `network_failure` | DNS, refused connection or timeout. | Check the address and port, and that the instance is **running** in the provider console. |
| `connection_interrupted` | The tunnel or worker dropped, during or between jobs. | The job is marked failed. Check the instance, then use **Reconnect**. Imported artwork is kept. |
| `worker_unreachable` | Direct HTTPS: the worker's address didn't answer, or the worker doesn't allow this site (CORS). | Use the **newest** link: the address changes every time `start_direct.sh` starts. Check the instance is running, and on the instance run `curl localhost:8000/health` and `tail CineInk/services/gpu/data/tunnel.log`. If you use a different CineInk address, start with `CINEINK_SITE=https://that-address bash scripts/start_direct.sh`. |
| `invalid_link` | The pasted Connect link is incomplete. | Copy the whole line that starts with `https://cineink.vercel.app/connect#worker=`. |
| Chrome crashes (`STATUS_ACCESS_VIOLATION`) on the companion path | Seen on an out-of-date Chrome. | Update Chrome, or use **Direct HTTPS**, which doesn't touch localhost. |
| `invalid_config` | A field failed validation. | Hosts are plain names or IPs; users are Unix names; key files must be inside `~/.ssh`. |
| `session_limit` | This pairing reached its generation limit. | Raise *Max jobs* in GPU Connect → Usage & limits, or pair again. |
| `budget_reached` | Your **estimated** usage reached the budget you set. | CineInk stops sending jobs. **Your provider keeps billing** until you stop the instance. |
| `timeout` | The worker took longer than allowed. | Fewer steps, a smaller size, or check the worker's load. |
| Feature shows **Not enough VRAM** | The GPU is smaller than the model needs (`GPU_CONNECT_COMPATIBILITY.md`). | Use a larger GPU, or keep using the features it can run. |
| Feature shows **CUDA not visible** | PyTorch in the worker can't see the GPU. | Install a CUDA build of PyTorch that matches the driver (`nvidia-smi` shows the supported CUDA version). On Vast, `install_worker.sh --use-image-torch` keeps the image's CUDA torch. |
| Weights **download on first use** | The model files aren't cached on the worker yet. | The first job will be slow (about 18 GB in total). To load them ahead of time, run this on the worker machine (logged as `warmup`): `curl -X POST -H "Authorization: Bearer $CINEINK_WORKER_TOKEN" -H "content-type: application/json" -d '{"capability":"image"}' http://127.0.0.1:8000/v1/admin/warmup`. `scripts/check_models.py --remote` checks versions, CUDA and disk without downloading. |
| Feature shows **Mock (no AI)** | The worker was started with `CINEINK_PROVIDERS=mock`. | Restart it with `diffusers,openclip,kokoro,llm`. |

## Costs
- **Disconnecting does not stop a rented GPU.** Stop or destroy the instance in the [Vast.ai console](https://cloud.vast.ai/), following [Vast.ai's docs](https://docs.vast.ai/).
- **A *stopped* instance can still bill for storage.** Destroy it to stop that charge.
- **The budget in CineInk is an estimate** (your $/h × time connected). It is not a spending cap.

## Starting over
- **Unpair this tab:** GPU Connect → *Unpair this tab*.
- **End every pairing and tunnel:** stop the companion (Ctrl+C). A managed worker stops with it.
- **Forget all trusted hosts:** delete `~/.cineink-connect/known_hosts`.
