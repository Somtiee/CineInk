/**
 * Character DNA operations (Prompt 5). Pure functions: Character in → Character out.
 *
 * Publishing model
 * - The live cast is the *draft*. The Production Bible holds the *published*
 *   identity that the generation compiler renders from.
 * - "Commit version" snapshots the draft into versions[] AND publishes it to the
 *   Bible. Until then, draft edits do not reach any render.
 * - "Lock" freezes the appearance DNA (face, hair, build, palette…). Unlocking is
 *   explicit. Outfit *variants* can still be added and approved while locked —
 *   a story may need a new costume — but the default outfit text is frozen.
 */
import type { BibleCharacter, Character, CharacterDNA, ReferenceImage, ReviewStatus, Screenplay } from "./contracts";
import { buildBible } from "./engines/productionBible";
import { dnaPhrase } from "./engines/characterDNA";
import { slug } from "./engines/util";

export class CharacterOpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CharacterOpError";
  }
}

const APPEARANCE_FIELDS: (keyof CharacterDNA)[] = ["age", "build", "face", "hair", "eyes", "skin", "outfit", "accessories", "silhouette", "palette", "expression", "seed"];

export function updateDNA(c: Character, patch: Partial<CharacterDNA>): Character {
  if (c.locked) throw new CharacterOpError(`${c.name} is locked. Unlock to edit appearance, then commit a new version.`);
  return { ...c, dna: { ...c.dna, ...patch } };
}

export function setDistinguishing(c: Character, marks: string[]): Character {
  if (c.locked) throw new CharacterOpError(`${c.name} is locked.`);
  return { ...c, distinguishing: marks.map((m) => m.trim()).filter(Boolean).slice(0, 6) };
}

export function nextVersionNumber(c: Character): number {
  return (c.versions.at(-1)?.version ?? 0) + 1;
}

export function commitVersion(c: Character, note: string, at: string): Character {
  const version = nextVersionNumber(c);
  return {
    ...c,
    version,
    versions: [
      ...c.versions,
      { version, createdAt: at, note: note.trim() || `Version ${version}`, dna: structuredClone(c.dna), distinguishing: [...c.distinguishing], anchorReferenceId: c.anchorReferenceId },
    ],
  };
}

export function restoreVersion(c: Character, version: number): Character {
  if (c.locked) throw new CharacterOpError(`${c.name} is locked. Unlock before restoring an older version.`);
  const v = c.versions.find((x) => x.version === version);
  if (!v) throw new CharacterOpError(`Version ${version} not found.`);
  const anchorOk = !v.anchorReferenceId || c.references.some((r) => r.id === v.anchorReferenceId && r.status === "approved");
  return {
    ...c,
    dna: structuredClone(v.dna),
    distinguishing: [...v.distinguishing],
    anchorReferenceId: anchorOk ? v.anchorReferenceId : c.anchorReferenceId,
  };
}

export function setLocked(c: Character, locked: boolean): Character {
  if (locked && c.versions.length === 0) throw new CharacterOpError(`Commit a version of ${c.name} before locking.`);
  return { ...c, locked };
}

export function addReference(c: Character, ref: ReferenceImage): Character {
  return { ...c, references: [...c.references, ref] };
}

export function setReferenceStatus(c: Character, refId: string, status: ReviewStatus): Character {
  if (!c.references.some((r) => r.id === refId)) throw new CharacterOpError("Reference not found.");
  if (status !== "approved" && c.anchorReferenceId === refId) {
    if (c.locked) throw new CharacterOpError(`That reference anchors locked ${c.name}. Unlock first.`);
  }
  return {
    ...c,
    references: c.references.map((r) => (r.id === refId ? { ...r, status } : r)),
    anchorReferenceId: status !== "approved" && c.anchorReferenceId === refId ? null : c.anchorReferenceId,
  };
}

