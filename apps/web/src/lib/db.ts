/**
 * Projects: IndexedDB persistence via idb. Browser-only.
 *
 * v1 stored the screenplay only. v2 adds project settings (kind, style, aspect,
 * language, cover, timestamps) and a separate `settings` store for the onboarded
 * flag and recent-projects list. Existing v1 records are auto-upgraded on open.
 */
import { openDB, type IDBPDatabase } from "idb";
import { ScreenplaySchema, type Screenplay, type StoryInput } from "./contracts";
import { DEFAULT_INFERENCE, type InferenceSettings } from "./engines/compiler";
import { upgradeStyle } from "./engines/styles";
import { nowIso, hashString } from "./engines/util";

export type ProjectKind = "comic" | "webcomic" | "motion";
export type ProjectAspect = "page" | "webtoon" | "16:9" | "9:16" | "1:1";

export interface ProjectSettings {
  kind: ProjectKind;
  aspect: ProjectAspect;
  language: string; // BCP-47
  styleId: string; // ArtStyle id
  cover: string | null; // asset URL or data: URL
  /** SDXL inference settings (Prompt 5). Optional so older records load. */
  inference?: InferenceSettings;
}

export interface ProjectRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  openedAt: string;
  version: number; // bump per autosave
  settings: ProjectSettings;
  input: StoryInput;
  screenplay: Screenplay;
  // Marks projects that started from a shared sample so the UI can say so.
  derivedFromSample?: string;
}

interface AppSettings {
  onboarded?: boolean;
  recentIds?: string[];
}

const KEY_APP = "app";

let dbp: Promise<IDBPDatabase> | null = null;
/** Test-only: drop the cached connection so a fresh IDBPDatabase is opened next call. */
export async function __resetDb(): Promise<void> {
  if (dbp) {
    try { (await dbp).close(); } catch {}
    dbp = null;
  }
}
function db() {
  dbp ??= openDB("cineink", 3, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        const s = d.createObjectStore("projects", { keyPath: "id" });
        s.createIndex("updatedAt", "updatedAt");
      }
      if (oldVersion < 2) {
        d.createObjectStore("settings");
        // The v1 records are missing the new fields; migrate on read below.
      }
      if (oldVersion < 3) {
        // v3 (Prompt 9b): voices synthesised in the browser, keyed by screenplay id.
        d.createObjectStore("voices");
      }
    },
  });
  return dbp;
}

function migrate(rec: ProjectRecord | (Omit<ProjectRecord, "settings" | "createdAt" | "openedAt" | "version"> & Partial<ProjectRecord>)): ProjectRecord {
  // Backfill fields missing from v1 records.
  const anyRec = rec as ProjectRecord;
  if (!anyRec.settings) anyRec.settings = defaultSettings(anyRec.screenplay);
  if (!anyRec.createdAt) anyRec.createdAt = anyRec.updatedAt;
  if (!anyRec.openedAt) anyRec.openedAt = anyRec.updatedAt;
  if (typeof anyRec.version !== "number") anyRec.version = 1;
  if (!anyRec.settings.inference) anyRec.settings = { ...anyRec.settings, inference: { ...DEFAULT_INFERENCE } };
  anyRec.screenplay = normalizeScreenplay(anyRec.screenplay);
  return anyRec;
}

/**
 * Fill Prompt-5 defaults (character references/versions/outfits, scene outfits,
 * structured art-style fields) on screenplays saved by older versions. Invalid
 * data is returned untouched so the UI's validation banner can explain it.
 */
export function normalizeScreenplay(sp: Screenplay): Screenplay {
  const parsed = ScreenplaySchema.safeParse(sp);
  if (!parsed.success) return sp;
  const out = parsed.data;
  out.style = upgradeStyle(out.style);
  if (out.bible) out.bible = { ...out.bible, illustrationStyle: upgradeStyle(out.bible.illustrationStyle) };
  return out;
}

export function defaultSettings(sp?: Screenplay): ProjectSettings {
  return { kind: "comic", aspect: "page", language: "en", styleId: sp?.style.id ?? "ink-lantern", cover: null, inference: { ...DEFAULT_INFERENCE } };
}

export async function saveProject(rec: ProjectRecord): Promise<void> {
  ScreenplaySchema.parse(rec.screenplay);
  await (await db()).put("projects", rec);
  await touchRecent(rec.id);
}

