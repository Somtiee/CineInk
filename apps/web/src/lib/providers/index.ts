import { ModeSchema, type Mode } from "../contracts";
import { createDemoProvider } from "./demo";
import { createRemoteProvider } from "./remote";
import type { StudioProvider } from "./types";

export function configuredMode(): Mode {
  const parsed = ModeSchema.safeParse(process.env.NEXT_PUBLIC_CINEINK_MODE);
  return parsed.success ? parsed.data : "demo";
}

export function getProvider(mode: Mode = configuredMode()): StudioProvider {
  if (mode === "local") return createRemoteProvider("local", process.env.NEXT_PUBLIC_GPU_URL ?? "http://localhost:8000");
  if (mode === "live") return createRemoteProvider("live", "/api/live");
  return createDemoProvider();
}

export * from "./types";
