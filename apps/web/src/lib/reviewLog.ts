/**
 * Accepted / rejected review log (Prompt 6 benchmark tracking). One CSV row per
 * reviewed render job, built only from what the queue actually recorded.
 */
import type { RenderJob } from "./contracts";

export const REVIEW_LOG_COLUMNS = [
  "jobId", "target", "take", "decision", "seed", "width", "height", "steps", "guidance", "ipAdapterScale",
  "provider", "source", "model", "gpu", "workerSeconds", "estCostUsd", "failedGates", "notes", "updatedAt",
] as const;

const DECIDED = new Set(["approved", "rejected", "failed"]);

function cell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reviewLogRows(jobs: RenderJob[]): Record<(typeof REVIEW_LOG_COLUMNS)[number], unknown>[] {
  return jobs
    .filter((j) => DECIDED.has(j.status))
    .map((j) => {
      const p = j.result?.provenance;
      const t = j.target;
      return {
        jobId: j.id,
        target: t.kind === "panel" ? `panel:${t.panelId}` : `ref:${t.characterId}:${t.refKind}:${t.label}`,
        take: j.take,
        decision: j.status === "approved" ? "accepted" : j.status,
        seed: j.request.seed,
        width: j.request.width,
        height: j.request.height,
        steps: j.request.steps,
        guidance: j.request.guidance,
        ipAdapterScale: j.request.ipAdapterScale,
        provider: p?.provider ?? "",
        source: p?.source ?? "",
        model: p?.model ?? "",
        gpu: p?.gpu ?? "",
        workerSeconds: p?.seconds ?? "",
        estCostUsd: p?.estCostUsd ?? "",
        failedGates: j.gates.filter((g) => g.status === "fail").map((g) => g.id).join(" "),
        notes: [j.error, ...j.gates.map((g) => g.note)].filter(Boolean).join(" | "),
        updatedAt: j.updatedAt,
      };
    });
}

export function reviewLogCSV(jobs: RenderJob[]): string {
  const rows = reviewLogRows(jobs);
  return [REVIEW_LOG_COLUMNS.join(","), ...rows.map((r) => REVIEW_LOG_COLUMNS.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}
