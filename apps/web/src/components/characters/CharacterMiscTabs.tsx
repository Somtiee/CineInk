"use client";
/* eslint-disable @next/next/no-img-element */
import { Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { Character, CharacterDNA } from "@/lib/contracts";
import { addOutfit, restoreVersion, setActiveOutfit, setOutfitApproved } from "@/lib/characterOps";
import { characterAppearances, propContinuity } from "@/lib/engines/continuity";
import { useRenderQueue } from "@/lib/renderQueue";
import { useStudio } from "@/lib/store";

type Msg = (err: string | null, ok: string) => void;

// ---------------------------------------------------------------------------
// Outfits
// ---------------------------------------------------------------------------

export function OutfitsTab({ c, onMessage }: { c: Character; onMessage: Msg }) {
  const { charOp } = useStudio();
  const { enqueueReference } = useRenderQueue();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div>
        <p className="text-sm text-muted">
          Outfit variants are approved like references. Only approved variants can be made active or assigned to scenes; unapproved ones never reach a render.
        </p>
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          <li className="flex flex-wrap items-center gap-3 p-3">
            <input type="radio" name={`active-${c.id}`} checked={!c.activeOutfitId} onChange={() => onMessage(charOp(c.id, (x) => setActiveOutfit(x, null)), "Default outfit is active.")} aria-label="Use the default outfit" className="accent-accent" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg leading-tight">Default (DNA)</p>
              <p className="text-xs text-muted">{c.dna.outfit}</p>
            </div>
            <span className="rounded bg-sage-fill px-1.5 py-0.5 text-[10px] font-semibold text-ink">approved</span>
          </li>
          {c.outfits.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3 p-3">
              <input
                type="radio"
                name={`active-${c.id}`}
                checked={c.activeOutfitId === o.id}
                disabled={!o.approved}
                onChange={() => onMessage(charOp(c.id, (x) => setActiveOutfit(x, o.id)), `${o.name} is now the default for every scene without an override.`)}
                aria-label={`Use ${o.name}`}
                className="accent-accent"
              />
              <div className="min-w-0 flex-1">
                <p className="font-display text-lg leading-tight">{o.name}</p>
                <p className="text-xs text-muted">{o.description}</p>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={o.approved} onChange={(e) => onMessage(charOp(c.id, (x) => setOutfitApproved(x, o.id, e.target.checked)), e.target.checked ? "Outfit approved." : "Approval withdrawn.")} className="accent-accent" />
                Approved
              </label>
              <button className="btn-ghost min-h-8 px-3 text-xs" onClick={() => { const r = enqueueReference(c.id, { kind: "outfit", label: o.name, outfitId: o.id }); onMessage(typeof r === "string" ? r : null, `Queued outfit sheet for ${o.name}.`); }}>
                Render sheet
              </button>
            </li>
          ))}
        </ul>
      </div>
      <form
        className="card flex flex-col gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !desc.trim()) return;
          const err = charOp(c.id, (x) => addOutfit(x, name, desc));
          onMessage(err, `Added "${name.trim()}" — approve it to use it.`);
          if (!err) {
            setName("");
            setDesc("");
          }
        }}
      >
        <p className="label">New outfit variant</p>
        <div>
          <label htmlFor="of-name" className="label">
            Name
          </label>
          <input id="of-name" className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Storm gear" />
        </div>
        <div>
          <label htmlFor="of-desc" className="label">
            Description (what the model sees)
          </label>
          <textarea id="of-desc" className="field min-h-20" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="yellow oilskin sou'wester hat and long rain cape over the cable-knit jumper" />
        </div>
        <button className="btn-primary" disabled={!name.trim() || !desc.trim()}>
          <Plus size={14} /> Add outfit
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

const DIFF_FIELDS: (keyof CharacterDNA)[] = ["age", "build", "face", "hair", "eyes", "skin", "outfit", "accessories", "silhouette", "palette", "seed"];

