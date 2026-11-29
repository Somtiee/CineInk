/**
 * CINEINK wire contracts (zod). Mirrors services/gpu/app/schemas.py.
 * Canonical examples: shared/fixtures/*.json — both sides must validate them.
 */
import { z } from "zod";

export const ModeSchema = z.enum(["demo", "local", "live"]);
export type Mode = z.infer<typeof ModeSchema>;

export const ProvenanceSourceSchema = z.enum([
  "procedural", // drawn in-browser by code, no AI
  "browser", // browser API (e.g. Web Speech)
  "server", // processed on the worker without AI (e.g. FFmpeg)
  "gpu-cached", // real GPU output generated earlier, replayed
  "gpu-live", // generated in this request on a GPU
  "mock", // test/local mock provider
]);
export type ProvenanceSource = z.infer<typeof ProvenanceSourceSchema>;

export const ProvenanceSchema = z.object({
  source: ProvenanceSourceSchema,
  provider: z.string(),
  model: z.string().nullable().optional(),
  gpu: z.string().nullable().optional(),
  seconds: z.number().nonnegative().nullable().optional(),
  estCostUsd: z.number().nonnegative().nullable().optional(),
  seed: z.number().int().nullable().optional(),
  jobId: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const AssetRefSchema = z.object({
  url: z.string(),
  kind: z.enum(["image", "audio", "video"]),
  // The Python worker serialises absent values as null (pydantic Optional); normalise to undefined.
  width: z.preprocess((v) => v ?? undefined, z.number().int().optional()),
  height: z.preprocess((v) => v ?? undefined, z.number().int().optional()),
  durationSec: z.preprocess((v) => v ?? undefined, z.number().optional()),
  provenance: ProvenanceSchema,
});
export type AssetRef = z.infer<typeof AssetRefSchema>;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const VoiceSpecSchema = z.object({
  kokoroVoice: z.string(), // e.g. "af_heart"
  speed: z.number().min(0.5).max(2),
  pitch: z.number().min(0.5).max(2), // browser-preview only
});
export type VoiceSpec = z.infer<typeof VoiceSpecSchema>;

export const CharacterDNASchema = z.object({
  seed: z.number().int().nonnegative(),
  age: z.string(),
  build: z.string(),
  face: z.string(),
  hair: z.string(),
  eyes: z.string(),
  skin: z.string(),
  outfit: z.string(),
  accessories: z.array(z.string()),
  silhouette: z.string(),
  palette: z.array(hex).min(2).max(6),
  expression: z.string(),
  /** How the character reads at a glance ("woman", "man", "girl"…). Without it SDXL defaults "person" to a man (Prompt 7 GPU finding). */
  presentation: z.string().optional(),
});
export type CharacterDNA = z.infer<typeof CharacterDNASchema>;

// ---------------------------------------------------------------------------
// Character DNA (Prompt 5): references, outfits, versions, reproducibility.
// Every field below is optional on the wire (defaults) so older projects load.
// ---------------------------------------------------------------------------

export const SamplerSchema = z.enum(["dpmpp_2m_karras", "euler_a", "ddim"]);
export type Sampler = z.infer<typeof SamplerSchema>;

/** Everything needed to reproduce an image exactly (given the same weights). */
export const GenerationSettingsSchema = z.object({
  model: z.string(),
  ipAdapter: z.string().nullable(),
  ipAdapterScale: z.number().min(0).max(1),
  seed: z.number().int().nonnegative(),
  steps: z.number().int().min(1).max(60),
  guidance: z.number().min(0).max(20),
  sampler: SamplerSchema,
  width: z.number().int(),
  height: z.number().int(),
  styleId: z.string(),
  promptHash: z.string(),
  compilerVersion: z.string(),
  referenceId: z.string().nullable(),
  characterVersion: z.number().int().nullable(),
});
export type GenerationSettings = z.infer<typeof GenerationSettingsSchema>;

export const ReferenceKindSchema = z.enum(["turnaround", "expression", "pose", "outfit"]);
export type ReferenceKind = z.infer<typeof ReferenceKindSchema>;

export const ReviewStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const ReferenceImageSchema = z.object({
  id: z.string(),
  kind: ReferenceKindSchema,
  /** e.g. "front / side / back", "wary", "kneeling, reaching" */
  label: z.string(),
  outfitId: z.string().nullable(),
  take: z.number().int().min(1),
  characterVersion: z.number().int().min(1),
  status: ReviewStatusSchema,
  asset: AssetRefSchema,
  settings: GenerationSettingsSchema,
  createdAt: z.string(),
});
export type ReferenceImage = z.infer<typeof ReferenceImageSchema>;

export const OutfitVariantSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  description: z.string().min(1),
  approved: z.boolean(),
});
export type OutfitVariant = z.infer<typeof OutfitVariantSchema>;

