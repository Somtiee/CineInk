import type { Provenance } from "@/lib/contracts";

const LABEL: Record<Provenance["source"], { text: string; cls: string }> = {
  procedural: { text: "Draft frame · procedural, not AI", cls: "bg-ink/85 text-ivory/85" },
  browser: { text: "Browser preview", cls: "bg-ink/85 text-sage-fill" },
  server: { text: "Worker · FFmpeg", cls: "bg-ink/85 text-ivory" },
  "gpu-cached": { text: "Pre-rendered on Vast.ai — cached", cls: "bg-gold-fill/90 text-ink" },
  "gpu-live": { text: "Live · GPU", cls: "bg-accent text-ivory" },
  mock: { text: "Mock provider", cls: "bg-ink/85 text-ivory/85" },
};

export function provenanceTitle(p: Provenance): string {
  return [p.provider, p.model, p.gpu, p.seconds != null ? `${p.seconds.toFixed(1)}s` : null, p.seed != null ? `seed ${p.seed}` : null, p.source !== "procedural" ? p.createdAt : null]
    .filter(Boolean)
    .join(" · ");
}

export function ProvenanceBadge({ p, className = "" }: { p: Provenance; className?: string }) {
  // Reference fixtures are code-drawn stand-ins until real SDXL inference runs.
  const l =
    p.provider === "cineink-fixture"
      ? { text: "Fixture · procedural, not AI", cls: "bg-ink/85 text-ivory/85" }
      : p.provider === "user-upload"
        ? { text: "Your artwork · uploaded", cls: "bg-sage-fill/90 text-ink" }
        : LABEL[p.source];
  return (
    <span title={provenanceTitle(p)} className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${l.cls} ${className}`}>
      {l.text}
      {p.source === "gpu-live" && p.gpu ? ` · ${p.gpu}` : ""}
    </span>
  );
}
