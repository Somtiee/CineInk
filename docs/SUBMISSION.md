# Vast.ai Fall 2026 Showcase — submission kit

Deadline: **Sun Nov 29 2026, 11:59 PM PT** (form + public post). Keep the post public through Dec 4. Entries are judged as they stand at Mon Nov 30, 12:00 AM PT.

Rules re-checked 2026-11-29 from https://vast.ai/showcase and https://vast.ai/article/vast-fall-2026-showcase:
- The **post is the entry**: X, Vast Discord #general, or r/vastai — whichever you name in the form.
- It must contain **both `@vast_ai` and `#BuiltOnVast`**, screenshots or a short video of it working, what it does, what you built and what you reused.
- ≥ 1 GPU-hour on your Vast account between Nov 4 and Nov 29, idle not counted. **CINEINK: 117.9 active minutes.**
- Individuals only, 18+, one entry; the project must not have been published or built before Nov 4.
- Judging: ambition and difficulty, functionality, originality, craft and sharing (sharing code counts).

---

## Long X post (X Premium long-form, or use the thread below)

> Replace `https://cineink.vercel.app` with the deployed Vercel URL before posting. Attach the vertical film (or a 30–60 s cut) plus 2–3 screenshots.

```
I built CINEINK: an AI story studio that turns an original story into consistent characters, a finished comic book, a mobile webtoon and a narrated motion comic. Every GPU job is logged, and nothing cached is passed off as live. @vast_ai #BuiltOnVast

▶ Try it: https://cineink.vercel.app
▶ Code: https://github.com/Somtiee/CineInk

THE PROBLEM
AI image models make one good picture. A story needs hundreds of pictures of the same people, in order, lettered, voiced and timed.

WHAT CINEINK DOES
1. Story Director turns prose into a screenplay: scenes, panels, shots, camera moves, attributed dialogue.
2. Character DNA locks each character's look, outfit, palette and voice, with an approved reference anchor.
3. The Art Director compiles every panel into an SDXL prompt and conditions it on the anchor with IP-Adapter.
4. A Consistency Inspector scores panels with OpenCLIP, and ten written quality gates decide what ships.
5. The Publisher typesets pages with editable speech balloons and exports a print PDF and a webtoon.
6. Voice Studio gives each character a Kokoro-82M voice with measured subtitle timing.
7. Motion Studio cuts a narrated motion comic, with "living panels": short Wan2.2 clips of moving water, clouds and light inside the illustrated shots.

BUILT ON VAST
Two rented RTX 3090 sessions, 117.9 active GPU-minutes, 228 logged jobs:
• SDXL + IP-Adapter illustration, OpenCLIP scoring, stop/cancel drills
• Wan2.2-TI2V-5B image-to-video + Depth Anything V2
Controlled benchmark, same prompt and seed with only the reference changed: OpenCLIP similarity to the character anchor rose from 0.496 to 0.696.

The flagship production, "The Last Lighthouse", is an original story: 56 renders accepted, 53 rejected with written reasons, 7 of 8 video clips accepted (one put sea foam on a living-room floor).

ANYONE CAN USE IT, NO GPU REQUIRED
The public site runs without a GPU. Edit the screenplay, re-letter the comic, rearrange the storyboard, then generate voices and export an MP4 on your own device (Kokoro in a Web Worker, WebCodecs encoding). Cached GPU art is always labelled "Pre-rendered on Vast.ai — cached".

WHAT I BUILT VS REUSED
Built: the screenplay engine, prompt compiler, consistency pipeline and benchmark, layout and lettering engine, a deterministic motion renderer shared by preview, browser export and headless render, the secure GPU worker (auth, budget guard, kill switch, evidence log), and on-device voice and MP4.
Reused, unmodified: SDXL, IP-Adapter, OpenCLIP, Kokoro-82M, Wan2.2, Depth Anything V2, FFmpeg, Mediabunny, Next.js. AI coding help: Claude Code.
```

## Thread version (if no long posts)

