"use client";
import { AlertTriangle, BookLock, BookOpen, Lock, LockOpen, Palette, RefreshCw, ScanEye } from "lucide-react";
import { useMemo } from "react";
import { useStudio } from "@/lib/store";
import { validateCoverage } from "@/lib/engines/productionBible";
import { compilePanel } from "@/lib/engines/artDirector";

/**
 * Production Bible viewer.
 *
 * The Bible is the locked source of truth for every panel render. Characters,
 * environments, camera and lighting rules shown here are what the Art Director
 * uses when compiling prompts — not whatever is in scene free-text.
 */
export function BibleModule() {
  const { screenplay: sp, rebuildBible, updateBible } = useStudio();
  const bible = sp.bible;

  const coverage = useMemo(() => (bible ? validateCoverage(sp) : { ok: true, missing: [] }), [sp, bible]);
  const sample = useMemo(() => {
    if (!bible) return null;
    const scene = sp.scenes[0];
    const panel = scene?.panels[0];
    if (!scene || !panel) return null;
    return compilePanel(sp, scene, panel);
  }, [sp, bible]);

  if (!bible) {
    return (
      <div className="card p-8 text-center">
        <BookOpen size={28} className="mx-auto text-gold" />
        <h2 className="mt-3 font-display text-2xl">No Production Bible yet</h2>
        <p className="mt-2 text-sm text-muted">
          A Production Bible locks each character and environment so independent panel renders stay consistent.
        </p>
        <button className="btn-primary mt-4" onClick={rebuildBible}>
          <RefreshCw size={14} /> Build Bible from screenplay
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2"><BookLock size={13} /> Production Bible</p>
          <h2 className="mt-1 font-display text-3xl sm:text-4xl">The shared source of truth</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Locked identity phrases, environments and rules used by the Art Director for every panel render.
            Editing these here propagates to all scenes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost" onClick={rebuildBible} title="Re-derive from the current screenplay">
            <RefreshCw size={13} /> Rebuild
          </button>
          <button
            className={`btn ${bible.locked ? "btn-primary" : "btn-ghost"}`}
            onClick={() => updateBible({ locked: !bible.locked })}
            aria-pressed={bible.locked}
          >
            {bible.locked ? <Lock size={13} /> : <LockOpen size={13} />} {bible.locked ? "Locked" : "Unlocked"}
          </button>
        </div>
      </header>

      {!coverage.ok && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-accent/50 bg-accent/10 p-3 text-sm">
          <AlertTriangle size={16} className="mt-0.5 text-accent" aria-hidden />
          <p>
            {coverage.missing.length} panel character id{coverage.missing.length === 1 ? "" : "s"} are not defined in the Bible: {coverage.missing.join(", ")}.
            Rebuild the Bible to include them.
          </p>
        </div>
      )}

      <section className="card p-5" aria-labelledby="synopsis-h">
        <h3 id="synopsis-h" className="label">Synopsis</h3>
        <textarea
          className="field mt-2 min-h-24"
          value={bible.synopsis}
          onChange={(e) => updateBible({ synopsis: e.target.value })}
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-[auto_auto_auto] sm:items-end">
          <label className="flex flex-col gap-1">
            <span className="label">Audience</span>
            <select
              className="field"
              value={bible.audience}
              onChange={(e) => updateBible({ audience: e.target.value as typeof bible.audience })}
            >
              {(["all-ages", "teen", "adult"] as const).map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <div>
            <p className="label">Illustration style</p>
            <p className="font-display text-lg">{bible.illustrationStyle.name}</p>
          </div>
          <div className="text-xs text-muted">
            <p>{bible.characters.length} locked characters</p>
            <p>{bible.environments.length} environments</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="chars-h">
        <h3 id="chars-h" className="label mb-2">Characters</h3>
        <ul className="grid gap-4 md:grid-cols-2">
          {bible.characters.map((c) => (
            <li key={c.id} className="card p-4">
              <div className="flex items-center gap-3">
                <div className="flex -space-x-1">
                  {c.dna.palette.slice(0, 4).map((h, i) => (
                    <span key={i} className="h-5 w-5 rounded-full border-2 border-surface" style={{ background: h }} />
                  ))}
                </div>
                <p className="font-display text-xl">{c.name}</p>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                  {c.role} · seed {c.dna.seed}
                </span>
              </div>
              <p className="mt-3 rounded-md border border-line bg-canvas p-3 font-mono text-[11px] leading-relaxed text-fg/90">
                {c.lockedPhrase}
              </p>
              {c.continuity.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
                  {c.continuity.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="env-h">
        <h3 id="env-h" className="label mb-2">Environments</h3>
        <ul className="grid gap-3 md:grid-cols-2">
          {bible.environments.map((e) => (
            <li key={e.id} className="card p-4">
              <p className="font-display text-lg">{e.name}</p>
              <p className="mt-1 text-sm text-muted">{e.summary}</p>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                <Palette size={10} className="mr-1 inline" aria-hidden /> Lighting: {e.lighting}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {e.palette.map((h, i) => (
                  <span key={i} className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
                    <span className="h-5 w-5 rounded border border-line" style={{ background: h }} />
                    {h}
                  </span>
                ))}
              </div>
              {e.props.length > 0 && (
                <p className="mt-2 text-xs text-muted">Props: {e.props.join(", ")}</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-labelledby="rules-h">
        <h3 id="rules-h" className="label md:col-span-3">Direction rules</h3>
        {([
          ["Camera", bible.cameraRules],
          ["Lighting", bible.lightingRules],
          ["Continuity", bible.continuityRules],
        ] as const).map(([label, rules]) => (
          <div key={label} className="card p-4">
            <p className="label">{label}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
              {rules.length ? (
                rules.map((r, i) => <li key={i}>{r}</li>)
              ) : (
                <li className="list-none italic">No rules set.</li>
              )}
            </ul>
          </div>
        ))}
      </section>

      {sample && (
        <section className="card p-5" aria-labelledby="compiled-h">
          <h3 id="compiled-h" className="label flex items-center gap-2"><ScanEye size={13} /> Example render prompt</h3>
          <p className="mt-2 text-xs text-muted">
            This is what the Art Director sends for Scene 1, Panel 1 right now — it reads character identity from the Bible, not from scene free-text.
          </p>
          <dl className="mt-3 grid gap-1 text-xs">
            {sample.sections.map((s) => (
              <div key={s.label} className="grid grid-cols-[90px_minmax(0,1fr)] gap-2">
                <dt className="text-muted">{s.label}</dt>
                <dd className="break-words font-mono text-[11px]">{s.text}</dd>
              </div>
            ))}
            <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-2">
              <dt className="text-muted">Seed</dt>
              <dd className="font-mono text-[11px]">{sample.request.seed}</dd>
            </div>
            <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-2">
              <dt className="text-muted">Tokens</dt>
              <dd className="font-mono text-[11px]">~{sample.tokens}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
