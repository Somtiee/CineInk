# Build state

_Last updated: 2026-11-30 (Prompt 12 — **GPU Connect** released 2026-12-01 (merged to `main`, live at /connect, tag `gpu-connect-v0.2.0`); showcase build frozen at tag `showcase-submission-2026-11-29`). Earlier: 2026-11-29 (Prompt 10 — **audit GO**, README + submission kit, GitHub push; Prompt 9c — **living panels DONE**: 7 Wan2.2 clips in the flagship films, 83.9 active GPU-min this session, 117.9 total across Prompts 7 and 9c). Prompts 1–6 = foundation, brand, dashboard, Story Director, Character DNA / Art Director, publishing._

_Prompt 9 — **Motion Studio + Export Studio DONE**: comic PDF, webcomic, 1080p and vertical narrated MP4s rendered locally with FFmpeg and validated. See the Prompt 9 section._

_Prompt 8 — **Voice Studio DONE on CPU** with Kokoro-82M (licensed Apache-2.0, synthetic voices, no cloning): 10 lines, 40.3 s master, 113 s CPU. Hear it in Studio → Voice._  **Deadline: Sun Nov 29 2026, 11:59 PM PT.**

## Done
- **Docs**: CLAUDE.md, AGENTS.md, ARCHITECTURE, HACKATHON_RULES (verified from vast.ai pages), ART_DIRECTION, GPU_BUDGET, REFERENCES, QUALITY_GATES.
- **Contracts**: `shared/fixtures/*.json` validated by zod (`apps/web/src/lib/contracts.ts`) and pydantic (`services/gpu/app/schemas.py`).
- **Web engines (in-browser, deterministic)**: Story Director (scene segmentation 4–6, dialogue attribution incl. "the fox said" and continuation quotes, shot/camera/mood/time-of-day heuristics), Character DNA, Art Director prompt compiler (style→shot→DNA→action→setting→light, token estimate, IP-Adapter when anchor exists), procedural draft frames (SVG, labelled), palette-heuristic consistency, motion timeline + camera math, safety filter.
- **Providers**: `demo` (browser engines + `/demo/manifest.json` cached GPU assets + `/demo/evidence.json`) and `remote` (local FastAPI or `/api/live` proxy). No silent fallback to the browser director when the worker fails; the UI offers it explicitly.
- **UI**: landing, Studio (Story · Characters · Storyboard · Comic · Voice · Motion · Export), Reader (webtoon + page grid + print/PDF), Library (IndexedDB), GPU Evidence (real log or empty state), Operator sign-in, About/credits. Provenance badge on every image. Unavailable actions are disabled and give a reason.
- **Live security**: `/api/live/*` needs `GPU_WORKER_URL`+`GPU_WORKER_TOKEN` (server env) **and** an operator cookie from `OPERATOR_KEY`; otherwise 503/401. Worker refuses to boot without a token unless `CINEINK_ALLOW_NO_AUTH=1`.
- **Worker**: FastAPI with bearer auth, one job at a time, evidence JSONL with est. cost, budget guard (HTTP 402), SSRF-safe asset resolution, safety re-check. Providers: mock (CPU), SDXL+IP-Adapter, OpenCLIP, Kokoro, small LLM (JSON beats → validated Screenplay), FFmpeg motion.

## Prompt 2 — brand identity & website (done)
- **Brand**:
  - Original mark (sprocketed frame + split ink drop), wordmark and SVG favicon (`src/app/icon.svg`, `components/brand/Logo.tsx`).
  - Palette tokens: Cinema Black, Charcoal, Ivory, Studio Gold, Terracotta, Muted Sage.
  - Instrument Serif / Instrument Sans / JetBrains Mono / Comic Neue.
- **Themes**:
  - Dark (default) and light, built from semantic `--ci-*` tokens with AA-checked contrast.
  - Pre-paint boot script and a header toggle. The choice persists in localStorage and otherwise follows `prefers-color-scheme`.
- **Component system**: `container-cine`, `eyebrow`, `label`, `btn-primary/ghost`, `field`, `card`, `SectionHead`, `Reveal` (visible-by-default), `Timecode`, `CameraFrame`.
- **Landing**:
  - Cinematic hero (parallax, slate metadata, Enter Studio / Explore Showcase).
  - Live story → comic → film demo running the real Story Director. It's editable and safety-checked.
  - Character DNA explainer showing the real DNA records and identity phrase.
  - Cover and page previews.
  - Key-frame gallery.
  - Motion comic screen: in-view autoplay, 16:9 ↔ 9:16, timecode and segmented scrubber.
  - Editorial use-cases list.
  - 12-department live-vs-demo table.
  - "Built on rented GPUs" section with a non-endorsement statement.
  - FAQ (details/summary).
  - Closing CTA and a professional footer.
- **Identity carried through the product**:
  - Studio header and pill stepper.
  - Reader opens on the cover, with mono scene folios.
  - Library and Evidence headers.
  - About credits updated.
  - Motion canvas exports use the brand fonts and colours.
- **Temporary artwork**:
  - `npm run art` (`scripts/generate-temp-art.mjs`) writes the original SVG hero, cover and three character studies, plus `public/art/manifest.json`, which holds a replacement brief per slot for Prompt 7.
  - All are labelled on the page as temporary, not AI.
- **Story Director**: when no location is found, scenes are titled from their opening words instead of "Scene N".
- **Visual QA**:
  - `npm run screens` captures 6 pages × 2 themes × 5 widths (360/390/768/1024/1440) to `apps/web/screenshots/` and fails on horizontal overflow.
  - Issues found in the captures and fixed:
    - Scroll-reveal content was invisible on SSR / in full-page captures.
    - Hero city was too dark.
    - Cover title collided with the moon.
    - Comic pages stretched with empty paper.
    - "Paused" chip overlapped the caption.
    - Use-case rows were cramped at 1024px.
- **References**: Framer pages were reviewed for principles only (see REFERENCES.md). Nothing was copied or purchased.

## Prompt 3 — Dashboard & creative workspace (done)

### Dashboard (`/dashboard`)
- Project CRUD: create (dialog with title/kind/language), rename, duplicate, delete, open, read.
- Search by title/logline; sort (updated / created / title); kind filter tabs (All / Comics / Webcomics / Motion).
- Cover thumbnails with kind-aware aspect (comic → 2:3, webcomic → 4:5, motion → 16:9) and a per-kind label.
- Recent projects rail (last 4), tracked via a new `settings` object store.
- Guided onboarding card dismissed into `app.onboarded`.
- Meaningful empty state (filter vs library) with a direct call to action.
- JSON import and per-project export via the existing `cineink-project@1` format.
- Sample projects section: "The Lantern Cartographer" (motion) and "The Brief" (comic). Opening a sample **copies it into the library first**, leaving the shared sample unchanged for other visitors. All project ids (including scene/panel ids) are freshly namespaced to avoid ID collisions.
- `/library` 308-redirects to `/dashboard`.

### Creative workspace (`/studio?p=<id>`)
- Professional creative-application layout — **not** an admin dashboard:
  - Workspace header with project title, scene/panel/style summary, save indicator and project-settings disclosure.
  - Vertical rail of 9 modules on desktop (`lg:` width 4 rem, icon-only with tooltip); horizontal pill tabs on mobile.
  - Canvas area that fills remaining space.
  - Bottom scene/panel timeline with coloured segments (empty / art / selected) that acts as a scrubber into Storyboard.
- Modules:
  - **Overview** (new) – stat tiles, progress bar (art/panels), scene list, "where to go next" launcher and key frame.
  - **Screenplay** (ex-Story), **Characters**, **Storyboard**, **Comic Publisher**, **Voice**, **Motion**, **Export** — the existing modules, now addressed by the new `setModule`.
  - **Consistency Inspector** (new) – groups panels by character and scores them via the provider (OpenCLIP live / palette-heuristic demo).
- Project settings panel (expandable from the header): title, kind, aspect (kind-aware), language, art style.
- Visitors who land on `/studio` with no `?p=` work on the shared sample in memory; a "Not saved (sample)" badge explains it. The first save creates their own private copy in IndexedDB.
- Save/autosave behaviour:
  - New `SaveStatus` state: `saved | saving | dirty | error | unsaved`.
  - Visible pill with icon that doubles as a manual save button when dirty.
  - `initAutosave()` subscribes to the Zustand store and debounces 1.2 s; only fires once a `projectId` exists, so sample edits never leak into IDB.

