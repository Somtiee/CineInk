/**
 * GPU Connect "Direct HTTPS": the browser talks straight to the user's own worker at an HTTPS address
 * (e.g. a Cloudflare quick tunnel started by services/gpu/scripts/start_direct.sh). No companion, no
 * localhost access, no CineInk server in between.
 *
 * The worker key lives only in this module's memory and is sent only to that worker. Per-tab limits
 * (max jobs, estimated budget) are enforced here; the worker's own budget guard, rate limit,
 * concurrency, timeout and kill switch still apply on the GPU side.
 */
import { z } from "zod";
import { ConnectError, ConnectionSchema, SystemSchema, type CompanionStatus, type Connected, type JobInfo, type SessionInfo } from "./client";
import { negotiate } from "./features";

export const DIRECT_BILLING_NOTE =
  "Disconnecting CineInk does not stop or destroy your rented GPU. It keeps billing until you stop or destroy it in the Vast.ai console, and a stopped instance can still bill for storage.";

const JOB = /^\/v1\/(story\/direct|images\/render|consistency\/score|voice\/synthesize|motion\/render|assets\/upload)$/;
const KEY = /^[A-Za-z0-9_-]{32,128}$/;

/** https://host[:port] only (http only for localhost, for development). No path, query or credentials. */
export function normalizeWorkerUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return null;
  if (u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== "")) return null;
  return u.origin;
}

export function validKey(key: string): boolean {
  return KEY.test(key.trim());
}

/** `#worker=<url>&key=<key>` from the link printed by start_direct.sh. */
export function readWorkerFragment(hash: string): { worker: string; key: string } | null {
  if (!hash.startsWith("#")) return null;
  const p = new URLSearchParams(hash.slice(1));
  const worker = normalizeWorkerUrl(p.get("worker") ?? "");
  const key = (p.get("key") ?? "").trim();
  if (!worker || !validKey(key) || [...p.keys()].some((k) => k !== "worker" && k !== "key")) return null;
  return { worker, key };
}