1. `I built CINEINK: an AI story studio that turns an original story into consistent characters, a comic book, a mobile webtoon and a narrated motion comic. @vast_ai #BuiltOnVast 🧵 https://cineink.vercel.app` *(attach the vertical film)*
2. `The problem: AI makes one good picture. Stories need hundreds of the same characters. CINEINK locks each character's "DNA" with a reference anchor, and conditions every panel with IP-Adapter. Same prompt and seed, only the reference changed: OpenCLIP similarity 0.496 → 0.696.` *(attach the character sheet)*
3. `Built on @vast_ai: two RTX 3090 sessions, 117.9 active GPU-minutes, 228 logged jobs. SDXL + IP-Adapter for the art, OpenCLIP for scoring, Wan2.2 for "living panels" (moving water, clouds and light inside the illustrations).` *(attach the Evidence page screenshot)*
4. `It's honest: every cached GPU image is labelled, failed renders are kept with reasons (53 rejected, plus one clip that put sea foam on a living-room floor), and the credits say "not character animation".`
5. `No GPU needed to try it: edit the screenplay, re-letter the comic, then voice and export the film on your own device. Code: https://github.com/Somtiee/CineInk #BuiltOnVast` *(attach the Studio screenshot)*

## Short promotional post

```
From a story to a finished comic book and a narrated motion comic, with consistent characters, on rented GPUs. Every GPU job is logged, and nothing cached is passed off as live.

CINEINK 🎬 https://cineink.vercel.app
Code: https://github.com/Somtiee/CineInk
@vast_ai #BuiltOnVast
```

## YouTube

**Title:** CINEINK: AI Story Studio, from Story to Comic Book to Motion Comic (Built on Vast.ai) #BuiltOnVast

**Description:**
```
CINEINK turns an original story into consistent characters, a finished comic book, a mobile webtoon and a narrated motion comic. Built for the Vast.ai Fall 2026 Showcase. @vast_ai #BuiltOnVast

▶ Try it (no GPU or sign-up needed): https://cineink.vercel.app
▶ Source code: https://github.com/Somtiee/CineInk

In this video:
0:00 The Last Lighthouse (motion comic with living panels)
0:40 Story Director: prose to screenplay
1:10 Character DNA and reference-conditioned art (IP-Adapter)
1:40 Consistency Inspector and the benchmark
2:10 Comic Publisher, Reader and webtoon
2:40 On-device voices and MP4 export
3:10 GPU evidence: 117.9 active minutes on rented RTX 3090s

How it was made:
• Illustration: SDXL + IP-Adapter on a Vast.ai RTX 3090, scored with OpenCLIP, human-reviewed (56 accepted, 53 rejected)
• Living panels: Wan2.2-TI2V-5B image-to-video on a Vast.ai RTX 3090 (7 of 8 clips accepted)
• Voices: Kokoro-82M (synthetic, no cloning)
• Benchmark: OpenCLIP similarity to the character anchor rose from 0.496 (text only) to 0.696 (reference-conditioned), with the same prompt and seed

Reused open models and tools: SDXL, IP-Adapter, OpenCLIP, Kokoro-82M, Wan2.2, Depth Anything V2, FFmpeg, Mediabunny, Next.js. Everything else, including the story engine, prompt compiler, layout engine, motion renderer and the secure GPU worker, was built for this project. AI coding assistance: Claude Code.

Not affiliated with or endorsed by Vast.ai.
```

---

## Final submission checklist

**Before posting**
- [x] Code pushed to https://github.com/Somtiee/CineInk (public).
- [x] Vercel deployed at https://cineink.vercel.app; every check in docs/DEPLOYMENT.md §3 passed (2026-11-29).
- [x] Demo URL (https://cineink.vercel.app) is in the README and the post text.
- [ ] Vast spend recorded in docs/GPU_BUDGET.md; no instances left running (Vast console shows Instances (0)).
- [ ] Media ready: `the-last-lighthouse-vertical.mp4` (or a 30–60 s cut), plus screenshots of Studio, Reader and Evidence.

**Entry (by 11:59 PM PT tonight)**
- [ ] The entrant is 18+ and posting from their own account; the form uses the Vast account's email.
- [ ] Public post on the chosen platform, containing **@vast_ai** and **#BuiltOnVast**, screenshots or video, what it does, what was built and what was reused.
- [ ] Entry form at https://vast.ai/showcase submitted, naming the platform and handle.
- [ ] Post stays public through Dec 4.

**Evidence to have on hand if you're a finalist**
- [ ] Repo commit as of the cutoff.
- [ ] `docs/GPU_EVIDENCE.md`, `apps/web/public/demo/evidence.json`, `services/gpu/production/SESSION_REPORT.md`.
- [ ] Vast billing history showing both sessions.
