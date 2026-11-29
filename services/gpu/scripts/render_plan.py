"""Replay a Cineink render plan against a worker (local mock or the Vast GPU).

    python scripts/render_plan.py --plan plan.json --url http://localhost:8000 \
        --token "$CINEINK_WORKER_TOKEN" --out ./out

The plan comes from the web app (Art Director -> "Export render plan"). Every
request carries its seed, sampler, sizes and prompt hash, so re-running a plan on
the same weights reproduces the same images. Output: one PNG per item plus
manifest.json mapping panel id -> AssetRef (provenance from the worker).

This script never rents, starts or pays for GPUs; point it at a worker that the
supervising adult has already started.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Protocol

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.schemas import AssetRef, RenderPlan  # noqa: E402


class HttpClient(Protocol):
    def post(self, url: str, **kw): ...
    def get(self, url: str, **kw): ...


def run_plan(plan: RenderPlan, client: HttpClient, base_url: str, token: str, out_dir: Path) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    manifest: dict[str, dict] = {}
    failures: list[dict] = []
    for i, item in enumerate(plan.items):
        key = item.target.panel_id if item.target.kind == "panel" else f"ref:{item.target.character_id}:{item.target.ref_kind}:{item.target.label}"
        r = client.post(f"{base_url}/v1/images/render", json=item.request.dump(), headers=headers)
        if r.status_code != 200:
            failures.append({"key": key, "status": r.status_code, "body": r.text[:300]})
            continue
        asset = AssetRef.model_validate(r.json())
        img = client.get(f"{base_url}{asset.url}", headers=headers)
        name = f"{i:03d}-{key.replace(':', '_')}.png"
        (out_dir / name).write_bytes(img.content)
        entry = asset.dump()
        # Once copied into the web app these are replays, so label them honestly.
        if entry["provenance"]["source"] == "gpu-live":
            entry["provenance"]["source"] = "gpu-cached"
        manifest[key] = {**entry, "url": f"/demo/{name}", "settings": item.settings.dump()}
    result = {"assets": manifest, "failures": failures, "compilerVersion": plan.compiler_version, "styleId": plan.style_id}
    (out_dir / "manifest.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--plan", required=True, type=Path)
    ap.add_argument("--url", default="http://localhost:8000")
    ap.add_argument("--token", default="")
    ap.add_argument("--out", type=Path, default=Path("render-out"))
    a = ap.parse_args()
    import httpx

    plan = RenderPlan.model_validate_json(a.plan.read_text(encoding="utf-8"))
    with httpx.Client(timeout=600) as client:
        res = run_plan(plan, client, a.url.rstrip("/"), a.token, a.out)
    print(f"rendered {len(res['assets'])}/{len(plan.items)} · failures {len(res['failures'])} · manifest {a.out / 'manifest.json'}")
    return 0 if not res["failures"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
