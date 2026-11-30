/**
 * GPU Connect state. Deliberately NOT persisted: the session token lives in this tab's memory only,
 * so a reload or a closed tab ends the pairing. Projects and generated art are unaffected (they are in
 * IndexedDB via the Studio store), so connecting and disconnecting never loses work.
 */
import { create } from "zustand";
import { ConnectError, createConnectClient, type CompanionStatus, type Connected, type Feature, type WorkerSystem } from "./client";

export type ConnectPhase = "idle" | "paired" | "connected";

interface ConnectState {
  phase: ConnectPhase;
  token: string | null;
  connected: Connected | null;
  status: CompanionStatus | null;
  error: { code: string; detail: string } | null;
  /** Shown after disconnecting (billing reminder for cloud GPUs). */
  notice: string | null;
  clearNotice(): void;
  /** Bumps on every connect/disconnect so providers can be re-created. */
  generation: number;
  pairWith(code: string): Promise<void>;
  setConnected(c: Connected): void;
  refresh(): Promise<void>;
  refreshTelemetry(): Promise<void>;
  disconnect(): Promise<string | null>;
  unpair(): Promise<void>;
  fail(e: unknown): void;
  clearError(): void;
}

let memoryToken: string | null = null;
export const connectClient = createConnectClient({ getToken: () => memoryToken });

export const useConnect = create<ConnectState>()((set, get) => ({
  phase: "idle",
  token: null,
  connected: null,
  status: null,
  error: null,
  notice: null,
  generation: 0,
  clearNotice: () => set({ notice: null }),
  async pairWith(code) {
    const r = await connectClient.pair(code.trim());
    memoryToken = r.token;
    set({ token: r.token, phase: "paired", error: null });
    await get().refresh();
  },
  setConnected(c) {
    set((s) => ({ connected: c, phase: "connected", error: null, generation: s.generation + 1 }));
  },
  async refresh() {
    try {
      const st = await connectClient.status();
      set({ status: st });
      if (st.connection && st.connection.state !== "verifying") {
        const caps = await connectClient.capabilities();
        const prev = get().connected;
        set((s) => ({ connected: caps, phase: "connected", generation: prev ? s.generation : s.generation + 1 }));
      } else if (get().phase === "connected") {
        set((s) => ({ connected: null, phase: "paired", generation: s.generation + 1 }));
      }
    } catch (e) {
      get().fail(e);
    }
  },
  async refreshTelemetry() {
    const c = get().connected;
    if (!c) return;
    try {
      const t = await connectClient.telemetry();
      set({ connected: { ...c, connection: t.connection, system: t.system, features: t.features } });
    } catch (e) {
      get().fail(e);
    }
  },
  async disconnect() {
    const r = await connectClient.disconnect();
    const notice = r.billingNote ? `Disconnected. ${r.billingNote}` : "Disconnected. Your projects and generated art are kept.";
    set((s) => ({ connected: null, phase: "paired", notice, generation: s.generation + 1 }));
    await get().refresh();
    return r.billingNote ?? null;
  },
  async unpair() {
    await connectClient.unpair().catch(() => undefined);
    memoryToken = null;
    set((s) => ({ token: null, phase: "idle", connected: null, status: null, generation: s.generation + 1 }));
  },
  fail(e) {
    const err = e instanceof ConnectError ? { code: e.code, detail: e.detail } : { code: "error", detail: (e as Error).message };
    if (err.code === "session_expired" || err.code === "auth_required" || err.code === "origin_mismatch") {
      memoryToken = null;
      set((s) => ({ token: null, phase: "idle", connected: null, status: null, error: err, generation: s.generation + 1 }));
      return;
    }
    if (err.code === "connection_interrupted" || err.code === "not_connected") {
      set((s) => ({ error: err, connected: s.connected ? { ...s.connected, connection: { ...s.connected.connection, state: "interrupted" } } : null }));
      return;
    }
    set({ error: err });
  },
  clearError: () => set({ error: null }),
}));

export function featureMap(features: Feature[] | undefined): Record<string, Feature> {
  return Object.fromEntries((features ?? []).map((f) => [f.id, f]));
}

export function primaryGpu(system: WorkerSystem | null | undefined): string | null {
  const g = system?.gpus?.[0];
  if (!g) return null;
  return system!.gpus.length > 1 ? `${system!.gpus.length}× ${g.name}` : g.name;
}

/** True while a verified, healthy connection exists (never on unverified or interrupted states). */
export function isConnected(s: Pick<ConnectState, "connected">): boolean {
  return s.connected?.connection.state === "connected";
}
