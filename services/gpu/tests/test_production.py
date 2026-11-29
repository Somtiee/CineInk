"""Prompt 7 production pipeline, end to end against the mock worker (no GPU, no spend)."""
import csv
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.providers import mock
from app.registry import Registry

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from ingest import ingest, verify  # noqa: E402
from produce import Run, contact_sheet  # noqa: E402

TOKEN = "test-token-0123456789"
PLAN = ROOT / "production" / "flagship.plan.json"


def small_plan(tmp_path: Path) -> Path:
    """The real generated plan, shrunk to 2 items per stage and 256px so the test is fast."""
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    for s in plan["stages"]:
        s["items"] = s["items"][:2]
        for i in s["items"]:
            i["request"].update(width=256, height=256, steps=4)
    plan["benchmark"]["seeds"] = [1]
    plan["benchmark"]["settings"].update(width=256, height=256, steps=4)
    p = tmp_path / "plan.json"
    p.write_text(json.dumps(plan), encoding="utf-8")
    return p


def worker(tmp_path, **kw):
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path / "w", **kw)
    reg = Registry(story=mock.MockStory(), image=mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    return TestClient(create_app(s, reg))


def set_decisions(run_dir: Path, decide: dict[str, str]):
    path = run_dir / "review.csv"
    rows = list(csv.DictReader(path.open(encoding="utf-8")))
    for r in rows:
        if r["id"] in decide:
            r["decision"] = decide[r["id"]]
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


def test_generated_plan_is_valid_against_worker_schema():
    from app.schemas import RenderRequest

    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    assert plan["format"] == "cineink-production-plan@1" and plan["production"] == "The Last Lighthouse"
    for s in plan["stages"]:
        for i in s["items"]:
            RenderRequest.model_validate(i["request"])  # placeholders are plain strings until resolved
    assert {c["id"] for c in plan["characters"]} == {"char-nell", "char-perch"}


def test_stage_workflow_anchor_gate_regen_score_ingest(tmp_path):
    c = worker(tmp_path)
    run = Run(tmp_path / "run", small_plan(tmp_path), c, "", TOKEN)

    with pytest.raises(SystemExit, match="needs approved anchors"):
        run.render_stage("B")
    recs = run.render_stage("A")
    assert len(recs) == 2 and all(r["ok"] for r in recs)
    assert run.render_stage("A") == []  # resumable: done items are skipped
    run.review()

    with pytest.raises(SystemExit, match="no successful render"):
        run.set_anchor("char-nell", "sheet-char-nell-t1", "Reviewer")  # not rendered in the shrunken plan
    a = run.set_anchor("char-nell", "anchor-char-nell-t1", "Reviewer")
    run.set_anchor("char-perch", "anchor-char-nell-t2", "Reviewer")  # test shortcut: any candidate
    assert a["url"].startswith("/assets/")

    recs_b = run.render_stage("B")
    assert recs_b and all(r["request"]["ipAdapterImageUrl"].startswith("/assets/") for r in recs_b)
    assert all("{{" not in json.dumps(r["request"]) for r in recs_b)

    with pytest.raises(SystemExit, match="not an anchor candidate"):
        run.set_anchor("char-nell", recs_b[0]["id"], "Reviewer")  # an expression sheet cannot become the anchor
    assert run.score() >= 1
    regen = run.regen([recs_b[0]["id"]], "hair drifted")
    assert regen[0]["id"].endswith("-r1") and regen[0]["request"]["seed"] != recs_b[0]["request"]["seed"]
    assert regen[0]["request"]["width"] == recs_b[0]["request"]["width"]  # otherwise identical
    run.review()
    set_decisions(run.dir, {"anchor-char-nell-t1": "accepted", recs_b[0]["id"]: "rejected", regen[0]["id"]: "accepted"})
    run.review()  # never overwrites decisions
    assert run.decisions()[regen[0]["id"]]["decision"] == "accepted"
    st = run.status()
    assert st["stages"]["A"]["rendered"] == 2 and st["regenerations"] == 1

    assert contact_sheet(run, "B").exists()
    ev = run.evidence()
    assert ev["jobs"] >= 0 and (run.dir / "evidence.json").exists()
    bench = run.benchmark()
    assert bench["mock"] and bench["anchor"]["url"] == run.anchors["char-nell"]["url"]

    web = tmp_path / "web"
    (web / "public" / "art").mkdir(parents=True)
    with pytest.raises(SystemExit, match="reviewer"):
        ingest(run.dir, web, " ", {})
    signed = ingest(run.dir, web, "Test Reviewer", {"hero": "anchor-char-nell-t1"})
    assert signed["mock"] is True and signed["counts"]["accepted"] == 2 and signed["counts"]["rejected"] == 1
    m = json.loads((web / "public" / "demo" / "manifest.json").read_text(encoding="utf-8"))["assets"]
    assert all(v["provenance"]["source"] == "mock" for v in m.values())  # mock never labelled GPU
    site = json.loads((web / "public" / "art" / "site.json").read_text(encoding="utf-8"))["slots"]["hero"]
    assert site["label"].startswith("MOCK")
    # byte-identical copies, checksums verified
    for f in signed["files"]:
        assert (web / "public" / "demo" / "flagship" / f"{f['id']}.png").read_bytes() == (run.dir / "images" / f"{f['id']}.png").read_bytes()
    sums = (run.dir / "SHA256SUMS").read_text(encoding="utf-8")
    assert len(sums.splitlines()) == 2


def test_budget_stop_and_emergency_stop_halt_rendering(tmp_path):
    class FakeGpu(mock.MockImage):
        name, model, gpu_backed = "fake", "fake-sdxl", True

    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path / "w", gpu_hourly_usd=3600.0)  # $1 per second → instant stop
    reg = Registry(story=mock.MockStory(), image=FakeGpu(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    c = TestClient(create_app(s, reg))
    run = Run(tmp_path / "run", small_plan(tmp_path), c, "", TOKEN, stop_at_usd=0.000001)
    first = run.render_stage("A")
    assert len(first) <= 1  # stops once the logged estimate reaches the stop
    c.post("/v1/admin/disable", json={"reason": "drill"}, headers={"Authorization": f"Bearer {TOKEN}"})
    run2 = Run(tmp_path / "run", small_plan(tmp_path), c, "", TOKEN, stop_at_usd=1e9)
    with pytest.raises(SystemExit, match="emergency stop"):
        run2.render_stage("A")


def test_ingest_refuses_items_without_provenance(tmp_path):
    run = tmp_path / "run"
    (run / "items").mkdir(parents=True)
    (run / "images").mkdir()
    (run / "images" / "x.png").write_bytes(b"png")
    (run / "items" / "x.json").write_text(json.dumps({"id": "x", "ok": True, "kind": "panel", "stage": "E", "target": {"kind": "panel", "panelId": "p"},
                                                      "file": "images/x.png", "request": {"seed": 1}, "asset": {"url": "/assets/x.png", "provenance": {"source": "gpu-live"}}}))
    (run / "review.csv").write_text("id,stage,kind,target,take,seed,score,decision,notes\nx,E,panel,{},1,1,,accepted,\n", encoding="utf-8")
    with pytest.raises(SystemExit, match="no worker provenance"):
        ingest(run, tmp_path / "web", "R", {})


def test_verify_detects_tampering(tmp_path):
    root = tmp_path
    f = root / "a.png"
    f.write_bytes(b"abc")
    import hashlib

    (root / "SHA256SUMS").write_text(f"{hashlib.sha256(b'abc').hexdigest()}  a.png\n", encoding="utf-8")
    assert verify(root, root) == []
    f.write_bytes(b"abd")
    assert verify(root, root) == ["a.png"]
