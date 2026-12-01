import { ModeSchema, type Mode } from "../contracts";
import { activeClient, featureMap, isConnected, primaryGpu, useConnect } from "../connect/store";
import { createConnectProvider } from "./connect";
import { createDemoProvider } from "./demo";
import { createRemoteProvider } from "./remote";
import type { StudioProvider } from "./types";

export function configuredMode(): Mode {
  const parsed = ModeSchema.safeParse(process.env.NEXT_PUBLIC_CINEINK_MODE);
  return parsed.success ? parsed.data : "demo";
}

let connectCache: { generation: number; provider: StudioProvider } | null = null;

/**
 * Public (demo) mode stays GPU-free by default. When the user has paired GPU Connect and a verified
 * connection exists, generation is routed to THEIR worker through the local companion. Operator
 * modes (local/live) are unchanged and never used for public visitors.
 */
export function getProvider(mode: Mode = configuredMode()): StudioProvider {
  if (mode === "local") return createRemoteProvider("local", process.env.NEXT_PUBLIC_GPU_URL ?? "http://localhost:8000");
  if (mode === "live") return createRemoteProvider("live", "/api/live");
  const c = useConnect.getState();
  if (c.connected && isConnected(c)) {
    if (connectCache?.generation !== c.generation) {
      connectCache = { generation: c.generation, provider: createConnectProvider(activeClient(), featureMap(c.connected.features), primaryGpu(c.connected.system)) };
    }
    return connectCache.provider;
  }
  return createDemoProvider();
}

export * from "./types";
