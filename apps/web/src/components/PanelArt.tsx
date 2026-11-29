"use client";
/* eslint-disable @next/next/no-img-element -- data: URLs and worker assets aren't optimisable by next/image */
import type { AssetRef, Character, Panel, Scene } from "@/lib/contracts";
import { draftFrameAsset } from "@/lib/engines/draftFrame";
import { ProvenanceBadge } from "./ProvenanceBadge";
import { useMemo } from "react";

export function usePanelAsset(scene: Scene, panel: Panel, cast: Character[]): AssetRef {
  return useMemo(() => panel.art ?? draftFrameAsset(scene, panel, cast), [panel, scene, cast]);
}

export function Balloons({ panel, cast, compact = false }: { panel: Panel; cast: Character[]; compact?: boolean }) {
  const lines = panel.dialogue;
  if (!lines.length) return null;
  return (
    <div className={`pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-1.5 ${compact ? "p-1.5" : "p-3"}`}>
      {lines.map((l, i) => {
        const who = cast.find((c) => c.id === l.characterId);
        const right = i % 2 === 1;
        if (l.kind === "caption")
          return (
            <p key={i} className={`max-w-[85%] self-start border-2 border-ink bg-gold-fill px-2 py-1 font-letter font-bold text-ink shadow ${compact ? "text-[9px] leading-tight" : "text-xs sm:text-sm"}`}>
              {l.text}
            </p>
          );
        return (
          <p
            key={i}
            className={`relative max-w-[75%] border-2 border-ink bg-white px-2.5 py-1 font-letter font-bold text-ink shadow ${right ? "self-end" : "self-start"} ${l.kind === "thought" ? "rounded-[999px] italic" : "rounded-2xl"} ${compact ? "text-[9px] leading-tight" : "text-xs sm:text-sm"}`}
          >
            {!compact && who && <span className="sr-only">{who.name}: </span>}
            {l.text}
            <span aria-hidden className={`absolute -bottom-2 h-3 w-3 rotate-45 border-b-2 border-r-2 border-ink bg-white ${right ? "right-5" : "left-5"}`} />
          </p>
        );
      })}
    </div>
  );
}

export function PanelArt({ scene, panel, cast, compact = false, showBadge = true, className = "" }: { scene: Scene; panel: Panel; cast: Character[]; compact?: boolean; showBadge?: boolean; className?: string }) {
  const asset = usePanelAsset(scene, panel, cast);
  const names = panel.characterIds.map((id) => cast.find((c) => c.id === id)?.name).filter(Boolean).join(", ");
  return (
    <figure className={`relative overflow-hidden bg-raised ${className}`}>
      <img
        src={asset.url}
        alt={`${panel.shot} shot${names ? ` of ${names}` : ""}: ${panel.action || scene.summary}`}
        className="h-full w-full object-cover"
        style={framingStyle(panel.framing)}
        loading="lazy"
      />
      <Balloons panel={panel} cast={cast} compact={compact} />
      {showBadge && <ProvenanceBadge p={asset.provenance} className="absolute bottom-1.5 right-1.5" />}
    </figure>
  );
}

/** Same crop/position maths as the publisher's coverDest: cover-fit, focal point, zoom. */
export function framingStyle(f: { x: number; y: number; zoom: number } | undefined): React.CSSProperties {
  const fr = f ?? { x: 0.5, y: 0.5, zoom: 1 };
  return {
    objectPosition: `${fr.x * 100}% ${fr.y * 100}%`,
    transform: fr.zoom !== 1 ? `scale(${fr.zoom})` : undefined,
    transformOrigin: `${fr.x * 100}% ${fr.y * 100}%`,
  };
}
