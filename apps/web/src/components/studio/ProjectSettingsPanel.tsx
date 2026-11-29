"use client";
import { ART_STYLES, findStyle } from "@/lib/engines/styles";
import type { ProjectAspect, ProjectKind } from "@/lib/db";
import { useStudio } from "@/lib/store";

const KINDS: { id: ProjectKind; label: string }[] = [
  { id: "comic", label: "Comic" },
  { id: "webcomic", label: "Webcomic" },
  { id: "motion", label: "Motion comic" },
];

const ASPECTS: Record<ProjectKind, { id: ProjectAspect; label: string }[]> = {
  comic: [
    { id: "page", label: "Page (print)" },
    { id: "16:9", label: "Landscape 16:9" },
  ],
  webcomic: [
    { id: "webtoon", label: "Vertical (webtoon)" },
    { id: "9:16", label: "Phone 9:16" },
  ],
  motion: [
    { id: "16:9", label: "Cinema 16:9" },
    { id: "9:16", label: "Vertical 9:16" },
    { id: "1:1", label: "Square 1:1" },
  ],
};

const LANGS = ["en", "es", "fr", "de", "it", "pt", "ja"];

export function ProjectSettingsPanel({ onClose }: { onClose(): void }) {
  const { screenplay, settings, setSettings, setTitle, setStyle } = useStudio();

  return (
    <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(e) => { e.preventDefault(); onClose(); }}>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className="label">Title</span>
        <input className="field" value={screenplay.title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">Kind</span>
        <select className="field" value={settings.kind} onChange={(e) => {
          const kind = e.target.value as ProjectKind;
          const aspect = ASPECTS[kind][0].id;
          setSettings({ kind, aspect });
        }}>
          {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">Aspect</span>
        <select className="field" value={settings.aspect} onChange={(e) => setSettings({ aspect: e.target.value as ProjectAspect })}>
          {ASPECTS[settings.kind].map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="label">Language</span>
        <select className="field" value={settings.language} onChange={(e) => setSettings({ language: e.target.value })}>
          {LANGS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className="label">Art style</span>
        <select className="field" value={findStyle(settings.styleId).id} onChange={(e) => setStyle(e.target.value)}>
          {ART_STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <div className="flex items-end sm:col-span-3 sm:justify-end">
        <button type="submit" className="btn-ghost">Close</button>
      </div>
    </form>
  );
}
