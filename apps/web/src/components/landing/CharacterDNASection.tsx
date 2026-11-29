"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { buildDemoScreenplay } from "@/lib/demo/project";
import { compileCharacterSheet } from "@/lib/engines/artDirector";
import { dnaPhrase } from "@/lib/engines/characterDNA";
import { Reveal, SectionHead } from "./primitives";

const sp = buildDemoScreenplay();

const FLOW = [
  ["DNA", "Seeded traits, palette and voice — one record per character."],
  ["Prompt", "The Art Director writes the identity phrase into every panel prompt, in a fixed order."],
  ["Anchor", "A reference sheet becomes the IP-Adapter anchor that conditions each render."],
  ["Inspect", "OpenCLIP compares every panel with the anchor; weak takes are re-rolled."],
];

export function CharacterDNASection() {
  const [id, setId] = useState(sp.characters[0].id);
  const c = sp.characters.find((x) => x.id === id)!;
  const rows: [string, string][] = [
    ["Seed", String(c.dna.seed)],
    ["Silhouette", c.dna.silhouette],
    ["Build", c.dna.build],
    ["Hair", c.dna.hair],
    ["Eyes", c.dna.eyes],
    ["Outfit", c.dna.outfit],
    ["Voice", `${c.voice.kokoroVoice} · ${c.voice.speed.toFixed(2)}×`],
  ].filter(([, v]) => v && v !== "none") as [string, string][];

  return (
    <section className="border-y border-line bg-surface py-24 sm:py-32" aria-labelledby="dna-title">
      <div className="container-cine">
        <SectionHead
          num="02"
          kicker="Character DNA"
          id="dna-title"
          title={
            <>
              Same face, <em className="text-gold">every frame.</em>
            </>
          }
          intro="Consistency is the hardest problem in AI comics. Cineink treats each character as a record with a seed, a silhouette, a palette and a voice, and carries that record into every shot."
        />

        <Reveal>
          <div role="tablist" aria-label="Character" className="mb-6 flex flex-wrap gap-2">
            {sp.characters.map((ch) => (
              <button
                key={ch.id}
                role="tab"
                aria-selected={ch.id === id}
                aria-controls="dna-panel"
                onClick={() => setId(ch.id)}
                className={`rounded-full border px-4 py-1.5 text-sm transition ${ch.id === id ? "border-gold bg-gold-fill text-ink" : "border-line text-muted hover:text-fg"}`}
              >
                {ch.name}
              </button>
            ))}
          </div>

          <div id="dna-panel" role="tabpanel" className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <figure className="relative">
              <img src={`/art/plate-${c.id}.svg`} alt={`${c.name} silhouette study with palette chips`} className="aspect-[4/5] w-full rounded-md border border-line object-cover" />
              <figcaption className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted">Temporary silhouette study · reference sheet renders on GPU</figcaption>
            </figure>

            <div className="min-w-0">
              <p className="font-display text-4xl sm:text-5xl">{c.name}</p>
              <p className="mt-1 font-mono text-xs uppercase tracking-[0.18em] text-muted">
                {c.role} · {c.species}
              </p>
              <dl className="mt-6 divide-y divide-line border-y border-line">
                {rows.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-2.5 text-sm">
                    <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 py-3 text-sm">
                  <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Palette</dt>
                  <dd className="flex flex-wrap gap-2">
                    {c.dna.palette.map((h) => (
                      <span key={h} className="inline-flex items-center gap-1.5 font-mono text-[11px] text-muted">
                        <span className="h-5 w-5 rounded-sm border border-line" style={{ background: h }} />
                        {h}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
              <div className="mt-6">
                <p className="label">Identity phrase, as written into every prompt</p>
                <p className="rounded-md border border-line bg-canvas p-4 font-mono text-[12px] leading-relaxed text-fg/90">{dnaPhrase(c)}</p>
                {(() => {
                  const sheet = compileCharacterSheet(sp, c);
                  return (
                    <p className="mt-2 font-mono text-[11px] text-muted">
                      Turnaround sheet: seed {sheet.seed} · {sheet.width}×{sheet.height} · {sheet.steps} steps · {sheet.sampler}
                    </p>
                  );
                })()}
              </div>
            </div>
          </div>
        </Reveal>

        <ol className="mt-16 grid gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {FLOW.map(([t, d], i) => (
            <li key={t} className="bg-surface p-6">
              <p className="font-mono text-[11px] text-gold">0{i + 1}</p>
              <p className="mt-3 font-display text-2xl">{t}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
