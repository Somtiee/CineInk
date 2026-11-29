/**
 * Deterministic Story Director (DEMO/LOCAL mode).
 * Converts prose into a Screenplay: 4–6 scenes, 2–5 panels each, with shots,
 * camera moves, dialogue attribution and timing. Live mode replaces this with
 * the worker's LLM and falls back here if the LLM output fails validation.
 */
import { PublicationSchema, VoiceDirectionSchema, type Camera, type Character, type DialogueLine, type Panel, type Scene, type Screenplay, type Shot, type StoryInput } from "../contracts";
import { makeCharacter } from "./characterDNA";
import { ART_STYLES, DEFAULT_STYLE } from "./styles";
import { buildBible } from "./productionBible";
import { clamp, hashString, slug, splitSentences } from "./util";

const SPEECH_VERBS = "said|says|whispered|whispers|asked|asks|shouted|shouts|called|calls|replied|replies|muttered|cried|answered|added|laughed";
const QUOTE_RE = /["“]([^"”]+)["”]/g;

const MOODS: [RegExp, string][] = [
  [/\b(hungry|shadow|dark|swarm|crack|cold|hiss)/i, "ominous"],
  [/\b(understands|remember|glow|gold|blaze|dawn)/i, "triumphant"],
  [/\b(disappear|gone|lost|vanish|empty)/i, "melancholic"],
  [/\b(follow|climb|leap|run|spin|chase)/i, "tense"],
  [/\b(salute|curl|softly|smile|laugh)/i, "warm"],
];

const ACTION_RE = /\b(leaps?|spins?|climbs?|runs?|jumps?|swarms?|strikes?|falls?|races?|charges?)\b/i;
const EMOTION_RE = /\b(whisper|understands|tears?|trembl|realis|realiz|softly|heart)\w*/i;
const HEIGHT_RE = /\b(above|rooftop|clouds|sky|tower|floats?)\b/i;
const DOWN_RE = /\b(down|below|underlanes|beneath|root|descend)\w*/i;

/** Short, visual lighting cue per time of day. The Art Director uses this verbatim. */
const LIGHTING: Record<Scene["timeOfDay"], string> = {
  dawn: "golden dawn light, soft pink sky, low backlight warming figures",
  day: "bright daylight with clear shadows, even overhead sky",
  dusk: "amber dusk light, long shadows, horizon glow",
  night: "night under warm lantern glow against deep blue darkness",
};

/** Environment phrase derived from a block of prose; falls back to location. */
function environmentOf(block: string, fallback: string): string {
  const prose = block.replace(QUOTE_RE, " ");
  const bits: string[] = [];
  const re =
    /\b(rooftops?|clouds?|lanterns?|streets?|alleys?|underlanes?|pipes?|shadows?|towers?|cliffs?|cliffside|coast|cove|beach|sea|ocean|lighthouse|harbor|harbour|fog|mist|waves?|rocks?|moss|caves?|tide|rain|snow|forest|woods?|village|mountain|river|desert|bridge|window|fire|lamp)\b/gi;
  const found = [...new Set((prose.match(re) ?? []).map((w) => w.toLowerCase()))].slice(0, 4);
  if (found.length) bits.push(found.join(", "));
  bits.push(fallback.toLowerCase());
  return bits.join(", ");
}

/** Scene palette — mix of character palettes plus a lighting hint. */
function scenePalette(characters: Character[], tod: Scene["timeOfDay"]): string[] {
  const cs = new Set<string>();
  for (const c of characters.slice(0, 3)) for (const h of c.dna.palette.slice(0, 2)) cs.add(h.toLowerCase());
  const accent = { dawn: "#f6b38e", day: "#eef4fb", dusk: "#e07a4f", night: "#0e1430" }[tod];
  cs.add(accent);
  return [...cs].slice(0, 6);
}

/** Continuity notes: which named characters appear, plus unique props/locations. */
function continuityNotes(block: string, characters: Character[]): string[] {
  const notes: string[] = [];
  const names = characters.filter((c) => new RegExp(`\\b${c.name}\\b`).test(block)).map((c) => c.name);
  if (names.length) notes.push(`On-page characters: ${names.join(", ")}`);
  const props = [...new Set((block.toLowerCase().match(/\b(map|lantern|compass|coat|key|satchel|book|scroll|rope|knife|torch|boat|rowboat|lamp)\b/g) ?? []))].slice(0, 4);
  if (props.length) notes.push(`Props visible: ${props.join(", ")}`);
  return notes;
}

export function detectCast(text: string): StoryInput["cast"] {
  // Capitalised words not at sentence start, appearing ≥2 times.
  const counts = new Map<string, number>();
  for (const s of splitSentences(text)) {
    const words = s.replace(/["“”]/g, "").split(/\s+/).slice(1);
    for (const w of words) {
      const m = w.match(/^([A-Z][a-z]{2,})[,.!?;:]?$/);
      if (m) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
    }
  }
  const STOP = new Set(["The", "Then", "Every", "Her", "His", "Their", "They", "She", "He", "It", "At", "Its", "Above", "When", "And", "But"]);
  return [...counts.entries()]
    .filter(([w, n]) => n >= 2 && !STOP.has(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name]) => ({ name, species: "human" }));
}

/** Group paragraphs into exactly `n` scenes, balancing by length. */
export function segmentScenes(text: string, n: number): string[] {
  const blocks = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  // Too few blocks → split the longest by sentence halves.
  while (blocks.length < n) {
    let li = 0;
    blocks.forEach((b, i) => (b.length > blocks[li].length ? (li = i) : null));
    const sents = splitSentences(blocks[li]);
    if (sents.length < 2) break;
    const mid = Math.ceil(sents.length / 2);
    blocks.splice(li, 1, sents.slice(0, mid).join(" "), sents.slice(mid).join(" "));
  }
  // Too many → merge the adjacent pair with the smallest combined length.
  while (blocks.length > n) {
    let bi = 0;
    let best = Infinity;
    for (let i = 0; i < blocks.length - 1; i++) {
      const len = blocks[i].length + blocks[i + 1].length;
      if (len < best) {
        best = len;
        bi = i;
      }
    }
    blocks.splice(bi, 2, `${blocks[bi]}\n${blocks[bi + 1]}`);
  }
  return blocks;
}

function findSpeaker(sentence: string, cast: Character[], fallback: string | null): string | null {
  const after = sentence.replace(QUOTE_RE, " ");
  // "Name said" / "said Name"
  for (const c of cast) {
    const n = c.name.split(" ")[0];
    const re = new RegExp(`\\b${n}\\b\\s+(?:${SPEECH_VERBS})|(?:${SPEECH_VERBS})\\s+${n}\\b`, "i");
    if (re.test(after)) return c.id;
  }
  // "the fox said" → species match
  for (const c of cast) {
    const last = c.species.split(" ").pop()!;
    if (new RegExp(`\\bthe\\s+${last}\\s+(?:${SPEECH_VERBS})`, "i").test(after)) return c.id;
  }
  // Any cast name mentioned outside the quote
  for (const c of cast) if (new RegExp(`\\b${c.name.split(" ")[0]}\\b`).test(after)) return c.id;
  return fallback;
}

function mentioned(text: string, cast: Character[]): string[] {
  return cast
    .filter((c) => {
      const first = c.name.split(" ")[0];
      const sp = c.species.split(" ").pop()!;
      return new RegExp(`\\b${first}\\b`).test(text) || (c.species !== "human" && new RegExp(`\\b${sp}\\b`, "i").test(text));
    })
    .map((c) => c.id);
}

function chooseShot(text: string, isFirst: boolean, sceneIndex: number, hasDialogue: boolean, turn: number): Shot {
  if (isFirst && sceneIndex === 0) return "establishing";
  if (isFirst) return HEIGHT_RE.test(text) ? "high-angle" : "wide";
  if (EMOTION_RE.test(text)) return "close";
  if (ACTION_RE.test(text)) return "low-angle";
  if (hasDialogue) return turn % 2 === 0 ? "medium" : "over-shoulder";
  return "medium";
}

function chooseCamera(shot: Shot, text: string): Camera {
  switch (shot) {
    case "establishing":
      return "pan-right";
    case "wide":
      return DOWN_RE.test(text) ? "tilt-down" : "pull-out";
    case "high-angle":
      return "tilt-down";
    case "low-angle":
      return "tilt-up";
    case "close":
    case "extreme-close":
      return "push-in";
    default:
      return text.length > 140 ? "pan-left" : "static";
  }
}

function timeOfDay(text: string, prev: Scene["timeOfDay"]): Scene["timeOfDay"] {
  if (/\b(dawn|sunrise|morning)\b/i.test(text)) return "dawn";
  if (/\b(dusk|sunset|evening)\b/i.test(text)) return "dusk";
  if (/\b(night|dark|moon|lantern)\b/i.test(text)) return "night";
  if (/\b(noon|day|sunlit)\b/i.test(text)) return "day";
  return prev;
}

function locationOf(text: string, fallback: string, cast: Character[]): string {
  const names = new Set(cast.flatMap((c) => c.name.split(" ")));
  const prose = text.replace(QUOTE_RE, " ");
  const m =
    prose.match(/\b(?:in|into|to|of|at|from)\s+the\s+((?:[A-Z][\w']+\s?){1,3})/) ??
    prose.match(/\bcity of ([A-Z][\w']+)/) ??
    [...prose.matchAll(/\b((?:[A-Z][\w']+\s){1,2}[A-Z][\w']+)/g)].find((x) => !x[1].split(" ").some((w) => names.has(w) || /^(At|The|It|A)$/.test(w)));
  if (m) return m[1].trim();
  // Fallback: first few words of the scene's opening line, title-cased ("Another Street Gone").
  const words = (splitSentences(text)[0] ?? "").replace(/["“”,.!?;:]/g, "").split(/\s+/).filter(Boolean).slice(0, 4);
  return words.length >= 2 ? words.map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : fallback;
}

function moodOf(text: string): string {
  let best = "quiet";
  let bestN = 0;
  for (const [re, mood] of MOODS) {
    const n = (text.match(new RegExp(re.source, "gi")) ?? []).length;
    if (n > bestN) [best, bestN] = [mood, n];
  }
  return best;
}

function extractDialogue(sentence: string, cast: Character[], lastSpeaker: string | null): DialogueLine[] {
  const lines: DialogueLine[] = [];
  const quotes = [...sentence.matchAll(QUOTE_RE)].map((m) => m[1].trim());
  if (!quotes.length) return lines;
  const speaker = findSpeaker(sentence, cast, lastSpeaker);
  for (const q of quotes) {
    lines.push({ characterId: speaker, text: q.replace(/,$/, ""), kind: /^\(.*\)$/.test(q) ? "thought" : "speech" });
  }
  return lines;
}

function narration(sentence: string): string {
  return sentence.replace(QUOTE_RE, "").replace(/\s+,/g, ",").replace(/\s{2,}/g, " ").trim();
}

export function directStory(input: StoryInput): Screenplay {
  const castInput = input.cast.length ? input.cast : detectCast(input.text);
  const cast: Character[] = castInput.map((c, i) =>
    makeCharacter(c.name, c.species || "human", i === 0 ? "protagonist" : i === 1 ? "deuteragonist" : "support"),
  );
  if (!cast.length) cast.push(makeCharacter("Narrator", "human", "protagonist"));

  const blocks = segmentScenes(input.text, input.targetScenes);
  let tod: Scene["timeOfDay"] = "night";
  let lastSpeaker: string | null = null;
  const projectId = `proj-${slug(input.title)}-${(hashString(input.text) % 1e6).toString(36)}`;

  const scenes: Scene[] = blocks.map((block, si) => {
    tod = timeOfDay(block, tod);
    const sentences = splitSentences(block.replace(/\n/g, " "));
    // Build beats: each dialogue sentence is its own beat; narration pairs up.
    const beats: { text: string; dialogue: DialogueLine[] }[] = [];
    let pending: string[] = [];
    const flush = () => {
      if (pending.length) beats.push({ text: pending.join(" "), dialogue: [] });
      pending = [];
    };
    for (const s of sentences) {
      const dl = extractDialogue(s, cast, lastSpeaker);
      if (dl.length) {
        flush();
        const nar = narration(s);
        const prev = beats[beats.length - 1];
        // Unattributed continuation quote → same speaker, same panel.
        if (nar.length <= 3 && prev?.dialogue.length && dl[0].characterId === lastSpeaker) {
          prev.dialogue.push(...dl);
          continue;
        }
        lastSpeaker = dl[dl.length - 1].characterId;
        beats.push({ text: nar.length > 3 ? nar : s, dialogue: dl });
      } else {
        pending.push(s);
        if (pending.length === 2) flush();
      }
    }
    flush();
    // Keep 2–5 panels: merge tail narration beats if too many.
    while (beats.length > 5) {
      const i = beats.findIndex((b, k) => k > 0 && !b.dialogue.length && !beats[k - 1].dialogue.length);
      const j = i > 0 ? i : beats.length - 1;
      beats[j - 1] = { text: `${beats[j - 1].text} ${beats[j].text}`, dialogue: [...beats[j - 1].dialogue, ...beats[j].dialogue] };
      beats.splice(j, 1);
    }

    const sceneId = `${projectId}-s${si + 1}`;
    let turn = 0;
    const panels: Panel[] = beats.map((b, pi) => {
      const shot = chooseShot(b.text, pi === 0, si, b.dialogue.length > 0, b.dialogue.length ? turn++ : turn);
      const ids = new Set(mentioned(b.text, cast));
      b.dialogue.forEach((d) => d.characterId && ids.add(d.characterId));
      const words = b.dialogue.reduce((n, d) => n + d.text.split(/\s+/).length, 0);
      const caption: DialogueLine[] =
        !b.dialogue.length && pi === 0 ? [{ characterId: null, text: b.text.split(/(?<=[.!?])\s/)[0], kind: "caption" }] : [];
      return {
        id: `${sceneId}-p${pi + 1}`,
        index: pi,
        shot,
        camera: chooseCamera(shot, b.text),
        characterIds: [...ids],
        action: narration(b.text),
        dialogue: [...caption, ...b.dialogue],
        durationSec: Math.round(clamp(3 + words * 0.35, 3, 9) * 10) / 10,
        framing: { x: 0.5, y: 0.5, zoom: 1 },
        regions: {},
        checks: {},
        art: null,
        takes: [],
        consistency: null,
      };
    });

    const location = locationOf(block, si === 0 ? input.title : `Scene ${si + 1}`, cast);
    const panelsTotal = panels.reduce((n, p) => n + p.durationSec, 0);
    return {
      id: sceneId,
      index: si,
      title: location,
      location,
      timeOfDay: tod,
      mood: moodOf(block),
      summary: splitSentences(block)[0] ?? block.slice(0, 140),
      environment: environmentOf(block, location),
      lighting: LIGHTING[tod],
      palette: scenePalette(cast, tod),
      continuity: continuityNotes(block, cast),
      approved: false,
      estimatedDurationSec: Math.round(panelsTotal * 10) / 10,
      outfits: {},
      panels,
    };
  });

  // Optionally balance scene durations to the user's target duration (motion comics).
  if (input.targetDurationSec && scenes.length) {
    const total = scenes.reduce((n, s) => n + s.estimatedDurationSec, 0);
    const factor = input.targetDurationSec / Math.max(1, total);
    if (factor > 0.6 && factor < 1.6) {
      for (const s of scenes) {
        s.panels = s.panels.map((p) => ({ ...p, durationSec: Math.round(clamp(p.durationSec * factor, 2, 12) * 10) / 10 }));
        s.estimatedDurationSec = Math.round(s.panels.reduce((n, p) => n + p.durationSec, 0) * 10) / 10;
      }
    }
  }

  const style = input.illustrationStyle ? ART_STYLES.find((s) => s.id === input.illustrationStyle) ?? DEFAULT_STYLE : DEFAULT_STYLE;
  const synopsis = buildSynopsis(input, scenes);
  const sp: Screenplay = {
    id: projectId,
    title: input.title,
    logline: splitSentences(input.text)[0] ?? input.title,
    synopsis,
    style,
    characters: cast,
    scenes,
    bible: null,
    publication: PublicationSchema.parse({}), voice: VoiceDirectionSchema.parse({}),
  };
  sp.bible = buildBible(sp, { audience: input.audience ?? "all-ages", illustrationStyle: style });
  return sp;
}

/** Three-to-four sentence synopsis derived from the logline, cast and final beat. */
function buildSynopsis(input: StoryInput, scenes: Scene[]): string {
  const bits: string[] = [];
  const first = splitSentences(input.text)[0];
  if (first) bits.push(first);
  const castNames = (input.cast.length ? input.cast : []).map((c) => c.name).filter(Boolean);
  if (castNames.length) bits.push(`${castNames.join(" and ")} drive the story.`);
  const closing = scenes.at(-1)?.summary ?? "";
  if (closing) bits.push(closing.replace(/^(.)/, (m) => m.toUpperCase()));
  return bits.join(" ");
}
