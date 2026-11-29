import type { NextRequest } from "next/server";

export const OPERATOR_COOKIE = "cineink_operator";

/** Constant-time compare via SHA-256 digests. */
async function digest(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Buffer.from(b).toString("hex");
}

export async function operatorToken(): Promise<string | null> {
  const key = process.env.OPERATOR_KEY;
  if (!key || key.length < 16) return null; // live mode disabled without a strong key
  return digest(`cineink-op:${key}`);
}

export async function isOperator(req: NextRequest): Promise<boolean> {
  const expected = await operatorToken();
  const got = req.cookies.get(OPERATOR_COOKIE)?.value;
  if (!expected || !got || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