### Persistence (`src/lib/db.ts`)
- IndexedDB upgraded to v2 (migration from v1): added `settings` object store; existing records are back-filled on read with `defaultSettings`.
- API: `saveProject`, `listProjects`, `getProject`, `deleteProject`, `renameProject`, `duplicateProject`, `cloneProject`, `createFromScreenplay`, `recentProjects`, `touchRecent`, `getAppSettings`, `setAppSettings`. A test-only `__resetDb` helper closes the cached connection.
- `cloneProject` rewrites nested scene/panel ids so duplicates and sample copies cannot collide.

### Mobile adaptation
- Dashboard grid: 2 / 3 / 4 columns at 360 / 640 / 1280 px.
- Workspace rail hidden below `lg`; replaced by a horizontally-scrolling pill tab bar.
- Bottom scene timeline stays single-line-scrollable at every width.
- New-project dialog uses `w-[min(540px, 100vw-1.5rem)]` so it never overflows on mobile.

### Public-visitor safety
- Opening a sample always runs through `createFromScreenplay` to generate a fresh project id; the shared SAMPLES list in memory is never mutated.
- Autosave refuses to fire while `projectId === null`.
- Unit test `store.test.ts > save() on a sample creates a new project record isolated from other visitors` enforces this.

### Future (clearly marked, not pretending to be done)
- GPU-backed renders on panels, character sheet rendering, Kokoro TTS and FFmpeg MP4 export still require the Vast worker (Prompt 7).
- Consistency scoring in demo mode is the palette heuristic (labelled) — OpenCLIP needs the worker.
- The "Reader" link in the dashboard does not yet carry unsaved changes; reading the committed version is intended.

## Prompt 4 — Story Director, Production Bible, flagship production (done)

### Extended inputs
`StoryInput` now carries: `audience` (`all-ages | teen | adult`), `illustrationStyle` (ArtStyle id), `format` (`comic | webcomic | motion`), `targetDurationSec` (15–600s). All optional on the wire so older project files still validate. Manuscript ingestion accepts in-page editing or `.txt` import (clamped to the existing 20 000-character limit).

### Structured outputs
Every scene emitted by `directStory` now carries:
- `summary`, `location`, `timeOfDay`, `mood` (existing)
- **`environment`** — visual phrase (extracted from prose keywords, falls back to location)
- **`lighting`** — short cue per time of day (dawn/day/dusk/night)
- **`palette`** — up to six hex colours blended from character palettes + a lighting accent
- **`continuity`** — on-page characters + visible props (map, lantern, compass, etc.)
- **`approved`** — author signoff flag (default false)
- **`estimatedDurationSec`** — summed from panel durations; auto-rescaled to `targetDurationSec` when it falls inside a safe range (factor 0.6–1.6)

`Screenplay` also carries a top-level `synopsis` (3–4 sentences) and a `bible` reference.

### Production Bible (`src/lib/engines/productionBible.ts`)
First-class structured contract — mirrored in zod + pydantic, fixture `shared/fixtures/production-bible.json`:
- **BibleCharacter** — a Character plus a `lockedPhrase` (the identity line the Art Director writes into every prompt) and `continuity` facts.
- **Environment** — name, summary, palette (2–6 hex), lighting, props.
- Rules buckets: `cameraRules`, `lightingRules`, `continuityRules`, `propsCatalog`.
- `locked: boolean` — when true, the UI marks the bible as the final source of truth.
- `buildBible(sp, opts)` constructs a bible from a screenplay. `lockBible(b)` flips the flag.
- `validateCoverage(sp)` ensures every panel character id is defined in the bible.
- `resolveBibleCharacter` / `resolveEnvironment` are used by `compilePanel`; the Art Director now resolves identity via the Bible BEFORE the live screenplay cast so edits to a character mid-production do not drift between panel renders. A unit test (`'uses the locked phrase, not the free-text cast'`) enforces this.

### Flagship production — THE LAST LIGHTHOUSE
`src/lib/demo/lastLighthouse.ts` ships an original story (atmospheric coastal adventure, two explorers Nell Varro and Perch Olin, derelict lighthouse, hidden fishing village discovery) with:
- 5 visually distinct scenes: Blackcomb Cove, The Stair, Inside the Keeper's Room, The Lamp Returns, A Thousand Answers.
- 5 locked environments with full palette, lighting and prop lists.
- Hand-crafted locked DNA + voice for Nell and Perch, including non-trivial locked identity phrases ("braided dark auburn hair", "patched fisherman's jumper", "brass hand-lantern (initially unlit)").
- A locked bible shipping in-app, pre-approved scenes, and a complete synopsis.
- Camera, lighting and continuity rules written for this production ("Perch carries the brass hand-lantern (unlit until Scene 4)").
- Appears as the FIRST dashboard sample tagged "Flagship production · locked Production Bible shipped with Cineink".

### Screenplay editor
`ScreenplayModule.tsx` — a professional-grade scene editor with:
- Validation banner driven by live `ScreenplaySchema` safeParse + per-scene approval count.
- "Approve all scenes" / "Reset approvals" bulk actions.
- Per-scene card with inline title/summary/location/time-of-day/lighting/environment editing.
- Scene reordering via up/down buttons (ids preserved; `index` re-numbered).
- Inline dialogue editing with speaker, kind (speech/thought/caption/sfx) and text rows; add/remove lines.
- Scene palette chips and continuity notes displayed in-place.
- "Manuscript & inputs" tab — full Story Director form, now with audience, format, illustration style and target duration + .txt import.
- "Refresh Bible" button re-derives the Bible from the current screenplay.

### Production Bible viewer (`BibleModule.tsx`)
Read + light-edit module showing synopsis, audience, illustration style, every locked character (with palette chip row, locked phrase and continuity bullets), every environment (palette, lighting, props), camera / lighting / continuity direction rules, plus a live-compiled example render prompt for Scene 1 Panel 1 so the author can see exactly what the Art Director will send. Toggle: `locked` / `unlocked`. "Rebuild" button re-derives from the screenplay.

### Store
- New module ids: `screenplay` and `bible`. Legacy `story` is treated as an alias to `screenplay` so old nav links still work.
- New actions: `updateScene`, `moveScene`, `setSceneApproval`, `setAllScenesApproval`, `updateBible`, `rebuildBible`.
- Autosave keeps the Prompt-3 guarantees (debounced 1.2 s, refuses to persist while in sample mode).

### Worker LLM provider
- Documented in `docs/LLM.md`: `Qwen/Qwen2.5-1.5B-Instruct` (Apache-2.0, ~3.2 GB VRAM fp16, 32k context). Rejected alternatives (Llama 3.2-1B licence, TinyLlama reliability, Phi-3.5 footprint, hosted paid APIs) documented too.
- `LLMStory.direct()` now runs a two-attempt validated structured-output loop: parse → `beats_to_screenplay` → `Screenplay.model_validate`; on failure the retry prompt carries the error message and asks the model to correct it. Second failure → HTTP 422 → the UI offers the deterministic Story Director explicitly (never silently labelled AI).
- `_extract_json` handles raw JSON, markdown fences, and leading commentary.
- `beats_to_screenplay` now emits the extended scene fields, builds a locked bible from the LLM output, and registers environments from each scene's `location`.
- The system prompt enforces original characters and all-ages content at the model level.

### Safety / content safeguards
- Server + client safety filters unchanged (block NSFW, gore, minors-in-unsafe-context, franchise characters, named real people).
- Audience defaults to `all-ages`; every safety reason continues to surface to the user, never silently suppressed.
- Input text capped at 20 000 chars at the contract layer.

### Non-goals (intentionally deferred)
- Panel drag-and-drop reordering remains a two-button affair (keyboard-accessible; dnd-kit integration is a Prompt-5+ concern).
- Panel-level approval is derived from scene-level approval; per-panel approval is not yet an explicit field.
- The Art Director consumes the locked bible but does not yet refuse a drifted screenplay; it just prefers the bible. Hard enforcement would deserve its own prompt.

## Prompt 5 — Character DNA & Intelligent Art Director (done, fixtures only)

**No GPU was rented and no paid API was called.** Every image produced in this prompt is a labelled procedural fixture. The SDXL / IP-Adapter worker code is written and unit-tested on CPU against the mock provider, but it has not run on a GPU yet.

### Contracts (TS zod + Python pydantic + shared fixtures)
All new fields default, so Prompt 1–4 projects still load. `db.normalizeScreenplay` fills them and upgrades old styles on read.
- **Character DNA:** `distinguishing`, `references[]`, `anchorReferenceId`, `outfits[]`, `activeOutfitId`, `version`, `versions[]` and `locked` on Character.
- **Scene:** `outfits` (characterId → outfitId).
- **ArtStyle:** structured `medium`, `linework`, `texture`, `lighting`, `palette`, `paletteWords`, `background`, `composition`, `avoid`, `validated`.
- **RenderRequest:** `prompt2`, `negative2`, `sampler`, `kind`, `styleId`. Sizes may now reach 1536 (multiples of 64) for SDXL ~1MP buckets.
- **New types:** `GenerationSettings`, `ReferenceImage`, `OutfitVariant`, `CharacterVersion`, `RenderJob`, `GateResult` and `RenderPlan`.
- **New fixtures:** `render-request-sdxl`, `character-dna`, `art-style`, `render-job`, `render-plan`.

