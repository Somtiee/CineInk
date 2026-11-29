import type { Metadata } from "next";
import { RenderClient } from "./RenderClient";

// Automation surface for the local render worker (scripts/render-flagship.mjs). Not a public page.
export const metadata: Metadata = { title: "Cineink render worker", robots: { index: false, follow: false } };

export default function RenderPage() {
  return <RenderClient />;
}
