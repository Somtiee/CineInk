# Art direction

## Positioning
Cineink should feel like an independent production company (title cards, slates, editorial print), not an AI SaaS. Rules:
- No gradient backgrounds. The only gradient allowed is a bottom scrim to keep text readable over art.
- No generic AI illustrations, fake testimonials, fake metrics or logo walls.
- Avoid repetitive card grids. Use numbered editorial rows, tables and asymmetric galleries instead.
- Motion must mean something: camera moves, reveals that follow reading order, playback. Never animate just for decoration.

## Identity
- **Wordmark:** "Cine" in the display serif plus italic gold "*ink*" (`components/brand/Logo.tsx`).
- **Mark:** a sprocketed film frame holding an ink drop split like a pen nib, meaning cinema + ink. `src/app/icon.svg` is the favicon (gold drop, ivory frame, on Cinema Black). Original artwork.
- **Tagline:** "From imagination to motion." The headline sets "to motion." in gold italic.

## Palette
| Token | Hex | Use |
|---|---|---|
| Cinema Black `ink` | #131311 | dark canvas, letterbox, text on gold |
| Charcoal `charcoal` | #24231F | raised surfaces (dark) |
| Ivory `ivory` | #F4EFE6 | light canvas, comic paper, text on dark |
| Studio Gold `gold-fill` | #E9B86E | fills, highlights, captions. Never small text on ivory |
| Terracotta `terracotta` | #AB614B | primary action (`accent`) |
| Muted Sage `sage-fill` | #8B9382 | status, "demo" badge |

Semantic theme tokens live in `globals.css` as `--ci-*`, exposed as `canvas, surface, raised, line, fg, muted, accent, accent-hover, gold, sage`:

| | Dark (default) | Light |
|---|---|---|
| canvas / surface / raised | #131311 / #1B1A17 / #24231F | #F4EFE6 / #ECE5D8 / #E2D9C8 |
| fg / muted | #F4EFE6 / #A8A397 (7.0:1) | #131311 / #5C584E (6.2:1) |
| accent (ivory text on it) | #AB614B (4.6:1) | #9A5441 (5.6:1) |
| gold text | #E9B86E (9.6:1) | #7D5A1F (5.9:1) |

Theme behaviour:
- `[data-theme]` on `<html>` holds the theme. An inline boot script sets it before paint from localStorage, falling back to `prefers-color-scheme`.
- The toggle is in the header.
- Sections that must stay dark (hero, motion screen) use the fixed `ink`/`ivory` tokens.

## Typography (all SIL OFL, via next/font)
- **Display:** Instrument Serif 400 + italic. Set tight (leading 0.9–1.05, −0.015em). Never synthesise bold (`.font-display` forces 400).
- **Body/UI:** Instrument Sans.
- **Labels/data:** JetBrains Mono, uppercase, letter-spacing 0.14–0.24em (`.eyebrow`, `.label`, timecodes, folios).
- **Lettering:** Comic Neue 700 in balloons. Balloons are HTML overlays, never baked into the art.
- **Scale:**
  - Hero: `clamp(3.1rem, 11vw, 9.5rem)`
  - Section titles: 2.4rem / 3rem / 3.75rem
  - Body: 16–18px
  - Labels: 10–11px mono

## Layout & spacing
- **Container:** `container-cine` (max 1320px; gutters 20 / 32 / 48px).
- **Section rhythm:** `py-24 sm:py-32`. Each section head is a numbered kicker (`01 — STORY → COMIC → FILM`), a serif title with an italic gold phrase, and a muted intro aligned right on desktop.
- **Shapes:** pill buttons (`rounded-full`), 6–8px radii on surfaces, 1px `line` rules, and tables for comparisons.
- **Breakpoints verified:** 360, 390, 768, 1024, 1440 (`npm run screens`).