### Art direction presets (`engines/styles.ts`)
- Six presets: Cinematic Graphic Novel (house), Japanese Manga, Watercolor Storybook, Stylized 3D Animation, Retro Comic and Noir Illustration.
- Each has linework, texture, lighting, palette, background, composition and an avoid list.
- A test checks they contain no artist, studio or franchise names.
- All are `validated: false` until a GPU run is reviewed.
- Legacy ids alias to the new presets.

### Generation compiler (`engines/compiler.ts`)
Combines the approved screenplay, the Bible's published identity and environment, the approved anchor reference, shot grammar, the scene lighting and the preset.
- Content goes to SDXL encoder 1 and look to encoder 2.
- A token fitter trims or drops by priority. A test checks every panel × every preset stays within 77 tokens per encoder, including the negatives.
- Identity text depends on shot distance and leaves names out.
- IP-Adapter scale is set by shot, can be overridden, and is off when there's no approved anchor.
- Sizes use the SDXL bucket for the project aspect.
- Seeds are deterministic per take.
- Prompt hash and full `GenerationSettings` are recorded for reproducibility.
- Warnings cover: unanchored characters, an anchor rendered in a different preset, unapproved outfits or scenes, words that tend to produce lettering, and sections dropped for budget.

**Multi-character policy** (`chooseStrategy`):
- One identity per panel: the speaker gets focus, and medium/close two-shots get a recommended split.
- Over-the-shoulder shots show the second character only as a foreground shoulder.
- Wide and establishing shots render as a distant group with a lower IP-Adapter scale.
- Regional IP-Adapter masks and ControlNet were evaluated and deferred (reasons in ART_DIRECTION.md).

### Character DNA (`lib/characterOps.ts`) + Character Studio (`components/characters/`)
**Publishing model:** the live cast is the draft and the Production Bible is published. *Commit vN* snapshots the draft and publishes it; the compiler only reads published identities.

**Fixed:** Prompt-4 code shared the same `dna` object between the cast and the Bible, so draft edits could leak into the "locked" identity. A test caught it; Bible entries are now deep clones.

**Rules:**
- *Lock* needs at least one commit. It blocks DNA edits, restores and anchor changes.
- Outfit variants can still be added while locked.
- Only approved references can become the anchor.
- The anchor, and any reference a committed version used as its anchor, cannot be deleted.

**Character Studio tabs:**
- **Identity:** DNA fields, distinguishing marks, palette, seed, voice, a compiled identity preview and the published Bible line.
- **References:** render turnaround, expression, pose or outfit sheets. Approve, reject or delete, set the anchor, regenerate a new take, compare two side by side with settings differences highlighted, and see per-reference reproducibility metadata.
- **Outfits:** add variants, approve them, choose the active one, render an outfit sheet.
- **Versions:** history with anchor thumbnail, differences from the draft, and restore.
- **Scenes & continuity:** scene associations, per-scene outfit override, and a prop × scene matrix.

Mobile: the cast list becomes a scrollable chip row and the tabs scroll.

### Intelligent Art Director (`components/studio/ArtDirectorModule.tsx`)
- Preset picker with full preset breakdown.
- Inference settings: steps, CFG, sampler, takes per panel, IP-Adapter override.
- Compiler preview for any scene/panel: strategy, warnings, per-encoder token meters, every section with kept / trimmed / dropped, negatives and reproducibility.
- Render queue: queue approved scenes, cancel, retry, clear.
- Artwork review: ten quality gates (auto + reviewer), approve, reject, new take, next for review.
- Export render plan.

The Storyboard inspector queues renders and shows the same compiled preview.

### Quality gates & jobs (`engines/qualityGates.ts`, `lib/renderQueue.ts`)
- **Before rendering:** composition, no-text, no-duplicates and anchor gates are checked automatically.
- **After rendering:** OpenCLIP score → consistency gate (pass ≥ 0.80). The demo palette heuristic can only give *warn*.
- **Approval:** a panel can't be approved while any gate is unchecked or failed.
- **Job states:** queued → running → needs-review → approved/rejected, plus failed/cancelled.
- **What persists:** reference renders persist on the character as pending; approved panel art persists on the panel. Jobs themselves are session-only.

### Worker (`services/gpu`)
- `SDXLImage` now passes `prompt_2` / `negative_prompt_2` (pure `sdxl_call_kwargs`) and switches scheduler by sampler (`SAMPLERS`: DPM++ 2M Karras, Euler a, DDIM).
- Safety checks both prompts.
- Pydantic mirrors every new contract.
- `scripts/render_plan.py` replays an exported plan against any worker, writes PNGs plus `manifest.json`, and relabels outputs `gpu-cached` for the demo.
- Fixture (`data:`) anchors are stripped from plans and reported. The live provider refuses to send them to the worker.

### Fixtures, clearly labelled
- `engines/referenceFixture.ts` draws code-only turnaround, expression, pose and outfit plates with no lettering. The badge reads **"Fixture · procedural, not AI"**.
- Panels stay "Draft frame · procedural, not AI" unless a real cached Vast render exists.
- Provenance badges were re-coloured for contrast in the light theme.

## Prompt 6 — Storyboard, Publisher, Reader, Consistency Inspector, GPU prep (done, no GPU used)
- **Storyboard Studio** (`components/storyboard/*`, `StoryboardStep`):
  - dnd-kit reordering of scenes and panels: pointer, touch (long-press) and keyboard (Space + arrows). Every drag also has arrow buttons.
  - "Render scene" queues every panel. Scene descriptions are editable inline.
  - Inspector: character links (with anchor and "speaks"), framing editor (drag, x/y/zoom, reset), dialogue editing, shot/camera/duration.
  - Takes: "New take", "Use this version", side-by-side comparison with seed and provenance.
- **Comic Publisher** (`lib/publisher/*`):
  - Layout engine → display list → SVG (screen and vector export) and canvas (PNG, and 300-dpi PDF via pdf-lib).
  - Formats:
    - Print comic: 6.625×10.25 in trim plus 3.2 mm bleed.
    - Web page (1600 px).
    - Vertical webtoon (800 px strips).
  - Templates: splash, widescreen, stacked, mixed, tiers, classic-6.
  - Covers, a credits/contents page and chapter headings.
  - Margins, gutters, borders and colours are all editable. Folios on outer corners; a page-count multiple-of-4 note.
  - Lettering is live type, never baked into the art:
    - Lozenge speech balloons with curved, adjustable tails; cloud thought balloons.
    - Captions and SFX.
    - Text fitting with an overflow error, and a crowding warning.
    - Per-line manual placement.
  - Preflight panel. Exports: SVG page, PNG page, PDF (all pages).
- **Comic Reader** (`components/reader/ComicReader.tsx`):
  - Page mode and vertical mode; phones default to vertical.
  - Spreads, zoom 1–4× (buttons, keys, ctrl+wheel, pinch) with pan, full screen.
  - Swipe and tap zones, a scrubber, keyboard ←/→/PgUp/PgDn/Space/Home/End/+/-/0/F.
  - Page-turn animation, respecting reduced motion.
- **Consistency Inspector** (`InspectorModule`, `engines/regions.ts`):
  - Each tile shows the approved reference beside every appearance, with an editable character region (drag, arrows, sliders). The region is a shot/slot estimate because there is no detector.
  - Region-cropped scoring: OpenCLIP ViT-H-14 on the worker, a colour histogram in demo/mock.
  - Bands: heuristic scores are never "strong".
  - Findings: no anchor, style mismatch, draft frame ("meaningless"), stale score, low proxy, reviewer flag, outfit.
  - Human verdict and note. "Regenerate N flagged" queues only flagged or weak panels.
  - The UI states that embeddings neither prove identity nor guarantee continuity.
  - Scoring is disabled, with a reason, without an approved anchor or real renders.
