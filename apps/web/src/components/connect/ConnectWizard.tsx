"use client";
import { ArrowLeft, Fingerprint, KeyRound, Loader2, Plug, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { ConnectError, type HostScan } from "@/lib/connect/client";
import { parseSshCommand } from "@/lib/connect/sshParse";
import { connectClient, useConnect } from "@/lib/connect/store";
import { CommandBlock, DOCS, DocLink, ErrorCallout } from "./parts";
import { FeatureList } from "./FeatureList";

export type ConnectKind = "local" | "vast" | "custom";
type Step = "companion" | "pair" | "configure" | "hostkey" | "review";

const STEPS: Record<ConnectKind, { id: Step; label: string }[]> = {
  local: [
    { id: "companion", label: "Companion" },
    { id: "pair", label: "Pair" },
    { id: "configure", label: "Worker & health check" },
    { id: "review", label: "Capabilities" },
  ],
  vast: [
    { id: "companion", label: "Companion" },
    { id: "pair", label: "Pair" },
    { id: "configure", label: "Instance details" },
    { id: "hostkey", label: "Host identity & health check" },
    { id: "review", label: "Capabilities" },
  ],
  custom: [
    { id: "companion", label: "Companion" },
    { id: "pair", label: "Pair" },
    { id: "configure", label: "Server details" },
    { id: "hostkey", label: "Host identity & health check" },
    { id: "review", label: "Capabilities" },
  ],
};
const TITLE: Record<ConnectKind, string> = { local: "Connect a GPU in this computer", vast: "Connect your Vast.ai instance", custom: "Connect your own GPU server" };
const DEFAULT_ORIGINS = ["https://cineink.vercel.app", "http://localhost:3000", "http://127.0.0.1:3000"];

function errOf(e: unknown) {
  return e instanceof ConnectError ? { code: e.code, detail: e.detail } : { code: "error", detail: (e as Error).message };
}

export function ConnectWizard({ kind, onExit }: { kind: ConnectKind; onExit: () => void }) {
  const phase = useConnect((s) => s.phase);
  const status = useConnect((s) => s.status);
  const connected = useConnect((s) => s.connected);
  const [step, setStep] = useState<Step>(phase === "idle" ? "companion" : connected?.connection.state === "connected" ? "review" : "configure");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<{ code: string; detail: string } | null>(null);
  const steps = STEPS[kind];
  const idx = steps.findIndex((s) => s.id === step);

  async function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    setErr(null);
    try {
      return await fn();
    } catch (e) {
      setErr(errOf(e));
      if (e instanceof ConnectError && ["session_expired", "auth_required"].includes(e.code)) {
        useConnect.getState().fail(e);
        setStep("pair");
      }
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="wizard-title" className="card overflow-hidden">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
        <button className="btn-ghost min-h-9 px-3" onClick={onExit} aria-label="Back to connection options">
          <ArrowLeft size={14} /> Options
        </button>
        <div className="min-w-0">
          <p className="eyebrow">GPU Connect · guided setup</p>
          <h2 id="wizard-title" className="font-display text-2xl sm:text-3xl">
            {TITLE[kind]}
          </h2>
        </div>
      </header>
      <ol className="flex gap-1 overflow-x-auto border-b border-line px-5 py-3 sm:px-6" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li key={s.id} aria-current={i === idx ? "step" : undefined} className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1 text-xs ${i === idx ? "bg-raised text-fg" : i < idx ? "text-sage" : "text-muted"}`}>
            <span className={`grid h-5 w-5 place-items-center rounded-full border font-mono text-[10px] ${i < idx ? "border-sage text-sage" : i === idx ? "border-gold text-gold" : "border-line"}`}>{i < idx ? "✓" : i + 1}</span>
            {s.label}
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-5 p-5 sm:p-6">
        {step === "companion" && <CompanionStep busy={busy} onCheck={() => run("health", () => connectClient.health()).then((h) => h && setStep(phase === "idle" ? "pair" : "configure"))} />}
        {step === "pair" && <PairStep busy={busy} onPair={(code) => run("pair", () => useConnect.getState().pairWith(code)).then(() => {
                const st = useConnect.getState();
                if (st.phase === "idle") return;
                setStep(st.connected?.connection.state === "connected" ? "review" : "configure");
              })} />}
        {step === "configure" && kind === "local" && (
          <LocalStep
            busy={busy}
            managedAvailable={status?.companion.workerManaged ?? false}
            onConnect={(body) =>
              run("connect", () => connectClient.connectLocal(body)).then((c) => {
                if (c) {
                  useConnect.getState().setConnected(c);
                  setStep("review");
                }
              })
            }
          />
        )}
        {(step === "configure" || step === "hostkey") && kind !== "local" && (
          <SshSteps
            kind={kind}
            step={step}
            busy={busy}
            run={run}
            onDetails={() => setStep("hostkey")}
            onBack={() => setStep("configure")}
            onConnected={() => setStep("review")}
          />
        )}
        {step === "review" && connected && (
          <div className="flex flex-col gap-4">
            <p className="flex items-center gap-2 text-sm text-sage">
              <ShieldCheck size={16} /> Connected and verified: the worker answered an authenticated health check{connected.system?.gpus[0] ? ` on ${connected.system.gpus[0].name}` : ""}.
            </p>
            <FeatureList features={connected.features} />
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary" onClick={onExit}>
                Open the GPU dashboard
              </button>
              <a className="btn-ghost" href="/dashboard">
                Back to my projects
              </a>
            </div>
          </div>
        )}
        <ErrorCallout error={err} onDismiss={() => setErr(null)} />
      </div>
    </section>
  );
}

function CompanionStep({ busy, onCheck }: { busy: string | null; onCheck: () => void }) {
  const origin = useSyncExternalStore(
    () => () => undefined,
    () => window.location.origin,
    () => null,
  );
  const extra = origin && !DEFAULT_ORIGINS.includes(origin) ? ` --allow-origin ${origin}` : "";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3 text-sm">
        <p>
          <strong>CINEINK Connect</strong> is a small companion that runs on <em>your</em> computer. It keeps your SSH keys and worker token on this device and links this tab to your GPU over{" "}
          <span className="font-mono text-xs">127.0.0.1</span> only.
        </p>
        <p className="text-muted">Start it in a terminal: it opens this page for you and pairs in one click. Or start it, then check here. Your browser may ask to allow access to devices on your local network: choose Allow. CineInk never asks you to turn off browser security.</p>
        <button className="btn-primary self-start" onClick={onCheck} disabled={!!busy}>
          {busy === "health" ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} Check for CINEINK Connect
        </button>
        <p className="text-xs text-muted">
          Safari, or a browser that blocks local access? Run the Studio locally instead (<span className="font-mono">npm run dev</span> in <span className="font-mono">apps/web</span>) and open{" "}
          <span className="font-mono">http://localhost:3000/connect</span>.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <CommandBlock
          label="Windows (PowerShell) · first time"
          lines={["git clone https://github.com/Somtiee/CineInk.git", "cd CineInk\\services\\connect", "py -3.11 -m venv .venv", ".venv\\Scripts\\pip install -r requirements.txt", `.venv\\Scripts\\python -m cineink_connect${extra}`]}
        />
        <CommandBlock label="Linux · first time" lines={["git clone https://github.com/Somtiee/CineInk.git", "cd CineInk/services/connect", "python3 -m venv .venv && .venv/bin/pip install -r requirements.txt", `.venv/bin/python -m cineink_connect${extra}`]} />
      </div>
    </div>
  );
}

function PairStep({ busy, onPair }: { busy: string | null; onPair: (code: string) => void }) {
  const [code, setCode] = useState("");
  return (
    <form
      className="flex max-w-md flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onPair(code);
      }}
    >
      <p className="text-sm">
        The companion window shows an 8-character <strong>pairing code</strong>. Typing it here proves this tab and that window are on the same computer. Codes work once and last 5 minutes.
      </p>
      <label className="label" htmlFor="pair-code">
        Pairing code
      </label>
      <input
        id="pair-code"
        className="field font-mono text-lg uppercase tracking-[0.3em]"
        placeholder="XXXX-XXXX"
        autoComplete="off"
        spellCheck={false}
        maxLength={9}
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
      />
      <button className="btn-primary self-start" disabled={!!busy || code.replace(/[^A-Z0-9]/g, "").length !== 8}>
        {busy === "pair" ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} Pair this tab
      </button>
      <p className="text-xs text-muted">The session lives in this tab&apos;s memory only: closing or reloading the tab ends it. Your projects are not affected.</p>
    </form>
  );
}

function LocalStep({ busy, managedAvailable, onConnect }: { busy: string | null; managedAvailable: boolean; onConnect: (b: { mode: "managed" } | { mode: "attach"; port: number; workerToken: string }) => void }) {
  const [mode, setMode] = useState<"managed" | "attach">(managedAvailable ? "managed" : "attach");
  const [port, setPort] = useState("8000");
  const [token, setToken] = useState("");
  return (
    <div className="flex flex-col gap-4 text-sm">
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="label">How should the worker run?</legend>
        <label className={`card flex cursor-pointer gap-3 p-4 ${mode === "managed" ? "border-gold" : ""} ${managedAvailable ? "" : "cursor-not-allowed opacity-60"}`}>
          <input type="radio" name="local-mode" checked={mode === "managed"} disabled={!managedAvailable} onChange={() => setMode("managed")} className="mt-1 accent-[var(--color-accent)]" />
          <span>
            <span className="font-semibold">Let the companion start it</span>
            <span className="mt-1 block text-xs text-muted">
              {managedAvailable
                ? "Starts the CINEINK worker from services/gpu on 127.0.0.1 with a fresh random token, and stops it when you disconnect."
                : "Unavailable: the companion was started without a worker folder. Restart it with --worker-dir path/to/CineInk/services/gpu."}
            </span>
          </span>
        </label>
        <label className={`card flex cursor-pointer gap-3 p-4 ${mode === "attach" ? "border-gold" : ""}`}>
          <input type="radio" name="local-mode" checked={mode === "attach"} onChange={() => setMode("attach")} className="mt-1 accent-[var(--color-accent)]" />
          <span>
            <span className="font-semibold">Use a worker I already started</span>
            <span className="mt-1 block text-xs text-muted">For a worker you run yourself with uvicorn on this computer.</span>
          </span>
        </label>
      </fieldset>
      {mode === "attach" && (
        <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
          <div>
            <label className="label" htmlFor="lw-port">
              Worker port
            </label>
            <input id="lw-port" className="field font-mono" inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="lw-token">
              Worker token (CINEINK_WORKER_TOKEN)
            </label>
            <input id="lw-token" className="field font-mono" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          </div>
        </div>
      )}
      <p className="text-xs text-muted">Needs an NVIDIA GPU with a CUDA driver. Run <span className="font-mono">python -m cineink_connect doctor</span> to check this computer first. AMD and Apple Silicon are not supported yet.</p>
      <button className="btn-primary self-start" disabled={!!busy || (mode === "attach" && (!token || !/^\d+$/.test(port)))} onClick={() => onConnect(mode === "managed" ? { mode } : { mode, port: Number(port), workerToken: token })}>
        {busy === "connect" ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {busy === "connect" ? "Starting and checking…" : "Connect and run health checks"}
      </button>
    </div>
  );
}

function SshSteps({
  kind,
  step,
  busy,
  run,
  onDetails,
  onBack,
  onConnected,
}: {
  kind: "vast" | "custom";
  step: Step;
  busy: string | null;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;
  onDetails: () => void;
  onBack: () => void;
  onConnected: () => void;
}) {
  const [f, setF] = useState({ host: "", port: kind === "vast" ? "" : "22", user: kind === "vast" ? "root" : "", identityFile: "", remotePort: "8000", workerToken: "" });
  const [paste, setPaste] = useState("");
  const [ignored, setIgnored] = useState<string[]>([]);
  const [billing, setBilling] = useState(false);
  const [scan, setScan] = useState<HostScan | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const portN = Number(f.port);
  const detailsOk = f.host.trim() && Number.isInteger(portN) && portN > 0 && f.user.trim() && /^\d+$/.test(f.remotePort) && f.workerToken.length >= 16 && (kind !== "vast" || billing);

  if (step === "configure")
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <form
          className="flex flex-col gap-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (detailsOk) onDetails();
          }}
        >
          <div>
            <label className="label" htmlFor="ssh-paste">
              Paste the SSH command (optional)
            </label>
            <textarea
              id="ssh-paste"
              className="field min-h-16 font-mono text-xs"
              placeholder={kind === "vast" ? "ssh -p 41022 root@ssh4.vast.ai -L 8080:localhost:8080" : "ssh -p 22 me@gpu.example.com"}
              value={paste}
              onChange={(e) => {
                setPaste(e.target.value);
                const p = parseSshCommand(e.target.value);
                setF((cur) => ({ ...cur, host: p.host ?? cur.host, port: p.port ? String(p.port) : cur.port, user: p.user ?? cur.user }));
                setIgnored(p.ignored);
              }}
            />
            <p className="mt-1 text-xs text-muted">Only host, port and user are read into the fields below. The command is never run.{ignored.length ? ` Ignored: ${ignored.join(" ")}` : ""}</p>
          </div>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <div>
              <label className="label" htmlFor="ssh-host">
                Host
              </label>
              <input id="ssh-host" className="field font-mono" autoComplete="off" spellCheck={false} value={f.host} onChange={set("host")} />
            </div>
            <div>
              <label className="label" htmlFor="ssh-port">
                SSH port
              </label>
              <input id="ssh-port" className="field font-mono" inputMode="numeric" value={f.port} onChange={set("port")} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ssh-user">
                User
              </label>
              <input id="ssh-user" className="field font-mono" autoComplete="off" spellCheck={false} value={f.user} onChange={set("user")} />
            </div>
            <div>
              <label className="label" htmlFor="ssh-key">
                Key file in ~/.ssh (optional)
              </label>
              <input id="ssh-key" className="field font-mono" placeholder="id_ed25519" autoComplete="off" spellCheck={false} value={f.identityFile} onChange={set("identityFile")} />
            </div>
          </div>
          <div className="grid grid-cols-[110px_1fr] gap-3">
            <div>
              <label className="label" htmlFor="ssh-rport">
                Worker port
              </label>
              <input id="ssh-rport" className="field font-mono" inputMode="numeric" value={f.remotePort} onChange={set("remotePort")} />
            </div>
            <div>
              <label className="label" htmlFor="ssh-token">
                Worker token (CINEINK_WORKER_TOKEN)
              </label>
              <input id="ssh-token" className="field font-mono" type="password" autoComplete="off" value={f.workerToken} onChange={set("workerToken")} />
            </div>
          </div>
          <p className="text-xs text-muted">
            Your private key stays on this computer: the companion passes only its file name to OpenSSH. The worker token is held in the companion&apos;s memory and sent only to your worker through the tunnel.
          </p>
          {kind === "vast" && (
            <label className="flex gap-2 rounded-lg border border-gold/40 bg-gold-fill/10 p-3 text-xs">
              <input type="checkbox" checked={billing} onChange={(e) => setBilling(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
              <span>
                I rented this instance myself on <strong>my own</strong> Vast.ai account and meet Vast.ai&apos;s terms. I pay for it, and I&apos;ll stop or destroy it in the Vast.ai console when I&apos;m done. CineInk cannot see,
                start, stop or bill it.
              </span>
            </label>
          )}
          <button className="btn-primary self-start" disabled={!detailsOk}>
            <Fingerprint size={14} /> Next: verify the host
          </button>
        </form>
        <aside className="flex flex-col gap-3 text-sm">
          <p className="font-semibold">Prepare the {kind === "vast" ? "instance" : "server"} (you run these, there)</p>
          {kind === "vast" && (
            <ol className="ml-4 list-decimal space-y-1 text-xs text-muted">
              <li>
                In the <DocLink href={DOCS.vastConsole}>Vast.ai console</DocLink>, rent a GPU yourself (see <DocLink href={DOCS.vastPricing}>pricing</DocLink>). 16 GB+ VRAM for SDXL; 24 GB for every feature.
              </li>
              <li>Add your SSH public key to your Vast.ai account, then copy the instance&apos;s SSH command.</li>
              <li>Open the instance&apos;s terminal and install the pinned worker:</li>
            </ol>
          )}
          <CommandBlock
            label="On the GPU machine · pinned release"
            lines={[
              "git clone --branch gpu-connect-v0.2.2 --depth 1 https://github.com/Somtiee/CineInk.git",
              "cd CineInk && git log -1 --format=%H   # compare with the release notes",
              "cd services/gpu && cp .env.example .env",
              "python3 -c \"import secrets;print(secrets.token_urlsafe(32))\"   # put in .env as CINEINK_WORKER_TOKEN",
              "less scripts/install_worker.sh   # read it first",
              "bash scripts/install_worker.sh",
              "CINEINK_PROVIDERS=diffusers,openclip,kokoro,llm .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000",
            ]}
          />
          <p className="text-xs text-muted">
            The worker binds to 127.0.0.1 on the server, so it is reachable only through your SSH tunnel. The install script installs FFmpeg, espeak-ng and pinned Python packages; model weights (~18 GB) download on first
            use. Docs: <DocLink href={DOCS.vastDocs}>Vast.ai documentation</DocLink> · <DocLink href={DOCS.guide}>GPU Connect guide</DocLink>.
          </p>
        </aside>
      </div>
    );

  const host = f.host.trim();
  return (
    <div className="flex flex-col gap-4 text-sm">
      <button className="btn-ghost min-h-8 self-start px-3 text-xs" onClick={onBack}>
        <ArrowLeft size={12} /> Edit details
      </button>
      <p>
        Before anything is sent, confirm you are talking to <span className="font-mono">{host}:{f.port}</span> and not an impostor. CineInk compares the server&apos;s host key with the one you check on the machine itself, and
        refuses to connect if it ever changes.
      </p>
      <button
        className="btn-ghost self-start"
        disabled={!!busy}
        onClick={() =>
          run("scan", () => connectClient.scan(host, portN)).then((s) => {
            if (!s) return;
            setScan(s);
            setChosen(s.keys.find((k) => k.type === "ssh-ed25519")?.fingerprint ?? s.keys[0]?.fingerprint ?? null);
          })
        }
      >
        {busy === "scan" ? <Loader2 size={14} className="animate-spin" /> : <Fingerprint size={14} />} Read the host key
      </button>
      {scan && scan.known === "mismatch" && (
        <div role="alert" className="flex gap-3 rounded-lg border border-accent bg-accent/15 p-4">
          <TriangleAlert className="shrink-0 text-accent" size={18} />
          <div>
            <p className="font-semibold">Host key changed: stopped.</p>
            <p className="mt-1 text-muted">
              This server now shows a different key from the one you trusted before. That happens when an instance is replaced, but it is also what an attack looks like. CineInk will not connect or replace the key.
              See the troubleshooting guide to remove the old key once you have verified the new one on the machine itself.
            </p>
          </div>
        </div>
      )}
      {scan && scan.known !== "mismatch" && (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-2">
            {scan.keys.map((k) => (
              <li key={k.fingerprint}>
                <label className={`flex items-start gap-3 rounded-lg border p-3 ${chosen === k.fingerprint ? "border-gold" : "border-line"}`}>
                  <input type="radio" name="hostkey" checked={chosen === k.fingerprint} onChange={() => setChosen(k.fingerprint)} disabled={scan.known === "match"} className="mt-1 accent-[var(--color-accent)]" />
                  <span className="min-w-0">
                    <span className="block font-mono text-[11px] text-muted">{k.type}</span>
                    <span className="block break-all font-mono text-xs">{k.fingerprint}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {scan.known === "match" ? (
            <p className="flex items-center gap-2 text-sage">
              <ShieldCheck size={15} /> This host key matches the one you trusted before.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted">On the machine itself (Vast: the instance&apos;s web terminal), run this and compare the SHA256 value:</p>
              <CommandBlock label="On the GPU machine" lines={["for f in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf \"$f\"; done"]} />
              <label className="flex gap-2 text-xs">
                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
                <span>I compared the selected fingerprint with the one printed on the machine, and they match exactly.</span>
              </label>
            </>
          )}
          <button
            className="btn-primary self-start"
            disabled={!!busy || (scan.known !== "match" && (!checked || !chosen))}
            onClick={() =>
              run("connect", async () => {
                if (scan.known !== "match" && chosen) await connectClient.trust(host, portN, chosen);
                const c = await connectClient.connectSsh({
                  provider: kind,
                  host,
                  port: portN,
                  user: f.user.trim(),
                  identityFile: f.identityFile.trim() || undefined,
                  remotePort: Number(f.remotePort),
                  workerToken: f.workerToken,
                });
                useConnect.getState().setConnected(c);
                onConnected();
                return c;
              })
            }
          >
            {busy === "connect" ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {busy === "connect" ? "Opening tunnel and checking the worker…" : scan.known === "match" ? "Connect and run health checks" : "Trust this key and connect"}
          </button>
        </div>
      )}
    </div>
  );
}
