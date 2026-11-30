"use client";
import { useMemo } from "react";
import { useConnect } from "../connect/store";
import { useStudio } from "../store";
import { getProvider } from "./index";

/** The provider for the current mode, re-created when GPU Connect connects or disconnects. */
export function useProvider() {
  const mode = useStudio((s) => s.mode);
  const generation = useConnect((s) => s.generation);
  const state = useConnect((s) => s.connected?.connection.state);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getProvider(mode), [mode, generation, state]);
}
