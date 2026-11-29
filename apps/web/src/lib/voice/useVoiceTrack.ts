"use client";
/**
 * Which voice track a project uses (Prompt 9b):
 *  1. voices synthesised on this device for this project (IndexedDB), else
 *  2. the pre-rendered flagship track, when this IS the flagship, else
 *  3. none (the film is silent and the UI offers to generate voices).
 */
import { useEffect } from "react";
import { create } from "zustand";
import { VoiceTrackSchema, type Screenplay, type VoiceTrack } from "../contracts";
import { deleteVoices, loadVoices, saveVoices } from "../db";
import { voiceTrackFor } from "../motion/assets";
import type { BrowserVoiceResult } from "./browserKokoro";

interface Entry {
  track: VoiceTrack | null;
  urls: string[];
  loaded: boolean;
}

interface VoiceStore {
  byId: Record<string, Entry>;
  hydrate: (screenplayId: string) => Promise<void>;
  put: (screenplayId: string, r: BrowserVoiceResult) => Promise<void>;
  remove: (screenplayId: string) => Promise<void>;
}

function withUrls(track: VoiceTrack, files: Record<string, Blob>): { track: VoiceTrack; urls: string[] } {
  const urls: string[] = [];
  const u = (name: string) => {
    const f = files[name];
    if (!f) return name;
    const url = URL.createObjectURL(f);
    urls.push(url);
    return url;
  };
  return {
    track: { ...track, lines: track.lines.map((l) => ({ ...l, url: u(l.url) })), master: { ...track.master, url: u(track.master.url) }, srtUrl: u(track.srtUrl) },
    urls,
  };
}

export const useVoiceStore = create<VoiceStore>((set, get) => ({
  byId: {},
  async hydrate(id) {
    if (get().byId[id]?.loaded) return;
    let entry: Entry = { track: null, urls: [], loaded: true };
    try {
      const rec = await loadVoices(id);
      const parsed = rec ? VoiceTrackSchema.safeParse(rec.track) : null;
      if (rec && parsed?.success) entry = { ...withUrls(parsed.data, rec.files), loaded: true };
    } catch {
      /* IndexedDB unavailable (private mode): no stored voices */
    }
    set((s) => ({ byId: { ...s.byId, [id]: entry } }));
  },
  async put(id, r) {
    const files: Record<string, Blob> = {};
    for (const [k, v] of Object.entries(r.files)) files[k] = new Blob([v as BlobPart], { type: k.endsWith(".srt") ? "application/x-subrip" : "audio/wav" });
    try {
      await saveVoices(id, { track: r.track, files, savedAt: new Date().toISOString() });
    } catch {
      /* still usable for this session */
    }
    get().byId[id]?.urls.forEach((u) => URL.revokeObjectURL(u));
    set((s) => ({ byId: { ...s.byId, [id]: { ...withUrls(r.track, files), loaded: true } } }));
  },
  async remove(id) {
    try {
      await deleteVoices(id);
    } catch {
      /* ignore */
    }
    get().byId[id]?.urls.forEach((u) => URL.revokeObjectURL(u));
    set((s) => ({ byId: { ...s.byId, [id]: { track: null, urls: [], loaded: true } } }));
  },
}));

export function useVoiceTrack(sp: Screenplay): { track: VoiceTrack | null; source: "device" | "pre-rendered" | null; loaded: boolean } {
  const entry = useVoiceStore((s) => s.byId[sp.id]);
  const hydrate = useVoiceStore((s) => s.hydrate);
  useEffect(() => {
    void hydrate(sp.id);
  }, [sp.id, hydrate]);
  if (entry?.track) return { track: entry.track, source: "device", loaded: true };
  const pre = voiceTrackFor(sp);
  return { track: pre, source: pre ? "pre-rendered" : null, loaded: Boolean(entry?.loaded) };
}
