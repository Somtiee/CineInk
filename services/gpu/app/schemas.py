"""Wire contracts (pydantic). Mirrors apps/web/src/lib/contracts.ts.

Canonical examples: shared/fixtures/*.json — tests/test_contracts.py validates them.
Wire format is camelCase; Python attributes are snake_case.
"""
from __future__ import annotations

from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

Hex = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class Wire(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    def dump(self) -> dict:
        return self.model_dump(by_alias=True, exclude_none=False)


ProvenanceSource = Literal["procedural", "browser", "server", "gpu-cached", "gpu-live", "mock"]


class Provenance(Wire):
    source: ProvenanceSource
    provider: str
    model: Optional[str] = None
    gpu: Optional[str] = None
    seconds: Optional[float] = Field(default=None, ge=0)
    est_cost_usd: Optional[float] = Field(default=None, ge=0)
    seed: Optional[int] = None
    job_id: Optional[str] = None
    created_at: str


class AssetRef(Wire):
    url: str
    kind: Literal["image", "audio", "video"]
    width: Optional[int] = None
    height: Optional[int] = None
    duration_sec: Optional[float] = None
    provenance: Provenance


class VoiceSpec(Wire):
    kokoro_voice: str
    speed: float = Field(ge=0.5, le=2)
    pitch: float = Field(ge=0.5, le=2)


class CharacterDNA(Wire):
    seed: int = Field(ge=0)
    age: str
    build: str
    face: str
    hair: str
    eyes: str
    skin: str
    outfit: str
    accessories: list[str]
    silhouette: str
    palette: list[str] = Field(min_length=2, max_length=6)
    expression: str
    presentation: Optional[str] = None


Sampler = Literal["dpmpp_2m_karras", "euler_a", "ddim"]
ReferenceKind = Literal["turnaround", "expression", "pose", "outfit"]
ReviewStatus = Literal["pending", "approved", "rejected"]


class GenerationSettings(Wire):
    """Everything needed to reproduce an image exactly (given the same weights)."""

    model: str
    ip_adapter: Optional[str]
    ip_adapter_scale: float = Field(ge=0, le=1)
    seed: int = Field(ge=0)
    steps: int = Field(ge=1, le=60)
    guidance: float = Field(ge=0, le=20)
    sampler: Sampler
    width: int
    height: int
    style_id: str
    prompt_hash: str
    compiler_version: str
    reference_id: Optional[str]
    character_version: Optional[int]


class ReferenceImage(Wire):
    id: str
    kind: ReferenceKind
    label: str
    outfit_id: Optional[str]
    take: int = Field(ge=1)
    character_version: int = Field(ge=1)
    status: ReviewStatus
    asset: AssetRef
    settings: GenerationSettings
    created_at: str


class OutfitVariant(Wire):
    id: str
    name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    approved: bool


class CharacterVersion(Wire):
    version: int = Field(ge=1)
    created_at: str
    note: str
    dna: CharacterDNA
    distinguishing: list[str]
    anchor_reference_id: Optional[str]


class Character(Wire):
    id: str
    name: str = Field(min_length=1)
    role: Literal["protagonist", "deuteragonist", "antagonist", "support", "creature"]
    species: str
    dna: CharacterDNA
    voice: VoiceSpec
    anchor: Optional[AssetRef]
    # Prompt 5 Character DNA -- defaults keep older payloads valid.
    distinguishing: list[str] = Field(default_factory=list)
    references: list[ReferenceImage] = Field(default_factory=list)
    anchor_reference_id: Optional[str] = None
    outfits: list[OutfitVariant] = Field(default_factory=list)
    active_outfit_id: Optional[str] = None
    version: int = Field(default=1, ge=1)
    versions: list[CharacterVersion] = Field(default_factory=list)
    locked: bool = False


Shot = Literal["establishing", "wide", "medium", "close", "extreme-close", "over-shoulder", "low-angle", "high-angle"]
Camera = Literal["static", "push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down"]


class Box(Wire):
    """Relative box inside an image (0..1)."""

    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(ge=0.02, le=1)
    h: float = Field(ge=0.02, le=1)


class BalloonPlacement(Wire):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    tail_x: float = Field(ge=-0.2, le=1.2)
    tail_y: float = Field(ge=-0.2, le=1.2)


class Framing(Wire):
    x: float = Field(default=0.5, ge=0, le=1)
    y: float = Field(default=0.5, ge=0, le=1)
    zoom: float = Field(default=1, ge=1, le=3)


class ContinuityCheck(Wire):
    score: Optional[float] = Field(default=None, ge=-1, le=1)
    method: Literal["openclip", "palette-heuristic", "mock", "none"]
    region: Box
    reference_id: Optional[str]
    art_url: Optional[str]
    human: Optional[Literal["consistent", "issue"]]
    note: str
    checked_at: str


class LineDelivery(Wire):
    speed: Optional[float] = Field(default=None, ge=0.5, le=2)
    pause_after_sec: Optional[float] = Field(default=None, ge=0, le=5)


class DialogueLine(Wire):
    character_id: Optional[str]
    text: str = Field(min_length=1)
    kind: Literal["speech", "thought", "caption", "sfx"]
    placement: Optional[BalloonPlacement] = None
    delivery: Optional[LineDelivery] = None


class Panel(Wire):
    id: str
    index: int = Field(ge=0)
    shot: Shot
    camera: Camera
    character_ids: list[str]
    action: str
    dialogue: list[DialogueLine]
    duration_sec: float = Field(ge=1, le=15)
    art: Optional[AssetRef]
    takes: list[AssetRef] = Field(default_factory=list)
    consistency: Optional[float] = Field(default=None, ge=0, le=1)
    framing: Framing = Field(default_factory=Framing)
    regions: dict[str, Box] = Field(default_factory=dict)
    checks: dict[str, ContinuityCheck] = Field(default_factory=dict)


class Scene(Wire):
    id: str
    index: int = Field(ge=0)
    title: str
    location: str
    time_of_day: Literal["dawn", "day", "dusk", "night"]
    mood: str
    summary: str
    # Prompt 4 additions — optional on the wire so older projects still validate.
    environment: str = ""
    lighting: str = ""
    palette: list[str] = Field(default_factory=list)
    continuity: list[str] = Field(default_factory=list)
    approved: bool = False
    estimated_duration_sec: float = Field(default=0, ge=0)
    outfits: dict[str, str] = Field(default_factory=dict)
    panels: list[Panel] = Field(min_length=1)


class ArtStyle(Wire):
    id: str
    name: str
    positive: str
    negative: str
    summary: str = ""
    medium: str = ""
    linework: str = ""
    texture: str = ""
    lighting: str = ""
    palette: list[str] = Field(default_factory=list, max_length=8)
    palette_words: str = ""
    background: str = ""
    composition: str = ""
    avoid: str = ""
    validated: bool = False


class BibleCharacter(Character):
    """Locked character. Extends Character with a frozen identity phrase."""

    locked_phrase: str = Field(min_length=1)
    continuity: list[str] = Field(default_factory=list)


class Environment(Wire):
    id: str
    name: str = Field(min_length=1)
    summary: str = ""
    palette: list[str] = Field(min_length=2, max_length=6)
    lighting: str = ""
    props: list[str] = Field(default_factory=list)


class ProductionBible(Wire):
    version: Literal[1] = 1
    synopsis: str = ""
    audience: Literal["all-ages", "teen", "adult"] = "all-ages"
    illustration_style: ArtStyle
    characters: list[BibleCharacter] = Field(min_length=1)
    environments: list[Environment] = Field(default_factory=list)
    camera_rules: list[str] = Field(default_factory=list)
    lighting_rules: list[str] = Field(default_factory=list)
    continuity_rules: list[str] = Field(default_factory=list)
    props_catalog: list[str] = Field(default_factory=list)
    locked: bool = False


class Publication(Wire):
    format: Literal["print-comic", "web-page", "webtoon"] = "print-comic"
    margin_mm: float = Field(default=11, ge=0, le=30)
    gutter_mm: float = Field(default=3.2, ge=0, le=12)
    border_mm: float = Field(default=0.6, ge=0, le=2)
    border_color: str = "#131311"
    paper: str = "#F4EFE6"
    all_caps: bool = True
    page_numbers: bool = True
    chapter_headings: bool = True
    cover_panel_id: Optional[str] = None
    issue_label: str = "Issue 01"
    credits: list[str] = Field(default_factory=list)
    page_templates: dict[str, str] = Field(default_factory=dict)


class LexiconEntry(Wire):
    word: str = Field(min_length=1)
    say: Optional[str] = None
    ipa: Optional[str] = None


class VoiceDirection(Wire):
    narrator: VoiceSpec = Field(default_factory=lambda: VoiceSpec(kokoro_voice="bm_lewis", speed=0.92, pitch=1))
    lexicon: list[LexiconEntry] = Field(default_factory=list)
    gap_sec: float = Field(default=0.6, ge=0, le=3)
    scene_gap_sec: float = Field(default=1.4, ge=0, le=5)
    narrate_scenes: bool = True
    ambience_gain_db: float = Field(default=-24, ge=-60, le=0)
    music_gain_db: float = Field(default=-30, ge=-60, le=0)

class Screenplay(Wire):
    id: str
    title: str
    logline: str
    synopsis: str = ""
    style: ArtStyle
    characters: list[Character] = Field(min_length=1)
    scenes: list[Scene] = Field(min_length=1, max_length=8)
    bible: Optional[ProductionBible] = None
    publication: Publication = Field(default_factory=Publication)
    voice: VoiceDirection = Field(default_factory=VoiceDirection)


class CastMember(Wire):
    name: str = Field(min_length=1)
    species: str = "human"


class StoryInput(Wire):
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=40, max_length=20000)
    genre: str
    tone: str
    target_scenes: int = Field(ge=4, le=6)
    cast: list[CastMember] = Field(max_length=8)
    # Prompt 4 — optional so older story inputs validate.
    audience: Optional[Literal["all-ages", "teen", "adult"]] = None
    illustration_style: Optional[str] = None
    format: Optional[Literal["comic", "webcomic", "motion"]] = None
    target_duration_sec: Optional[float] = Field(default=None, ge=15, le=600)


