"use client";
import { Dices, Volume2 } from "lucide-react";
import type { Character, CharacterDNA } from "@/lib/contracts";
import { setDistinguishing, updateDNA } from "@/lib/characterOps";
import { identityFor } from "@/lib/engines/compiler";
import { speakLine, speechSupported } from "@/lib/speech";
import { useStudio } from "@/lib/store";

const TEXT_FIELDS: { key: keyof CharacterDNA; label: string; hint?: string }[] = [
  { key: "age", label: "Age" },
  { key: "build", label: "Build" },
  { key: "face", label: "Face" },
  { key: "hair", label: "Hair" },
  { key: "eyes", label: "Eyes" },
  { key: "skin", label: "Skin / surface" },
  { key: "outfit", label: "Default outfit", hint: "Variants live in the Outfits tab." },
  { key: "silhouette", label: "Silhouette", hint: "How the shape reads from far away." },
  { key: "expression", label: "Resting expression" },
];

const KOKORO = ["af_heart", "af_bella", "af_nicole", "am_michael", "am_fenrir", "bf_emma", "bm_george"];

export function IdentityTab({ c, onMessage }: { c: Character; onMessage(err: string | null, ok: string): void }) {
  const { screenplay: sp, charOp, updateCharacter } = useStudio();
  const locked = c.locked;
  const edit = (patch: Partial<CharacterDNA>) => {
    const err = charOp(c.id, (x) => updateDNA(x, patch));
    if (err) onMessage(err, "");
  };
  const firstLine = sp.scenes.flatMap((s) => s.panels.flatMap((p) => p.dialogue)).find((d) => d.characterId === c.id);
  const published = sp.bible?.characters.find((x) => x.id === c.id);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <fieldset disabled={locked} className="min-w-0 disabled:opacity-80">
        <legend className="sr-only">Appearance DNA</legend>
        {locked && (
          <p className="mb-4 rounded-md border border-line bg-surface px-3 py-2 text-xs text-muted">
            Appearance is locked. Unlock to edit, then commit a new version — every render already uses the locked values.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          {TEXT_FIELDS.map((f) => (
            <div key={f.key} className={f.key === "silhouette" || f.key === "outfit" ? "sm:col-span-2" : ""}>
              <label className="label" htmlFor={`${c.id}-${f.key}`}>
                {f.label}
              </label>
              <input id={`${c.id}-${f.key}`} className="field" value={String(c.dna[f.key])} onChange={(e) => edit({ [f.key]: e.target.value } as Partial<CharacterDNA>)} />
              {f.hint && <p className="mt-1 text-[11px] text-muted">{f.hint}</p>}
            </div>
          ))}
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`${c.id}-acc`}>
              Accessories & signature props (comma-separated)
            </label>
            <input
              id={`${c.id}-acc`}
              className="field"
              value={c.dna.accessories.join(", ")}
              onChange={(e) => edit({ accessories: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`${c.id}-marks`}>
              Distinguishing features (one per line)
            </label>
            <textarea
              id={`${c.id}-marks`}
              className="field min-h-20"
              value={c.distinguishing.join("\n")}
              placeholder={"e.g. thin scar through the left eyebrow\nfreckles across the nose"}
              onChange={(e) => {
                const err = charOp(c.id, (x) => setDistinguishing(x, e.target.value.split("\n")));
                if (err) onMessage(err, "");
              }}
            />
          </div>
          <div className="sm:col-span-2">
            <p className="label">Palette</p>
            <div className="flex flex-wrap items-center gap-3">
              {c.dna.palette.map((h, i) => (
                <label key={i} className="flex items-center gap-2 font-mono text-[11px] text-muted">
                  <span className="sr-only">Palette colour {i + 1}</span>
                  <input type="color" value={h} onChange={(e) => edit({ palette: c.dna.palette.map((x, k) => (k === i ? e.target.value : x)) })} className="h-8 w-8 cursor-pointer rounded border border-line bg-transparent" />
                  {h}
                </label>
              ))}
            </div>
          </div>
          <div className="flex items-end gap-2 sm:col-span-2">
            <div>
              <p className="label">Base seed</p>
              <p className="font-mono text-sm">{c.dna.seed}</p>
            </div>
            <button type="button" className="btn-ghost min-h-9 px-3" onClick={() => edit({ seed: Math.floor(Math.random() * 2_000_000_000) })} title="New base seed (reference sheets only — seeds alone never keep a character consistent)">
              <Dices size={14} /> New seed
            </button>
          </div>
        </div>
      </fieldset>

      <aside className="flex flex-col gap-4">
        <div className="card p-4">
          <p className="label">What the compiler writes (medium shot)</p>
          <p className="mt-1 rounded-md border border-line bg-canvas p-3 font-mono text-[11px] leading-relaxed">{identityFor(c, "mid", c.dna.outfit)}</p>
          <p className="mt-2 text-[11px] text-muted">Names are left out on purpose: the model doesn&apos;t know them and they waste tokens. Wide shots keep silhouette and outfit; close-ups keep face, hair, eyes and marks.</p>
        </div>
        <div className="card p-4">
          <p className="label">Published in Production Bible</p>
          {published ? (
            <p className="mt-1 font-mono text-[11px] leading-relaxed text-muted">{published.lockedPhrase}</p>
          ) : (
            <p className="mt-1 text-xs text-muted">Not published yet — commit a version.</p>
          )}
        </div>
        <div className="card p-4">
          <label className="label" htmlFor={`${c.id}-voice`}>
            Voice · Kokoro (GPU)
          </label>
          <select id={`${c.id}-voice`} className="field" value={c.voice.kokoroVoice} onChange={(e) => updateCharacter(c.id, { voice: { ...c.voice, kokoroVoice: e.target.value } })}>
            {KOKORO.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <label className="label mt-3" htmlFor={`${c.id}-speed`}>
            Speed {c.voice.speed.toFixed(2)}×
          </label>
          <input id={`${c.id}-speed`} type="range" min={0.7} max={1.3} step={0.01} value={c.voice.speed} onChange={(e) => updateCharacter(c.id, { voice: { ...c.voice, speed: Number(e.target.value) } })} className="w-full accent-accent" />
          <button
            className="btn-ghost mt-3 w-full"
            disabled={!speechSupported() || !firstLine}
            title={!firstLine ? "This character has no lines" : "Preview with your browser's voice (not Kokoro)"}
            onClick={() => firstLine && speakLine(firstLine, sp.characters)}
          >
            <Volume2 size={14} /> Preview first line (browser voice)
          </button>
        </div>
      </aside>
    </div>
  );
}
