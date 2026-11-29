"""Run a CINEINK production plan against an approved, running worker — stage by stage, with review.

    python scripts/produce.py status   --run production/run
    python scripts/produce.py render   --run production/run --stage A          # anchors + sheets
    python scripts/produce.py review   --run production/run                    # writes/updates review.csv
    python scripts/produce.py anchor   --run production/run char-nell=anchor-char-nell-t2 char-perch=anchor-char-perch-t1
    python scripts/produce.py render   --run production/run --stage B          # needs anchors
    python scripts/produce.py score    --run production/run                    # OpenCLIP proxy vs anchors
    python scripts/produce.py regen    --run production/run panel-…-t1 …        # selective new takes
    python scripts/produce.py sheet    --run production/run --stage E          # contact sheet
    python scripts/produce.py benchmark --run production/run                   # baseline vs conditioned
    python scripts/produce.py evidence --run production/run                    # pull worker evidence + capabilities

Common flags: --url (default $CINEINK_URL or http://localhost:8000), --token ($CINEINK_WORKER_TOKEN),
--plan (default production/flagship.plan.json), --stop-at-usd (default 3.50: refuses new renders once the
worker's logged estimate reaches it — an application-side estimate, NOT a provider spending cap).

Everything is resumable: finished items are skipped, decisions in review.csv are never overwritten,
and every request/response/latency is kept in items/<id>.json + log.jsonl. Never rents or starts GPUs.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Optional, Protocol

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from app.schemas import AssetRef  # noqa: E402

PLACEHOLDER = re.compile(r"^\{\{anchor:([\w-]+)\}\}$")
REVIEW_COLS = ["id", "stage", "kind", "target", "take", "seed", "score", "decision", "notes"]


class HttpClient(Protocol):
    def post(self, url: str, **kw): ...
    def get(self, url: str, **kw): ...


class Run:
    def __init__(self, run_dir: Path, plan_path: Path, client: HttpClient, base: str, token: str, stop_at_usd: float = 3.5, clock=time.perf_counter,
                 ip_scale_cap: Optional[float] = None):
        self.dir, self.client, self.base, self.clock = run_dir, client, base.rstrip("/"), clock
        self.h = {"Authorization": f"Bearer {token}"} if token else {}
        self.plan = json.loads(plan_path.read_text(encoding="utf-8"))
        self.stop_at_usd = stop_at_usd
        # GPU finding 2026-11-29: IP-Adapter Plus at 0.45-0.6 with a full-body studio anchor copied its pose and
        # empty grey background into every scene. Cap the scale (recorded per image) when composing scenes.
        self.ip_scale_cap = ip_scale_cap
        for sub in ("items", "images"):
            (run_dir / sub).mkdir(parents=True, exist_ok=True)

    # ---------- state
    @property
    def anchors(self) -> dict[str, dict]:
        p = self.dir / "anchors.json"
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}

    def item_state(self, item_id: str) -> Optional[dict]:
        p = self.dir / "items" / f"{item_id}.json"
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    def all_items(self) -> dict[str, tuple[str, dict]]:
        return {i["id"]: (s["id"], i) for s in self.plan["stages"] for i in s["items"]}

    def _log(self, rec: dict) -> None:
        with (self.dir / "log.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec) + "\n")

    def capabilities(self) -> dict:
        r = self.client.get(f"{self.base}/v1/capabilities", headers=self.h)
        r.raise_for_status() if hasattr(r, "raise_for_status") else None
        return r.json()

    # ---------- rendering
    def resolve(self, req: dict) -> dict:
        url = req.get("ipAdapterImageUrl")
        if url and (m := PLACEHOLDER.match(url)):
            a = self.anchors.get(m.group(1))
            if not a:
                raise SystemExit(f"anchor for {m.group(1)} not approved yet — run `produce.py anchor` after reviewing stage A")
            # conditioningUrl: a head-and-shoulders crop of the approved anchor (identity without its pose/backdrop).
            out = {**req, "ipAdapterImageUrl": a.get("conditioningUrl") or a["url"]}
            if self.ip_scale_cap is not None and out.get("ipAdapterScale", 0) > self.ip_scale_cap:
                out["ipAdapterScale"] = self.ip_scale_cap
            return out
        return req

    def _spent_ok(self) -> tuple[bool, float]:
        cap = self.capabilities()
        if cap.get("disabled"):
            raise SystemExit(f"worker emergency stop is on: {cap.get('disabledReason')}")
        spent = float(cap.get("spentUsd") or 0)
        return spent < self.stop_at_usd, spent

    def render_one(self, stage: str, item: dict, item_id: Optional[str] = None, request: Optional[dict] = None, extra: Optional[dict] = None) -> dict:
        item_id = item_id or item["id"]
        req = self.resolve(request or item["request"])
        t0, started = self.clock(), time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        r = self.client.post(f"{self.base}/v1/images/render", json=req, headers=self.h)
        latency = round(self.clock() - t0, 3)
        rec = {"id": item_id, "stage": stage, "kind": item["kind"], "target": item["target"], "take": item["take"], "request": req,
               "startedAt": started, "latencyS": latency, "ok": r.status_code == 200, **(extra or {})}
        if r.status_code != 200:
            rec["error"] = f"HTTP {r.status_code}: {r.text[:300]}"
        else:
            a = AssetRef.model_validate(r.json())
            img = self.client.get(f"{self.base}{a.url}", headers=self.h).content
            (self.dir / "images" / f"{item_id}.png").write_bytes(img)
            rec.update(asset=a.dump(), file=f"images/{item_id}.png")
        (self.dir / "items" / f"{item_id}.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
        self._log({k: v for k, v in rec.items() if k != "request"})
        return rec

    def render_stage(self, stage_id: str, force: bool = False, max_images: Optional[int] = None, only: Optional[set[str]] = None) -> list[dict]:
        stage = next((s for s in self.plan["stages"] if s["id"] == stage_id), None)
        if not stage:
            raise SystemExit(f"no stage {stage_id}")
        missing = [c for c in stage["needsAnchors"] if c not in self.anchors]
        if missing:
            raise SystemExit(f"stage {stage_id} needs approved anchors for: {', '.join(missing)}")
        out, n = [], 0
        for item in stage["items"]:
            if only and item["id"] not in only:
                continue
            prev = self.item_state(item["id"])
            if prev and prev.get("ok") and not force:
                continue
            if max_images is not None and n >= max_images:
                break
            ok, spent = self._spent_ok()
            if not ok:
                print(f"STOP: worker-logged estimate ${spent:.2f} reached --stop-at-usd {self.stop_at_usd:.2f}")
                break
            rec = self.render_one(stage_id, item)
            n += 1
            print(f"  {item['id']}: {'ok' if rec['ok'] else rec['error']}  {rec['latencyS']}s")
            out.append(rec)
        return out

    def regen(self, item_ids: list[str], note: str = "") -> list[dict]:
        """Selective regeneration: a new take with a new seed and otherwise identical settings."""
        items = self.all_items()
        out = []
        for iid in item_ids:
            base_id = re.sub(r"-r\d+$", "", iid)
            if base_id not in items:
                raise SystemExit(f"unknown item {iid}")
            stage, item = items[base_id]
            k = 1
            while (self.dir / "items" / f"{base_id}-r{k}.json").exists():
                k += 1
            seed = (int(item["request"]["seed"]) * 31 + 7919 * k) % 2_147_483_647
            ok, spent = self._spent_ok()
            if not ok:
                print(f"STOP: worker-logged estimate ${spent:.2f} reached --stop-at-usd {self.stop_at_usd:.2f}")
                break
            out.append(self.render_one(stage, item, f"{base_id}-r{k}", {**item["request"], "seed": seed},
                                       {"regeneratedFrom": iid, "regenNote": note}))
        return out

    # ---------- review
    def review(self) -> Path:
        path = self.dir / "review.csv"
        old = {}
        if path.exists():
            with path.open(encoding="utf-8") as f:
                old = {r["id"]: r for r in csv.DictReader(f)}
        rows = []
        for p in sorted((self.dir / "items").glob("*.json")):
            rec = json.loads(p.read_text(encoding="utf-8"))
            prev = old.get(rec["id"], {})
            rows.append({
                "id": rec["id"], "stage": rec["stage"], "kind": rec["kind"], "target": json.dumps(rec["target"]), "take": rec["take"],
                "seed": rec["request"]["seed"], "score": rec.get("score", ""),
                "decision": prev.get("decision") or ("" if rec["ok"] else "failed"), "notes": prev.get("notes") or rec.get("error", ""),
            })
        with path.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=REVIEW_COLS)
            w.writeheader()
            w.writerows(rows)
        return path

    def decisions(self) -> dict[str, dict]:
        path = self.dir / "review.csv"
        if not path.exists():
            return {}
        with path.open(encoding="utf-8") as f:
            return {r["id"]: r for r in csv.DictReader(f)}

    def set_conditioning(self, char_id: str, url: str, box: list[float]) -> dict:
        """Record a derived conditioning image (crop of the approved anchor) for IP-Adapter."""
        anchors = self.anchors
        if char_id not in anchors:
            raise SystemExit(f"{char_id} has no approved anchor")
        anchors[char_id].update(conditioningUrl=url, conditioningBox=box)
        (self.dir / "anchors.json").write_text(json.dumps(anchors, indent=2), encoding="utf-8")
        self._log({"event": "conditioning-set", "characterId": char_id, "url": url, "box": box})
        return anchors[char_id]

    def set_anchor(self, char_id: str, item_id: str, reviewer: str) -> dict:
        rec = self.item_state(item_id)
        if not rec or not rec.get("ok"):
            raise SystemExit(f"{item_id} has no successful render")
        if rec["kind"] != "anchor-candidate":
            raise SystemExit(f"{item_id} is a {rec['kind']}, not an anchor candidate")
        anchors = self.anchors
        anchors[char_id] = {"url": rec["asset"]["url"], "item": item_id, "approvedBy": reviewer,
                            "approvedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "seed": rec["request"]["seed"]}
        (self.dir / "anchors.json").write_text(json.dumps(anchors, indent=2), encoding="utf-8")
        self._log({"event": "anchor-approved", "characterId": char_id, **anchors[char_id]})
        return anchors[char_id]

    # ---------- scoring
    def score(self) -> int:
        """OpenCLIP (or mock) similarity proxy of every rendered character image vs its approved anchor."""
        n = 0
        anchors = self.anchors
        by_char: dict[str, list[dict]] = {}
        for p in sorted((self.dir / "items").glob("*.json")):
            rec = json.loads(p.read_text(encoding="utf-8"))
            url = rec.get("request", {}).get("ipAdapterImageUrl")
            char = next((c for c, a in anchors.items() if a["url"] == url), None) if url else rec["target"].get("characterId")
            if rec.get("ok") and char in anchors and rec["id"] != anchors[char]["item"]:
                by_char.setdefault(char, []).append(rec)
        for char, recs in by_char.items():
            for i in range(0, len(recs), 16):
                chunk = recs[i:i + 16]
                r = self.client.post(f"{self.base}/v1/consistency/score", json={"anchorUrl": anchors[char]["url"], "candidateUrls": [x["asset"]["url"] for x in chunk]}, headers=self.h)
                if r.status_code != 200:
                    print(f"score failed for {char}: HTTP {r.status_code}")
                    continue
                js = r.json()
                for rec, s in zip(chunk, js["scores"]):
                    rec["score"], rec["scoreMethod"], rec["scoredAgainst"] = s, js["method"], char
                    (self.dir / "items" / f"{rec['id']}.json").write_text(json.dumps(rec, indent=2), encoding="utf-8")
                    n += 1
        return n

    # ---------- evidence + benchmark
    def evidence(self) -> dict:
        cap = self.capabilities()
        ev = self.client.get(f"{self.base}/v1/evidence", headers=self.h).json()
        (self.dir / "evidence.json").write_text(json.dumps(ev, indent=2), encoding="utf-8")
        (self.dir / "capabilities.json").write_text(json.dumps(cap, indent=2), encoding="utf-8")
        gpu_jobs = [e for e in ev if e.get("gpu")]
        inference = [e for e in gpu_jobs if e["kind"] != "warmup"]
        summary = {
            "gpu": cap.get("gpu"), "jobs": len(ev), "gpuJobs": len(gpu_jobs),
            "inferenceSeconds": round(sum(e["seconds"] for e in inference), 1),
            "warmupSeconds": round(sum(e["seconds"] for e in gpu_jobs if e["kind"] == "warmup"), 1),
            "failed": sum(1 for e in ev if not e["ok"]),
            "estCostUsd": round(sum(e["estCostUsd"] for e in ev), 4),
            "peakVramMb": max((e.get("vramPeakMb") or 0 for e in ev), default=0) or None,
            "first": min((e["startedAt"] for e in ev), default=None), "last": max((e["startedAt"] for e in ev), default=None),
            "note": "estCostUsd is the worker's estimate (seconds × entered $/h). The Vast billing page is the source of truth.",
        }
        (self.dir / "evidence_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        return summary

    def benchmark(self) -> dict:
        from benchmark_consistency import run_benchmark

        cfg = dict(self.plan["benchmark"])
        cfg["anchorUrl"] = self.resolve({"ipAdapterImageUrl": cfg["anchorUrl"]})["ipAdapterImageUrl"]
        return run_benchmark(cfg, self.client, self.base, self.h.get("Authorization", "").removeprefix("Bearer "), self.dir / "benchmark")

    def status(self) -> dict:
        items = self.all_items()
        done = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in (self.dir / "items").glob("*.json")}
        dec = self.decisions()
        per = {}
        for s in self.plan["stages"]:
            ids = [i["id"] for i in s["items"]]
            per[s["id"]] = {"planned": len(ids), "rendered": sum(1 for i in ids if done.get(i, {}).get("ok")),
                            "failed": sum(1 for i in ids if i in done and not done[i].get("ok")),
                            "accepted": sum(1 for d in dec.values() if d["stage"] == s["id"] and d["decision"] == "accepted")}
        return {"stages": per, "regenerations": sum(1 for k in done if re.search(r"-r\d+$", k)), "anchors": self.anchors, "unknownItems": [k for k in done if re.sub(r"-r\d+$", "", k) not in items]}


def contact_sheet(run: Run, stage: Optional[str]) -> Path:
    from PIL import Image, ImageDraw

    cell, cap = 256, 46
    recs = [json.loads(p.read_text(encoding="utf-8")) for p in sorted((run.dir / "items").glob("*.json"))]
    recs = [r for r in recs if stage is None or r["stage"] == stage]
    dec = run.decisions()
    cols = 4
    rows = max(1, (len(recs) + cols - 1) // cols)
    sheet = Image.new("RGB", (cols * (cell + 10) + 10, 40 + rows * (cell + cap + 10)), (244, 239, 230))
    d = ImageDraw.Draw(sheet)
    d.text((10, 10), f"CINEINK production - stage {stage or 'all'} - similarity is a proxy, not identity", fill=(19, 19, 17))
    colors = {"accepted": (88, 160, 96), "rejected": (190, 70, 60), "failed": (70, 70, 70)}
    for k, r in enumerate(recs):
        x, y = 10 + (k % cols) * (cell + 10), 40 + (k // cols) * (cell + cap + 10)
        p = run.dir / r["file"] if r.get("file") else None
        if p and p.exists():
            im = Image.open(p).convert("RGB")
            im.thumbnail((cell, cell))
            sheet.paste(im, (x + (cell - im.width) // 2, y + (cell - im.height) // 2))
        decision = (dec.get(r["id"], {}).get("decision") or ("failed" if not r.get("ok") else "")).lower()
        d.rectangle([x - 3, y - 3, x + cell + 2, y + cell + 2], outline=colors.get(decision, (150, 150, 150)), width=4)
        sc = f"sim {r['score']:.3f}" if isinstance(r.get("score"), (int, float)) else ""
        d.text((x, y + cell + 4), f"{r['id'][:40]}\nseed {r['request']['seed']} {r.get('latencyS', '')}s {sc}\n{decision or 'unreviewed'}", fill=(19, 19, 17))
    out = run.dir / f"sheet_{stage or 'all'}.png"
    sheet.save(out)
    return out


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["status", "render", "review", "anchor", "score", "regen", "sheet", "benchmark", "evidence"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--run", type=Path, default=ROOT / "production" / "run")
    ap.add_argument("--plan", type=Path, default=ROOT / "production" / "flagship.plan.json")
    ap.add_argument("--url", default=os.environ.get("CINEINK_URL", "http://localhost:8000"))
    ap.add_argument("--token", default=os.environ.get("CINEINK_WORKER_TOKEN", ""))
    ap.add_argument("--stage")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--max-images", type=int)
    ap.add_argument("--stop-at-usd", type=float, default=3.5)
    ap.add_argument("--ip-scale-cap", type=float, default=None, help="cap IP-Adapter scale for conditioned renders")
    ap.add_argument("--reviewer", default=os.environ.get("CINEINK_REVIEWER", "operator"))
    ap.add_argument("--note", default="")
    a = ap.parse_args(argv)
    import httpx

    with httpx.Client(timeout=900) as client:
        run = Run(a.run, a.plan, client, a.url, a.token, a.stop_at_usd, ip_scale_cap=a.ip_scale_cap)
        if a.command == "status":
            print(json.dumps(run.status(), indent=2))
        elif a.command == "render":
            if not a.stage:
                raise SystemExit("--stage required")
            recs = run.render_stage(a.stage, a.force, a.max_images, set(a.args) or None)
            run.review()
            print(f"stage {a.stage}: {sum(r['ok'] for r in recs)} ok, {sum(not r['ok'] for r in recs)} failed · review {run.dir / 'review.csv'}")
        elif a.command == "review":
            print(run.review())
        elif a.command == "anchor":
            for pair in a.args:
                char, item = pair.split("=", 1)
                print(char, run.set_anchor(char, item, a.reviewer))
        elif a.command == "score":
            print(f"scored {run.score()} images"); run.review()
        elif a.command == "regen":
            recs = run.regen(a.args, a.note)
            run.review()
            print(f"regenerated {sum(r['ok'] for r in recs)}/{len(recs)}")
        elif a.command == "sheet":
            print(contact_sheet(run, a.stage))
        elif a.command == "benchmark":
            res = run.benchmark()
            print(res["label"], json.dumps(res["summary"], indent=2))
        elif a.command == "evidence":
            print(json.dumps(run.evidence(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
