// Cineink: Kokoro-82M text-to-speech running on the visitor's own device (Prompt 9b).
// Module worker around kokoro-js 1.2.1 (Apache-2.0, vendored unmodified next to this file).
// The ONNX model (onnx-community/Kokoro-82M-v1.0-ONNX, q8, about 92 MB) is downloaded from
// Hugging Face on first use and cached by the browser. Synthetic voices only; no cloning.
import { KokoroTTS } from "./kokoro.web.js";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
let ttsPromise = null;

function load() {
  ttsPromise ??= KokoroTTS.from_pretrained(MODEL, {
    dtype: "q8",
    device: "wasm",
    progress_callback: (p) => {
      if (p.status === "progress" && typeof p.loaded === "number") {
        self.postMessage({ type: "progress", file: p.file, loaded: p.loaded, total: p.total || 0 });
      }
    },
  });
  return ttsPromise;
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === "load") {
      const tts = await load();
      self.postMessage({ type: "ready", model: MODEL, dtype: "q8", device: "wasm", voices: Object.keys(tts.voices) });
    } else if (msg.type === "generate") {
      const tts = await load();
      const t0 = performance.now();
      const out = await tts.generate(msg.text, { voice: msg.voice, speed: msg.speed });
      const audio = out.audio;
      self.postMessage({ type: "audio", id: msg.id, audio, sampleRate: out.sampling_rate, synthSeconds: (performance.now() - t0) / 1000 }, [audio.buffer]);
    }
  } catch (e) {
    self.postMessage({ type: "error", id: msg.id ?? null, message: String((e && e.message) || e) });
  }
};
