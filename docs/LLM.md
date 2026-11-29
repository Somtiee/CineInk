# Story Director — small instruction model

## Choice: `Qwen/Qwen2.5-1.5B-Instruct`

| Attribute | Value |
|---|---|
| Model | `Qwen/Qwen2.5-1.5B-Instruct` |
| License | Apache 2.0 (commercial use permitted) |
| Parameters | ≈ 1.54 B |
| Context | 32 k tokens native |
| Instruction tuned | yes |
| VRAM (fp16) | ≈ 3.2 GB |
| Deployment target | the single Vast.ai GPU instance used by the whole worker |

### Why this one
1. **License fits the contest.** Apache 2.0 is explicitly permissive; the showcase can ship a
   commercial demo and publish derived outputs without a per-use agreement.
2. **Reliability on structured JSON.** Qwen2.5-1.5B passes the greedy JSON-mode test
   needed by the worker on short prompts (≤ 2 k tokens in, ≤ 3.5 k tokens out). It consistently
   returns a single balanced object; failures reduce to parse errors which the worker catches
   and retries once with the error message embedded (`_STORY_RETRY_SYSTEM`).
3. **Small on-device footprint.** Fits in VRAM alongside SDXL-base + IP-Adapter + Kokoro
   on a 24 GB card (RTX 3090 / 4090 / A5000), with enough headroom to leave SDXL loaded
   for the next render step. It never has to be unloaded mid-session.
4. **No paid APIs.** Runs directly from Hugging Face weights into the worker's own PyTorch
   stack. No endpoint key, no rate limit, no per-token billing.

### Rejected alternatives
| Candidate | Reason it was rejected for this release |
|---|---|
| `meta-llama/Llama-3.2-1B-Instruct` | Llama 3 licence restricts some commercial uses and name/attribution; adds friction for the showcase. |
| `TinyLlama/TinyLlama-1.1B-Chat-v1.0` | Less reliable at long structured outputs; frequent JSON drift. |
| `microsoft/Phi-3.5-mini-instruct` | Larger footprint (3.8 B) competes with SDXL for VRAM; marginal quality uplift did not justify the trade-off. |
| OpenAI / Anthropic hosted APIs | Paid APIs. Contest rules and CINEINK constraints forbid them. |

### Hardware & cost
- 1 × RTX 3090 / 4090 / A5000 (24 GB VRAM).
- Boot cost ≈ 10 s per session (first load, cached on disk afterwards).
- Per-direction cost: ≤ 1.5 s inference → ≤ $0.0005 at a $1/h rental price.
- The small LLM is tracked in `evidence.jsonl` with provider `"llm"` just like any other GPU job.

## Prompt contract

The system prompt is a strict JSON schema (see `_STORY_SYSTEM` in
`services/gpu/app/providers/gpu.py`). Required top-level keys: `synopsis`, `logline`,
`characters`, `scenes`. Per scene: `environment`, `lighting`, `palette`, `continuity`,
`panels`. Validation runs inside `beats_to_screenplay` → `schemas.Screenplay.model_validate`.
If validation fails, the worker retries once with `_STORY_RETRY_SYSTEM`, passing the error
message. A second failure returns HTTP 422 to the client, which surfaces the error and
offers the deterministic in-browser Story Director as an explicit alternative — the demo
never silently re-labels the browser output as AI-generated.

## Failure recovery
- **Parse failure** → one retry with the error in the prompt.
- **Schema failure** → one retry with the error in the prompt.
- **Safety failure** → no retry. HTTP 422 with the reason surfaced to the client.
- **Repeated failure** → UI offers the deterministic Story Director (labelled "in browser").

## Content safeguards
- Server-side safety runs on `prompt` text (`services/gpu/app/safety.py`) before the LLM call.
- The system prompt locks the model to "all-ages" content and original characters only.
- Input text over 20 000 characters is refused at the contract layer.

## Replacement without code changes
The model id is `CINEINK_LLM_MODEL` in the worker env. Anything that implements the same
Hugging Face `AutoTokenizer` / `AutoModelForCausalLM` API will swap in — document the
replacement, the licence, and the VRAM footprint in `docs/REFERENCES.md`.
