"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Reveal, SectionHead } from "./primitives";

/** The finished flagship film, rendered locally from the same renderer the Motion Studio uses (Prompt 9/9c). */
const FILMS = {
  "16:9": { src: "/media/flagship/the-last-lighthouse-1080p.mp4", poster: "/media/flagship/poster-16x9.jpg", label: "1080p · 1920×1080 · 26 MB", box: "aspect-video" },
  "9:16": { src: "/media/flagship/the-last-lighthouse-vertical.mp4", poster: "/media/flagship/poster-9x16.jpg", label: "Vertical · 1080×1920 · burned-in subtitles · 27 MB", box: "aspect-[9/16]" },
} as const;

export function MotionPresentation() {
  const [aspect, setAspect] = useState<keyof typeof FILMS>("16:9");
  const video = useRef<HTMLVideoElement>(null);
  const film = FILMS[aspect];

  // Switching format swaps the file; never auto-download the other 26 MB in the background.
  useEffect(() => {
    video.current?.load();
  }, [aspect]);

  return (
    <section className="bg-ink py-24 text-ivory sm:py-32" aria-labelledby="motion-title">
      <div className="container-cine [--color-fg:var(--color-ivory)] [--color-muted:#a8a397] [--color-line:#35332d] [--color-gold:var(--color-gold-fill)]">
        <SectionHead
          num="04"
          kicker="Motion comic"
          id="motion-title"
          title={
            <>
              The page, <em className="text-gold">set in motion.</em>
            </>
          }
          intro="The Last Lighthouse as a 79-second narrated motion comic: a camera move for every panel, lettering timed to each spoken line, Kokoro voices, original ambience, and living panels where the sea, clouds and lamplight move."
        />

        <Reveal>
          <div className={`mx-auto transition-[max-width] duration-500 ${aspect === "9:16" ? "max-w-[min(380px,100%)]" : "max-w-5xl"}`}>
            <video
              ref={video}
              key={aspect}
              className={`w-full rounded-md border border-ivory/15 bg-black ${film.box}`}
              controls
              playsInline
              preload="none"
              poster={film.poster}
              aria-label={`The Last Lighthouse, motion comic, ${aspect}`}
            >
              <source src={film.src} type="video/mp4" />
            </video>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 font-mono text-xs text-ivory/70">
              <span className="inline-flex items-center gap-2 rounded-sm bg-ivory/10 px-2 py-1 uppercase tracking-[0.14em] text-[10px]">Pre-rendered on Vast.ai — cached</span>
              <span className="hidden sm:inline">{film.label}</span>
              <div role="radiogroup" aria-label="Format" className="ml-auto flex rounded-full border border-ivory/25 p-0.5">
                {(Object.keys(FILMS) as (keyof typeof FILMS)[]).map((a) => (
                  <button key={a} role="radio" aria-checked={aspect === a} onClick={() => setAspect(a)} className={`rounded-full px-3 py-1 ${aspect === a ? "bg-ivory text-ink" : "text-ivory/70"}`}>
                    {a}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Reveal>
        <p className="mx-auto mt-6 max-w-5xl text-xs text-ivory/55">
          Art: SDXL + IP-Adapter on a Vast.ai RTX 3090. Living panels: Wan2.2-TI2V-5B on a Vast.ai RTX 3090 (backgrounds only, not character animation). Voices: Kokoro-82M, synthetic. Edit the
          production and export your own MP4 on this device in the Motion Studio.{" "}
          <Link href="/studio?sample=sample-last-lighthouse" className="inline-flex items-center gap-1 text-gold-fill hover:underline">
            Open the production <ArrowRight size={12} />
          </Link>
        </p>
      </div>
    </section>
  );
}
