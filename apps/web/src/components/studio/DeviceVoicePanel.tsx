"use client";
/** "Generate voices on this device" (Prompt 9b): Kokoro-82M in the browser via kokoro-js. */
import { Cpu, Loader2, Trash2, Wand2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { Screenplay, VoiceTrack } from "@/lib/contracts";
import { KOKORO_JS, browserVoiceSupport, planLines, staleLines, synthesizeInBrowser } from "@/lib/voice/browserKokoro";
import { useVoiceStore } from "@/lib/voice/useVoiceTrack";

const mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`;

export function DeviceVoicePanel({ sp, track, source }: { sp: Screenplay; track: VoiceTrack | null; source: "device" | "pre-rendered" | null }) {
  const put = useVoiceStore((s) => s.put);
  const remove = useVoiceStore((s) => s.remove);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const support = useMemo(() => (typeof window === "undefined" ? { ok: true } : browserVoiceSupport()), []);
  const count = useMemo(() => planLines(sp).length, [sp]);
  const stale = useMemo(() => (track && source === "device" ? staleLines(sp, track).length : 0), [sp, track, source]);

  async function generate() {
    setBusy(true);
    setMsg(null);
    abort.current = new AbortController();
    try {
      const r = await synthesizeInBrowser(sp, {
        signal: abort.current.signal,
        onProgress: (p) =>
          setProgress(p.phase === "model" ? `Downloading the voice model${p.total ? ` · ${mb(p.done)} of ${mb(p.total)}` : "…"}` : `Voicing line ${Math.min(p.done + 1, p.total)} of ${p.total}${p.label ? ` · ${p.label.slice(0, 60)}` : ""}`),
      });
      await put(sp.id, r);
      setMsg(
        `${r.track.lines.length} lines voiced on this device in ${r.track.synthesis.cpuSeconds.toFixed(0)} s (${r.track.master.durationSec.toFixed(1)} s of speech).${r.track.failures.length ? ` ${r.track.failures.length} line(s) failed.` : ""}`,
      );
    } catch (e) {
      const err = e as Error;
      setMsg(err.name === "AbortError" ? "Stopped. Nothing was saved." : `Voice generation failed: ${err.message}`);
    } finally {
      setBusy(false);
      setProgress(null);
      abort.current = null;
    }
  }

  return (
    <article className="card p-4" aria-labelledby="vs-device">
      <div className="flex flex-wrap items-center gap-3">
        <h3 id="vs-device" className="flex items-center gap-2 font-display">
          <Cpu size={14} /> Voices made on this device
        </h3>
        {source === "device" && <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">In use{stale ? ` · ${stale} line(s) changed since` : ""}</span>}
      </div>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Runs Kokoro-82M ({KOKORO_JS.dtype}) in your browser with kokoro-js. The first run downloads about 90 MB from Hugging Face and caches it; after that it works offline. Your
        script and audio stay on this device. {count} line{count === 1 ? "" : "s"} to voice. Respellings from the lexicon apply; IPA entries need the CPU worker.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={busy || !support.ok || !count} title={!support.ok ? support.reason : !count ? "No lines to voice" : undefined} onClick={generate}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} {source === "device" ? "Regenerate voices" : "Generate voices on this device"}
        </button>
        {busy && (
          <button className="btn-ghost" onClick={() => abort.current?.abort()}>
            <X size={14} /> Cancel
          </button>
        )}
        {source === "device" && !busy && (
          <button
            className="btn-ghost"
            onClick={async () => {
              await remove(sp.id);
              setMsg("Device voices removed.");
            }}
          >
            <Trash2 size={14} /> Remove device voices
          </button>
        )}
      </div>
      {(progress || msg) && (
        <p role="status" aria-live="polite" className="mt-2 text-xs text-gold">
          {progress ?? msg}
        </p>
      )}
    </article>
  );
}
