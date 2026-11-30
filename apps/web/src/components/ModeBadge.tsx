"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { isConnected, primaryGpu, useConnect } from "@/lib/connect/store";
import { useStudio } from "@/lib/store";

const STYLE = {
  demo: "border-sage/40 text-sage",
  local: "border-gold/40 text-gold",
  live: "border-accent/60 text-accent",
} as const;

export function ModeBadge() {
  const mode = useStudio((s) => s.mode);
  const setMode = useStudio((s) => s.setMode);
  const [canLive, setCanLive] = useState(false);

  useEffect(() => {
    fetch("/api/operator")
      .then((r) => r.json())
      .then((j: { operator: boolean; liveConfigured: boolean }) => setCanLive(j.operator && j.liveConfigured))
      .catch(() => setCanLive(false));
  }, []);

  const connected = useConnect((s) => isConnected(s));
  const gpu = useConnect((s) => primaryGpu(s.connected?.system));
  const conn = connected ? { gpu } : null;
  if (conn && mode === "demo") {
    return (
      <Link
        href="/connect"
        className="max-w-[11rem] truncate rounded-full border border-sage/50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-sage"
        title={conn.gpu ? `GPU Connect: generation runs on ${conn.gpu} (your own GPU)` : "GPU Connect: a worker is connected but reports no NVIDIA GPU"}
      >
        {conn.gpu ? `GPU · ${conn.gpu.replace(/^NVIDIA (GeForce )?/, "")}` : "Worker · no GPU"}
      </Link>
    );
  }
  if (!canLive) {
    return (
      <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${STYLE[mode]}`} title={mode === "demo" ? "Public demo: in-browser engines + cached GPU renders. No live GPU." : undefined}>
        {mode}
      </span>
    );
  }
  return (
    <label className="flex items-center gap-1 text-[11px] uppercase tracking-wider text-muted">
      <span className="sr-only">Mode</span>
      <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={`rounded-full border bg-canvas px-2 py-1 font-semibold ${STYLE[mode]}`}>
        <option value="demo">demo</option>
        <option value="live">live (GPU)</option>
      </select>
    </label>
  );
}
