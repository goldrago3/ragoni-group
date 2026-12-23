// Guardia sui dati dei fogli: il repository è pubblico (DECISIONI.md, D-002 e D-075). Prove,
// commenti, dati dimostrativi e documenti usano righe di fantasia, scritte nella forma delle celle
// del foglio: immobili, agenzie, persone, procedure e cifre non sono mai quelli di un tracker.
//
// Il segno più riconoscibile di una riga copiata da un foglio è il collegamento all'annuncio o al
// lotto. Qui si controlla che nei file del gestionale e nelle migrazioni non ci sia nessun indirizzo
// di un portale di annunci o di aste che porti a una pagina precisa. Il nome del portale da solo,
// come fonte di un annuncio, va bene; per gli esempi si usano indirizzi finti (esempio-annunci.it,
// aste.esempio.test). La guardia non sostituisce l'attenzione di chi scrive: nomi, telefoni e
// importi non si riconoscono da una regola.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const GESTIONALE = path.resolve(import.meta.dirname, "..");
const CARTELLE = [
  ...["src", "test", "e2e", "mcp", "docs", "scripts"].map((nome) => path.join(GESTIONALE, nome)),
  path.resolve(GESTIONALE, "..", "supabase"),
];
const DA_SALTARE = new Set(["node_modules", ".next", ".demo", "test-results", "playwright-report", "blob-report"]);
const ESTENSIONI = new Set([".ts", ".tsx", ".mts", ".mjs", ".js", ".json", ".md", ".css", ".sql", ".txt", ".csv", ".html"]);

const PORTALI = [
  "immobiliare.it",
  "idealista.it",
  "casa.it",
  "subito.it",
  "wikicasa.it",
  "astegiudiziarie.it",
  "pvp.giustizia.it",
  "fallcoaste.it",
  "astalegale.net",
  "asteannunci.it",
  "astetelematiche.it",
];
const PUNTO = String.raw`\.`;
/** Un portale, anche con un sottodominio davanti, seguito da un percorso: la pagina di un annuncio o di un lotto. */
const PAGINA_DI_UN_PORTALE = new RegExp(
  String.raw`(?<![a-z0-9-])(?:[a-z0-9-]+\.)*(?:${PORTALI.map((portale) => portale.replaceAll(".", PUNTO)).join("|")})/[^\s"'\`<>)\]]`,
  "i",
);

function fileDiTesto(cartella: string): string[] {
  if (!existsSync(cartella)) return [];
  return readdirSync(cartella, { withFileTypes: true })
    .flatMap((voce) => {
      if (DA_SALTARE.has(voce.name)) return [];
      const completo = path.join(cartella, voce.name);
      if (voce.isDirectory()) return fileDiTesto(completo);
      return ESTENSIONI.has(path.extname(voce.name)) ? [completo] : [];
    })
    .sort();
}

/** Le righe di un testo che portano alla pagina di un portale, come «file:riga». */
function righeConUnaPagina(nome: string, testo: string): string[] {
  return testo
    .split(/\r?\n/)
    .flatMap((riga, indice) => (PAGINA_DI_UN_PORTALE.test(riga) ? [`${nome}:${indice + 1}`] : []));
}

describe("nel repository non entrano righe copiate dai fogli", () => {
  it("la regola riconosce la pagina di un annuncio o di un lotto, non il nome del portale", () => {
    const trova = (testo: string) => righeConUnaPagina("prova", testo).length > 0;
    expect(trova(`"https://www.${PORTALI[0]}/annunci/1/"`)).toBe(true);
    expect(trova(`vedi ${PORTALI[5]}/vendita-asta-di-prova`)).toBe(true);
    expect(trova(`Fonte: ${PORTALI[0]}`)).toBe(false);
    expect(trova(`Il sito dell'avviso, corto: «${PORTALI[6]}».`)).toBe(false);
    expect(trova("https://esempio-annunci.it/annunci/1001/")).toBe(false);
    expect(trova(`https://mia${PORTALI[2]}/annunci/1/`)).toBe(false);
  });

  it("nessun file porta alla pagina di un annuncio o di un lotto vero", () => {
    const file = CARTELLE.flatMap(fileDiTesto);
    expect(file.length).toBeGreaterThan(500);
    const trovati = file.flatMap((completo) => righeConUnaPagina(path.relative(path.resolve(GESTIONALE, ".."), completo), readFileSync(completo, "utf8")));
    expect(trovati).toEqual([]);
  });
});
