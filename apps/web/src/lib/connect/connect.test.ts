// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderContext } from "../providers/types";
import { ConnectError, createConnectClient, type Feature } from "./client";
import { parseSshCommand } from "./sshParse";
import { checkUpload, fitWithin } from "../upload";

const BASE = "http://127.0.0.1:7865";
type Call = { url: string; init: RequestInit };

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return handler(String(input), init ?? {});
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function feature(id: string, status: Feature["status"], capability = "image"): Feature {
  return { id, label: id, summary: "", capability, status, reason: status === "ready" ? null : `not ${id}`, vramGb: 12, available: status === "ready" || status === "mock", warnings: [] };
}

describe("connect client", () => {
  it("sends the session token only as a header to the loopback companion, with no cookies", async () => {
    const { f, calls } = fakeFetch(() => json({ companion: { version: "0.2.0", workerManaged: false }, session: sess(), connection: null }));
    const c = createConnectClient({ fetchImpl: f, getToken: () => "tok_abcdefghijklmnopqrstuvwxyz", permission: async () => "granted" });
    await c.status();
    expect(calls[0].url).toBe(`${BASE}/v1/status`);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer tok_abcdefghijklmnopqrstuvwxyz");
    expect(calls[0].init.credentials).toBe("omit");
  });

  it("refuses to call authenticated routes without a pairing", async () => {
    const { f, calls } = fakeFetch(() => json({}));
    const c = createConnectClient({ fetchImpl: f, getToken: () => null });
    await expect(c.status()).rejects.toMatchObject({ code: "auth_required" });
    expect(calls).toHaveLength(0);
  });

  it("explains a missing companion vs a denied browser permission", async () => {
    const down = fakeFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    await expect(createConnectClient({ fetchImpl: down.f, getToken: () => null, permission: async () => "prompt" }).health()).rejects.toMatchObject({ code: "companion_missing" });
    await expect(createConnectClient({ fetchImpl: down.f, getToken: () => null, permission: async () => "denied" }).health()).rejects.toMatchObject({ code: "permission_denied" });
  });

  it("surfaces companion error codes (host key mismatch, VRAM, auth)", async () => {
    const { f } = fakeFetch(() => json({ error: "host_key_mismatch", detail: "The server's host key is DIFFERENT" }, 409));
    const c = createConnectClient({ fetchImpl: f, getToken: () => "t".repeat(30) });
    const e = await c.scan("h", 22).catch((x) => x);
    expect(e).toBeInstanceOf(ConnectError);
    expect(e.code).toBe("host_key_mismatch");
    expect(e.help.title).toMatch(/Host key changed/);
  });
});

function sess() {
  return { id: "s", expiresAt: "x", maxJobs: 200, jobsUsed: 0, budgetUsd: null, hourlyUsd: null, estimatedSpendUsd: null, estimateNote: "n", completed: 0, failed: 0, cancelled: 0, active: 0 };
}

const CTX: RenderContext = {
  target: { kind: "panel", sceneId: "s1", panelId: "p1" },
  fixture: {
    kind: "panel",
    scene: { id: "s1", index: 0, title: "t", setting: "cliff", timeOfDay: "dusk", mood: "calm", panels: [] } as never,
    panel: { id: "p1", index: 0, shot: "wide", camera: "static", action: "a", characterIds: [], dialogue: [], durationSec: 4, takes: [] } as never,
    cast: [],
    take: 1,
  },
};
const REQ = { prompt: "ink lighthouse", negative: "", seed: 1, width: 512, height: 512, steps: 4, guidance: 5, ipAdapterImageUrl: null, ipAdapterScale: 0 };
const ASSET = { url: "/assets/abc123.png", kind: "image", width: 512, height: 512, provenance: { source: "gpu-live", provider: "diffusers", model: "sdxl", gpu: "NVIDIA GeForce RTX 3090", createdAt: "2026-11-30T00:00:00Z" } };

