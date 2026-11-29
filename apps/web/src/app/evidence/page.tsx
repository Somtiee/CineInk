"use client";
import { useEffect, useMemo, useState } from "react";
import type { EvidenceEntry } from "@/lib/contracts";
import { getProvider } from "@/lib/providers";
import { useStudio } from "@/lib/store";
import { OperatorPanel } from "@/components/OperatorPanel";

export default function EvidencePage() {
  const mode = useStudio((s) => s.mode);
  const [result, setResult] = useState<{ mode: string; rows?: EvidenceEntry[]; err?: string } | null>(null);
  const current = result?.mode === mode ? result : null;
  const rows = current ? (current.rows ?? null) : null;
  const err = current?.err ?? null;

  useEffect(() => {
    getProvider(mode)
      .evidence()
      .then((r) => setResult({ mode, rows: r }))
      .catch((e) => setResult({ mode, err: (e as Error).message }));
  }, [mode]);

  const totals = useMemo(() => {
    if (!rows?.length) return null;
    const ok = rows.filter((r) => r.ok);
    // Active = inference work only. Model download/loading is logged as "warmup" and reported separately.
    const seconds = ok.filter((r) => r.kind !== "warmup").reduce((n, r) => n + r.seconds, 0);
    const warmupSeconds = ok.filter((r) => r.kind === "warmup").reduce((n, r) => n + r.seconds, 0);
    const cost = rows.reduce((n, r) => n + r.estCostUsd, 0);
    const byKind = ok.reduce<Record<string, number>>((m, r) => ((m[r.kind] = (m[r.kind] ?? 0) + 1), m), {});
    return { jobs: rows.length, ok: ok.length, seconds, warmupSeconds, cost, byKind, gpus: [...new Set(rows.map((r) => r.gpu).filter(Boolean))] };
  }, [rows]);

  return (
    <div className="container-cine py-12">
      <p className="eyebrow">Transparency</p>
      <h1 className="mt-2 font-display text-5xl">GPU Evidence</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Every job the Vast.ai worker runs is appended to its evidence log with model, GPU, wall-clock seconds and estimated cost (rented $/h × seconds).{" "}
        {mode === "demo" ? "In demo mode this page shows the log exported from real GPU sessions." : "Showing the live worker log."} Nothing here is estimated or invented: no log, no numbers.
      </p>

      {err && <p className="mt-6 text-sm text-accent">Could not load evidence: {err}</p>}
      {rows === null && !err && <p className="mt-6 text-sm text-muted">Loading…</p>}
      {rows?.length === 0 && (
        <div className="card mt-6 p-6 text-sm text-muted">
          <p className="font-semibold text-fg">No GPU runs logged yet.</p>
          <p className="mt-1">The first Vast.ai session hasn’t been exported to this deployment. Once it has, every job will be listed here.</p>
        </div>
      )}

      {totals && (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Jobs logged", `${totals.ok}/${totals.jobs} ok`],
              ["Active GPU time", `${(totals.seconds / 60).toFixed(1)} min`],
              ["Estimated spend", `$${totals.cost.toFixed(2)}`],
              ["GPUs", totals.gpus.join(", ") || "—"],
            ].map(([k, v]) => (
              <div key={k} className="card p-4">
                <dt className="text-xs uppercase tracking-wider text-muted">{k}</dt>
                <dd className="mt-1 font-display text-2xl">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-muted">
            By kind: {Object.entries(totals.byKind).map(([k, n]) => `${k} ${n}`).join(" · ")}. Active time excludes {(totals.warmupSeconds / 60).toFixed(1)} min of model
            download and loading (warm-up). The contest requires ≥ 1 active GPU-hour; Vast’s own billing records are the authority.
          </p>
          <div className="card mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr>
                  {["Started (UTC)", "Kind", "Model", "GPU", "Seconds", "Est. $", "OK"].map((h) => (
                    <th key={h} className="px-4 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows!.map((r) => (
                  <tr key={r.jobId}>
                    <td className="px-4 py-2 font-mono text-xs">{r.startedAt.replace("T", " ").slice(0, 19)}</td>
                    <td className="px-4 py-2">{r.kind}</td>
                    <td className="max-w-[240px] truncate px-4 py-2 text-xs" title={r.model ?? ""}>
                      {r.model ?? r.provider}
                    </td>
                    <td className="px-4 py-2 text-xs">{r.gpu ?? "—"}</td>
                    <td className="px-4 py-2 font-mono">{r.seconds.toFixed(1)}</td>
                    <td className="px-4 py-2 font-mono">{r.estCostUsd.toFixed(4)}</td>
                    <td className="px-4 py-2">{r.ok ? "✓" : <span title={r.note ?? ""}>✗</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <OperatorPanel />
    </div>
  );
}
