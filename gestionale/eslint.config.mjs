// Controllo dello stile del codice: le regole di Next.js (core web vitals e TypeScript).
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", "node_modules/**", ".demo/**", "test-results/**", "playwright-report/**", "next-env.d.ts"],
  },
  {
    rules: {
      // Le variabili che iniziano con _ sono volutamente inutilizzate.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // La CSP con il nonce blocca gli attributi style: niente style={{...}}, né sugli elementi né sui
    // componenti. Per le misure che cambiano si usano attributi SVG, <progress> o <meter> (src/ui/LEGGIMI.md).
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      "react/forbid-dom-props": [
        "error",
        { forbid: [{ propName: "style", message: "La CSP blocca gli attributi style: usa una classe CSS (vedi src/ui/LEGGIMI.md)." }] },
      ],
      "react/forbid-component-props": [
        "error",
        { forbid: [{ propName: "style", message: "La CSP blocca gli attributi style: usa una classe CSS (vedi src/ui/LEGGIMI.md)." }] },
      ],
    },
  },
];

export default config;
