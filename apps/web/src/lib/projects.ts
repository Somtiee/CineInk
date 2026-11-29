/** Project factories used by the Dashboard. */
import { createFromScreenplay, defaultSettings, type ProjectKind, type ProjectRecord, type ProjectSettings } from "./db";
import { directStory } from "./engines/storyDirector";
import type { StoryInput } from "./contracts";

const BLANK_TEXT = (title: string) =>
  `${title}\n\nWrite your opening paragraph here. Keep dialogue in quotes with an attribution, for example "Let's go," she said.\n\nAdd a blank line before each new beat. Four to six beats is a good first draft — the Story Director will break them into scenes and shots for you.`;

export interface NewProjectOptions {
  title: string;
  kind: ProjectKind;
  language?: string;
  aspect?: ProjectSettings["aspect"];
  styleId?: string;
}

export function newProject(opts: NewProjectOptions): ProjectRecord {
  const input: StoryInput = {
    title: opts.title || "Untitled project",
    genre: "",
    tone: "",
    targetScenes: 4,
    cast: [],
    text: BLANK_TEXT(opts.title || "Untitled project"),
  };
  const sp = directStory(input);
  const settings: ProjectSettings = {
    ...defaultSettings(sp),
    kind: opts.kind,
    aspect: opts.aspect ?? (opts.kind === "webcomic" ? "webtoon" : opts.kind === "motion" ? "16:9" : "page"),
    language: opts.language ?? "en",
    styleId: opts.styleId ?? defaultSettings(sp).styleId,
  };
  return createFromScreenplay(input, sp, settings);
}
