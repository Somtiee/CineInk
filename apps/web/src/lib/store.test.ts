// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { __resetDb } from "./db";
import { beforeEach, describe, expect, it } from "vitest";
import { useStudio, initAutosave } from "./store";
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
  useStudio.getState().loadSample();
});

describe("studio store", () => {
  it("starts in sample mode with no project id and 'unsaved' status", () => {
    const s = useStudio.getState();
    expect(s.projectId).toBeNull();
    expect(s.saveStatus).toBe("unsaved");
    expect(s.derivedFromSample).toBe("showcase-lantern-cartographer");
  });

  it("mutations mark the store dirty but do not touch IDB", () => {
    useStudio.getState().setTitle("Edited sample");
    expect(useStudio.getState().saveStatus).toBe("dirty");
    expect(useStudio.getState().projectId).toBeNull();
  });

  it("save() on a sample creates a new project record isolated from other visitors", async () => {
    useStudio.getState().setTitle("My private copy");
    const rec = await useStudio.getState().save();
    const s = useStudio.getState();
    expect(s.projectId).toBe(rec.id);
    expect(s.saveStatus).toBe("saved");
    expect(rec.title).toBe("My private copy");
    // The returned record carries the sample ancestry marker.
    expect(rec.derivedFromSample).toBe("showcase-lantern-cartographer");
    // Mutating the screenplay afterwards must not reach back to the sample.
    useStudio.getState().setTitle("Edited again");
    expect(rec.title).toBe("My private copy");
  });

  it("loadRecord then save keeps the same id", async () => {
    const rec = newProject({ title: "Direct", kind: "comic" });
    useStudio.getState().loadRecord(rec);
    expect(useStudio.getState().projectId).toBe(rec.id);
    useStudio.getState().setTitle("Direct 2");
    const saved = await useStudio.getState().save();
    expect(saved.id).toBe(rec.id);
    expect(saved.title).toBe("Direct 2");
  });

  it("autosave does not write while on the shared sample", async () => {
    const stop = initAutosave();
    useStudio.getState().setTitle("Try to autosave sample");
    await new Promise((r) => setTimeout(r, 1500));
    expect(useStudio.getState().projectId).toBeNull();
    expect(useStudio.getState().saveStatus).toBe("dirty");
    stop();
  });

  it("autosave fires about 1.2s after a dirty change on a real project", async () => {
    const rec = newProject({ title: "Autosave", kind: "comic" });
    await useStudio.getState().loadRecord(rec);
    await useStudio.getState().save();
    const stop = initAutosave();
    useStudio.getState().setTitle("Autosaved");
    await new Promise((r) => setTimeout(r, 1500));
    expect(useStudio.getState().saveStatus).toBe("saved");
    stop();
  });
});
