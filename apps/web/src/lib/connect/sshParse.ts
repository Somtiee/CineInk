/**
 * Reads host, port and user out of a pasted `ssh ...` command (e.g. the line Vast.ai shows) to FILL
 * THE FORM. Nothing is executed and every other option is dropped; the user reviews the fields, and
 * the companion validates them again before calling OpenSSH with a fixed argument list.
 */
export interface ParsedSsh {
  host?: string;
  port?: number;
  user?: string;
  ignored: string[];
}

export function parseSshCommand(text: string): ParsedSsh {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const out: ParsedSsh = { ignored: [] };
  let i = tokens[0] === "ssh" ? 1 : 0;
  for (; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "-p" && tokens[i + 1]) {
      const p = Number(tokens[++i]);
      if (Number.isInteger(p) && p > 0 && p < 65536) out.port = p;
      continue;
    }
    if (/^-p\d+$/.test(t)) {
      out.port = Number(t.slice(2));
      continue;
    }
    if (t === "-l" && tokens[i + 1]) {
      out.user = tokens[++i];
      continue;
    }
    if (t.startsWith("-")) {
      // Options with a value: keep their value out of the host slot, and report them as ignored.
      const takesValue = /^-[LRDiIoJFEbcmOQSWw]$/.test(t);
      out.ignored.push(takesValue && tokens[i + 1] ? `${t} ${tokens[++i]}` : t);
      continue;
    }
    if (out.host === undefined) {
      const m = t.match(/^(?:([^@\s]+)@)?([^@\s:]+)$/);
      if (m) {
        if (m[1]) out.user = m[1];
        out.host = m[2];
        continue;
      }
    }
    out.ignored.push(t);
  }
  return out;
}
