"""Ingest ACCEPTED production renders into the web app, with checksums and a signed manifest.

    python scripts/ingest.py --run production/run --reviewer "Full Name" \
        --slot hero=env-<scene>-t1 --slot cover=cover-t2

Only rows marked `accepted` in review.csv are copied. Images are copied byte-for-byte
(original resolution, no re-encoding) to apps/web/public/demo/flagship/, then re-read and
verified against their SHA-256. Writes:
  apps/web/public/demo/manifest.json   panel id / ref key -> AssetRef (source "gpu-cached",
                                       real GPU, seconds, cost, seed, job id)
  apps/web/public/demo/evidence.json   the worker's evidence log (GPU jobs)
  apps/web/public/art/site.json        landing/gallery slots -> accepted art (via --slot)
  <run>/asset-manifest.json            every file + sha256 + size + review decision + sign-off
  <run>/SHA256SUMS                     sha256sum -c compatible
The UI labels every one of these "Pre-rendered on Vast.ai — cached". Never fabricates
provenance: entries without worker provenance are refused.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT.parents[1] / "apps" / "web"


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def manifest_key(rec: dict) -> Optional[str]:
    t, k = rec["target"], rec["kind"]
    if t.get("kind") == "panel":
        return t["panelId"]
    if t.get("kind") == "webtoon":
        return f"webtoon:{t['panelId']}"
    if k in ("expression", "pose"):
        return f"ref:{t['characterId']}:{k}:{t['label']}"
    if k == "anchor-candidate":
        return f"ref:{t['characterId']}:pose:standing relaxed, front view"
    if k == "character-sheet":
        return f"ref:{t['characterId']}:turnaround:front / three-quarter / back"
    if k == "environment":
        return f"env:{t['sceneId']}"
    if k == "cover":
        return "cover:front"
    if k == "style-example":
        return f"style:{t['styleId']}"
    return None


def ingest(run: Path, web: Path, reviewer: str, slots: dict[str, str], dry: bool = False) -> dict:
    if not reviewer.strip():
        raise SystemExit("--reviewer is required: the manifest records who signed off")
    with (run / "review.csv").open(encoding="utf-8") as f:
        decisions = {r["id"]: r for r in csv.DictReader(f)}
    accepted = [i for i, r in decisions.items() if r["decision"].strip().lower() == "accepted"]
    if not accepted:
        raise SystemExit("no accepted rows in review.csv — review first")
    dest = web / "public" / "demo" / "flagship"
    dest.mkdir(parents=True, exist_ok=True)

    assets: dict[str, dict] = {}
    files: list[dict] = []
    chosen: dict[str, str] = {}  # manifest key -> item id (one accepted take per key; later regen wins)
    for iid in sorted(accepted):
        rec = json.loads((run / "items" / f"{iid}.json").read_text(encoding="utf-8"))
        prov = (rec.get("asset") or {}).get("provenance")
        if not rec.get("ok") or not prov or not prov.get("jobId"):
            raise SystemExit(f"{iid}: accepted but has no worker provenance — refusing")
        src = run / rec["file"]
        digest = sha256(src)
        target = dest / f"{iid}.png"
        if not dry:
            shutil.copyfile(src, target)
            if sha256(target) != digest:
                raise SystemExit(f"checksum mismatch after copy: {iid}")
        source = "mock" if prov["source"] == "mock" else "gpu-cached"
        asset = {**rec["asset"], "url": f"/demo/flagship/{iid}.png", "provenance": {**prov, "source": source}}
        key = manifest_key(rec)
        if key:
            if key not in chosen or "-r" in iid:
                chosen[key] = iid
                assets[key] = asset
        files.append({"id": iid, "file": f"apps/web/public/demo/flagship/{iid}.png", "sha256": digest, "bytes": src.stat().st_size,
                      "width": rec["asset"].get("width"), "height": rec["asset"].get("height"), "kind": rec["kind"], "stage": rec["stage"],
                      "seed": rec["request"]["seed"], "jobId": prov.get("jobId"), "gpu": prov.get("gpu"), "model": prov.get("model"),
                      "score": rec.get("score"), "notes": decisions[iid].get("notes", ""), "regeneratedFrom": rec.get("regeneratedFrom")})

    mock = any(f["gpu"] is None for f in files)
    site = {}
    for slot, iid in slots.items():
        f = next((x for x in files if x["id"] == iid), None)
        if not f:
            raise SystemExit(f"--slot {slot}={iid}: not an accepted item")
        alt = {"cover": "The Last Lighthouse cover: two explorers below a black lighthouse as its beam returns",
               "environment": "The Last Lighthouse environment illustration"}.get(f["kind"], f"The Last Lighthouse: {f['kind']} {iid}")
        site[slot] = {"file": f"/demo/flagship/{iid}.png", "width": f["width"], "height": f["height"], "itemId": iid,
                      "alt": alt, "production": "The Last Lighthouse",
                      "label": "Pre-rendered on Vast.ai — cached" if not mock else "MOCK render — not real GPU art",
                      "gpu": f["gpu"], "model": f["model"], "jobId": f["jobId"]}

    signed = {
        "format": "cineink-asset-manifest@1", "production": "The Last Lighthouse",
        "signedOffBy": reviewer, "signedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "mock": mock, "anchors": json.loads((run / "anchors.json").read_text(encoding="utf-8")) if (run / "anchors.json").exists() else {},
        "counts": {"accepted": len(files), "rejected": sum(1 for r in decisions.values() if r["decision"].lower() == "rejected"),
                   "failed": sum(1 for r in decisions.values() if r["decision"].lower() == "failed"), "reviewed": len(decisions)},
        "files": files,
    }
    if not dry:
        (run / "asset-manifest.json").write_text(json.dumps(signed, indent=2), encoding="utf-8")
        (run / "SHA256SUMS").write_text("".join(f"{f['sha256']}  {f['file']}\n" for f in files), encoding="utf-8")
        (web / "public" / "demo" / "manifest.json").write_text(json.dumps({"assets": assets}, indent=2) + "\n", encoding="utf-8")
        ev = run / "evidence.json"
        if ev.exists():
            (web / "public" / "demo" / "evidence.json").write_text(ev.read_text(encoding="utf-8"), encoding="utf-8")
        if site:
            (web / "public" / "art" / "site.json").write_text(json.dumps({"slots": site}, indent=2) + "\n", encoding="utf-8")
    return signed


def verify(run: Path, root: Path) -> list[str]:
    """Re-hash every file in SHA256SUMS; returns mismatches/missing (empty = verified)."""
    bad = []
    for line in (run / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        digest, rel = line.split("  ", 1)
        p = root / rel
        if not p.exists() or sha256(p) != digest:
            bad.append(rel)
    return bad


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--run", type=Path, default=ROOT / "production" / "run")
    ap.add_argument("--web", type=Path, default=WEB)
    ap.add_argument("--reviewer", required=True)
    ap.add_argument("--slot", action="append", default=[], help="site slot=item id (hero, cover, gallery-1…)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--verify", action="store_true", help="only re-check SHA256SUMS")
    a = ap.parse_args(argv)
    if a.verify:
        bad = verify(a.run, ROOT.parents[1])
        print("verified" if not bad else f"MISMATCH: {bad}")
        return 1 if bad else 0
    res = ingest(a.run, a.web, a.reviewer, dict(s.split("=", 1) for s in a.slot), a.dry_run)
    print(json.dumps(res["counts"]), "mock" if res["mock"] else "gpu", "dry-run" if a.dry_run else "written")
    return 0


if __name__ == "__main__":
    sys.exit(main())