- **Server-side controls** (`services/gpu/app/guards.py`, `main.py`; web `lib/liveGuard.ts`, `api/live`):
  - Emergency stop: `CINEINK_DISABLED=1` (sticky) or `POST /v1/admin/disable|enable` → 503.
  - Jobs-per-hour sliding window → 429. Concurrency semaphore plus bounded queue wait → 429.
  - Per-job timeout → 504. SDXL aborts at `callback_on_step_end`; others are answered at the deadline while the slot stays held.
  - Capabilities report the disabled state and limits.
  - Proxy: `CINEINK_LIVE_DISABLED`, per-minute limit, admin paths POST-only.
  - Operator panel → Worker controls: state, logged spend, jobs/hour, timeout, Emergency stop / Resume. Disabled with a reason when the worker is unreachable.
- **GPU preparation**:
  - `requirements-gpu.lock.txt`: hashed, linux x86_64 / CPython 3.11, `uv pip compile`. pip's cross-platform dry run produced a Windows-marker lock and was rejected.
  - `models.json` and `scripts/check_models.py`: Python/package/CUDA/VRAM/disk, plus Hub file checks with `--remote`.
  - `scripts/install_worker.sh` refuses a weak token or no-auth.
  - `docs/GPU_RUNBOOK.md`.
- **Benchmark**:
  - `scripts/benchmark_consistency.py`: text-only vs reference-conditioned with matched prompt/negative/seed/size/steps/CFG/sampler. Records latency, worker seconds, cost, seeds, dimensions, region similarity and failures; writes `review.csv` (never overwritten).
  - `scripts/contact_sheet.py`: accepted/rejected frames and `review_summary.json`.
  - Art Director → "Export review log" (CSV of accepted/rejected/failed jobs).
- **MOCK benchmark run** (`services/gpu/benchmarks/mock-2026-11-28/`, over real HTTP against the local mock worker):
  - 18/18 renders, labelled **MOCK**.
  - Baseline and reference scores are identical (mean 0.3479) because the mock image provider ignores the reference. This tests the plumbing only and is **not a result**.
  - Kill-switch drill on the same worker: disable → render 503 → enable.
- **Visual defects found in real screenshots and fixed**:
  - Reading-order badges covered captions (moved to the bottom-left).
  - Translucent cover band left a hard seam (replaced with a solid masthead, art window and footer).
  - Draft frames baked a thick black border.
  - 10 false aspect warnings on placeholders.
  - Duplicated "Front cover" label.
  - Thumbnail captions read "cover front".
  - Format name truncated in the select.
  - On mobile, the settings form pushed the page preview down about 1,250 px (preview now comes first).
  - Contact-sheet em dash rendered as a box.



## Prompt 12: GPU Connect (post-showcase, 2026-11-30, branch `feature/gpu-connect`)
**Not part of the showcase entry.**
- The submitted build is tagged `showcase-submission-2026-11-29` → `c5e7b88` (docs/SHOWCASE_ARCHIVE.md, which also records SHA-256 checksums of the films, evidence and demo-video renders).
- The demo-video scripts and metadata that were uncommitted are now committed on this branch (`82b4917`).
- **Released 2026-12-01:** the owner approved; fast-forward merge to `main` (`123f807`); production redeployed and checked (all pages 200, `/api/live` 503); tagged `gpu-connect-v0.2.0`.

**Built:**
- **`services/connect`**, the CINEINK Connect companion (Python/FastAPI, loopback only):
  - exact Host and Origin checks, terminal pairing codes, and in-memory hashed sessions bound to their origin;
  - an allowlisted worker proxy with per-session asset isolation;
  - managed or attached local workers, and SSH tunnels (argv only, `-F none`, strict host keys in its own `known_hosts`, a changed key is never replaced);
  - capability negotiation from the VRAM figures in `models.json`;
  - session generation limits, an estimated budget (labelled, not a cap), history, cancel, disconnect, redaction, and a `doctor` command.
- **Worker 0.2.0:**
  - `GET /v1/system` (nvidia-smi, torch CUDA, disk, cached weights);
  - `POST /v1/assets/upload` (Pillow-validated);
  - `parentwatch.py`, so managed workers exit if the companion dies. This was found as a real bug: a hard-killed companion orphaned its worker.
- **Web:**
  - `/connect`: onboarding with "Continue without a GPU" first, wizards (local, Vast.ai, custom), dashboard and docs links;
  - `lib/connect/*` (client, in-memory store, SSH-paste parser);
  - `providers/connect.ts`: only `ready` or `mock` features go to the user's worker, results are imported as data URLs, and references are uploaded first;
  - a `useProvider` hook;
  - contextual hints in Storyboard, Art Director and Inspector, a compute row in Project settings, and a header badge.
  - **Manual artwork upload** per panel (`lib/upload.ts`, "Your artwork · uploaded").
- **Fixes along the way:**
  - the header wrapping at 1024 px after the new nav item;
  - a Zustand selector loop (caught by the live e2e);
  - the disconnect billing notice vanishing with the dashboard;
  - ESLint now ignores `public/vendor/**`. The vendored Kokoro bundle was already failing lint on the submission tag.

**Tests (2026-11-30, this machine: Windows 11, no NVIDIA GPU):**
- `services/connect` pytest: **112 passed**. This includes the real companion process plus a real managed worker (render, import, disconnect), and a hard kill that the worker survives for no more than about 3 s.
- `services/gpu` pytest: **65 passed, 1 skipped** (was 62/1; 3 new).
- Web: `tsc` ✅ · `npm run lint` ✅ (0 problems) · vitest **173 passed** (was 159) · `next build` ✅ (`/connect` static).
- Playwright default suite (375/768/1280): **99 passed**, run with `--grep-invert "on this device"`. The 2 on-device media specs (CPU MP4 encode and Kokoro synthesis, each built to take up to 20 min) did not finish within 7 min on this busy machine. They don't touch GPU Connect code, and their result is recorded below once they finish.
- Playwright live (`playwright.connect.config.ts`, real companion and worker): **2 passed**.
- `npm run screens`: **90 passed** (360/390/768/1024/1440 × dark/light, `/connect` added; 1024/1440 re-captured after the header fix).

**Not verified:**
- a real NVIDIA GPU;
- a real Vast.ai instance or SSH host (`ssh -G` validates the arguments only);
- the public HTTPS site reaching the companion (Chrome Local Network Access, Firefox, Safari).

**Screenshots:** `artifacts/gpu-connect-launch/01–05*.png` and `06-launch-graphic-1920x1080.png`. 03 and 04 show a mock worker and are labelled on the image.

**Live GPU test (2026-12-01): PASSED.**
- **Setup:** the owner rented an RTX 3090 Ti on Vast.ai.
- **Path:** worker from the pinned tag, companion on Windows, then SSH tunnel with a verified host key, authenticated health check and live telemetry. The owner's real Chrome paired from the public site.
- **Jobs:** 5 GPU jobs, 0 failed, 49.3 s of GPU time. SDXL takes about 9 s per 1344×768 panel. Details in `docs/RELEASE_NOTES_GPU_CONNECT.md` and `artifacts/gpu-connect-launch/vast-live-test/`.
- **Bugs found and fixed:** CRLF in `install_worker.sh` (v0.2.1) and CRLF in `.env.example` (v0.2.2). v0.2.2 also adds one-click pairing.

**Tests (v0.2.2):**
- companion pytest: 114 passed
- worker pytest: 66 passed, 1 skipped
- vitest connect suite: 15 passed
- Playwright GPU Connect desktop: 8 passed
- on-device media e2e: MP4 export passed (785 s CPU encode); Kokoro skipped on this machine

**Deliverables:**
- tutorial video: `artifacts/gpu-connect-launch/cineink-gpu-connect-tutorial-1080p.mp4`
- X post: `docs/X_POST_GPU_CONNECT.md`

## Prompt 11 — Hackathon demo video (2026-11-29/30, automated)
Output is in `artifacts/demo-video/`. The scripts in `artifacts/demo-video/production/` are tracked; the renders and intermediates are gitignored.

**How it was made:**
- **Capture:** Playwright against the live https://cineink.vercel.app at 1920×1080 @1.5x and 390×844 @3x, giving 50 captures.
- **Brand text:** titles, labels, captions, data plates, thumbnail and poster are rendered as HTML using the site's real fonts and tokens.
- **Narration:** 22 lines with Kokoro `af_heart` on CPU, 155 s of speech.
- **Music and SFX:** an original score and sound effects synthesized in code.
- **Composition:** `compose.py` composites in PIL and pipes to FFmpeg 9.0.2 (x264 CRF 17, BT.709, AAC 192k), then a two-pass loudnorm.

**Deliverables:**

