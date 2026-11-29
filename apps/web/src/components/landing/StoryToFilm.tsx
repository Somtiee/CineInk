"use client";
import Link from "next/link";
import { ArrowRight, Pause, Play, RotateCcw, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "motion/react";
import type { Screenplay } from "@/lib/contracts";
import { buildDemoScreenplay } from "@/lib/demo/project";
import { directStory } from "@/lib/engines/storyDirector";
import { checkContent } from "@/lib/safety";
import { PanelArt } from "../PanelArt";
import { CameraFrame } from "./CameraFrame";
import { Reveal, SectionHead } from "./primitives";

const EXCERPT = `Above the clouds, the city of Halloway floats on a thousand paper lanterns. Wren, a young cartographer with ink-stained fingers, climbs to the rooftops with her clockwork fox Ember.

"Another street gone," Wren whispered, tracing the empty space on her map.
"Then we find out where it went," the fox said.

They follow a trail of cold ash down into the Underlanes. A tall woman in a frayed coat steps out of the dark. "You should not be down here," Sorrel said.`;

const STAGES = ["Story", "Comic", "Film"] as const;
type Stage = (typeof STAGES)[number];

/** Showcase DNA keeps the mini-demo visually consistent with the rest of the site. */
function direct(text: string): Screenplay {
  const showcase = buildDemoScreenplay();
  const sp = directStory({
    title: "Excerpt",
    text,
    genre: "fantasy",
    tone: "wondrous",
    targetScenes: 4,
    cast: [
      { name: "Wren", species: "human" },
      { name: "Ember", species: "clockwork fox" },
      { name: "Sorrel", species: "human" },
    ],
  });
  return { ...sp, characters: sp.characters.map((c) => showcase.characters.find((s) => s.id === c.id) ?? c) };
}

export function StoryToFilm() {
  const [text, setText] = useState(EXCERPT);
  const [sp, setSp] = useState<Screenplay>(() => direct(EXCERPT));
  const [stage, setStage] = useState<Stage>("Story");
  const [error, setError] = useState<string | null>(null);
  const reduce = useReducedMotion();

  const panels = useMemo(() => sp.scenes.flatMap((scene) => scene.panels.map((panel) => ({ scene, panel }))), [sp]);
  const lines = panels.flatMap((p) => p.panel.dialogue).filter((d) => d.kind === "speech").length;

  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(!reduce);
  useEffect(() => {
    if (stage !== "Film" || !playing) return;
    const cur = panels[frame % panels.length];
    const t = setTimeout(() => setFrame((f) => (f + 1) % panels.length), Math.min(4200, cur.panel.durationSec * 800));
    return () => clearTimeout(t);
  }, [stage, playing, frame, panels]);

  function run() {
    setError(null);
    if (text.trim().length < 40) return setError("Write at least a few sentences.");
    const s = checkContent(text);
    if (!s.ok) return setError(s.reasons.join(" "));
    setSp(direct(text));
    setFrame(0);
    setStage("Comic");
  }

  const cur = panels[frame % panels.length];

  return (
    <section className="container-cine py-24 sm:py-32" aria-labelledby="s2f-title">
      <SectionHead
        num="01"
        kicker="Story → Comic → Film"
        id="s2f-title"
        title={
          <>
            One paragraph in. <em className="text-gold">A cut scene out.</em>
          </>
        }
        intro="This runs live in your browser with the same Story Director the studio uses. Edit the passage and direct it again: scenes, shots, camera moves and lettering update from your words."
      />

      <Reveal className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col">
          <label htmlFor="s2f-text" className="label">
            Manuscript
          </label>
          <textarea
            id="s2f-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="field min-h-[260px] flex-1 resize-y bg-surface font-display text-[1.15rem] leading-relaxed lg:min-h-[340px]"
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-accent">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="btn-primary" onClick={run}>
              <Wand2 size={16} /> Direct this passage
            </button>
            <button
              className="btn-ghost"
              onClick={() => {
                setText(EXCERPT);
                setSp(direct(EXCERPT));
                setFrame(0);
              }}
            >
              <RotateCcw size={15} /> Reset
            </button>
          </div>
          <dl className="mt-6 grid grid-cols-3 border-y border-line py-4 font-mono text-xs">
            <div>
              <dt className="text-muted">Scenes</dt>
              <dd className="mt-1 text-lg text-fg">{sp.scenes.length}</dd>
            </div>
            <div>
              <dt className="text-muted">Panels</dt>
              <dd className="mt-1 text-lg text-fg">{panels.length}</dd>
            </div>
            <div>
              <dt className="text-muted">Spoken lines</dt>
              <dd className="mt-1 text-lg text-fg">{lines}</dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0">
          <div role="tablist" aria-label="Output stage" className="mb-4 flex gap-1 border-b border-line">
            {STAGES.map((s, i) => (
              <button
                key={s}
                role="tab"
                id={`s2f-tab-${s}`}
                aria-selected={stage === s}
                aria-controls="s2f-panel"
                onClick={() => setStage(s)}
                className={`-mb-px flex items-baseline gap-2 border-b-2 px-3 py-2.5 text-sm transition ${stage === s ? "border-gold text-fg" : "border-transparent text-muted hover:text-fg"}`}
              >
                <span className="font-mono text-[10px]">0{i + 1}</span> {s}
              </button>
            ))}
          </div>

          <div id="s2f-panel" role="tabpanel" aria-labelledby={`s2f-tab-${stage}`} className="min-h-[340px]">
            {stage === "Story" && (
              <ol className="divide-y divide-line border-y border-line">
                {sp.scenes.map((s) => (
                  <li key={s.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 py-4">
                    <span className="font-mono text-xs text-gold">S{String(s.index + 1).padStart(2, "0")}</span>
                    <p className="font-display text-xl leading-tight">{s.title}</p>
                    <span />
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                      {s.timeOfDay} · {s.mood} · {s.panels.map((p) => p.shot).join(" / ")}
                    </p>
                  </li>
                ))}
              </ol>
            )}
            {stage === "Comic" && (
              <div className="grid grid-cols-2 gap-1.5 bg-ivory p-1.5 sm:grid-cols-3">
                {panels.slice(0, 9).map(({ scene, panel }) => (
                  <PanelArt key={panel.id} scene={scene} panel={panel} cast={sp.characters} compact showBadge={false} className="aspect-[4/3]" />
                ))}
              </div>
            )}
            {stage === "Film" && cur && (
              <div>
                <CameraFrame scene={cur.scene} panel={cur.panel} cast={sp.characters} running={playing} className="aspect-video" />
                <div className="mt-3 flex items-center gap-3 font-mono text-xs text-muted">
                  <button className="btn-ghost min-h-9 px-3" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"}>
                    {playing ? <Pause size={14} /> : <Play size={14} />}
                  </button>
                  <span>
                    Shot {frame + 1}/{panels.length} · {cur.panel.shot} · {cur.panel.camera}
                  </span>
                </div>
              </div>
            )}
          </div>
          {stage !== "Story" && (
            <p className="mt-4 text-xs text-muted">Frames shown are procedural draft frames. In production each panel is rendered on a GPU with the character’s DNA and anchor image.</p>
          )}
          <Link href="/studio" className="mt-6 inline-flex items-center gap-2 text-sm text-gold hover:underline">
            Continue in the full studio <ArrowRight size={14} />
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
