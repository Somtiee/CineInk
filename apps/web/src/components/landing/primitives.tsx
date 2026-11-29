"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Fade-up on first entry into view. Content is visible by default (SSR, no JS,
 * reduced motion); the hidden start state only applies under html.js + motion OK.
 */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add("is-in");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${className}`} style={delay ? { transitionDelay: `${delay}s` } : undefined}>
      {children}
    </div>
  );
}

export function SectionHead({ num, kicker, title, intro, id }: { num: string; kicker: string; title: ReactNode; intro?: ReactNode; id?: string }) {
  return (
    <Reveal className="mb-10 grid gap-6 md:mb-14 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-end">
      <div>
        <p className="eyebrow flex items-center gap-3">
          <span className="text-muted">{num}</span>
          <span aria-hidden className="h-px w-8 bg-line" />
          {kicker}
        </p>
        <h2 id={id} className="mt-4 font-display text-[2.4rem] leading-[1.02] sm:text-5xl lg:text-6xl">
          {title}
        </h2>
      </div>
      {intro && <p className="max-w-xl text-base leading-relaxed text-muted md:justify-self-end md:text-lg">{intro}</p>}
    </Reveal>
  );
}

/** Mono timecode label, e.g. 00:01:12:04 */
export function Timecode({ seconds, className = "" }: { seconds: number; className?: string }) {
  const s = Math.max(0, seconds);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ff = Math.floor((s % 1) * 24);
  const p = (n: number) => String(n).padStart(2, "0");
  return <span className={`font-mono tabular-nums ${className}`}>{`${p(hh)}:${p(mm)}:${p(ss)}:${p(ff)}`}</span>;
}
