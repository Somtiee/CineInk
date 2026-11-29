"use client";
/* eslint-disable @next/next/no-img-element */
import type { Camera, Character, Panel, Scene } from "@/lib/contracts";
import { Balloons, usePanelAsset } from "../PanelArt";
import { ProvenanceBadge } from "../ProvenanceBadge";

const ANIM: Record<Camera, string> = {
  "push-in": "ci-push 5s var(--ease-cine) forwards",
  "pull-out": "ci-push 5s var(--ease-cine) reverse forwards",
  "pan-right": "ci-pan 6s linear forwards",
  "pan-left": "ci-pan 6s linear reverse forwards",
  "tilt-up": "ci-rise 6s linear forwards",
  "tilt-down": "ci-rise 6s linear reverse forwards",
  static: "ci-push 9s linear forwards",
};

/** One panel "on camera": art with its camera move as CSS animation, balloons, letterbox. */
export function CameraFrame({ scene, panel, cast, running = true, className = "" }: { scene: Scene; panel: Panel; cast: Character[]; running?: boolean; className?: string }) {
  const asset = usePanelAsset(scene, panel, cast);
  return (
    <figure className={`relative overflow-hidden bg-ink ${className}`}>
      <img
        key={panel.id}
        src={asset.url}
        alt={`${panel.shot} shot: ${panel.action || scene.summary}`}
        className="absolute inset-0 h-full w-full object-cover"
        style={{ animation: ANIM[panel.camera], animationPlayState: running ? "running" : "paused" }}
      />
      <Balloons panel={panel} cast={cast} />
      <ProvenanceBadge p={asset.provenance} className="absolute bottom-2 right-2" />
    </figure>
  );
}