export const CharacterVersionSchema = z.object({
  version: z.number().int().min(1),
  createdAt: z.string(),
  note: z.string(),
  dna: CharacterDNASchema,
  distinguishing: z.array(z.string()),
  anchorReferenceId: z.string().nullable(),
});
export type CharacterVersion = z.infer<typeof CharacterVersionSchema>;

export const CharacterSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  role: z.enum(["protagonist", "deuteragonist", "antagonist", "support", "creature"]),
  species: z.string(),
  dna: CharacterDNASchema,
  voice: VoiceSpecSchema,
  /** Legacy single anchor (Prompt 1). Superseded by anchorReferenceId -> references[]. */
  anchor: AssetRefSchema.nullable(),
  /** Short identifying marks that must appear in every render ("scar over left brow"). */
  distinguishing: z.array(z.string()).default([]),
  references: z.array(ReferenceImageSchema).default([]),
  /** The approved reference that conditions every panel through IP-Adapter. */
  anchorReferenceId: z.string().nullable().default(null),
  outfits: z.array(OutfitVariantSchema).default([]),
  activeOutfitId: z.string().nullable().default(null),
  /** Current DNA version; committed snapshots live in versions[]. */
  version: z.number().int().min(1).default(1),
  versions: z.array(CharacterVersionSchema).default([]),
  /** Locked characters cannot have DNA edited without committing a new version. */
  locked: z.boolean().default(false),
});
export type Character = z.infer<typeof CharacterSchema>;

export const ShotSchema = z.enum(["establishing", "wide", "medium", "close", "extreme-close", "over-shoulder", "low-angle", "high-angle"]);
export type Shot = z.infer<typeof ShotSchema>;
export const CameraSchema = z.enum(["static", "push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down"]);
export type Camera = z.infer<typeof CameraSchema>;

/** Relative box inside a panel image (0..1). */
export const BoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0.02).max(1),
  h: z.number().min(0.02).max(1),
});
export type Box = z.infer<typeof BoxSchema>;

/** Manual balloon placement (Prompt 6), relative to the panel frame (0..1). */
export const BalloonPlacementSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  tailX: z.number().min(-0.2).max(1.2),
  tailY: z.number().min(-0.2).max(1.2),
});
export type BalloonPlacement = z.infer<typeof BalloonPlacementSchema>;

/** Per-line delivery for the Voice Studio (Prompt 8). Kokoro supports pace; pauses are placed in the mix. */
export const LineDeliverySchema = z.object({
  speed: z.number().min(0.5).max(2).optional(), // multiplier on the speaker's voice speed
  pauseAfterSec: z.number().min(0).max(5).optional(),
});
export type LineDelivery = z.infer<typeof LineDeliverySchema>;

export const DialogueLineSchema = z.object({
  characterId: z.string().nullable(), // null = narrator
  text: z.string().min(1),
  kind: z.enum(["speech", "thought", "caption", "sfx"]),
  placement: BalloonPlacementSchema.optional(),
  delivery: LineDeliverySchema.optional(),
});
export type DialogueLine = z.infer<typeof DialogueLineSchema>;

export const PanelSchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  shot: ShotSchema,
  camera: CameraSchema,
  characterIds: z.array(z.string()),
  action: z.string(),
  dialogue: z.array(DialogueLineSchema),
  durationSec: z.number().min(1).max(15),
  art: AssetRefSchema.nullable(),
  takes: z.array(AssetRefSchema).default([]),
  consistency: z.number().min(0).max(1).nullable().default(null),
  // Prompt 6 -- all defaulted so older projects load.
  /** Crop & position of the art inside the panel frame: focal point (0..1) + zoom (1 = cover). */
  framing: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), zoom: z.number().min(1).max(3) }).default({ x: 0.5, y: 0.5, zoom: 1 }),
  /** Where each character sits in the art (relative box), for region-level consistency checks. */
  regions: z.record(z.string(), BoxSchema).default({}),
  /** Consistency Inspector results per character: similarity proxy + human verdict. */
  checks: z.record(z.string(), z.lazy(() => ContinuityCheckSchema)).default({}),
});
export type Panel = z.infer<typeof PanelSchema>;

