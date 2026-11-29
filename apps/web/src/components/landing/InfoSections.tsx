import { hasCachedFlagshipArt } from "@/lib/demo/cachedArt";
import Link from "next/link";
import { ArrowUpRight, Minus, Plus } from "lucide-react";
import { Reveal, SectionHead } from "./primitives";

const USES = [
  [
    "Independent comic authors",
    "Turn a finished short story into a lettered comic with characters who stay on-model from the first page to the last.",
    ["Character DNA", "Page layout", "Print / PDF"],
  ],
  [
    "Webtoon serialists",
    "Draft vertical episodes quickly, then refine shots and timing panel by panel before committing to final art.",
    ["Vertical reader", "Storyboard", "9:16 motion"],
  ],
  [
    "Teachers and writing workshops",
    "Show students how prose becomes scenes, shots and dialogue — the Story Director explains its choices on screen.",
    ["Scene breakdown", "Shot grammar", "Read-through"],
  ],
  [
    "Narrative and game designers",
    "Pitch a world with an animated proof of concept instead of a document.",
    ["Motion comic", "Voice casting", "Project export"],
  ],
  [
    "Small studios and previs",
    "Block out a sequence with camera moves and timing before a storyboard artist or animator joins.",
    ["Camera moves", "Timeline", "WebM / MP4"],
  ],
] as const;

