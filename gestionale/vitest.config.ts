// Prove con Vitest: unità (src/**) e database su PGlite (test/db/**).
// Le prove nel browser sono di Playwright (test/e2e) e non passano da qui.
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Nelle prove il codice del server si importa direttamente: la guardia di Next non serve.
      "server-only": path.resolve(import.meta.dirname, "node_modules/server-only/empty.js"),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "test/db/**/*.test.ts", "mcp/**/*.test.ts"],
    exclude: ["node_modules", ".next", "test/e2e/**"],
    environment: "node",
    // PGlite apre un Postgres intero per file di prova: qualche secondo per il primo.
    testTimeout: 60_000,
    hookTimeout: 120_000,
    pool: "forks",
  },
});
