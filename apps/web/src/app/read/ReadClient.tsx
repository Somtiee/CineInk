"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ComicReader } from "@/components/reader/ComicReader";
import type { Screenplay } from "@/lib/contracts";
import { getProject } from "@/lib/db";
import { useStudio } from "@/lib/store";
import { buildLastLighthouseScreenplay } from "@/lib/demo/lastLighthouse";
import { hasCachedFlagshipArt, withCachedArt } from "@/lib/demo/cachedArt";

// Visitors without a project of their own read the flagship with its genuine cached GPU art.
const FLAGSHIP = hasCachedFlagshipArt ? withCachedArt(buildLastLighthouseScreenplay()) : null;

export function ReadClient() {
  const params = useSearchParams();
  const id = params.get("project");
  // /read?current=1 comes from the studio (read your work in progress); plain /read is the public flagship.
  const wantsCurrent = params.get("current") === "1";
  const current = useStudio((s) => s.screenplay);
  const [stored, setStored] = useState<Screenplay | null | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    getProject(id)
      .then((r) => setStored(r?.screenplay ?? null))
      .catch(() => setStored(null));
  }, [id]);

  if (id && stored === undefined) return <p className="p-8 text-center text-muted">Loading project…</p>;
  if (id && stored === null) return <p className="p-8 text-center text-muted">That project isn’t in this device’s library.</p>;
  return <ComicReader sp={stored ?? (!wantsCurrent && FLAGSHIP ? FLAGSHIP : current)} />;
}
