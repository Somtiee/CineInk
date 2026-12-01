/**
 * Browser client for the CINEINK Connect companion (services/connect), which runs on the user's own
 * computer at http://127.0.0.1:7865. The session token is kept in memory only (never localStorage,
 * sessionStorage, IndexedDB or cookies) and is sent only to that loopback address.
 */
import { z } from "zod";

export const COMPANION_URL = (process.env.NEXT_PUBLIC_CONNECT_URL ?? "http://127.0.0.1:7865").replace(/\/$/, "");

export const FeatureSchema = z.object({
  id: z.string(),
  label: z.string(),
  summary: z.string(),
  capability: z.string(),
  status: z.enum(["ready", "mock", "not_enabled", "no_cuda", "insufficient_vram", "batch_only", "unavailable"]),
  reason: z.string().nullable().optional(),
  vramGb: z.number(),
  available: z.boolean(),
  warnings: z.array(z.string()).default([]),
  hardwareOk: z.boolean().nullable().optional(),
});
export type Feature = z.infer<typeof FeatureSchema>;

export const GpuSchema = z.object({
  index: z.number().optional(),
  name: z.string(),
  memoryTotalMb: z.number().nullable().optional(),
  memoryUsedMb: z.number().nullable().optional(),
  utilizationPct: z.number().nullable().optional(),
});
export const SystemSchema = z
  .object({
    workerVersion: z.string(),
    providers: z.record(z.string(), z.string()),
    gpus: z.array(GpuSchema),
    driverVersion: z.string().nullable().optional(),
    driverCudaVersion: z.string().nullable().optional(),
    torchVersion: z.string().nullable().optional(),
    torchCuda: z.string().nullable().optional(),
    cudaAvailable: z.boolean(),
    diskFreeGb: z.number().nullable().optional(),
    diskTotalGb: z.number().nullable().optional(),
    weights: z.record(z.string(), z.boolean().nullable()).default({}),
    ffmpeg: z.boolean().optional(),
    jobs: z.object({ running: z.number(), lastHour: z.number(), maxConcurrent: z.number() }).optional(),
  })
  .passthrough();
export type WorkerSystem = z.infer<typeof SystemSchema>;

export const ConnectionSchema = z.object({
  kind: z.enum(["local-managed", "local-attach", "vast", "custom", "direct"]),
  label: z.string(),
  state: z.enum(["verifying", "connected", "interrupted"]),
  host: z.string().nullable().optional(),
  startedAt: z.string(),
  verifiedAt: z.string().nullable(),
  durationS: z.number(),
  idleS: z.number(),
  error: z.object({ error: z.string(), detail: z.string() }).nullable().optional(),
});
export type ConnectionInfo = z.infer<typeof ConnectionSchema>;

export const ConnectedSchema = z.object({
  connection: ConnectionSchema,
  capabilities: z.record(z.string(), z.unknown()).nullable(),
  system: SystemSchema.nullable(),
  features: z.array(FeatureSchema),
  billingNote: z.string().nullable().optional(),
});
export type Connected = z.infer<typeof ConnectedSchema>;

export const SessionInfoSchema = z.object({
  id: z.string(),
  expiresAt: z.string(),
  maxJobs: z.number(),
  jobsUsed: z.number(),
  budgetUsd: z.number().nullable(),
  hourlyUsd: z.number().nullable(),
  estimatedSpendUsd: z.number().nullable(),
  estimateNote: z.string(),
  completed: z.number(),
  failed: z.number(),
  cancelled: z.number(),
  active: z.number(),
});
export type SessionInfo = z.infer<typeof SessionInfoSchema>;

export const StatusSchema = z.object({
  companion: z.object({ version: z.string(), workerManaged: z.boolean() }),
  session: SessionInfoSchema,
  connection: ConnectionSchema.nullable(),
  billingNote: z.string().nullable().optional(),
});
export type CompanionStatus = z.infer<typeof StatusSchema>;

export const JobSchema = z.object({
  id: z.string(),
  kind: z.string(),
  status: z.string(),
  startedAt: z.string(),
  seconds: z.number().nullable(),
  httpStatus: z.number().nullable(),
  error: z.string().nullable(),
  gpu: z.string().nullable(),
  model: z.string().nullable(),
  provider: z.string().nullable(),
});
export type JobInfo = z.infer<typeof JobSchema>;

export const ScanSchema = z.object({
  host: z.string(),
  port: z.number(),
  keys: z.array(z.object({ type: z.string(), fingerprint: z.string() })),
  known: z.enum(["match", "unknown", "mismatch"]),
  howToVerify: z.string(),
});
export type HostScan = z.infer<typeof ScanSchema>;

