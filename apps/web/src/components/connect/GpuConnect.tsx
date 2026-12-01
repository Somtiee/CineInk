"use client";
import Link from "next/link";
import { ArrowRight, Cloud, Cpu, Feather, Lock, Server } from "lucide-react";
import { useEffect, useState } from "react";
import { ConnectError } from "@/lib/connect/client";
import { readPairFragment } from "@/lib/connect/pairLink";
import { isConnected, primaryGpu, useConnect } from "@/lib/connect/store";
import { ConnectWizard, type ConnectKind } from "./ConnectWizard";
import { DirectLinkConfirm, DirectSetup } from "./DirectSetup";
import { readWorkerFragment } from "@/lib/connect/direct";

type Choice = ConnectKind | "direct";
import { GpuDashboard } from "./GpuDashboard";
import { DOCS, DocLink, ErrorCallout, StatusDot } from "./parts";

const OPTIONS: {
  kind: Choice;
  icon: React.ReactNode;
  title: string;
  body: string;
  meta: string;
  comingSoon?: boolean;
}[] = [
  {
    kind: "local",
    icon: <Cpu size={20} />,
    title: "Connect a local GPU",
    body: "Use the NVIDIA GPU in your own computer, with the same one-link flow as Vast.ai.",
    meta: "NVIDIA · CUDA",
    comingSoon: true,
  },
  {
    kind: "direct",
    icon: <Cloud size={20} />,
    title: "Connect a Vast.ai GPU",
    body: "Rent a GPU on your own Vast.ai account, run one command on it, click the link it prints. Nothing to install on your PC.",
    meta: "3 steps · your billing",
  },
  {
    kind: "custom",
    icon: <Server size={20} />,
    title: "Connect a custom GPU server",
    body: "Any Linux GPU machine you control, with the same one-link flow as Vast.ai.",
    meta: "Linux · NVIDIA",
    comingSoon: true,
  },
];

const ADDS = [
  [
    "SDXL panel illustration",
    "Replaces procedural draft frames with real renders",
    "≈ 12 GB",
  ],
  [
    "Character DNA + IP-Adapter",
    "Turnarounds and on-model panels from an anchor image",
    "≈ 12 GB",
  ],
  ["Scene regeneration", "New takes with a new seed or settings", "≈ 12 GB"],
  [
    "OpenCLIP consistency",
    "Similarity score vs the character anchor (a proxy)",
    "≈ 3 GB",
  ],
  [
    "LLM story direction",
    "Qwen2.5-1.5B screenplay from a manuscript",
    "≈ 4 GB",
  ],
  [
    "Wan2.2 Living Panels · Depth Anything V2",
    "Batch scripts on the worker; not Studio actions yet",
    "24 GB · 2 GB",
  ],
];

const HARDWARE = [
  [
    "Minimum (scoring, voice, story)",
    "NVIDIA, 8 GB VRAM",
    "OpenCLIP, Kokoro, LLM. No SDXL.",
  ],
  [
    "Recommended (all Studio features)",
    "NVIDIA, 16 GB+ VRAM (e.g. RTX 4080, A4000)",
    "SDXL + IP-Adapter with headroom.",
  ],
  [
    "Everything incl. Wan2.2 batch",
    "NVIDIA, 24 GB VRAM (e.g. RTX 3090/4090, A5000)",
    "Measured 22.3 GB peak on an RTX 3090.",
  ],
  [
    "Disk",
    "≈ 25 GB free on the worker",
    "Pinned model weights download on first use.",
  ],
  [
    "Not supported yet",
    "AMD (ROCm), Apple Silicon, Intel GPUs",
    "Not implemented or tested, so not offered.",
  ],
];

