"use client";
import { AlertTriangle, Split } from "lucide-react";
import type { CompiledRender } from "@/lib/engines/compiler";
import { TOKEN_BUDGET } from "@/lib/engines/compiler";

const STRATEGY: Record<CompiledRender["strategy"], string> = {
  environment: "Environment only — no characters",
  single: "Single character",
  "single-focus": "Single focus — one identity, others off-frame",
  "distant-group": "Distant group — small figures, approximate identities",
};

function Meter({ label, n }: { label: string; n: number }) {
  const pct = Math.min(100, Math.round((n / TOKEN_BUDGET) * 100));
  return (
    <div>
      <p className="flex justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
        <span>{label}</span>
        <span className={n > TOKEN_BUDGET ? "text-accent" : ""}>
          ~{n}/{TOKEN_BUDGET}
        </span>
      </p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
        <div className={`h-full ${n > TOKEN_BUDGET ? "bg-accent" : "bg-gold-fill"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Explains exactly what the generation compiler will send to SDXL, and why. */
export function CompiledPreview({ c, compact = false }: { c: CompiledRender; compact?: boolean }) {
  const r = c.request;
  return (
    <div className="flex flex-col gap-3 text-xs">
      <p className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-raised px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em]">{STRATEGY[c.strategy]}</span>
        {c.suggestSplit && (
          <span className="inline-flex items-center gap-1 rounded bg-gold-fill px-2 py-0.5 text-[10px] font-semibold text-ink">
            <Split size={10} /> Split into shot / reverse-shot
          </span>
        )}
      </p>
      {c.warnings.length > 0 && (
        <ul className="flex flex-col gap-1">
          {c.warnings.map((w, i) => (
            <li key={i} className="flex gap-2 text-gold">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden /> <span>{w}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Meter label="Encoder 1 · content" n={c.tokens.prompt} />
        <Meter label="Encoder 2 · look" n={c.tokens.prompt2} />
      </div>
      <dl className="grid gap-1.5">
        {c.sections.map((s) => (
          <div key={`${s.encoder}-${s.label}`} className={`grid grid-cols-[92px_minmax(0,1fr)] gap-2 ${s.kept === "dropped" ? "opacity-50" : ""}`}>
            <dt className="text-muted">
              <span className="font-mono text-[10px]">E{s.encoder}</span> {s.label}
            </dt>
            <dd className={`break-words ${s.kept === "dropped" ? "line-through" : ""}`}>
              {s.text}
              {s.kept !== "full" && <span className="ml-1 font-mono text-[10px] uppercase text-muted">({s.kept})</span>}
            </dd>
          </div>
        ))}
      </dl>
      {!compact && (
        <details className="rounded-md border border-line p-2">
          <summary className="cursor-pointer text-muted">Negatives, parameters & reproducibility</summary>
          <dl className="mt-2 grid gap-1.5">
            {[
              ["Negative (E1)", r.negative],
              ["Negative (E2)", r.negative2 ?? ""],
              ["Size", `${r.width}×${r.height}`],
              ["Sampler", `${r.sampler} · ${r.steps} steps · CFG ${r.guidance}`],
              ["Seed", `${r.seed} (reproduces this take; does not by itself keep identity)`],
              ["IP-Adapter", r.ipAdapterImageUrl ? `scale ${r.ipAdapterScale} · ${c.settings.referenceId ?? "legacy anchor"}` : "off — no approved anchor"],
              ["Prompt hash", `${c.settings.promptHash} · ${c.settings.compilerVersion}`],
            ].map(([k, v]) => (
              <div key={k} className="grid grid-cols-[92px_minmax(0,1fr)] gap-2">
                <dt className="text-muted">{k}</dt>
                <dd className="break-words font-mono text-[11px]">{v}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}
