"""Controlled benchmark: text-only baseline vs reference-conditioned (IP-Adapter) generation.

    python scripts/benchmark_consistency.py --url http://localhost:8000 --token "$CINEINK_WORKER_TOKEN" \
        --config scripts/benchmark.example.json --out bench-out

For every (prompt, seed) pair it renders TWO images with identical settings — same
prompt, negative, seed, size, steps, guidance and sampler — differing only in the
reference: baseline uses ipAdapterScale 0 and no image; conditioned uses the anchor
image at the configured scale. It then scores each image against the anchor with the
worker's consistency provider (OpenCLIP on the GPU, a histogram on the mock).

Recorded per image: condition, prompt id, seed, width, height, client latency,
worker seconds, provider/model/GPU, est. cost, similarity score + method, and any
failure (status + message). Writes:
  results.json   everything above + summary per condition
  results.csv    one row per image
  review.csv     template for human review (accepted / rejected + notes) — fill it in,
                 then build the contact sheet: scripts/contact_sheet.py bench-out
  images/        the PNGs

The score is a similarity PROXY. It does not prove identity or guarantee continuity;
the human review columns are the result that matters. Results from the mock provider
are labelled MOCK and say nothing about model quality. Never rents or starts GPUs.
"""
from __future__ import annotations

import argparse
import csv
import json
import statistics
import sys
import time
from pathlib import Path
from typing import Optional, Protocol

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.schemas import AssetRef  # noqa: E402


class HttpClient(Protocol):
    def post(self, url: str, **kw): ...
    def get(self, url: str, **kw): ...


CONDITIONS = ("baseline", "reference")


def _settings(cfg: dict, prompt: dict, seed: int) -> dict:
    s = cfg["settings"]
    return {
        "prompt": prompt["prompt"], "negative": s.get("negative", ""), "seed": seed,
        "width": s["width"], "height": s["height"], "steps": s["steps"], "guidance": s["guidance"],
        # Compiled plans carry SDXL's second-encoder prompts; matched across both conditions.
        **({"prompt2": prompt["prompt2"]} if prompt.get("prompt2") else {}),
        **({"negative2": prompt["negative2"]} if prompt.get("negative2") else {}),
        **({"sampler": s["sampler"]} if s.get("sampler") else {}),
    }