export const DoctorSchema = z
  .object({
    checks: z.array(z.object({ id: z.string(), ok: z.boolean().nullable(), detail: z.string() })),
  })
  .passthrough();

/** Error codes the UI explains (docs/GPU_CONNECT_TROUBLESHOOTING.md). */
export const ERROR_HELP: Record<string, { title: string; fix: string }> = {
  companion_missing: { title: "CINEINK Connect isn’t running", fix: "Start the companion on this computer (python -m cineink_connect) and try again. It listens on 127.0.0.1:7865 only." },
  permission_denied: { title: "The browser blocked local network access", fix: "Allow this site to access devices on your local network (site settings → Local network access), then retry. Or use the locally hosted Studio." },
  pairing_failed: { title: "Wrong pairing code", fix: "Type the 8-character code shown in the CINEINK Connect window." },
  pairing_expired: { title: "Pairing code expired", fix: "Codes last 5 minutes and work once. Use the new code in the CINEINK Connect window." },
  session_expired: { title: "Pairing expired", fix: "Pairings end after 30 minutes idle, 4 hours total, or when the companion restarts. Pair again." },
  auth_required: { title: "Not paired", fix: "Pair this tab with the code from the CINEINK Connect window." },
  auth_failed: { title: "The worker rejected its token", fix: "Copy CINEINK_WORKER_TOKEN exactly from the worker's services/gpu/.env." },
  origin_not_allowed: { title: "This site isn’t on the companion's allowlist", fix: "Restart the companion with --allow-origin set to this exact site address." },
  origin_mismatch: { title: "Paired from a different site", fix: "Pair again from this tab." },
  host_key_unknown: { title: "Host not verified yet", fix: "Compare the fingerprint with the one shown on the instance, then trust it." },
  host_key_mismatch: { title: "Host key changed: connection stopped", fix: "The server presented a different key from the one you trusted. Don't continue unless you know the instance was replaced; then verify the new key on the instance itself." },
  ssh_auth_failed: { title: "SSH login refused", fix: "Check the user (Vast: root) and that your public key is on the instance. Your private key never leaves this computer." },
  ssh_unavailable: { title: "OpenSSH isn’t installed", fix: "Install the OpenSSH client (Windows: Settings → Optional features)." },
  network_failure: { title: "Can’t reach the server", fix: "Check the address and port and that the instance is running in your provider's console." },
  worker_missing: { title: "No CINEINK worker answering", fix: "Install and start the worker on that machine (docs/GPU_CONNECT.md, “Worker”)." },
  connection_interrupted: { title: "Connection interrupted", fix: "The tunnel or worker stopped. Your project is safe; reconnect when the instance is back." },
  not_connected: { title: "No GPU connected", fix: "Connect a GPU in GPU Connect, or keep working without one." },
  invalid_config: { title: "Check the connection details", fix: "One of the fields isn't valid." },
  session_limit: { title: "Session generation limit reached", fix: "Raise the limit in GPU Connect → Usage, or pair again." },
  budget_reached: { title: "Your estimated budget is reached", fix: "This is CineInk's estimate, not a provider cap. Raise it, or stop your instance in the provider console." },
  timeout: { title: "The worker took too long", fix: "Try fewer steps or a smaller size, or check the worker's load." },
  already_connected: { title: "Already connected", fix: "Disconnect first." },
  confirmation_required: { title: "Confirmation needed", fix: "Tick the confirmation box." },
  worker_unreachable: { title: "Can’t reach your worker", fix: "The address changes every time start_direct.sh starts: use the newest Connect link, and check the instance is running in the Vast console." },
  invalid_link: { title: "That Connect link isn’t valid", fix: "Copy the whole link printed by start_direct.sh (it starts with https://cineink.vercel.app/connect#worker=)." },
};

export class ConnectError extends Error {
  constructor(
    public readonly code: string,
    public readonly detail: string,
    public readonly status = 0,
  ) {
    super(detail);
    this.name = "ConnectError";
  }
  get help() {
    return ERROR_HELP[this.code];
  }
}

export type LnaState = "granted" | "denied" | "prompt" | "unsupported";

/** Chrome's Local Network Access permission (if the browser exposes it). We never try to bypass it. */
export async function localNetworkPermission(): Promise<LnaState> {
  const perms = typeof navigator !== "undefined" ? navigator.permissions : undefined;
  if (!perms?.query) return "unsupported";
  for (const name of ["local-network-access", "loopback-network"]) {
    try {
      const s = await perms.query({ name } as unknown as PermissionDescriptor);
      return s.state as LnaState;
    } catch {
      /* not supported under this name */
    }
  }
  return "unsupported";
}