| File | Duration | Format | Size |
|---|---|---|---|
| `cineink-hackathon-demo-1080p.mp4` | 196.4 s | 1920×1080 · 30 fps · H.264 yuv420p · AAC 48 kHz | 144.3 MB |
| `cineink-social-teaser-1080p.mp4` | 69.6 s | 1920×1080 | 41.3 MB |
| `cineink-social-vertical.mp4` | 51.7 s | 1080×1920 | 30.3 MB |
| `cineink-live-evidence.mp4` | 176.5 s | 1920×1080 | 100.6 MB |

The evidence reel contains:
- the raw Wan2.2 clips at real speed, each with its logged GPU seconds (~620 s per 4 s clip);
- the evidence log;
- nvidia-smi output;
- the benchmark;
- the full flagship film, unedited.

Supporting files:
- `cineink-subtitles.srt` (42 cues)
- `cineink-narration.wav` (stem)
- `cineink-narration-script.md`
- `cineink-thumbnail.jpg` (1280×720)
- `cineink-poster.png` (1600×2400)
- `cineink-video-production-manifest.json` (probe, SHA-256, loudness, QA frames, timeline, sources, honesty notes)

**QA (`production/finalize.py`):**
- PyAV/libavformat probe: all 4 MP4s are H.264 yuv420p 30 fps with AAC 48 kHz stereo.
- Full FFmpeg decode: 0 errors.
- Loudness: −16.1 to −17.1 LUFS, true peak ≤ −1.29 dBTP.
- About 60 extracted frames inspected.

**Fixed during QA:**
- music too loud under the voice (re-ducked to about 15 dB below speech);
- caption chunks cross-fading over each other;
- translucent label pills;
- plate footnote colliding with captions;
- VRAM units (GB everywhere);
- job count corrected to 228 from `evidence.json`.

**Limitations:**
- `ffprobe` is not installed, so PyAV was used instead.
- No live GPU screen recording exists; the evidence reel says so on screen.
- No 4K version: the source art is 832–1344 px.
- The main cut is 3:16. X allows 2:20 for non-Premium accounts, so post the teaser there and the main cut on YouTube.
- The second session's Vast bill was not recorded; the video shows $0.53 billed for session 1 and an estimated ≈ $0.76 total.
- C: has 0 GB free, so the page file can't grow. Two parallel renders crashed: render one at a time.

## Prompt 10 — Production-readiness audit + GitHub (2026-11-29)
Full report: **docs/GO_NO_GO.md**. Verdict: **GO**, pending deploy, post and form (human steps).
- **Fixed:**
  - Mobile overflow in 12 two-column layouts (`grid-cols-[minmax(0,1fr)]`).
  - Evidence "Active GPU time" no longer counts warm-ups (117.9 min, warm-up shown separately).
  - Landing motion section now plays the real flagship film (`preload="none"`, posters `public/media/flagship/poster-*.jpg`).
  - `/studio?sample=sample-last-lighthouse` deep link; Hero, Showcase and the Lantern notice open the flagship.
  - About page rewritten with privacy, deletion and the licence note.
  - Removed the unused `kokoro-js` npm dependency, clearing 3 high-severity advisories (`npm audit --omit=dev`: 0).
  - Two stale e2e tests now assert real data.
- **Docs added:** README (full guide), docs/DEPLOYMENT.md, docs/GPU_EVIDENCE.md, docs/SUBMISSION.md (X long post, thread, short post, YouTube title and description, checklist), docs/GO_NO_GO.md.
- **Rules re-checked** (vast.ai/showcase): the post is the entry; it needs both `@vast_ai` and `#BuiltOnVast`, plus screenshots or video, what was built and what was reused. Individual, 18+, ≥ 1 GPU-hour Nov 4–29. Judged as of Nov 30 00:00 PT.
- **Repo:** initialised and pushed to https://github.com/Somtiee/CineInk (`main`; the remote was empty, nothing overwritten). Large GPU run archives stay local (`.gitignore`).
- **Tests (final):** tsc, ESLint, build ✅ · unit 159 ✅ · pytest 62 passed, 1 skipped ✅ · e2e 76 passed, 5 skipped ✅ · screens 80 ✅ · npm audit 0.
- **Deployed:** https://cineink.vercel.app (Vercel, root `apps/web`, demo mode). Verified: pages 200, films and PDF served at exact sizes, `/api/live/*` returns 503 `live_disabled`, Evidence shows 117.9 min, and the Studio deep link opens 15/15 illustrated panels.

## Prompt 9b/9c — Generate on your own device + GPU video prep (2026-11-29)
**Why:** visitors could export comics but not make a voiced film of their own story, and the GPU was never the missing piece. Voices and MP4 now run on the visitor's device; the GPU stays for illustration and the new living-panel clips.

**On-device MP4** (`lib/motion/browserExport.ts`, `components/studio/VideoExportButton.tsx`)
- WebCodecs + Mediabunny. Same timeline and deterministic renderer as the FFmpeg worker.
- H.264 + AAC in MP4 where available; otherwise VP9/AV1 and Opus, then WebM. Progress and cancel; nothing is uploaded.
- Available in Motion Studio (current aspect) and Export Studio (16:9 / 1:1 / 9:16). The old disabled "Render MP4 here" button is gone; this also restores the browser video export that Prompt 9 had dropped.
- **Verified in Chromium (Playwright):** flagship vertical 1080×1920, 79.5 s, 2386 frames, H.264 + AAC 48 kHz stereo, 43.4 MB, encoded on this PC in **82 s**.
  - Validation: speech starts **78–100 ms after each cue start (pass)**, title and honesty comment embedded, frames inspected.
  - Stream is flagged full-range (`yuvj420p`, from the browser encoder); it plays everywhere.

**On-device Kokoro voices** (`lib/voice/browserKokoro.ts`, `public/vendor/kokoro-js-1.2.1/kokoro-worker.js`, `DeviceVoicePanel.tsx`, `useVoiceTrack.ts`)
- kokoro-js (q8, WASM) runs in a Web Worker. Per line: trim silence, peaks, WAV, SHA-256, a master WAV and an SRT, giving a standard VoiceTrack.
- Saved per project in IndexedDB (db v3 `voices` store; deleted with the project). Stale lines are flagged after edits.
- Voice, Motion and Export studios all use the project's track: device voices first, else the flagship pre-rendered track, else silent with a prompt.
- **Verified in Chromium:** flagship script, **10 lines voiced on this PC** (34.0 s of speech) in 427 s of synthesis, about 43 s per line on CPU WebAssembly. Slow but real. Model download about 90 MB on first use.
- Limitation: lexicon IPA entries need the CPU worker (misaki); respellings work in the browser.

**GPU living panels: DONE (run 2026-11-29)**
- `services/gpu/production/video.plan.json`: 10 clips in priority order, environment-led; close-ups stay stills. Prompts ask for subtle natural motion and a locked camera.
- `services/gpu/scripts/produce_video.py`: Wan2.2-TI2V-5B (Apache-2.0) at 1280×704 / 704×1280, 97 frames, 24 fps; plus Depth Anything V2 Small. Every job is logged as `motion` with seconds, VRAM, seed and cost. `--smoke` mode. Refuses to run without CUDA.
- `apps/web/scripts/ingest-clips.mjs`: only clips accepted in review; verifies SHA-256, transcodes to VP9 WebM and writes `public/media/flagship/clips/clips.json` with provenance.
- Renderer: `lib/motion/clips.ts` (manifest, `clipTime`: natural speed, at most 0.6× slow-down, then ping-pong) and `clipDecoder.ts` (Mediabunny CanvasSink, frame-accurate, falls back to the still). `prepareFrame()` runs before every draw in the preview, the browser export and the render worker. Credits add "Living panels … some backgrounds gently animated. Not character animation" only when clips exist.
- **Rehearsal (no GPU):** a synthetic FFmpeg hue-shift clip (clearly not AI) went through ingest, then the build, then `/render`. The decoded frames change per timestamp in both 16:9 and 9:16. Afterwards the clip was removed and the manifest is empty again.
- Runbook: `docs/GPU_VIDEO_RUNBOOK.md`. Target: ≥ 60 min of active GPU in this session alone (about 80–100 min for priorities 1–8, about $0.50–0.70).
- **GPU run (real):**
  - First instance (host 467312) had a broken network: about 0.2 MB/s from Hugging Face, so no inference ran there and it was destroyed.
  - Second instance: RTX 3090 in Czechia, 112 MB/s. Smoke test, then 8 clips at 1280×704 / 704×1280, 97 frames, 40 steps, about 622 s each, plus 10 depth maps.
  - Fix during the run: tiled VAE decode (`produce_video.py`). The smoke test peaked at 22.3 GB; the full clips peaked at 16.6 GB.
  - **Evidence:** 19 `motion` jobs, **83.9 active GPU-minutes in this session**. The site log (`public/demo/evidence.json`) now has 233 jobs and **117.9 active minutes in total**, with an estimate of $0.76. The real spend is pending the Vast balance.