export function UseCases() {
  return (
    <section
      className="container-cine py-24 sm:py-32"
      aria-labelledby="uses-title"
    >
      <SectionHead
        num="05"
        kicker="Who it’s for"
        id="uses-title"
        title={
          <>
            Built for people <em className="text-gold">who write.</em>
          </>
        }
        intro="Cineink is a production tool, not a slot machine. You stay the author: every scene, shot, line and colour stays editable."
      />
      <Reveal>
        <ol className="border-t border-line">
          {USES.map(([t, d, tags], i) => (
            <li
              key={t}
              className="grid gap-3 border-b border-line py-7 md:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1.3fr)] md:items-baseline md:gap-x-8 lg:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1.2fr)_17rem]"
            >
              <span className="font-mono text-xs text-gold">0{i + 1}</span>
              <h3 className="font-display text-2xl leading-tight sm:text-3xl">
                {t}
              </h3>
              <p className="text-sm leading-relaxed text-muted md:text-base">
                {d}
              </p>
              <ul className="flex flex-wrap gap-1.5 md:col-start-3 lg:col-start-auto lg:justify-end">
                {tags.map((g) => (
                  <li
                    key={g}
                    className="rounded-full border border-line px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted"
                  >
                    {g}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Reveal>
    </section>
  );
}

const MODULES: [string, string, string][] = [
  [
    "Story Director",
    "Rule-based director in your browser",
    "Small instruct LLM, JSON-validated",
  ],
  ["Character DNA", "Fully editable", "Same, plus reference-sheet anchors"],
  ["Character Studio", "Cached sheets when available", "SDXL reference sheets"],
  ["Art Director", "Live prompt compiler", "Same prompts sent to SDXL"],
  ["Storyboard Studio", "Fully interactive", "Fully interactive"],
  ["Comic Reader", "Pages + webtoon, print to PDF", "Same, with GPU art"],
  [
    "Consistency Inspector",
    "Colour-palette heuristic (labelled)",
    "OpenCLIP similarity to anchor",
  ],
  ["Voice Studio", "Your browser’s voice", "Kokoro-82M per character"],
  [
    "Motion Studio",
    "Canvas player, WebM recording",
    "FFmpeg MP4 with narration",
  ],
  ["Export", "Project JSON, PDF, WebM", "Plus MP4"],
  ["Library", "Saved on your device (IndexedDB)", "Same"],
  [
    "GPU Evidence",
    "Log exported from real sessions, or empty",
    "Live job log with cost",
  ],
];

export function LiveVsDemo() {
  return (
    <section
      id="live-demo"
      className="scroll-mt-20 border-y border-line bg-surface py-24 sm:py-32"
      aria-labelledby="live-title"
    >
      <div className="container-cine">
        <SectionHead
          num="06"
          kicker="Live vs demo"
          id="live-title"
          title={
            <>
              What runs where, <em className="text-gold">stated plainly.</em>
            </>
          }
          intro="The public site never touches a paid GPU. Anything rendered on a GPU earlier is replayed with a “cached” label and its model, GPU and seed. Live inference is limited to a supervised operator session."
        />
        <Reveal>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[640px] text-left text-sm">
              <caption className="sr-only">
                Module availability in the public demo and with the GPU worker
              </caption>
              <thead className="bg-raised font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Department
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Public demo · no GPU
                  </th>
                  <th scope="col" className="px-4 py-3 font-normal">
                    Live · Vast.ai GPU worker
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {MODULES.map(([m, d, l], i) => (
                  <tr key={m}>
                    <th scope="row" className="px-4 py-3 font-normal">
                      <span className="mr-3 font-mono text-[11px] text-gold">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {m}
                    </th>
                    <td className="px-4 py-3 text-muted">{d}</td>
                    <td className="px-4 py-3 text-muted">{l}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
        <p className="label mt-8">Labels you’ll see on every image</p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-3 text-xs text-muted">
          {[
            ["bg-raised text-muted", "Draft frame · procedural, not AI"],
            ["bg-gold-fill text-ink", "Pre-rendered on Vast.ai — cached"],
            ["bg-accent text-ivory", "Live · GPU"],
          ].map(([cls, t]) => (
            <li key={t} className="flex items-center gap-2">
              <span
                className={`rounded px-2 py-1 text-[11px] font-semibold ${cls}`}
              >
                {t}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function BuiltOnVast() {
  return (
    <section
      className="container-cine py-24 sm:py-32"
      aria-labelledby="vast-title"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-16">
        <Reveal>
          <p className="eyebrow flex items-center gap-3">
            <span className="text-muted">07</span>
            <span aria-hidden className="h-px w-8 bg-line" />
            Infrastructure
          </p>
          <h2
            id="vast-title"
            className="mt-4 font-display text-[2.4rem] leading-[1.02] sm:text-5xl"
          >
            Built on rented GPUs, <em className="text-gold">by the hour.</em>
          </h2>
        </Reveal>
        <Reveal
          delay={0.1}
          className="space-y-5 text-base leading-relaxed text-muted"
        >
          <p>
            Image, voice and similarity models run on temporary GPU instances
            rented from the Vast.ai marketplace. A supervising adult starts each
            session by hand, approves the cost, and destroys the instance
            afterwards. The site has no code that rents, starts or pays for
            GPUs.
          </p>
          <p>
            Every GPU job is written to an evidence log with model, GPU, seconds
            and estimated cost, against a hard $5 budget. The log is published
            as recorded; if it’s empty, the page says so.
          </p>
          <p className="text-sm">
            Cineink is an independent entry in the Vast.ai Fall 2026 Showcase.
            It isn’t affiliated with, sponsored or endorsed by Vast.ai.
          </p>
          <Link
            href="/evidence"
            className="inline-flex items-center gap-2 text-sm text-gold hover:underline"
          >
            View the GPU evidence log <ArrowUpRight size={14} />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  [
    "Is the art on this site AI-generated?",
    hasCachedFlagshipArt
      ? "Partly. The Last Lighthouse art was generated with SDXL + IP-Adapter on a rented Vast.ai RTX 3090, then reviewed by a person: 56 images accepted, 53 rejected with reasons. Every cached image is labelled with its model, GPU, seed and job id. The Lantern Cartographer example and the character studies are still code-drawn studio artwork."
      : "Not yet. Panels are procedural draft frames drawn by code, and the cover, hero and character studies are temporary studio artwork. GPU renders replace them, each with a “cached” label showing its model, GPU and seed.",
  ],
  [
    "Can I use my own story?",
    "Yes. Paste it into the Studio and the Story Director breaks it into four to six scenes. Characters must be original: the safety filter refuses real people and existing franchise characters.",
  ],
  [
    "Where is my work stored?",
    "In your browser’s IndexedDB, on your device only. Export a project file to move it elsewhere. Cineink has no accounts and no server-side storage for the demo.",
  ],
  [
    "Why does the demo voice sound different from the films?",
    "The demo uses your browser’s built-in speech voices. Final narration uses Kokoro-82M on the GPU worker, which isn’t publicly reachable.",
  ],
  [
    "How do you keep characters consistent?",
    "Character DNA fixes seed, silhouette, palette and outfit; a reference sheet conditions every render through IP-Adapter; OpenCLIP scores each panel against that anchor.",
  ],
  [
    "Which models does Cineink use?",
    "Stable Diffusion XL, IP-Adapter, OpenCLIP, Kokoro-82M, a small open instruct LLM and FFmpeg. Licences are listed on the About page.",
  ],
];

export function Faq() {
  return (
    <section
      id="faq"
      className="scroll-mt-20 border-t border-line py-24 sm:py-32"
      aria-labelledby="faq-title"
    >
      <div className="container-cine grid gap-10 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-16">
        <Reveal>
          <p className="eyebrow flex items-center gap-3">
            <span className="text-muted">08</span>
            <span aria-hidden className="h-px w-8 bg-line" />
            Questions
          </p>
          <h2
            id="faq-title"
            className="mt-4 font-display text-[2.4rem] leading-[1.02] sm:text-5xl"
          >
            Frequently <em className="text-gold">asked.</em>
          </h2>
        </Reveal>
        <div className="border-t border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-line">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left text-base sm:text-lg [&::-webkit-details-marker]:hidden">
                {q}
                <span className="shrink-0 text-gold">
                  <Plus size={18} className="group-open:hidden" aria-hidden />
                  <Minus
                    size={18}
                    className="hidden group-open:block"
                    aria-hidden
                  />
                </span>
              </summary>
              <p className="pb-6 pr-8 text-sm leading-relaxed text-muted sm:text-base">
                {a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section className="container-cine pb-8 pt-8">
      <Reveal className="flex flex-col items-start justify-between gap-8 border-t border-line pt-16 md:flex-row md:items-end">
        <h2 className="max-w-[16ch] font-display text-5xl leading-[0.95] sm:text-6xl lg:text-7xl">
          Your story, <em className="text-gold">on screen.</em>
        </h2>
        <Link href="/dashboard" className="btn-primary px-7 py-3 text-base">
          Enter Studio <ArrowUpRight size={17} />
        </Link>
      </Reveal>
    </section>
  );
}
