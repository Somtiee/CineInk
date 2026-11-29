# CINEINK — GO / NO-GO (2026-11-29)

## Verdict: **GO for submission**, conditional on three human steps
1. ~~Deploy to Vercel~~ **Done:** https://cineink.vercel.app, verified (see Deployment below).
2. **Post the entry** with `@vast_ai` and `#BuiltOnVast` and submit the form at vast.ai/showcase **before 11:59 PM PT tonight** (docs/SUBMISSION.md).
3. **Record the real Vast spend** for the Prompt 9c instances in docs/GPU_BUDGET.md.

Engineering is green: every test suite passes and the production build is clean.

## Test results (actual, final code, Windows 11, Node 25.3, Python 3.14)
| Check | Result |
|---|---|
| TypeScript `tsc --noEmit` | ✅ 0 errors |
| ESLint (src, scripts, e2e) | ✅ 0 problems |
| Unit tests (Vitest) | ✅ **159 passed / 14 files** |
| Python tests (services/gpu, pytest) | ✅ **62 passed, 1 skipped** |
| Production build (`next build`) | ✅ |
| End-to-end (Playwright: mobile-375, tablet-768, desktop-1280) | ✅ **76 passed, 5 skipped, 0 failed** (skips: device-only tests run on desktop) |
| Visual captures (360/390/768/1024/1440 × dark/light, overflow check) | ✅ **80 passed**, no horizontal overflow |
| Media validator (both films, PDF, manifest) | ✅ ALL PASS |
| `npm audit --omit=dev` | ✅ **0 vulnerabilities** (was 3 high before removing the unused `kokoro-js` package) |
| Secret scan of the commit set | ✅ only `.env.example` templates; no tokens, keys or personal data |

## Bugs found and fixed in this audit
| Issue | Severity | Fix |
|---|---|---|
| Studio, Characters, Publisher, Motion and landing layouts overflowed on phones (e.g. Overview 416 px wide at 360 px; text clipped on the right) | High (mobile) | Explicit shrinkable mobile column `grid-cols-[minmax(0,1fr)]` on 12 two-column layouts; verified 0 overflowing elements at 360 px |
| Evidence page counted model warm-ups as "Active GPU time" (2.01 h vs 117.9 min of real inference) | High (honesty) | Active time now excludes warm-ups; warm-up minutes are shown separately |
| Landing motion section previewed procedural draft frames and said "GPU export renders MP4" (stale) | Medium | Replaced with the real flagship film (both aspect ratios, poster, `preload="none"` for mobile data), with accurate credits |
| "Enter Studio" and "Open the production" opened the unillustrated Lantern sample | Medium | New `/studio?sample=…` deep link opens a private copy of *The Last Lighthouse* (15/15 panels illustrated); the Lantern notice links to it |
| About page named the wrong story, said Kokoro needs a GPU, had no privacy section | Medium | Rewritten: correct credits, on-device generation, privacy, deletion, licence note |
| 3 high-severity advisories (`sharp` via `@huggingface/transformers` via `kokoro-js`) | Medium | Removed the unused `kokoro-js` dependency; the app uses the vendored browser build |
| Two e2e tests asserted the pre-GPU state (empty evidence, bulk queue creating jobs) | Low | Tests now check the page against the real log, and cover review/approve via a deliberate panel re-take |
| Render worker could freeze on a hung clip decode | High (pipeline) | 8 s decode timeout, one retry on a fresh decoder, still fallback with a logged warning (fixed earlier today) |

