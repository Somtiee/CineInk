"use client";
import { useEffect, useMemo, useState } from "react";
import type { Publication, Screenplay } from "../contracts";
import { resolveFamilies, type Families } from "./backends";
import { approxMeasure, canvasMeasurer } from "./lettering";
import { renderPublication } from "./render";
import { coverAssetFor } from "../demo/cachedArt";
import type { Measurer } from "./types";

/**
 * Lays out the publication. Starts with the deterministic approximate measurer,
 * then re-lays out with real canvas metrics once the web fonts have loaded so
 * on-screen SVG, PNG and PDF all place lettering identically.
 */
export function usePublication(sp: Screenplay, pub: Publication) {
  const [env, setEnv] = useState<{ fam: Families; measure: Measurer; exact: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    const fam = resolveFamilies();
    const loads = [`700 40px ${fam.letter}`, `400 40px ${fam.display}`, `400 20px ${fam.body}`, `500 20px ${fam.mono}`].map((f) => document.fonts.load(f).catch(() => []));
    Promise.all(loads)
      .then(() => document.fonts.ready)
      .then(() => alive && setEnv({ fam, measure: canvasMeasurer(fam), exact: true }));
    return () => {
      alive = false;
    };
  }, []);

  const fam = env?.fam ?? null;
  const measure = env?.measure ?? approxMeasure;
  const out = useMemo(() => renderPublication(sp, pub, { measure, coverAsset: coverAssetFor(sp) }), [sp, pub, measure]);
  return { ...out, families: fam ?? resolveFamiliesSafe(), exactMetrics: Boolean(env?.exact) };
}

function resolveFamiliesSafe(): Families {
  return typeof document === "undefined"
    ? { letter: "cursive", display: "serif", body: "sans-serif", mono: "monospace" }
    : resolveFamilies();
}
