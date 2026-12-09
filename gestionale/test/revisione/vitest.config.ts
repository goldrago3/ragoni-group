// Prove del revisore indipendente (ramo revisione-gestionale).
// Ogni prova descrive il comportamento corretto: se fallisce, il problema del rilievo c'è ancora.
// Non entrano in `npm run prova` (quella cerca solo src/, test/db/ e mcp/): si lanciano a parte.
//
//   npx vitest run --config test/revisione/vitest.config.ts                 tutte
//   npx vitest run --config test/revisione/vitest.config.ts test/revisione/db-fondamenta.test.ts
//
// Stesse impostazioni di vitest.config.ts (alias, PGlite, tempi), ma solo test/revisione.
import path from "node:path";
import { defineConfig } from "vitest/config";

const radice = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  root: radice,
  resolve: {
    alias: {
      "@": path.resolve(radice, "src"),
      "server-only": path.resolve(radice, "node_modules/server-only/empty.js"),
    },
  },
  test: {
    include: ["test/revisione/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
    pool: "forks",
  },
});
