"use client";
/**
 * Export Studio (Prompt 9).
 *  - Pre-rendered flagship productions: genuine files made by the local render worker
 *    (scripts/render-flagship.mjs, FFmpeg), listed from /media/flagship/manifest.json with
 *    their measured resolution, duration and SHA-256.
 *  - Browser exports for any project: PDF, page PNGs, vertical webcomic sequence, original
 *    illustrations, project JSON, asset ZIP, SRT and narration WAV — all built locally.
 *  - MP4 rendering is heavyweight and runs on a local worker with FFmpeg; this public
 *    site (Vercel) does not run FFmpeg, so it is never offered as a live button here.
 */
import { BookOpen, Clapperboard, Download, FileArchive, FileJson, Film, Image as ImageIcon, Loader2, Smartphone, Subtitles, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { ScreenplaySchema, StoryInputSchema } from "@/lib/contracts";
import { cachedAsset } from "@/lib/demo/cachedArt";
import { assetZip, bookPdf, illustrationsZip, pagesZip } from "@/lib/exports/comic";
import { useVoiceTrack } from "@/lib/voice/useVoiceTrack";
import { VideoExportButton } from "./VideoExportButton";
import type { Aspect } from "@/lib/motion/timeline";
import { renderMixWav } from "@/lib/motion/audio";
import { buildMotionTimeline, toSRT } from "@/lib/motion/timeline";
import { downloadBlob } from "@/lib/publisher/exporters";
import { useStudio } from "@/lib/store";

const ProjectFileSchema = z.object({ format: z.literal("cineink-project@1"), input: StoryInputSchema, screenplay: ScreenplaySchema });

const MediaManifestSchema = z.object({
  format: z.literal("cineink-media@1"),
  production: z.string(),
  createdAt: z.string(),
  renderer: z.string(),
  items: z.array(
    z.object({
      id: z.string(),
      group: z.enum(["comic", "webcomic", "motion", "art"]),
      label: z.string(),
      url: z.string(),
      bytes: z.number(),
      sha256: z.string(),
      details: z.string(),
    }),
  ),
});
type MediaManifest = z.infer<typeof MediaManifestSchema>;

const mb = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export function ExportStudio() {
  const { input, screenplay: sp, replaceScreenplay: load } = useStudio();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [media, setMedia] = useState<MediaManifest | null>(null);
  const isFlagship = sp.scenes[0]?.panels[0]?.id.startsWith("proj-the-last-lighthouse") ?? false;
  const { track, source: voiceSource } = useVoiceTrack(sp);
  const [videoAspect, setVideoAspect] = useState<Aspect>("16:9");
  const tl = useMemo(() => buildMotionTimeline(sp, track), [sp, track]);
  const base = sp.id.replace(/[^a-z0-9-]/gi, "-");

  useEffect(() => {
    if (!isFlagship) return;
    let alive = true;
    fetch("/media/flagship/manifest.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const p = MediaManifestSchema.safeParse(j);
        if (alive) setMedia(p.success ? p.data : null);
      })
      .catch(() => alive && setMedia(null));
    return () => {
      alive = false;
    };
  }, [isFlagship]);

  const projectJson = () => JSON.stringify({ format: "cineink-project@1", input, screenplay: sp }, null, 2);

  async function run(id: string, fn: () => Promise<string>) {
    setBusy(id);
    setMsg(null);
    setProgress(null);
    try {
      setMsg(await fn());
    } catch (e) {
      setMsg(`Export failed: ${(e as Error).message}. Nothing was downloaded; you can retry.`);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  const coverUrl = cachedAsset("cover:front")?.url ?? null;
  const groups: { id: MediaManifest["items"][number]["group"]; title: string; icon: React.ReactNode }[] = [
    { id: "comic", title: "Comic book", icon: <BookOpen size={16} /> },
    { id: "webcomic", title: "Mobile webcomic", icon: <Smartphone size={16} /> },
    { id: "motion", title: "Motion comic", icon: <Film size={16} /> },
    { id: "art", title: "Cover & promotional art", icon: <ImageIcon size={16} /> },
  ];

  return (
    <section className="flex flex-col gap-6" aria-labelledby="ex-title">
      <header>
        <p className="eyebrow">Export Studio</p>
        <h2 id="ex-title" className="mt-1 font-display text-3xl sm:text-4xl">
          Take it with you
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Everything here runs on your device: comic exports, voices and narrated MP4 video. The flagship files below were pre-rendered with FFmpeg on a local render worker; the site itself
          never runs FFmpeg.
        </p>
      </header>

      {msg && (
        <p role="status" className="text-sm text-gold">
          {msg}
        </p>
      )}

      {isFlagship && (
        <article className="card p-4" aria-labelledby="ex-pre">
          <h3 id="ex-pre" className="font-display text-xl">
            The Last Lighthouse · pre-rendered productions
          </h3>
          {media ? (
            <>
              <p className="mt-1 text-xs text-muted">
                Rendered {new Date(media.createdAt).toLocaleString()} by {media.renderer}. Every file is listed with its measured size and SHA-256.
              </p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {groups.map((g) => {
                  const items = media.items.filter((i) => i.group === g.id);
                  if (!items.length) return null;
                  return (
                    <section key={g.id} className="rounded-md border border-line p-3" aria-label={g.title}>
                      <h4 className="flex items-center gap-2 font-display">
                        {g.icon} {g.title}
                      </h4>
                      <ul className="mt-2 flex flex-col gap-2">
                        {items.map((i) => (
                          <li key={i.id} className="flex flex-wrap items-center gap-2 text-sm">
                            <a className="btn-ghost min-h-8 px-2 text-xs" href={i.url} download>
                              <Download size={12} /> {i.label}
                            </a>
                            <span className="font-mono text-[10px] text-muted">
                              {i.details} · {mb(i.bytes)} · sha256 {i.sha256.slice(0, 10)}…
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted">The pre-rendered files are not on this server yet. Run the local render worker (see below).</p>
          )}
        </article>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <ExportCard icon={<BookOpen className="text-gold" />} title="Comic book · PDF" body="Every page typeset at true trim + bleed (6.625 × 10.25 in, 300 dpi), JPEG 92 % inside the PDF. Built in your browser.">
          <button
            className="btn-primary"
            disabled={!!busy}
            onClick={() =>
              run("pdf", async () => {
                const { blob, pages } = await bookPdf(sp, (d, t) => setProgress(`Page ${d} of ${t}`));
                downloadBlob(blob, `${base}.pdf`);
                return `PDF ready: ${pages} pages, ${mb(blob.size)}.`;
              })
            }
          >
            {busy === "pdf" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {busy === "pdf" ? progress ?? "Building…" : "Download PDF"}
          </button>
        </ExportCard>

        <ExportCard icon={<FileArchive className="text-gold" />} title="Typeset pages · PNG" body="Every page as a PNG at the web layout's native 1600 px width, lettering included. ZIP built in your browser.">
          <button
            className="btn-primary"
            disabled={!!busy}
            onClick={() =>
              run("pages", async () => {
                const { blob, count, size } = await pagesZip(sp, "web-page", (d, t) => setProgress(`Page ${d} of ${t}`));
                downloadBlob(blob, `${base}-pages.zip`);
                return `${count} pages (${size} px), ${mb(blob.size)}.`;
              })
            }
          >
            {busy === "pages" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {busy === "pages" ? progress ?? "Rendering…" : "Download pages ZIP"}
          </button>
        </ExportCard>

        <ExportCard icon={<Smartphone className="text-gold" />} title="Vertical webcomic" body="The webtoon strips (800 px wide) as a numbered PNG sequence for mobile platforms.">
          <button
            className="btn-primary"
            disabled={!!busy}
            onClick={() =>
              run("webtoon", async () => {
                const { blob, count, size } = await pagesZip(sp, "webtoon", (d, t) => setProgress(`Strip ${d} of ${t}`));
                downloadBlob(blob, `${base}-webtoon.zip`);
                return `${count} strips (${size} px), ${mb(blob.size)}.`;
              })
            }
          >
            {busy === "webtoon" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {busy === "webtoon" ? progress ?? "Rendering…" : "Download strips ZIP"}
          </button>
        </ExportCard>

        <ExportCard icon={<ImageIcon className="text-gold" />} title="Original illustrations" body="Panel art and the cover exactly as stored — original resolution, no re-encoding.">
          <button
            className="btn-primary"
            disabled={!!busy || !sp.scenes.some((s) => s.panels.some((p) => p.art && !p.art.url.startsWith("data:")))}
            title={sp.scenes.some((s) => s.panels.some((p) => p.art)) ? undefined : "This project has no rendered illustrations yet (draft frames only)."}
            onClick={() =>
              run("art", async () => {
                const { blob, count, missing } = await illustrationsZip(sp, coverUrl && isFlagship ? [{ name: "cover", url: coverUrl }] : []);
                downloadBlob(blob, `${base}-illustrations.zip`);
                return `${count} files, ${mb(blob.size)}${missing.length ? ` · ${missing.length} missing` : ""}.`;
              })
            }
          >
            {busy === "art" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download illustrations
          </button>
          {coverUrl && isFlagship && (
            <a className="btn-ghost" href={coverUrl} download>
              <Download size={14} /> Cover artwork (original)
            </a>
          )}
        </ExportCard>

        <ExportCard icon={<Subtitles className="text-gold" />} title="Subtitles & narration" body={track ? `SRT and a 48 kHz stereo WAV mix of narration, dialogue, ambience and music, timed by this project's motion timeline (${tl.duration.toFixed(1)} s).` : "Needs a saved voice track (Voice Studio)."}>
          <button className="btn-primary" disabled={!track || !!busy} title={track ? undefined : "No saved voice track for this project"} onClick={() => downloadBlob(new Blob([toSRT(tl)], { type: "application/x-subrip" }), `${base}.srt`)}>
            <Download size={14} /> SRT
          </button>
          <button
            className="btn-ghost"
            disabled={!track || !!busy}
            title={track ? undefined : "No saved voice track for this project"}
            onClick={() =>
              run("wav", async () => {
                const { blob, missing } = await renderMixWav(tl);
                downloadBlob(blob, `${base}-narration-mix.wav`);
                return `WAV ready: ${tl.duration.toFixed(1)} s, ${mb(blob.size)}${missing.length ? ` · ${missing.length} source(s) missing` : ""}.`;
              })
            }
          >
            {busy === "wav" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Narration WAV
          </button>
        </ExportCard>

        <ExportCard icon={<FileJson className="text-gold" />} title="Project & asset bundle" body="The project JSON (screenplay, Character DNA, voices, provenance), or one ZIP with the JSON, original art and subtitles.">
          <button className="btn-primary" disabled={!!busy} onClick={() => downloadBlob(new Blob([projectJson()], { type: "application/json" }), `${base}.cineink.json`)}>
            <Download size={14} /> Project JSON
          </button>
          <button
            className="btn-ghost"
            disabled={!!busy}
            onClick={() =>
              run("zip", async () => {
                const extras =
                  voiceSource === "pre-rendered"
                    ? [{ name: "audio/voice-track.json", url: "/audio/flagship/voice-track.json" }]
                    : track
                      ? [{ name: "audio/narration.wav", url: track.master.url }, ...track.lines.map((l) => ({ name: `audio/lines/${l.id}.wav`, url: l.url }))]
                      : [];
                const { blob, count, missing } = await assetZip(sp, projectJson(), extras, track ? { "subtitles.srt": toSRT(tl) } : {});
                downloadBlob(blob, `${base}-assets.zip`);
                return `Asset ZIP: ${count} entries, ${mb(blob.size)}${missing.length ? ` · ${missing.length} missing` : ""}.`;
              })
            }
          >
            {busy === "zip" ? <Loader2 size={14} className="animate-spin" /> : <FileArchive size={14} />} Asset ZIP
          </button>
          <button className="btn-ghost" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Import project
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const parsed = ProjectFileSchema.parse(JSON.parse(await f.text()));
                load(parsed.input, parsed.screenplay);
                setMsg(`Imported “${parsed.screenplay.title}”.`);
              } catch (err) {
                setMsg(`Not a valid Cineink project: ${(err as Error).message.slice(0, 160)}`);
              }
            }}
          />
        </ExportCard>

        <ExportCard
          icon={<Clapperboard className="text-gold" />}
          title="Narrated MP4"
          body={`Encoded on this device with your browser's video encoder (WebCodecs), from the same timeline and renderer as the pre-rendered films. ${track ? `Uses ${voiceSource === "device" ? "the voices made on this device" : "the pre-rendered voice track"}.` : "No voice track yet, so it will be silent."} Nothing is uploaded.`}
        >
          <div role="radiogroup" aria-label="Video format" className="inline-flex rounded-full border border-line p-0.5 text-xs">
            {(["16:9", "1:1", "9:16"] as Aspect[]).map((a) => (
              <button key={a} role="radio" aria-checked={videoAspect === a} onClick={() => setVideoAspect(a)} className={`rounded-full px-3 py-1 ${videoAspect === a ? "bg-ivory text-ink" : "text-muted"}`}>
                {a}
              </button>
            ))}
          </div>
          <VideoExportButton sp={sp} tl={tl} aspect={videoAspect} burnSubtitles />
        </ExportCard>
      </div>
    </section>
  );
}

function ExportCard({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col gap-3 p-5">
      {icon}
      <h3 className="font-display text-lg">{title}</h3>
      <p className="flex-1 text-sm text-muted">{body}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </section>
  );
}

export default ExportStudio;
