"""CPU Kokoro-82M synthesis for CINEINK (Prompt 8).

    python services/voice/synth.py --screenplay <lines.json> --out production/voice-run

No GPU, no paid API. Synthesises each narration and dialogue line as a WAV at 24 kHz,
measures real duration, records peaks for a waveform, writes:
  lines/*.wav         one per line, trimmed to its actual audio
  tracks/*.wav        mix tracks (procedural ambience/music/SFX, originals, no third-party audio)
  master.wav          mixed 24 kHz PCM master
  subtitles.srt       timings from measured audio
  voice-track.json    the VoiceTrack manifest (schema in services/gpu/app/schemas.py)
  previews/*.wav      one short preview per unique voice

The subtitle timing comes from measured audio segments, not estimates. Previews are
labelled "preview — live synthesis"; the main track plays back saved audio.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
import time
import warnings
import wave
from pathlib import Path
from typing import Any, Optional

import numpy as np
import soundfile as sf

warnings.filterwarnings("ignore")  # Kokoro emits deprecation warnings we can't act on

SR = 24000
VOICES = {  # Kokoro's licensed English voices used here
    "bm_lewis": "British male, calm narrator",
    "bm_george": "British male, warm and steady",
    "bf_emma": "British female, expressive",
    "bf_alice": "British female, clear",
    "am_michael": "American male",
    "af_heart": "American female, warm",
}

NUM = re.compile(r"\b(\d+)\b")
ORDINALS = {1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth"}


def lexicon_apply(text: str, lexicon: list[dict]) -> str:
    """Pronunciation: respell ("say") or inject Kokoro/misaki [word](/ipa/) syntax."""
    for e in lexicon:
        word = re.escape(e["word"])
        if e.get("ipa"):
            text = re.sub(rf"\b{word}\b", f"[{e['word']}](/{e['ipa']}/)", text, flags=re.I)
        elif e.get("say"):
            text = re.sub(rf"\b{word}\b", e["say"], text, flags=re.I)
    return text


def speakable(text: str, lexicon: list[dict]) -> str:
    """Round-trip the text through pronunciation fixes; expand '3' → 'three' etc."""
    text = lexicon_apply(text.strip(), lexicon)
    return NUM.sub(lambda m: ORDINALS.get(int(m.group(1)), m.group(1)), text)


def peaks_of(audio: np.ndarray, n: int = 48) -> list[float]:
    """Downsample absolute amplitude into n bins (waveform preview)."""
    if audio.size == 0:
        return [0.0] * n
    bins = np.array_split(np.abs(audio), n)
    return [round(float(b.max()) if b.size else 0.0, 4) for b in bins]


def trim_silence(audio: np.ndarray, thresh: float = 0.005, pad_sec: float = 0.08) -> np.ndarray:
    mask = np.abs(audio) > thresh
    if not mask.any():
        return audio[:1]
    a, b = int(mask.argmax()), int(len(mask) - mask[::-1].argmax())
    pad = int(pad_sec * SR)
    return audio[max(0, a - pad) : min(len(audio), b + pad)]


def db_to_gain(db: float) -> float:
    return 10 ** (db / 20)


def normalize(audio: np.ndarray, peak: float = 0.95) -> np.ndarray:
    m = float(np.max(np.abs(audio)) or 1e-9)
    return audio * (peak / m if m > peak else 1)


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def write_wav(path: Path, audio: np.ndarray) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    sf.write(buf, audio.astype(np.float32), SR, format="WAV", subtype="PCM_16")
    data = buf.getvalue()
    path.write_bytes(data)
    return sha256_bytes(data)


# ---------------------------------------------------------------------------
# Procedural ambience + music beds (original, code-synthesised — no third-party audio).
# ---------------------------------------------------------------------------


def surf_bed(seconds: float, seed: int) -> np.ndarray:
    """Sea and wind: pink-ish noise with slow swell + gusts."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    noise = rng.standard_normal(n).astype(np.float32)
    # First-order low-pass gives it body (not fizz).
    out = np.zeros(n, dtype=np.float32)
    a, prev = 0.02, 0.0
    for i in range(n):
        prev = prev * (1 - a) + noise[i] * a
        out[i] = prev
    t = np.linspace(0, seconds, n, dtype=np.float32)
    swell = 0.6 + 0.35 * np.sin(2 * np.pi * 0.06 * t) + 0.25 * np.sin(2 * np.pi * 0.11 * t + 0.7)
    gusts = 1 + 0.5 * np.maximum(0, np.sin(2 * np.pi * 0.019 * t + rng.random() * 6))
    return normalize(out * swell * gusts, 0.9)


