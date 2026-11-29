/**
 * Content safeguard — mirrors services/gpu/app/safety.py. Runs on story text and
 * compiled prompts before any generation. Conservative by design.
 */
const BLOCK: RegExp[] = [
  /\b(nsfw|porn\w*|nude|naked|nudity|sex(?:ual|ually)?|erotic\w*|fetish\w*|hentai)\b/i,
  /\b(gore|dismember\w*|decapitat\w*|disembowel\w*)\b/i,
  /\b(child|minor|underage|loli|shota)\b[^.]{0,40}\b(sexy|nude|naked|erotic|sexual)\b/i,
  /\b(suicide method|how to make a bomb|nerve agent)\b/i,
];

/** Real people / famous IP characters are not allowed as subjects. Extend as needed. */
const PROTECTED_NAMES: RegExp[] = [
  /\b(mickey mouse|spider-?man|batman|superman|pikachu|harry potter|darth vader|elsa|mario|sonic the hedgehog)\b/i,
  /\b(taylor swift|elon musk|donald trump|joe biden|barack obama|beyonc[eé])\b/i,
];

export interface SafetyResult {
  ok: boolean;
  reasons: string[];
}

export function checkContent(text: string): SafetyResult {
  const reasons: string[] = [];
  if (BLOCK.some((r) => r.test(text))) reasons.push("Contains content outside CINEINK's all-ages creative guidelines.");
  if (PROTECTED_NAMES.some((r) => r.test(text))) reasons.push("References a real person or existing franchise character — CINEINK only produces original characters.");
  return { ok: reasons.length === 0, reasons };
}
