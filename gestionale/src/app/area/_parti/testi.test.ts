// I collegamenti dell'area verso il sito pubblico («Scrivici», l'informativa privacy) portano a
// pagine che esistono, nella lingua della persona e senza barra finale (il sito ha trailingSlash
// "never": con la barra ci sarebbe un rimando in più). Si controllano le pagine di Astro nella
// cartella src/pages alla radice del repository.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { testiArea } from "./testi";

const PAGINE_SITO = new URL("../../../../../src/pages/", import.meta.url);

describe("collegamenti dell'area al sito", () => {
  it.each([
    ["it", "contatti", "/contatti"],
    ["it", "privacy", "/privacy"],
    ["en", "contatti", "/en/contact"],
    ["en", "privacy", "/en/privacy"],
  ] as const)("%s, %s → %s", (lingua, chiave, percorso) => {
    const indirizzo = new URL(testiArea(lingua)[chiave]);
    expect(indirizzo.origin).toBe("https://ragonigroup.com");
    expect(indirizzo.pathname).toBe(percorso);
    expect(existsSync(new URL(`.${percorso}.astro`, PAGINE_SITO))).toBe(true);
  });
});
