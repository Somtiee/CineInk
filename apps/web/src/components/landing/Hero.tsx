"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { siteArt } from "@/lib/siteArt";

const art = siteArt("hero");

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], ["0%", reduce ? "0%" : "14%"]);
  const scale = useTransform(scrollYProgress, [0, 1], [1.04, reduce ? 1.04 : 1.12]);

  return (
    <section ref={ref} className="relative isolate flex min-h-[calc(100svh-4rem)] flex-col overflow-hidden bg-ink text-ivory" aria-labelledby="hero-title">
      <motion.div aria-hidden className="absolute inset-0 -z-10" style={{ y, scale }}>
        <img src={art.file} alt={art.alt} className="h-full w-full object-cover object-[62%_50%]" fetchPriority="high" />
      </motion.div>
      {/* Legibility scrim: flat tone + bottom fade only, no decorative gradients */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-ink/15" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[55%] bg-gradient-to-t from-ink via-ink/60 to-transparent" />

      {/* Slate bar */}
      <div className="container-cine flex items-center justify-between pt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-ivory/70 sm:text-[11px]">
        <span>Reel 01 · {art.production ?? "The Lantern Cartographer"}</span>
        <span className="hidden sm:inline">{art.label ?? "Scene 1 · Take 1 · 16:9"}</span>
      </div>

      <div className="container-cine mt-auto pb-10 pt-24 sm:pb-14">
        <motion.p
          className="font-mono text-[11px] uppercase tracking-[0.24em] text-gold-fill"
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8 }}
        >
          An independent story production studio
        </motion.p>
        <motion.h1
          id="hero-title"
          className="mt-5 max-w-[14ch] font-display text-[clamp(3.1rem,11vw,9.5rem)] leading-[0.9]"
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        >
          From imagination <em className="text-gold-fill">to motion.</em>
        </motion.h1>
        <div className="mt-8 grid gap-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <p className="max-w-xl text-base leading-relaxed text-ivory/80 sm:text-lg">
            Write an original story. Cineink directs it into scenes and shots, gives every character a lasting identity, inks and letters the comic, then cuts it into a narrated motion
            comic.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/studio?sample=sample-last-lighthouse" className="btn bg-ivory text-ink hover:bg-gold-fill">
              Enter Studio <ArrowUpRight size={16} />
            </Link>
            <Link href="#showcase" className="btn border border-ivory/40 text-ivory hover:border-gold-fill hover:text-gold-fill">
              Explore Showcase <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-ivory/15 pt-4 font-mono text-[10px] uppercase tracking-[0.18em] text-ivory/55">
          <span>Story · Character · Comic · Voice · Motion</span>
          <span>{art.label ? "Illustration: SDXL on a Vast.ai RTX 3090 · human-reviewed" : "Illustration: temporary studio artwork, not AI-generated"}</span>
        </div>
      </div>
    </section>
  );
}