## Functional audit (user journeys)
| Area | Status | Evidence |
|---|---|---|
| Landing, navigation, theme | ✅ | e2e smoke; captures at 5 widths |
| Project creation, persistence, rename, duplicate, delete | ✅ | e2e + `db.test.ts` |
| Story Director, screenplay editing, safety filter | ✅ | e2e (incl. real-person name refusal) + unit |
| Character DNA, references, anchor, commit, lock | ✅ | e2e (fixtures in demo, labelled not-AI) |
| Artwork generation evidence | ✅ | 56 accepted GPU renders, provenance badges, Evidence page |
| Storyboard editing, re-take → review gates → approve | ✅ | e2e |
| Comic Publisher, balloons, typography, preflight | ✅ | e2e + manual page-by-page review |
| Reader + webtoon | ✅ | e2e, captures |
| Consistency Inspector + benchmark | ✅ | Benchmark 0.496 → 0.696 (OpenCLIP proxy) |
| Voice (cached + on-device Kokoro), subtitles | ✅ | e2e runs real Kokoro in Chromium |
| Motion Studio, playback, device MP4 | ✅ | e2e encodes a real 1080×1920 H.264/AAC MP4 |
| Exports: PDF, PNG, webtoon, JSON, WAV, SRT, MP4 | ✅ | e2e downloads + validator |
| Public demo without GPU | ✅ | All of the above run with no worker configured |
| Live mode restrictions | ✅ | `/api/live/*` → 503 without config, 401 without operator; worker auth, budget guard, kill switch, cancel, timeouts (pytest + Prompt 7 live drills) |

## Creative review
- **Comic (8 pages):** cover is strong. Nell and Perch stay consistent in face, hair and wardrobe across all story pages. Balloons follow reading order with tails on speakers; no clipped text. Weakest page: page 2 (single establishing shot, no characters). Regenerating it needs a GPU session, so it's left as is.
- **Motion comic:** 79.5 s at 1080p and vertical. Speech starts 78–100 ms after each subtitle cue. Living panels visibly animate water and clouds. Credits state "not character animation".

## Hackathon compliance (rules re-read 2026-11-29)
| Rule | Status |
|---|---|
| ≥ 1 GPU-hour between Nov 4 and Nov 29, idle excluded | ✅ 117.9 active minutes (logs in repo) |
| Individual entrant, 18+, own Vast account | ⚠️ Human: the adult account holder must be the entrant and post from their own account |
| Built after Nov 4 | ✅ Earliest project files are dated 2026-11-27 (file timestamps) |
| Public post on X/Discord/Reddit with `@vast_ai` + `#BuiltOnVast`, screenshots or video, built vs reused | ⏳ Drafted in docs/SUBMISSION.md, not yet posted |
| Entry form at vast.ai/showcase | ⏳ Not yet submitted |
| Deadline Sun Nov 29, 11:59 PM PT | ⏳ |

## Unresolved / known limitations
- Comic page 2 is visually thin; the illustrations can't be regenerated without another GPU session.
- Device Kokoro is slow (~40 s/line on CPU) with a ~90 MB first download.
- The `/studio` default sample is still the procedural Lantern story. Entry links now open the flagship instead, and three tests depend on the default.
- Prompt 9c real spend not yet recorded.

## Deployment (verified 2026-11-29)
- **URL:** https://cineink.vercel.app (Vercel Hobby, root `apps/web`, `NEXT_PUBLIC_CINEINK_MODE=demo`, no GPU or operator variables).
- **Repo:** https://github.com/Somtiee/CineInk (public, `main`).
- **HTTP checks:**
  - All pages return 200 (`/`, `/read`, `/evidence`, `/studio`, `/dashboard`, `/about`); `/library` redirects with a 307.
  - Both MP4s are served as `video/mp4` and the PDF as `application/pdf`, at the exact local byte sizes.
  - Clips, posters, manifests and the vendored Kokoro build all return 200.
- **Live mode refused:** `GET /api/live/v1/capabilities` and `POST /api/live/v1/images/render` both return **503 `live_disabled`**.
- **Browser checks:**
  - The landing film plays at 1920×1080. No broken images and no console errors.
  - Evidence shows 232/233 ok, **117.9 min**, $0.76, RTX 3090.
  - `/studio?sample=sample-last-lighthouse` opens a private copy with 15/15 panels illustrated.
  - The Reader renders the cover and pages.