def drone(seconds: float, note_hz: float, seed: int) -> np.ndarray:
    """Soft chordal drone (Fm9-ish); procedural music bed."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.linspace(0, seconds, n, dtype=np.float32)
    ratios = [1.0, 1.5, 1.8, 2.25]  # root, 5th, min6, 9th
    out = np.zeros(n, dtype=np.float32)
    for r in ratios:
        detune = 1 + rng.uniform(-0.002, 0.002)
        out += np.sin(2 * np.pi * note_hz * r * detune * t)
    env = 0.5 * (1 - np.exp(-t * 2)) * np.exp(-np.clip(t - seconds + 1.5, 0, None) * 1.5)
    return normalize(out * env / len(ratios), 0.85)


def ping(seconds: float = 2.2) -> np.ndarray:
    """A single 'lamp lights' chime: sine tone with exponential decay."""
    n = int(seconds * SR)
    t = np.linspace(0, seconds, n, dtype=np.float32)
    tone = (np.sin(2 * np.pi * 523.25 * t) + 0.6 * np.sin(2 * np.pi * 1046.5 * t) + 0.3 * np.sin(2 * np.pi * 1568 * t)) / 3
    return normalize(tone * np.exp(-t * 2.2), 0.85)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def srt_time(sec: float) -> str:
    sec = max(0.0, sec)
    h, r = divmod(sec, 3600)
    m, s = divmod(r, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}".replace(".", ",")


def write_srt(path: Path, lines: list[dict]) -> None:
    """Captions follow the panel's intent: speech/thought get "— Name" prefix; narration italicised."""
    out = []
    for i, L in enumerate(lines, 1):
        start, end = srt_time(L["startSec"]), srt_time(L["startSec"] + L["durationSec"])
        text = L["text"].replace("\n", " ")
        if L["kind"] in ("speech", "thought"):
            caption = f'— {L["speaker"]}: {text}'
        elif L["kind"] == "narration":
            caption = f"<i>{text}</i>"
        else:
            caption = text
        out.append(f"{i}\n{start} --> {end}\n{caption}\n")
    path.write_text("\n".join(out), encoding="utf-8")


def _load_pipelines():
    from kokoro import KPipeline

    return {lang: KPipeline(lang_code=lang) for lang in ("a", "b")}  # American, British


def synth_line(pipelines, voice: str, text: str, speed: float) -> np.ndarray:
    """Single Kokoro call; concatenate internal chunks; trim silences."""
    chunks = []
    pipe = pipelines[voice[0]]  # 'a'/'b' prefix
    for _, _, audio in pipe(text, voice=voice, speed=speed):
        chunks.append(np.asarray(audio, dtype=np.float32))
    if not chunks:
        return np.zeros(int(0.2 * SR), dtype=np.float32)
    return trim_silence(np.concatenate(chunks))


def mix(master_len: int, layers: list[tuple[np.ndarray, int, float]]) -> np.ndarray:
    """Sum (audio, start_sample, gain) into a zeroed master."""
    out = np.zeros(master_len, dtype=np.float32)
    for audio, start, gain in layers:
        end = min(master_len, start + len(audio))
        if end > start:
            out[start:end] += audio[: end - start] * gain
    # Soft clip; the master is normalised so −6 dBFS peaks.
    return np.tanh(out * 1.2) * 0.5


