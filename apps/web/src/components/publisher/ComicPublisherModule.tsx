"use client";
import Link from "next/link";
import { AlertTriangle, BookOpen, FileDown, FileImage, FileType2, ListOrdered, Loader2, MessageSquare, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import type { Publication } from "@/lib/contracts";
import { FORMATS, TEMPLATES, slotsOf, templateRects } from "@/lib/publisher/layout";
import { exportPDF, exportPNG, exportSVG } from "@/lib/publisher/exporters";
import { usePublication } from "@/lib/publisher/usePublication";
import { useStudio } from "@/lib/store";
import { PageView } from "./PageView";

function Num({ label, value, min, max, step, onChange, unit = "mm" }: { label: string; value: number; min: number; max: number; step: number; onChange(v: number): void; unit?: string }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="label">
        {label} · {value.toFixed(step < 1 ? 1 : 0)} {unit}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-accent" />
    </label>
  );
}

/** Tiny template diagram for the picker. */
function TemplateIcon({ id }: { id: string }) {
  const t = TEMPLATES.find((x) => x.id === id)!;
  const rects = templateRects(t, { x: 2, y: 2, w: 36, h: 52 }, 2);
  return (
    <svg viewBox="0 0 40 56" width={30} height={42} aria-hidden>
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill="currentColor" opacity={0.25} stroke="currentColor" strokeWidth={0.8} />
      ))}
    </svg>
  );
}

