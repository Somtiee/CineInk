# Deploying CINEINK to Vercel (demo mode)

The public site needs **no secrets and no GPU**. These steps take about 10 minutes. The account owner does them; nothing here is automated.

## 1. Import the repository
1. Sign in at https://vercel.com (the free Hobby plan is enough) with the GitHub account that owns `Somtiee/CineInk`.
2. **Add New… → Project → Import** `Somtiee/CineInk`. Grant Vercel access to that repository only.
3. **Configure Project:**
   | Setting | Value |
   |---|---|
   | Project name | `cineink` (this is what gives `cineink.vercel.app` if the name is free) |
   | Framework preset | Next.js (auto-detected) |
   | **Root Directory** | `apps/web` ← important: click *Edit* and pick it |
   | Build command | default (`next build`) |
   | Output | default |
   | Node.js version | 20.x or newer (Settings → General) |

## 2. Environment variables (Production and Preview)
| Name | Value | Why |
|---|---|---|
| `NEXT_PUBLIC_CINEINK_MODE` | `demo` | Public mode: cached GPU output, browser engines, on-device voices and MP4 |
| `GPU_WORKER_URL` | *(leave unset)* | Unset = `/api/live/*` answers 503, live generation impossible |
| `GPU_WORKER_TOKEN` | *(leave unset)* | Never set this on the public deployment |
| `OPERATOR_KEY` | *(leave unset)* | Unset = operator sign-in disabled |

Optional safety switch: `CINEINK_LIVE_DISABLED=1` blocks live jobs even if the other variables are set later.

## 3. Deploy and check
Press **Deploy**. When it finishes, open the URL and check:
- [ ] Home page loads; the motion comic plays and switches 16:9 ↔ 9:16.
- [ ] `/read` opens the comic on its cover; webtoon scrolls on a phone.
- [ ] `/evidence` lists 233 log entries (228 GPU jobs, 117.9 active minutes).
- [ ] `/studio` → Export lists the flagship files with sizes and SHA-256, and the MP4 downloads play.
- [ ] `/api/live/v1/capabilities` returns **503 `live_disabled`** (proves no GPU is exposed).
- [ ] Every cached image shows the *Pre-rendered on Vast.ai — cached* badge.

## 4. Domain
**Settings → Domains**: if the project is called `cineink`, `cineink.vercel.app` is assigned automatically when free. If it's taken, Vercel gives `cineink-<suffix>.vercel.app`; use that URL in the post and README.

## Free-tier notes
- Static media (~180 MB: two 27 MB MP4s, PDF, ZIPs, images, WebM clips) is served from Vercel's CDN; Hobby includes 100 GB/month of transfer. Each full film download is ~27 MB, so heavy traffic could approach the limit; the page players stream only what's watched.
- No serverless function does heavy work in demo mode; `/api/live/*` returns immediately.
- Builds take ~3–4 minutes.

## Re-deploying
Every push to `main` redeploys automatically. Preview deployments are created for other branches and pull requests.
