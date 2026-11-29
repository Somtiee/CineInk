/** Operator sign-in for LIVE mode: POST {key} → httpOnly cookie. DELETE signs out. */
import { NextRequest, NextResponse } from "next/server";
import { OPERATOR_COOKIE, isOperator, operatorToken } from "@/lib/operator";

export async function GET(req: NextRequest) {
  return NextResponse.json({ operator: await isOperator(req), liveConfigured: Boolean(process.env.GPU_WORKER_URL && (await operatorToken())) });
}

export async function POST(req: NextRequest) {
  const expected = await operatorToken();
  if (!expected) return NextResponse.json({ error: "live_disabled" }, { status: 503 });
  const { key } = (await req.json().catch(() => ({}))) as { key?: string };
  if (typeof key !== "string" || key !== process.env.OPERATOR_KEY) {
    await new Promise((r) => setTimeout(r, 600)); // slow brute force
    return NextResponse.json({ error: "invalid_key" }, { status: 401 });
  }
  const res = NextResponse.json({ operator: true });
  res.cookies.set(OPERATOR_COOKIE, expected, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 60 * 60 * 6 });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ operator: false });
  res.cookies.delete(OPERATOR_COOKIE);
  return res;
}
