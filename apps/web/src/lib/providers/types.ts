import type {
  AssetRef,
  Box,
  Character,
  ConsistencyResult,
  ReferenceKind,
  RenderRequest,
  RenderTarget,
  EvidenceEntry,
  Mode,
  MotionRequest,
  Panel,
  Scene,
  Screenplay,
  StoryInput,
  VoiceRequest,
} from "../contracts";

/** Availability of an operation in the current mode. `reason` is shown in the UI when unavailable. */
export interface Availability {
  available: boolean;
  reason?: string;
  /** True when this capability runs on a connected GPU (GPU Connect). */
  onGpu?: boolean;
}

/**
 * What the provider is drawing. Real providers only need the request; the demo
 * provider uses the fixture hints to draw a clearly-labelled stand-in.
 */
export interface RenderContext {
  target: RenderTarget;
  fixture:
    | { kind: "panel"; scene: Scene; panel: Panel; cast: Character[]; take: number }
    | { kind: "reference"; character: Character; refKind: ReferenceKind; label: string; outfitKey: string | null };
}

export interface StudioProvider {
  mode: Mode;
  label: string;
  availability: {
    story: Availability;
    image: Availability;
    consistency: Availability;
    voice: Availability;
    motionExport: Availability;
    evidence: Availability;
  };
  directStory(input: StoryInput): Promise<Screenplay>;
  /** Render one compiled SDXL request (panel or character reference). */
  renderImage(req: RenderRequest, ctx: RenderContext): Promise<AssetRef>;
  /**
   * Similarity PROXY between an anchor reference and candidate images (optionally
   * cropped to character regions). Not proof of identity.
   */
  scoreConsistency(anchorUrl: string, candidateUrls: string[], palette?: string[], boxes?: { anchorBox?: Box | null; candidateBoxes?: (Box | null)[] }): Promise<ConsistencyResult>;
  synthesizeVoice(req: VoiceRequest): Promise<AssetRef>;
  renderMotion(req: MotionRequest): Promise<AssetRef>;
  evidence(): Promise<EvidenceEntry[]>;
}

export class UnavailableError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "UnavailableError";
  }
}

export class SafetyError extends Error {
  constructor(public readonly reasons: string[]) {
    super(reasons.join(" "));
    this.name = "SafetyError";
  }
}