export function ComicPublisherModule() {
  const { screenplay: sp, setPublication, setLinePlacement } = useStudio();
  const pub = sp.publication;
  const out = usePublication(sp, pub);
  const [sel, setSel] = useState(0);
  const [showOrder, setShowOrder] = useState(true);
  const [picked, setBalloon] = useState<{ pageKey: string; panelId: string; line: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const page = out.pages[Math.min(sel, out.pages.length - 1)];
  const base = sp.id;

  // A selection only applies to the page it was made on.
  const balloon = picked && page && picked.pageKey === page.key && page.balloons.some((b) => b.panelId === picked.panelId && b.line === picked.line) ? picked : null;

  const slotCount = page?.kind === "story" ? page.panels.length : 0;
  const choices = useMemo(() => TEMPLATES.filter((t) => slotsOf(t) === slotCount), [slotCount]);
  const panelOfBalloon = balloon ? sp.scenes.flatMap((s) => s.panels).find((p) => p.id === balloon.panelId) : null;
  const frame = balloon ? page?.panels.find((p) => p.panelId === balloon.panelId)?.rect : null;
  const placed = balloon ? page?.balloons.find((b) => b.panelId === balloon.panelId && b.line === balloon.line) : null;
  const line = panelOfBalloon?.dialogue[balloon!.line];

  function placementNow() {
    if (!line || !frame || !placed) return null;
    return (
      line.placement ?? {
        x: (placed.box.x + placed.box.w / 2 - frame.x) / frame.w,
        y: (placed.box.y + placed.box.h / 2 - frame.y) / frame.h,
        tailX: placed.tail ? (placed.tail.x - frame.x) / frame.w : 0.5,
        tailY: placed.tail ? (placed.tail.y - frame.y) / frame.h : 0.8,
      }
    );
  }
  const pl = placementNow();
  const nudge = (k: "x" | "y" | "tailX" | "tailY", v: number) => {
    if (!pl || !balloon) return;
    const bounds = k.startsWith("tail") ? [-0.2, 1.2] : [0, 1];
    setLinePlacement(balloon.panelId, balloon.line, { ...pl, [k]: Math.min(bounds[1], Math.max(bounds[0], v)) });
  };

  const fmt = FORMATS[pub.format];
  const errors = out.issues.filter((i) => i.severity === "error");

  async function run(label: string, fn: () => Promise<void> | void) {
    setBusy(label);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Comic Publisher</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl">Design the book</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Pages are laid out and lettered by Cineink&apos;s engine — balloons, captions, SFX and titles are live type over the art, never baked into it.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" disabled={!page || !!busy} onClick={() => run("svg", () => exportSVG(page, out.families, base))}>
            <FileType2 size={14} /> SVG page
          </button>
          <button className="btn-ghost" disabled={!page || !!busy} onClick={() => run("png", () => exportPNG(page, out.families, base))}>
            {busy === "png" ? <Loader2 size={14} className="animate-spin" /> : <FileImage size={14} />} PNG page
          </button>
          <button className="btn-primary" disabled={!!busy} onClick={() => run("pdf", () => exportPDF(out.pages, out.families, pub.format, sp.title, base))}>
            {busy === "pdf" ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />} {busy === "pdf" ? "Building PDF…" : "PDF (all pages)"}
          </button>
          <Link href="/read?current=1" className="btn-ghost">
            <BookOpen size={14} /> Reader
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        {/* Settings */}
        <section aria-labelledby="pub-settings" className="card order-3 flex flex-col gap-4 p-4 xl:order-none">
          <h3 id="pub-settings" className="label">
            Book settings
          </h3>
          <label className="flex flex-col gap-1">
            <span className="label">Format</span>
            <select className="field py-1.5" value={pub.format} onChange={(e) => setPublication({ format: e.target.value as Publication["format"] })}>
              {Object.values(FORMATS).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          {pub.format !== "webtoon" && (
            <>
              <Num label="Margins" value={pub.marginMm} min={4} max={20} step={0.5} onChange={(v) => setPublication({ marginMm: v })} />
              <Num label="Gutters" value={pub.gutterMm} min={1} max={8} step={0.2} onChange={(v) => setPublication({ gutterMm: v })} />
              <Num label="Panel borders" value={pub.borderMm} min={0} max={1.6} step={0.1} onChange={(v) => setPublication({ borderMm: v })} />
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="label">Border</span>
              <input type="color" value={pub.borderColor} onChange={(e) => setPublication({ borderColor: e.target.value })} className="h-9 w-full cursor-pointer rounded border border-line bg-transparent" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="label">Paper</span>
              <input type="color" value={pub.paper} onChange={(e) => setPublication({ paper: e.target.value })} className="h-9 w-full cursor-pointer rounded border border-line bg-transparent" />
            </label>
          </div>
          {(
            [
              ["allCaps", "All-caps lettering"],
              ["pageNumbers", "Page numbers"],
              ["chapterHeadings", "Chapter headings"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={pub[k]} onChange={(e) => setPublication({ [k]: e.target.checked })} className="accent-accent" />
              {label}
            </label>
          ))}
          <label className="flex flex-col gap-1">
            <span className="label">Cover art</span>
            <select className="field py-1.5" value={pub.coverPanelId ?? ""} onChange={(e) => setPublication({ coverPanelId: e.target.value || null })}>
              <option value="">Automatic (first wide shot)</option>
              {sp.scenes.flatMap((s) =>
                s.panels.map((p) => (
                  <option key={p.id} value={p.id}>
                    S{s.index + 1} · P{p.index + 1} · {p.shot}
                  </option>
                )),
              )}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="label">Issue label</span>
            <input className="field py-1.5" value={pub.issueLabel} maxLength={40} onChange={(e) => setPublication({ issueLabel: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="label">Credits (one per line)</span>
            <textarea className="field min-h-20" value={pub.credits.join("\n")} onChange={(e) => setPublication({ credits: e.target.value.split("\n").filter((x) => x.trim()) })} placeholder="Written by …" />
          </label>
          <p className="text-[11px] text-muted">
            {fmt.dpi ? `${fmt.dpi} dpi · trim ${fmt.trimMm[0]}×${fmt.trimMm[1]} mm + ${fmt.bleedMm} mm bleed.` : "Screen resolution."} {out.exactMetrics ? "Lettering measured with the loaded fonts." : "Measuring fonts…"}
          </p>
        </section>

        {/* Page */}
        <section aria-labelledby="pub-page" className="order-1 min-w-0 xl:order-none">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 id="pub-page" className="label">
              {page ? (page.number != null ? `Page ${page.number} · ${page.title}` : page.title) : "No pages"}
            </h3>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={showOrder} onChange={(e) => setShowOrder(e.target.checked)} className="accent-accent" />
              <ListOrdered size={13} /> Reading order & balloon handles
            </label>
          </div>
          {page && (
            <div className={`relative mx-auto shadow-[0_24px_60px_-28px_rgba(0,0,0,0.55)] ${pub.format === "webtoon" ? "max-w-[520px]" : "max-w-[640px]"}`}>
              <PageView page={page} fam={out.families} label={`${page.title} page preview`} />
              {showOrder && (
                <svg viewBox={`0 0 ${page.width} ${page.height}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
                  {page.panels.map((p) => (
                    <g key={p.panelId}>
                      <circle cx={p.rect.x + page.width * 0.03} cy={p.rect.y + p.rect.h - page.width * 0.03} r={page.width * 0.02} fill="#AB614B" stroke="#F4EFE6" strokeWidth={page.width * 0.002} />
                      <text x={p.rect.x + page.width * 0.03} y={p.rect.y + p.rect.h - page.width * 0.022} fontSize={page.width * 0.022} textAnchor="middle" fill="#F4EFE6" fontFamily="monospace">
                        {p.order}
                      </text>
                    </g>
                  ))}
                </svg>
              )}
              {showOrder && (
                <div className="absolute inset-0">
                  {page.balloons.map((b) => {
                    const on = balloon?.panelId === b.panelId && balloon.line === b.line;
                    return (
                      <button
                        key={`${b.panelId}-${b.line}`}
                        aria-label={`Edit balloon ${b.line + 1} in panel ${page.panels.find((p) => p.panelId === b.panelId)?.order ?? ""}`}
                        aria-pressed={on}
                        onClick={() => setBalloon({ pageKey: page.key, panelId: b.panelId, line: b.line })}
                        className={`absolute rounded-[40%] border-2 transition ${on ? "border-accent bg-accent/10" : "border-transparent hover:border-accent/60"}`}
                        style={{ left: `${(b.box.x / page.width) * 100}%`, top: `${(b.box.y / page.height) * 100}%`, width: `${(b.box.w / page.width) * 100}%`, height: `${(b.box.h / page.height) * 100}%` }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <nav aria-label="Pages" className="mt-4 overflow-x-auto">
            <ol className="flex min-w-max gap-2 pb-2">
              {out.pages.map((p, i) => (
                <li key={p.key}>
                  <button
                    onClick={() => setSel(i)}
                    aria-current={i === sel ? "page" : undefined}
                    aria-label={p.number != null ? `Page ${p.number}: ${p.title}` : p.title}
                    className={`block w-20 rounded border-2 transition ${i === sel ? "border-accent" : "border-transparent hover:border-line"}`}
                  >
                    <div className="max-h-28 overflow-hidden">
                      <PageView page={p} fam={out.families} />
                    </div>
                    <span className="block truncate px-1 py-0.5 text-left font-mono text-[10px] text-muted">{p.number != null ? `p.${p.number}` : p.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </section>

        {/* Inspector */}
        <aside className="order-2 flex flex-col gap-4 xl:order-none">
          {page?.kind === "story" && pub.format !== "webtoon" && (
            <section aria-labelledby="pub-tpl" className="card p-4">
              <h3 id="pub-tpl" className="label">
                Page layout · {slotCount} panel{slotCount === 1 ? "" : "s"}
              </h3>
              <div role="radiogroup" aria-label="Page template" className="mt-2 grid grid-cols-3 gap-2">
                {choices.map((t) => {
                  const current = page.templateId === t.id;
                  return (
                    <button
                      key={t.id}
                      role="radio"
                      aria-checked={!!current}
                      title={t.name}
                      onClick={() => setPublication({ pageTemplates: { ...pub.pageTemplates, [page.key]: t.id } })}
                      className={`flex flex-col items-center gap-1 rounded-md border p-2 text-[10px] ${current ? "border-accent text-accent" : "border-line text-muted hover:text-fg"}`}
                    >
                      <TemplateIcon id={t.id} />
                      {t.name}
                    </button>
                  );
                })}
              </div>
              {pub.pageTemplates[page.key] && (
                <button
                  className="btn-ghost mt-2 w-full text-xs"
                  onClick={() => {
                    const next = { ...pub.pageTemplates };
                    delete next[page.key];
                    setPublication({ pageTemplates: next });
                  }}
                >
                  <RotateCcw size={12} /> Automatic layout
                </button>
              )}
            </section>
          )}

          <section aria-labelledby="pub-balloon" className="card p-4">
            <h3 id="pub-balloon" className="label flex items-center gap-2">
              <MessageSquare size={13} /> Lettering
            </h3>
            {!balloon || !line || !pl ? (
              <p className="mt-2 text-xs text-muted">Select a balloon on the page to move it or re-aim its tail. Text itself is edited in the Storyboard or Screenplay.</p>
            ) : (
              <div className="mt-2 flex flex-col gap-3">
                <p className="text-sm">
                  <span className="font-mono text-[10px] uppercase text-muted">{line.kind}</span> “{line.text}”
                </p>
                {(
                  [
                    ["x", "Balloon ↔"],
                    ["y", "Balloon ↕"],
                    ["tailX", "Tail ↔"],
                    ["tailY", "Tail ↕"],
                  ] as const
                ).map(([k, label]) => (
                  <label key={k} className="flex flex-col gap-1">
                    <span className="label">
                      {label} · {Math.round(pl[k] * 100)}%
                    </span>
                    <input
                      type="range"
                      min={k.startsWith("tail") ? -20 : 0}
                      max={k.startsWith("tail") ? 120 : 100}
                      value={Math.round(pl[k] * 100)}
                      onChange={(e) => nudge(k, Number(e.target.value) / 100)}
                      className="accent-accent"
                      disabled={line.kind === "caption" && k.startsWith("tail")}
                    />
                  </label>
                ))}
                <button className="btn-ghost text-xs" disabled={!line.placement} onClick={() => setLinePlacement(balloon.panelId, balloon.line, null)}>
                  <RotateCcw size={12} /> Automatic placement
                </button>
              </div>
            )}
          </section>

          <section aria-labelledby="pub-issues" className="card p-4">
            <h3 id="pub-issues" className="label flex items-center gap-2">
              <AlertTriangle size={13} /> Preflight · {errors.length} error{errors.length === 1 ? "" : "s"}, {out.issues.length - errors.length} warning{out.issues.length - errors.length === 1 ? "" : "s"}
            </h3>
            {out.issues.length + out.notes.length === 0 ? (
              <p className="mt-2 text-xs text-sage">No overflow, crowding or layout problems found.</p>
            ) : (
              <ul className="mt-2 flex max-h-64 flex-col gap-2 overflow-y-auto text-xs">
                {out.notes.map((n) => (
                  <li key={n} className="text-muted">
                    {n}
                  </li>
                ))}
                {out.issues.map((i, k) => (
                  <li key={k} className={i.severity === "error" ? "text-accent" : "text-gold"}>
                    <button className="text-left underline-offset-2 hover:underline" onClick={() => setSel(Math.max(0, out.pages.findIndex((p) => p.key === i.pageKey)))}>
                      {out.pages.find((p) => p.key === i.pageKey)?.number != null ? `p.${out.pages.find((p) => p.key === i.pageKey)!.number}: ` : ""}
                      {i.message}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