describe("connect provider", () => {
  beforeEach(() => vi.resetModules());

  async function provider(features: Feature[], handler: (url: string, init: RequestInit) => Response) {
    const { createConnectProvider } = await import("../providers/connect");
    const { f, calls } = fakeFetch(handler);
    const client = createConnectClient({ fetchImpl: f, getToken: () => "tok_abcdefghijklmnopqrstuvwxyz" });
    return { p: createConnectProvider(client, Object.fromEntries(features.map((x) => [x.id, x])), "NVIDIA GeForce RTX 3090"), calls };
  }

  it("routes renders ONLY to the local companion and imports the result into the project", async () => {
    const { p, calls } = await provider([feature("sdxl-illustration", "ready")], (url) => {
      if (url.endsWith("/v1/worker/v1/images/render")) return json(ASSET);
      if (url.endsWith("/v1/worker/assets/abc123.png")) return new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } });
      return json({ error: "unexpected" }, 500);
    });
    expect(p.availability.image.onGpu).toBe(true);
    const a = await p.renderImage(REQ, CTX);
    expect(a.url.startsWith("data:image/png;base64,")).toBe(true);
    expect(a.provenance.gpu).toBe("NVIDIA GeForce RTX 3090");
    expect(calls.every((c) => c.url.startsWith(`${BASE}/`))).toBe(true);
    expect(calls.some((c) => c.url.includes("/api/live"))).toBe(false);
  });

  it("uploads a project image before using it as an IP-Adapter reference", async () => {
    const seen: string[] = [];
    const { p } = await provider([feature("sdxl-illustration", "ready")], (url, init) => {
      seen.push(url);
      if (url.endsWith("/v1/worker/v1/assets/upload")) return json({ url: "/assets/ref1.png", kind: "image" });
      if (url.endsWith("/v1/worker/v1/images/render")) {
        expect(JSON.parse(String(init.body)).ipAdapterImageUrl).toBe("/assets/ref1.png");
        return json(ASSET);
      }
      return new Response(new Blob([new Uint8Array([1])], { type: "image/png" }));
    });
    await p.renderImage({ ...REQ, ipAdapterImageUrl: "data:image/png;base64,iVBORw0KGgo=", ipAdapterScale: 0.6 }, CTX);
    expect(seen.indexOf(`${BASE}/v1/worker/v1/assets/upload`)).toBeLessThan(seen.indexOf(`${BASE}/v1/worker/v1/images/render`));
  });

  it("falls back to the labelled in-browser engine when the GPU cannot run a feature", async () => {
    const { p, calls } = await provider([feature("sdxl-illustration", "insufficient_vram"), feature("openclip-consistency", "no_cuda", "consistency")], () => json({}, 500));
    expect(p.availability.image.onGpu).toBe(false);
    expect(p.availability.image.reason).toMatch(/in-browser engine/);
    const a = await p.renderImage(REQ, CTX);
    expect(a.provenance.source).toBe("procedural");
    expect(calls).toHaveLength(0);
  });

  it("reports worker errors (disconnect during generation) instead of hanging or faking success", async () => {
    const { p } = await provider([feature("sdxl-illustration", "ready")], () => json({ error: "connection_interrupted", detail: "The connection to the worker dropped." }, 502));
    await expect(p.renderImage(REQ, CTX)).rejects.toThrow(/connection_interrupted/);
  });
});

