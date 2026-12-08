// Guardie del motore dei conti, controllate a ogni giro di prove:
// - il motore è TypeScript puro: importa solo i suoi file, niente Node, browser, orologio o lingua;
// - nessun numero vero finisce nei file del repository (l'elenco sta nel file locale, mai qui);
// - il file locale con i numeri veri resta escluso da git.
// Le prove (non il motore) possono usare Node per leggere la cartella.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const CARTELLA = import.meta.dirname;
const QUESTO_FILE = path.join(CARTELLA, "purezza.test.ts");
const FILE_LOCALE = path.join(CARTELLA, "prove", "accettazione.locale.json");

function fileDellaCartella(cartella: string): string[] {
  return readdirSync(cartella, { withFileTypes: true })
    .flatMap((voce) => {
      const completo = path.join(cartella, voce.name);
      return voce.isDirectory() ? fileDellaCartella(completo) : [completo];
    })
    .sort();
}

const TUTTI = fileDellaCartella(CARTELLA);
const MOTORE = TUTTI.filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
const PROVE = TUTTI.filter((file) => file.endsWith(".test.ts") && file !== QUESTO_FILE);

function leggi(file: string): string {
  return readFileSync(file, "utf8");
}

function nome(file: string): string {
  return path.relative(CARTELLA, file);
}

/** Il codice senza commenti, per non segnalare parole che compaiono solo nelle spiegazioni. */
function senzaCommenti(testo: string): string {
  return testo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const VIETATI: { cosa: string; regola: RegExp }[] = [
  { cosa: "require()", regola: /\brequire\s*\(/ },
  { cosa: "oggetti Date (fusi orari, ora corrente)", regola: /\bnew\s+Date\b|\bDate\.(now|parse|UTC)\b/ },
  { cosa: "Math.random", regola: /\bMath\.random\b/ },
  { cosa: "process (Node)", regola: /\bprocess\./ },
  { cosa: "window o document (browser)", regola: /\b(window|document)\./ },
  { cosa: "globalThis", regola: /\bglobalThis\b/ },
  { cosa: "Intl o toLocale… (dipendono dalla lingua)", regola: /\bIntl\.|\.toLocale\w*\(/ },
  { cosa: "localeCompare (dipende dalla lingua)", regola: /\.localeCompare\(/ },
  { cosa: "console", regola: /\bconsole\./ },
  { cosa: "fetch", regola: /\bfetch\s*\(/ },
];

describe("il motore è TypeScript puro", () => {
  it("ci sono i file del motore", () => {
    expect(MOTORE.map(nome)).toEqual(expect.arrayContaining(["index.ts", "calcolo-roi.ts", "parametri-esempio.ts"]));
  });

  it.each(MOTORE.map((file) => [nome(file), file]))("%s importa solo file del motore", (_nome, file) => {
    const codice = senzaCommenti(leggi(file));
    const specificatori = [...codice.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)].map((trovato) => trovato[1]);
    for (const specificatore of specificatori) expect(specificatore).toMatch(/^\.\/[\w-]+$/);
  });

  it.each(MOTORE.map((file) => [nome(file), file]))("%s non usa Node, browser, orologio, caso o lingua", (_nome, file) => {
    const codice = senzaCommenti(leggi(file));
    const trovati = VIETATI.filter(({ regola }) => regola.test(codice)).map(({ cosa }) => cosa);
    expect(trovati).toEqual([]);
  });

  it("niente any e niente ts-ignore, né nel motore né nelle prove", () => {
    const colpevoli = [...MOTORE, ...PROVE].filter((file) => {
      const codice = senzaCommenti(leggi(file));
      return /(:\s*any\b|\bas\s+any\b|<any>)/.test(codice) || /@ts-(ignore|nocheck|expect-error)/.test(leggi(file));
    });
    expect(colpevoli.map(nome)).toEqual([]);
  });

  it("l'API pubblica (index.ts) esporta ogni file del motore", () => {
    const indice = leggi(path.join(CARTELLA, "index.ts"));
    const mancanti = MOTORE.filter((file) => nome(file) !== "index.ts")
      .map((file) => `./${path.basename(file, ".ts")}`)
      .filter((modulo) => !indice.includes(`from "${modulo}"`));
    expect(mancanti).toEqual([]);
  });

  it("i parametri di esempio dicono che sono di esempio", () => {
    expect(leggi(path.join(CARTELLA, "parametri-esempio.ts"))).toContain(
      "Valori di ESEMPIO: il repository e' pubblico. I valori veri si impostano dal gestionale (Impostazioni > Parametri).",
    );
  });
});

describe("i numeri veri restano fuori dal repository", () => {
  it("il file locale è escluso da git (.gitignore della cartella gestionale)", () => {
    const righe = leggi(path.join(CARTELLA, "..", "..", ".gitignore"))
      .split(/\r?\n/)
      .map((riga) => riga.trim());
    expect(righe).toContain("*.locale.json");
  });

  it("c'è il caso di esempio, che gira anche senza il file locale", () => {
    expect(existsSync(path.join(CARTELLA, "prove", "accettazione.esempio.json"))).toBe(true);
  });

  // Solo se il file locale c'è (sul computer di chi ha i numeri veri): l'elenco dei valori da non
  // pubblicare sta lì dentro, così questa guardia non contiene numeri veri.
  it.runIf(existsSync(FILE_LOCALE))("nessun file della cartella contiene i valori del file locale", () => {
    const locale = JSON.parse(leggi(FILE_LOCALE)) as { valoriDaNonPubblicare?: unknown };
    const valori = Array.isArray(locale.valoriDaNonPubblicare)
      ? locale.valoriDaNonPubblicare.filter((valore): valore is string => typeof valore === "string" && valore.length > 0)
      : [];
    expect(valori.length).toBeGreaterThan(0);
    const trovati: string[] = [];
    for (const file of TUTTI.filter((voce) => !voce.endsWith(".locale.json"))) {
      const testo = leggi(file);
      for (const valore of valori) {
        const escapato = valore.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        // Il valore da solo: non dentro un numero più lungo (es. 1.5 non trova 11.5 né 1.55).
        const regola = new RegExp(`(?<![\\d])(?<![\\d][.,])${escapato}(?![\\d])(?![.,]\\d)`);
        if (regola.test(testo)) trovati.push(`${nome(file)}: ${valore}`);
      }
    }
    expect(trovati).toEqual([]);
  });
});
