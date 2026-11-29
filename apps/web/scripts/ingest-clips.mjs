#!/usr/bin/env node
/**
 * Ingest reviewed GPU living-panel clips (Prompt 9c).
 *
 *   node scripts/ingest-clips.mjs --run ../../services/gpu/production/video-run \
 *        --accept s1-p1-seed1147=s1-p1,s5-p1-seed1147=s5-p1,env-the-last-lighthouse-seed1147=opening-16:9
 *
 * Only clips named in --accept are shipped (tag from the run's index.json = target key).
 * Each is transcoded to VP9 WebM (royalty-free: decodes in every modern browser and in the
 * headless render worker) and recorded in public/media/flagship/clips/clips.json with its
 * GPU provenance and SHA-256. `--clear` empties the manifest.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(here, "..");
const ROOT = resolve(WEB, "../..");
const OUT = join(WEB, "public/media/flagship/clips");
const MANIFEST = join(OUT, "clips.json");
const args = process.argv.slice(2);
const arg = (k) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const TARGETS = /^(s\d+-p\d+|opening-16:9|opening-9:16|credits)$/;

function ffmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const py = [join(ROOT, "services/voice/.venv/Scripts/python.exe"), join(ROOT, "services/voice/.venv/bin/python")].find(existsSync);
  return execFileSync(py, ["-c", "import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"]).toString().trim();
}
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : { format: "cineink-clips@1", production: "The Last Lighthouse", clips: {} };
if (args.includes("--clear")) {
  for (const c of Object.values(manifest.clips)) rmSync(join(WEB, "public", c.url), { force: true });
  manifest.clips = {};
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
  console.log("clips manifest cleared");
  process.exit(0);
}

const run = resolve(arg("run") ?? "");
const accept = (arg("accept") ?? "").split(",").filter(Boolean).map((x) => x.split("="));
if (!existsSync(join(run, "index.json")) || !accept.length) {
  console.error("usage: --run <video-run dir with index.json> --accept tag=target[,tag=target…]");
  process.exit(2);
}
const index = JSON.parse(readFileSync(join(run, "index.json"), "utf8"));
const evidence = existsSync(join(run, "evidence.jsonl")) ? readFileSync(join(run, "evidence.jsonl"), "utf8") : "";
const FF = ffmpeg();
mkdirSync(OUT, { recursive: true });

for (const [tag, target] of accept) {
  const c = index.clips[tag];
  if (!c) throw new Error(`${tag} is not in ${run}/index.json`);
  if (!TARGETS.test(target)) throw new Error(`bad target ${target}`);
  if (c.smoke) throw new Error(`${tag} is a smoke test, not a production clip`);
  const src = join(run, c.mp4);
  if (sha(src) !== c.sha256) throw new Error(`${tag}: SHA-256 mismatch against index.json`);
  const name = `${target.replace(":", "x")}.webm`;
  const dst = join(OUT, name);
  execFileSync(FF, ["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-an", "-c:v", "libvpx-vp9", "-crf", "28", "-b:v", "0", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuv420p", dst]);
  manifest.clips[target] = {
    url: `/media/flagship/clips/${name}`,
    width: c.width,
    height: c.height,
    fps: c.fps,
    frames: c.frames,
    seconds: c.seconds,
    sha256: sha(dst),
    model: c.model,
    gpu: (evidence.match(/"gpu":\s*"([^"]+)"/) ?? [])[1] ?? "NVIDIA GPU (see evidence log)",
    gpuSeconds: c.gpu_seconds,
    seed: c.seed,
    steps: c.steps,
    source: c.source,
    prompt: c.prompt,
  };
  console.log(`✓ ${tag} → ${target}: ${name} (${(statSync(dst).size / 1e6).toFixed(2)} MB, ${c.gpu_seconds.toFixed(0)} GPU-s)`);
}
manifest.updatedAt = new Date().toISOString();
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");
console.log(`manifest: ${Object.keys(manifest.clips).length} clips`);