class RenderRequest(Wire):
    prompt: str = Field(min_length=1)
    negative: str
    seed: int = Field(ge=0)
    # SDXL ~1MP buckets reach 1344 on the long side; sizes are multiples of 64.
    width: int = Field(ge=256, le=1536, multiple_of=64)
    height: int = Field(ge=256, le=1536, multiple_of=64)
    steps: int = Field(ge=1, le=30)
    guidance: float = Field(ge=0, le=15)
    ip_adapter_image_url: Optional[str]
    ip_adapter_scale: float = Field(ge=0, le=1)
    # Prompt 5 -- optional so older clients keep working.
    prompt2: Optional[str] = None  # SDXL second text encoder (OpenCLIP bigG): look
    negative2: Optional[str] = None
    sampler: Optional[Sampler] = None
    kind: Optional[Literal["panel", "reference"]] = None
    style_id: Optional[str] = None


class ConsistencyRequest(Wire):
    anchor_url: str
    candidate_urls: list[str] = Field(min_length=1, max_length=16)
    anchor_box: Optional[Box] = None
    candidate_boxes: Optional[list[Optional[Box]]] = None


class ConsistencyResult(Wire):
    method: Literal["openclip", "palette-heuristic", "mock"]
    scores: list[float]
    provenance: Provenance


