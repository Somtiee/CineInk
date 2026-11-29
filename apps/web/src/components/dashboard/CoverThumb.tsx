/* eslint-disable @next/next/no-img-element */
import type { ProjectRecord } from "@/lib/db";
import { draftFrameAsset } from "@/lib/engines/draftFrame";

const KIND_LABEL = { comic: "Comic", webcomic: "Webcomic", motion: "Motion comic" } as const;

export function CoverThumb({ rec, className = "" }: { rec: ProjectRecord; className?: string }) {
  const scene = rec.screenplay.scenes[0];
  const panel = scene?.panels[0];
  const asset = rec.settings.cover ? { url: rec.settings.cover } : panel ? draftFrameAsset(scene, panel, rec.screenplay.characters) : null;
  const aspect = rec.settings.kind === "webcomic" ? "aspect-[4/5]" : rec.settings.kind === "motion" ? "aspect-video" : "aspect-[2/3]";
  return (
    <figure className={`relative overflow-hidden rounded-md border border-line bg-raised ${aspect} ${className}`}>
      {asset ? <img src={asset.url} alt="" className="h-full w-full object-cover" loading="lazy" /> : null}
      <figcaption className="absolute left-2 top-2 rounded bg-canvas/80 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
        {KIND_LABEL[rec.settings.kind]}
      </figcaption>
    </figure>
  );
}
