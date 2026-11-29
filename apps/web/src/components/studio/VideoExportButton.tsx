"use client";
/** "Export MP4 on this device" (Prompt 9b): WebCodecs + Mediabunny, no server, no GPU. */
import { Film, Loader2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { Screenplay } from "@/lib/contracts";
import { loadFrameAssets } from "@/lib/motion/assets";
import { exportMotionVideo, videoExportSupport } from "@/lib/motion/browserExport";
import { ASPECTS, type Aspect, type MotionTimeline } from "@/lib/motion/timeline";
import { downloadBlob } from "@/lib/publisher/exporters";
import { resolveFamilies } from "@/lib/publisher/backends";

const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;

export function VideoExportButton({ sp, tl, aspect, burnSubtitles, primary = true }: { sp: Screenplay; tl: MotionTimeline; aspect: Aspect; burnSubtitles: boolean; primary?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const support = useMemo(() => (typeof window === "undefined" ? { ok: true } : videoExportSupport()), []);
  const { w, h, slug } = ASPECTS[aspect];

  async function run() {
    setBusy(true);
    setMsg(null);
    abort.current = new AbortController();
    try {
      setProgress("Loading artwork…");
      const assets = await loadFrameAssets(sp, aspect);
      const r = await exportMotionVideo(tl, assets, {
        width: w,
        height: h,
        fam: resolveFamilies(),
        burnSubtitles,
        title: sp.title,
        signal: abort.current.signal,
        onProgress: (p) =>
          setProgress(p.phase === "audio" ? "Mixing the soundtrack…" : p.phase === "finalizing" ? "Finishing the file…" : `Encoding frame ${p.done} of ${p.total} (${Math.round((p.done / p.total) * 100)}%)`),
      });
      downloadBlob(r.blob, `${sp.id}-${slug}.${r.container}`);
      setMsg(
        `${r.container.toUpperCase()} ready: ${r.width}×${r.height}, ${r.seconds.toFixed(1)} s, ${r.videoCodec.toUpperCase()}${r.audioCodec ? ` + ${r.audioCodec.toUpperCase()}` : ", no audio"}, ${mb(r.blob.size)}, encoded on this device in ${r.encodeSeconds.toFixed(0)} s.${r.notes.length ? ` ${r.notes.join(" ")}` : ""}`,
      );
    } catch (e) {
      const err = e as Error;
      setMsg(err.name === "AbortError" ? "Export cancelled. Nothing was downloaded." : `Video export failed: ${err.message}`);
    } finally {
      setBusy(false);
      setProgress(null);
      abort.current = null;
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-2">
        <button className={primary ? "btn-primary" : "btn-ghost text-xs"} disabled={busy || !support.ok} title={support.ok ? undefined : support.reason} onClick={run}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Film size={14} />} {busy ? "Exporting…" : `Export MP4 · ${aspect} (${w}×${h})`}
        </button>
        {busy && (
          <button className="btn-ghost text-xs" onClick={() => abort.current?.abort()}>
            <X size={13} /> Cancel
          </button>
        )}
      </div>
      {(progress || msg) && (
        <p role="status" aria-live="polite" className="text-[11px] text-gold">
          {progress ?? msg}
        </p>
      )}
      {!tl.audio.length && !busy && !msg && <p className="text-[11px] text-muted">No voice track yet: the video will be silent. Generate voices in Voice Studio first.</p>}
    </div>
  );
}
