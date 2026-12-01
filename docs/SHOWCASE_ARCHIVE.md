# Showcase submission archive

The Vast Fall 2026 Showcase entry closed **Sun Nov 29 2026, 11:59 PM PT**.

**The submitted version:**
- **Git tag:** `showcase-submission-2026-11-29` → commit `c5e7b88` (2026-11-29 21:34 +0100, which is 12:34 PT, before the cutoff).
- **Deployment:** https://cineink.vercel.app (Vercel production, branch `main`).
- **Do not move the tag.** A push to `main` redeploys production, so merges need the owner's approval.

**Post-showcase work:** **CINEINK GPU Connect** was built on `feature/gpu-connect` and merged to `main` on 2026-12-01 with the owner's approval, so production now includes it (tag `gpu-connect-v0.2.0`). It did **not** exist at the cutoff and must not be presented as part of the entry. To see the site exactly as submitted, check out tag `showcase-submission-2026-11-29`.

## Evidence and media checksums (SHA-256, recorded 2026-11-30)
The demo video files were rendered on 2026-11-29/30 by the automated demo-video job (`docs/BUILD_STATE.md`, Prompt 11). Untracked renders are listed so they can be checked later.

| File | Bytes | SHA-256 | In git |
|---|---|---|---|
| `apps/web/public/media/flagship/the-last-lighthouse-1080p.mp4` | 26,181,448 | `31453e411fe7acf1…` | yes |
| `apps/web/public/media/flagship/the-last-lighthouse-vertical.mp4` | 26,877,549 | `839ab992e7d52214…` | yes |
| `apps/web/public/media/flagship/the-last-lighthouse.pdf` | 5,199,421 | `405201b27be2c896…` | yes |
| `apps/web/public/demo/evidence.json` | 133,995 | `73de4c3625ec9b4f…` | yes |
| `apps/web/public/demo/manifest.json` | 32,996 | `33eead8d3e2761e1…` | yes |
| `services/gpu/production/session/evidence.jsonl` | 106,602 | `823e45ecd21d8916…` | yes |
| `services/gpu/production/video-run/evidence.jsonl` | 9,010 | `20cbf21785b2b396…` | yes |
| `services/gpu/benchmarks/mock-2026-11-28/results.json` | 13,086 | `fd341a07fad356d9…` | yes |
| `artifacts\demo-video\cineink-hackathon-demo-1080p.mp4` | 144,333,687 | `330ec283fe8619c4…` | no (local only, gitignored) |
| `artifacts\demo-video\cineink-live-evidence.mp4` | 100,569,222 | `493b4be0028aba25…` | no (local only, gitignored) |
| `artifacts\demo-video\cineink-mix-master.wav` | 37,712,910 | `cfbe9be907cea72f…` | no (local only, gitignored) |
| `artifacts\demo-video\cineink-narration-script.md` | 5,355 | `8d4af60bddcace43…` | yes |
| `artifacts\demo-video\cineink-narration.wav` | 56,569,292 | `31eef52fca631c25…` | no (local only, gitignored) |
| `artifacts\demo-video\cineink-poster.png` | 2,895,746 | `7440be6b345a1cdf…` | yes |
| `artifacts\demo-video\cineink-social-teaser-1080p.mp4` | 41,248,178 | `1112516a5f674243…` | no (local only, gitignored) |
| `artifacts\demo-video\cineink-social-vertical.mp4` | 30,265,622 | `cc66100554fc6128…` | no (local only, gitignored) |
| `artifacts\demo-video\cineink-subtitles.srt` | 3,917 | `61284766e1a07608…` | yes |
| `artifacts\demo-video\cineink-thumbnail.jpg` | 158,871 | `eb5e290c4104ee42…` | yes |
| `artifacts\demo-video\cineink-video-production-manifest.json` | 30,949 | `10d625587dbccda8…` | yes |