export function setAnchor(c: Character, refId: string): Character {
  if (c.locked) throw new CharacterOpError(`${c.name} is locked; the anchor is part of the locked identity.`);
  const ref = c.references.find((r) => r.id === refId);
  if (!ref) throw new CharacterOpError("Reference not found.");
  if (ref.status !== "approved") throw new CharacterOpError("Approve the reference before using it as the anchor.");
  return { ...c, anchorReferenceId: refId };
}

export function removeReference(c: Character, refId: string): Character {
  if (c.anchorReferenceId === refId) throw new CharacterOpError("This reference is the anchor. Choose another anchor first.");
  if (c.versions.some((v) => v.anchorReferenceId === refId)) throw new CharacterOpError("A committed version uses this reference as its anchor; it is kept for history.");
  return { ...c, references: c.references.filter((r) => r.id !== refId) };
}

export function addOutfit(c: Character, name: string, description: string): Character {
  const base = `outfit-${slug(name) || "variant"}`;
  let id = base;
  for (let n = 2; c.outfits.some((o) => o.id === id); n++) id = `${base}-${n}`;
  return { ...c, outfits: [...c.outfits, { id, name: name.trim(), description: description.trim(), approved: false }] };
}

export function setOutfitApproved(c: Character, outfitId: string, approved: boolean): Character {
  if (!approved && c.activeOutfitId === outfitId) throw new CharacterOpError("That outfit is active. Switch the active outfit first.");
  return { ...c, outfits: c.outfits.map((o) => (o.id === outfitId ? { ...o, approved } : o)) };
}

export function setActiveOutfit(c: Character, outfitId: string | null): Character {
  if (outfitId) {
    const o = c.outfits.find((x) => x.id === outfitId);
    if (!o) throw new CharacterOpError("Outfit not found.");
    if (!o.approved) throw new CharacterOpError("Approve the outfit before making it active.");
  }
  return { ...c, activeOutfitId: outfitId };
}

/** Fields where the draft differs from the published Bible copy. */
export function unpublishedChanges(draft: Character, published: Character | undefined): string[] {
  if (!published) return ["not in the Production Bible yet"];
  const diff: string[] = [];
  for (const f of APPEARANCE_FIELDS) if (JSON.stringify(draft.dna[f]) !== JSON.stringify(published.dna[f])) diff.push(f);
  if (JSON.stringify(draft.distinguishing) !== JSON.stringify(published.distinguishing ?? [])) diff.push("distinguishing marks");
  if (draft.anchorReferenceId !== (published.anchorReferenceId ?? null)) diff.push("anchor reference");
  if (JSON.stringify(draft.outfits) !== JSON.stringify(published.outfits ?? [])) diff.push("outfits");
  if (draft.activeOutfitId !== (published.activeOutfitId ?? null)) diff.push("active outfit");
  const approved = (x: Character) => (x.references ?? []).filter((r) => r.status === "approved").map((r) => r.id).join(",");
  if (approved(draft) !== approved(published)) diff.push("approved references");
  if (draft.locked !== (published.locked ?? false)) diff.push("lock");
  return diff;
}

/** Publish a character to the Production Bible (creating a Bible if needed). */
export function publishToBible(sp: Screenplay, c: Character): Screenplay {
  const bible = sp.bible ?? buildBible(sp, { audience: "all-ages", illustrationStyle: sp.style });
  const prev = bible.characters.find((x) => x.id === c.id);
  const entry: BibleCharacter = {
    ...structuredClone(c),
    lockedPhrase: [dnaPhrase(c), ...c.distinguishing].join(", "),
    continuity: prev?.continuity?.length ? prev.continuity : [`Silhouette: ${c.dna.silhouette}`, `Palette: ${c.dna.palette.join(", ")}`],
  };
  const characters = prev ? bible.characters.map((x) => (x.id === c.id ? entry : x)) : [...bible.characters, entry];
  return { ...sp, bible: { ...bible, characters } };
}

export function newReferenceId(characterId: string, kind: string, take: number): string {
  return `ref-${characterId.replace(/^char-/, "")}-${kind}-${Date.now().toString(36)}-${take}`;
}