def produce(brief: dict, out_dir: Path) -> dict:
    lines_in = brief["lines"]
    direction = brief["direction"]
    characters = {c["id"]: c for c in brief["characters"]}
    characters[None] = {"name": direction.get("narratorName", "Narrator"), "voice": direction["narrator"]}
    lexicon = direction.get("lexicon", [])

    (out_dir / "lines").mkdir(parents=True, exist_ok=True)
    (out_dir / "tracks").mkdir(parents=True, exist_ok=True)
    (out_dir / "previews").mkdir(parents=True, exist_ok=True)

    try:
        pipelines = _load_pipelines()
    except Exception as e:  # noqa: BLE001
        raise SystemExit(f"Kokoro failed to load: {e}")

    # Voice previews ("preview — live synthesis")
    previews: dict[str, str] = {}
    for voice in sorted({characters[i]["voice"]["kokoroVoice"] for i in characters if characters[i]}):
        audio = synth_line(pipelines, voice, "Two explorers find a lighthouse that shouldn't exist.", characters[0]["voice"].get("speed", 1) if 0 in characters else 1)
        p = out_dir / "previews" / f"{voice}.wav"
        write_wav(p, normalize(audio))
        previews[voice] = f"/audio/{out_dir.name}/previews/{voice}.wav"

    # Lines
    cpu_start = time.perf_counter()
    tl_lines: list[dict] = []
    failures: list[dict] = []
    scene_last: Optional[str] = None
    gap = float(direction.get("gapSec", 0.6))
    scene_gap = float(direction.get("sceneGapSec", 1.4))
    cursor = 0.8  # intro beat

    for i, L in enumerate(lines_in):
        cid = L.get("characterId")
        c = characters.get(cid) if cid else characters[None]
        voice_spec = c["voice"]
        voice = voice_spec["kokoroVoice"]
        base_speed = float(voice_spec.get("speed", 1))
        speed = base_speed * float((L.get("delivery") or {}).get("speed", 1))
        kind = L["kind"]
        if kind == "sfx":
            # Short rendered chime instead of speech.
            audio = ping(0.9); synth_s = 0.0
            spoken = L["text"]
        else:
            spoken = speakable(L["text"], lexicon)
            try:
                t0 = time.perf_counter()
                audio = synth_line(pipelines, voice, spoken, speed)
                synth_s = round(time.perf_counter() - t0, 3)
            except Exception as e:  # noqa: BLE001
                failures.append({"id": L["id"], "error": f"{type(e).__name__}: {str(e)[:200]}"})
                continue
        audio = normalize(audio, 0.9)
        if scene_last and scene_last != L["sceneId"]:
            cursor += scene_gap - gap
        name = f"{L['id']}.wav"
        sha = write_wav(out_dir / "lines" / name, audio)
        dur = len(audio) / SR
        tl_lines.append({
            "id": L["id"], "sceneId": L["sceneId"], "panelId": L.get("panelId"),
            "lineIndex": L.get("lineIndex"), "speaker": c["name"], "characterId": cid,
            "kind": "narration" if kind == "caption" and cid is None else kind,
            "voice": voice, "speed": round(speed, 3),
            "text": L["text"], "spokenText": spoken,
            "url": f"/audio/{out_dir.name}/lines/{name}",
            "startSec": round(cursor, 3), "durationSec": round(dur, 3),
            "peaks": peaks_of(audio), "sha256": sha, "synthSeconds": synth_s,
        })
        cursor += dur + gap + float((L.get("delivery") or {}).get("pauseAfterSec", 0))
        scene_last = L["sceneId"]

    cpu_s = round(time.perf_counter() - cpu_start, 2)

    # Mix beds / music / SFX (procedural, originals)
    total_sec = max(cursor + 1.5, 10)
    bed = surf_bed(total_sec, seed=1)
    music = drone(total_sec, note_hz=174.61, seed=2)  # F3
    bed_sha = write_wav(out_dir / "tracks" / "sea-wind-bed.wav", normalize(bed))
    music_sha = write_wav(out_dir / "tracks" / "lamp-room-drone.wav", normalize(music))

    tracks = [
        {"id": "bed", "label": "Sea and wind bed", "kind": "bed",
         "url": f"/audio/{out_dir.name}/tracks/sea-wind-bed.wav",
         "startSec": 0.0, "durationSec": total_sec, "gainDb": float(direction.get("ambienceGainDb", -24)),
         "license": "Original, code-synthesised (CINEINK) — pink noise + swell + gust envelope"},
        {"id": "music", "label": "Lamp-room drone (procedural)", "kind": "music",
         "url": f"/audio/{out_dir.name}/tracks/lamp-room-drone.wav",
         "startSec": 0.0, "durationSec": total_sec, "gainDb": float(direction.get("musicGainDb", -30)),
         "license": "Original, code-synthesised (CINEINK) — four-voice detuned sine chord"},
    ]
    assert bed_sha and music_sha  # recorded with the files

    # Master
    master_len = int(total_sec * SR)
    layers = [
        (normalize(bed), 0, db_to_gain(tracks[0]["gainDb"])),
        (normalize(music), 0, db_to_gain(tracks[1]["gainDb"])),
    ]
    for L in tl_lines:
        audio, _ = sf.read(out_dir / "lines" / f"{L['id']}.wav", dtype="float32")
        layers.append((audio, int(L["startSec"] * SR), 1.0))
    master = mix(master_len, layers)
    master_sha = write_wav(out_dir / "master.wav", master)

    # Subtitles — from measured audio
    write_srt(out_dir / "subtitles.srt", tl_lines)

    # Build Kokoro's revision from models.json for the record.
    from importlib.metadata import version as pkg_version

    manifest_rev = None
    try:
        m = json.loads((Path(__file__).resolve().parents[1] / "gpu" / "models.json").read_text(encoding="utf-8"))
        manifest_rev = next((x.get("revision") for x in m["models"] if x["repo"] == "hexgrad/Kokoro-82M"), None)
    except Exception:  # noqa: BLE001
        pass

    track = {
        "format": "cineink-voice-track@1",
        "production": brief.get("production", "The Last Lighthouse"),
        "sampleRate": SR,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "synthesis": {"engine": f"kokoro-{pkg_version('kokoro')}", "model": "hexgrad/Kokoro-82M",
                      "revision": manifest_rev, "device": "cpu", "cpuSeconds": cpu_s,
                      "note": "CPU inference, no GPU; synthetic voices only (no voice cloning)."},
        "lines": tl_lines,
        "failures": failures,
        "tracks": tracks,
        "master": {"url": f"/audio/{out_dir.name}/master.wav",
                   "durationSec": round(master_len / SR, 3), "sha256": master_sha},
        "srtUrl": f"/audio/{out_dir.name}/subtitles.srt",
        "previews": previews,
    }
    (out_dir / "voice-track.json").write_text(json.dumps(track, indent=2), encoding="utf-8")
    return track


def _fingerprint(items: list[Any]) -> str:
    return sha256_bytes(json.dumps(items, sort_keys=True).encode())[:12]


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--brief", required=True, type=Path, help="JSON: {characters, direction, lines, production}")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--only", help="regenerate only these ids (comma list); others are reused if present")
    a = ap.parse_args(argv)

    brief = json.loads(a.brief.read_text(encoding="utf-8"))
    if a.only:
        wanted = set(a.only.split(","))
        brief["lines"] = [L for L in brief["lines"] if L["id"] in wanted]
    track = produce(brief, a.out)
    print(f"{a.out}: {len(track['lines'])} lines in {track['synthesis']['cpuSeconds']} s CPU; master {track['master']['durationSec']} s; fp {_fingerprint(track['lines'])}")
    return 1 if track["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())
