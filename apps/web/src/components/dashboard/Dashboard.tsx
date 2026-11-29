"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Copy, Download, FilePlus2, HelpCircle, Pencil, Search, Sparkles, Trash2, Upload, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { StoryInputSchema, ScreenplaySchema } from "@/lib/contracts";
import { deleteProject, duplicateProject, getAppSettings, listProjects, renameProject, saveProject, setAppSettings, type ProjectRecord } from "@/lib/db";
import { newProject } from "@/lib/projects";
import { SAMPLES } from "@/lib/samples";
import { useStudio } from "@/lib/store";
import { nowIso } from "@/lib/engines/util";
import { CoverThumb } from "./CoverThumb";
import { NewProjectDialog } from "./NewProjectDialog";

const ImportSchema = z.object({ format: z.literal("cineink-project@1"), input: StoryInputSchema, screenplay: ScreenplaySchema });

type SortKey = "updated" | "created" | "title";
type Status = { kind: "ok" | "err"; message: string } | null;

function formatRelative(iso: string): string {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)} d ago`;
  return d.toLocaleDateString();
}

const KIND_FILTERS = [
  { id: "all", label: "All" },
  { id: "comic", label: "Comics" },
  { id: "webcomic", label: "Webcomics" },
  { id: "motion", label: "Motion" },
] as const;

export function Dashboard() {
  const router = useRouter();
  const loadRecord = useStudio((s) => s.loadRecord);
  const [items, setItems] = useState<ProjectRecord[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [dialog, setDialog] = useState(false);
  const [filter, setFilter] = useState<(typeof KIND_FILTERS)[number]["id"]>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("updated");
  const [showOnboarding, setShowOnboarding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await listProjects();
      setItems(list);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // Hydrate once from IndexedDB on mount.
    let cancelled = false;
    (async () => {
      try {
        const [list, app] = await Promise.all([listProjects(), getAppSettings()]);
        if (!cancelled) {
          setItems(list);
          setShowOnboarding(!app?.onboarded);
        }
      } catch (e) {
        if (!cancelled) setErr((e as Error).message);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    if (!items) return null;
    const q = query.trim().toLowerCase();
    let list = items;
    if (filter !== "all") list = list.filter((p) => p.settings.kind === filter);
    if (q) list = list.filter((p) => p.title.toLowerCase().includes(q) || p.screenplay.logline.toLowerCase().includes(q));
    const sorted = [...list];
    if (sort === "title") sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "created") sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    else sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return sorted;
  }, [items, filter, query, sort]);

  const recent = useMemo(() => items?.slice(0, 4) ?? [], [items]);

  function open(rec: ProjectRecord) {
    loadRecord({ ...rec, openedAt: nowIso() });
    saveProject({ ...rec, openedAt: nowIso() }).catch(() => {});
    router.push(`/studio?p=${encodeURIComponent(rec.id)}`);
  }

  async function createNew(v: { title: string; kind: Parameters<typeof newProject>[0]["kind"]; language: string }) {
    const rec = newProject({ title: v.title, kind: v.kind, language: v.language });
    await saveProject(rec);
    setDialog(false);
    setStatus({ kind: "ok", message: `Created “${rec.title}”.` });
    open(rec);
  }

  async function openSample(sampleId: string) {
    const s = SAMPLES.find((x) => x.id === sampleId);
    if (!s) return;
    const rec = s.build();
    await saveProject(rec);
    setStatus({ kind: "ok", message: `Copied “${s.title}” into your library.` });
    await refresh();
    open(rec);
  }

  async function renameAction(rec: ProjectRecord) {
    const title = prompt("New title", rec.title)?.trim();
    if (!title || title === rec.title) return;
    const updated = await renameProject(rec.id, title);
    if (updated) {
      setStatus({ kind: "ok", message: "Renamed." });
      await refresh();
    }
  }

  async function duplicateAction(rec: ProjectRecord) {
    const copy = await duplicateProject(rec.id);
    if (copy) {
      setStatus({ kind: "ok", message: `Duplicated to “${copy.title}”.` });
      await refresh();
    }
  }

  async function deleteAction(rec: ProjectRecord) {
    if (!confirm(`Delete “${rec.title}” from this device? This cannot be undone.`)) return;
    await deleteProject(rec.id);
    setStatus({ kind: "ok", message: "Deleted." });
    await refresh();
  }

  async function exportAction(rec: ProjectRecord) {
    const blob = new Blob([JSON.stringify({ format: "cineink-project@1", input: rec.input, screenplay: rec.screenplay }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rec.id}.cineink.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importAction(f: File) {
    try {
      const parsed = ImportSchema.parse(JSON.parse(await f.text()));
      const rec = newProject({ title: parsed.screenplay.title, kind: "comic" });
      rec.input = parsed.input;
      rec.screenplay = { ...parsed.screenplay, id: rec.screenplay.id };
      rec.title = parsed.screenplay.title;
      await saveProject(rec);
      setStatus({ kind: "ok", message: `Imported “${rec.title}”.` });
      await refresh();
    } catch (e) {
      setStatus({ kind: "err", message: `Not a valid Cineink project: ${(e as Error).message.slice(0, 140)}` });
    }
  }

  async function dismissOnboarding() {
    const app = (await getAppSettings()) ?? {};
    await setAppSettings({ ...app, onboarded: true });
    setShowOnboarding(false);
  }

  return (
    <div className="container-cine py-10 sm:py-14">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Your studio</p>
          <h1 className="mt-2 font-display text-5xl">Dashboard</h1>
          <p className="mt-3 max-w-xl text-sm text-muted">
            Projects live on this device in your browser. Nothing is uploaded. You can export a project as JSON any time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Import
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && (importAction(e.target.files[0]), (e.target.value = ""))} />
          <button className="btn-primary" onClick={() => setDialog(true)}>
            <FilePlus2 size={15} /> New project
          </button>
        </div>
      </header>

      {status && (
        <p role="status" className={`mt-4 rounded-md border px-3 py-2 text-sm ${status.kind === "ok" ? "border-sage/40 text-sage" : "border-accent/40 text-accent"}`}>
          {status.message}
        </p>
      )}

      {showOnboarding && (
        <section aria-labelledby="onb-h" className="mt-8 grid gap-4 rounded-lg border border-line bg-surface p-5 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="eyebrow flex items-center gap-2"><Sparkles size={13} /> Welcome</p>
            <h2 id="onb-h" className="mt-1 font-display text-2xl">Three steps to your first scene.</h2>
            <ol className="mt-3 grid gap-3 text-sm text-muted sm:grid-cols-3">
              <li><strong className="text-fg">1.</strong> Open a sample project — it copies into your library.</li>
              <li><strong className="text-fg">2.</strong> Edit the screenplay and watch the storyboard update.</li>
              <li><strong className="text-fg">3.</strong> Export a JSON draft, PDF or a motion comic.</li>
            </ol>
          </div>
          <button className="btn-ghost justify-self-start md:justify-self-end" onClick={dismissOnboarding} aria-label="Dismiss onboarding">
            <X size={14} /> Got it
          </button>
        </section>
      )}

      {items === null && !err && <p className="mt-10 text-sm text-muted">Loading…</p>}
      {err && <p className="mt-10 text-sm text-accent">Could not read your library: {err}</p>}

      {items && items.length > 0 && recent.length > 0 && (
        <section aria-labelledby="recent-h" className="mt-10">
          <h2 id="recent-h" className="label">Recent</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {recent.map((p) => (
              <li key={p.id}>
                <button onClick={() => open(p)} className="group w-full text-left">
                  <CoverThumb rec={p} />
                  <p className="mt-2 truncate font-display text-lg group-hover:text-gold">{p.title}</p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Updated {formatRelative(p.updatedAt)}</p>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="projects-h" className="mt-10">
        <div className="flex flex-wrap items-end gap-3 border-b border-line pb-3">
          <h2 id="projects-h" className="label mr-auto">Projects</h2>
          <div className="flex items-center gap-2">
            <label htmlFor="q" className="sr-only">Search projects</label>
            <div className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm">
              <Search size={14} className="text-muted" />
              <input id="q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title or logline" className="w-40 bg-transparent outline-none placeholder:text-muted/60 sm:w-56" />
            </div>
            <label htmlFor="sort" className="sr-only">Sort</label>
            <select id="sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs">
              <option value="updated">Last updated</option>
              <option value="created">Date created</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>
        </div>
        <div role="tablist" aria-label="Filter by project kind" className="mt-4 flex flex-wrap gap-1">
          {KIND_FILTERS.map((k) => (
            <button key={k.id} role="tab" aria-selected={filter === k.id} onClick={() => setFilter(k.id)} className={`rounded-full border px-3 py-1 text-xs transition ${filter === k.id ? "border-gold bg-gold-fill text-ink" : "border-line text-muted hover:text-fg"}`}>
              {k.label}
            </button>
          ))}
        </div>

        {filtered?.length === 0 ? (
          <div className="mt-8 rounded-lg border border-dashed border-line p-10 text-center">
            {items && items.length > 0 ? (
              <>
                <p className="font-display text-xl">No projects match that filter.</p>
                <button className="btn-ghost mt-3" onClick={() => { setFilter("all"); setQuery(""); }}>Clear filters</button>
              </>
            ) : (
              <>
                <p className="font-display text-2xl">Nothing saved yet.</p>
                <p className="mt-2 text-sm text-muted">Start blank, import a .cineink.json file, or try a sample below.</p>
                <button className="btn-primary mt-4" onClick={() => setDialog(true)}>
                  <FilePlus2 size={15} /> New project
                </button>
              </>
            )}
          </div>
        ) : (
          <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered?.map((p) => (
              <li key={p.id} className="card flex flex-col overflow-hidden">
                <button onClick={() => open(p)} className="group block text-left" aria-label={`Open ${p.title}`}>
                  <CoverThumb rec={p} />
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="truncate font-display text-xl">{p.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">{p.screenplay.logline || "No logline yet."}</p>
                  <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    {p.screenplay.scenes.length} scenes · {p.screenplay.characters.length} characters · updated {formatRelative(p.updatedAt)}
                  </p>
                  <div className="mt-auto flex items-center gap-1 pt-3">
                    <button className="btn-ghost flex-1 py-1.5" onClick={() => open(p)}>
                      <Pencil size={12} /> Open
                    </button>
                    <Link className="btn-ghost py-1.5 px-3" href={`/read?project=${encodeURIComponent(p.id)}`} aria-label={`Read ${p.title}`} title="Read">
                      <BookOpen size={12} />
                    </Link>
                    <button className="btn-ghost py-1.5 px-3" onClick={() => renameAction(p)} aria-label={`Rename ${p.title}`} title="Rename">
                      <Pencil size={12} />
                    </button>
                    <button className="btn-ghost py-1.5 px-3" onClick={() => duplicateAction(p)} aria-label={`Duplicate ${p.title}`} title="Duplicate">
                      <Copy size={12} />
                    </button>
                    <button className="btn-ghost py-1.5 px-3" onClick={() => exportAction(p)} aria-label={`Export ${p.title}`} title="Export JSON">
                      <Download size={12} />
                    </button>
                    <button className="btn-ghost py-1.5 px-3" onClick={() => deleteAction(p)} aria-label={`Delete ${p.title}`} title="Delete">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="samples-h" className="mt-14">
        <div className="flex items-end justify-between">
          <h2 id="samples-h" className="label">Sample projects</h2>
          <Link href="/about" className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted hover:text-fg">
            <HelpCircle size={11} className="mr-1 inline" /> How these samples work
          </Link>
        </div>
        <p className="mt-2 max-w-xl text-xs text-muted">
          Opening a sample creates a fresh, editable copy in your library. The shared sample itself never changes.
        </p>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SAMPLES.map((s) => (
            <li key={s.id} className="card flex flex-col p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{s.settings.kind}</p>
              <p className="mt-1 font-display text-2xl">{s.title}</p>
              <p className="mt-2 flex-1 text-sm text-muted">{s.logline}</p>
              <button className="btn-primary mt-4" onClick={() => openSample(s.id)}>
                Copy to library & open
              </button>
            </li>
          ))}
        </ul>
      </section>

      <NewProjectDialog open={dialog} onClose={() => setDialog(false)} onCreate={createNew} />
    </div>
  );
}