export function VersionsTab({ c, onMessage }: { c: Character; onMessage: Msg }) {
  const { charOp } = useStudio();
  if (!c.versions.length) {
    return (
      <div className="rounded-lg border border-dashed border-line p-8 text-center">
        <p className="font-display text-xl">No committed versions yet.</p>
        <p className="mt-1 text-sm text-muted">Commit from the banner above to snapshot {c.name}&apos;s DNA and publish it to the Production Bible.</p>
      </div>
    );
  }
  return (
    <ol className="flex flex-col gap-3">
      {[...c.versions].reverse().map((v) => {
        const changed = DIFF_FIELDS.filter((f) => JSON.stringify(v.dna[f]) !== JSON.stringify(c.dna[f]));
        const anchor = c.references.find((r) => r.id === v.anchorReferenceId);
        const current = v.version === c.version && changed.length === 0;
        return (
          <li key={v.version} className="card flex flex-wrap items-start gap-4 p-4">
            {anchor ? (
              <img src={anchor.asset.url} alt={`Anchor for version ${v.version}`} className="h-16 w-16 rounded border border-line bg-raised object-cover" />
            ) : (
              <span className="flex h-16 w-16 items-center justify-center rounded border border-dashed border-line text-[10px] text-muted">no anchor</span>
            )}
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline gap-2">
                <span className="font-display text-2xl leading-none">v{v.version}</span>
                {current && <span className="rounded bg-sage-fill px-1.5 py-0.5 text-[10px] font-semibold text-ink">current</span>}
              </p>
              <p className="text-sm">{v.note}</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">{new Date(v.createdAt).toLocaleString()}</p>
              {changed.length > 0 && <p className="mt-1 text-xs text-muted">Differs from the draft in: {changed.join(", ")}</p>}
              {v.distinguishing.length > 0 && <p className="mt-1 text-xs text-muted">Marks: {v.distinguishing.join("; ")}</p>}
            </div>
            <button
              className="btn-ghost min-h-9 px-3"
              disabled={c.locked || changed.length === 0}
              title={c.locked ? "Unlock to restore" : changed.length ? "Load this version into the draft" : "Draft already matches"}
              onClick={() => onMessage(charOp(c.id, (x) => restoreVersion(x, v.version)), `Draft restored from v${v.version}. Commit to publish it.`)}
            >
              <RotateCcw size={13} /> Restore
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Scenes & continuity
// ---------------------------------------------------------------------------

export function ScenesTab({ c }: { c: Character }) {
  const { screenplay: sp, setSceneOutfit } = useStudio();
  const apps = characterAppearances(sp, c.id);
  const published = sp.bible?.characters.find((x) => x.id === c.id) ?? c;
  const approvedOutfits = (published.outfits ?? []).filter((o) => o.approved);
  const props = propContinuity(sp).filter((r) => r.owner === c.name || r.owner === null);

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="sc-h">
        <h3 id="sc-h" className="label mb-2">
          Appears in {apps.length} of {sp.scenes.length} scenes
        </h3>
        {apps.length === 0 ? (
          <p className="text-sm text-muted">{c.name} isn&apos;t on any panel yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {apps.map((a) => (
              <li key={a.sceneId} className="grid gap-2 p-3 sm:grid-cols-[auto_minmax(0,1fr)_220px] sm:items-center">
                <span className="font-mono text-xs text-gold">S{String(a.sceneIndex + 1).padStart(2, "0")}</span>
                <div className="min-w-0">
                  <p className="font-display text-lg leading-tight">{a.sceneTitle}</p>
                  <p className="text-xs text-muted">
                    {a.location} · {a.panelIds.length} panel{a.panelIds.length === 1 ? "" : "s"} · {a.speaks} line{a.speaks === 1 ? "" : "s"}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted" title={a.outfitText}>
                    Wearing: {a.outfitText}
                  </p>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="label">Outfit in this scene</span>
                  <select className="field py-1.5" value={a.outfitOverride ?? ""} onChange={(e) => setSceneOutfit(a.sceneId, c.id, e.target.value || null)}>
                    <option value="">Character default</option>
                    {approvedOutfits.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-muted">Scene overrides use the published (Production Bible) outfit list; commit to publish new variants.</p>
      </section>

      <section aria-labelledby="pc-h">
        <h3 id="pc-h" className="label mb-2">
          Prop continuity
        </h3>
        {props.length === 0 ? (
          <p className="text-sm text-muted">No props or accessories tracked for {c.name}.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[480px] text-left text-xs">
              <caption className="sr-only">Which scenes mention each prop</caption>
              <thead className="bg-raised font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 font-normal">
                    Prop
                  </th>
                  {sp.scenes.map((s) => (
                    <th key={s.id} scope="col" className="px-2 py-2 text-center font-normal">
                      S{s.index + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {props.map((p) => (
                  <tr key={`${p.owner}-${p.key}`}>
                    <th scope="row" className="px-3 py-2 font-normal">
                      {p.prop}
                      <span className="ml-1 text-muted">{p.owner ? `· ${p.owner}` : "· set"}</span>
                    </th>
                    {p.scenes.map((on, i) => (
                      <td key={i} className="px-2 py-2 text-center">
                        {on ? <span className="text-gold" aria-label="mentioned">●</span> : <span className="text-muted" aria-label="not mentioned">·</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-[11px] text-muted">● = the prop is named in that scene&apos;s summary, environment, continuity notes or panel actions. Use it to spot props that vanish or appear without a story reason.</p>
      </section>
    </div>
  );
}
