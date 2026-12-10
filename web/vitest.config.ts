import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// Tests de la logique pure de `src/lib` (pas de navigateur, pas de DuckDB). Le plugin Svelte compile les fichiers `.svelte.ts` (runes) que ces modules importent.
export default defineConfig({
  plugins: [svelte()],
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
