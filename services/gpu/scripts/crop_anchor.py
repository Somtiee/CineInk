"""Write a head-and-shoulders crop of an approved anchor into the worker asset store and record it.

    python scripts/crop_anchor.py char-nell 0.22,0,0.78,0.40

The crop is a derived conditioning image (IP-Adapter input), not new art: it is cut from the
approved anchor's pixels, and anchors.json records its box. Run on the worker host.
"""
import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

char, box = sys.argv[1], [float(v) for v in sys.argv[2].split(",")]
run = ROOT / "production" / "run"
anchors = json.loads((run / "anchors.json").read_text(encoding="utf-8"))
src = ROOT / "data" / "assets" / anchors[char]["url"].removeprefix("/assets/")
im = Image.open(src).convert("RGB")
W, H = im.size
crop = im.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))
name = f"cond-{char}.png"
crop.save(ROOT / "data" / "assets" / name)
anchors[char].update(conditioningUrl=f"/assets/{name}", conditioningBox=box)
(run / "anchors.json").write_text(json.dumps(anchors, indent=2), encoding="utf-8")
with (run / "log.jsonl").open("a", encoding="utf-8") as f:
    f.write(json.dumps({"event": "conditioning-set", "characterId": char, "url": f"/assets/{name}", "box": box, "size": crop.size}) + "\n")
print(char, f"/assets/{name}", crop.size)
