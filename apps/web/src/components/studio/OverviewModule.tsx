"use client";
import Link from "next/link";
import { AlertTriangle, ArrowRight, BookOpen, Clapperboard, Dna, Film, Mic, PenLine, ScanEye } from "lucide-react";
import { useMemo } from "react";
import { PanelArt } from "../PanelArt";
import { useStudio, type StudioModule } from "@/lib/store";

const NEXT: { id: StudioModule; label: string; desc: string; Icon: typeof PenLine }[] = [
  { id: "screenplay", label: "Screenplay", desc: "Edit scenes, dialogue and shot by shot direction.", Icon: PenLine },
  { id: "bible", label: "Production Bible", desc: "Locked characters, environments, camera and lighting rules.", Icon: Dna },
  { id: "characters", label: "Character Studio", desc: "References, outfits, versions and locking.", Icon: Dna },
  { id: "artdirector", label: "Art Director", desc: "Presets, inference, render queue and review.", Icon: Clapperboard },
  { id: "storyboard", label: "Storyboard", desc: "Shot by shot: camera, timing, lettering.", Icon: Clapperboard },
  { id: "comic", label: "Comic Publisher", desc: "Page grid and webtoon preview.", Icon: BookOpen },
  { id: "inspector", label: "Consistency Inspector", desc: "Score each panel against the character anchor.", Icon: ScanEye },
  { id: "voice", label: "Voice", desc: "Assign Kokoro voices and read-through.", Icon: Mic },
  { id: "motion", label: "Motion", desc: "Camera moves, timeline, WebM/MP4 export.", Icon: Film },
];

export function OverviewModule() {
  const { screenplay, settings, projectId, derivedFromSample, setModule } = useStudio();
  const panels = useMemo(() => screenplay.scenes.flatMap((s) => s.panels.map((p) => ({ scene: s, panel: p }))), [screenplay]);
  const art = panels.filter((p) => p.panel.art).length;
  const pct = panels.length ? Math.round((art / panels.length) * 100) : 0;
  const unsaved = !projectId;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section>
        {unsaved && derivedFromSample && (
          <div role="note" className="mb-4 flex items-start gap-3 rounded-md border border-gold/40 bg-gold-fill/10 p-3 text-sm">
            <AlertTriangle size={16} className="mt-0.5 text-gold" aria-hidden />
            <p>
              You’re editing the shared sample in memory. The first time you save, Cineink creates your own private copy in this device.
              {art === 0 && (
                <>
                  {" "}
                  This sample uses procedural draft frames.{" "}
                  <Link href="/studio?sample=sample-last-lighthouse" className="font-semibold text-gold underline">
                    Open The Last Lighthouse
                  </Link>{" "}
                  to edit the flagship with its GPU artwork.
                </>
              )}
            </p>
          </div>
        )}
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {[
            { k: "Scenes", v: screenplay.scenes.length },
            { k: "Panels", v: panels.length },
            { k: "Characters", v: screenplay.characters.length },
            { k: "Style", v: screenplay.style.name },
          ].map((s) => (
            <div key={s.k} className="card p-4">
              <p className="label">{s.k}</p>
              <p className="mt-1 font-display text-3xl leading-none">{s.v}</p>
            </div>
          ))}
        </div>

        <div className="card mt-6 p-5">
          <p className="label">Production progress</p>
          <div className="mt-2 flex items-baseline gap-3">
            <p className="font-display text-3xl leading-none">{pct}%</p>
            <p className="text-sm text-muted">{art} of {panels.length} panels have art.</p>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Panels with art">
            <div className="h-full bg-gold-fill" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            {settings.kind} · {settings.aspect} · {settings.language}
          </p>
        </div>

        <div className="mt-6">
          <p className="label">Scenes</p>
          <ol className="mt-3 overflow-hidden rounded-md border border-line bg-surface">
            {screenplay.scenes.map((s) => (
              <li key={s.id} className="flex items-baseline gap-4 border-b border-line px-4 py-3 last:border-0">
                <span className="font-mono text-xs text-gold">S{String(s.index + 1).padStart(2, "0")}</span>
                <p className="flex-1 font-display text-lg">{s.title}</p>
                <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{s.timeOfDay} · {s.mood} · {s.panels.length} panels</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        <div className="card p-4">
          <p className="label">Where to go next</p>
          <ul className="mt-2 divide-y divide-line">
            {NEXT.map((n) => (
              <li key={n.id}>
                <button onClick={() => setModule(n.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:text-gold">
                  <n.Icon size={16} className="text-gold" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-display">{n.label}</span>
                    <span className="block truncate text-xs text-muted">{n.desc}</span>
                  </span>
                  <ArrowRight size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-4">
          <p className="label">Key frame</p>
          {panels[0] && (
            <PanelArt scene={panels[0].scene} panel={panels[0].panel} cast={screenplay.characters} compact className="mt-2 aspect-video rounded-md" />
          )}
          <Link href="/read?current=1" className="btn-ghost mt-3 w-full justify-center">
            <BookOpen size={14} /> Open the reader
          </Link>
        </div>
      </aside>
    </div>
  );
}
