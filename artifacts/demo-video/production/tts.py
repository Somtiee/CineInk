"""Generate narration lines with Kokoro-82M on CPU. Writes audio/<id>.wav (24 kHz mono) + audio/lines.json."""
import json, sys, time
from pathlib import Path
import numpy as np
import soundfile as sf

HERE = Path(__file__).parent
SR = 24000
spec = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
out = HERE / "audio"; out.mkdir(exist_ok=True)
only = set(sys.argv[1:])

from kokoro import KPipeline
pipe = KPipeline(lang_code=spec["voice"][0])


def trim(a, thr=0.01, pad=0.04):
    idx = np.where(np.abs(a) > thr)[0]
    if len(idx) == 0:
        return a
    s = max(0, idx[0] - int(pad * SR)); e = min(len(a), idx[-1] + int(pad * SR * 2))
    return a[s:e]

meta = json.loads((out / "lines.json").read_text()) if (out / "lines.json").exists() else {}
t0 = time.time()
for L in spec["lines"]:
    if only and L["id"] not in only:
        continue
    t = time.time()
    chunks = [np.asarray(a, dtype=np.float32) for _, _, a in pipe(L["say"], voice=spec["voice"], speed=L.get("speed", spec["speed"]))]
    a = trim(np.concatenate(chunks))
    sf.write(out / f"{L['id']}.wav", a, SR, subtype="PCM_16")
    meta[L["id"]] = {"dur": round(len(a) / SR, 3), "cpu_s": round(time.time() - t, 2), "peak": float(np.abs(a).max())}
    print(L["id"], meta[L["id"]], flush=True)
(out / "lines.json").write_text(json.dumps(meta, indent=1))
print("total cpu s", round(time.time() - t0, 1))