def run_benchmark(cfg: dict, client: HttpClient, base: str, token: str, out: Path, clock=time.perf_counter) -> dict:
    out.mkdir(parents=True, exist_ok=True)
    (out / "images").mkdir(exist_ok=True)
    h = {"Authorization": f"Bearer {token}"} if token else {}
    scale = float(cfg.get("ipAdapterScale", 0.6))

    anchor_url: Optional[str] = cfg.get("anchorUrl")
    anchor_meta = None
    if not anchor_url:
        a = cfg["anchor"]
        r = client.post(f"{base}/v1/images/render", json={**_settings(cfg, a, a["seed"]), "ipAdapterImageUrl": None, "ipAdapterScale": 0}, headers=h)
        if r.status_code != 200:
            raise SystemExit(f"anchor render failed: {r.status_code} {r.text[:200]}")
        anchor = AssetRef.model_validate(r.json())
        anchor_url, anchor_meta = anchor.url, anchor.dump()
        (out / "images" / "anchor.png").write_bytes(client.get(f"{base}{anchor.url}", headers=h).content)

    rows: list[dict] = []
    for p in cfg["prompts"]:
        for seed in cfg["seeds"]:
            for cond in CONDITIONS:
                req = {**_settings(cfg, p, seed), "ipAdapterImageUrl": anchor_url if cond == "reference" else None,
                       "ipAdapterScale": scale if cond == "reference" else 0}
                row = {"id": f"{p['id']}-s{seed}-{cond}", "prompt_id": p["id"], "seed": seed, "condition": cond,
                       "width": req["width"], "height": req["height"], "steps": req["steps"], "guidance": req["guidance"],
                       "ip_adapter_scale": req["ipAdapterScale"], "ok": False, "error": None, "latency_s": None,
                       "worker_s": None, "provider": None, "model": None, "gpu": None, "est_cost_usd": None,
                       "source": None, "url": None, "file": None, "score": None, "score_method": None}
                t0 = clock()
                r = client.post(f"{base}/v1/images/render", json=req, headers=h)
                row["latency_s"] = round(clock() - t0, 3)
                if r.status_code != 200:
                    row["error"] = f"HTTP {r.status_code}: {r.text[:200]}"
                    rows.append(row)
                    continue
                a = AssetRef.model_validate(r.json())
                pv = a.provenance
                name = f"{row['id']}.png"
                (out / "images" / name).write_bytes(client.get(f"{base}{a.url}", headers=h).content)
                row.update(ok=True, worker_s=pv.seconds, provider=pv.provider, model=pv.model, gpu=pv.gpu,
                           est_cost_usd=pv.est_cost_usd, source=pv.source, url=a.url, file=f"images/{name}")
                rows.append(row)

    ok_rows = [r for r in rows if r["ok"]]
    box = cfg.get("candidateBox")
    for i in range(0, len(ok_rows), 16):  # worker accepts up to 16 candidates per call
        chunk = ok_rows[i:i + 16]
        body = {"anchorUrl": anchor_url, "candidateUrls": [r["url"] for r in chunk]}
        if box:
            body["candidateBoxes"] = [box] * len(chunk)
        s = client.post(f"{base}/v1/consistency/score", json=body, headers=h)
        if s.status_code != 200:
            for r in chunk:
                r["error"] = f"score failed: HTTP {s.status_code}"
            continue
        js = s.json()
        for r, sc in zip(chunk, js["scores"]):
            r["score"], r["score_method"] = sc, js["method"]

    mock = any(r["source"] == "mock" for r in ok_rows) or not ok_rows
    summary = {}
    for cond in CONDITIONS:
        cr = [r for r in rows if r["condition"] == cond]
        sc = [r["score"] for r in cr if r["score"] is not None]
        lat = [r["latency_s"] for r in cr if r["ok"]]
        summary[cond] = {
            "n": len(cr), "ok": sum(r["ok"] for r in cr), "failed": sum(not r["ok"] for r in cr),
            "score_mean": round(statistics.fmean(sc), 4) if sc else None,
            "score_median": round(statistics.median(sc), 4) if sc else None,
            "latency_mean_s": round(statistics.fmean(lat), 3) if lat else None,
            "est_cost_usd": round(sum(r["est_cost_usd"] or 0 for r in cr), 6),
        }
    result = {
        "label": "MOCK — pipeline test only; says nothing about model quality" if mock else "LIVE GPU benchmark",
        "mock": mock,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "matched": {k: v for k, v in cfg["settings"].items()}, "ipAdapterScale": scale, "seeds": cfg["seeds"],
        "anchor": {"url": anchor_url, "asset": anchor_meta, "file": "images/anchor.png" if anchor_meta else None},
        "disclaimer": "Similarity scores are a proxy: they do not prove identity or guarantee continuity. Human review decides.",
        "summary": summary, "rows": rows,
    }
    (out / "results.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    with (out / "results.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()) if rows else ["id"])
        w.writeheader()
        w.writerows(rows)
    review = out / "review.csv"
    if not review.exists():  # never overwrite a reviewer's notes
        with review.open("w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["id", "condition", "seed", "decision", "notes"])
            for r in rows:
                w.writerow([r["id"], r["condition"], r["seed"], "" if r["ok"] else "failed", r["error"] or ""])
    return result


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", type=Path, default=Path(__file__).with_name("benchmark.example.json"))
    ap.add_argument("--url", default="http://localhost:8000")
    ap.add_argument("--token", default="")
    ap.add_argument("--out", type=Path, default=Path("bench-out"))
    a = ap.parse_args()
    import httpx

    cfg = json.loads(a.config.read_text(encoding="utf-8"))
    with httpx.Client(timeout=600) as client:
        res = run_benchmark(cfg, client, a.url.rstrip("/"), a.token, a.out)
    print(res["label"])
    for cond, s in res["summary"].items():
        print(f"  {cond:9s} ok {s['ok']}/{s['n']}  score mean {s['score_mean']}  latency {s['latency_mean_s']}s  est ${s['est_cost_usd']}")
    print(f"results: {a.out / 'results.json'} · review template: {a.out / 'review.csv'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
