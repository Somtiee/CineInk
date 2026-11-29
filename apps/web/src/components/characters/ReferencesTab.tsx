"use client";
/* eslint-disable @next/next/no-img-element */
import { Anchor, Check, Columns2, Info, Loader2, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { Character, ReferenceImage, ReferenceKind } from "@/lib/contracts";
import { removeReference, setAnchor } from "@/lib/characterOps";
import { DEFAULT_EXPRESSIONS, DEFAULT_POSES } from "@/lib/engines/compiler";
import { findStyle } from "@/lib/engines/styles";
import { useRenderQueue } from "@/lib/renderQueue";
import { useStudio } from "@/lib/store";
import { ProvenanceBadge } from "../ProvenanceBadge";

const KIND_LABEL: Record<ReferenceKind, string> = { turnaround: "Turnarounds", expression: "Expressions", pose: "Poses", outfit: "Outfit sheets" };
const STATUS_CLS = { pending: "bg-raised text-fg", approved: "bg-sage-fill text-ink", rejected: "bg-accent text-ivory" } as const;

function SettingsTable({ refs }: { refs: ReferenceImage[] }) {
  const rows: [string, (r: ReferenceImage) => string][] = [
    ["Kind / label", (r) => `${r.kind} · ${r.label}`],
    ["Take", (r) => String(r.take)],
    ["Character version", (r) => `v${r.characterVersion}`],
    ["Style", (r) => findStyle(r.settings.styleId).name],
    ["Seed", (r) => String(r.settings.seed)],
    ["Sampler · steps · CFG", (r) => `${r.settings.sampler} · ${r.settings.steps} · ${r.settings.guidance}`],
    ["Size", (r) => `${r.settings.width}×${r.settings.height}`],
    ["IP-Adapter", (r) => (r.settings.ipAdapter ? `${r.settings.ipAdapterScale} ← ${r.settings.referenceId ?? "legacy anchor"}` : "off")],
    ["Prompt hash", (r) => r.settings.promptHash],
    ["Compiler", (r) => r.settings.compilerVersion],
    ["Provenance", (r) => `${r.asset.provenance.source} · ${r.asset.provenance.provider}`],
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-xs">
        <tbody className="divide-y divide-line">
          {rows.map(([k, f]) => {
            const vals = refs.map(f);
            const differs = refs.length > 1 && new Set(vals).size > 1;
            return (
              <tr key={k}>
                <th scope="row" className="py-1.5 pr-3 font-normal text-muted">
                  {k}
                </th>
                {vals.map((v, i) => (
                  <td key={i} className={`py-1.5 pr-3 font-mono ${differs ? "text-gold" : ""}`}>
                    {v}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ReferencesTab({ c, onMessage }: { c: Character; onMessage(err: string | null, ok: string): void }) {
  const { charOp } = useStudio();
  const { jobs, enqueueReference, reviewReference } = useRenderQueue();
  const [expression, setExpression] = useState(DEFAULT_EXPRESSIONS[1]);
  const [pose, setPose] = useState(DEFAULT_POSES[0]);
  const [outfitId, setOutfitId] = useState<string>(c.outfits[0]?.id ?? "");
  const [compare, setCompare] = useState<string[]>([]);
  const [details, setDetails] = useState<string | null>(null);

  const pending = jobs.filter((j) => j.target.kind === "reference" && j.target.characterId === c.id && (j.status === "queued" || j.status === "running")).length;
  const failed = jobs.filter((j) => j.target.kind === "reference" && j.target.characterId === c.id && j.status === "failed").at(-1);
  const anchored = c.references.some((r) => r.id === c.anchorReferenceId && r.status === "approved");

  const groups = useMemo(() => {
    const g = new Map<ReferenceKind, ReferenceImage[]>();
    for (const r of [...c.references].reverse()) g.set(r.kind, [...(g.get(r.kind) ?? []), r]);
    return g;
  }, [c.references]);

  function queue(kind: ReferenceKind, label: string, outfit: string | null = null) {
    const r = enqueueReference(c.id, { kind, label, outfitId: outfit });
    onMessage(typeof r === "string" ? r : null, `Queued ${kind} · ${label}. It appears below as pending when it finishes.`);
  }

  const compareRefs = compare.map((id) => c.references.find((r) => r.id === id)).filter(Boolean) as ReferenceImage[];

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="gen-h" className="card p-4">
        <h3 id="gen-h" className="label flex items-center gap-2">
          <Sparkles size={13} /> Generate references
        </h3>
        <p className="mt-1 text-xs text-muted">
          Start with a turnaround and approve one as the <strong className="text-fg">anchor</strong>: IP-Adapter conditions every expression, pose and panel on it. Matching seeds alone do not keep a character consistent.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="flex flex-col gap-2">
            <p className="text-sm">Turnaround</p>
            <button className="btn-primary" onClick={() => queue("turnaround", "front / three-quarter / back")}>
              Render turnaround
            </button>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="ref-expr" className="text-sm">
              Expression
            </label>
            <div className="flex gap-2">
              <input id="ref-expr" list="ref-expr-list" className="field min-w-0" value={expression} onChange={(e) => setExpression(e.target.value)} />
              <datalist id="ref-expr-list">
                {DEFAULT_EXPRESSIONS.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
              <button className="btn-ghost px-3" disabled={!expression.trim()} onClick={() => queue("expression", expression.trim())} title={anchored ? "Conditioned on the anchor" : "No anchor yet — will be text-only"}>
                Render
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="ref-pose" className="text-sm">
              Pose
            </label>
            <div className="flex gap-2">
              <input id="ref-pose" list="ref-pose-list" className="field min-w-0" value={pose} onChange={(e) => setPose(e.target.value)} />
              <datalist id="ref-pose-list">
                {DEFAULT_POSES.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
              <button className="btn-ghost px-3" disabled={!pose.trim()} onClick={() => queue("pose", pose.trim())}>
                Render
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="ref-outfit" className="text-sm">
              Outfit sheet
            </label>
            <div className="flex gap-2">
              <select id="ref-outfit" className="field min-w-0" value={outfitId} onChange={(e) => setOutfitId(e.target.value)} disabled={!c.outfits.length}>
                {c.outfits.length ? c.outfits.map((o) => <option key={o.id} value={o.id}>{o.name}</option>) : <option>No variants yet</option>}
              </select>
              <button className="btn-ghost px-3" disabled={!c.outfits.length || !outfitId} onClick={() => queue("outfit", c.outfits.find((o) => o.id === outfitId)?.name ?? outfitId, outfitId)} title={c.outfits.length ? "" : "Add an outfit variant in the Outfits tab first"}>
                Render
              </button>
            </div>
          </div>
        </div>
        {pending > 0 && (
          <p role="status" className="mt-3 flex items-center gap-2 text-xs text-muted">
            <Loader2 size={13} className="animate-spin text-gold" /> {pending} reference render{pending === 1 ? "" : "s"} in the queue…
          </p>
        )}
        {failed && <p role="alert" className="mt-3 text-xs text-accent">Last render failed: {failed.error}</p>}
      </section>

      {compareRefs.length === 2 && (
        <section aria-labelledby="cmp-h" className="card p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 id="cmp-h" className="label flex items-center gap-2">
              <Columns2 size={13} /> Compare
            </h3>
            <button className="btn-ghost min-h-8 px-3 text-xs" onClick={() => setCompare([])}>
              <X size={12} /> Close
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {compareRefs.map((r) => (
              <figure key={r.id}>
                <img src={r.asset.url} alt={`${c.name} ${r.kind} ${r.label}, take ${r.take}`} className="aspect-square w-full rounded-md border border-line bg-raised object-contain" />
                <figcaption className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                  {r.label} · take {r.take} · {r.status}
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-muted">Differences are highlighted in gold.</p>
          <SettingsTable refs={compareRefs} />
        </section>
      )}

      {c.references.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-8 text-center">
          <p className="font-display text-xl">No references yet.</p>
          <p className="mt-1 text-sm text-muted">Render a turnaround to start {c.name}&apos;s reference gallery.</p>
        </div>
      ) : (
        (["turnaround", "expression", "pose", "outfit"] as ReferenceKind[]).map((kind) => {
          const refs = groups.get(kind);
          if (!refs?.length) return null;
          return (
            <section key={kind} aria-labelledby={`g-${kind}`}>
              <h3 id={`g-${kind}`} className="label mb-2">
                {KIND_LABEL[kind]} · {refs.length}
              </h3>
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {refs.map((r) => {
                  const isAnchor = r.id === c.anchorReferenceId;
                  const comparing = compare.includes(r.id);
                  return (
                    <li key={r.id} className={`card overflow-hidden ${isAnchor ? "ring-2 ring-gold" : ""}`}>
                      <figure className="relative">
                        <img src={r.asset.url} alt={`${c.name} ${r.kind}: ${r.label}, take ${r.take}`} className="aspect-square w-full bg-raised object-contain" loading="lazy" />
                        <span className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_CLS[r.status]}`}>{r.status}</span>
                        {isAnchor && (
                          <span className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-gold-fill px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                            <Anchor size={10} /> anchor
                          </span>
                        )}
                        <ProvenanceBadge p={r.asset.provenance} className="absolute bottom-1.5 left-1.5" />
                      </figure>
                      <div className="p-2.5">
                        <p className="truncate text-sm" title={r.label}>
                          {r.label}
                        </p>
                        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                          take {r.take} · v{r.characterVersion} · {findStyle(r.settings.styleId).name}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {r.status !== "approved" && (
                            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => onMessage(reviewReference(c.id, r.id, "approved"), "Approved.")} aria-label={`Approve ${r.label} take ${r.take}`}>
                              <Check size={12} /> Approve
                            </button>
                          )}
                          {r.status !== "rejected" && (
                            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => onMessage(reviewReference(c.id, r.id, "rejected"), "Rejected.")} aria-label={`Reject ${r.label} take ${r.take}`}>
                              <X size={12} /> Reject
                            </button>
                          )}
                          {r.status === "approved" && !isAnchor && (
                            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => onMessage(charOp(c.id, (x) => setAnchor(x, r.id)), "Anchor set. Commit a version to use it in renders.")} aria-label={`Use ${r.label} take ${r.take} as anchor`}>
                              <Anchor size={12} /> Anchor
                            </button>
                          )}
                          <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => queue(r.kind, r.label, r.outfitId)} aria-label={`Regenerate ${r.label}`} title="Render a new take">
                            <RefreshCw size={12} />
                          </button>
                          <button
                            className={`btn-ghost min-h-8 px-2 text-xs ${comparing ? "border-gold text-gold" : ""}`}
                            aria-pressed={comparing}
                            onClick={() => setCompare((xs) => (comparing ? xs.filter((x) => x !== r.id) : [...xs.slice(-1), r.id]))}
                            aria-label={`Compare ${r.label} take ${r.take}`}
                            title="Select two to compare"
                          >
                            <Columns2 size={12} />
                          </button>
                          <button className="btn-ghost min-h-8 px-2 text-xs" aria-expanded={details === r.id} onClick={() => setDetails(details === r.id ? null : r.id)} aria-label={`Generation settings for ${r.label} take ${r.take}`}>
                            <Info size={12} />
                          </button>
                          {r.status === "rejected" && (
                            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => onMessage(charOp(c.id, (x) => removeReference(x, r.id)), "Deleted.")} aria-label={`Delete ${r.label} take ${r.take}`}>
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                        {details === r.id && (
                          <div className="mt-2 border-t border-line pt-2">
                            <SettingsTable refs={[r]} />
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
