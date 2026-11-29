/**
 * Voice Studio loader (Prompt 8). Reads the saved VoiceTrack produced by
 * services/voice/synth.py and published to apps/web/public/audio/<name>/.
 */
import track from "../../public/audio/flagship/voice-track.json";
import { VoiceTrackSchema, type VoiceTrack } from "./contracts";

const parsed = (() => {
  const r = VoiceTrackSchema.safeParse(track);
  // Empty placeholder (production:"empty") means no synthesis has run yet.
  return r.success && r.data.production !== "empty" && r.data.lines.length ? r.data : null;
})();

export function savedVoiceTrack(): VoiceTrack | null {
  return parsed;
}

export const KOKORO_VOICES: { id: string; label: string; language: string }[] = [
  { id: "bm_lewis", label: "Lewis (British male, calm narrator)", language: "British English" },
  { id: "bm_george", label: "George (British male, warm and steady)", language: "British English" },
  { id: "bm_daniel", label: "Daniel (British male)", language: "British English" },
  { id: "bf_emma", label: "Emma (British female, expressive)", language: "British English" },
  { id: "bf_alice", label: "Alice (British female, clear)", language: "British English" },
  { id: "am_michael", label: "Michael (American male)", language: "American English" },
  { id: "am_adam", label: "Adam (American male)", language: "American English" },
  { id: "af_heart", label: "Heart (American female, warm)", language: "American English" },
  { id: "af_bella", label: "Bella (American female)", language: "American English" },
];

export function voiceLabel(id: string | undefined | null): string {
  if (!id) return "Narrator";
  return KOKORO_VOICES.find((v) => v.id === id)?.label ?? id;
}
