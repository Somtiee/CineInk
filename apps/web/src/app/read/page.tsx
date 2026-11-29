import type { Metadata } from "next";
import { Suspense } from "react";
import { ReadClient } from "./ReadClient";

export const metadata: Metadata = { title: "Reader" };

export default function ReadPage() {
  return (
    <Suspense fallback={<p className="p-8 text-center text-muted">Opening reader…</p>}>
      <ReadClient />
    </Suspense>
  );
}
