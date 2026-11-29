"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buildDemoScreenplay } from "@/lib/demo/project";
import type { Scene } from "@/lib/contracts";
import { PanelArt } from "../PanelArt";
import { Reveal, SectionHead } from "./primitives";
import { siteArt } from "@/lib/siteArt";
import { buildLastLighthouseScreenplay } from "@/lib/demo/lastLighthouse";
import { hasCachedFlagshipArt, withCachedArt } from "@/lib/demo/cachedArt";

// With genuine cached Vast.ai art, the showcase is the flagship; otherwise the code-drawn example.
const sp = hasCachedFlagshipArt ? withCachedArt(buildLastLighthouseScreenplay()) : buildDemoScreenplay();

const coverArt = siteArt("cover");

export function CoverArt({ className = "" }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden bg-ink text-ivory ${className}`}>
      <img src={coverArt.file} alt={coverArt.alt} className="absolute inset-0 h-full w-full object-cover" />
      {coverArt.label && (
        <span className="absolute bottom-[8%] right-2 rounded bg-ink/80 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-ivory/80">{coverArt.label}</span>
      )}
      <div className="absolute inset-x-0 top-0 p-[7%] text-center">
        <p className="font-mono text-[clamp(7px,1.4vw,11px)] uppercase tracking-[0.3em] text-gold-fill">A Cineink production</p>
        <p className="mt-2 font-display text-[clamp(1.6rem,5.2vw,3.4rem)] leading-[0.95]">
          {coverArt.production ?? (
            <>
              The Lantern <em>Cartographer</em>
            </>
          )}
        </p>
      </div>
      <p className="absolute inset-x-0 bottom-[3.5%] text-center font-mono text-[clamp(7px,1.2vw,10px)] uppercase tracking-[0.25em] text-ivory/70">Issue 01 · Five scenes</p>
    </div>
  );
}

function Page({ scene, folio }: { scene: Scene; folio: number }) {
  return (
    <figure className="bg-ivory p-2 text-ink shadow-[0_30px_60px_-30px_rgba(0,0,0,0.6)]">
      <div className="grid grid-cols-2 gap-1.5">
        {scene.panels.slice(0, 5).map((p, i, arr) => {
          // First panel and any unpaired last panel span the page width.
          const full = i === 0 || (i === arr.length - 1 && (arr.length - 1) % 2 === 1);
          return <PanelArt key={p.id} scene={scene} panel={p} cast={sp.characters} compact showBadge={false} className={full ? "col-span-2 aspect-[2/1]" : "aspect-[4/5]"} />;
        })}
      </div>
      <figcaption className="mt-2 flex justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-ink/60">
        <span>{scene.title}</span>
        <span>p. {folio}</span>
      </figcaption>
    </figure>
  );
}

export function Showcase() {
  const keyFrames = sp.scenes.map((s) => ({ scene: s, panel: s.panels.find((p) => p.characterIds.length) ?? s.panels[0] }));
  return (
    <section id="showcase" className="container-cine scroll-mt-20 py-24 sm:py-32" aria-labelledby="showcase-title">
      <SectionHead
        num="03"
        kicker="The showcase"
        id="showcase-title"
        title={
          hasCachedFlagshipArt ? (
            <>
              The Last <em className="text-gold">Lighthouse.</em>
            </>
          ) : (
            <>
              The Lantern <em className="text-gold">Cartographer.</em>
            </>
          )
        }
        intro={sp.logline}
      />

      <Reveal className="grid items-start gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12">
        <div className="lg:sticky lg:top-24">
          <CoverArt className="aspect-[2/3] w-full rounded-sm" />
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted">{coverArt.label ? `Cover · SDXL on a Vast.ai RTX 3090 · ${coverArt.label}` : "Cover · temporary studio artwork"}</p>
        </div>
        <div className="grid items-start gap-8 sm:grid-cols-2 lg:gap-6">
          <Page scene={sp.scenes[0]} folio={1} />
          <div className="sm:mt-16">
            <Page scene={sp.scenes[3]} folio={4} />
          </div>
          <div className="sm:col-span-2">
            <p className="font-display text-2xl leading-snug sm:text-3xl">{hasCachedFlagshipArt ? "“Nothing is ever the last of anything.”" : "“Every city needs someone who remembers.”"}</p>
            <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.18em] text-muted">{hasCachedFlagshipArt ? "Perch Olin · Scene 5" : "Captain Sorrel Vane · Scene 5"}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/read" className="btn-primary">
                Read the comic <ArrowRight size={15} />
              </Link>
              <Link href="/studio?sample=sample-last-lighthouse" className="btn-ghost">
                Open the production
              </Link>
              {hasCachedFlagshipArt && (
                <>
                  <a href="/media/flagship/the-last-lighthouse-1080p.mp4" className="btn-ghost">
                    Watch the motion comic (MP4)
                  </a>
                  <a href="/media/flagship/the-last-lighthouse.pdf" className="btn-ghost" download>
                    Comic book (PDF)
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </Reveal>

      {/* Editorial gallery: one key frame per scene, asymmetric rhythm */}
      <div className="mt-24">
        <p className="label mb-6">Key frames · one per scene</p>
        <ul className="grid grid-cols-6 gap-3 sm:gap-4">
          {keyFrames.map(({ scene, panel }, i) => (
            <li key={scene.id} className={i === 0 ? "col-span-6 md:col-span-4" : i === 1 ? "col-span-6 md:col-span-2" : "col-span-6 sm:col-span-3 md:col-span-2"}>
              <Reveal delay={i * 0.05}>
                <PanelArt scene={scene} panel={panel} cast={sp.characters} compact className={i === 0 ? "aspect-[16/9]" : i === 1 ? "aspect-[16/9] md:aspect-[4/5]" : "aspect-[4/3]"} />
                <p className="mt-2 flex items-baseline gap-3">
                  <span className="font-mono text-[11px] text-gold">S{String(scene.index + 1).padStart(2, "0")}</span>
                  <span className="font-display text-lg">{scene.title}</span>
                </p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
