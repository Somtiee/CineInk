"use client";
import { Plus, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { useState } from "react";
import { StoryInputSchema } from "@/lib/contracts";
import { directStory } from "@/lib/engines/storyDirector";
import { ART_STYLES } from "@/lib/engines/styles";
import { getProvider, SafetyError } from "@/lib/providers";
import { useStudio } from "@/lib/store";
import { buildDemoScreenplay } from "@/lib/demo/project";
import { DEMO_STORY } from "@/lib/demo/story";

/** Full manuscript editor + Story Director inputs. Extracted from the old StoryStep. */
export function StoryInputForm() {
  const { input, setInput, replaceScreenplay, setModule, mode } = useStudio();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [workerFailed, setWorkerFailed] = useState(false);

  async function direct(useBrowser = false) {
    setErrors([]);
    setWorkerFailed(false);
    const parsed = StoryInputSchema.safeParse({ ...input, cast: input.cast.filter((c) => c.name.trim()) });
    if (!parsed.success) {
      setErrors(parsed.error.issues.map((i) => `${i.path.join(".") || "story"}: ${i.message}`));
      return;
    }
    setBusy(true);
    try {
      const sp = useBrowser ? directStory(parsed.data) : await getProvider(mode).directStory(parsed.data);
      replaceScreenplay(parsed.data, sp);
      setModule("screenplay");
    } catch (e) {
      if (e instanceof SafetyError) setErrors(e.reasons);
      else {
        setErrors([`Story Director failed: ${(e as Error).message}`]);
        if (mode !== "demo") setWorkerFailed(true);
      }
    } finally {
      setBusy(false);
    }
  }

  const words = input.text.trim().split(/\s+/).filter(Boolean).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[1fr_320px]">
      <section className="card p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="title">Title</label>
            <input id="title" className="field font-display text-lg" value={input.title} onChange={(e) => setInput({ title: e.target.value })} maxLength={120} />
          </div>
          <div>
            <label className="label" htmlFor="genre">Genre</label>
            <input id="genre" className="field" value={input.genre} onChange={(e) => setInput({ genre: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="tone">Tone</label>
            <input id="tone" className="field" value={input.tone} onChange={(e) => setInput({ tone: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="audience">Audience</label>
            <select id="audience" className="field" value={input.audience ?? "all-ages"} onChange={(e) => setInput({ audience: e.target.value as NonNullable<typeof input.audience> })}>
              {(["all-ages", "teen", "adult"] as const).map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="format">Comic format</label>
            <select id="format" className="field" value={input.format ?? "comic"} onChange={(e) => setInput({ format: e.target.value as NonNullable<typeof input.format> })}>
              <option value="comic">Comic</option>
              <option value="webcomic">Webcomic</option>
              <option value="motion">Motion comic</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="illustrationStyle">Illustration style</label>
            <select id="illustrationStyle" className="field" value={input.illustrationStyle ?? "ink-lantern"} onChange={(e) => setInput({ illustrationStyle: e.target.value })}>
              {ART_STYLES.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="duration">Motion duration (seconds)</label>
            <input
              id="duration"
              type="number"
              className="field"
              min={15}
              max={600}
              value={input.targetDurationSec ?? 90}
              onChange={(e) => setInput({ targetDurationSec: Number(e.target.value) })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="story">Manuscript · {words} words</label>
            <textarea id="story" className="field min-h-[320px] font-serif text-[15px] leading-relaxed" value={input.text} onChange={(e) => setInput({ text: e.target.value })} />
            <div className="mt-2 flex items-center justify-between text-xs text-muted">
              <p>Separate beats with blank lines. Put dialogue in quotes with an attribution, e.g. &ldquo;Run,&rdquo; Nell said.</p>
              <label className="shrink-0 cursor-pointer text-gold hover:underline">
                Import .txt
                <input
                  type="file"
                  accept=".txt,text/plain"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const text = await f.text();
                    if (text.length < 20000) setInput({ text });
                    else setErrors([`Imported file is too long (${text.length} chars). Trim it under 20000 characters.`]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="card p-5">
          <label className="label" htmlFor="scenes">Scenes: {input.targetScenes}</label>
          <input id="scenes" type="range" min={4} max={6} value={input.targetScenes} onChange={(e) => setInput({ targetScenes: Number(e.target.value) })} className="w-full accent-accent" />
          <div className="mt-4">
            <p className="label">Cast</p>
            <ul className="flex flex-col gap-2">
              {input.cast.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <input aria-label={`Cast member ${i + 1} name`} className="field" value={c.name} onChange={(e) => setInput({ cast: input.cast.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} />
                  <input aria-label={`Cast member ${i + 1} species`} className="field w-32" value={c.species} onChange={(e) => setInput({ cast: input.cast.map((x, k) => (k === i ? { ...x, species: e.target.value } : x)) })} />
                  <button className="btn-ghost px-2" aria-label={`Remove ${c.name || `cast ${i + 1}`}`} onClick={() => setInput({ cast: input.cast.filter((_, k) => k !== i) })}>
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn-ghost mt-2 w-full" disabled={input.cast.length >= 8} onClick={() => setInput({ cast: [...input.cast, { name: "", species: "human" }] })}>
              <Plus size={14} /> Add character
            </button>
            <p className="mt-2 text-xs text-muted">Leave empty to auto-detect recurring names.</p>
          </div>
        </section>

        {errors.length > 0 && (
          <div role="alert" className="rounded-xl border border-accent/50 bg-accent/10 p-4 text-sm">
            {errors.map((e) => (
              <p key={e}>{e}</p>
            ))}
            {workerFailed && (
              <button className="btn-ghost mt-3 w-full" onClick={() => direct(true)}>
                Use the in-browser director instead
              </button>
            )}
          </div>
        )}

        <button className="btn-primary py-3 text-base" onClick={() => direct()} disabled={busy}>
          <Wand2 size={18} /> {busy ? "Directing…" : mode === "demo" ? "Direct story (in browser)" : "Direct story (GPU)"}
        </button>
        <button
          className="btn-ghost"
          onClick={() => {
            replaceScreenplay(DEMO_STORY, buildDemoScreenplay());
            setErrors([]);
          }}
        >
          <RotateCcw size={14} /> Reset to showcase story
        </button>
      </aside>
    </div>
  );
}