## Motion standards
- **Easing:** `--ease-cine` = cubic-bezier(.22,1,.36,1). Reveal 700ms with an 18px rise. The hero intro runs 0.8–1s.
- **Scroll reveal:** `Reveal` uses an IntersectionObserver plus CSS. Content is visible by default (SSR, no JS, reduced motion).
- **Hero parallax:** `useScroll`/`useTransform` from `motion/react`. It is disabled under reduced motion.
- **Camera moves:** CSS keyframes `ci-push / ci-pan / ci-rise` match the canvas `cameraTransform`. They pause when paused, and are removed under reduced motion.
- **Previews:** motion previews only play while in view (`useInView`). They start paused if the user prefers reduced motion.

## Art direction presets (Prompt 5)
Six presets live in `apps/web/src/lib/engines/styles.ts`. Each one defines the same eight fields, written as general artistic traits. None names an artist, studio, franchise or character, and a unit test enforces this.

| Preset (id) | Linework | Texture | Lighting | Palette | Background | Composition |
|---|---|---|---|---|---|---|
| **Cinematic Graphic Novel** (`ink-lantern`, house style) | bold brush-ink contours, varied weight, spotted blacks | halftone in shadows, paper grain | motivated key + strong rim, graphic shadow shapes | limited; cool shadows, warm lamp accents | detailed, atmospheric perspective | rule of thirds, foreground silhouettes, one focal point |
| **Japanese Manga** (`manga`) | precise pen, fine hatching, speed lines | screentone gradients, white paper | high contrast, highlights carved from tone | black, white, grey tone | detailed perspective or blank white + focus lines | dynamic angles, eye close-ups, diagonals |
| **Watercolor Storybook** (`watercolor-storybook`) | soft pencil + fine ink, broken lines | washes, pigment blooms, cold-press grain | soft diffuse daylight, low contrast | warm muted pastels, earthy greens and ochres | loose painterly, fading to white paper | calm, balanced, generous negative space |
| **Stylized 3D Animation** (`stylized-3d`) | no outlines, appealing shapes | soft subsurface, matte painted materials | three-point + soft GI + warm bounce | saturated but harmonious | simplified sets, depth of field | animation staging, clear silhouettes |
| **Retro Comic** (`retro-comic`) | heavy uniform outlines, feathered shading | halftone dot screens, off-register, newsprint | flat graphic light, bold cast shadows | primaries + black, faded newsprint | flat colour fields | bold readable staging, centred figures |
| **Noir Illustration** (`noir`) | heavy chiaroscuro brushwork | dry-brush ink, grain, rain streaks | hard low-key, slatted shadows, one practical source | black and white + one muted crimson | silhouetted architecture, fog | dutch angles, extreme high/low, negative space |

**Avoid lists are per preset.** For example, "3d render" is excluded everywhere except Stylized 3D.

**Legacy ids still resolve.** `neon-noir` → `noir`, `watercolor-fable` → `watercolor-storybook`, `clean-webtoon` → `manga`. Styles stored in older projects are upgraded on load.

**Validation status (honest):** every preset is `validated: false`. None has produced a real GPU image yet. The plan is to validate **Cinematic Graphic Novel** first, on the flagship (The Last Lighthouse), before touching the others.

## Character DNA (Prompt 5)
A character is a persistent record:
- DNA: age, build, face, hair, eyes, skin, default outfit, accessories, silhouette, palette, resting expression, base seed
- distinguishing marks
- reference images
- outfit variants
- committed versions
- a lock flag

How the publishing model works:
- **The live cast is the draft. The Production Bible is published.** The compiler renders only from the Bible copy.
- **Commit vN** snapshots the draft into `versions[]` and publishes it to the Bible. Until then, draft edits reach no render. Character Studio shows exactly which fields are unpublished.
- **Lock** freezes appearance. You need at least one commit before you can lock.
  - DNA edits, restoring a version, swapping the anchor and rejecting the anchor all need an explicit unlock.
  - Outfit *variants* can still be added and approved while locked, because a story may need a new costume.