export async function listProjects(): Promise<ProjectRecord[]> {
  const all = (await (await db()).getAll("projects")) as ProjectRecord[];
  return all.map(migrate).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProject(id: string): Promise<ProjectRecord | undefined> {
  const r = (await (await db()).get("projects", id)) as ProjectRecord | undefined;
  return r ? migrate(r) : undefined;
}

export async function deleteProject(id: string): Promise<void> {
  const rec = (await (await db()).get("projects", id)) as ProjectRecord | undefined;
  await (await db()).delete("projects", id);
  // Remove that project's browser-synthesised voices too.
  if (rec?.screenplay?.id) await (await db()).delete("voices", rec.screenplay.id);
  const app = (await getAppSettings()) ?? {};
  if (app.recentIds?.includes(id)) await setAppSettings({ ...app, recentIds: app.recentIds.filter((x) => x !== id) });
}

export async function renameProject(id: string, title: string): Promise<ProjectRecord | undefined> {
  const r = await getProject(id);
  if (!r) return;
  const updated: ProjectRecord = { ...r, title, screenplay: { ...r.screenplay, title }, updatedAt: nowIso(), version: r.version + 1 };
  await saveProject(updated);
  return updated;
}

export async function duplicateProject(id: string, newTitle?: string): Promise<ProjectRecord | undefined> {
  const r = await getProject(id);
  if (!r) return;
  const copy = cloneProject(r, { title: newTitle ?? `${r.title} · copy`, derivedFromSample: r.derivedFromSample });
  await saveProject(copy);
  return copy;
}

/** Deep-clone a project with fresh id and timestamps. Scene/panel ids get the new project prefix. */
export function cloneProject(src: ProjectRecord, override: Partial<ProjectRecord> & { title?: string } = {}): ProjectRecord {
  const now = nowIso();
  const newId = override.id ?? `proj-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
  const title = override.title ?? src.title;
  const oldPrefix = src.screenplay.id;
  const sp: Screenplay = structuredClone(src.screenplay);
  sp.id = newId;
  sp.title = title;
  for (const scene of sp.scenes) {
    scene.id = scene.id.replace(oldPrefix, newId);
    for (const panel of scene.panels) panel.id = panel.id.replace(oldPrefix, newId);
  }
  return {
    ...src,
    ...override,
    id: newId,
    title,
    createdAt: now,
    updatedAt: now,
    openedAt: now,
    version: 1,
    input: { ...src.input, title },
    screenplay: sp,
  };
}

export function createFromScreenplay(input: StoryInput, sp: Screenplay, settings?: Partial<ProjectSettings>, meta?: { derivedFromSample?: string }): ProjectRecord {
  const now = nowIso();
  const id = sp.id.startsWith("proj-") ? sp.id : `proj-${hashString(sp.id + now).toString(36)}`;
  return {
    id,
    title: sp.title,
    createdAt: now,
    updatedAt: now,
    openedAt: now,
    version: 1,
    settings: { ...defaultSettings(sp), ...settings },
    input,
    screenplay: { ...sp, id },
    derivedFromSample: meta?.derivedFromSample,
  };
}

export async function getAppSettings(): Promise<AppSettings | undefined> {
  return (await (await db()).get("settings", KEY_APP)) as AppSettings | undefined;
}

export async function setAppSettings(s: AppSettings): Promise<void> {
  await (await db()).put("settings", s, KEY_APP);
}

export async function touchRecent(id: string, limit = 6): Promise<void> {
  const app = (await getAppSettings()) ?? {};
  const list = [id, ...(app.recentIds ?? []).filter((x) => x !== id)].slice(0, limit);
  await setAppSettings({ ...app, recentIds: list });
}

export async function recentProjects(limit = 4): Promise<ProjectRecord[]> {
  const app = await getAppSettings();
  const ids = (app?.recentIds ?? []).slice(0, limit);
  const all = await Promise.all(ids.map((id) => getProject(id)));
  return all.filter((x): x is ProjectRecord => Boolean(x));
}

// ---------------------------------------------------------------------------
// Browser-synthesised voices (Prompt 9b)
// ---------------------------------------------------------------------------

export interface StoredVoices {
  /** VoiceTrack JSON with relative file names as URLs. */
  track: unknown;
  files: Record<string, Blob>;
  savedAt: string;
}

export async function saveVoices(screenplayId: string, rec: StoredVoices): Promise<void> {
  await (await db()).put("voices", rec, screenplayId);
}

export async function loadVoices(screenplayId: string): Promise<StoredVoices | undefined> {
  return (await (await db()).get("voices", screenplayId)) as StoredVoices | undefined;
}

export async function deleteVoices(screenplayId: string): Promise<void> {
  await (await db()).delete("voices", screenplayId);
}
