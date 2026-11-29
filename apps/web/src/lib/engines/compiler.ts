/**
 * Generation compiler (Prompt 5).
 *
 * Turns approved screenplay + Production Bible + character references + scene
 * environment + composition + lighting + art-direction preset into one SDXL
 * RenderRequest, plus everything needed to explain and reproduce it.
 *
 * Design rules (see docs/ART_DIRECTION.md → "Generation compiler"):
 * 1. Identity comes from the Bible's locked DNA, never from scene free-text.
 * 2. Consistency comes from IP-Adapter reference conditioning + locked DNA text.
 *    Matching seeds alone do NOT keep a character consistent; seeds only make a
 *    given take reproducible.
 * 3. SDXL has two text encoders, each reading at most 77 tokens. Content (shot,
 *    subject, action, environment) goes to encoder 1 (`prompt`); look (medium,
 *    linework, lighting, palette, composition) goes to encoder 2 (`prompt2`).
 *    Lower-priority sections are trimmed, then dropped, to stay in budget.
 * 4. One reliable identity per panel. Two-character medium/close shots render the
 *    focus character alone and recommend a shot/reverse-shot split.
 * 5. Artwork never contains lettering; the publishing engine draws all type.
 */
import type {
  BibleCharacter,
  Character,
  CompositionStrategy,
  GenerationSettings,
  OutfitVariant,
  Panel,
  ReferenceImage,
  ReferenceKind,
  RenderRequest,
  Sampler,
  Scene,
  Screenplay,
  Shot,
  ArtStyle,
} from "../contracts";
import { resolveEnvironment } from "./productionBible";
import { ARTIFACT_NEGATIVE, PANEL_NEGATIVE, REFERENCE_NEGATIVE, SAFETY_NEGATIVE, TEXT_NEGATIVE, findStyle, upgradeStyle } from "./styles";
import { hashString } from "./util";

export const COMPILER_VERSION = "cineink-compiler/1.0";
export const SDXL_MODEL = "stabilityai/stable-diffusion-xl-base-1.0";
export const IP_ADAPTER_MODEL = "h94/IP-Adapter sdxl_models/ip-adapter-plus_sdxl_vit-h";
/** CLIP context is 77 incl. BOS/EOS. */
export const TOKEN_BUDGET = 75;

export type ProjectAspectLike = "page" | "webtoon" | "16:9" | "9:16" | "1:1";

export interface InferenceSettings {
  steps: number;
  guidance: number;
  sampler: Sampler;
  /** null = shot-aware automatic scale. */
  ipAdapterScaleOverride: number | null;
  takesPerPanel: number;
}

export const DEFAULT_INFERENCE: InferenceSettings = {
  steps: 28,
  guidance: 6.5,
  sampler: "dpmpp_2m_karras",
  ipAdapterScaleOverride: null,
  takesPerPanel: 2,
};

export interface CompileContext {
  aspect: ProjectAspectLike;
  styleId?: string;
  inference?: Partial<InferenceSettings>;
  take?: number;
}

export interface CompiledSection {
  label: string;
  encoder: 1 | 2;
  text: string;
  priority: number; // 1 = most important
  kept: "full" | "trimmed" | "dropped";
}

export interface CompiledRender {
  request: RenderRequest;
  settings: GenerationSettings;
  sections: CompiledSection[];
  tokens: { prompt: number; prompt2: number; negative: number; negative2: number };
  strategy: CompositionStrategy;
  focusCharacterId: string | null;
  warnings: string[];
  /** Set when the compiler recommends splitting a two-shot into shot/reverse-shot. */
  suggestSplit: boolean;
}

// ---------------------------------------------------------------------------
// Token estimation
// ---------------------------------------------------------------------------

/**
 * CLIP BPE estimate: ~1 token per short word, extra for long words and each
 * comma. Deliberately pessimistic (over-estimates) so we never silently overflow.
 */
