#!/usr/bin/env node
/**
 * Cineink local render worker (Prompt 9) — free, local, no GPU, no paid services.
 *
 *   npm run build && npm run render:flagship -- [--only comic|motion] [--aspects 16:9,9:16]
 *
 * Drives /render in headless Chromium (Playwright) so frames and pages come from the SAME
 * deterministic renderer and publishing engine as the Studio, then:
 *   - streams JPEG frames into FFmpeg (libx264, yuv420p, 30 fps, +faststart),
 *   - builds the audio mix with an FFmpeg filter graph from the timeline's clips
 *     (measured Kokoro WAVs + original procedural beds),
 *   - muxes soft SRT subtitles (widescreen) or burns them in (vertical social edition),
 *   - writes the PDF book, typeset page PNGs, webtoon strips, cover and promo art,
 *   - writes public/media/flagship/manifest.json with sizes and SHA-256.
 *
 * FFmpeg: $FFMPEG, else the imageio-ffmpeg binary in services/voice/.venv.
 * Vercel never runs this; it only serves the files it produces.
 */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { zipSync } from "fflate";

const here = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(here, "..");
const ROOT = resolve(WEB, "../..");
const PUBLIC = join(WEB, "public");
const OUT = join(PUBLIC, "media", "flagship");
const PORT = Number(process.env.RENDER_PORT ?? 3131);
// Honest description embedded in every MP4: mention living panels only when reviewed GPU clips are shipped.
const CLIPS_MANIFEST = join(WEB, "public/media/flagship/clips/clips.json");
const CLIP_COUNT = existsSync(CLIPS_MANIFEST) ? Object.keys(JSON.parse(readFileSync(CLIPS_MANIFEST, "utf8")).clips ?? {}).length : 0;
const MOTION_COMMENT =
  "Cineink motion comic: illustrated stills with camera moves (not character animation)." +
  (CLIP_COUNT ? ` ${CLIP_COUNT} living panels: some backgrounds gently animated with Wan2.2-TI2V-5B on a Vast.ai RTX 3090 (pre-rendered, human-reviewed).` : "") +
  " Art: SDXL + IP-Adapter on Vast.ai RTX 3090 (pre-rendered). Voices: Kokoro-82M on CPU (synthetic).";
const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const ONLY = arg("only", "all");
const ASPECTS = arg("aspects", "16:9,9:16").split(",");
const SLUG = { "16:9": "1080p", "1:1": "square", "9:16": "vertical" };

function ffmpegPath() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const py = join(ROOT, "services/voice/.venv/Scripts/python.exe");
  const pyNix = join(ROOT, "services/voice/.venv/bin/python");
  const exe = existsSync(py) ? py : pyNix;
  return execFileSync(exe, ["-c", "import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"]).toString().trim();
}
const FFMPEG = ffmpegPath();
const ffVersion = execFileSync(FFMPEG, ["-version"]).toString().split("\n")[0];

const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const items = [];
function record(id, group, label, rel, details) {
  const p = join(OUT, rel);
  items.push({ id, group, label, url: `/media/flagship/${rel.replace(/\\/g, "/")}`, bytes: statSync(p).size, sha256: sha256(p), details });
  console.log(`  ✓ ${rel} · ${details} · ${(statSync(p).size / 1e6).toFixed(2)} MB`);
}

async function waitForServer(url, ms = 120_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`server did not start at ${url}`);
}

