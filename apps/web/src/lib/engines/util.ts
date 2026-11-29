/** Deterministic helpers shared by the in-browser engines. */

export function hashString(s: string): number {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "item"
  );
}

export function splitSentences(text: string): string[] {
  // Keep quoted speech attached to its attribution: split on terminal punctuation
  // followed by whitespace + capital/quote, but not inside quotes.
  const out: string[] = [];
  let buf = "";
  let inQuote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    buf += c;
    if (c === '"' || c === "“" || c === "”") {
      inQuote = c === "“" ? true : c === "”" ? false : !inQuote;
      // Closing quote right after terminal punctuation ends the sentence: '"Go." Then…'
      if (!inQuote && /[.!?]/.test(text[i - 1] ?? "") && /^\s+["“A-Z]/.test(text.slice(i + 1, i + 3))) {
        out.push(buf.trim());
        buf = "";
      }
      continue;
    }
    if (!inQuote && /[.!?]/.test(c)) {
      const next = text.slice(i + 1, i + 3);
      if (/^\s+["“A-Z]/.test(next) || i === text.length - 1 || /^\s*$/.test(text.slice(i + 1))) {
        out.push(buf.trim());
        buf = "";
      }
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter(Boolean);
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function nowIso(): string {
  return new Date().toISOString();
}