export interface ConnectClientOptions {
  base?: string;
  fetchImpl?: typeof fetch;
  getToken: () => string | null;
  permission?: () => Promise<LnaState>;
}

export function createConnectClient({ base = COMPANION_URL, fetchImpl, getToken, permission = localNetworkPermission }: ConnectClientOptions) {
  const doFetch: typeof fetch = (...a) => (fetchImpl ?? fetch)(...a);

  async function raw(path: string, init: { method?: string; body?: unknown; auth?: boolean; timeoutMs?: number } = {}): Promise<Response> {
    const headers: Record<string, string> = {};
    if (init.body !== undefined) headers["content-type"] = "application/json";
    if (init.auth !== false) {
      const t = getToken();
      if (!t) throw new ConnectError("auth_required", ERROR_HELP.auth_required.fix, 401);
      headers.authorization = `Bearer ${t}`;
    }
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
      if ((e as Error).name === "TimeoutError") throw new ConnectError("timeout", "CINEINK Connect did not answer in time.");
      const p = await permission().catch(() => "unsupported" as const);
      if (p === "denied") throw new ConnectError("permission_denied", ERROR_HELP.permission_denied.fix);
      throw new ConnectError("companion_missing", ERROR_HELP.companion_missing.fix);
    }
    if (!r.ok) {
      const j = (await r.json().catch(() => ({}))) as { error?: string; detail?: string | unknown };
      const code = typeof j.error === "string" ? j.error : `http_${r.status}`;
      const detail = typeof j.detail === "string" ? j.detail : (ERROR_HELP[code]?.fix ?? `${r.status} ${r.statusText}`);
      throw new ConnectError(code, detail, r.status);
    }
    return r;
  }
  async function json<T>(path: string, schema: z.ZodType<T>, init?: Parameters<typeof raw>[1]): Promise<T> {
    return schema.parse(await (await raw(path, init)).json());
  }

  return {
    base,
    health: () => json("/health", z.object({ service: z.literal("cineink-connect"), version: z.string() }), { auth: false, timeoutMs: 4000 }),
    pair: (code: string) => json("/v1/pair", z.object({ token: z.string(), sessionId: z.string(), expiresAt: z.string() }), { body: { code }, auth: false }),
    unpair: () => raw("/v1/session", { method: "DELETE" }).then(() => undefined),
    status: () => json("/v1/status", StatusSchema),
    doctor: () => json("/v1/doctor", DoctorSchema, { timeoutMs: 90_000 }),
    connectLocal: (body: { mode: "managed" } | { mode: "attach"; port: number; workerToken: string }) => json("/v1/connect/local", ConnectedSchema, { body, timeoutMs: 150_000 }),
    scan: (host: string, port: number) => json("/v1/ssh/scan", ScanSchema, { body: { host, port }, timeoutMs: 30_000 }),
    trust: (host: string, port: number, fingerprint: string) => json("/v1/ssh/trust", z.object({ trusted: z.boolean() }), { body: { host, port, fingerprint, confirmed: true }, timeoutMs: 30_000 }),
    connectSsh: (body: { provider: "vast" | "custom"; host: string; port: number; user: string; identityFile?: string; remotePort: number; workerToken: string }) =>
      json("/v1/connect/ssh", ConnectedSchema, { body: { ...body, confirmed: true }, timeoutMs: 60_000 }),
    disconnect: () => json("/v1/disconnect", z.object({ disconnected: z.boolean(), cancelledRunningJob: z.boolean().optional(), billingNote: z.string().nullable().optional() }), { body: {} }),
    capabilities: () => json("/v1/capabilities", ConnectedSchema),
    telemetry: () => json("/v1/telemetry", z.object({ connection: ConnectionSchema, system: SystemSchema.nullable(), features: z.array(FeatureSchema), measuredAt: z.string() })),
    history: () => json("/v1/history", z.object({ jobs: z.array(JobSchema) })),
    setLimits: (body: { maxJobs?: number | null; budgetUsd?: number | null; hourlyUsd?: number | null }) => json("/v1/session/limits", SessionInfoSchema, { body }),
    cancel: () => json("/v1/jobs/cancel", z.object({ cancelling: z.boolean(), running: z.number() }), { body: {} }),
    /** Worker job through the companion's allowlisted proxy. */
    raw,
  };
}
export type ConnectClient = ReturnType<typeof createConnectClient>;