- **Review** (`services/gpu/production/video-run/review.json`): 7 accepted, 1 rejected.
  - Accepted: s1-p1, s5-p1, s4-p1, s2-p3, s2-p4, the cover as the 9:16 opening, the lighthouse exterior as the credits plate.
  - Rejected: `env-the-last-lighthouse`, because sea foam appears on an interior floor.
  - Checks: per-frame metrics show no flicker (mean step 0.19–0.55/255).
- **Ingested:** 7 VP9 WebM clips, 5.6 MB in total, in `public/media/flagship/clips/` with provenance.
- **Films re-rendered:** 1080p 79.5 s, 26.2 MB, 413 s to render; vertical 79.5 s, 26.9 MB, 448 s. `validate_media.py`: **ALL PASS**.
  - Frames confirm clips move inside the shots and the credits carry the "Living panels" line. The MP4 comment metadata now mentions the living panels.
- **Render-worker fix:** decoding a clip in headless Chromium occasionally hung, freezing the render at frame 0 twice.
  - `ClipDecoder.frameAt` now times out after 8 s, retries once on a fresh decoder, then falls back to the still with a `[cineink]` console warning that `render-flagship.mjs` prints. The final renders logged no timeouts or fallbacks.
- Tests after these changes: unit **159 passed / 14 files**; `tsc`, ESLint and `next build` are clean.
- **Next:** record the real spend from the Vast balance, then deploy to Vercel.

**Tests:** unit **159 passed / 14 files** (+9: browser Kokoro helpers, clip timing). `tsc`, ESLint and the production build are clean. Device-media e2e **2 passed** (real MP4 encode + real Kokoro run; the final-build re-run encoded the MP4 in 105 s). Studio e2e **12 passed** on mobile/tablet/desktop after updating two assertions for the new on-device export and voice panel. Mediabunny loads once (the double-load warning is fixed by a single static import in `clipDecoder.ts`).

## Prompt 9 — Motion Studio + Export Studio (DONE, 2026-11-29)
**Rendering is free and local.** Chromium (Playwright) draws frames with the same deterministic renderer the Studio previews; FFmpeg 9.0.2 (via `imageio-ffmpeg`) encodes them. No GPU rented, no paid service. Remotion was evaluated and not used because of its company-licence terms (docs/REFERENCES.md). Vercel only serves the finished files.

**Code**
- `apps/web/src/lib/motion/timeline.ts`: pure multitrack timeline. Opening title → 15 shots → credits. Shots are timed to the measured Kokoro WAVs and never cut speech. Transitions: fade-in on the first shot, crossfade at scene changes, hard cut otherwise. The camera grammar is capped at 8 % zoom and 3 % pan, eased, with no repeated move on consecutive shots. Also builds SRT and auto-time-to-voice.
- `lib/motion/draw.ts`: deterministic frame renderer covering cover-fit, focal point (portrait art in landscape frames is framed from the upper third so faces stay in), crossfades, title card, measured credits layout and burned subtitles. `lib/motion/audio.ts`: Web Audio scheduling plus an offline WAV mix. `lib/motion/assets.ts`: vertical shots use the accepted webtoon renders.
- `components/studio/MotionStudio.tsx`: preview canvas (16:9 / 1:1 / 9:16), play/pause/stop, seek, prev/next shot, scene navigation, and tracks for Titles · Picture · Camera · Narration · Dialogue · Ambience · Music · Subtitles · Parallax. Parallax is shown as disabled with its reason: the flagship art is single-layer. Shot inspector: trim (floored at the speech length), camera, focus X/Y. Exports SRT and a WAV mix of the live timeline.
- `components/studio/ExportStudio.tsx`: pre-rendered flagship downloads read from `/media/flagship/manifest.json` (size and SHA-256 for each). Browser exports: PDF, page PNG ZIP, webtoon ZIP, original illustrations ZIP, cover, SRT, narration WAV, project JSON, asset ZIP (fflate) and import. **Render MP4 here** is disabled, with a tooltip explaining that FFmpeg runs on a local worker, not Vercel.
- `src/app/render` (noindex) plus `scripts/render-flagship.mjs` (`npm run render:flagship -- [--only comic|motion] [--aspects 16:9,9:16]`): the local render worker. Validation: `services/voice/validate_media.py` (PyAV/libavformat probe, A/V sync from the encoded AAC track, frame extraction, pypdf, re-hash).
- Old `MotionStep.tsx`, `ExportStep.tsx` and `VoiceStep.tsx` were removed (replaced, unreferenced).

**Bugs found by inspecting the flagship pages and fixed**
1. **Cached GPU art never loaded.** `AssetRefSchema` rejected the worker's `null` width/height/durationSec, so every flagship page silently fell back to procedural draft frames. Now accepted and normalised. A regression test asserts all 15 panels are `gpu-cached`.
2. Balloons covered speakers' faces (S2-P2, S3-P3/P4, S5-P3) and the S2-P1 tail hit Perch. Fixed with per-panel art direction for the accepted renders (`FLAGSHIP_DIRECTION` in `demo/cachedArt.ts`) and narrower placed balloons.
3. Word-splitting in lettering ("CARTOGR-APHERS", "SOMETHI-NG"): `fitText` now shrinks the type before it breaks a word.
4. The front cover used a letterboxed beach panel; it now uses the approved portrait cover render full-bleed under a solid masthead. S4-P2 cropped Nell's head, fixed with a focal point. The back-cover cast showed palette chips; it now shows the approved anchor renders.
5. Film: close-ups cropped at the chest in 16:9 (focal fix), credit rows overlapped when a credit wrapped (rows are now measured), and the first encode was `yuvj420p`, now limited-range BT.709 `yuv420p`.

**Output (`apps/web/public/media/flagship/`, 111 MB in total)**
| File | Verified |
|---|---|
| the-last-lighthouse.pdf | 8 pages, all 174.7×266.8 mm (6.625×10.25 in + bleed), one 300 dpi JPEG-92 image per page, title/author metadata, not encrypted, 5.2 MB |
| pages.zip | 8 typeset pages at 1600×2476 px |
| webtoon.zip (+ webtoon/01.png preview) | 7 vertical strips 800 px wide (880–3501 px tall) |
| cover-typeset.png | 2063×3151 px (print, 300 dpi with bleed) |
| promo-social-1200x630.png, promo-poster-1080x1350.png | promotional art from the approved renders |
| the-last-lighthouse-1080p.mp4 | 1920×1080, 30 fps, 2386 frames, H.264 yuv420p + AAC 48 kHz stereo, 79.5 s, soft mov_text English subtitles, 23.6 MB, encoded in 357 s |
| the-last-lighthouse-vertical.mp4 | 1080×1920, same codecs and duration, burned-in subtitles, 23.1 MB, encoded in 324 s |
| the-last-lighthouse.srt | 10 cues timed from measured audio |
| the-last-lighthouse-narration.wav | 48 kHz stereo PCM mix, 79.5 s |
| manifest.json, validation.json | sizes and SHA-256 for every file; full probe report |

Resolution disclosure: panel art is the SDXL output (832–1344 px per side). Pages are laid out at 1600 px (web) and 300 dpi (print), so art is resampled into its frames, not newly detailed. The 1080p film upsamples some panels. **4K was not produced**: the source art is below 4K, so a 4K file would only be an upscale.

