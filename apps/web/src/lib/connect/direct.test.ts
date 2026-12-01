// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createDirectBackend, normalizeWorkerUrl, readWorkerFragment } from "./direct";
import { negotiate, PROVIDER_VRAM_GB } from "./features";

const KEY = "k".repeat(43);
const W = "https://abc-def.trycloudflare.com";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const SYS = {
  workerVersion: "0.2.0",
  providers: { image: "diffusers", consistency: "openclip", voice: "mock", story: "mock", motion: "ffmpeg" },
  gpus: [{ index: 0, name: "NVIDIA GeForce RTX 3090 Ti", memoryTotalMb: 24564, memoryUsedMb: 4, utilizationPct: 0 }],
  cudaAvailable: true,
  weights: {},
};
const RENDER = { url: "/assets/a1.png", kind: "image", provenance: { source: "gpu-live", provider: "diffusers", gpu: "NVIDIA GeForce RTX 3090 Ti", createdAt: "x" } };

function worker(over: Record<string, (init: RequestInit) => Response> = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = vi.fn(async (u: RequestInfo | URL, init?: RequestInit) => {
    const url = String(u);
    calls.push({ url, init: init ?? {} });
    const p = new URL(url).pathname;
    if (over[p]) return over[p](init ?? {});
    if (p === "/health") return json({ ok: true, service: "cineink-gpu", version: "0.2.0" });
    const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
    if (auth !== `Bearer ${KEY}`) return json({ error: "unauthorized" }, 401);
    if (p === "/v1/capabilities") return json({ providers: SYS.providers });
    if (p === "/v1/system") return json(SYS);
    if (p === "/v1/images/render") return json(RENDER);
    if (p === "/v1/jobs/cancel") return json({ cancelling: false, running: 0 });
    return json({ error: "not_found" }, 404);
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("Connect link parsing", () => {
  it("accepts https worker origins and strong keys only", () => {
    expect(readWorkerFragment(`#worker=${encodeURIComponent(W)}&key=${KEY}`)).toEqual({ worker: W, key: KEY });
    const bad = [
      `#worker=${encodeURIComponent("http://evil.example")}&key=${KEY}`,
      `#worker=${encodeURIComponent(W + "/v1")}&key=${KEY}`,
      `#worker=${encodeURIComponent("https://user:pw@x.example")}&key=${KEY}`,
      `#worker=${encodeURIComponent(W)}&key=short`,
      `#worker=${encodeURIComponent(W)}&key=${KEY}&extra=1`,
      `#worker=javascript:alert(1)&key=${KEY}`,
      `?worker=${encodeURIComponent(W)}&key=${KEY}`,
    ];
    for (const b of bad) expect(readWorkerFragment(b)).toBeNull();
    expect(normalizeWorkerUrl("http://127.0.0.1:8000/")).toBe("http://127.0.0.1:8000");
  });
});

describe("direct backend", () => {
  it("is connected only after health identifies a CINEINK worker AND the key is accepted", async () => {
    const ok = worker();
    const c = await createDirectBackend(W, KEY, ok.f).connect();
    expect(c.connection.state).toBe("connected");
    expect(c.connection.kind).toBe("direct");
    expect(c.features.find((f) => f.id === "sdxl-illustration")?.status).toBe("ready");
    expect(ok.calls.every((x) => x.url.startsWith(W) && x.init.credentials === "omit")).toBe(true);
    expect((ok.calls[0].init.headers as Record<string, string>).authorization).toBeUndefined(); // key never sent to /health

    await expect(createDirectBackend(W, "x".repeat(43), worker().f).connect()).rejects.toMatchObject({ code: "auth_failed" });
    await expect(createDirectBackend(W, KEY, worker({ "/health": () => json({ status: "ok" }) }).f).connect()).rejects.toMatchObject({ code: "worker_missing" });
    const down = vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch;
    await expect(createDirectBackend(W, KEY, down).connect()).rejects.toMatchObject({ code: "worker_unreachable" });
  });

  it("maps Studio job paths to the worker, records history, and enforces tab limits", async () => {
    const w = worker();
    const b = createDirectBackend(W, KEY, w.f);
    await b.connect();
    const r = await b.raw("/v1/worker/v1/images/render", { body: { prompt: "x" } });
    expect(r.status).toBe(200);
    expect(w.calls.at(-1)!.url).toBe(`${W}/v1/images/render`);
    expect((await b.history()).jobs[0]).toMatchObject({ kind: "images", status: "ok", gpu: "NVIDIA GeForce RTX 3090 Ti" });
    await b.setLimits({ maxJobs: 1 });
    await expect(b.raw("/v1/worker/v1/images/render", { body: {} })).rejects.toMatchObject({ code: "session_limit" });
    await b.setLimits({ maxJobs: 50, hourlyUsd: 100, budgetUsd: 0.01 });
    await new Promise((res) => setTimeout(res, 500));
    await expect(b.raw("/v1/worker/v1/images/render", { body: {} })).rejects.toMatchObject({ code: "budget_reached" });
  });

  it("a dropped tunnel during a job is reported as interrupted, never as success", async () => {
    let drop = false;
    const w = worker({
      "/v1/images/render": () => {
        if (drop) throw new TypeError("Failed to fetch");
        return json(RENDER);
      },
    });
    const b = createDirectBackend(W, KEY, w.f);
    await b.connect();
    drop = true;
    await expect(b.raw("/v1/worker/v1/images/render", { body: {} })).rejects.toMatchObject({ code: "connection_interrupted" });
    expect((await b.status()).connection?.state).toBe("interrupted");
    expect((await b.history()).jobs.at(-1)!.status).toBe("failed");
  });

  it("disconnect cancels a running job and reminds about billing", async () => {
    const w = worker();
    const b = createDirectBackend(W, KEY, w.f);
    await b.connect();
    const r = await b.disconnect();
    expect(r.billingNote).toMatch(/does not stop or destroy/);
    expect(w.calls.some((c) => c.url.endsWith("/v1/jobs/cancel"))).toBe(true);
  });
});

describe("TS capability negotiation matches the Python companion", () => {
  it("uses the VRAM figures in services/gpu/models.json", () => {
    const m = JSON.parse(readFileSync(path.resolve(__dirname, "../../../../../services/gpu/models.json"), "utf8")) as { models: { provider: string; vramGb: number }[] };
    for (const [prov, gb] of Object.entries(PROVIDER_VRAM_GB)) expect(gb).toBe(m.models.filter((x) => x.provider === prov).reduce((n, x) => n + x.vramGb, 0));
  });
  it("same decisions as features.py for 8 / 16 / 24 GB, no CUDA and mock", () => {
    const real = { story: "llm", image: "diffusers", consistency: "openclip", voice: "kokoro", motion: "ffmpeg" };
    const sys = (gb: number, cuda = true) => ({ ...SYS, gpus: [{ name: "GPU", memoryTotalMb: gb * 1024 }], cudaAvailable: cuda, weights: {} });
    const by = (f: ReturnType<typeof negotiate>) => Object.fromEntries(f.map((x) => [x.id, x]));
    expect(by(negotiate(real, sys(8)))["sdxl-illustration"].status).toBe("insufficient_vram");
    expect(by(negotiate(real, sys(8)))["openclip-consistency"].status).toBe("ready");
    expect(by(negotiate(real, sys(16)))["wan22-living-panels"].hardwareOk).toBe(false);
    expect(by(negotiate(real, sys(24)))["wan22-living-panels"].hardwareOk).toBe(true);
    expect(by(negotiate(real, sys(24, false)))["sdxl-illustration"].status).toBe("no_cuda");
    expect(by(negotiate({ image: "mock" }, sys(24)))["sdxl-illustration"].status).toBe("mock");
  });
});
