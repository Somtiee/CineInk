/**
 * Art direction presets (Prompt 5).
 *
 * Each preset defines coherent linework, texture, lighting, palette, background
 * treatment and composition using general artistic characteristics only — no
 * named artists, studios, franchises or characters.
 *
 * `positive` / `negative` are kept for wire compatibility with Prompt 1–4 data;
 * the generation compiler (engines/compiler.ts) assembles prompts from the
 * structured fields instead.
 */
import type { ArtStyle } from "../contracts";

/** Shared negatives every render gets, regardless of preset. */
export const SAFETY_NEGATIVE = "nsfw, nude, gore, blood";
/** Typography is rendered by Cineink's publishing engine, never by the model. */
export const TEXT_NEGATIVE = "text, letters, words, speech bubble, word balloon, caption, title, logo, watermark, signature, writing";
export const ARTIFACT_NEGATIVE =
  "lowres, blurry, jpeg artifacts, bad anatomy, deformed hands, extra fingers, missing fingers, extra limbs, fused limbs, disfigured face, cross-eyed";
/** Story panels: one identity per figure, no sheet layouts. */
export const PANEL_NEGATIVE = "duplicate character, clone, twins, multiple views, character sheet, split screen, collage, panel border";
/** Reference sheets: clean, uncluttered, nothing cropped. */
export const REFERENCE_NEGATIVE = "busy background, scenery, street, buildings, crowd, multiple people, cluttered props, cropped, cut off limbs, dramatic perspective";

/** Back-compat export (Prompts 1–4). */
export const BASE_NEGATIVE = [SAFETY_NEGATIVE, TEXT_NEGATIVE, ARTIFACT_NEGATIVE].join(", ");

type PresetFields = Omit<ArtStyle, "positive" | "negative">;

function preset(f: PresetFields): ArtStyle {
  return {
    ...f,
    positive: [f.medium, f.linework, f.texture, f.lighting, f.paletteWords].filter(Boolean).join(", "),
    negative: [BASE_NEGATIVE, f.avoid].filter(Boolean).join(", "),
  };
}

