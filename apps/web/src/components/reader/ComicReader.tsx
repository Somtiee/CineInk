"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, Columns2, Maximize, Minimize, Minus, Plus, RectangleVertical, Rows3, ScanSearch } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Screenplay } from "@/lib/contracts";
import { usePublication } from "@/lib/publisher/usePublication";
import type { RenderedPage } from "@/lib/publisher/types";
import { PageView } from "../publisher/PageView";

type Mode = "pages" | "vertical";

const PHONE = "(max-width: 767px)";
const subscribePhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Spreads: the front cover alone, then facing pairs; the back cover alone. */
function buildSpreads(pages: RenderedPage[]): number[][] {
  const out: number[][] = [];
  let i = 0;
  if (pages[0]?.kind === "cover-front") out.push([i++]);
  while (i < pages.length) {
    if (pages[i].kind === "back-cover") {
      out.push([i++]);
      continue;
    }
    if (i + 1 < pages.length && pages[i + 1].kind !== "back-cover") {
      out.push([i, i + 1]);
      i += 2;
    } else out.push([i++]);
  }
  return out;
}

export function ComicReader({ sp }: { sp: Screenplay }) {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  // Phones read vertically by default; an explicit choice always wins.
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE).matches, () => false);
  const [chosenMode, setMode] = useState<Mode | null>(null);
  const mode: Mode = chosenMode ?? (phone ? "vertical" : "pages");
  const [spread, setSpread] = useState(false);
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const [chrome, setChrome] = useState(true);

  const pagePub = useMemo(() => ({ ...sp.publication, format: sp.publication.format === "webtoon" ? ("print-comic" as const) : sp.publication.format }), [sp.publication]);
  const stripPub = useMemo(() => ({ ...sp.publication, format: "webtoon" as const }), [sp.publication]);
  const book = usePublication(sp, pagePub);
  const strip = usePublication(sp, stripPub);

  const groups = useMemo(() => (spread ? buildSpreads(book.pages) : book.pages.map((_, i) => [i])), [spread, book.pages]);
  const g = Math.min(idx, groups.length - 1);

  const go = useCallback(
    (to: number) => {
      const t = Math.max(0, Math.min(groups.length - 1, to));
      setDir(t >= g ? 1 : -1);
      setIdx(t);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
    [g, groups.length],
  );

  // Fullscreen
  const toggleFull = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => {});
  }, []);

  // Keyboard
  useEffect(() => {
    if (mode !== "pages") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, select, textarea")) return;
      if (["ArrowRight", "PageDown", " "].includes(e.key)) {
        e.preventDefault();
        go(g + 1);
      } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        go(g - 1);
      } else if (e.key === "Home") go(0);
      else if (e.key === "End") go(groups.length - 1);
      else if (e.key === "+" || e.key === "=") setZoom((z) => Math.min(4, z + 0.5));
      else if (e.key === "-") setZoom((z) => Math.max(1, z - 0.5));
      else if (e.key === "0") {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key.toLowerCase() === "f") toggleFull();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, g, groups.length, go, toggleFull]);

  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  // Touch & pointer: swipe to turn, tap thirds, drag to pan when zoomed, pinch to zoom.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; t: number; pinch?: number; zoom0?: number; pan0?: { x: number; y: number } } | null>(null);
  function onPointerDown(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { x: 0, y: 0, t: Date.now(), pinch: Math.hypot(a.x - b.x, a.y - b.y), zoom0: zoom };
    } else gesture.current = { x: e.clientX, y: e.clientY, t: Date.now(), pan0: pan };
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const gs = gesture.current;
    if (!gs) return;
    if (gs.pinch && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      setZoom(Math.max(1, Math.min(4, (gs.zoom0 ?? 1) * (Math.hypot(a.x - b.x, a.y - b.y) / gs.pinch))));
    } else if (zoom > 1 && gs.pan0) {
      setPan({ x: gs.pan0.x + (e.clientX - gs.x), y: gs.pan0.y + (e.clientY - gs.y) });
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    const gs = gesture.current;
    pointers.current.delete(e.pointerId);
    if (!gs || gs.pinch) {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    gesture.current = null;
    const dx = e.clientX - gs.x;
    const dy = e.clientY - gs.y;
    if (zoom > 1) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      go(dx < 0 ? g + 1 : g - 1);
      return;
    }
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && Date.now() - gs.t < 400 && e.pointerType !== "mouse") {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const fx = (e.clientX - rect.left) / rect.width;
      if (fx < 0.33) go(g - 1);
      else if (fx > 0.67) go(g + 1);
      else setChrome((c) => !c);
    }
  }

  const current = groups[g] ?? [];
  const label = current.map((i) => book.pages[i]).map((p) => (p.number != null ? `page ${p.number}` : p.title.toLowerCase())).join(" and ");

  return (
    <div ref={rootRef} className={`relative flex flex-col bg-ink text-ivory ${full ? "h-screen" : "min-h-[calc(100svh-4rem)]"}`}>
      {/* Toolbar */}
      <div className={`no-print z-20 flex flex-wrap items-center justify-between gap-2 border-b border-ivory/10 bg-ink/90 px-3 py-2 backdrop-blur transition-opacity ${chrome ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <p className="min-w-0 truncate font-display text-lg">{sp.title}</p>
        <div className="flex flex-wrap items-center gap-1">
          <div role="radiogroup" aria-label="Reading mode" className="flex rounded-full border border-ivory/20 p-0.5">
            <button role="radio" aria-checked={mode === "pages"} onClick={() => setMode("pages")} className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs ${mode === "pages" ? "bg-ivory text-ink" : "text-ivory/70"}`}>
              <RectangleVertical size={13} /> Pages
            </button>
            <button role="radio" aria-checked={mode === "vertical"} onClick={() => setMode("vertical")} className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs ${mode === "vertical" ? "bg-ivory text-ink" : "text-ivory/70"}`}>
              <Rows3 size={13} /> Vertical
            </button>
          </div>
          {mode === "pages" && (
            <>
              <button className="hidden h-9 w-9 items-center justify-center rounded-full border border-ivory/20 md:inline-flex" aria-pressed={spread} onClick={() => { setSpread((s) => !s); setIdx(0); }} aria-label="Two-page spreads" title="Two-page spreads">
                <Columns2 size={15} />
              </button>
              <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ivory/20 disabled:opacity-40" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Zoom out">
                <Minus size={15} />
              </button>
              <span className="w-12 text-center font-mono text-xs" aria-live="polite">
                {Math.round(zoom * 100)}%
              </span>
              <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ivory/20 disabled:opacity-40" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label="Zoom in">
                <Plus size={15} />
              </button>
              <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ivory/20 disabled:opacity-40" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} disabled={zoom === 1} aria-label="Fit page">
                <ScanSearch size={15} />
              </button>
            </>
          )}
          <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ivory/20" onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"}>
            {full ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
        </div>
      </div>

      {mode === "pages" ? (
        <>
          <div
            className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden px-2 py-4 sm:px-12"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={(e) => {
              if (!e.ctrlKey) return;
              e.preventDefault();
              setZoom((z) => Math.max(1, Math.min(4, z - e.deltaY * 0.005)));
            }}
            role="region"
            aria-roledescription="comic reader"
            aria-label={`Reading ${label}`}
          >
            <AnimatePresence initial={false} mode="popLayout" custom={dir}>
              <motion.div
                key={current.join("-")}
                custom={dir}
                initial={reduce ? false : { opacity: 0, x: dir * 60 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: -dir * 60 }}
                transition={{ duration: reduce ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="flex h-full max-h-full items-center justify-center gap-1"
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: "center", cursor: zoom > 1 ? "grab" : "default" }}
              >
                {current.map((i) => {
                  const p = book.pages[i];
                  return (
                    <div key={p.key} className="h-[min(78svh,1200px)] shadow-2xl" style={{ aspectRatio: `${p.width} / ${p.height}` }}>
                      <PageView page={p} fam={book.families} className="h-full [&>svg]:h-full [&>svg]:w-auto" label={p.number != null ? `Page ${p.number}: ${p.title}` : p.title} />
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
            <button className={`absolute left-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-ivory/20 bg-ink/70 disabled:opacity-30 sm:flex ${chrome ? "" : "opacity-0"}`} onClick={() => go(g - 1)} disabled={g === 0} aria-label="Previous page">
              <ChevronLeft size={20} />
            </button>
            <button className={`absolute right-2 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-ivory/20 bg-ink/70 disabled:opacity-30 sm:flex ${chrome ? "" : "opacity-0"}`} onClick={() => go(g + 1)} disabled={g >= groups.length - 1} aria-label="Next page">
              <ChevronRight size={20} />
            </button>
          </div>
          <div className={`no-print flex items-center gap-3 border-t border-ivory/10 px-3 py-2 transition-opacity ${chrome ? "" : "opacity-0"}`}>
            <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ivory/20 disabled:opacity-30 sm:hidden" onClick={() => go(g - 1)} disabled={g === 0} aria-label="Previous page">
              <ChevronLeft size={16} />
            </button>
            <label className="sr-only" htmlFor="reader-scrub">
              Go to page
            </label>
            <input id="reader-scrub" type="range" min={0} max={Math.max(0, groups.length - 1)} value={g} onChange={(e) => go(Number(e.target.value))} className="min-w-0 flex-1 accent-gold-fill" />
            <span className="w-24 text-right font-mono text-xs text-ivory/70" aria-live="polite" data-testid="reader-position">
              {g + 1} / {groups.length}
            </span>
            <button className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-ivory/20 disabled:opacity-30 sm:hidden" onClick={() => go(g + 1)} disabled={g >= groups.length - 1} aria-label="Next page">
              <ChevronRight size={16} />
            </button>
          </div>
          <p className="sr-only">Use the arrow keys or swipe to turn pages, plus and minus to zoom, F for full screen.</p>
        </>
      ) : (
        <div className="mx-auto w-full max-w-[720px] flex-1 overflow-y-auto">
          {strip.pages.map((p) => (
            <PageView key={p.key} page={p} fam={strip.families} label={p.title} />
          ))}
        </div>
      )}
    </div>
  );
}
