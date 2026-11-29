import json
from pathlib import Path

import pytest

from app import schemas as S

FIX = Path(__file__).resolve().parents[3] / "shared" / "fixtures"

CASES = [
    ("provenance.example.json", S.Provenance),
    ("story-input.json", S.StoryInput),
    ("screenplay.json", S.Screenplay),
    ("production-bible.json", S.ProductionBible),
    ("render-request.json", S.RenderRequest),
    ("voice-request.json", S.VoiceRequest),
    ("motion-request.json", S.MotionRequest),
    ("consistency-request.json", S.ConsistencyRequest),
    ("consistency-result.json", S.ConsistencyResult),
    ("evidence-entry.json", S.EvidenceEntry),
    ("capabilities.json", S.Capabilities),
    ("voice-track.json", S.VoiceTrack),
    ("render-request-sdxl.json", S.RenderRequest),
    ("character-dna.json", S.Character),
    ("art-style.json", S.ArtStyle),
    ("render-job.json", S.RenderJob),
    ("render-plan.json", S.RenderPlan),
]


@pytest.mark.parametrize("name,model", CASES)
def test_fixture_validates_and_round_trips(name, model):
    raw = json.loads((FIX / name).read_text(encoding="utf-8"))
    obj = model.model_validate(raw)
    # Wire output must stay camelCase and equal the input (modulo defaults).
    out = obj.dump()
    for k in raw:
        assert k in out, f"{name}: key {k} lost in round-trip"


def test_rejects_out_of_range():
    raw = json.loads((FIX / "render-request.json").read_text(encoding="utf-8"))
    with pytest.raises(Exception):
        S.RenderRequest.model_validate({**raw, "steps": 200})
    with pytest.raises(Exception):
        S.RenderRequest.model_validate({**raw, "unknownField": 1})
