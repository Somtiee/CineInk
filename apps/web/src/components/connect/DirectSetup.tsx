"use client";
import { ArrowLeft, Link2, Loader2, Plug, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { ConnectError } from "@/lib/connect/client";
import { normalizeWorkerUrl, readWorkerFragment, validKey } from "@/lib/connect/direct";
import { useConnect } from "@/lib/connect/store";
import { CommandBlock, DOCS, DocLink, ErrorCallout } from "./parts";

function errOf(e: unknown) {
  return e instanceof ConnectError ? { code: e.code, detail: e.detail } : { code: "error", detail: (e as Error).message };
}

/** Confirmation card for a Connect link (#worker=…&key=…). Never connects without a click: a link
 *  from someone else could point your Studio at THEIR worker. */
export function DirectLinkConfirm({ worker, workerKey, onDone }: { worker: string; workerKey: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; detail: string } | null>(null);
  const host = new URL(worker).host;
  return (
    <section aria-labelledby="link-confirm" className="card flex flex-col gap-4 border-gold/60 p-5 sm:p-6">
      <p className="eyebrow">Connect link</p>
      <h2 id="link-confirm" className="font-display text-3xl">
        Connect to your GPU worker?
      </h2>
      <p className="text-sm">
        This link points CineInk at the worker on <span className="break-all rounded bg-raised px-1.5 py-0.5 font-mono text-xs">{host}</span>. Your prompts and reference images will be sent there to render.
      </p>
      <p className="flex items-start gap-2 text-xs text-muted">
        <TriangleAlert size={14} className="mt-0.5 shrink-0 text-gold" />
        Only continue if you started this worker yourself (the link printed by start_direct.sh on your instance). Never use a Connect link someone else sent you.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await useConnect.getState().connectDirect(worker, workerKey);
              onDone();
            } catch (e) {
              setErr(errOf(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {busy ? "Checking the worker…" : "Connect"}
        </button>
        <button className="btn-ghost" onClick={onDone} disabled={busy}>
          Cancel
        </button>
      </div>
      <ErrorCallout error={err} onDismiss={() => setErr(null)} />
    </section>
  );
}

export function DirectSetup({ onExit, onAdvanced }: { onExit: () => void; onAdvanced: () => void }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ code: string; detail: string } | null>(null);
  const [billing, setBilling] = useState(false);

  async function connect() {
    setErr(null);
    const hashAt = link.indexOf("#");
    const parsed = hashAt >= 0 ? readWorkerFragment(link.slice(hashAt)) : null;
    if (!parsed) {
      setErr({ code: "invalid_link", detail: "Paste the whole Connect link printed on your instance (it contains #worker=… and key=…)." });
      return;
    }
    setBusy(true);
    try {
      await useConnect.getState().connectDirect(parsed.worker, parsed.key);
      onExit();
    } catch (e) {
      setErr(errOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="direct-title" className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
        <button className="btn-ghost min-h-9 px-3" onClick={onExit} aria-label="Back to connection options">
          <ArrowLeft size={14} /> Options
        </button>
        <div className="min-w-0">
          <p className="eyebrow">GPU Connect · Vast.ai · 3 steps</p>
          <h2 id="direct-title" className="font-display text-2xl sm:text-3xl">
            Connect your Vast.ai GPU
          </h2>
        </div>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <ol className="flex flex-col gap-5 text-sm">
          <li>
            <p className="font-semibold">
              <span className="mr-2 font-mono text-gold">1</span>Rent a GPU on your own Vast.ai account
            </p>
            <p className="mt-1 text-xs text-muted">
              In the <DocLink href={DOCS.vastConsole}>Vast.ai console</DocLink> pick a GPU with 16 GB+ VRAM (24 GB for everything) and a PyTorch/CUDA image, 40 GB disk. See{" "}
              <DocLink href={DOCS.vastPricing}>pricing</DocLink>. You pay Vast directly; CineInk never sees your account.
            </p>
          </li>
          <li>
            <p className="font-semibold">
              <span className="mr-2 font-mono text-gold">2</span>Open the instance&apos;s terminal and run
            </p>
            <div className="mt-2">
              <CommandBlock
                label="On the GPU instance · pinned release"
                lines={[
                  "git clone --branch gpu-connect-v0.3.0 --depth 1 https://github.com/Somtiee/CineInk.git",
                  "bash CineInk/services/gpu/vast/onstart.sh",
                ]}
              />
            </div>
            <p className="mt-1 text-xs text-muted">
              About 5 minutes the first time: it installs the worker and its models, starts it on the instance, opens a private HTTPS address and prints your <strong>Connect link</strong>. Read the script first if you like:
              it&apos;s in the repo.
            </p>
          </li>
          <li>
            <p className="font-semibold">
              <span className="mr-2 font-mono text-gold">3</span>Open the Connect link, or paste it here
            </p>
            <div className="mt-2 flex flex-col gap-2">
              <label className="label" htmlFor="direct-link">
                Connect link
              </label>
              <input
                id="direct-link"
                className="field font-mono text-xs"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://cineink.vercel.app/connect#worker=…&key=…"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
              <label className="flex gap-2 rounded-lg border border-gold/40 bg-gold-fill/10 p-3 text-xs">
                <input type="checkbox" checked={billing} onChange={(e) => setBilling(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
                <span>
                  I rented this GPU myself on <strong>my own</strong> Vast.ai account and pay for it. Disconnecting CineInk doesn&apos;t stop it: I&apos;ll destroy it in the Vast.ai console when I&apos;m done.
                </span>
              </label>
              <button className="btn-primary self-start" disabled={busy || !billing || !link.trim()} onClick={connect}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />} {busy ? "Checking the worker…" : "Connect"}
              </button>
            </div>
          </li>
        </ol>
        <aside className="flex flex-col gap-3 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <ShieldCheck size={16} className="text-sage" /> How this stays safe
          </p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-xs text-muted">
            <li>Your browser talks straight to your GPU over HTTPS. Nothing goes through CineInk&apos;s servers and nothing runs on your PC.</li>
            <li>The worker only answers requests carrying the long random key in your link, and only from the CineInk site.</li>
            <li>The key sits after the # in the link, so it is never sent to any server, and it lives only in this tab&apos;s memory.</li>
            <li>“Connected” only shows after the worker passes an authenticated health check.</li>
            <li>Treat the link like a password. Run stop_direct.sh to retire it; each start gets a new address.</li>
          </ul>
          <p className="text-xs text-muted">
            The HTTPS address comes from a free Cloudflare quick tunnel, which Cloudflare intends for testing and light use. <DocLink href={DOCS.guide}>Setup guide</DocLink>
          </p>
          <button className="self-start text-xs text-gold underline-offset-2 hover:underline" onClick={onAdvanced}>
            Advanced: connect over SSH with the CINEINK Connect companion instead
          </button>
        </aside>
      </div>
      <div className="px-5 pb-5 sm:px-6">
        <ErrorCallout error={err} onDismiss={() => setErr(null)} />
      </div>
    </section>
  );
}

export { normalizeWorkerUrl, validKey };