function run(cmd, argv, { stdin } = {}) {
  return new Promise((res, rej) => {
    const p = spawn(cmd, argv, { stdio: [stdin ? "pipe" : "ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-4000)));
    p.on("error", rej);
    p.on("close", (code) => (code === 0 ? res(err) : rej(new Error(`${cmd} exited ${code}\n${err}`))));
    if (stdin) stdin(p);
  });
}

/** Audio filter graph from the timeline's clips. Returns ffmpeg input args + filter + label. */
function audioGraph(clips, duration, firstInput) {
  const inputs = [];
  const chains = [];
  clips.forEach((c, i) => {
    const file = join(PUBLIC, c.url.replace(/^\//, ""));
    if (!existsSync(file)) throw new Error(`missing audio ${file}`);
    const loop = c.kind === "bed" || c.kind === "music";
    if (loop) inputs.push("-stream_loop", "-1");
    inputs.push("-i", file);
    const idx = firstInput + i;
    const ms = Math.round(c.start * 1000);
    const f = [`aresample=48000`, `aformat=sample_fmts=fltp:channel_layouts=stereo`, `atrim=0:${c.duration.toFixed(3)}`, `asetpts=PTS-STARTPTS`, `volume=${c.gainDb}dB`];
    if (c.fadeIn > 0) f.push(`afade=t=in:st=0:d=${c.fadeIn}`);
    if (c.fadeOut > 0) f.push(`afade=t=out:st=${Math.max(0, c.duration - c.fadeOut).toFixed(3)}:d=${c.fadeOut}`);
    f.push(`adelay=${ms}|${ms}`);
    chains.push(`[${idx}:a]${f.join(",")}[a${i}]`);
  });
  const mix = `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:duration=longest,alimiter=limit=0.95,apad,atrim=0:${duration.toFixed(3)}[aout]`;
  return { inputs, filter: [...chains, mix].join(";"), label: "[aout]" };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const prevManifest = join(OUT, "manifest.json");
  const keep = existsSync(prevManifest) ? JSON.parse(readFileSync(prevManifest, "utf8")).items ?? [] : [];

  console.log(`FFmpeg: ${ffVersion}`);
  const server = spawn(process.execPath, [join(WEB, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], { cwd: WEB, stdio: "ignore" });
  try {
    await waitForServer(`http://localhost:${PORT}/render`);
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    // Surface clip-decoder timeouts / still fallbacks (lib/motion/clipDecoder.ts) so they are never silent.
    page.on("console", (m) => {
      if (m.text().startsWith("[cineink]")) console.warn(`  ! ${m.text()}`);
    });
    page.setDefaultTimeout(600_000);
    await page.goto(`http://localhost:${PORT}/render`);
    await page.waitForFunction(() => window.cineink?.ready === true, null, { timeout: 120_000 });

    if (ONLY === "all" || ONLY === "comic") {
      console.log("Comic book");
      const print = await page.evaluate(() => window.cineink.layout("print-comic"));
      if (print.errors) throw new Error(`print layout has ${print.errors} preflight error(s)`);
      writeFileSync(join(OUT, "the-last-lighthouse.pdf"), Buffer.from(await page.evaluate(() => window.cineink.pdf()), "base64"));
      record("pdf", "comic", "Comic book PDF", "the-last-lighthouse.pdf", `${print.count} pages · 6.625×10.25 in + 3.2 mm bleed · 300 dpi JPEG 92 %`);

      const cover = Buffer.from(await page.evaluate(() => window.cineink.pagePng("print-comic", 0)), "base64");
      writeFileSync(join(OUT, "cover-typeset.png"), cover);
      record("cover-typeset", "art", "Typeset front cover (print)", "cover-typeset.png", `${print.width}×${print.height} px · 300 dpi with bleed`);

      for (const [fmt, dir, label, group] of [
        ["web-page", "pages", "Typeset pages (PNG ZIP)", "comic"],
        ["webtoon", "webtoon", "Vertical webcomic strips (PNG ZIP)", "webcomic"],
      ]) {
        const lay = await page.evaluate((f) => window.cineink.layout(f), fmt);
        rmSync(join(OUT, dir), { recursive: true, force: true });
        if (dir === "webtoon") mkdirSync(join(OUT, dir), { recursive: true });
        const files = {};
        for (let i = 0; i < lay.count; i++) {
          const buf = Buffer.from(await page.evaluate(([f, n]) => window.cineink.pagePng(f, n), [fmt, i]), "base64");
          const name = `${String(i + 1).padStart(2, "0")}.png`;
          // Loose PNGs would duplicate the ZIP in the deploy; keep only the first webtoon strip as a preview.
          if (dir === "webtoon" && i === 0) writeFileSync(join(OUT, dir, name), buf);
          files[name] = [new Uint8Array(buf), { level: 0 }];
        }
        writeFileSync(join(OUT, `${dir}.zip`), zipSync(files));
        record(dir, group, label, `${dir}.zip`, `${lay.count} × ${lay.width}×${lay.height} px`);
        if (dir === "webtoon") record("webtoon-first", "webcomic", "First strip (preview)", `${dir}/01.png`, `${lay.width}×${lay.height} px`);
      }

      for (const [k, name, size] of [
        ["social", "promo-social-1200x630.png", "1200×630 px"],
        ["poster", "promo-poster-1080x1350.png", "1080×1350 px"],
      ]) {
        writeFileSync(join(OUT, name), Buffer.from(await page.evaluate((kind) => window.cineink.promo(kind), k), "base64"));
        record(`promo-${k}`, "art", k === "social" ? "Social card" : "Poster", name, size);
      }
    }

    if (ONLY === "all" || ONLY === "motion") {
      for (const aspect of ASPECTS) {
        const slug = SLUG[aspect];
        console.log(`Motion ${aspect}`);
        const info = await page.evaluate((a) => window.cineink.prepare(a), aspect);
        if (info.imagesLoaded !== info.imagesExpected) throw new Error(`${aspect}: only ${info.imagesLoaded}/${info.imagesExpected} images loaded`);
        const srtName = `the-last-lighthouse.srt`;
        writeFileSync(join(OUT, srtName), info.srt);
        const burn = aspect !== "16:9";
        const out = join(OUT, `the-last-lighthouse-${slug}.mp4`);
        const g = audioGraph(info.audio, info.duration, burn ? 1 : 2);
        const argv = [
          "-y", "-hide_banner", "-loglevel", "error",
          "-f", "image2pipe", "-framerate", String(info.fps), "-c:v", "mjpeg", "-i", "pipe:0",
          ...(burn ? [] : ["-i", join(OUT, srtName)]),
          ...g.inputs,
          // JPEG frames are full-range; convert to standard limited-range BT.709 yuv420p for every player.
          "-filter_complex", `[0:v]scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[vout];${g.filter}`,
          "-map", "[vout]", "-map", g.label,
          ...(burn ? [] : ["-map", "1:s", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng"]),
          "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p", "-r", String(info.fps),
          "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
          "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
          "-movflags", "+faststart", "-t", info.duration.toFixed(3),
          "-metadata", "title=The Last Lighthouse",
          "-metadata", `comment=${MOTION_COMMENT}`,
          out,
        ];
        const t0 = Date.now();
        const BATCH = 15;
        await run(FFMPEG, argv, {
          stdin: (p) => {
            (async () => {
              for (let f = 0; f < info.frames; f += BATCH) {
                const n = Math.min(BATCH, info.frames - f);
                const jpgs = await page.evaluate(([a, s, c, b]) => window.cineink.frames(a, s, c, b, 0.92), [aspect, f, n, burn]);
                for (const j of jpgs) if (!p.stdin.write(Buffer.from(j, "base64"))) await new Promise((r) => p.stdin.once("drain", r));
                if (f % 300 === 0) process.stdout.write(`    frame ${f}/${info.frames}\r`);
              }
              p.stdin.end();
            })().catch((e) => {
              console.error(e);
              p.kill();
            });
          },
        });
        const secs = ((Date.now() - t0) / 1000).toFixed(0);
        record(`mp4-${slug}`, "motion", aspect === "16:9" ? "Narrated motion comic · 1080p" : aspect === "9:16" ? "Vertical social edition · 1080×1920" : "Square edition", `the-last-lighthouse-${slug}.mp4`, `${info.width}×${info.height} · ${info.fps} fps · ${info.duration.toFixed(1)} s · H.264/AAC${burn ? " · burned-in subtitles" : " · soft English subtitles"} · rendered in ${secs} s`);
        if (aspect === ASPECTS[0]) {
          record("srt", "motion", "Subtitles (SRT)", srtName, `${info.subtitles.length} cues · timed from measured audio`);
          const wav = join(OUT, "the-last-lighthouse-narration.wav");
          const ga = audioGraph(info.audio, info.duration, 0);
          await run(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...ga.inputs, "-filter_complex", ga.filter, "-map", ga.label, "-c:a", "pcm_s16le", "-ar", "48000", wav]);
          record("wav", "motion", "Narration & dialogue mix (WAV)", "the-last-lighthouse-narration.wav", `48 kHz stereo PCM · ${info.duration.toFixed(1)} s`);
        }
      }
    }
    await browser.close();
  } finally {
    // On Windows `next start` spawns a child server; kill the whole tree so no server is left behind.
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else server.kill();
  }

  const merged = [...keep.filter((k) => !items.some((i) => i.id === k.id)), ...items];
  writeFileSync(
    prevManifest,
    JSON.stringify({ format: "cineink-media@1", production: "The Last Lighthouse", createdAt: new Date().toISOString(), renderer: `Cineink render worker · Playwright Chromium + ${ffVersion.replace(/ Copyright.*/, "")}`, items: merged }, null, 2) + "\n",
  );
  console.log(`manifest: ${merged.length} items → ${prevManifest}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
