# CINEINK — hackathon demo narration script

**Voice:** Kokoro-82M (Apache-2.0), stock synthetic voice `af_heart`, speed 0.94, generated on CPU (`production/tts.py`). No cloning, no imitation of a real person, no human recording.
**Pronunciation:** "CineInk" is sent as IPA `sˈɪni ˈɪŋk`; acronyms are spelled (S.D.X.L., R.T.X., G.P.U., P.D.F.); "Vast.ai" is read "Vast dot A.I."
**Timing:** every line was measured after synthesis, and the edit is cut to those measured lengths. Exact start times for each line are in `cineink-video-production-manifest.json` and `cineink-subtitles.srt`.

Each fact below comes from a file in the repository:
- GPU minutes and job counts: `apps/web/public/demo/evidence.json` and `services/gpu/production/*/evidence*.json*`.
- Benchmark: `services/gpu/production/run/benchmark/results.csv` and `review.csv`.
- Billing: `services/gpu/production/SESSION_REPORT.md`.

---

## Act 1: Cinematic hook
*Visuals: raw Wan2.2 living-panel clip of the lighthouse exterior; accepted panels; Nell and Perch close-ups; the lamp beam from the flagship film; logo reveal.*

> What if a story could become an entire visual production…
> *(pause)*
> …without losing the characters that make it yours?
>
> This is CineInk. From imagination, to motion.

## Act 2: The problem
*Visuals: real text-only baseline renders beside the approved Nell anchor, each with its reviewer's rejection note.*

> Image models can paint a beautiful frame. The hard part is the next one.
> Ask for the same character twice, and you often get a stranger: a new face, a new coat, a different person.
> In our own test, all six text-only renders were rejected as off-model. CineInk was built to fix that, end to end.

## Act 3: From words to worlds
*Visuals (live captures of cineink.vercel.app): dashboard, landing-page story demo, Screenplay, Production Bible.*

> You start with an original story. The Story Director breaks it into scenes, shots and dialogue, with camera, mood and time of day for every panel.
> Everything stays editable, and it all lands in a Production Bible: the cast, the locations and the rules the art must follow.

## Act 4: Character DNA
*Visuals: Character Studio; Nell and Perch reference boards; the locked anchor; each character across accepted panels.*

> Then comes Character DNA. Each character becomes a record: build, hair, skin, outfit, palette and voice.
> A person approves one reference image, and that anchor is locked.
> Every later panel uses the anchor as a visual reference, with SDXL and IP-Adapter, so Nell and Perch stay themselves, from the beach to the lamp room.

## Act 5: Visual consistency
*Visuals: the matched-pair benchmark grid (real images and scores), the numbers card, and the Consistency Inspector.*

> Does it work? On a rented RTX 3090 we ran matched pairs: same prompt, same seed, same settings. Only the reference changed.
> OpenCLIP similarity to the anchor rose from 0.50 to 0.70, and the reference won all six pairs.
> Similarity is only a proxy, so a person reviews every panel, and only flagged panels are regenerated.

## Act 6: Professional comic publishing
*Visuals: Storyboard, Comic Publisher, typeset reader pages, three phone-width webcomic captures, Export Studio.*

> Approved art flows into the Storyboard and the Comic Publisher: real page layouts, speech balloons and caption boxes, set as live type, never baked into the art.
> Read it full screen, scroll it as a vertical webcomic on your phone, or export a print-ready PDF.

## Act 7: From comic to cinema
*Visuals: Voice Studio, then the Motion Studio timeline. After that, 14.6 s of the finished flagship film plays with its own Kokoro dialogue, narration, ambience and subtitles.*

> Then the page starts to move. Kokoro gives the narrator and each character a synthetic voice.
> The timeline adds camera moves, transitions, subtitles and sound.
> *(the film plays: "At the top of the tower the lamp mechanism is intact — only the prism is missing." / "A beam lances out across the cove.")*

## Act 8: Built on Vast
*Visuals: the live GPU Evidence page, the logged-numbers card, the architecture card, and a raw Wan2.2 clip at real speed.*

> Vast.ai did the heavy lifting. Two temporary RTX 3090 sessions logged 117.9 minutes of active GPU work: illustration, scoring, and seven living panels made with Wan 2.2.
> Each GPU was rented by the hour and destroyed afterwards. The public demo serves the saved results, labelled as cached.

On-screen figures:
- 117.9 active GPU-minutes (34.0 + 83.9).
- 228 logged GPU jobs, excluding warm-ups.
- Peak VRAM 14.7 GB (SDXL) and 16.6 GB (Wan2.2).
- **$0.53 billed** for session 1.
- **≈ $0.76 estimated** across all sessions; the second session's bill has not been recorded.
- Non-endorsement line.

## Act 9: Final showcase
*Visuals: edited montage (labelled) of the cover, a typeset page, Character DNA, the motion comic, the desktop studio, the mobile reader, the showcase section and exports; then the end card.*

> An original story. Characters that stay themselves. A finished comic, and a narrated motion comic.
> CineInk. From imagination to motion.

End card:
- CINEINK / From imagination to motion.
- Built on Vast. · @vast_ai · #BuiltOnVast
- cineink.vercel.app · github.com/Somtiee/CineInk
- Independent project. Not sponsored or endorsed by Vast.ai.