export function GpuConnect() {
  const connected = useConnect(
    (s) => isConnected(s) || s.connected?.connection.state === "interrupted",
  );
  const phase = useConnect((s) => s.phase);
  const companion = useConnect((s) => s.status?.companion.version);
  const gpuName = useConnect((s) => primaryGpu(s.connected?.system));
  const notice = useConnect((s) => s.notice);
  const [wizard, setWizard] = useState<Choice | null>(null);
  const [soon, setSoon] = useState<string | null>(null);
  const [workerLink, setWorkerLink] = useState<{ worker: string; key: string } | null>(null);
  const [autoPair, setAutoPair] = useState<{ state: "pairing" | "paired" | "failed"; error?: { code: string; detail: string } } | null>(null);

  // One-click pairing link from CINEINK Connect (#pair=CODE). Remove the code from the address bar first.
  useEffect(() => {
    // Direct HTTPS Connect link (#worker=…&key=…): strip it from the address bar, then ask before connecting.
    const direct = readWorkerFragment(window.location.hash);
    if (direct) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      void Promise.resolve().then(() => setWorkerLink(direct));
      return;
    }
    const code = readPairFragment(window.location.hash);
    if (!code) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    let cancelled = false;
    (async () => {
      if (cancelled) return;
      setAutoPair({ state: "pairing" });
      try {
        await useConnect.getState().pairWith(code);
        if (!cancelled) setAutoPair({ state: "paired" });
      } catch (e) {
        const err = e instanceof ConnectError ? { code: e.code, detail: e.detail } : { code: "error", detail: (e as Error).message };
        if (!cancelled) setAutoPair({ state: "failed", error: err });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const showDashboard = connected && wizard === null;

  return (
    <div className="container-cine flex flex-col gap-12 py-10 sm:py-14">
      <header className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-end">
        <div>
          <p className="eyebrow">
            Optional · added after the Vast.ai Fall 2026 Showcase
          </p>
          <h1 className="mt-3 font-display text-5xl leading-[0.95] sm:text-6xl lg:text-7xl">
            GPU Connect
            <span className="mt-2 block font-serif text-2xl italic text-gold sm:text-3xl">
              Your compute. Your creative freedom.
            </span>
          </h1>
        </div>
        <div className="flex flex-col gap-3 text-sm text-muted">
          <p>
            CineInk is a complete studio{" "}
            <strong className="text-fg">without a GPU</strong>: write,
            storyboard, letter, upload your own art, voice and export on this
            device. If you have a GPU, connect it here to add SDXL illustration
            and model-based checks, on hardware you own or rent yourself.
          </p>
          <p className="flex items-center gap-2 text-xs">
            <StatusDot
              tone={connected ? "ok" : phase === "paired" ? "warn" : "idle"}
            />
            {connected
              ? gpuName
                ? `Connected · ${gpuName}`
                : "Worker connected · no NVIDIA GPU reported"
              : phase === "paired"
                ? `Paired with CINEINK Connect ${companion ? `v${companion}` : ""} · no GPU connected`
                : "No GPU connected · everything else works"}
          </p>
        </div>
      </header>

      {autoPair?.state === "pairing" && (
        <p role="status" className="rounded-lg border border-line bg-raised p-4 text-sm">
          Pairing this tab with CINEINK Connect…
        </p>
      )}
      {autoPair?.state === "paired" && !showDashboard && !wizard && (
        <p role="status" className="rounded-lg border border-sage/50 bg-raised p-4 text-sm">
          <strong>Paired with CINEINK Connect.</strong> Now choose where your GPU is: this computer, a Vast.ai instance, or your own server.
        </p>
      )}
      {autoPair?.state === "failed" && autoPair.error && (
        <ErrorCallout
          error={
            autoPair.error.code === "pairing_expired" || autoPair.error.code === "pairing_failed"
              ? { ...autoPair.error, detail: "That pairing link has expired or was already used. Open the newest link printed in the CINEINK Connect window, or type its code." }
              : autoPair.error
          }
          onDismiss={() => setAutoPair(null)}
        />
      )}
      {notice && !showDashboard && (
        <p role="status" className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-gold/50 bg-gold-fill/10 p-4 text-sm">
          <span>{notice}</span>
          <button className="text-xs text-muted hover:text-fg" onClick={() => useConnect.getState().clearNotice()}>
            Dismiss
          </button>
        </p>
      )}
      {showDashboard && <GpuDashboard onReconnect={() => setWizard(useConnect.getState().via === "direct" ? "direct" : "local")} />}
      {workerLink && !connected && <DirectLinkConfirm worker={workerLink.worker} workerKey={workerLink.key} onDone={() => setWorkerLink(null)} />}
      {wizard === "direct" && <DirectSetup onExit={() => setWizard(null)} onAdvanced={() => setWizard("vast")} />}
      {wizard && wizard !== "direct" && <ConnectWizard kind={wizard} onExit={() => setWizard(null)} />}

      {!showDashboard && !wizard && !workerLink && (
        <section
          aria-label="Choose how to continue"
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          <Link
            href="/dashboard"
            className="card group flex flex-col gap-3 border-gold/60 bg-raised p-5 transition hover:border-gold"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-gold-fill text-ink">
              <Feather size={20} />
            </span>
            <span className="font-display text-2xl">
              Continue without a GPU
            </span>
            <span className="text-sm text-muted">
              The whole studio works now: your stories, your uploaded art,
              layouts, on-device voices, PDF and MP4 export.
            </span>
            <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-gold">
              Open my projects{" "}
              <ArrowRight
                size={14}
                className="transition group-hover:translate-x-0.5"
              />
            </span>
          </Link>
          {OPTIONS.map((o) => (
            <button
              key={o.kind}
              onClick={() => (o.comingSoon ? setSoon(o.title) : setWizard(o.kind))}
              aria-describedby={o.comingSoon ? "coming-soon-note" : undefined}
              className={`card group flex flex-col gap-3 p-5 text-left transition ${o.comingSoon ? "opacity-75 hover:border-line" : "hover:border-gold"}`}
            >
              <span className="grid h-10 w-10 place-items-center rounded-full border border-line text-gold">
                {o.icon}
              </span>
              <span className="font-display text-2xl">{o.title}</span>
              <span className="text-sm text-muted">{o.body}</span>
              <span className="mt-auto flex items-center justify-between gap-2 pt-2 text-xs">
                <span className="font-mono uppercase tracking-wider text-muted">
                  {o.meta}
                </span>
                {o.comingSoon ? (
                  <span className="rounded-full border border-gold/50 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-gold">Coming soon</span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-medium text-gold">
                    Set up{" "}
                    <ArrowRight
                      size={14}
                      className="transition group-hover:translate-x-0.5"
                    />
                  </span>
                )}
              </span>
            </button>
          ))}
        </section>
      )}
      {!showDashboard && !wizard && !workerLink && soon && (
        <p id="coming-soon-note" role="status" className="-mt-6 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-gold/50 bg-gold-fill/10 p-4 text-sm">
          <span>
            <strong>{soon}: coming soon.</strong> It will use the same simple flow as Vast.ai (run one command, click the link) in a future update. Today you can connect a{" "}
            <button className="text-gold underline-offset-2 hover:underline" onClick={() => (setSoon(null), setWizard("direct"))}>
              Vast.ai GPU
            </button>{" "}
            or keep creating without a GPU.
          </span>
          <button className="text-xs text-muted hover:text-fg" onClick={() => setSoon(null)}>
            Dismiss
          </button>
        </p>
      )}

      {!wizard && (
        <>
          {!showDashboard && (
            <section
              aria-labelledby="adds"
              className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2"
            >
              <div>
                <h2 id="adds" className="font-display text-3xl">
                  What a GPU adds
                </h2>
                <p className="mt-1 text-sm text-muted">
                  Each feature switches on only when your worker proves it can
                  run it. The rest keep using the in-browser engines, clearly
                  labelled.
                </p>
                <ul className="mt-4 divide-y divide-line border-y border-line">
                  {ADDS.map(([t, d, v]) => (
                    <li
                      key={t}
                      className="flex items-baseline justify-between gap-4 py-3"
                    >
                      <span>
                        <span className="block text-sm font-semibold">{t}</span>
                        <span className="block text-xs text-muted">{d}</span>
                      </span>
                      <span className="shrink-0 font-mono text-xs text-gold">
                        {v}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h2 className="font-display text-3xl">Recommended hardware</h2>
                <p className="mt-1 text-sm text-muted">
                  From the worker&apos;s pinned model manifest and our measured
                  GPU runs.
                </p>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[440px] text-left text-sm">
                    <tbody className="divide-y divide-line border-y border-line">
                      {HARDWARE.map(([a, b, c]) => (
                        <tr key={a}>
                          <th
                            scope="row"
                            className="py-3 pr-3 align-top text-xs font-semibold"
                          >
                            {a}
                          </th>
                          <td className="py-3 pr-3 align-top text-xs">{b}</td>
                          <td className="py-3 align-top text-xs text-muted">
                            {c}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          <section aria-labelledby="where">
            <h2 id="where" className="font-display text-3xl">
              What runs where
            </h2>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {[
                [
                  "This browser tab",
                  "The Studio and your projects (IndexedDB on this device). A pairing token held in memory only, sent only to 127.0.0.1.",
                ],
                [
                  "Your computer · CINEINK Connect",
                  "Loopback-only companion. Holds the worker token, runs OpenSSH with your key, verifies host keys, enforces session limits.",
                ],
                [
                  "Your GPU machine · CINEINK worker",
                  "Runs the models. Receives prompts and the images you choose as references; returns renders you import into your project.",
                ],
              ].map(([t, d], i) => (
                <div key={t} className="card p-4">
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold">
                    0{i + 1}
                  </p>
                  <p className="mt-1 font-semibold">{t}</p>
                  <p className="mt-1 text-sm text-muted">{d}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-start gap-2 text-sm text-muted">
              <Lock size={15} className="mt-0.5 shrink-0 text-sage" />
              <span>
                <strong className="text-fg">What leaves your device:</strong>{" "}
                only prompts, settings and the reference images you use, sent to{" "}
                <em>your</em> GPU through <em>your</em> SSH tunnel. Nothing goes
                through CineInk&apos;s servers. Your SSH keys, passwords, worker
                token and provider account never leave your computer, and
                CineInk never touches your provider account or billing.
              </span>
            </p>
          </section>

          <section aria-labelledby="sec" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
            <div>
              <h2 id="sec" className="font-display text-3xl">
                Secure by design
              </h2>
              <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted">
                <li>
                  The companion listens on 127.0.0.1 only, accepts exactly this
                  site&apos;s origin, and checks the Host header (no DNS
                  rebinding).
                </li>
                <li>
                  A one-time code from the companion window pairs a tab;
                  sessions expire after 30 min idle or 4 h.
                </li>
                <li>
                  SSH uses structured fields, strict host-key checking and no
                  shell. A changed host key stops the connection.
                </li>
                <li>
                  Only allowlisted worker routes are reachable; each session can
                  only see its own renders.
                </li>
                <li>
                  Never “connected” until an authenticated health check passes.
                </li>
              </ul>
              <p className="mt-3 text-sm">
                <DocLink href={DOCS.security}>Security model</DocLink>
              </p>
            </div>
            <div>
              <h2 className="font-display text-3xl">Troubleshooting</h2>
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {[
                  [
                    "“CINEINK Connect isn’t running”",
                    "Start it: python -m cineink_connect. It must be on the same computer as this browser.",
                  ],
                  [
                    "“The browser blocked local network access”",
                    "Allow local network access for this site in site settings, or use the locally hosted Studio.",
                  ],
                  [
                    "“Host key changed”",
                    "Stop. Verify the new fingerprint on the machine before removing the old key.",
                  ],
                  [
                    "“Not enough VRAM”",
                    "Choose a bigger GPU, or keep using the features your GPU supports.",
                  ],
                ].map(([t, d]) => (
                  <li key={t} className="card p-3">
                    <p className="font-semibold">{t}</p>
                    <p className="text-xs text-muted">{d}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <DocLink href={DOCS.guide}>Setup guide</DocLink>
                <DocLink href={DOCS.troubleshooting}>All errors</DocLink>
                <DocLink href={DOCS.compat}>Compatibility</DocLink>
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