class VoiceRequest(Wire):
    text: str = Field(min_length=1, max_length=600)
    voice: VoiceSpec


class MotionClip(Wire):
    image_url: str
    audio_url: Optional[str]
    camera: Camera
    duration_sec: float = Field(ge=1, le=15)


class MotionRequest(Wire):
    aspect: Literal["16:9", "9:16"]
    fps: int = Field(ge=12, le=30)
    clips: list[MotionClip] = Field(min_length=1, max_length=60)


class EvidenceEntry(Wire):
    job_id: str
    kind: Literal["story", "image", "consistency", "voice", "motion", "warmup"]
    provider: str
    model: Optional[str]
    gpu: Optional[str]
    started_at: str
    seconds: float = Field(ge=0)
    est_cost_usd: float = Field(ge=0)
    ok: bool
    note: Optional[str] = None
    # Prompt 7: measured on the worker (torch.cuda.max_memory_allocated) + job settings.
    vram_peak_mb: Optional[float] = None
    meta: Optional[dict[str, Union[str, int, float, bool, None]]] = None


class Capabilities(Wire):
    service: Literal["cineink-gpu"]
    version: str
    gpu: Optional[str]
    providers: dict[str, str]
    budget_usd: float
    spent_usd: float
    disabled: bool = False
    disabled_reason: Optional[str] = None
    limits: Optional["JobLimits"] = None
    models: Optional[dict] = None  # resident models + load history (lazy/sequential loading)


