import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Runs scripts/*.export.ts (plan generators) with the app's aliases. Not part of `npm test`.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["scripts/**/*.export.ts"], environment: "node" },
});
