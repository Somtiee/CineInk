"use client";
import { Activity, Clock, Cpu, HardDrive, Loader2, RefreshCw, Square, TriangleAlert, Unplug } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ConnectError, type JobInfo } from "@/lib/connect/client";
import { activeClient, useConnect } from "@/lib/connect/store";
import { useRenderQueue } from "@/lib/renderQueue";
import { FeatureList } from "./FeatureList";
import { DOCS, DocLink, ErrorCallout, StatusDot } from "./parts";

const IDLE_WARN_S = 10 * 60;

function dur(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : m ? `${m} min ${Math.floor(s % 60)} s` : `${Math.floor(s)} s`;
}
const gb = (mb: number | null | undefined) => (mb == null ? null : (mb / 1024).toFixed(1));

function Stat({ label, value, sub, icon }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <dt className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
        {icon}
        {label}
      </dt>
      <dd className="font-display text-2xl leading-tight">{value ?? <span className="text-base text-muted">not reported</span>}</dd>
      {sub && <dd className="text-xs text-muted">{sub}</dd>}
    </div>
  );
}

export function GpuDashboard({ onReconnect }: { onReconnect: () => void }) {
  const connected = useConnect((s) => s.connected);
  const status = useConnect((s) => s.status);
  const storeErr = useConnect((s) => s.error);
  const via = useConnect((s) => s.via);
  const [history, setHistory] = useState<JobInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ code: string; detail: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [measuredAt, setMeasuredAt] = useState<string | null>(null);
  const queue = useRenderQueue((s) => s.jobs);
  const queued = queue.filter((j) => j.status === "queued").length;
  const running = queue.filter((j) => j.status === "running").length;

  const poll = useCallback(async () => {
    const st = useConnect.getState();
    await st.refresh();
    await st.refreshTelemetry();
    setMeasuredAt(new Date().toLocaleTimeString());
    activeClient()
      .history()
      .then((h) => setHistory(h.jobs))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    // Initial read, then every 10 s while the tab is visible (a few ms of work on the worker).
    const first = setTimeout(poll, 0);
    const t = setInterval(() => document.visibilityState === "visible" && poll(), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll]);

  async function act(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ConnectError ? { code: e.code, detail: e.detail } : { code: "error", detail: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  if (!connected) return null;
  const c = connected.connection;
  const sys = connected.system;
  const g = sys?.gpus ?? [];
  const g0 = g[0];
  const cloud = c.kind === "vast" || c.kind === "custom" || c.kind === "direct";
  const sess = status?.session;
  const tone = c.state === "connected" ? "ok" : c.state === "interrupted" ? "bad" : "warn";

  return (
    <div className="flex flex-col gap-6">
      <section className="card flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm">
            <StatusDot tone={tone} />
            <span className="font-semibold capitalize">{c.state === "connected" ? "Connected · verified" : c.state}</span>
            <span className="text-muted">· {c.label}</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            Connected for {dur(c.durationS)} · idle {dur(c.idleS)} · last authenticated check {c.verifiedAt ? new Date(c.verifiedAt).toLocaleTimeString() : "—"}
            {measuredAt ? ` · telemetry read ${measuredAt}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost min-h-9 px-4" onClick={() => act("refresh", poll)} disabled={!!busy}>
            {busy === "refresh" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh
          </button>
          <button
            className="btn-ghost min-h-9 px-4"
            disabled={!!busy || c.state !== "connected"}
            title={c.state !== "connected" ? "Not connected" : "Stops the running job at its next step (SDXL: next denoising step)"}
            onClick={() =>
              act("cancel", async () => {
                const r = await activeClient().cancel();
                setNote(r.cancelling ? "Cancelling the running job." : "No job was running.");
              })
            }
          >
            <Square size={13} /> Cancel running job
          </button>
          <button
            className="btn-primary min-h-9 px-4"
            disabled={!!busy}
            onClick={() =>
              act("disconnect", async () => {
                await useConnect.getState().disconnect();
              })
            }
          >
            {busy === "disconnect" ? <Loader2 size={14} className="animate-spin" /> : <Unplug size={14} />} Disconnect
          </button>
        </div>
      </section>

      {c.state === "interrupted" && (
        <div className="flex flex-col gap-2">
          <ErrorCallout error={c.error ? { code: c.error.error, detail: c.error.detail } : { code: "connection_interrupted", detail: "The connection to the worker was lost." }} />
          <button className="btn-ghost self-start" onClick={() => act("reconnect", async () => (await useConnect.getState().disconnect(), onReconnect()))}>
            Reconnect
          </button>
        </div>
      )}

      {cloud && (
        <aside className="flex gap-3 rounded-lg border border-gold/50 bg-gold-fill/10 p-4 text-sm">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-gold" />
          <div>
            <p className="font-semibold">You are paying for this GPU, not CineInk.</p>
            <p className="mt-1 text-muted">
              {connected.billingNote} Manage it in the <DocLink href={DOCS.vastConsole}>Vast.ai console</DocLink> · <DocLink href={DOCS.vastDocs}>Vast.ai docs</DocLink>.
            </p>
            {c.idleS > IDLE_WARN_S && (
              <p className="mt-2 font-semibold text-accent">
                Idle for {dur(c.idleS)}. If you are finished, stop the instance in your provider console: it keeps billing while idle.
              </p>
            )}
          </div>
        </aside>
      )}
      {note && (
        <p role="status" className="rounded-lg bg-raised p-3 text-sm">
          {note}
        </p>
      )}
      <ErrorCallout error={err ?? storeErr} onDismiss={() => (setErr(null), useConnect.getState().clearError())} />

      <section aria-labelledby="hw">
        <h2 id="hw" className="font-display text-2xl">
          Hardware
        </h2>
        <p className="mt-1 text-xs text-muted">Read from the worker (nvidia-smi, PyTorch, the OS). Blank values were not reported; nothing is estimated.</p>
        <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          <Stat icon={<Cpu size={12} />} label="GPU" value={g0?.name ?? null} sub={g.length ? `${g.length} GPU${g.length > 1 ? "s" : ""} visible` : "no NVIDIA GPU reported"} />
          <Stat
            label="VRAM"
            value={g0?.memoryTotalMb != null ? `${gb(g0.memoryUsedMb) ?? "?"} / ${gb(g0.memoryTotalMb)} GB` : null}
            sub={
              g0?.memoryTotalMb != null && g0.memoryUsedMb != null ? (
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-raised">
                  <span className="block h-full bg-gold-fill" style={{ width: `${Math.min(100, (g0.memoryUsedMb / g0.memoryTotalMb) * 100).toFixed(1)}%` }} />
                </span>
              ) : undefined
            }
          />
          <Stat icon={<Activity size={12} />} label="GPU utilization" value={g0?.utilizationPct != null ? `${g0.utilizationPct}%` : null} />
          <Stat label="Driver · CUDA" value={sys?.driverVersion ?? null} sub={sys?.driverCudaVersion ? `driver supports CUDA ${sys.driverCudaVersion}` : undefined} />
          <Stat label="PyTorch" value={sys?.torchVersion ?? null} sub={sys ? (sys.cudaAvailable ? `CUDA ${sys.torchCuda} · GPU visible` : "CUDA not visible to PyTorch") : undefined} />
          <Stat label="Worker" value={sys?.workerVersion ? `v${sys.workerVersion}` : null} sub={sys ? Object.entries(sys.providers).map(([k, v]) => `${k}: ${v}`).join(" · ") : undefined} />
          <Stat icon={<HardDrive size={12} />} label="Storage free" value={sys?.diskFreeGb != null ? `${sys.diskFreeGb} GB` : null} sub={sys?.diskTotalGb != null ? `of ${sys.diskTotalGb} GB on the worker` : undefined} />
          <Stat icon={<Clock size={12} />} label="Session" value={dur(c.durationS)} sub="time connected (not your provider's rental time)" />
        </dl>
      </section>

      <section aria-labelledby="models" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <h2 id="models" className="font-display text-2xl">
            What your GPU can run
          </h2>
          <div className="mt-3">
            <FeatureList features={connected.features} />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="card p-4">
            <h3 className="font-semibold">Model weights on the worker</h3>
            <ul className="mt-2 flex flex-col gap-1.5 text-xs">
              {Object.entries(sys?.weights ?? {}).map(([repo, ok]) => (
                <li key={repo} className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono">{repo}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <StatusDot tone={ok === true ? "ok" : ok === false ? "warn" : "idle"} /> {ok === true ? "cached" : ok === false ? "downloads on first use" : "unknown"}
                  </span>
                </li>
              ))}
              {!sys && <li className="text-muted">The worker did not report weights.</li>}
            </ul>
          </div>
          <UsageCard queued={queued} running={running} workerRunning={sys?.jobs?.running ?? null} />
        </div>
      </section>

      <section aria-labelledby="hist">
        <h2 id="hist" className="font-display text-2xl">
          Generation history
        </h2>
        <p className="mt-1 text-xs text-muted">
          This tab&apos;s jobs on your worker{sess ? ` · ${sess.completed} completed · ${sess.failed} failed · ${sess.cancelled} cancelled · ${sess.active} active` : ""}.
        </p>
        {history.length === 0 ? (
          <p className="card mt-3 p-4 text-sm text-muted">No jobs yet. Render a panel in the Studio and it appears here.</p>
        ) : (
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="border-b border-line font-mono uppercase tracking-wider text-muted">
                <tr>
                  {["Started", "Kind", "Status", "Seconds", "GPU", "Model"].map((h) => (
                    <th key={h} className="px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((j) => (
                  <tr key={j.id} className="border-b border-line/60 last:border-0">
                    <td className="px-3 py-2 font-mono">{new Date(j.startedAt).toLocaleTimeString()}</td>
                    <td className="px-3 py-2">{j.kind}</td>
                    <td className={`px-3 py-2 ${j.status === "ok" ? "text-sage" : j.status === "running" ? "text-gold" : "text-accent"}`} title={j.error ?? undefined}>
                      {j.status}
                    </td>
                    <td className="px-3 py-2 font-mono">{j.seconds?.toFixed(1) ?? "—"}</td>
                    <td className="px-3 py-2">{j.gpu ?? "—"}</td>
                    <td className="max-w-[260px] truncate px-3 py-2 font-mono" title={j.model ?? undefined}>
                      {j.model ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-muted">
        <button className="text-gold underline-offset-2 hover:underline" onClick={() => act("unpair", () => useConnect.getState().unpair())}>
          {via === "direct" ? "Forget this worker" : "Unpair this tab"}
        </button>{" "}
        {via === "direct"
          ? "removes the worker key from this tab. To retire the link everywhere, run stop_direct.sh on the instance."
          : "ends this browser session's access to CINEINK Connect. To end every session, stop the companion (Ctrl+C)."}
      </p>
    </div>
  );
}

function UsageCard({ queued, running, workerRunning }: { queued: number; running: number; workerRunning: number | null }) {
  const sess = useConnect((s) => s.status?.session);
  const [form, setForm] = useState<{ maxJobs: string; hourlyUsd: string; budgetUsd: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const f = form ?? { maxJobs: String(sess?.maxJobs ?? 200), hourlyUsd: sess?.hourlyUsd?.toString() ?? "", budgetUsd: sess?.budgetUsd?.toString() ?? "" };
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  return (
    <form
      className="card flex flex-col gap-3 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await activeClient().setLimits({ maxJobs: num(f.maxJobs), hourlyUsd: num(f.hourlyUsd), budgetUsd: num(f.budgetUsd) });
          await useConnect.getState().refresh();
          setForm(null);
          setMsg("Saved for this session.");
        } catch (err) {
          setMsg(err instanceof ConnectError ? err.detail : (err as Error).message);
        }
      }}
    >
      <h3 className="font-semibold">Usage & limits</h3>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <dt className="text-muted">Generations this session</dt>
        <dd className="text-right font-mono">
          {sess ? `${sess.jobsUsed} / ${sess.maxJobs}` : "—"}
        </dd>
        <dt className="text-muted">Studio queue (waiting · running)</dt>
        <dd className="text-right font-mono">
          {queued} · {running}
        </dd>
        <dt className="text-muted">Running on the worker</dt>
        <dd className="text-right font-mono">{workerRunning ?? "—"}</dd>
        <dt className="text-muted">Estimated spend</dt>
        <dd className="text-right font-mono">{sess?.estimatedSpendUsd != null ? `≈ $${sess.estimatedSpendUsd.toFixed(2)}` : "enter $/h"}</dd>
      </dl>
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["maxJobs", "Max jobs"],
            ["hourlyUsd", "Your $/h"],
            ["budgetUsd", "Budget $"],
          ] as const
        ).map(([k, l]) => (
          <div key={k}>
            <label className="label" htmlFor={`lim-${k}`}>
              {l}
            </label>
            <input id={`lim-${k}`} className="field px-2 font-mono" inputMode="decimal" value={f[k]} onChange={(e) => setForm({ ...f, [k]: e.target.value })} />
          </div>
        ))}
      </div>
      <p className="text-[11px] text-muted">
        {sess?.estimateNote ?? "Estimate = your $/hour × time connected."} Copy $/h from your provider console. When the estimate reaches your budget, CineInk stops sending new jobs, but your provider keeps billing until you stop the
        instance.
      </p>
      <button className="btn-ghost min-h-9 self-start px-4">Save limits</button>
      {msg && <p className="text-xs text-gold">{msg}</p>}
    </form>
  );
}