class JobLimits(Wire):
    max_jobs_per_hour: int
    max_concurrent: int
    job_timeout_s: float
    jobs_last_hour: int


Capabilities.model_rebuild()


# ---------------------------------------------------------------------------
# Render jobs + artwork review (Prompt 5). Mostly client-side; mirrored so job
# exports and fixtures validate on both sides.
# ---------------------------------------------------------------------------

QualityGateId = Literal[
    "storytelling", "composition", "character-consistency", "perspective", "anatomy",
    "expression-pose", "no-duplicates", "no-text", "no-artifacts", "color",
]


class GateResult(Wire):
    id: QualityGateId
    status: Literal["pass", "fail", "warn", "unchecked"]
    by: Literal["auto", "reviewer"]
    note: str = ""


class PanelTarget(Wire):
    kind: Literal["panel"]
    scene_id: str
    panel_id: str


class ReferenceTarget(Wire):
    kind: Literal["reference"]
    character_id: str
    ref_kind: ReferenceKind
    label: str
    outfit_id: Optional[str]


class RenderJob(Wire):
    id: str
    target: Union[PanelTarget, ReferenceTarget] = Field(discriminator="kind")
    status: Literal["queued", "running", "needs-review", "approved", "rejected", "failed", "cancelled"]
    take: int = Field(ge=1)
    request: RenderRequest
    settings: GenerationSettings
    strategy: Literal["environment", "single", "single-focus", "distant-group"]
    warnings: list[str]
    result: Optional[AssetRef]
    error: Optional[str]
    gates: list[GateResult]
    created_at: str
    updated_at: str


class RenderPlanItem(Wire):
    target: Union[PanelTarget, ReferenceTarget] = Field(discriminator="kind")
    take: int = Field(ge=1)
    request: RenderRequest
    settings: GenerationSettings


class RenderPlan(Wire):
    format: Literal["cineink-render-plan@1"]
    compiler_version: str
    style_id: str
    created_at: str
    items: list[RenderPlanItem] = Field(min_length=1)


# ---------------------------------------------------------------------------
# Voice Studio (Prompt 8): saved voice production manifest.
# ---------------------------------------------------------------------------

class VoiceTrackLine(Wire):
    id: str
    scene_id: str
    panel_id: Optional[str]
    line_index: Optional[int]
    speaker: str
    character_id: Optional[str]
    kind: Literal["speech", "thought", "caption", "narration"]
    voice: str
    speed: float
    text: str
    spoken_text: str
    url: str
    start_sec: float = Field(ge=0)
    duration_sec: float = Field(gt=0)
    peaks: list[float]
    sha256: str
    synth_seconds: float = Field(ge=0)


class VoiceSynthesis(Wire):
    engine: str
    model: str
    revision: Optional[str]
    device: str
    cpu_seconds: float = Field(ge=0)
    note: Optional[str] = None


class VoiceFailure(Wire):
    id: str
    error: str


class VoiceMixTrack(Wire):
    id: str
    label: str
    kind: Literal["bed", "music", "sfx"]
    url: str
    start_sec: float = Field(ge=0)
    duration_sec: float = Field(gt=0)
    gain_db: float
    license: str


class VoiceMaster(Wire):
    url: str
    duration_sec: float = Field(gt=0)
    sha256: str


class VoiceTrack(Wire):
    format: Literal["cineink-voice-track@1"]
    production: str
    sample_rate: int
    created_at: str
    synthesis: VoiceSynthesis
    lines: list[VoiceTrackLine]
    failures: list[VoiceFailure] = Field(default_factory=list)
    tracks: list[VoiceMixTrack]
    master: VoiceMaster
    srt_url: str
    previews: dict[str, str] = Field(default_factory=dict)
