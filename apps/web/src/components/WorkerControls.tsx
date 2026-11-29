"use client";
import { OctagonX, Play, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CapabilitiesSchema, type Capabilities } from "@/lib/contracts";

/**
 * Operator-only worker status + emergency stop. Shows only what the worker reports;
 * when it cannot be reached the buttons are disabled with the reason.
 */
export function WorkerControls() {
  const [cap, setCap] = useState<Capabilities | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/live/v1/capabilities", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail ?? j.error ?? `HTTP ${r.status}`);
      setCap(CapabilitiesSchema.parse(j));
      setErr(null);
    } catch (e) {
      setCap(null);
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // Initial status read; setState happens after the awaited fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const act = async (path: "disable" | "enable") => {
    setBusy(true);
    try {
      const r = await fetch(`/api/live/v1/admin/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(path === "disable" ? { reason: "emergency stop from the operator panel" } : {}),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.detail ?? j.error ?? `HTTP ${r.status}`);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const unreachable = !cap;
  return (
    <div className="mt-4 rounded-lg border border-line p-4 text-sm" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display">Worker controls</h3>
        <button className="btn-ghost" onClick={() => void load()} disabled={busy}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {cap ? (
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
          <dt className="text-muted">State</dt>
          <dd className={cap.disabled ? "text-accent" : "text-sage"}>{cap.disabled ? `Stopped — ${cap.disabledReason ?? "disabled"}` : "Accepting jobs"}</dd>
          <dt className="text-muted">GPU</dt>
          <dd>{cap.gpu ?? "none reported"}</dd>
          <dt className="text-muted">Spent (logged)</dt>
          <dd>
            ${cap.spentUsd.toFixed(2)} of ${cap.budgetUsd.toFixed(2)}
          </dd>
          <dt className="text-muted">Jobs, last hour</dt>
          <dd>{cap.limits ? `${cap.limits.jobsLastHour} / ${cap.limits.maxJobsPerHour}` : "not reported"}</dd>
          <dt className="text-muted">Timeout</dt>
          <dd>{cap.limits ? `${cap.limits.jobTimeoutS}s per job` : "not reported"}</dd>
          <dt className="text-muted">Concurrency</dt>
          <dd>{cap.limits ? cap.limits.maxConcurrent : "not reported"}</dd>
        </dl>
      ) : (
        <p className="mt-2 text-muted">Worker status unavailable{err ? `: ${err}` : "…"}</p>
      )}
      {cap && err && <p className="mt-2 text-accent">{err}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className="btn-primary"
          onClick={() => void act("disable")}
          disabled={busy || unreachable || cap?.disabled}
          title={unreachable ? "Worker unreachable — stop the instance in the Vast.ai console instead" : cap?.disabled ? "Already stopped" : "Refuse every new job immediately"}
        >
          <OctagonX size={14} /> Emergency stop
        </button>
        <button
          className="btn-ghost"
          onClick={() => void act("enable")}
          disabled={busy || unreachable || !cap?.disabled}
          title={unreachable ? "Worker unreachable" : !cap?.disabled ? "Worker is already accepting jobs" : "Accept jobs again"}
        >
          <Play size={14} /> Resume jobs
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">Emergency stop refuses new jobs; it does not stop billing. Destroy or stop the instance in the Vast.ai console to stop paying.</p>
    </div>
  );
}
