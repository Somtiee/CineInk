import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "About" };

const REUSED: [string, string, string][] = [
  ["Stable Diffusion XL base 1.0", "Stability AI", "CreativeML Open RAIL++-M"],
  ["IP-Adapter (SDXL)", "h94 / Tencent AI Lab", "Apache-2.0"],
  ["OpenCLIP ViT-H-14", "LAION / mlfoundations", "MIT"],
  ["Wan2.2-TI2V-5B-Diffusers (living panels)", "Wan-AI", "Apache-2.0"],
  ["Depth-Anything V2 Small", "depth-anything", "Apache-2.0"],
  ["Kokoro-82M (v1.0 ONNX, q8)", "hexgrad · onnx-community", "Apache-2.0"],
  ["kokoro-js (device voices)", "Xenova", "Apache-2.0 (uses phonemizer; see licence note)"],
  ["Mediabunny (device MP4 encoder + clip decoder)", "Vanilagy", "MPL-2.0"],
  ["Small instruct LLM (Qwen2.5-1.5B-Instruct)", "Qwen", "Apache-2.0"],
  ["FFmpeg", "FFmpeg project", "LGPL/GPL"],
  ["Next.js, React, Tailwind CSS, Motion, Lucide, Zustand, idb, zod", "open source", "MIT / ISC"],
  ["Instrument Serif, Instrument Sans, JetBrains Mono, Comic Neue", "Google Fonts", "SIL OFL 1.1"],
];

export default function About() {
  return (
    <div className="container-cine max-w-4xl py-10">
      <p className="eyebrow">About</p>
      <h1 className="mt-3 font-display text-5xl">
        Cineink is a <em className="text-gold">story studio.</em>
      </h1>
      <p className="mt-4 text-muted">
        CINEINK is a production pipeline for original stories: a Story Director breaks prose into scenes and shots, Character DNA locks each character&rsquo;s look and voice, an Art Director
        compiles prompts for SDXL with IP-Adapter identity conditioning, and the Motion Studio cuts it all into a narrated motion comic. Heavy generation runs on temporary Vast.ai instances; the
        public site replays the finished productions and lets you edit them.
      </p>

      <h2 className="mt-8 font-display text-xl">How the demo stays honest</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
        <li>Story direction, storyboarding, prompt compilation, layout, lettering and motion all run live in your browser.</li>
        <li>Images without a GPU render are procedural draft frames, labelled as such.</li>
        <li>GPU renders are replayed from cache and labelled &ldquo;Pre-rendered on Vast.ai &mdash; cached&rdquo;, with model, GPU and seed.</li>
        <li>Narration and MP4 export can run on your own device (Kokoro-82M in a Web Worker, Mediabunny via WebCodecs); the flagship film&rsquo;s cached voice track is used if you don&rsquo;t generate your own.</li>
        <li>Living panels are short Wan2.2 clips that play inside environment shots of the flagship film. The credits name the model and say it is not character animation.</li>
      </ul>

      <h2 className="mt-8 font-display text-xl">Privacy</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
        <li>Your projects, voices and edits stay in your browser (IndexedDB). We don&rsquo;t have accounts, servers that store them, or analytics that follow you around.</li>
        <li>No cookies or trackers. The one cookie the site ever sets is the operator sign-in token for the GPU worker, and only after an operator signs in.</li>
        <li>Nothing you type or edit is sent to a server unless you deliberately run a live GPU job (operators only). Device voices and device MP4s are computed locally; they never leave your browser.</li>
        <li>Models the site pulls on demand (Kokoro ONNX, ONNX Runtime WebAssembly) come directly from Hugging Face and jsDelivr; those hosts see your IP address like any download.</li>
        <li>Delete any project at any time from the <Link href="/dashboard" className="underline">Dashboard</Link>. Deletion removes the project and its saved voice track from this browser.</li>
      </ul>

      <h2 className="mt-8 font-display text-xl">Built with (reused)</h2>
      <table className="mt-2 w-full text-left text-sm">
        <tbody className="divide-y divide-line">
          {REUSED.map(([n, by, lic]) => (
            <tr key={n}>
              <td className="py-2 pr-3">{n}</td>
              <td className="py-2 pr-3 text-muted">{by}</td>
              <td className="py-2 text-muted">{lic}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-muted">
        Licence note: <code>kokoro-js</code> is published as Apache-2.0 but its upstream <code>phonemizer</code> dependency is built from eSpeak NG (GPL-3.0). The package is shipped unmodified and
        loaded on demand. Review this before any commercial use. See <code>docs/REFERENCES.md</code> for the full list.
      </p>

      <h2 className="mt-8 font-display text-xl">Attribution</h2>
      <p className="mt-2 text-sm text-muted">
        The flagship story &ldquo;The Last Lighthouse&rdquo; and its characters (Nell, Perch) are original to this project. Illustration: SDXL + IP-Adapter on a Vast.ai RTX 3090 (pre-rendered,
        human-reviewed). Voices: Kokoro-82M. Living panels: Wan2.2-TI2V-5B on a Vast.ai RTX 3090. Visit <Link href="/evidence" className="underline">Compute evidence</Link> for the GPU log. AI coding
        assistance: Claude Code.
      </p>
    </div>
  );
}
