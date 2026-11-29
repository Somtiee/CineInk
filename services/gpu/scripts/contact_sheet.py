"""Contact sheet for a benchmark run: baseline vs reference-conditioned, side by side.

    python scripts/contact_sheet.py bench-out            # -> bench-out/contact_sheet.png
    python scripts/contact_sheet.py bench-out --review-only accepted

Rows are (prompt, seed); columns are the anchor, the text-only baseline and the
reference-conditioned image. Each cell is captioned with seed, similarity proxy,
latency and the human decision from review.csv (accepted = green frame, rejected =
red frame, unreviewed = grey, failed = hatched). Also writes review_summary.json with
accepted/rejected counts per condition — these come only from review.csv.
"""
from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw

CELL = 256
CAP = 54
PAD = 12
COLORS = {"accepted": (88, 160, 96), "rejected": (190, 70, 60), "": (110, 110, 110), "failed": (70, 70, 70)}
INK, PAPER = (19, 19, 17), (244, 239, 230)


def read_review(path: Path) -> dict[str, dict]:
    if not path.exists():
        return {}
    with path.open(encoding="utf-8") as f:
        return {r["id"]: r for r in csv.DictReader(f)}


def _decision(review: dict, row: dict) -> str:
    if not row["ok"]:
        return "failed"
    d = (review.get(row["id"], {}).get("decision") or "").strip().lower()
    return d if d in ("accepted", "rejected") else ""


def _thumb(path: Optional[Path]) -> Image.Image:
    if path is None or not path.exists():
        img = Image.new("RGB", (CELL, CELL), (60, 60, 60))
        d = ImageDraw.Draw(img)
        for k in range(-CELL, CELL, 16):
            d.line([(k, 0), (k + CELL, CELL)], fill=(85, 85, 85), width=3)
        return img
    img = Image.open(path).convert("RGB")
    img.thumbnail((CELL, CELL))
    canvas = Image.new("RGB", (CELL, CELL), INK)
    canvas.paste(img, ((CELL - img.width) // 2, (CELL - img.height) // 2))
    return canvas


def build_sheet(run_dir: Path, only: Optional[str] = None) -> tuple[Path, dict]:
    res = json.loads((run_dir / "results.json").read_text(encoding="utf-8"))
    review = read_review(run_dir / "review.csv")
    rows = res["rows"]
    keys = sorted({(r["prompt_id"], r["seed"]) for r in rows}, key=lambda k: (k[0], k[1]))
    by = {(r["prompt_id"], r["seed"], r["condition"]): r for r in rows}
    if only:
        keys = [k for k in keys if any(_decision(review, by[(k[0], k[1], c)]) == only for c in ("baseline", "reference") if (k[0], k[1], c) in by)]

    cols = ["anchor", "baseline", "reference"]
    header = 70
    W = PAD + len(cols) * (CELL + PAD)
    H = header + max(1, len(keys)) * (CELL + CAP + PAD) + PAD
    sheet = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(sheet)
    # PIL's built-in font is ASCII-only; normalise dashes so labels never render as boxes.
    label = res["label"].replace("—", "-").replace("–", "-").encode("ascii", "replace").decode()
    d.text((PAD, 10), f"CINEINK consistency benchmark - {label}", fill=(190, 70, 60) if res.get("mock") else INK)
    d.text((PAD, 26), f"matched: {res['matched'].get('width')}x{res['matched'].get('height')}, steps {res['matched'].get('steps')}, "
                      f"cfg {res['matched'].get('guidance')}, ip scale {res['ipAdapterScale']}", fill=INK)
    d.text((PAD, 42), "Scores are a similarity proxy - not proof of identity. Frames: green accepted, red rejected, grey unreviewed.", fill=INK)
    for i, c in enumerate(cols):
        d.text((PAD + i * (CELL + PAD), 56), c.upper(), fill=INK)

    anchor_file = res.get("anchor", {}).get("file")
    anchor = _thumb(run_dir / anchor_file if anchor_file else None)
    counts: dict[str, Counter] = {"baseline": Counter(), "reference": Counter()}
    for r in rows:
        counts[r["condition"]][_decision(review, r) or "unreviewed"] += 1

    for j, (pid, seed) in enumerate(keys):
        y = header + j * (CELL + CAP + PAD)
        sheet.paste(anchor, (PAD, y))
        d.text((PAD, y + CELL + 4), f"{pid}\nseed {seed}", fill=INK)
        for i, cond in enumerate(("baseline", "reference"), start=1):
            x = PAD + i * (CELL + PAD)
            r = by.get((pid, seed, cond))
            if r is None:
                continue
            sheet.paste(_thumb(run_dir / r["file"] if r.get("file") else None), (x, y))
            dec = _decision(review, r)
            d.rectangle([x - 3, y - 3, x + CELL + 2, y + CELL + 2], outline=COLORS[dec], width=5)
            score = "n/a" if r.get("score") is None else f"{r['score']:.3f} ({r.get('score_method')})"
            lat = "n/a" if r.get("latency_s") is None else f"{r['latency_s']:.2f}s"
            note = (review.get(r["id"], {}).get("notes") or r.get("error") or "")[:38]
            d.text((x, y + CELL + 4), f"sim {score}  {lat}\n{dec or 'unreviewed'}  {note}", fill=INK)

    out = run_dir / "contact_sheet.png"
    sheet.save(out, "PNG")
    summary = {"label": res["label"], "source": "review.csv", "counts": {k: dict(v) for k, v in counts.items()}}
    (run_dir / "review_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return out, summary


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("run_dir", type=Path)
    ap.add_argument("--review-only", choices=["accepted", "rejected"], default=None)
    a = ap.parse_args()
    out, summary = build_sheet(a.run_dir, a.review_only)
    print(f"{out}  ·  {summary['counts']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
