"use client";
/** Browser narration preview via Web Speech API (DEMO mode voice). Labelled "browser voice" in UI. */
import type { Character, DialogueLine } from "./contracts";

export function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speakLine(line: DialogueLine, cast: Character[], opts?: { onEnd?: () => void }): void {
  if (!speechSupported() || line.kind === "sfx") {
    opts?.onEnd?.();
    return;
  }
  const c = cast.find((x) => x.id === line.characterId);
  const u = new SpeechSynthesisUtterance(line.text);
  u.rate = c?.voice.speed ?? 0.95;
  u.pitch = c?.voice.pitch ?? 1;
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  if (voices.length) {
    // Stable per-character pick so each character keeps "their" browser voice.
    const key = c?.voice.kokoroVoice ?? "narrator";
    let h = 0;
    for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    u.voice = voices[h % voices.length];
  }
  u.onend = () => opts?.onEnd?.();
  u.onerror = () => opts?.onEnd?.();
  window.speechSynthesis.speak(u);
}

export function stopSpeech(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}