describe("provider selection", () => {
  beforeEach(() => vi.resetModules());

  it("stays GPU-free until a verified connection exists, and drops back when interrupted", async () => {
    const { getProvider } = await import("../providers");
    const { useConnect } = await import("./store");
    expect(getProvider("demo").mode).toBe("demo");
    const base = { capabilities: {}, system: null, features: [feature("sdxl-illustration", "ready")], billingNote: null };
    const conn = { kind: "vast" as const, label: "Vast", host: "h", startedAt: "x", verifiedAt: "x", durationS: 1, idleS: 1, error: null };
    useConnect.getState().setConnected({ ...base, connection: { ...conn, state: "verifying" } });
    expect(getProvider("demo").mode).toBe("demo");
    useConnect.getState().setConnected({ ...base, connection: { ...conn, state: "connected" } });
    expect(getProvider("demo").label).toMatch(/GPU Connect/);
    useConnect.setState((s) => ({ connected: { ...s.connected!, connection: { ...conn, state: "interrupted" } } }));
    expect(getProvider("demo").mode).toBe("demo");
    expect(getProvider("live").label).toBe("Live · Vast.ai GPU"); // operator mode unchanged
  });

  it("never writes the pairing token to browser storage", async () => {
    const writes: string[] = [];
    const recorder = { getItem: () => null, setItem: (k: string, v: string) => writes.push(`${k}=${v}`), removeItem: () => undefined, clear: () => undefined, key: () => null, length: 0 };
    vi.stubGlobal("localStorage", recorder);
    vi.stubGlobal("sessionStorage", recorder);
    const { useConnect } = await import("./store");
    globalThis.fetch = vi.fn(async (u: RequestInfo | URL) =>
      String(u).endsWith("/v1/pair") ? json({ token: "tok_secret_value_123456789", sessionId: "s", expiresAt: "x" }) : json({ companion: { version: "0.2.0", workerManaged: true }, session: sess(), connection: null }),
    ) as unknown as typeof fetch;
    await useConnect.getState().pairWith("ABCD-EFGH");
    expect(useConnect.getState().phase).toBe("paired");
    expect(writes.join("|")).not.toContain("tok_secret_value");
    expect(document.cookie).not.toContain("tok_secret_value");
    vi.unstubAllGlobals();
  });
});

describe("ssh paste parsing (fills the form, never runs anything)", () => {
  it("reads Vast's command", () => {
    expect(parseSshCommand("ssh -p 41022 root@ssh4.vast.ai -L 8080:localhost:8080")).toEqual({ host: "ssh4.vast.ai", port: 41022, user: "root", ignored: ["-L 8080:localhost:8080"] });
  });
  it("drops dangerous options instead of passing them on", () => {
    const p = parseSshCommand('ssh -o ProxyCommand="calc" -p 22 me@box.example; rm -rf ~');
    expect(p.host).toBe("box.example;");
    expect(p.ignored.join(" ")).toContain("ProxyCommand");
    expect(Object.keys(p).sort()).toEqual(["host", "ignored", "port", "user"]);
  });
});

describe("manual artwork upload checks", () => {
  it("accepts images, rejects others and oversize", () => {
    expect(checkUpload({ type: "image/png", size: 1000, name: "a.png" })).toBeNull();
    expect(checkUpload({ type: "image/svg+xml", size: 10, name: "a.svg" })).toMatch(/not a PNG/);
    expect(checkUpload({ type: "image/jpeg", size: 30 * 1024 * 1024, name: "big.jpg" })).toMatch(/20 MB/);
    expect(checkUpload({ type: "image/webp", size: 0, name: "e.webp" })).toMatch(/empty/);
  });
  it("downscales to 2048 px on the long side, keeping aspect", () => {
    expect(fitWithin(4096, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("one-click pairing link", () => {
  it("reads only a well-formed #pair= fragment", async () => {
    const { readPairFragment } = await import("./pairLink");
    expect(readPairFragment("#pair=ABCD-EFGH")).toBe("ABCD-EFGH");
    expect(readPairFragment("#pair=abcdefgh")).toBe("ABCDEFGH");
    for (const bad of ["", "#", "#pair=", "#pair=ABC", "#pair=ABCD-EFGH&x=1", "#pair=<script>", "?pair=ABCD-EFGH"]) expect(readPairFragment(bad)).toBeNull();
  });
});
