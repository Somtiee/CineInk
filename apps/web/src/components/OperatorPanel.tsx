"use client";
import { KeyRound, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { useStudio } from "@/lib/store";
import { WorkerControls } from "./WorkerControls";

/** Operator sign-in for LIVE GPU mode. Only works when the deployment has OPERATOR_KEY and GPU_WORKER_URL set. */
export function OperatorPanel() {
  const setMode = useStudio((s) => s.setMode);
  const [state, setState] = useState<{ operator: boolean; liveConfigured: boolean } | null>(null);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = () =>
    fetch("/api/operator")
      .then((r) => r.json())
      .then(setState)
      .catch(() => setState({ operator: false, liveConfigured: false }));
  useEffect(() => {
    refresh();
  }, []);

  if (!state) return null;
  return (
    <section className="card mt-10 p-5" aria-labelledby="op-h">
      <h2 id="op-h" className="flex items-center gap-2 font-display">
        <KeyRound size={16} /> Operator access
      </h2>
      {!state.liveConfigured ? (
        <p className="mt-2 text-sm text-muted">Live GPU mode is not configured on this deployment. There is no public GPU access; visitors use the demo.</p>
      ) : state.operator ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-sage">Signed in as operator. Switch to live mode from the header badge.</span>
          <button
            className="btn-ghost"
            onClick={async () => {
              await fetch("/api/operator", { method: "DELETE" });
              setMode("demo");
              refresh();
            }}
          >
            <LogOut size={14} /> Sign out
          </button>
          <div className="w-full">
            <WorkerControls />
          </div>
        </div>
      ) : (
        <form
          className="mt-3 flex max-w-md gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setMsg(null);
            const r = await fetch("/api/operator", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) });
            setKey("");
            if (r.ok) {
              await refresh();
              location.reload();
            } else setMsg("Key not accepted.");
          }}
        >
          <label htmlFor="opkey" className="sr-only">
            Operator key
          </label>
          <input id="opkey" type="password" autoComplete="off" className="field" placeholder="Operator key" value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn-primary" disabled={key.length < 16}>
            Sign in
          </button>
        </form>
      )}
      {msg && <p className="mt-2 text-sm text-accent">{msg}</p>}
      <p className="mt-3 text-xs text-muted">Paid GPU sessions are started and stopped by hand by the supervising adult; this site never rents or starts GPUs.</p>
    </section>
  );
}
