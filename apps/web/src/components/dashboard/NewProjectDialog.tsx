"use client";
import { BookOpen, Film, Rows3, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ProjectKind } from "@/lib/db";

const KINDS: { id: ProjectKind; title: string; desc: string; Icon: typeof BookOpen }[] = [
  { id: "comic", title: "Comic", desc: "Printable pages with up to six panels each.", Icon: BookOpen },
  { id: "webcomic", title: "Webcomic", desc: "Vertical scrolling for phones and tablets.", Icon: Rows3 },
  { id: "motion", title: "Motion comic", desc: "Narrated video with camera moves.", Icon: Film },
];

const LANGS = ["en", "es", "fr", "de", "it", "pt", "ja"];

export function NewProjectDialog({ open, onClose, onCreate }: { open: boolean; onClose(): void; onCreate(v: { title: string; kind: ProjectKind; language: string }): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ProjectKind>("comic");
  const [language, setLanguage] = useState("en");

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // reset each time
      setTitle("");
      setKind("comic");
      setLanguage("en");
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="new-project-title"
      onClose={onClose}
      className="m-auto w-[min(540px,calc(100vw-1.5rem))] rounded-xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/60"
      onClick={(e) => e.target === ref.current && ref.current?.close()}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          onCreate({ title: title.trim(), kind, language });
        }}
        className="flex flex-col gap-5 p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">New project</p>
            <h2 id="new-project-title" className="mt-1 font-display text-3xl">What are you making?</h2>
          </div>
          <button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="rounded-full p-1 text-muted hover:text-fg">
            <X size={18} />
          </button>
        </div>

        <div>
          <label htmlFor="np-title" className="label">Working title</label>
          <input id="np-title" className="field" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. The Quiet Door" maxLength={120} required />
        </div>

        <div>
          <p className="label">Kind</p>
          <div role="radiogroup" aria-label="Project kind" className="grid gap-2 sm:grid-cols-3">
            {KINDS.map((k) => (
              <label key={k.id} className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 transition ${kind === k.id ? "border-gold bg-raised" : "border-line hover:border-muted"}`}>
                <input type="radio" name="kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} className="sr-only" />
                <k.Icon size={18} className="text-gold" />
                <span className="font-display text-lg leading-none">{k.title}</span>
                <span className="text-xs text-muted">{k.desc}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="np-lang" className="label">Language</label>
          <select id="np-lang" className="field" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className="btn-ghost">Cancel</button>
          <button type="submit" className="btn-primary" disabled={!title.trim()}>Create project</button>
        </div>
      </form>
    </dialog>
  );
}