- Bible entries are deep-cloned snapshots. A test caught Prompt-4 code sharing the `dna` object between the cast and the Bible, which let draft edits silently change "locked" identities; that is now fixed.
- **References** come in four kinds: turnaround, expression, pose and outfit sheet.
  - Each one stores take, character version, review status, asset and full `GenerationSettings`: model, IP-Adapter and scale, seed, steps, CFG, sampler, size, style, prompt hash, compiler version and the source reference id.
  - Only an **approved** reference can become the **anchor**.
- **Outfits** must be approved before they can be made active or assigned to a scene (`scene.outfits[characterId]`).
- **Continuity** (Character Studio → Scenes) is derived, not stored. It shows:
  - which scenes and panels a character appears in
  - the outfit worn in each scene
  - a prop × scene matrix covering the bible prop catalogue and character accessories, to spot props that vanish or appear for no reason.

## Generation compiler (Prompt 5)
`apps/web/src/lib/engines/compiler.ts` is the one path from story to pixels. It combines:
- the approved screenplay
- the Bible's published identity and environment
- the approved anchor reference
- shot grammar
- the scene lighting
- the preset

Rules:
1. **Identity comes from the Bible's locked DNA, never from scene free-text.** Names are left out because the model doesn't know them and they waste tokens.
2. **Identity text depends on shot distance:**
   - far: silhouette, hair, the outfit's first clause, one accessory
   - mid: adds eyes, skin and marks
   - near: face, eyes, marks and expression
3. **Two encoders, two jobs.**
   - Encoder 1 (`prompt`, CLIP ViT-L) gets content: shot → subject → action → environment → props.
   - Encoder 2 (`prompt2`, OpenCLIP bigG) gets look: medium → lighting → linework → palette → composition → texture → background.
   - Each encoder holds 77 tokens. Lower-priority sections are trimmed, then dropped, and the drops are shown in the UI. A test checks every panel × every preset stays in budget.
4. **Seeds reproduce; they do not provide consistency.**
   - Consistency comes from the IP-Adapter anchor plus the locked DNA text plus the palette.
   - The seed is derived from the character seed, the scene, the panel and the take.
   - The compiler warns whenever a character has no approved anchor.
5. **IP-Adapter Plus (ViT-H) scale follows the shot:** 0.30 establishing, 0.45 wide/high, 0.55 low, 0.60 medium, 0.65 over-shoulder, 0.70 close, 0.75 extreme close-up.
   - Plus adapters also transfer style and pose, so wide shots stay low.
   - The compiler warns when the anchor was rendered in a different preset.
   - A manual override is available in Art Director → Inference.
6. **Sizes are SDXL ~1MP buckets:**
   - 1344×768 (16:9 and wide shots)
   - 896×1152 (portrait panels)
   - 768×1344 (9:16)
   - 1216×832 (webtoon wide)
   - 1024² (expressions)
   - 832×1216 (poses and outfits)
7. **No lettering in art, ever.** Text, speech bubbles, captions, titles, logos, signatures and watermarks are in every negative. Dialogue never enters the image prompt. Prompts that mention signs, posters or books are flagged.
8. **Reference sheets.**
   - Turnarounds are never conditioned on an older anchor, so they don't freeze an old look, and they allow multiple views.
   - Expressions use the anchor at 0.6, poses at 0.55, and outfit sheets at 0.45 so the anchor doesn't override the new clothes.

## Multiple characters in one panel
**Evaluated:** regional IP-Adapter conditioning. Diffusers supports several IP-Adapter images with per-image attention masks (`IPAdapterMaskProcessor`, `ip_adapter_masks`).

**Not enabled, for these reasons:**
- It needs a second adapter instance (VRAM next to SDXL, OpenCLIP, Kokoro and the LLM on a 24 GB card).
- It needs a hand-made layout mask per composition.
- Text prompts still bleed identities across regions, and IP-Adapter Plus leaks style and pose between masks.
- On a $5 budget we can't iterate enough to make it reliable.