export const SceneSchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  title: z.string(),
  location: z.string(),
  timeOfDay: z.enum(["dawn", "day", "dusk", "night"]),
  mood: z.string(),
  summary: z.string(),
  // New in Prompt 4: structured scene details — added as optional on the wire so
  // older project files still validate. The Story Director fills them for new runs.
  environment: z.string().default(""),
  lighting: z.string().default(""),
  palette: z.array(hex).max(6).default([]),
  continuity: z.array(z.string()).default([]),
  /** Author signoff: scenes default to pending so reviewers see what they've approved. */
  approved: z.boolean().default(false),
  /** Rough playback duration across all panels (seconds). Derived; editable. */
  estimatedDurationSec: z.number().min(0).default(0),
  /** Per-scene outfit override: characterId -> outfitId (Prompt 5). */
  outfits: z.record(z.string(), z.string()).default({}),
  panels: z.array(PanelSchema).min(1),
});
export type Scene = z.infer<typeof SceneSchema>;

/**
 * One character-in-panel check. `score` is an embedding SIMILARITY PROXY, not
 * proof of identity; `human` is the reviewer's verdict and wins.
 */
export const ContinuityCheckSchema = z.object({
  score: z.number().min(-1).max(1).nullable(),
  method: z.enum(["openclip", "palette-heuristic", "mock", "none"]),
  region: BoxSchema,
  referenceId: z.string().nullable(),
  artUrl: z.string().nullable(),
  human: z.enum(["consistent", "issue"]).nullable(),
  note: z.string(),
  checkedAt: z.string(),
});
export type ContinuityCheck = z.infer<typeof ContinuityCheckSchema>;

/** Comic Publisher settings (Prompt 6). Lengths are millimetres on the trim page. */
export const PublicationSchema = z.object({
  format: z.enum(["print-comic", "web-page", "webtoon"]).default("print-comic"),
  marginMm: z.number().min(0).max(30).default(11),
  gutterMm: z.number().min(0).max(12).default(3.2),
  borderMm: z.number().min(0).max(2).default(0.6),
  borderColor: hex.default("#131311"),
  paper: hex.default("#F4EFE6"),
  allCaps: z.boolean().default(true),
  pageNumbers: z.boolean().default(true),
  chapterHeadings: z.boolean().default(true),
  coverPanelId: z.string().nullable().default(null),
  issueLabel: z.string().default("Issue 01"),
  credits: z.array(z.string()).default([]),
  /** Per-page template override: page key -> template id. */
  pageTemplates: z.record(z.string(), z.string()).default({}),
});
export type Publication = z.infer<typeof PublicationSchema>;

/**
 * Art direction preset. `positive`/`negative` stay for wire compatibility; the
 * structured fields (Prompt 5) are what the generation compiler assembles from.
 */
export const ArtStyleSchema = z.object({
  id: z.string(),
  name: z.string(),
  positive: z.string(),
  negative: z.string(),
  summary: z.string().default(""),
  medium: z.string().default(""),
  linework: z.string().default(""),
  texture: z.string().default(""),
  lighting: z.string().default(""),
  palette: z.array(hex).max(8).default([]),
  paletteWords: z.string().default(""),
  background: z.string().default(""),
  composition: z.string().default(""),
  /** Preset-specific negatives, appended to the shared safety + artifact negatives. */
  avoid: z.string().default(""),
  /** Whether this preset has been validated on real GPU output (honesty flag). */
  validated: z.boolean().default(false),
});
export type ArtStyle = z.infer<typeof ArtStyleSchema>;

/**
 * Production Bible — the locked source of truth for everything the Art Director
 * and image provider do. Characters/environments here override any contradictory
 * free-text in scenes, so independent panel renders stay consistent.
 */
