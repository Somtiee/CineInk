import type { Feature } from "@/lib/connect/client";
import { StatusDot } from "./parts";

const STATUS: Record<Feature["status"], { label: string; tone: "ok" | "warn" | "bad" | "idle" }> = {
  ready: { label: "Ready on your GPU", tone: "ok" },
  mock: { label: "Mock (no AI)", tone: "warn" },
  not_enabled: { label: "Not enabled", tone: "idle" },
  no_cuda: { label: "CUDA not visible", tone: "bad" },
  insufficient_vram: { label: "Not enough VRAM", tone: "bad" },
  batch_only: { label: "Batch script only", tone: "idle" },
  unavailable: { label: "Unavailable", tone: "idle" },
};

export function FeatureList({ features, compact = false }: { features: Feature[]; compact?: boolean }) {
  return (
    <ul className={`grid gap-2 ${compact ? "" : "md:grid-cols-2"}`}>
      {features.map((f) => {
        const s = STATUS[f.status];
        return (
          <li key={f.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{f.label}</p>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-[11px]">
                <StatusDot tone={s.tone} /> {s.label}
              </span>
            </div>
            {!compact && <p className="mt-1 text-xs text-muted">{f.summary}</p>}
            {f.reason && <p className="mt-1 text-xs text-muted">{f.reason}</p>}
            {f.warnings.map((w) => (
              <p key={w} className="mt-1 text-xs text-gold">
                {w}
              </p>
            ))}
            {f.vramGb > 0 && <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted">needs ≈ {f.vramGb} GB VRAM</p>}
          </li>
        );
      })}
    </ul>
  );
}
