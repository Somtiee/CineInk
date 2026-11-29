"use client";
/**
 * Motion Studio (Prompt 9). A multitrack editor for the motion comic: picture, camera,
 * narration, dialogue, ambience, music and subtitle tracks over one deterministic
 * timeline. The preview uses the same frame renderer as the local FFmpeg worker.
 *
 * Honest framing: this is a motion comic — illustrated stills with camera moves, cuts and
 * crossfades — not continuous character animation.
 */
import { ChevronLeft, ChevronRight, Clapperboard, Download, Pause, Play, Square, Subtitles, Volume2, VolumeX, Wand2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Camera } from "@/lib/contracts";
import { resolveFamilies, FALLBACK_FAMILIES, type Families } from "@/lib/publisher/backends";
import { downloadBlob } from "@/lib/publisher/exporters";
import { loadFrameAssets, shotImageUrl } from "@/lib/motion/assets";
import { useVoiceTrack } from "@/lib/voice/useVoiceTrack";
import { VideoExportButton } from "./VideoExportButton";
import { loadTimelineBuffers, renderMixWav, scheduleClips } from "@/lib/motion/audio";
import { drawMotionFrame, prepareFrame, type FrameAssets } from "@/lib/motion/draw";
import { ASPECTS, MOVE_LABEL, autoDurations, buildMotionTimeline, shotAt, toSRT, type Aspect, type MotionTimeline } from "@/lib/motion/timeline";
import { useStudio } from "@/lib/store";

const CAMERAS: Camera[] = ["static", "push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down"];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;

