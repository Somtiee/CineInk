/**
 * LIVE proxy → Vast.ai worker. The worker token never reaches the browser.
 * Requests must carry the operator cookie set by /api/operator (OPERATOR_KEY).
 * With no GPU_WORKER_URL configured, returns 503 — there is no public GPU access.
 * Job paths also pass the proxy kill switch and rate limit (lib/liveGuard.ts);
 * the worker enforces its own limits, timeouts and emergency stop as well.
 */
import { NextRequest, NextResponse } from "next/server";
import { ADMIN_PATHS, JOB_PATHS, maxPerMinute, proxyDisabled, SlidingWindow, STATUS_PATHS } from "@/lib/liveGuard";
import { isOperator } from "@/lib/operator";

const ASSET = /^assets\/[\w.-]+$/;
const limiter = new SlidingWindow(maxPerMinute());

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const sub = path.join("/");
  const worker = process.env.GPU_WORKER_URL;
  const token = process.env.GPU_WORKER_TOKEN;
  if (!worker || !token) return NextResponse.json({ error: "live_disabled", detail: "No GPU worker configured." }, { status: 503 });
  if (!(await isOperator(req))) return NextResponse.json({ error: "unauthorized", detail: "Operator key required for live GPU." }, { status: 401 });

  const isJob = JOB_PATHS.test(sub);
  const isAdmin = ADMIN_PATHS.test(sub);
  if (!isJob && !isAdmin && !STATUS_PATHS.test(sub) && !ASSET.test(sub)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if ((isJob || isAdmin) && req.method !== "POST") return NextResponse.json({ error: "method_not_allowed" }, { status: 405 });
  if (isJob && proxyDisabled()) return NextResponse.json({ error: "disabled", detail: "CINEINK_LIVE_DISABLED=1 on this deployment." }, { status: 503 });
  if (isJob && !limiter.take())
    return NextResponse.json(
      { error: "rate_limited", detail: `More than ${maxPerMinute()} live jobs in a minute.` },
      { status: 429, headers: { "retry-after": String(limiter.retryAfterSec()) } },
    );

  const body = req.method === "POST" ? await req.text() : undefined;
  if (body && body.length > 2_000_000) return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  const r = await fetch(`${worker.replace(/\/$/, "")}/${sub}`, {
    method: req.method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body,
    signal: AbortSignal.timeout(isAdmin ? 15_000 : 280_000),
  }).catch((e: Error) => e);
  if (r instanceof Error) return NextResponse.json({ error: "worker_unreachable", detail: r.message }, { status: 502 });
  return new NextResponse(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json" } });
}

export const GET = forward;
export const POST = forward;
export const maxDuration = 300;