export const BibleCharacterSchema = CharacterSchema.extend({
  /** Short locked phrase ("Nell, mid-30s, salt-stained olive coat…") injected into every render prompt. */
  lockedPhrase: z.string().min(1),
  /** Must-haves and must-never-haves in rendering (e.g. "always carries copper lantern"). */
  continuity: z.array(z.string()).default([]),
});
export type BibleCharacter = z.infer<typeof BibleCharacterSchema>;

export const EnvironmentSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  summary: z.string(),
  palette: z.array(hex).min(2).max(6),
  lighting: z.string(),
  props: z.array(z.string()).default([]),
});
export type Environment = z.infer<typeof EnvironmentSchema>;

export const ProductionBibleSchema = z.object({
  version: z.literal(1).default(1),
  /** Short synopsis — three or four sentences visible everywhere. */
  synopsis: z.string(),
  /** Audience tag: used to tune language and content safeguards. */
  audience: z.enum(["all-ages", "teen", "adult"]).default("all-ages"),
  illustrationStyle: ArtStyleSchema,
  characters: z.array(BibleCharacterSchema).min(1),
  environments: z.array(EnvironmentSchema).default([]),
  cameraRules: z.array(z.string()).default([]),
  lightingRules: z.array(z.string()).default([]),
  continuityRules: z.array(z.string()).default([]),
  propsCatalog: z.array(z.string()).default([]),
  /** Locked when true: UI may still display, but the Art Director refuses to drift. */
  locked: z.boolean().default(false),
});
export type ProductionBible = z.infer<typeof ProductionBibleSchema>;

/** Pronunciation fix: respell ("say") or give phonemes ("ipa", Kokoro/misaki [word](/ipa/) syntax). */
export const LexiconEntrySchema = z.object({
  word: z.string().min(1),
  say: z.string().optional(),
  ipa: z.string().optional(),
});
export type LexiconEntry = z.infer<typeof LexiconEntrySchema>;

/** Voice direction for the whole production (Prompt 8). */
export const VoiceDirectionSchema = z.object({
  narrator: VoiceSpecSchema.default({ kokoroVoice: "bm_lewis", speed: 0.92, pitch: 1 }),
  lexicon: z.array(LexiconEntrySchema).default([]),
  gapSec: z.number().min(0).max(3).default(0.6),
  sceneGapSec: z.number().min(0).max(5).default(1.4),
  /** Narrate each scene's summary when the scene has no caption of its own. */
  narrateScenes: z.boolean().default(true),
  ambienceGainDb: z.number().min(-60).max(0).default(-24),
  musicGainDb: z.number().min(-60).max(0).default(-30),
});
export type VoiceDirection = z.infer<typeof VoiceDirectionSchema>;

export const ScreenplaySchema = z.object({
  id: z.string(),
  title: z.string(),
  logline: z.string(),
  /** Three-to-four-sentence synopsis for the screenplay. */
  synopsis: z.string().default(""),
  style: ArtStyleSchema,
  characters: z.array(CharacterSchema).min(1),
  scenes: z.array(SceneSchema).min(1).max(8),
  /** Production bible travels with the screenplay so render requests can pull from it. */
  bible: ProductionBibleSchema.nullable().default(null),
  /** Comic Publisher layout settings (Prompt 6). */
  publication: PublicationSchema.default(PublicationSchema.parse({})),
  /** Voice Studio direction: narrator, lexicon, timing, mix levels (Prompt 8). */
  voice: VoiceDirectionSchema.default(VoiceDirectionSchema.parse({})),
});
export type Screenplay = z.infer<typeof ScreenplaySchema>;

/** Saved voice production: per-line WAVs with measured timings, mix tracks, master, SRT (Prompt 8). */
export const VoiceTrackLineSchema = z.object({
  id: z.string(),
  sceneId: z.string(),
  panelId: z.string().nullable(),
  lineIndex: z.number().int().nullable(),
  speaker: z.string(),
  characterId: z.string().nullable(),
  kind: z.enum(["speech", "thought", "caption", "narration"]),
  voice: z.string(),
  speed: z.number(),
  text: z.string(),
  spokenText: z.string(),
  url: z.string(),
  startSec: z.number().nonnegative(),
  durationSec: z.number().positive(),
  peaks: z.array(z.number().min(0).max(1)),
  sha256: z.string(),
  synthSeconds: z.number().nonnegative(),
});
export type VoiceTrackLine = z.infer<typeof VoiceTrackLineSchema>;