export function MotionStudio() {
  const { screenplay: sp, updatePanel } = useStudio();
  const { track } = useVoiceTrack(sp);
  const tl: MotionTimeline = useMemo(() => buildMotionTimeline(sp, track), [sp, track]);
  const [aspect, setAspect] = useState<Aspect>("16:9");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [subs, setSubs] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [assets, setAssets] = useState<FrameAssets | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fam = useRef<Families>(FALLBACK_FAMILIES);
  const audio = useRef<{ ctx: AudioContext; sources: AudioBufferSourceNode[] } | null>(null);
  const clock = useRef<{ wall: number; from: number } | null>(null);
  const raf = useRef<number | null>(null);
  const { w, h } = ASPECTS[aspect];
  // Preview at half resolution for smooth playback; the worker renders full size.
  const pw = Math.round(w / 2);
  const ph = Math.round(h / 2);

  useEffect(() => {
    fam.current = resolveFamilies();
    let alive = true;
    loadFrameAssets(sp, aspect).then((a) => alive && setAssets(a));
    return () => {
      alive = false;
    };
  }, [sp, aspect]);

  // Clip frames decode asynchronously: draw the latest requested time, never a stale one.
  const pending = useRef<{ busy: boolean; next: number | null }>({ busy: false, next: null });
  const draw = useCallback(
    (time: number) => {
      const c = canvasRef.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx || !assets) return;
      const q = pending.current;
      if (q.busy) {
        q.next = time;
        return;
      }
      q.busy = true;
      const run = async (tt: number) => {
        await prepareFrame(tl, tt, assets);
        ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
        drawMotionFrame(ctx, tl, tt, assets, { w, h, fam: fam.current, burnSubtitles: subs });
        if (q.next != null) {
          const n = q.next;
          q.next = null;
          await run(n);
        }
      };
      void run(time).finally(() => {
        q.busy = false;
      });
    },
    [assets, tl, w, h, pw, ph, subs],
  );

  // At 0:00 the film is still black (fade-in), so a stopped player shows the title card as its poster.
  useEffect(() => draw(!playing && t === 0 ? Math.min(2.6, tl.opening.end * 0.55) : t), [draw, t, playing, tl.opening.end]);

  const stopAudio = useCallback(() => {
    audio.current?.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    });
    if (audio.current) audio.current.sources = [];
  }, []);

  const pause = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    clock.current = null;
    stopAudio();
    setPlaying(false);
  }, [stopAudio]);

  useEffect(() => () => pause(), [pause]);

  async function play(from = t >= tl.duration - 0.05 ? 0 : t) {
    pause();
    setMsg(null);
    if (!muted && tl.audio.length) {
      const ctx = audio.current?.ctx ?? new AudioContext();
      audio.current = { ctx, sources: [] };
      await ctx.resume();
      const { buffers, missing } = await loadTimelineBuffers(ctx, tl);
      if (missing.length) setMsg(`${missing.length} audio file(s) could not be loaded; playing without them.`);
      audio.current.sources = scheduleClips(ctx, ctx.destination, tl.audio, buffers, from, ctx.currentTime + 0.05);
    }
    clock.current = { wall: performance.now() + 50, from };
    setPlaying(true);
    const tick = () => {
      if (!clock.current) return;
      const now = clock.current.from + Math.max(0, performance.now() - clock.current.wall) / 1000;
      if (now >= tl.duration) {
        setT(tl.duration);
        pause();
        return;
      }
      setT(now);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }

  function seek(time: number) {
    const was = playing;
    pause();
    const next = Math.min(tl.duration, Math.max(0, time));
    setT(next);
    if (was) void play(next);
  }

  const cur = shotAt(tl, t);
  const sel = tl.shots.find((s) => s.id === selected) ?? cur?.shot ?? null;
  const selPanel = sel ? sp.scenes.flatMap((s) => s.panels).find((p) => p.id === sel.panelId) : null;
  const pxPerSec = 14;
  const width = Math.ceil(tl.duration * pxPerSec);

  async function exportWav() {
    setBusy("wav");
    try {
      const { blob, missing } = await renderMixWav(tl);
      downloadBlob(blob, `${sp.id}-${ASPECTS[aspect].slug}-mix.wav`);
      setMsg(missing.length ? `Mix exported; ${missing.length} file(s) were missing.` : `Mix exported (48 kHz stereo WAV, ${tl.duration.toFixed(1)} s).`);
    } catch (e) {
      setMsg(`Audio export failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="flex flex-col gap-5" aria-labelledby="ms-title">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Motion Studio</p>
          <h2 id="ms-title" className="mt-1 font-display text-3xl sm:text-4xl">
            Cut the motion comic
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            Illustrated stills with intentional camera moves, cuts and crossfades, timed to the measured narration. This is a motion comic, not character animation.
          </p>
        </div>
        <div role="radiogroup" aria-label="Aspect ratio" className="inline-flex rounded-full border border-line p-0.5 text-xs">
          {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
            <button key={a} role="radio" aria-checked={aspect === a} onClick={() => setAspect(a)} className={`rounded-full px-3 py-1 ${aspect === a ? "bg-ivory text-ink" : "text-muted"}`}>
              {a}
            </button>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <div className="flex justify-center rounded-md bg-ink p-2">
            <canvas
              ref={canvasRef}
              width={pw}
              height={ph}
              className={`h-auto max-w-full rounded-sm ${aspect === "9:16" ? "max-h-[70svh] w-auto" : "w-full"}`}
              aria-label={`Motion preview, ${ASPECTS[aspect].label}`}
              data-testid="motion-canvas"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn-primary" onClick={() => (playing ? pause() : play())} aria-label={playing ? "Pause" : "Play"}>
              {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Pause" : "Play"}
            </button>
            <button className="btn-ghost" onClick={() => seek(0)} aria-label="Stop and rewind">
              <Square size={14} />
            </button>
            <button className="btn-ghost" onClick={() => seek((cur ? tl.shots[Math.max(0, cur.index - 1)].start : 0) + 0.001)} aria-label="Previous shot">
              <ChevronLeft size={14} />
            </button>
            <button className="btn-ghost" onClick={() => seek((cur ? tl.shots[Math.min(tl.shots.length - 1, cur.index + 1)].start : tl.shots[0].start) + 0.001)} aria-label="Next shot">
              <ChevronRight size={14} />
            </button>
            <span className="font-mono text-xs tabular-nums text-muted" data-testid="motion-time">
              {fmt(t)} / {fmt(tl.duration)}
            </span>
            <button className="btn-ghost ms-auto" aria-pressed={!muted} onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"} disabled={!tl.audio.length} title={tl.audio.length ? undefined : "No saved voice track for this project"}>
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            <button className="btn-ghost" aria-pressed={subs} onClick={() => setSubs((s) => !s)} aria-label="Toggle subtitles">
              <Subtitles size={14} />
            </button>
          </div>
          <input type="range" min={0} max={tl.duration} step={0.01} value={t} onChange={(e) => seek(Number(e.target.value))} className="mt-2 w-full accent-gold" aria-label="Seek" />
          <nav aria-label="Scenes" className="mt-2 flex flex-wrap gap-1.5">
            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => seek(0)}>
              Titles
            </button>
            {tl.scenes.map((s) => (
              <button key={s.id} className={`btn-ghost min-h-8 px-2 text-xs ${t >= s.start && t < s.end ? "border-gold text-gold" : ""}`} onClick={() => seek(s.start + 0.001)}>
                S{s.index + 1} · {s.title}
              </button>
            ))}
            <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => seek(tl.credits.start + 0.001)}>
              Credits
            </button>
          </nav>
          {msg && (
            <p role="status" className="mt-2 text-xs text-gold">
              {msg}
            </p>
          )}
        </div>

        <aside className="card flex flex-col gap-3 p-4" aria-labelledby="ms-shot">
          <h3 id="ms-shot" className="label">
            Shot
          </h3>
          {sel && selPanel ? (
            <>
              <p className="font-display text-lg">
                S{sel.sceneIndex + 1} · Panel {sel.panelIndex + 1} <span className="font-mono text-xs text-muted">{sel.shot}</span>
              </p>
              <p className="text-xs text-muted">
                {MOVE_LABEL[sel.move]} · in: {sel.transitionIn === "cut" ? "cut" : `${sel.transitionIn} ${sel.transitionSec}s`} · {(sel.end - sel.start).toFixed(1)} s
              </p>
              <label className="text-xs text-muted">
                Duration (trim) · {selPanel.durationSec.toFixed(1)} s{sel.minDuration > selPanel.durationSec ? ` → held at ${sel.minDuration.toFixed(1)} s for speech` : ""}
                <input
                  type="range"
                  min={Math.max(1.5, Math.ceil(sel.minDuration * 10) / 10)}
                  max={14}
                  step={0.1}
                  value={Math.max(selPanel.durationSec, sel.minDuration)}
                  onChange={(e) => updatePanel(selPanel.id, { durationSec: Number(e.target.value) })}
                  className="mt-1 w-full accent-gold"
                  aria-label="Shot duration"
                />
              </label>
              <label className="text-xs text-muted">
                Camera
                <select className="field mt-1" value={selPanel.camera} onChange={(e) => updatePanel(selPanel.id, { camera: e.target.value as Camera })} aria-label="Camera move">
                  {CAMERAS.map((c) => (
                    <option key={c} value={c}>
                      {c === "static" ? "Auto (by shot size)" : c}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["x", "y"] as const).map((k) => (
                  <label key={k} className="text-xs text-muted">
                    Focus {k.toUpperCase()} · {Math.round((selPanel.framing?.[k] ?? 0.5) * 100)}%
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={selPanel.framing?.[k] ?? 0.5}
                      onChange={(e) => updatePanel(selPanel.id, { framing: { ...(selPanel.framing ?? { x: 0.5, y: 0.5, zoom: 1 }), [k]: Number(e.target.value) } })}
                      className="mt-1 w-full accent-gold"
                      aria-label={`Focus ${k}`}
                    />
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-muted">Source: {shotImageUrl(sp, selPanel.id, aspect).source}</p>
            </>
          ) : (
            <p className="text-sm text-muted">Titles or credits. Select a shot in the timeline.</p>
          )}
          <hr className="border-line" />
          <VideoExportButton sp={sp} tl={tl} aspect={aspect} burnSubtitles={subs} />
          <hr className="border-line" />
          <button
            className="btn-ghost text-xs"
            disabled={!track}
            title={track ? "Set every shot to its narration plus breathing room" : "Needs a saved voice track"}
            onClick={() => {
              const d = autoDurations(sp, track);
              Object.entries(d).forEach(([id, sec]) => updatePanel(id, { durationSec: sec }));
              setMsg("Shots re-timed to the narration.");
            }}
          >
            <Wand2 size={13} /> Auto-time to voice
          </button>
          <button className="btn-ghost text-xs" disabled={!tl.subtitles.length} title={tl.subtitles.length ? undefined : "No subtitles: no saved voice track"} onClick={() => downloadBlob(new Blob([toSRT(tl)], { type: "application/x-subrip" }), `${sp.id}.srt`)}>
            <Download size={13} /> SRT (this timeline)
          </button>
          <button className="btn-ghost text-xs" disabled={!tl.audio.length || busy === "wav"} title={tl.audio.length ? undefined : "No saved voice track"} onClick={exportWav}>
            <Download size={13} /> {busy === "wav" ? "Mixing…" : "Mix WAV (this timeline)"}
          </button>
          {tl.notes.length > 0 && (
            <ul className="text-[11px] text-muted">
              {tl.notes.slice(0, 3).map((n) => (
                <li key={n}>· {n}</li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      <div className="card overflow-hidden p-0" aria-labelledby="ms-tracks">
        <h3 id="ms-tracks" className="label flex items-center gap-2 px-4 pt-3">
          <Clapperboard size={13} /> Timeline · {tl.shots.length} shots · {tl.subtitles.length} lines · {fmt(tl.duration)}
        </h3>
        <div className="mt-2 grid grid-cols-[92px_minmax(0,1fr)]">
          <ul className="border-e border-line font-mono text-[10px] uppercase tracking-wider text-muted">
            {["Titles", "Picture", "Camera", "Narration", "Dialogue", "Ambience", "Music", "Subtitles", "Parallax"].map((r) => (
              <li key={r} className="flex h-9 items-center border-b border-line px-2">
                {r}
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto" data-scroll-x>
            <div
              className="relative"
              style={{ width }}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                seek((e.clientX - r.left) / pxPerSec);
              }}
            >
              <Row>
                <Block x={0} w={tl.opening.end * pxPerSec} label="Opening title" tone="gold" />
                <Block x={tl.credits.start * pxPerSec} w={(tl.credits.end - tl.credits.start) * pxPerSec} label="Credits" tone="gold" />
              </Row>
              <Row>
                {tl.shots.map((s) => (
                  <button
                    key={s.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(s.id);
                      seek(s.start + 0.001);
                    }}
                    className={`absolute top-1 h-7 overflow-hidden rounded-sm border bg-cover bg-center text-left ${sel?.id === s.id ? "border-gold" : "border-line"}`}
                    style={{ left: s.start * pxPerSec, width: Math.max(4, (s.end - s.start) * pxPerSec - 1), backgroundImage: `url(${shotImageUrl(sp, s.panelId, aspect).url})` }}
                    aria-label={`Shot S${s.sceneIndex + 1} panel ${s.panelIndex + 1}, ${(s.end - s.start).toFixed(1)} seconds`}
                  >
                    <span className="m-0.5 inline-block rounded-sm bg-ink/70 px-1 font-mono text-[9px] text-ivory">
                      {s.sceneIndex + 1}.{s.panelIndex + 1}
                    </span>
                  </button>
                ))}
              </Row>
              <Row>
                {tl.shots.map((s) => (
                  <Block key={s.id} x={s.start * pxPerSec} w={(s.end - s.start) * pxPerSec} label={`${s.transitionIn === "crossfade" ? "⧖ " : ""}${MOVE_LABEL[s.move]}`} tone="line" />
                ))}
              </Row>
              <Row>
                {tl.audio
                  .filter((a) => a.kind === "narration")
                  .map((a) => (
                    <Block key={a.id} x={a.start * pxPerSec} w={a.duration * pxPerSec} label={a.speaker ?? ""} tone="accent" />
                  ))}
              </Row>
              <Row>
                {tl.audio
                  .filter((a) => a.kind === "dialogue")
                  .map((a) => (
                    <Block key={a.id} x={a.start * pxPerSec} w={a.duration * pxPerSec} label={a.speaker ?? ""} tone="sage" />
                  ))}
              </Row>
              {(["bed", "music"] as const).map((k) => (
                <Row key={k}>
                  {tl.audio
                    .filter((a) => a.kind === k)
                    .map((a) => (
                      <Block key={a.id} x={a.start * pxPerSec} w={a.duration * pxPerSec} label={`${a.label} · ${a.gainDb} dB`} tone="line" />
                    ))}
                </Row>
              ))}
              <Row>
                {tl.subtitles.map((c) => (
                  <Block key={c.id} x={c.start * pxPerSec} w={(c.end - c.start) * pxPerSec} label={c.text} tone="ivory" />
                ))}
              </Row>
              <Row>
                <span className="absolute inset-y-1 left-1 flex items-center text-[10px] italic text-muted">
                  Unavailable: parallax needs separated foreground/background layers; the flagship art is single-layer.
                </span>
              </Row>
              <div className="pointer-events-none absolute inset-y-0 w-px bg-gold" style={{ left: t * pxPerSec }} aria-hidden />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="relative h-9 border-b border-line">{children}</div>;
}

function Block({ x, w, label, tone }: { x: number; w: number; label: string; tone: "gold" | "accent" | "sage" | "line" | "ivory" }) {
  const cls = {
    gold: "bg-gold-fill/25 border-gold/60",
    accent: "bg-accent/25 border-accent/60",
    sage: "bg-sage-fill/30 border-sage/60",
    line: "bg-raised border-line",
    ivory: "bg-ivory/10 border-line",
  }[tone];
  return (
    <span className={`absolute top-1 h-7 overflow-hidden truncate rounded-sm border px-1 text-[10px] leading-7 ${cls}`} style={{ left: x, width: Math.max(3, w - 1) }} title={label}>
      {label}
    </span>
  );
}

export default MotionStudio;
