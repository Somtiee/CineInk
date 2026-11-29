// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { __resetDb } from "./db";
import { beforeEach, describe, expect, it } from "vitest";
import {
  cloneProject,
  createFromScreenplay,
  defaultSettings,
  deleteProject,
  duplicateProject,
  getAppSettings,
  getProject,
  listProjects,
  recentProjects,
  renameProject,
  saveProject,
  setAppSettings,
  touchRecent,
} from "./db";
import { buildDemoScreenplay } from "./demo/project";
import { DEMO_STORY } from "./demo/story";
import { newProject } from "./projects";

async function freshIDB() {
  await __resetDb();
  const { indexedDB } = globalThis as typeof globalThis & { indexedDB: IDBFactory };
  await new Promise<void>((res, rej) => {
    const req = indexedDB.deleteDatabase("cineink");
    req.onsuccess = () => res();
    req.onerror = () => rej(new Error("delete failed"));
    req.onblocked = () => res();
  });
}

beforeEach(async () => {
  await freshIDB();
});

describe("projects persistence", () => {
  it("saves, lists, reads and deletes projects", async () => {
    const sp = buildDemoScreenplay();
    const rec = createFromScreenplay(DEMO_STORY, sp);
    await saveProject(rec);

    const list = await listProjects();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(rec.id);
    expect(list[0].settings.kind).toBe("comic");

    const got = await getProject(rec.id);
    expect(got?.title).toBe(rec.title);

    await deleteProject(rec.id);
    expect(await listProjects()).toHaveLength(0);
  });

  it("renames a project and bumps version", async () => {
    const rec = newProject({ title: "A", kind: "comic" });
    await saveProject(rec);
    const r2 = await renameProject(rec.id, "B");
    expect(r2?.title).toBe("B");
    expect(r2?.screenplay.title).toBe("B");
    expect(r2?.version).toBe(rec.version + 1);
  });

  it("duplicates a project with a new id, keeping the content", async () => {
    const rec = newProject({ title: "Twin", kind: "comic" });
    await saveProject(rec);
    const copy = await duplicateProject(rec.id);
    expect(copy).toBeTruthy();
    expect(copy!.id).not.toBe(rec.id);
    expect(copy!.title).toBe("Twin · copy");
    expect(copy!.screenplay.id).toBe(copy!.id);
    // Scene ids re-prefixed
    expect(copy!.screenplay.scenes[0].id.startsWith(copy!.id)).toBe(true);
    expect((await listProjects()).length).toBe(2);
  });

  it("cloneProject rewrites nested ids", () => {
    const rec = newProject({ title: "Ids", kind: "comic" });
    const copy = cloneProject(rec);
    expect(copy.id).not.toBe(rec.id);
    for (const s of copy.screenplay.scenes) {
      expect(s.id.startsWith(copy.id)).toBe(true);
      for (const p of s.panels) expect(p.id.startsWith(copy.id)).toBe(true);
    }
  });

  it("tracks recent project ids and respects the limit", async () => {
    for (const title of ["A", "B", "C"]) {
      const r = newProject({ title, kind: "comic" });
      await saveProject(r);
    }
    const all = await listProjects();
    const app = await getAppSettings();
    expect(app?.recentIds?.length).toBe(3);
    // Re-touching an existing id moves it to the front.
    await touchRecent(all[2].id);
    const app2 = await getAppSettings();
    expect(app2?.recentIds?.[0]).toBe(all[2].id);
    const recent = await recentProjects(2);
    expect(recent.length).toBe(2);
  });

  it("deleting a project removes its recent id", async () => {
    const r = newProject({ title: "Gone", kind: "comic" });
    await saveProject(r);
    await deleteProject(r.id);
    const app = await getAppSettings();
    expect(app?.recentIds?.includes(r.id)).toBe(false);
  });

  it("stores and recalls the onboarded flag", async () => {
    expect((await getAppSettings())?.onboarded).toBeUndefined();
    await setAppSettings({ onboarded: true });
    expect((await getAppSettings())?.onboarded).toBe(true);
  });

  it("defaultSettings picks the screenplay's style id", () => {
    const sp = buildDemoScreenplay();
    const d = defaultSettings(sp);
    expect(d.styleId).toBe(sp.style.id);
    expect(d.kind).toBe("comic");
  });
});
