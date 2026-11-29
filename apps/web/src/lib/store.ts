"use client";
import { create } from "zustand";
import { PublicationSchema, VoiceDirectionSchema, type AssetRef, type BalloonPlacement, type Character, type DialogueLine, type Mode, type Panel, type Publication, type Scene, type Screenplay, type StoryInput, type VoiceDirection } from "./contracts";
import { configuredMode } from "./providers";
import { DEMO_STORY } from "./demo/story";
import { buildDemoScreenplay } from "./demo/project";
import { saveProject, type ProjectRecord, type ProjectSettings, defaultSettings, createFromScreenplay } from "./db";
import { nowIso } from "./engines/util";
import { CharacterOpError, commitVersion, publishToBible, setLocked } from "./characterOps";
import { findStyle } from "./engines/styles";
import { DEFAULT_INFERENCE, type InferenceSettings } from "./engines/compiler";

export type StudioModule = "overview" | "story" | "screenplay" | "characters" | "bible" | "artdirector" | "storyboard" | "comic" | "inspector" | "voice" | "motion" | "export";

export type SaveStatus = "saved" | "saving" | "dirty" | "error" | "unsaved";

interface StudioState {
  mode: Mode;
  setMode(m: Mode): void;
  /** The current project record; null means "unsaved sample" (showcase). */
  projectId: string | null;
  createdAt: string | null;
  openedAt: string | null;
  derivedFromSample: string | null;
  settings: ProjectSettings;
  input: StoryInput;
  screenplay: Screenplay;
  module: StudioModule;
  selectedPanelId: string | null;
  selectedCharacterId: string | null;
  saveStatus: SaveStatus;
  saveMsg: string | null;
  setModule(m: StudioModule): void;
  setInput(p: Partial<StoryInput>): void;
  setSettings(p: Partial<ProjectSettings>): void;
  setTitle(title: string): void;
  /** Load an existing record for editing. */
  loadRecord(rec: ProjectRecord): void;
  /** Load the shared sample screenplay as read-only until the user saves it as a project. */
  loadSample(): void;
  /** Replace the current working screenplay with a direct edit (e.g. after re-direct). */
  replaceScreenplay(input: StoryInput, sp: Screenplay): void;
  updateCharacter(id: string, patch: Partial<Character>): void;
  updatePanel(id: string, patch: Partial<Panel>): void;
  movePanel(id: string, dir: -1 | 1): void;
  setPanelArt(id: string, art: AssetRef): void;
  selectPanel(id: string | null): void;
  selectCharacter(id: string | null): void;
  updateScene(id: string, patch: Partial<Scene>): void;
  moveScene(id: string, dir: -1 | 1): void;
  setSceneApproval(id: string, approved: boolean): void;
  setAllScenesApproval(approved: boolean): void;
  updateBible(patch: Partial<NonNullable<Screenplay["bible"]>>): void;
  rebuildBible(): void;
  /** Apply a Character DNA operation (see characterOps.ts). Returns an error message or null. */
  charOp(id: string, fn: (c: Character) => Character): string | null;
  /** Snapshot the draft as a new version and publish it to the Production Bible. */
  commitCharacter(id: string, note: string): string | null;
  /** Lock / unlock appearance; also publishes the lock state to the Bible. */
  lockCharacter(id: string, locked: boolean): string | null;
  setSceneOutfit(sceneId: string, characterId: string, outfitId: string | null): void;
  setStyle(styleId: string): void;
  setInference(patch: Partial<InferenceSettings>): void;
  /** Comic Publisher settings (Prompt 6). */
  setPublication(patch: Partial<Publication>): void;
  setLinePlacement(panelId: string, line: number, placement: BalloonPlacement | null): void;
  /** Move a panel within its scene to a new index (drag and drop). */
  reorderPanel(sceneId: string, from: number, to: number): void;
  /** Voice Studio (Prompt 8). */
  setLineText(panelId: string, index: number, text: string): void;
  setLineDelivery(panelId: string, index: number, patch: Partial<NonNullable<DialogueLine["delivery"]>>): void;
  setCharacterVoice(id: string, patch: Partial<Character["voice"]>): void;
  setVoiceDirection(patch: Partial<VoiceDirection>): void;
  reorderScene(from: number, to: number): void;
  /** Persist. Creates a project if there isn't one yet. Returns the record. */
  save(): Promise<ProjectRecord>;
}