ControlNet (OpenPose / depth for SDXL) was also evaluated for pose sheets and staging. It is deferred: it adds another model download and VRAM, and it doesn't solve identity.

**Policy (`chooseStrategy`), which prefers reliable single-character panels:**

| Characters × shot | Strategy | What renders |
|---|---|---|
| 0 | `environment` | Environment only, IP-Adapter off |
| 1 | `single` | That character, anchored |
| ≥2, medium/close/low-angle | `single-focus` | The **speaker** (else the first listed) alone, anchored. "second person, crowd" is negated. The UI recommends splitting into a shot / reverse-shot pair |
| ≥2, over-the-shoulder | `single-focus` | Focus character anchored; the other is only an out-of-focus foreground shoulder |
| ≥2, establishing/wide/high-angle | `distant-group` | "two small figures", IP-Adapter on the lead at 0.35. Identities are approximate and the UI says so |

## Artwork quality gates
Ten gates (`engines/qualityGates.ts`), on every panel and reference job:
1. storytelling
2. composition
3. character consistency
4. perspective/environment
5. anatomy/faces
6. expression/pose
7. no duplicates
8. no text/watermarks
9. no artifacts
10. professional colour

**Automatic before render (preflight):**
- composition (the shot framing survived the token budget)
- no-text (exclusions present; text-inducing words flagged)
- no-duplicates (pass for one identity; warn for a distant group)
- consistency (warns when there's no anchor)

**Automatic after render:** consistency from OpenCLIP similarity to the anchor (pass ≥ 0.80, warn 0.70–0.80, fail below). The demo's palette heuristic can only ever produce **warn**, because it isn't CLIP.

**Reviewer only:** storytelling, perspective, anatomy, expression and pose, artifacts and colour. No machine claims to have checked these.

**Approval:**
- A panel needs every gate decided and none failed. "Unchecked → pass" is an explicit reviewer action.
- A reference sheet can be approved unless a gate failed. The gallery review is the judgement.

## Render jobs
Job states: `queued → running → needs-review → approved | rejected`, plus `failed` (retry) and `cancelled`.
- Jobs run one at a time through the active provider.
- "Queue approved scenes" skips unapproved scenes and queues `takesPerPanel` takes per panel. Each take changes only the seed.
- Jobs live for the browser session. Outcomes persist:
  - Approved panel art lands on the panel.
  - Every reference render is stored on the character as pending.

Reproducibility path:
- **Art Director → Export render plan** downloads `cineink-render-plan@1`: every approved panel's compiled request plus settings.
- `services/gpu/scripts/render_plan.py` replays it against any worker and writes PNGs plus a `manifest.json` relabelled `gpu-cached` for the demo.
- Fixture anchors (`data:` URLs) are stripped from plans and reported, so a fixture-anchored plan can never pass for identity-conditioned GPU work.

**Demo mode:** every render is a labelled fixture: "Fixture · procedural, not AI" for references and "Draft frame · procedural, not AI" for panels. A real cached Vast render is used only when one exists in `public/demo/manifest.json`.

## Artwork status
Temporary, original, code-drawn SVGs: `apps/web/scripts/generate-temp-art.mjs` writes `public/art/*` plus `public/art/manifest.json`. That covers the hero, cover, and three character silhouette studies. Panels are procedural draft frames (`draftFrame.ts`).

Each manifest slot holds a replacement brief for Prompt 7. Every temporary image is labelled on the page ("temporary studio artwork, not AI-generated" / "Draft frame · procedural, not AI").

## Exports
- **Motion canvas:** draws title cards and lettering with the brand serif, mono and letter fonts (read from the next/font CSS variables) and the brand colours, so WebM exports match the site.
- **Reader:** opens with the cover for the showcase and prints one scene per page.
