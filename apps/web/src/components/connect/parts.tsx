"use client";
import { Check, CircleAlert, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import { ERROR_HELP } from "@/lib/connect/client";

export function ErrorCallout({ error, onDismiss }: { error: { code: string; detail: string } | null; onDismiss?: () => void }) {
  if (!error) return null;
  const help = ERROR_HELP[error.code];
  return (
    <div role="alert" className="flex gap-3 rounded-lg border border-accent/50 bg-accent/10 p-4 text-sm">
      <CircleAlert size={18} className="mt-0.5 shrink-0 text-accent" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-fg">{help?.title ?? "Something went wrong"}</p>
        <p className="mt-1 break-words text-muted">{error.detail}</p>
        {help && help.fix !== error.detail && <p className="mt-1 text-muted">{help.fix}</p>}
        <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-muted">code · {error.code}</p>
      </div>
      {onDismiss && (
        <button className="self-start text-xs text-muted hover:text-fg" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}

export function CommandBlock({ lines, label }: { lines: string[]; label?: string }) {
  const [copied, setCopied] = useState(false);
  const text = lines.join("\n");
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-canvas">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">{label ?? "Terminal"}</span>
        <button
          className="inline-flex items-center gap-1 text-xs text-muted hover:text-gold"
          onClick={() => navigator.clipboard?.writeText(text).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-fg">{text}</pre>
    </div>
  );
}

export function DocLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-gold underline-offset-2 hover:underline">
      {children} <ExternalLink size={12} />
    </a>
  );
}

export function StatusDot({ tone }: { tone: "ok" | "warn" | "bad" | "idle" }) {
  const cls = { ok: "bg-sage-fill", warn: "bg-gold-fill", bad: "bg-terracotta", idle: "bg-muted/50" }[tone];
  return <span aria-hidden className={`inline-block h-2 w-2 shrink-0 rounded-full ${cls}`} />;
}

export const DOCS = {
  repo: "https://github.com/Somtiee/CineInk",
  guide: "https://github.com/Somtiee/CineInk/blob/feature/gpu-connect/docs/GPU_CONNECT.md",
  security: "https://github.com/Somtiee/CineInk/blob/feature/gpu-connect/docs/GPU_CONNECT_SECURITY.md",
  compat: "https://github.com/Somtiee/CineInk/blob/feature/gpu-connect/docs/GPU_CONNECT_COMPATIBILITY.md",
  troubleshooting: "https://github.com/Somtiee/CineInk/blob/feature/gpu-connect/docs/GPU_CONNECT_TROUBLESHOOTING.md",
  vastDocs: "https://docs.vast.ai/",
  vastConsole: "https://cloud.vast.ai/",
  vastPricing: "https://vast.ai/pricing",
  vastBaseImage: "https://github.com/vast-ai/base-image",
};