export const ART_STYLES: ArtStyle[] = [
  preset({
    id: "ink-lantern",
    name: "Cinematic Graphic Novel",
    summary: "Hand-inked graphic novel with film lighting. The house style and the first preset to validate on GPU.",
    medium: "cinematic graphic novel illustration, hand-inked comic art, rich full colour",
    linework: "bold confident brush-ink contours, varied line weight, spotted blacks",
    texture: "subtle halftone dots in the shadows, light paper grain",
    lighting: "dramatic motivated key light, strong rim light, deep graphic shadow shapes",
    palette: ["#131311", "#2B3D52", "#5D6C66", "#C98B4B", "#E9B86E", "#F2E9DB"],
    paletteWords: "painted colour, cool blue-grey shadows with warm amber lamp accents",
    background: "detailed environment with atmospheric perspective, simplified distant planes",
    composition: "cinematic framing, rule of thirds, strong foreground silhouettes, one clear focal point",
    avoid: "monochrome, black and white, grayscale, photorealistic, photo, 3d render, anime, chibi",
    validated: false,
  }),
  preset({
    id: "manga",
    name: "Japanese Manga",
    summary: "Black-and-white pen work with screentone, dynamic angles and expressive close-ups.",
    medium: "japanese manga illustration, monochrome pen and ink",
    linework: "clean precise pen lines, fine hatching, expressive speed lines on action",
    texture: "screentone dot gradients, crisp white paper",
    lighting: "high-contrast graphic lighting, highlights carved out of tone",
    palette: ["#111111", "#4A4A4A", "#9A9A9A", "#F5F5F0"],
    paletteWords: "black and white with grey screentone",
    background: "detailed perspective backgrounds, or blank white with focus lines for emotional beats",
    composition: "dynamic camera angles, dramatic close-ups on the eyes, diagonal energy",
    avoid: "color, painted, photorealistic, 3d render, western comic coloring, muddy grey",
    validated: false,
  }),
  preset({
    id: "watercolor-storybook",
    name: "Watercolor Storybook",
    summary: "Soft washes and pencil outlines on textured paper; calm, warm, picture-book pacing.",
    medium: "watercolor storybook illustration",
    linework: "soft pencil and fine ink outlines, light broken lines",
    texture: "visible watercolor washes, pigment blooms, cold-press paper grain",
    lighting: "soft diffuse daylight, gentle glow, low contrast",
    palette: ["#F4EFE6", "#D9C7A3", "#9BB08A", "#C98B6B", "#6F8BA6", "#3E4A3D"],
    paletteWords: "warm muted pastels, earthy greens and ochres",
    background: "loose painterly backgrounds fading to white paper at the edges",
    composition: "calm balanced framing, generous negative space, picture-book staging",
    avoid: "harsh black ink, neon colors, photorealistic, 3d render, heavy shadows",
    validated: false,
  }),
  preset({
    id: "stylized-3d",
    name: "Stylized 3D Animation",
    summary: "Feature-animation film still: appealing shapes, soft materials, three-point light.",
    medium: "stylized 3d animated film still, feature animation look",
    linework: "no outlines, clean readable shapes, appealing slightly exaggerated proportions",
    texture: "soft subsurface skin, matte hand-painted textures, gentle material detail",
    lighting: "three-point cinematic lighting, soft global illumination, warm bounce light",
    palette: ["#1E2A3A", "#3F6E8C", "#E7A35A", "#F2D5A6", "#7FB069", "#F7F3EA"],
    paletteWords: "saturated but harmonious colors, clean color script",
    background: "simplified stylized sets with depth of field",
    composition: "animation staging with clear silhouettes, shallow depth of field",
    avoid: "photorealistic, uncanny realistic skin, flat 2d, ink outlines, low poly, plastic toy",
    validated: false,
  }),
  preset({
    id: "retro-comic",
    name: "Retro Comic",
    summary: "Mid-century four-colour printing: heavy outlines, dot screens, newsprint warmth.",
    medium: "vintage four-color comic book art",
    linework: "heavy uniform black outlines, simple feathered shading",
    texture: "visible halftone dot screens, slightly off-register color, aged newsprint paper",
    lighting: "flat graphic lighting with bold cast shadows",
    palette: ["#1A1A1A", "#D7263D", "#F4D35E", "#2E86AB", "#F2E6CF"],
    paletteWords: "limited primary colors with black, faded newsprint tones",
    background: "simplified backgrounds and flat color fields",
    composition: "bold readable staging, centered figures, clear action silhouettes",
    avoid: "photorealistic, 3d render, soft gradients, airbrush, modern digital painting",
    validated: false,
  }),
  preset({
    id: "noir",
    name: "Noir Illustration",
    summary: "Chiaroscuro ink with a single spot colour; hard light, deep shadow, tilted frames.",
    medium: "noir ink illustration, black and white with a single muted spot color",
    linework: "heavy chiaroscuro brushwork, sharp angular shadow shapes",
    texture: "dry-brush ink, grainy paper, rain streaks",
    lighting: "hard low-key lighting, slatted window shadows, a single practical light source",
    palette: ["#0B0B0B", "#3A3A3A", "#D9D4C7", "#8C2F2F"],
    paletteWords: "black and white with one muted crimson accent",
    background: "silhouetted architecture, deep shadow, drifting fog",
    composition: "tilted dutch angles, extreme high and low angles, heavy negative space",
    avoid: "bright colors, flat even lighting, cheerful, photorealistic, 3d render",
    validated: false,
  }),
];

/** Legacy preset ids from Prompts 1–4 → their Prompt 5 successor. */
export const STYLE_ALIASES: Record<string, string> = {
  "neon-noir": "noir",
  "watercolor-fable": "watercolor-storybook",
  "clean-webtoon": "manga",
};

export const DEFAULT_STYLE = ART_STYLES[0];

export function findStyle(id: string | null | undefined): ArtStyle {
  if (!id) return DEFAULT_STYLE;
  const real = STYLE_ALIASES[id] ?? id;
  return ART_STYLES.find((s) => s.id === real) ?? DEFAULT_STYLE;
}

/**
 * Upgrade a style stored in an older project (only positive/negative set) to the
 * current preset with the same id. Custom styles without a matching preset are
 * returned unchanged.
 */
export function upgradeStyle(s: ArtStyle): ArtStyle {
  if (s.medium) return s;
  const id = STYLE_ALIASES[s.id] ?? s.id;
  return ART_STYLES.find((p) => p.id === id) ?? s;
}
