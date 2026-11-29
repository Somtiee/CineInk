"use client";
/**
 * Voice Studio (Prompt 8). Edits narration/dialogue, picks voices per character, previews
 * one line at a time with browser speech ("live preview"), plays the saved WAVs from
 * services/voice/synth.py ("saved audio"), and exports WAV + SRT. CPU Kokoro renders
 * are run outside the browser; this panel never claims to run them live.
 */
import { AudioLines, Download, FileAudio, Headphones, Mic, Pause, Play, Settings2, Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Character, VoiceTrackLine } from "@/lib/contracts";
import { speakLine, speechSupported, stopSpeech } from "@/lib/speech";
import { useStudio } from "@/lib/store";
import { KOKORO_VOICES, voiceLabel } from "@/lib/voiceTrack";
import { useVoiceTrack } from "@/lib/voice/useVoiceTrack";
import { DeviceVoicePanel } from "./DeviceVoicePanel";

const NARRATOR_PLACEHOLDER = "narrator";

/** Thin horizontal waveform drawn from the saved peaks. */
function Waveform({ peaks, color, playedRatio = 0, ariaLabel }: { peaks: number[]; color: string; playedRatio?: number; ariaLabel: string }) {
  const points = peaks.length ? peaks : [0];
  return (
    <svg viewBox={`0 0 ${points.length * 4} 32`} className="h-8 w-full" preserveAspectRatio="none" role="img" aria-label={ariaLabel}>
      {points.map((p, i) => {
        const h = Math.max(1.4, p * 28);
        const played = i / points.length <= playedRatio;
        return <rect key={i} x={i * 4 + 0.6} y={16 - h / 2} width={2.8} height={h} rx={1} fill={played ? color : "currentColor"} opacity={played ? 1 : 0.42} />;
      })}
    </svg>
  );
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface LineRow {
  id: string;
  sceneIndex: number;
  sceneId: string;
  panelId: string | null;
  lineIndex: number | null;
  character: Character | null;
  text: string;
  kind: "speech" | "thought" | "caption" | "sfx";
  delivery?: { speed?: number; pauseAfterSec?: number };
}

export function VoiceStudio() {
  const { screenplay: sp, setLineText, setLineDelivery, setCharacterVoice, setVoiceDirection } = useStudio();
  const { track: saved, source } = useVoiceTrack(sp);
  const direction = sp.voice;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  // Follows the track (device voices load from IndexedDB after mount) until the user picks a mode.
  const [modeChoice, setMode] = useState<"saved" | "preview" | null>(null);
  const mode = modeChoice ?? (saved ? "saved" : "preview");
  const [playing, setPlaying] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [transport, setTransport] = useState<"stopped" | "playing" | "paused">("stopped");

  const lines: LineRow[] = useMemo(() => {
    const out: LineRow[] = [];
    for (const s of sp.scenes) {
      for (const p of s.panels) {
        p.dialogue.forEach((d, i) => {
          const c = sp.characters.find((x) => x.id === d.characterId) ?? null;
          out.push({ id: `${p.id}-d${i}`, sceneIndex: s.index, sceneId: s.id, panelId: p.id, lineIndex: i, character: c, text: d.text, kind: d.kind, delivery: d.delivery });
        });
      }
    }
    return out;
  }, [sp]);

  const stop = useCallback(() => {
    stopSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlaying(null);
    setPreviewingVoice(null);
    setTransport("stopped");
  }, []);

  useEffect(() => () => stop(), [stop]);

  async function previewLine(row: LineRow) {
    stop();
    if (mode === "saved" && saved) {
      const match = saved.lines.find((l) => l.id === row.id);
      if (!match) {
        setStatus(`No saved audio for this line yet. Generate voices on this device to hear it in Kokoro.`);
        return;
      }
      const a = audioRef.current;
      if (!a) return;
      a.src = match.url;
      a.currentTime = 0;
      await a.play();
      setPlaying(row.id);
      return;
    }
    if (!speechSupported()) {
      setStatus("Your browser has no speech synthesis for live preview.");
      return;
    }
    setPlaying(row.id);
    speakLine(
      { characterId: row.character?.id ?? null, text: row.text, kind: row.kind === "caption" ? "caption" : row.kind === "thought" ? "thought" : "speech" },
      sp.characters,
      { onEnd: () => setPlaying(null) },
    );
  }

  async function playMaster() {
    if (!saved || !audioRef.current) return;
    stop();
    audioRef.current.src = saved.master.url;
    audioRef.current.currentTime = 0;
    await audioRef.current.play();
    setTransport("playing");
  }

  async function previewVoice(id: string) {
    stop();
    if (saved?.previews[id] && audioRef.current) {
      audioRef.current.src = saved.previews[id];
      await audioRef.current.play();
      setPreviewingVoice(id);
      return;
    }
    if (!speechSupported()) {
      setStatus("Your browser has no speech synthesis to preview voices.");
      return;
    }
    setPreviewingVoice(id);
    speakLine({ characterId: null, text: `${voiceLabel(id).split(" (")[0]} voice: two explorers find a lighthouse that shouldn't exist.`, kind: "caption" }, sp.characters, {
      onEnd: () => setPreviewingVoice(null),
    });
  }

  const current = saved?.lines.find((l) => (transport !== "stopped" ? l.startSec <= now && now < l.startSec + l.durationSec : false));
  const total = saved?.master.durationSec ?? 0;

  return (
    <section className="flex flex-col gap-6" aria-labelledby="vs-title">
      <audio
        ref={audioRef}
        onEnded={() => {
          setPlaying(null);
          setPreviewingVoice(null);
          setTransport("stopped");
        }}
        onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
        onPause={() => setTransport((t) => (t === "playing" ? "paused" : t))}
        onPlay={() => setTransport("playing")}
        preload="metadata"
        className="sr-only"
      />

      <header>
        <p className="eyebrow">Voice Studio</p>
        <h2 id="vs-title" className="mt-1 font-display text-3xl sm:text-4xl">
          Give it a voice
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Cineink uses Kokoro-82M, a licensed open-weights synthetic TTS. No voice cloning, no real people. Generate the full cast on this device, or play the
          flagship’s pre-rendered CPU track. “Live preview” uses your browser’s built-in voice as a quick sketch.
        </p>
      </header>

      <DeviceVoicePanel sp={sp} track={saved} source={source} />

      {saved ? (
        <article className="card p-4" aria-labelledby="vs-master">
          <div className="flex flex-wrap items-center gap-3">
            <h3 id="vs-master" className="font-display">
              Finished voice track
            </h3>
            <span className="rounded-full bg-raised px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted">
              {saved.lines.length} lines · {fmt(total)} · {saved.synthesis.engine} on {saved.synthesis.device}
            </span>
            <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">{source === "device" ? "Synthesised on this device" : "Pre-rendered — CPU audio, cached"}</span>
            <div className="ms-auto flex gap-2">
              <button
                className="btn-primary"
                onClick={async () => (transport === "playing" ? audioRef.current?.pause() : transport === "paused" ? audioRef.current?.play() : playMaster())}
                aria-label={transport === "playing" ? "Pause master" : "Play master"}
              >
                {transport === "playing" ? <Pause size={14} /> : <Play size={14} />} {transport === "playing" ? "Pause" : transport === "paused" ? "Resume" : "Play master"}
              </button>
              <button className="btn-ghost" onClick={stop} disabled={transport === "stopped"} aria-label="Stop playback">
                <Square size={14} /> Stop
              </button>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-3">
            <span className="w-14 text-right font-mono text-xs tabular-nums text-muted">{fmt(now)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(total, 1)}
              step={0.01}
              value={now}
              onChange={(e) => {
                if (audioRef.current) audioRef.current.currentTime = Number(e.target.value);
              }}
              className="min-w-0 flex-1 accent-gold"
              aria-label="Scrub master"
            />
            <span className="w-14 font-mono text-xs tabular-nums text-muted">{fmt(total)}</span>
          </div>
          {current && (
            <p aria-live="polite" className="mt-2 font-mono text-[11px] text-muted">
              Now: <span className="text-fg">{current.speaker}</span> — <span className="italic">“{current.text}”</span>
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <a className="btn-ghost" href={saved.master.url} download>
              <Download size={13} /> WAV master
            </a>
            <a className="btn-ghost" href={saved.srtUrl} download>
              <FileAudio size={13} /> SRT subtitles
            </a>
            {saved.tracks.map((t) => (
              <a key={t.id} className="btn-ghost" href={t.url} download>
                <AudioLines size={13} /> {t.label} · {t.gainDb} dB
              </a>
            ))}
          </div>
        </article>
      ) : (
        <article className="card p-4 text-sm">
          <h3 className="font-display">No voice track yet</h3>
          <p className="mt-1 text-muted">Generate voices on this device above. Until then, “Live preview” reads lines with your browser’s built-in voice.</p>
        </article>
      )}

      <article className="card p-4" aria-labelledby="vs-cast">
        <h3 id="vs-cast" className="flex items-center gap-2 font-display">
          <Mic size={14} /> Cast voices (locked to each character’s DNA)
        </h3>
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {[{ id: NARRATOR_PLACEHOLDER, name: "Narrator", role: "narrator" } as const, ...sp.characters.map((c) => ({ id: c.id, name: c.name, role: c.role ?? "", voice: c.voice, dna: c.dna }))].map(
            (c) => {
              const voiceId = c.id === NARRATOR_PLACEHOLDER ? direction.narrator.kokoroVoice : (c as Character).voice.kokoroVoice;
              const speed = c.id === NARRATOR_PLACEHOLDER ? direction.narrator.speed : (c as Character).voice.speed;
              return (
                <li key={c.id} className="rounded-md border border-line p-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-3 w-3 rounded-full" style={{ background: c.id === NARRATOR_PLACEHOLDER ? "#C98B4B" : (c as Character).dna.palette[1] ?? "#888" }} aria-hidden />
                    <h4 className="font-display text-lg">{c.name}</h4>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted">{c.role || "narrator"}</span>
                    <button
                      className="ms-auto btn-ghost text-xs"
                      onClick={() => previewVoice(voiceId)}
                      aria-pressed={previewingVoice === voiceId}
                      aria-label={`Preview ${c.name} voice`}
                    >
                      {previewingVoice === voiceId ? <Square size={12} /> : <Volume2 size={12} />} {previewingVoice === voiceId ? "Stop" : saved?.previews[voiceId] ? "Preview" : "Live preview"}
                    </button>
                  </div>
                  <label className="mt-2 block text-xs text-muted">
                    Voice
                    <select
                      className="field mt-1"
                      value={voiceId}
                      onChange={(e) => (c.id === NARRATOR_PLACEHOLDER ? setVoiceDirection({ narrator: { ...direction.narrator, kokoroVoice: e.target.value } }) : setCharacterVoice(c.id, { kokoroVoice: e.target.value }))}
                      aria-label={`${c.name} voice`}
                    >
                      {KOKORO_VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mt-2 block text-xs text-muted">
                    Pace · {speed.toFixed(2)}×
                    <input
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.02}
                      value={speed}
                      onChange={(e) => (c.id === NARRATOR_PLACEHOLDER ? setVoiceDirection({ narrator: { ...direction.narrator, speed: Number(e.target.value) } }) : setCharacterVoice(c.id, { speed: Number(e.target.value) }))}
                      className="mt-1 w-full accent-gold"
                      aria-label={`${c.name} pace`}
                    />
                  </label>
                </li>
              );
            },
          )}
        </ul>
      </article>

      <article className="card p-4" aria-labelledby="vs-dir">
        <h3 id="vs-dir" className="flex items-center gap-2 font-display">
          <Settings2 size={14} /> Direction
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-muted">
            Line gap · {direction.gapSec.toFixed(2)} s
            <input type="range" min={0.1} max={2} step={0.05} value={direction.gapSec} onChange={(e) => setVoiceDirection({ gapSec: Number(e.target.value) })} className="mt-1 w-full accent-gold" />
          </label>
          <label className="text-xs text-muted">
            Scene gap · {direction.sceneGapSec.toFixed(2)} s
            <input type="range" min={0.2} max={4} step={0.05} value={direction.sceneGapSec} onChange={(e) => setVoiceDirection({ sceneGapSec: Number(e.target.value) })} className="mt-1 w-full accent-gold" />
          </label>
          <label className="text-xs text-muted">
            Ambience · {direction.ambienceGainDb} dB
            <input type="range" min={-60} max={0} step={1} value={direction.ambienceGainDb} onChange={(e) => setVoiceDirection({ ambienceGainDb: Number(e.target.value) })} className="mt-1 w-full accent-gold" />
          </label>
          <label className="text-xs text-muted">
            Music · {direction.musicGainDb} dB
            <input type="range" min={-60} max={0} step={1} value={direction.musicGainDb} onChange={(e) => setVoiceDirection({ musicGainDb: Number(e.target.value) })} className="mt-1 w-full accent-gold" />
          </label>
        </div>
        <fieldset className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
          <legend className="sr-only">Pronunciation</legend>
          <span className="font-mono uppercase tracking-wider">Pronunciations:</span>
          {direction.lexicon.length ? (
            direction.lexicon.map((e, i) => (
              <span key={i} className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px]">
                {e.word} → {e.ipa ? `/${e.ipa}/` : e.say}
              </span>
            ))
          ) : (
            <span className="italic">None set.</span>
          )}
          <span className="ms-2">Edit via the screenplay export; Kokoro reads /ipa/ phonemes.</span>
        </fieldset>
      </article>

      <article className="card p-4" aria-labelledby="vs-lines">
        <header className="flex flex-wrap items-center gap-2">
          <h3 id="vs-lines" className="font-display">
            <Headphones className="mr-1 inline" size={14} /> Lines
          </h3>
          <div role="radiogroup" aria-label="Preview source" className="ms-auto inline-flex rounded-full border border-line p-0.5 text-xs">
            <button
              role="radio"
              aria-checked={mode === "saved"}
              disabled={!saved}
              onClick={() => setMode("saved")}
              className={`rounded-full px-3 py-1 ${mode === "saved" ? "bg-ivory text-ink" : "text-muted"} disabled:opacity-40`}
            >
              Saved audio
            </button>
            <button role="radio" aria-checked={mode === "preview"} onClick={() => setMode("preview")} className={`rounded-full px-3 py-1 ${mode === "preview" ? "bg-ivory text-ink" : "text-muted"}`}>
              Live preview
            </button>
          </div>
        </header>
        {status && (
          <p role="status" className="mt-2 text-xs text-gold">
            {status}
          </p>
        )}
        <ol className="mt-3 divide-y divide-line">
          {lines.map((row) => {
            const match = saved?.lines.find((l) => l.id === row.id) ?? null;
            const color = row.character?.dna.palette?.[1] ?? "#C98B4B";
            const active = playing === row.id;
            const played = active && match ? Math.min(1, Math.max(0, (now - match.startSec) / match.durationSec)) : 0;
            return <LineItem key={row.id} row={row} match={match} color={color} active={active} played={played} setLineText={setLineText} setLineDelivery={setLineDelivery} onPreview={previewLine} />;
          })}
        </ol>
      </article>
    </section>
  );
}

function LineItem({
  row, match, color, active, played, setLineText, setLineDelivery, onPreview,
}: {
  row: LineRow;
  match: VoiceTrackLine | null;
  color: string;
  active: boolean;
  played: number;
  setLineText: (panelId: string, index: number, text: string) => void;
  setLineDelivery: (panelId: string, index: number, patch: { speed?: number; pauseAfterSec?: number }) => void;
  onPreview: (row: LineRow) => void;
}) {
  return (
    <li className={`grid gap-3 py-3 md:grid-cols-[180px_minmax(0,1fr)_120px_120px] ${active ? "bg-raised" : ""}`}>
      <div className="flex items-start gap-2 pe-2">
        <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <div className="min-w-0">
          <p className="truncate font-display text-sm">{row.character?.name ?? "Narrator"}</p>
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
            S{row.sceneIndex + 1} · {row.kind}
          </p>
        </div>
        <button className="ms-auto btn-ghost px-2 py-1" onClick={() => onPreview(row)} aria-label={active ? `Stop ${row.character?.name ?? "narrator"}` : `Preview ${row.character?.name ?? "narrator"} line`}>
          {active ? <Square size={12} /> : <Play size={12} />}
        </button>
      </div>
      <div className="min-w-0">
        {row.panelId && row.lineIndex != null ? (
          <textarea
            className="field min-h-16 font-mono text-sm"
            value={row.text}
            onChange={(e) => setLineText(row.panelId!, row.lineIndex!, e.target.value)}
            aria-label={`${row.character?.name ?? "narrator"} ${row.kind} line`}
          />
        ) : (
          <p className="whitespace-pre-wrap text-sm italic text-muted">{row.text}</p>
        )}
        {match && (
          <div className="mt-2 text-muted" style={{ color }}>
            <Waveform peaks={match.peaks} color={color} playedRatio={played} ariaLabel={`Waveform for ${match.speaker}`} />
          </div>
        )}
        {match && (
          <p className="mt-1 font-mono text-[10px] text-muted">
            {match.voice} · {match.speed.toFixed(2)}× · {match.durationSec.toFixed(2)} s · synth {match.synthSeconds.toFixed(2)} s · sha256 {match.sha256.slice(0, 10)}…
            {match.spokenText !== match.text && <span className="ms-1 italic">(reading: {match.spokenText})</span>}
          </p>
        )}
      </div>
      {row.panelId && row.lineIndex != null ? (
        <label className="text-xs text-muted">
          Pace · {(row.delivery?.speed ?? 1).toFixed(2)}×
          <input
            type="range"
            min={0.7}
            max={1.4}
            step={0.02}
            value={row.delivery?.speed ?? 1}
            onChange={(e) => setLineDelivery(row.panelId!, row.lineIndex!, { speed: Number(e.target.value) })}
            className="mt-1 w-full accent-gold"
            aria-label="Line pace"
          />
        </label>
      ) : (
        <span />
      )}
      {row.panelId && row.lineIndex != null ? (
        <label className="text-xs text-muted">
          Pause after · {(row.delivery?.pauseAfterSec ?? 0).toFixed(2)} s
          <input
            type="range"
            min={0}
            max={2.5}
            step={0.05}
            value={row.delivery?.pauseAfterSec ?? 0}
            onChange={(e) => setLineDelivery(row.panelId!, row.lineIndex!, { pauseAfterSec: Number(e.target.value) })}
            className="mt-1 w-full accent-gold"
            aria-label="Pause after line"
          />
        </label>
      ) : (
        <span />
      )}
    </li>
  );
}

export default VoiceStudio;