export const VoiceTrackSchema = z.object({
  format: z.literal("cineink-voice-track@1"),
  production: z.string(),
  sampleRate: z.number().int(),
  createdAt: z.string(),
  synthesis: z.object({
    engine: z.string(),
    model: z.string(),
    revision: z.string().nullable(),
    device: z.string(),
    cpuSeconds: z.number().nonnegative(),
    note: z.string().optional(),
  }),
  lines: z.array(VoiceTrackLineSchema),
  failures: z.array(z.object({ id: z.string(), error: z.string() })).default([]),
  tracks: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      kind: z.enum(["bed", "music", "sfx"]),
      url: z.string(),
      startSec: z.number().nonnegative(),
      durationSec: z.number().positive(),
      gainDb: z.number(),
      license: z.string(),
    }),
  ),
  master: z.object({ url: z.string(), durationSec: z.number().positive(), sha256: z.string() }),
  srtUrl: z.string(),
  previews: z.record(z.string(), z.string()).default({}),
});
export type VoiceTrack = z.infer<typeof VoiceTrackSchema>;

export const StoryInputSchema = z.object({
  title: z.string().min(1).max(120),
  text: z.string().min(40).max(20000),
  genre: z.string(),
  tone: z.string(),
  targetScenes: z.number().int().min(4).max(6),
  cast: z.array(z.object({ name: z.string().min(1), species: z.string().default("human") })).max(8),
  // New in Prompt 4 — optional so older project files still validate.
  audience: z.enum(["all-ages", "teen", "adult"]).optional(),
  /** ArtStyle id (see engines/styles.ts). Optional; defaults to Ink & Lantern. */
  illustrationStyle: z.string().optional(),
  /** Comic format: production kind the Director should plan for. */
  format: z.enum(["comic", "webcomic", "motion"]).optional(),
  /** Target duration for motion comics (seconds). Used to balance panel timings. */
  targetDurationSec: z.number().min(15).max(600).optional(),
});
export type StoryInput = z.infer<typeof StoryInputSchema>;

export const RenderRequestSchema = z.object({
  prompt: z.string().min(1),
  negative: z.string(),
  seed: z.number().int().nonnegative(),
  /** SDXL ~1MP buckets reach 1344 on the long side; multiples of 64. */
  width: z.number().int().min(256).max(1536).multipleOf(64),
  height: z.number().int().min(256).max(1536).multipleOf(64),
  steps: z.number().int().min(1).max(30),
  guidance: z.number().min(0).max(15),
  ipAdapterImageUrl: z.string().nullable(),
  ipAdapterScale: z.number().min(0).max(1),
  // Prompt 5 -- all optional so older clients keep working.
  /** SDXL second text encoder (OpenCLIP bigG): style, lighting, palette. */
  prompt2: z.string().optional(),
  negative2: z.string().optional(),
  sampler: SamplerSchema.optional(),
  kind: z.enum(["panel", "reference"]).optional(),
  styleId: z.string().optional(),
});
export type RenderRequest = z.infer<typeof RenderRequestSchema>;

// ---------------------------------------------------------------------------
// Render jobs + artwork review (Prompt 5).
// ---------------------------------------------------------------------------

export const QualityGateIdSchema = z.enum([
  "storytelling",
  "composition",
  "character-consistency",
  "perspective",
  "anatomy",
  "expression-pose",
  "no-duplicates",
  "no-text",
  "no-artifacts",
  "color",
]);
export type QualityGateId = z.infer<typeof QualityGateIdSchema>;

export const GateResultSchema = z.object({
  id: QualityGateIdSchema,
  status: z.enum(["pass", "fail", "warn", "unchecked"]),
  by: z.enum(["auto", "reviewer"]),
  note: z.string().default(""),
});
export type GateResult = z.infer<typeof GateResultSchema>;

export const RenderTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("panel"), sceneId: z.string(), panelId: z.string() }),
  z.object({
    kind: z.literal("reference"),
    characterId: z.string(),
    refKind: ReferenceKindSchema,
    label: z.string(),
    outfitId: z.string().nullable(),
  }),
]);
export type RenderTarget = z.infer<typeof RenderTargetSchema>;