export function estimateClipTokens(text: string): number {
  if (!text.trim()) return 0;
  let n = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const core = w.replace(/[^\p{L}\p{N}'-]/gu, "");
    n += core.length > 8 ? 2 : core.length ? 1 : 0;
    n += (w.match(/[,.;:()]/g) ?? []).length;
  }
  return n;
}

/**
 * Keep at most `maxWords`, preferring to cut at a clause boundary (comma, period,
 * dash) when one falls in the last 40% of the kept words, so prompts don't end
 * on dangling fragments like "black against a".
 */
function trimWords(text: string, maxWords: number): string {
  const w = text.split(/\s+/).filter(Boolean);
  if (w.length <= maxWords) return text;
  const kept = w.slice(0, maxWords);
  for (let i = kept.length - 1; i >= Math.ceil(maxWords * 0.6); i--) {
    if (/[,.;:\u2014]$/.test(kept[i])) return kept.slice(0, i + 1).join(" ").replace(/[,;:\u2014]$/, "").trim();
  }
  return kept.join(" ").replace(/[,;:\u2014]$/, "");
}

/**
 * Fit one encoder's sections into the token budget, protecting story content:
 *   1. drop finishing sections (priority >= 4: props, texture, background)
 *   2. shorten priority 2-3 sections (action, environment, palette) to ~60%
 *   3. shorten long priority-1 sections (subject identity) to ~70%
 *   4. drop priority 3, then priority 2 sections
 *   5. hard-trim the longest remaining section
 */
function fit(sections: CompiledSection[], budget = TOKEN_BUDGET): CompiledSection[] {
  const out = sections.map((s) => ({ ...s }));
  const live = () => out.filter((s) => s.kept !== "dropped");
  const total = () => estimateClipTokens(live().map((s) => s.text).join(", "));
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const shorten = (s: CompiledSection, ratio: number, min: number) => {
    const w = words(s.text);
    if (w <= min) return false;
    s.text = trimWords(s.text, Math.max(min, Math.floor(w * ratio)));
    s.kept = "trimmed";
    return true;
  };
  const byLow = () => [...live()].sort((a, b) => b.priority - a.priority);

  for (const s of byLow()) if (total() > budget && s.priority >= 4) s.kept = "dropped";
  for (const s of byLow()) if (total() > budget && s.priority >= 2) shorten(s, 0.6, 8);
  for (const s of [...live()].filter((x) => x.priority === 1).sort((a, b) => words(b.text) - words(a.text))) if (total() > budget) shorten(s, 0.7, 14);
  for (const p of [3, 2]) for (const s of live()) if (total() > budget && s.priority === p) s.kept = "dropped";
  for (let guard = 0; guard < 40 && total() > budget; guard++) {
    const longest = [...live()].sort((a, b) => words(b.text) - words(a.text))[0];
    if (!longest || !shorten(longest, 0.75, 4)) break;
  }
  return out;
}

/**
 * SDXL's second encoder (OpenCLIP bigG, `prompt_2`) carries most of the conditioning,
 * including the pooled embedding. Sending it style words only made SDXL ignore who the
 * character is (live RTX 3090 test, 2026-11-29: "woman" rendered as men, wrong hair/skin).
 * So the shot, subject and scene are mirrored into encoder 2 ahead of the style; the
 * fitter trims style first when the 75-token budget is tight.
 */
const MIRROR: Record<string, number> = { Shot: 1, Sheet: 1, Subject: 1, Environment: 2, Action: 4 };
function mirrorToBigG(raw: CompiledSection[]): CompiledSection[] {
  return raw
    .filter((s) => s.encoder === 1 && s.text && s.label in MIRROR)
    .map((s) =>
      s.label === "Environment"
        ? // The setting's first clause only, at top priority: every panel names where it is in both encoders.
          { ...s, encoder: 2 as const, priority: 1, text: s.text.split(",")[0].trim() }
        : { ...s, encoder: 2 as const, priority: MIRROR[s.label] },
    );
}

function join(sections: CompiledSection[], encoder: 1 | 2): string {
  return sections
    .filter((s) => s.encoder === encoder && s.kept !== "dropped" && s.text)
    .map((s) => s.text)
    .join(", ");
}

// ---------------------------------------------------------------------------
// Shot vocabulary: framing + camera + lens feel.
// ---------------------------------------------------------------------------

export const SHOT_GRAMMAR: Record<Shot, { framing: string; ipScale: number; distance: "far" | "mid" | "near" }> = {
  establishing: { framing: "establishing shot, vast environment, tiny figures, wide angle lens", ipScale: 0.3, distance: "far" },
  wide: { framing: "wide shot, full body figure in the environment, eye-level camera", ipScale: 0.45, distance: "far" },
  "high-angle": { framing: "high angle shot looking down, full body, sense of scale", ipScale: 0.45, distance: "far" },
  "low-angle": { framing: "dynamic low angle shot, looking up, heroic perspective", ipScale: 0.55, distance: "mid" },
  medium: { framing: "medium shot, waist up, eye-level camera, 50mm lens", ipScale: 0.6, distance: "mid" },
  "over-shoulder": { framing: "over-the-shoulder shot, foreground shoulder out of focus", ipScale: 0.65, distance: "mid" },
  close: { framing: "close-up portrait, head and shoulders, 85mm lens, shallow depth of field", ipScale: 0.7, distance: "near" },
  "extreme-close": { framing: "extreme close-up on the face and eyes", ipScale: 0.75, distance: "near" },
};

// ---------------------------------------------------------------------------
// SDXL resolution buckets (~1 megapixel, multiples of 64).
// ---------------------------------------------------------------------------

export const SDXL_BUCKETS = {
  square: [1024, 1024],
  landscape: [1216, 832],
  wide: [1344, 768],
  portrait: [896, 1152],
  tall: [768, 1344],
  sheetPortrait: [832, 1216],
} as const satisfies Record<string, readonly [number, number]>;

export function panelSize(aspect: ProjectAspectLike, shot: Shot): readonly [number, number] {
  const far = SHOT_GRAMMAR[shot].distance === "far";
  switch (aspect) {
    case "16:9":
      return SDXL_BUCKETS.wide;
    case "9:16":
      return SDXL_BUCKETS.tall;
    case "1:1":
      return SDXL_BUCKETS.square;
    case "webtoon":
      return far ? SDXL_BUCKETS.landscape : SDXL_BUCKETS.portrait;
    default:
      return far ? SDXL_BUCKETS.wide : SDXL_BUCKETS.portrait;
  }
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

/** The Bible's copy of a character is the source of truth; the live cast is the fallback. */
export function identitySource(sp: Screenplay, id: string): Character | BibleCharacter | undefined {
  return sp.bible?.characters.find((c) => c.id === id) ?? sp.characters.find((c) => c.id === id);
}

function descriptor(c: Character): string {
  const d = c.dna;
  if (c.species.toLowerCase() !== "human") return [c.species, d.build].filter(Boolean).join(", ");
  const noun = d.presentation?.trim() || "person";
  return [d.age, d.build, noun].filter(Boolean).join(" ").replace(new RegExp(`,\\s*${noun}$`), ` ${noun}`);
}

export function resolveOutfit(c: Character, scene: Scene | null): { text: string; outfit: OutfitVariant | null; warning?: string } {
  const sceneOutfitId = scene?.outfits?.[c.id];
  const id = sceneOutfitId ?? c.activeOutfitId;
  if (!id) return { text: c.dna.outfit, outfit: null };
  const o = (c.outfits ?? []).find((x) => x.id === id);
  if (!o) return { text: c.dna.outfit, outfit: null, warning: `${c.name}: outfit "${id}" no longer exists; using the default outfit.` };
  if (!o.approved) return { text: c.dna.outfit, outfit: null, warning: `${c.name}: outfit "${o.name}" is not approved yet; using the default outfit.` };
  return { text: o.description, outfit: o };
}

/** First clause of an outfit ("long oilskin coat over a jumper, boots" → "long oilskin coat"). */
export function shortOutfit(outfit: string): string {
  return outfit.split(/,| over | with /)[0].trim();
}

/**
 * Shot-aware identity line built from locked DNA. Names are omitted: they mean
 * nothing to the diffusion model and waste tokens.
 */
export function identityFor(c: Character, distance: "far" | "mid" | "near", outfitText: string, expression?: string): string {
  const d = c.dna;
  const human = c.species.toLowerCase() === "human";
  const marks = (c.distinguishing ?? []).slice(0, distance === "near" ? 2 : 1);
  // "(initially unlit)" is a continuity note for people, not something to paint.
  const acc = d.accessories.map((a) => a.replace(/\s*\(.*?\)\s*/g, " ").trim()).filter(Boolean).slice(0, 1);
  const bits =
    distance === "far"
      ? [descriptor(c), human ? d.skin : "", human ? d.hair : "", shortOutfit(outfitText), ...acc]
      : distance === "mid"
        ? // Skin and outfit right after the descriptor: they survive prompt_2's 75-token trim (GPU finding).
          [descriptor(c), human ? d.skin : "", human ? d.hair : "", shortOutfit(outfitText), `${d.eyes} eyes`, ...acc, ...marks]
        : [descriptor(c), human ? d.skin : "", d.face, human ? d.hair : "", `${d.eyes} eyes`, ...marks, expression ? `${expression} expression` : ""];
  return bits.filter((b) => b && b !== "none" && b !== " eyes").join(", ");
}

const MOOD_EXPRESSION: Record<string, string> = {
  ominous: "wary",
  triumphant: "joyful",
  melancholic: "sorrowful",
  tense: "alert",
  warm: "gentle smiling",
  quiet: "calm",
};

export function expressionFor(c: Character, scene: Scene, panel: Panel): string {
  const lines = panel.dialogue.filter((d) => d.characterId === c.id);
  const text = lines.map((l) => l.text).join(" ");
  if (/!/.test(text)) return "intense";
  if (/\?/.test(text)) return "questioning";
  if (lines.some((l) => l.kind === "thought")) return "pensive";
  return MOOD_EXPRESSION[scene.mood] ?? c.dna.expression ?? "calm";
}

/** The approved anchor reference that conditions IP-Adapter, if any. */
export function anchorFor(c: Character): { url: string; ref: ReferenceImage | null } | null {
  const ref = (c.references ?? []).find((r) => r.id === c.anchorReferenceId && r.status === "approved");
  if (ref) return { url: ref.asset.url, ref };
  if (c.anchor) return { url: c.anchor.url, ref: null }; // legacy Prompt-1 anchor
  return null;
}

// ---------------------------------------------------------------------------
// Multi-character composition strategy
// ---------------------------------------------------------------------------

export interface StrategyDecision {
  strategy: CompositionStrategy;
  focus: Character | null;
  others: Character[];
  warnings: string[];
  suggestSplit: boolean;
}

export function chooseStrategy(panel: Panel, chars: Character[]): StrategyDecision {
  if (!chars.length) return { strategy: "environment", focus: null, others: [], warnings: [], suggestSplit: false };
  if (chars.length === 1) return { strategy: "single", focus: chars[0], others: [], warnings: [], suggestSplit: false };

  const speakerId = panel.dialogue.find((d) => d.kind === "speech" && d.characterId && chars.some((c) => c.id === d.characterId))?.characterId;
  const focus = chars.find((c) => c.id === speakerId) ?? chars[0];
  const others = chars.filter((c) => c.id !== focus.id);
  const names = others.map((o) => o.name).join(", ");

  if (SHOT_GRAMMAR[panel.shot].distance === "far") {
    return {
      strategy: "distant-group",
      focus,
      others,
      warnings: [`Group ${panel.shot} shot: figures are small, so identities are approximate. IP-Adapter conditions ${focus.name} only.`],
      suggestSplit: false,
    };
  }
  return {
    strategy: "single-focus",
    focus,
    others,
    warnings: [
      `${chars.length} characters in a ${panel.shot} shot: rendering ${focus.name} alone for a reliable identity.` +
        (panel.shot === "over-shoulder" ? ` ${names} appears only as an out-of-focus foreground shoulder.` : ` Split into a shot/reverse-shot pair to show ${names}.`),
    ],
    suggestSplit: panel.shot !== "over-shoulder",
  };
}

// ---------------------------------------------------------------------------
// Negatives
// ---------------------------------------------------------------------------

function negatives(style: ArtStyle, kind: "panel" | "reference", extra: string[] = []) {
  const negative = [SAFETY_NEGATIVE, TEXT_NEGATIVE, kind === "panel" ? PANEL_NEGATIVE : REFERENCE_NEGATIVE, ...extra].filter(Boolean).join(", ");
  const negative2 = [ARTIFACT_NEGATIVE, style.avoid].filter(Boolean).join(", ");
  return { negative, negative2 };
}

/** Words that tend to make SDXL paint lettering. Flagged by the no-text preflight gate. */
export const TEXT_INDUCING = /\b(sign|signs|signage|letter|letters|text|title|caption|newspaper|poster|label|banner|logo|book cover|written|writing|inscription)\b/i;

const SPEECH_ATTRIBUTION = /^(?:,?\s*)(?:she |he |they |the \w+ )?(?:said|says|whispered|answered|replied|asked|added|called|shouted|muttered|cried|laughed)\b,?\s*/i;

/** Narration → a visual action phrase: no names, no "said," residue, no dangling quotes. */
export function cleanAction(text: string, cast: Character[]): string {
  let t = stripNames(text, cast).replace(SPEECH_ATTRIBUTION, "");
  t = t.replace(/\b(?:and\s+)?(?:said|whispered|answered|replied)\b,?/gi, "").replace(/\s{2,}/g, " ").trim();
  t = t.replace(/^[,.;:\s]+|[,;:\s]+$/g, "");
  return t;
}

function stripNames(text: string, cast: Character[]): string {
  let t = text.replace(/["“”]/g, "");
  for (const c of cast) {
    const first = c.name.split(" ")[0];
    t = t.replace(new RegExp(`\\b${first}(?:'s)?\\b`, "g"), "");
  }
  return t
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .replace(/^[,.\s]+/, "")
    .trim();
}

function hashRequest(r: RenderRequest): string {
  return hashString(JSON.stringify(r)).toString(16).padStart(8, "0");
}

function settingsFor(r: RenderRequest, style: ArtStyle, ref: { url: string; ref: ReferenceImage | null } | null, c: Character | null): GenerationSettings {
  return {
    model: SDXL_MODEL,
    ipAdapter: r.ipAdapterImageUrl ? IP_ADAPTER_MODEL : null,
    ipAdapterScale: r.ipAdapterScale,
    seed: r.seed,
    steps: r.steps,
    guidance: r.guidance,
    sampler: r.sampler ?? "dpmpp_2m_karras",
    width: r.width,
    height: r.height,
    styleId: style.id,
    promptHash: hashRequest(r),
    compilerVersion: COMPILER_VERSION,
    referenceId: ref?.ref?.id ?? null,
    characterVersion: c ? c.version ?? 1 : null,
  };
}

function inference(ctx: CompileContext): InferenceSettings {
  const i = { ...DEFAULT_INFERENCE, ...(ctx.inference ?? {}) };
  return { ...i, steps: Math.min(30, Math.max(1, Math.round(i.steps))), guidance: Math.min(15, Math.max(0, i.guidance)) };
}

export function styleFor(sp: Screenplay, ctx: CompileContext): ArtStyle {
  if (ctx.styleId) return findStyle(ctx.styleId);
  return upgradeStyle(sp.bible?.illustrationStyle ?? sp.style);
}

// ---------------------------------------------------------------------------
// Panel compiler
// ---------------------------------------------------------------------------

export function compilePanelRender(sp: Screenplay, scene: Scene, panel: Panel, ctx: CompileContext): CompiledRender {
  const style = styleFor(sp, ctx);
  const inf = inference(ctx);
  const take = Math.max(1, ctx.take ?? 1);
  const grammar = SHOT_GRAMMAR[panel.shot];
  const warnings: string[] = [];

  const chars = panel.characterIds.map((id) => identitySource(sp, id)).filter(Boolean) as Character[];
  const missing = panel.characterIds.filter((id) => !identitySource(sp, id));
  if (missing.length) warnings.push(`Unknown character id(s) on this panel: ${missing.join(", ")}. Rebuild the Production Bible.`);
  if (!scene.approved) warnings.push("Scene is not approved yet. Approve it in the Screenplay module before final renders.");

  const decision = chooseStrategy(panel, chars);
  warnings.push(...decision.warnings);
  const focus = decision.focus;

  // Subject
  let subject = "";
  let outfitWarning: string | undefined;
  if (focus) {
    const outfit = resolveOutfit(focus, scene);
    outfitWarning = outfit.warning;
    const expr = expressionFor(focus, scene, panel);
    subject = `a ${identityFor(focus, grammar.distance, outfit.text, expr)}`;
    if (decision.strategy === "distant-group") {
      // At this distance only silhouette + clothing read; keep each figure short so
      // the environment (the point of a wide shot) survives the token budget.
      const figure = (c: Character) => {
        const build = c.species.toLowerCase() === "human" ? `${c.dna.build.split(",")[0].trim()} ${c.dna.presentation?.trim() || "person"}` : c.species;
        return `a ${build} in a ${shortOutfit(resolveOutfit(c, scene).text).replace(/^(a|an|the)\s+/i, "")}`;
      };
      subject = `two small figures, ${[focus, ...decision.others.slice(0, 1)].map(figure).join(" and ")}`;
    }
  }
  if (outfitWarning) warnings.push(outfitWarning);

  const env = resolveEnvironment(sp, scene);
  const cleaned = cleanAction(panel.action, sp.characters);
  // Attribution-only beats ("Sorrel said.") carry no picture: fall back to the scene summary.
  const action = trimWords(cleaned.split(/\s+/).length < 4 ? cleanAction(scene.summary, sp.characters) : cleaned, 20);
  const environment = trimWords(env?.summary || scene.environment || scene.location, 18);
  const props = focus ? focus.dna.accessories.slice(0, 1).join(", ") : (env?.props ?? []).slice(0, 2).join(", ");

  const lighting = scene.lighting || env?.lighting || style.lighting;

  // Wide shots are about the place: environment comes right after the framing and
  // outranks the figures. Closer shots are about the people.
  const far = grammar.distance === "far";
  const content: CompiledSection[] = far
    ? [
        { label: "Shot", encoder: 1, text: grammar.framing, priority: 1, kept: "full" },
        { label: "Environment", encoder: 1, text: environment, priority: 1, kept: "full" },
        { label: "Subject", encoder: 1, text: subject, priority: 2, kept: "full" },
        { label: "Action", encoder: 1, text: action, priority: 3, kept: "full" },
      ]
    : [
        { label: "Shot", encoder: 1, text: grammar.framing, priority: 1, kept: "full" },
        { label: "Subject", encoder: 1, text: subject, priority: 1, kept: "full" },
        { label: "Action", encoder: 1, text: action, priority: 2, kept: "full" },
        { label: "Environment", encoder: 1, text: environment, priority: 3, kept: "full" },
      ];
  const raw: CompiledSection[] = [
    ...content,
    { label: "Props", encoder: 1, text: props, priority: 4, kept: "full" },
    { label: "Silhouette", encoder: 1, text: decision.strategy === "single" && grammar.distance === "far" && focus ? focus.dna.silhouette : "", priority: 4, kept: "full" },
    { label: "Medium", encoder: 2, text: style.medium, priority: 1, kept: "full" },
    { label: "Lighting", encoder: 2, text: lighting, priority: 2, kept: "full" },
    { label: "Linework", encoder: 2, text: style.linework, priority: 3, kept: "full" },
    { label: "Palette", encoder: 2, text: style.paletteWords, priority: 3, kept: "full" },
    { label: "Composition", encoder: 2, text: style.composition, priority: 2, kept: "full" },
    { label: "Texture", encoder: 2, text: style.texture, priority: 4, kept: "full" },
    { label: "Background", encoder: 2, text: style.background, priority: 5, kept: "full" },
  ].filter((s) => s.text) as CompiledSection[];

  const sections = [...fit(raw.filter((s) => s.encoder === 1)), ...fit([...mirrorToBigG(raw), ...raw.filter((s) => s.encoder === 2)])];
  // Low-priority finishing (props, texture, background) is routinely dropped; that is shown
  // in the preview but not raised as a warning. Dropping story content is.
  for (const s of sections) if (s.kept === "dropped" && s.priority <= 3) warnings.push(`Token budget: dropped "${s.label}" from encoder ${s.encoder}.`);

  const extraNeg = decision.strategy === "single-focus" && panel.shot !== "over-shoulder" ? ["second person, crowd"] : decision.strategy === "single" ? ["crowd"] : [];
  const { negative, negative2 } = negatives(style, "panel", extraNeg);

  const anchor = focus ? anchorFor(focus) : null;
  if (focus && !anchor) warnings.push(`${focus.name} has no approved reference: identity relies on text alone. Seeds by themselves do not keep a character consistent — approve a turnaround in Character Studio.`);
  if (anchor?.ref && anchor.ref.settings.styleId !== style.id) {
    warnings.push(`${focus!.name}'s anchor was rendered in "${findStyle(anchor.ref.settings.styleId).name}". IP-Adapter Plus also transfers style — render a reference in "${style.name}".`);
  }
  const ipScale = anchor ? (inf.ipAdapterScaleOverride ?? (decision.strategy === "distant-group" ? 0.35 : grammar.ipScale)) : 0;

  const [width, height] = panelSize(ctx.aspect, panel.shot);
  const seedBase = focus?.dna.seed ?? hashString(scene.id);
  const seed = hashString(`${seedBase}|${scene.id}|${panel.id}|take${take}`) % 2_147_483_647;

  const request: RenderRequest = {
    prompt: join(sections, 1),
    prompt2: join(sections, 2),
    negative,
    negative2,
    seed,
    width,
    height,
    steps: inf.steps,
    guidance: inf.guidance,
    sampler: inf.sampler,
    ipAdapterImageUrl: anchor?.url ?? null,
    ipAdapterScale: ipScale,
    kind: "panel",
    styleId: style.id,
  };
  if (TEXT_INDUCING.test(request.prompt)) warnings.push("Prompt mentions something that usually carries lettering (sign, poster, book…). Expect to check for stray text.");

  return {
    request,
    settings: settingsFor(request, style, anchor, focus),
    sections,
    tokens: {
      prompt: estimateClipTokens(request.prompt),
      prompt2: estimateClipTokens(request.prompt2 ?? ""),
      negative: estimateClipTokens(negative),
      negative2: estimateClipTokens(negative2),
    },
    strategy: decision.strategy,
    focusCharacterId: focus?.id ?? null,
    warnings,
    suggestSplit: decision.suggestSplit,
  };
}

// ---------------------------------------------------------------------------
// Character reference compiler (turnaround / expression / pose / outfit sheets)
// ---------------------------------------------------------------------------

export const DEFAULT_EXPRESSIONS = ["neutral", "determined", "joyful", "wary", "sorrowful", "surprised"];
export const DEFAULT_POSES = ["standing relaxed", "walking forward", "kneeling, reaching out", "looking back over the shoulder", "arms crossed"];

export interface ReferenceSpec {
  kind: ReferenceKind;
  label: string;
  outfitId: string | null;
}

export function compileReferenceRender(sp: Screenplay, c: Character, spec: ReferenceSpec, ctx: CompileContext): CompiledRender {
  const style = styleFor(sp, ctx);
  const inf = inference(ctx);
  const take = Math.max(1, ctx.take ?? 1);
  const warnings: string[] = [];

  const outfitVariant = spec.outfitId ? (c.outfits ?? []).find((o) => o.id === spec.outfitId) ?? null : null;
  const outfitText = outfitVariant?.description ?? resolveOutfit(c, null).text;

  let framing: string;
  let subject: string;
  let size: readonly [number, number];
  let ipScale: number;
  const anchor = anchorFor(c);

  switch (spec.kind) {
    case "turnaround":
      framing = "character model sheet, the same character shown three times: front view, three-quarter view, back view, full body, standing neutral pose, plain light grey background";
      subject = identityFor(c, "mid", outfitText);
      size = SDXL_BUCKETS.wide;
      // A turnaround defines identity; conditioning on an older anchor would freeze the old look.
      ipScale = 0;
      break;
    case "expression":
      framing = `head and shoulders portrait, ${spec.label} expression, three-quarter view, plain light background`;
      subject = identityFor(c, "near", outfitText);
      size = SDXL_BUCKETS.square;
      ipScale = anchor ? 0.6 : 0;
      break;
    case "pose":
      framing = `solo full body character reference, ${spec.label}, plain grey background`;
      subject = identityFor(c, "mid", outfitText);
      size = SDXL_BUCKETS.sheetPortrait;
      ipScale = anchor ? 0.55 : 0;
      break;
    case "outfit":
      framing = "full body, standing, front view, plain light background";
      subject = identityFor(c, "mid", outfitText);
      size = SDXL_BUCKETS.sheetPortrait;
      // Lower scale so the new outfit is not overwritten by the anchor's clothing.
      ipScale = anchor ? 0.45 : 0;
      break;
  }
  if (spec.kind !== "turnaround" && !anchor) warnings.push(`No approved anchor for ${c.name}: approve a turnaround first so ${spec.kind} sheets stay on-model.`);
  if (inf.ipAdapterScaleOverride != null && ipScale > 0) ipScale = inf.ipAdapterScaleOverride;

  const raw: CompiledSection[] = [
    { label: "Sheet", encoder: 1, text: framing, priority: 1, kept: "full" },
    { label: "Subject", encoder: 1, text: `a ${subject}`, priority: 1, kept: "full" },
    { label: "Medium", encoder: 2, text: style.medium, priority: 1, kept: "full" },
    { label: "Linework", encoder: 2, text: style.linework, priority: 2, kept: "full" },
    { label: "Lighting", encoder: 2, text: "flat even studio lighting", priority: 2, kept: "full" },
    { label: "Palette", encoder: 2, text: style.paletteWords, priority: 3, kept: "full" },
    { label: "Texture", encoder: 2, text: style.texture, priority: 4, kept: "full" },
  ];
  const sections = [...fit(raw.filter((s) => s.encoder === 1)), ...fit([...mirrorToBigG(raw), ...raw.filter((s) => s.encoder === 2)])];
  for (const s of sections) if (s.kept === "dropped") warnings.push(`Token budget: dropped "${s.label}" from encoder ${s.encoder}.`);

  // Turnarounds legitimately need multiple views, so drop that term from the reference negatives.
  const { negative, negative2 } = negatives(style, "reference", spec.kind === "turnaround" ? [] : ["multiple views, duplicate character"]);
  const seed = hashString(`${c.dna.seed}|ref|${spec.kind}|${spec.label}|${spec.outfitId ?? "default"}|take${take}`) % 2_147_483_647;
  const request: RenderRequest = {
    prompt: join(sections, 1),
    prompt2: join(sections, 2),
    negative,
    negative2,
    seed,
    width: size[0],
    height: size[1],
    steps: Math.max(inf.steps, 26),
    guidance: inf.guidance,
    sampler: inf.sampler,
    ipAdapterImageUrl: ipScale > 0 && anchor ? anchor.url : null,
    ipAdapterScale: ipScale > 0 && anchor ? ipScale : 0,
    kind: "reference",
    styleId: style.id,
  };
  return {
    request,
    settings: settingsFor(request, style, ipScale > 0 ? anchor : null, c),
    sections,
    tokens: {
      prompt: estimateClipTokens(request.prompt),
      prompt2: estimateClipTokens(request.prompt2 ?? ""),
      negative: estimateClipTokens(negative),
      negative2: estimateClipTokens(negative2),
    },
    strategy: "single",
    focusCharacterId: c.id,
    warnings,
    suggestSplit: false,
  };
}