function mapPanels(sp: Screenplay, fn: (p: Panel) => Panel): Screenplay {
  return { ...sp, scenes: sp.scenes.map((s) => ({ ...s, panels: s.panels.map(fn) })) };
}

const SAMPLE = buildDemoScreenplay();
const SAMPLE_ID = "showcase-lantern-cartographer";

function markDirty(patch: Partial<StudioState>): Partial<StudioState> {
  return { ...patch, saveStatus: "dirty" };
}

export const useStudio = create<StudioState>((set, get) => ({
  mode: configuredMode(),
  setMode: (mode) => set({ mode }),
  projectId: null,
  createdAt: null,
  openedAt: null,
  derivedFromSample: SAMPLE_ID,
  settings: defaultSettings(SAMPLE),
  input: DEMO_STORY,
  screenplay: SAMPLE,
  module: "overview",
  selectedPanelId: null,
  selectedCharacterId: null,
  saveStatus: "unsaved",
  saveMsg: null,
  setModule: (module) => set({ module }),
  setInput: (p) => set((s) => markDirty({ input: { ...s.input, ...p } })),
  setSettings: (p) => set((s) => markDirty({ settings: { ...s.settings, ...p } })),
  setTitle: (title) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, title },
        input: { ...s.input, title },
      }),
    ),
  loadRecord: (rec) =>
    set({
      projectId: rec.id,
      createdAt: rec.createdAt,
      openedAt: rec.openedAt,
      derivedFromSample: rec.derivedFromSample ?? null,
      settings: rec.settings,
      input: rec.input,
      screenplay: rec.screenplay,
      module: "overview",
      selectedPanelId: null,
      selectedCharacterId: null,
      saveStatus: "saved",
      saveMsg: null,
    }),
  loadSample: () =>
    set({
      projectId: null,
      createdAt: null,
      openedAt: null,
      derivedFromSample: SAMPLE_ID,
      settings: defaultSettings(SAMPLE),
      input: DEMO_STORY,
      screenplay: SAMPLE,
      module: "overview",
      selectedPanelId: null,
      selectedCharacterId: null,
      saveStatus: "unsaved",
      saveMsg: null,
    }),
  replaceScreenplay: (input, screenplay) => set(markDirty({ input, screenplay, selectedPanelId: null })),
  updateCharacter: (id, patch) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, characters: s.screenplay.characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) },
      }),
    ),
  updatePanel: (id, patch) => set((s) => markDirty({ screenplay: mapPanels(s.screenplay, (p) => (p.id === id ? { ...p, ...patch } : p)) })),
  movePanel: (id, dir) =>
    set((s) =>
      markDirty({
        screenplay: {
          ...s.screenplay,
          scenes: s.screenplay.scenes.map((sc) => {
            const i = sc.panels.findIndex((p) => p.id === id);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= sc.panels.length) return sc;
            const panels = [...sc.panels];
            [panels[i], panels[j]] = [panels[j], panels[i]];
            return { ...sc, panels: panels.map((p, k) => ({ ...p, index: k })) };
          }),
        },
      }),
    ),
  setPanelArt: (id, art) =>
    set((s) =>
      markDirty({
        screenplay: mapPanels(s.screenplay, (p) => (p.id === id ? { ...p, art, takes: [...p.takes, art].slice(-4) } : p)),
      }),
    ),
  selectPanel: (selectedPanelId) => set({ selectedPanelId, selectedCharacterId: null }),
  selectCharacter: (selectedCharacterId) => set({ selectedCharacterId, selectedPanelId: null }),
  updateScene: (id, patch) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, scenes: s.screenplay.scenes.map((sc) => (sc.id === id ? { ...sc, ...patch } : sc)) },
      }),
    ),
  moveScene: (id, dir) =>
    set((s) =>
      markDirty({
        screenplay: {
          ...s.screenplay,
          scenes: (() => {
            const scenes = [...s.screenplay.scenes];
            const i = scenes.findIndex((sc) => sc.id === id);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= scenes.length) return s.screenplay.scenes;
            [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
            return scenes.map((sc, k) => ({ ...sc, index: k }));
          })(),
        },
      }),
    ),
  setSceneApproval: (id, approved) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, scenes: s.screenplay.scenes.map((sc) => (sc.id === id ? { ...sc, approved } : sc)) },
      }),
    ),
  setAllScenesApproval: (approved) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, scenes: s.screenplay.scenes.map((sc) => ({ ...sc, approved })) },
      }),
    ),
  updateBible: (patch) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, bible: s.screenplay.bible ? { ...s.screenplay.bible, ...patch } : s.screenplay.bible },
      }),
    ),
  charOp: (id, fn) => {
    const c = get().screenplay.characters.find((x) => x.id === id);
    if (!c) return "Character not found.";
    try {
      const next = fn(c);
      set((s) => markDirty({ screenplay: { ...s.screenplay, characters: s.screenplay.characters.map((x) => (x.id === id ? next : x)) } }));
      return null;
    } catch (e) {
      if (e instanceof CharacterOpError) return e.message;
      throw e;
    }
  },
  commitCharacter: (id, note) => {
    const s = get();
    const c = s.screenplay.characters.find((x) => x.id === id);
    if (!c) return "Character not found.";
    const committed = commitVersion(c, note, nowIso());
    const sp = { ...s.screenplay, characters: s.screenplay.characters.map((x) => (x.id === id ? committed : x)) };
    set(markDirty({ screenplay: publishToBible(sp, committed) }));
    return null;
  },
  lockCharacter: (id, locked) => {
    const s = get();
    const c = s.screenplay.characters.find((x) => x.id === id);
    if (!c) return "Character not found.";
    try {
      const next = setLocked(c, locked);
      const sp = { ...s.screenplay, characters: s.screenplay.characters.map((x) => (x.id === id ? next : x)) };
      set(markDirty({ screenplay: publishToBible(sp, next) }));
      return null;
    } catch (e) {
      if (e instanceof CharacterOpError) return e.message;
      throw e;
    }
  },
  setSceneOutfit: (sceneId, characterId, outfitId) =>
    set((s) =>
      markDirty({
        screenplay: {
          ...s.screenplay,
          scenes: s.screenplay.scenes.map((sc) => {
            if (sc.id !== sceneId) return sc;
            const outfits = { ...(sc.outfits ?? {}) };
            if (outfitId) outfits[characterId] = outfitId;
            else delete outfits[characterId];
            return { ...sc, outfits };
          }),
        },
      }),
    ),
  setStyle: (styleId) =>
    set((s) => {
      const style = findStyle(styleId);
      return markDirty({
        settings: { ...s.settings, styleId: style.id },
        screenplay: { ...s.screenplay, style, bible: s.screenplay.bible ? { ...s.screenplay.bible, illustrationStyle: style } : s.screenplay.bible },
      });
    }),
  setPublication: (patch) =>
    set((s) => markDirty({ screenplay: { ...s.screenplay, publication: PublicationSchema.parse({ ...(s.screenplay.publication ?? {}), ...patch }) } })),
  setLinePlacement: (panelId, line, placement) =>
    set((s) =>
      markDirty({
        screenplay: mapPanels(s.screenplay, (p) =>
          p.id !== panelId
            ? p
            : {
                ...p,
                dialogue: p.dialogue.map((d, i) => {
                  if (i !== line) return d;
                  if (placement) return { ...d, placement };
                  const { placement: _drop, ...rest } = d;
                  void _drop;
                  return rest;
                }),
              },
        ),
      }),
    ),
  setLineText: (panelId, index, text) =>
    set((s) =>
      markDirty({
        screenplay: mapPanels(s.screenplay, (p) =>
          p.id !== panelId ? p : { ...p, dialogue: p.dialogue.map((d, i) => (i === index ? { ...d, text } : d)) },
        ),
      }),
    ),
  setLineDelivery: (panelId, index, patch) =>
    set((s) =>
      markDirty({
        screenplay: mapPanels(s.screenplay, (p) =>
          p.id !== panelId ? p : {
            ...p,
            dialogue: p.dialogue.map((d, i) => {
              if (i !== index) return d;
              const merged: Record<string, number | undefined> = { ...(d.delivery ?? {}), ...patch };
              for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
              return { ...d, delivery: Object.keys(merged).length ? (merged as NonNullable<DialogueLine["delivery"]>) : undefined };
            }),
          },
        ),
      }),
    ),
  setCharacterVoice: (id, patch) =>
    set((s) =>
      markDirty({
        screenplay: { ...s.screenplay, characters: s.screenplay.characters.map((c) => (c.id === id ? { ...c, voice: { ...c.voice, ...patch } } : c)) },
      }),
    ),
  setVoiceDirection: (patch) =>
    set((s) => markDirty({ screenplay: { ...s.screenplay, voice: VoiceDirectionSchema.parse({ ...(s.screenplay.voice ?? {}), ...patch }) } })),
  reorderPanel: (sceneId, from, to) =>
    set((s) =>
      markDirty({
        screenplay: {
          ...s.screenplay,
          scenes: s.screenplay.scenes.map((sc) => {
            if (sc.id !== sceneId || from === to || to < 0 || to >= sc.panels.length) return sc;
            const panels = [...sc.panels];
            const [m] = panels.splice(from, 1);
            panels.splice(to, 0, m);
            return { ...sc, panels: panels.map((p, k) => ({ ...p, index: k })) };
          }),
        },
      }),
    ),
  reorderScene: (from, to) =>
    set((s) => {
      const scenes = [...s.screenplay.scenes];
      if (from === to || to < 0 || to >= scenes.length) return {};
      const [m] = scenes.splice(from, 1);
      scenes.splice(to, 0, m);
      return markDirty({ screenplay: { ...s.screenplay, scenes: scenes.map((sc, k) => ({ ...sc, index: k })) } });
    }),
  setInference: (patch) =>
    set((s) => markDirty({ settings: { ...s.settings, inference: { ...DEFAULT_INFERENCE, ...(s.settings.inference ?? {}), ...patch } } })),
  rebuildBible: () =>
    set((s) => {
      // Re-derive the bible from the current screenplay. Preserves custom rules on existing bibles.
      // Lazy import avoids pulling the Director into the module graph if it is never used.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { buildBible } = require("./engines/productionBible") as typeof import("./engines/productionBible");
      const existing = s.screenplay.bible;
      const next = buildBible(s.screenplay, {
        audience: existing?.audience ?? s.input.audience ?? "all-ages",
        illustrationStyle: existing?.illustrationStyle ?? s.screenplay.style,
        cameraRules: existing?.cameraRules,
        lightingRules: existing?.lightingRules,
        continuityRules: existing?.continuityRules,
        propsCatalog: existing?.propsCatalog,
      });
      return markDirty({ screenplay: { ...s.screenplay, bible: { ...next, locked: existing?.locked ?? false } } });
    }),
  save: async () => {
    const s = get();
    set({ saveStatus: "saving", saveMsg: null });
    try {
      let rec: ProjectRecord;
      if (s.projectId) {
        rec = {
          id: s.projectId,
          title: s.screenplay.title,
          createdAt: s.createdAt ?? nowIso(),
          openedAt: s.openedAt ?? nowIso(),
          updatedAt: nowIso(),
          version: 1,
          settings: s.settings,
          input: s.input,
          screenplay: s.screenplay,
          derivedFromSample: s.derivedFromSample ?? undefined,
        };
      } else {
        // First save: make a real project. If we started from the sample, copy its
        // ids into a fresh project so the public visitor edits an isolated copy.
        rec = createFromScreenplay(s.input, s.screenplay, s.settings, { derivedFromSample: s.derivedFromSample ?? undefined });
      }
      await saveProject(rec);
      set({ projectId: rec.id, createdAt: rec.createdAt, openedAt: rec.openedAt, screenplay: rec.screenplay, saveStatus: "saved", saveMsg: "Saved to this device" });
      return rec;
    } catch (e) {
      set({ saveStatus: "error", saveMsg: (e as Error).message });
      throw e;
    }
  },
}));

export function findPanel(sp: Screenplay, id: string | null) {
  for (const scene of sp.scenes) for (const panel of scene.panels) if (panel.id === id) return { scene, panel };
  return null;
}

/** Debounced autosave — call once on app mount. Saves 1.2s after the last dirty change. */
export function initAutosave() {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return useStudio.subscribe((state, prev) => {
    if (!state.projectId) return; // Never autosave into IDB while on the shared sample.
    if (state.saveStatus !== "dirty") return;
    if (state === prev) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      useStudio.getState().save().catch(() => {});
    }, 1200);
  });
}