export function createDirectBackend(workerUrl: string, key: string, fetchImpl?: typeof fetch) {
  const base = workerUrl;
  const doFetch: typeof fetch = (...a) => (fetchImpl ?? fetch)(...a);
  const started = Date.now();
  let lastActivity = Date.now();
  let verifiedAt: string | null = null;
  let state: "verifying" | "connected" | "interrupted" = "verifying";
  let lastError: { error: string; detail: string } | null = null;
  const jobs: JobInfo[] = [];
  const limits = { maxJobs: 200, budgetUsd: null as number | null, hourlyUsd: null as number | null };
  let connected: Connected | null = null;

  function toWorkerPath(path: string): string {
    if (path.startsWith("/v1/worker/")) return path.slice("/v1/worker".length);
    return path;
  }

  async function request(path: string, init: { method?: string; body?: unknown; auth?: boolean; timeoutMs?: number } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (init.auth !== false) headers.authorization = `Bearer ${key}`;
    let r: Response;
    try {
      r = await doFetch(`${base}${path}`, {
        method: init.method ?? (init.body === undefined ? "GET" : "POST"),
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
      });
    } catch (e) {
      if ((e as Error).name === "TimeoutError") throw new ConnectError("timeout", "The worker did not answer in time.");
      if (state === "connected") {
        state = "interrupted";
        lastError = { error: "connection_interrupted", detail: "The worker's HTTPS address stopped answering." };
        throw new ConnectError("connection_interrupted", "Lost the connection to your worker. Check the instance is running and that start_direct.sh is still up.");
      }
      throw new ConnectError("worker_unreachable", "Couldn't reach that worker address. It changes every time start_direct.sh starts: use the newest link, and check the instance is running.");
    }
    if (!r.ok) {
      const j = (await r.clone().json().catch(() => ({}))) as { error?: string; detail?: unknown };
      const code = r.status === 401 ? "auth_failed" : typeof j.error === "string" ? j.error : `http_${r.status}`;
      const detail = r.status === 401 ? "The worker rejected the key. Use the newest Connect link." : typeof j.detail === "string" ? j.detail : `${r.status} ${r.statusText}`;
      throw new ConnectError(code, detail, r.status);
    }
    return r;
  }

  function session(): SessionInfo {
    const est = limits.hourlyUsd === null ? null : Math.round(((limits.hourlyUsd * (Date.now() - started)) / 3_600_000) * 10_000) / 10_000;
    return {
      id: "direct",
      expiresAt: "",
      maxJobs: limits.maxJobs,
      jobsUsed: jobs.length,
      budgetUsd: limits.budgetUsd,
      hourlyUsd: limits.hourlyUsd,
      estimatedSpendUsd: est,
      estimateNote: "Estimate = your $/hour × time connected. Not a provider bill and not a spending cap.",
      completed: jobs.filter((j) => j.status === "ok").length,
      failed: jobs.filter((j) => j.status === "failed" || j.status === "timeout").length,
      cancelled: jobs.filter((j) => j.status === "cancelled").length,
      active: jobs.filter((j) => j.status === "running").length,
    };
  }

  function summary() {
    return ConnectionSchema.parse({
      kind: "direct",
      label: `Direct HTTPS · ${new URL(base).host}`,
      state,
      host: new URL(base).host,
      startedAt: new Date(started).toISOString(),
      verifiedAt,
      durationS: Math.round((Date.now() - started) / 1000),
      idleS: Math.round((Date.now() - lastActivity) / 1000),
      error: lastError,
    });
  }

  async function readSystem() {
    const r = await request("/v1/system", { timeoutMs: 15_000 }).catch((e) => {
      if (e instanceof ConnectError && e.status === 404) return null; // older worker: no telemetry
      throw e;
    });
    return r ? SystemSchema.parse(await r.json()) : null;
  }

  async function build(): Promise<Connected> {
    const caps = (await (await request("/v1/capabilities")).json()) as Record<string, unknown>;
    const system = await readSystem();
    const providers = (caps.providers as Record<string, string>) ?? {};
    connected = { connection: summary(), capabilities: caps, system, features: negotiate(providers, system), billingNote: DIRECT_BILLING_NOTE };
    return connected;
  }

  const backend = {
    kind: "direct" as const,
    base,
    /** Health (no key) must identify a CINEINK worker, then capabilities must succeed WITH the key. */
    async connect(): Promise<Connected> {
      const h = await request("/health", { auth: false, timeoutMs: 15_000 });
      const hj = (await h.json().catch(() => ({}))) as { service?: string };
      if (hj.service !== "cineink-gpu") throw new ConnectError("worker_missing", "That address answered, but it isn't a CINEINK worker.");
      state = "verifying";
      const c = await build();
      state = "connected";
      verifiedAt = new Date().toISOString();
      lastError = null;
      connected = { ...c, connection: summary() };
      return connected;
    },
    async raw(path: string, init: { method?: string; body?: unknown; auth?: boolean; timeoutMs?: number } = {}): Promise<Response> {
      const wp = toWorkerPath(path);
      if (!JOB.test(wp)) return request(wp, init);
      if (state !== "connected") throw new ConnectError("connection_interrupted", "The connection is interrupted. Reconnect in GPU Connect.", 409);
      if (jobs.length >= limits.maxJobs) throw new ConnectError("session_limit", `This tab's limit of ${limits.maxJobs} generations is reached. Raise it in GPU Connect.`, 429);
      const s = session();
      if (limits.budgetUsd !== null && s.estimatedSpendUsd !== null && s.estimatedSpendUsd >= limits.budgetUsd)
        throw new ConnectError("budget_reached", `Your estimated usage ($${s.estimatedSpendUsd.toFixed(2)}) reached the budget you set. This is CineInk's estimate, not a Vast.ai cap. ${DIRECT_BILLING_NOTE}`, 402);
      const job: JobInfo = { id: Math.random().toString(16).slice(2, 12), kind: wp.split("/")[2], status: "running", startedAt: new Date().toISOString(), seconds: null, httpStatus: null, error: null, gpu: null, model: null, provider: null };
      jobs.push(job);
      lastActivity = Date.now();
      const t0 = performance.now();
      try {
        const r = await request(wp, { ...init, timeoutMs: 300_000 });
        const j = (await r.clone().json().catch(() => null)) as { provenance?: { gpu?: string; model?: string; provider?: string } } | null;
        Object.assign(job, { status: "ok", httpStatus: r.status, gpu: j?.provenance?.gpu ?? null, model: j?.provenance?.model ?? null, provider: j?.provenance?.provider ?? null });
        return r;
      } catch (e) {
        const err = e as ConnectError;
        Object.assign(job, { status: err.code === "cancelled" ? "cancelled" : err.code === "timeout" ? "timeout" : "failed", httpStatus: err.status ?? null, error: `${err.code}: ${err.detail}`.slice(0, 240) });
        throw e;
      } finally {
        job.seconds = Math.round((performance.now() - t0) / 10) / 100;
        lastActivity = Date.now();
      }
    },
    async status(): Promise<CompanionStatus> {
      return { companion: { version: "direct", workerManaged: false }, session: session(), connection: summary(), billingNote: DIRECT_BILLING_NOTE };
    },
    async capabilities(): Promise<Connected> {
      return connected ? { ...connected, connection: summary() } : build();
    },
    async telemetry() {
      const system = await readSystem();
      if (state === "interrupted") {
        state = "connected";
        lastError = null;
      }
      const providers = ((connected?.capabilities?.providers as Record<string, string>) ?? {}) as Record<string, string>;
      const features = negotiate(providers, system);
      if (connected) connected = { ...connected, system, features };
      return { connection: summary(), system, features, measuredAt: new Date().toISOString() };
    },
    async history() {
      return { jobs: jobs.slice(-100) };
    },
    async setLimits(body: { maxJobs?: number | null; budgetUsd?: number | null; hourlyUsd?: number | null }): Promise<SessionInfo> {
      const check = (v: number | null | undefined, lo: number, hi: number, name: string) => {
        if (v === null || v === undefined) return null;
        if (!Number.isFinite(v) || v < lo || v > hi) throw new ConnectError("invalid_config", `${name} must be between ${lo} and ${hi}.`);
        return v;
      };
      limits.maxJobs = check(body.maxJobs, 1, 1000, "Max jobs") ?? limits.maxJobs;
      limits.budgetUsd = check(body.budgetUsd, 0.01, 10000, "Budget");
      limits.hourlyUsd = check(body.hourlyUsd, 0, 100, "$/hour");
      return session();
    },
    async cancel() {
      return z.object({ cancelling: z.boolean(), running: z.number() }).parse(await (await request("/v1/jobs/cancel", { body: {} })).json());
    },
    async disconnect() {
      if (state === "connected") await backend.cancel().catch(() => undefined);
      state = "interrupted";
      return { disconnected: true, cancelledRunningJob: false, billingNote: DIRECT_BILLING_NOTE };
    },
  };
  return backend;
}
export type DirectBackend = ReturnType<typeof createDirectBackend>;