**Validation (`validate_media.py`, all checks pass)**
- Both MP4s: resolution, H.264/yuv420p, 30 fps, AAC 48 kHz stereo, audio duration equals video duration (79.542 s), audio not silent, subtitles stream (1080p).
- A/V sync, measured on the encoded audio: speech onset falls **78–106 ms after** each of the 10 cue starts, which is the Kokoro clips' trimmed lead-in, within ±150 ms tolerance.
- PDF integrity and size checks pass; all 11 manifest hashes match.
- Visual review: all 8 pages and 7 strips inspected after the fixes, plus 8 extracted frames per film (title, cove, close-ups, keeper's room, sunset, credits).

**Tests (real output, this session)**
- Web unit: **150 passed / 12 files** (+10 motion-timeline tests). `tsc` and ESLint clean. Production build passes.
- E2E: **12 passed** across mobile-375 / tablet-768 / desktop-1280 (Motion Studio, Export Studio including a real in-browser PDF that starts with `%PDF-`, Voice Studio). Studio captures at 360–1440 show no horizontal overflow.
- GPU worker: **62 passed, 1 skipped** (run with TMP on D:; C: is full).

**Open items**
- C: is at 0 GB free. Set TMP/TEMP and `npm_config_cache` to D:\CINEINK\.cache before running tools.
- A stray `next start` (node PID 13804) from an earlier run is still listening on :3000, and stopping it was blocked. The render worker now kills its server's whole process tree on Windows.
- Deployment size: trimmed from 146 MB to 111 MB by dropping loose page/strip PNGs that duplicated the ZIPs. The worker now writes only the ZIPs plus a `webtoon/01.png` preview. Re-validated: ALL PASS.

## Prompt 8 — Voice Studio (DONE, 2026-11-29)
- **Engine:** Kokoro-82M (Apache-2.0) via `kokoro==0.9.4` on **CPU PyTorch 2.14.1** in `services/voice/.venv` (Python 3.12). No GPU, no paid API, no voice cloning.
- **Characters & narrator:** Nell (`bf_emma`), Perch (`bm_george`), Narrator (`bm_lewis`), each locked to the character's `voice` field in the Production Bible.
- **Pipeline (`services/voice/synth.py`):**
  - Per-line WAV at 24 kHz, trimmed silence, waveform peaks computed for the UI.
  - Pronunciation lexicon (respell or IPA via Kokoro's `[word](/ipa/)` syntax).
  - Procedural ambience (sea + wind bed) and music (detuned-sine drone), originals, code-synthesised.
  - Measured SRT timings from actual audio segments; italic narration, `— Name:` speech.
  - Signed `voice-track.json` with sha256 per file; placeholder → cached JSON swap.
- **Flagship master:** `apps/web/public/audio/flagship/`: 10 lines, **master 40.3 s**, bed + drone tracks, `subtitles.srt`, per-voice previews; CPU 113 s, 0 failures.
- **UI:** `components/studio/VoiceStudio.tsx` — finished-track player with scrub + per-line highlight, cast cards with voice + pace, direction (gaps, ambience, music), editable lines with per-line pace + pause-after, SVG waveform, downloadable WAV master, SRT, ambience, music, "Saved audio" / "Live preview" toggle.
- **Honesty:** saved audio is labelled "Pre-rendered — CPU audio, cached"; live preview uses the browser's Speech API and is labelled "live preview"; the studio never claims live GPU synthesis.
- **Tests:** 7 new unit tests (contracts, store actions, catalog); 6 new e2e tests (saved track, downloads, voice pick, live-preview toggle). Full web suite now **140 passed / 11 files**; voice-track fixture validates in both zod and pydantic.

## Prompt 7, session result (2026-11-29): DONE on a live GPU
Full report: [services/gpu/production/SESSION_REPORT.md](../services/gpu/production/SESSION_REPORT.md).

**Run:**
- RTX 3090 (24 GB, driver 610.57), $0.239/hr, approved, funded and destroyed by the account owner.
- 210 GPU jobs, **2,040 s (34.0 min) active inference**, 121.5 s warm-up, peak VRAM 14.7 GB.
- Live drills: emergency stop → 503, cancel → 409.

**Benchmark (6 matched pairs):** OpenCLIP proxy 0.496 for the text-only baseline vs 0.696 reference-conditioned. The reference won all 6; human review rejected all 6 baselines as off-model.

**Art:**
- 56 accepted renders are in `apps/web/public/demo/flagship/`, original resolution, SHA-256 verified, signed manifest.
- The landing hero, cover, showcase, reader (`/read`) and the flagship sample now show the real art, labelled "Pre-rendered on Vast.ai — cached".
- The hero caption and FAQ were updated to say so truthfully.

**Compiler fixes driven by live renders** (all unit tests updated and passing):
- `CharacterDNA.presentation`
- full-colour house style
- subject/setting mirrored into SDXL `prompt_2`
- skin and outfit ordered first
- Bible-based environment plates
- IP-Adapter on UNet up-blocks only, capped at 0.5 (`CINEINK_IP_TARGET=up`)

**Limitations:**
- Pose prompts ("kneeling", "back view") are unreliable.
- The 5 non-house presets are unvalidated (renders rejected).
- Perch's anchor outfit differs from his DNA.

## Prompt 7, preparation (done before the session)
**Outcome: no GPU was rented, no money was spent, no real artwork exists yet.** Nothing below is a GPU result. The session plan is in [GPU_SESSION_FLAGSHIP.md](GPU_SESSION_FLAGSHIP.md).

- **Verified 2026-11-28** (vast.ai/showcase and the Nov 4 article; the X post returns HTTP 402 and was not read):
  - Deadline: Sun Nov 29, 11:59 PM PT.
  - Entrants must be 18+; one person, one project, one Vast account.
  - At least 1 GPU-hour on that account between Nov 4 and Nov 29; **idle rental does not count**. Checked from Vast account records, for finalists.
  - A public post tagging @vast_ai with #BuiltOnVast, saying what was reused, and the form.
  - Judging: ambition, functionality, originality, craft and sharing.
- **Vast billing** (docs.vast.ai):
  - GPU per second while running.
  - Storage per GB, **also while stopped**; only destroying stops it.
  - Bandwidth per TB, set per host, on every byte.
  - Autobilling exists for saved cards (leave it off).
  - Live 3090 prices are rendered by JavaScript, so they were **not verified**.
- **Models:**
  - Licences and Hub commit SHAs verified and pinned in `services/gpu/models.json`.
  - SDXL card caveats recorded: "intended for research purposes only" and "cannot render legible text".
- **Worker changes:**
  - `app/modelstore.py`: lazy loading under a VRAM budget with least-recently-used eviction, or `sequential` (one model resident). Load history is shown in capabilities.
  - Every provider loads its **pinned revision**. OpenCLIP uses the exact checkpoint via `hf_hub_download`; Kokoro is pre-cached at its SHA.
  - fp16 is forced and asserted.
  - `POST /v1/jobs/cancel` stops SDXL at the next step (409 `cancelled`, logged).
  - `POST /v1/admin/warmup` logs model loading as `kind=warmup`, separate from inference.
  - The evidence log now records **`vramPeakMb`** (`torch.cuda.max_memory_allocated`) and **`meta`** per job (seed, size, steps, CFG, sampler, IP scale, revision). Contracts are updated in fixture + zod + pydantic.
- **Production tooling:**
  - `apps/web/scripts/production-plan.export.ts` (`npm run plan:flagship`) compiles THE LAST LIGHTHOUSE with the real compiler into `services/gpu/production/flagship.plan.json`: 88 images in stages A–W and H, plus 12 benchmark renders.
  - The stages: anchor candidates and sheets; expressions and poses; environments; cover; 15 panels × 2 takes; webtoon panels; style examples.
  - Anchors are placeholders until a person approves one, and are a single full-body front view: IP-Adapter Plus conditions on image patches, so a 3-view sheet anchor tends to add extra figures.
  - `scripts/produce.py` handles render, review, anchor, score, regen, sheet, benchmark, evidence and status. It is resumable, refuses stages whose anchors are not approved, stops at `--stop-at-usd`, halts on emergency stop, and never overwrites review decisions.
  - `scripts/ingest.py` copies only accepted images (byte-identical, original resolution), verifies SHA-256, writes a signed `asset-manifest.json`, `SHA256SUMS` and the web `demo/manifest.json`, `evidence.json` and `art/site.json`. It refuses items with no worker provenance and labels mock output as MOCK.
  - The landing hero and cover read `art/site.json` and show the "Pre-rendered on Vast.ai — cached" label. They fall back to the temporary SVGs while it is empty, which it is now.
  - `install_worker.sh`: worker bound to localhost (SSH tunnel only); `--use-image-torch` fallback for older-CUDA hosts; records `requirements-gpu.session.txt`.
- **Mock dress rehearsal** over real HTTP against the local mock worker (output in the scratchpad, not in the repo):
  - All stages A–H: 88/88 rendered; anchors approved, then B–W conditioned on the anchor assets.
  - 62 images scored; 1 selective regeneration; benchmark run; contact sheet built.
  - Ingest into a scratch web folder: 13 accepted, 1 rejected kept with its note, checksums verified, labelled MOCK.
  - The evidence log was empty because mock jobs are not GPU-backed; that is correct behaviour.

## Competition compliance (2026-11-28)
| Requirement | Status |
|---|---|
| Built on/after Nov 4 | Yes. Project work started Nov 27–28. |
| Entrant 18+, own Vast account | Confirmed by the owner in chat: adult account holder. |
| ≥ 1 GPU-hour on that account (non-idle) | **Partly evidenced.** 34.0 min active inference; GPU jobs span 68 min (03:55→05:03Z) of continuous project work; total rental is longer (setup, downloads, reviews). Whether Vast counts that rental as ≥1 GPU-hour is decided from its account records, not by us. |
| Public post with @vast_ai + #BuiltOnVast, reuse disclosure | Not done. The reuse list is in REFERENCES.md. |
| Entry form | Not done. |
| Remaining balance | **$4.47** of $5.00 (actual spend **$0.53**, incl. storage and bandwidth). Instance destroyed by the owner on 2026-11-29; Vast shows Instances (0). |

## Test results (actual, 2026-11-28, Windows 11, Node 25.3, Python 3.14.2)
| Suite | Command | Result |
|---|---|---|
| Web unit (contracts, persistence, store, Bible, compiler, presets, gates, Character DNA, render queue, publisher, regions, proxy guard, review log) | `npm test` | **133 passed** (10 files — new in Prompt 6: `publisher/publisher.test.ts` (18), `prompt6.test.ts` (10)) |
| Web lint | `npm run lint` | clean |
| Web types | `npm run typecheck` | clean |
| Web build | `npm run build` | success (Next 16.4.6, Turbopack) |
| Web e2e (Playwright, 375/768/1280) | `npm run test:e2e` | **63 passed** (full run, Prompt 6; 21 tests × 3 viewports — new `publishing.spec.ts`: storyboard reorder by buttons, publisher pages/template/preflight/SVG download, reader keyboard + position + vertical, inspector verdict). After the last UI fixes `publishing.spec.ts` was rerun: 12 passed. Earlier, Prompt 5: **50 of 51 passed** in the final full run; the one failure was the Character Studio flow on tablet timing out at 45 s under full-suite load. It passed 3/3 when repeated alone; both long flows now get a 90 s budget and pass 6/6 (17 tests × 3 viewports — new: Character Studio render→approve→anchor→commit→lock; Art Director presets→queue→review→approve) |
| Visual capture (360/390/768/1024/1440, dark+light) | `npm run screens` | **80 passed**, no horizontal overflow (new: storyboard, publisher, inspector modules and reader vertical at every width; publisher recaptured after fixes: 5 passed) |
| Worker (Prompt 7) | `pytest` | **61 passed, 1 skipped** (new: `test_models.py` — pinned SHAs, lazy/LRU/sequential loading, cancel → 409 + logged, settings/revision/VRAM in evidence, warmup logged separately; `test_production.py` — real plan validates against the worker schema; full stage workflow with anchor gate, resume, regen, scoring, review preservation, contact sheet, benchmark, ingest + checksums; spend stop; emergency stop; provenance refusal; tamper detection) |
| Production plan | `npm run plan:flagship` | 88 plan images + 12 benchmark renders; ids unique, sizes multiple of 64, no lettering words, conditioned requests only via anchor placeholders |
| Web after Prompt 7 | `npm test` / tsc / lint / build / smoke e2e / home captures | 133 passed / clean / clean / success / 45 passed / 10 passed |
| Worker (Prompt 6) | `pytest` | **50 passed, 1 skipped** (new: `test_guards.py` — kill switch, env switch, hourly limit, timeout 504, gate window/concurrency, region crops; `test_gpu_prep.py` — lock contents, model check pass/fail, benchmark matched settings + failures + review preservation, contact sheet) |
| Model compatibility (dev laptop) | `python scripts/check_models.py` | correctly **fails**: no CUDA, transformers absent (expected off-GPU) |
| Model files on the Hub | HEAD requests | all 8 key files in `models.json` → 302 (present) |


## Current limitations (2026-11-29, post-9c)
- **Story-step title/cast edits only apply when you press "Direct story".** Design choice: avoids re-running the director on every keystroke.
- **LOCAL mode** (`NEXT_PUBLIC_CINEINK_MODE=local`) `<img>` requests to `localhost:8000/assets` carry no token, so local mode needs `CINEINK_ALLOW_NO_AUTH=1` on the worker.
- **Device Kokoro is CPU WebAssembly**, about 43 s per line on this PC, and the first use downloads about 90 MB. The pre-rendered flagship track is used by default.
- **Device Kokoro lexicon** entries that need IPA phonemisation only work in the CPU worker; respellings work in the browser.
- **Living panels** are environment-led only (water, light, clouds). Close-ups of Nell and Perch stay stills by design.
- Not deployed to Vercel in this session (user chose to hold).
- X post (vast_ai/status/2125668660031443362) still returns HTTP 402 to automated fetches.

## Prompt 6 limitations
- **Nothing has run on a GPU.** OpenCLIP region scoring, the SDXL step-callback timeout and the hashed lock (torch 2.15 / CUDA 13, transformers 5.x, diffusers 0.43) are verified only by tests and mocks. The first Vast session must run `check_models.py` and a smoke render before the benchmark.
- **Regions are estimates plus manual edits.** There is no face or person detector. The proxy score on draft frames is meaningless (the UI says so and disables scoring).
- **PDF pages are 300-dpi rasters** (pdf-lib embeds PNG). Vector output is available per page as SVG. No CMYK/ICC conversion; print shops may need it.
- **Proxy rate limit is per serverless instance** (best effort). The worker's limits are authoritative.
- **Webtoon export** is per-strip SVG/PNG; there is no single tall-image export.
- **Text measurement** starts approximate and switches to real canvas metrics once fonts load. Preflight is re-run then.

## Blockers (human, remaining)
1. **Record the actual Vast spend** for this session's two instances (from the Vast credit balance) in docs/GPU_BUDGET.md.
2. ~~Deploy to Vercel~~ done (https://cineink.vercel.app). **Post the entry** (`@vast_ai` + `#BuiltOnVast`) and **submit the form** before **Sun Nov 29 2026, 11:59 PM PT** (docs/SUBMISSION.md).

Earlier blockers (18+ eligibility, ≥ 1 active GPU-hour, adult-funded Vast account) are satisfied: 117.9 active GPU-minutes total (34.0 Prompt 7 + 83.9 Prompt 9c), on the adult account holder's Vast account.

## Prompt 5 limitations
- **No real inference yet.**
  - SDXL + IP-Adapter Plus, OpenCLIP scoring and the sampler switching are written and CPU-tested via mocks, but have not run on a GPU.
  - IP-Adapter scales and the 0.80 CLIP threshold are starting values to tune on the first Vast session.
  - All presets are `validated: false`.
- **Jobs are session-only.** Reference results and approved panel art persist; the queue and gate decisions do not.
- **The landing-page Character DNA section** still uses temporary silhouette plates (Prompt 2) rather than the new reference fixtures.
- **Regional multi-character conditioning and ControlNet are not implemented.** Both were evaluated and documented in ART_DIRECTION.md.
- **No automated image-level checks** (OCR for stray text, duplicate-face detection). Those gates are reviewer-only, and the UI says so.

## Prompt 4 limitations
- The flagship story and bible ship pre-written in TypeScript — regenerating them with the GPU LLM is a Prompt 5+ task; `buildLastLighthouseScreenplay` is deterministic.
- `targetDurationSec` auto-balancing only fires when the directed total is already within 60–160 % of the target; outside that range we preserve the author's panel timings and surface the gap elsewhere (overview module shows actual vs target).
- The Bible viewer edits synopsis, audience and the locked flag inline; full editing of environments and rules in the UI remains terse (reset/rebuild only). Direct JSON editing is covered by the project export/import.

## Prompt 3 limitations
- IndexedDB persistence relies on the browser; private browsing or quota pressure can drop data. The save indicator surfaces errors but there is no cross-tab sync.
- No automated axe/a11y audit yet. Keyboard reachability of the dialog, rail, tab bar and dashboard controls was verified manually.
- Dashboard renders procedural cover art until Prompt 7 supplies per-project covers.

## Prompt 2 limitations
- All imagery is temporary: code-drawn SVG and procedural draft frames. Genuine GPU art is planned for Prompt 7 via `public/art/manifest.json` and `public/demo/manifest.json`.
- Light-theme surfaces were checked visually and with the contrast math in ART_DIRECTION. No automated axe audit has run yet.
- Hero parallax and reveal timings were reviewed with reduced motion emulated in the captures. Full-motion behaviour was checked only by reading the code, not by video capture.

## Next, in priority order
1. Record the Vast credit balance in docs/GPU_BUDGET.md (actual spend for this session's two instances).
2. Deploy to Vercel (demo mode). Record a 30–60 s capture of the flagship film (with the living panels) and the Studio. Post with @vast_ai + #BuiltOnVast. Submit the showcase form.
3. Post-deadline polish (optional): per-scene colour grading in the motion player, scene-title editing, Nell / Perch living-panel takes (priorities 9–10 of the video plan).

## How to continue
Read CLAUDE.md → this file → the relevant doc. Run the test table above before and after changes, and update this file with the real output.