export const JobStatusSchema = z.enum(["queued", "running", "needs-review", "approved", "rejected", "failed", "cancelled"]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const CompositionStrategySchema = z.enum(["environment", "single", "single-focus", "distant-group"]);
export type CompositionStrategy = z.infer<typeof CompositionStrategySchema>;

export const RenderJobSchema = z.object({
  id: z.string(),
  target: RenderTargetSchema,
  status: JobStatusSchema,
  take: z.number().int().min(1),
  request: RenderRequestSchema,
  settings: GenerationSettingsSchema,
  strategy: CompositionStrategySchema,
  warnings: z.array(z.string()),
  result: AssetRefSchema.nullable(),
  error: z.string().nullable(),
  gates: z.array(GateResultSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type RenderJob = z.infer<typeof RenderJobSchema>;

/** A reproducible batch of compiled requests, replayable by services/gpu/scripts/render_plan.py. */
export const RenderPlanItemSchema = z.object({
  target: RenderTargetSchema,
  take: z.number().int().min(1),
  request: RenderRequestSchema,
  settings: GenerationSettingsSchema,
});
export const RenderPlanSchema = z.object({
  format: z.literal("cineink-render-plan@1"),
  compilerVersion: z.string(),
  styleId: z.string(),
  createdAt: z.string(),
  items: z.array(RenderPlanItemSchema).min(1),
});
export type RenderPlan = z.infer<typeof RenderPlanSchema>;

export const ConsistencyRequestSchema = z.object({
  anchorUrl: z.string(),
  candidateUrls: z.array(z.string()).min(1).max(16),
  // Prompt 6: compare character REGIONS, not whole panels.
  anchorBox: BoxSchema.nullable().optional(),
  candidateBoxes: z.array(BoxSchema.nullable()).optional(),
});
export const ConsistencyResultSchema = z.object({
  method: z.enum(["openclip", "palette-heuristic", "mock"]),
  scores: z.array(z.number().min(-1).max(1)),
  provenance: ProvenanceSchema,
});
export type ConsistencyResult = z.infer<typeof ConsistencyResultSchema>;

export const VoiceRequestSchema = z.object({
  text: z.string().min(1).max(600),
  voice: VoiceSpecSchema,
});
export type VoiceRequest = z.infer<typeof VoiceRequestSchema>;

export const MotionClipSchema = z.object({
  imageUrl: z.string(),
  audioUrl: z.string().nullable(),
  camera: CameraSchema,
  durationSec: z.number().min(1).max(15),
});
export const MotionRequestSchema = z.object({
  aspect: z.enum(["16:9", "9:16"]),
  fps: z.number().int().min(12).max(30),
  clips: z.array(MotionClipSchema).min(1).max(60),
});
export type MotionRequest = z.infer<typeof MotionRequestSchema>;

export const EvidenceEntrySchema = z.object({
  jobId: z.string(),
  kind: z.enum(["story", "image", "consistency", "voice", "motion", "warmup"]),
  provider: z.string(),
  model: z.string().nullable(),
  gpu: z.string().nullable(),
  startedAt: z.string(),
  seconds: z.number().nonnegative(),
  estCostUsd: z.number().nonnegative(),
  ok: z.boolean(),
  note: z.string().nullable().optional(),
  // Prompt 7: measured on the worker + job settings (seed, size, steps, revision…).
  vramPeakMb: z.number().nonnegative().nullable().optional(),
  meta: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).nullable().optional(),
});
export type EvidenceEntry = z.infer<typeof EvidenceEntrySchema>;

export const CapabilitiesSchema = z.object({
  service: z.literal("cineink-gpu"),
  version: z.string(),
  gpu: z.string().nullable(),
  providers: z.record(z.string(), z.string()), // capability -> provider name
  budgetUsd: z.number(),
  spentUsd: z.number(),
  // Server-side controls (Prompt 6). Optional so older workers still validate.
  disabled: z.boolean().default(false),
  disabledReason: z.string().nullable().optional(),
  limits: z
    .object({ maxJobsPerHour: z.number().int(), maxConcurrent: z.number().int(), jobTimeoutS: z.number(), jobsLastHour: z.number().int() })
    .nullable()
    .optional(),
  models: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type Capabilities = z.infer<typeof CapabilitiesSchema>;

export const ErrorSchema = z.object({ error: z.string(), detail: z.string().optional() });
