"use client";
/* eslint-disable @next/next/no-img-element */
import { BadgeCheck, GitCommitHorizontal, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import type { Character } from "@/lib/contracts";
import { unpublishedChanges } from "@/lib/characterOps";
import { anchorFor } from "@/lib/engines/compiler";
import { useStudio } from "@/lib/store";
import { IdentityTab } from "./IdentityTab";
import { ReferencesTab } from "./ReferencesTab";
import { OutfitsTab, ScenesTab, VersionsTab } from "./CharacterMiscTabs";

const TABS = [
  { id: "identity", label: "Identity" },
  { id: "references", label: "References" },
  { id: "outfits", label: "Outfits" },
  { id: "versions", label: "Versions" },
  { id: "scenes", label: "Scenes & continuity" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function Thumb({ c, size = 44 }: { c: Character; size?: number }) {
  const a = anchorFor(c);
  return a ? (
    <img src={a.url} alt="" width={size} height={size} className="shrink-0 rounded-md border border-line bg-raised object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 overflow-hidden rounded-md border border-line" style={{ width: size, height: size }} aria-hidden>
      {c.dna.palette.slice(0, 4).map((h, i) => (
        <span key={i} className="h-full flex-1" style={{ background: h }} />
      ))}
    </span>
  );
}

export function CharacterStudio() {
  const { screenplay: sp, commitCharacter, lockCharacter } = useStudio();
  const [selectedId, setSelectedId] = useState(sp.characters[0]?.id ?? "");
  const [tab, setTab] = useState<Tab>("identity");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const c = sp.characters.find((x) => x.id === selectedId) ?? sp.characters[0];
  if (!c) return <p className="text-sm text-muted">This screenplay has no characters yet. Add a cast in the Screenplay module.</p>;
  const published = sp.bible?.characters.find((x) => x.id === c.id);
  const changes = unpublishedChanges(c, published);

  const report = (err: string | null, ok: string) => setMsg(err ? { kind: "err", text: err } : { kind: "ok", text: ok });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      {/* Character picker: vertical list on desktop, scrollable chips on mobile */}
      <nav aria-label="Characters" className="min-w-0">
        <p className="label mb-2 hidden lg:block">Cast</p>
        <ul className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {sp.characters.map((x) => {
            const pub = sp.bible?.characters.find((b) => b.id === x.id);
            const dirty = unpublishedChanges(x, pub).length > 0;
            return (
              <li key={x.id} className="shrink-0">
                <button
                  onClick={() => {
                    setSelectedId(x.id);
                    setMsg(null);
                  }}
                  aria-current={x.id === c.id ? "true" : undefined}
                  className={`flex w-full items-center gap-3 rounded-lg border px-2.5 py-2 text-left transition ${x.id === c.id ? "border-gold bg-raised" : "border-line hover:border-muted"}`}
                >
                  <Thumb c={x} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-display text-lg leading-tight">
                      {x.name} {x.locked && <Lock size={12} className="text-gold" aria-label="locked" />}
                    </span>
                    <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                      v{x.version} · {dirty ? "draft" : "published"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <section className="min-w-0" aria-labelledby="cs-name">
        <header className="flex flex-wrap items-start gap-4 border-b border-line pb-4">
          <Thumb c={c} size={64} />
          <div className="min-w-[11rem] flex-1">
            <p className="eyebrow">Character DNA</p>
            <h2 id="cs-name" className="mt-1 font-display text-3xl leading-none sm:text-4xl">
              {c.name}
            </h2>
            <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              {c.role} · {c.species} · v{c.version} · {c.references.filter((r) => r.status === "approved").length} approved refs
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={c.locked ? "btn-primary" : "btn-ghost"}
              aria-pressed={c.locked}
              onClick={() => {
                if (c.locked && !confirm(`Unlock ${c.name}? Appearance edits will be allowed until you lock again.`)) return;
                report(lockCharacter(c.id, !c.locked), c.locked ? "Unlocked. Edits stay in draft until you commit." : "Locked and published to the Production Bible.");
              }}
              title={c.locked ? "Appearance is locked" : "Lock appearance (requires a committed version)"}
            >
              {c.locked ? <Lock size={14} /> : <LockOpen size={14} />} {c.locked ? "Locked" : "Lock appearance"}
            </button>
          </div>
        </header>

        <div
          role="status"
          className={`mt-4 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm ${changes.length ? "border-gold/50 bg-gold-fill/10" : "border-line bg-surface"}`}
        >
          {changes.length ? (
            <>
              <span className="min-w-0 flex-1">
                <strong className="font-medium">Draft not used in renders yet.</strong> <span className="text-muted">Changed: {changes.join(", ")}.</span>
              </span>
              <form
                className="flex w-full flex-wrap gap-2 sm:w-auto"
                onSubmit={(e) => {
                  e.preventDefault();
                  report(commitCharacter(c.id, note), `Committed v${c.versions.length + 1} and published to the Production Bible.`);
                  setNote("");
                }}
              >
                <label htmlFor="commit-note" className="sr-only">
                  Version note
                </label>
                <input id="commit-note" className="field min-w-0 flex-1 py-1.5 sm:w-56" placeholder="Version note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                <button className="btn-primary min-h-9 px-4">
                  <GitCommitHorizontal size={14} /> Commit v{c.versions.length + 1}
                </button>
              </form>
            </>
          ) : (
            <span className="flex items-center gap-2 text-sage">
              <BadgeCheck size={15} /> Published: renders use this exact identity (v{c.version}).
            </span>
          )}
        </div>
        {msg && (
          <p role={msg.kind === "err" ? "alert" : "status"} className={`mt-2 text-sm ${msg.kind === "err" ? "text-accent" : "text-sage"}`}>
            {msg.text}
          </p>
        )}

        <div role="tablist" aria-label="Character Studio" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`cs-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="cs-panel"
              onClick={() => setTab(t.id)}
              className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm transition ${tab === t.id ? "border-gold text-fg" : "border-transparent text-muted hover:text-fg"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div id="cs-panel" role="tabpanel" aria-labelledby={`cs-tab-${tab}`} className="pt-5">
          {tab === "identity" && <IdentityTab c={c} onMessage={report} />}
          {tab === "references" && <ReferencesTab c={c} onMessage={report} />}
          {tab === "outfits" && <OutfitsTab c={c} onMessage={report} />}
          {tab === "versions" && <VersionsTab c={c} onMessage={report} />}
          {tab === "scenes" && <ScenesTab c={c} />}
        </div>
      </section>
    </div>
  );
}
