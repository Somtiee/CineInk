"use client";
import Link from "next/link";
import { Cpu } from "lucide-react";
import { isConnected, useConnect } from "@/lib/connect/store";
import { useStudio } from "@/lib/store";

/**
 * Contextual, optional GPU Connect action shown next to AI-generation controls. It never blocks the
 * control it sits beside: without a GPU the Studio keeps working with its in-browser engines.
 */
export function GpuConnectHint({ feature, className = "" }: { feature: string; className?: string }) {
  const mode = useStudio((s) => s.mode);
  const connected = useConnect((s) => isConnected(s));
  if (mode !== "demo" || connected) return null;
  return (
    <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted ${className}`}>
      <Cpu size={13} className="text-gold" />
      <span>{feature} uses in-browser stand-ins without a GPU.</span>
      <Link href="/connect" className="font-medium text-gold underline-offset-2 hover:underline">
        Connect your own GPU (optional)
      </Link>
    </p>
  );
}
