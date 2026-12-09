// Prove di accettazione: ogni file prove/*.json è un caso { descrizione, parametri, input, attesi }.
// I file *.locale.json hanno i numeri veri: restano sul computer di chi lo usa (.gitignore) e qui girano
// solo se ci sono. Se un caso vero non torna, il motore è sbagliato: si corregge il motore, mai gli attesi.
//
// Prima di confrontare si controlla la forma del caso: una chiave scritta male (offertaMassima), attesi
// vuoti o una tolleranza enorme farebbero passare la prova senza controllare niente.
//
// Le prove (non il motore) possono usare Node per leggere la cartella.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  calcolaRoi,
  SCENARI,
  type Esito,
  type InputCalcoloRoi,
  type ParametriCalcoloRoi,
  type PerScenario,
  type RisultatoScenario,
} from "./index";

type ValoriPerScenario = Partial<PerScenario<number>>;

/** Gli attesi con un valore per scenario. Le percentuali sono in punti, come nel foglio: 12.5 vuol dire 12,5%. */
const ATTESI_PER_SCENARIO = [
  "vendita",
  "oneriFinanziari",
  "provvigioneVendita",
  "speseTotali",
  "utile",
  "roiPercentuale",
  "cashOut",
  "roeAnnuoPercentuale",
  "utileNetto",
  "roeNettoAnnuoPercentuale",
] as const;
/** Gli attesi uguali nei tre scenari (imposte, provvigione d'acquisto) o del calcolo intero. */
const ATTESI_SEMPLICI = ["imposte", "provvigioneAcquisto", "offertaMax", "prezzoLimite", "esito", "codiciControlli"] as const;
const ESITI = ["in_target", "borderline", "sotto_target", "incompleto"] as const satisfies readonly Esito[];

type AttesiCalcoloRoi = Partial<Record<(typeof ATTESI_PER_SCENARIO)[number], ValoriPerScenario>> & {
  imposte?: number;
  provvigioneAcquisto?: number;
  offertaMax?: number | null;
  prezzoLimite?: number | null;
  esito?: Esito;
  /** I codici dei controlli attesi, in qualsiasi ordine. */
  codiciControlli?: string[];
};

// Se il tipo degli attesi e gli elenchi qui sopra si separano, o il motore aggiunge un esito, i tipi non tornano.
type Uguali<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _elenchiCompleti: Uguali<
  keyof AttesiCalcoloRoi,
  (typeof ATTESI_PER_SCENARIO)[number] | (typeof ATTESI_SEMPLICI)[number]
> = true;
const _esitiCompleti: Uguali<Esito, (typeof ESITI)[number]> = true;

/** Chiavi del caso. valoriDaNonPubblicare (i numeri veri, per purezza.test.ts) solo nei file locali. */
const CHIAVI_CASO = ["descrizione", "tipo", "tolleranze", "parametri", "input", "attesi"] as const;
const CHIAVI_SOLO_LOCALI = ["valoriDaNonPubblicare"] as const;

/** Predefinite: 1 € e 0,005 punti percentuali (la metà dell'ultima cifra del foglio). */
const TOLLERANZE_PREDEFINITE = { euro: 1, puntiPercentuali: 0.005 } as const;
/** Oltre questi margini la prova non dimostrerebbe più niente. */
const TOLLERANZE_MASSIME = { euro: 1, puntiPercentuali: 0.01 } as const;

interface CasoAccettazione {
  descrizione: string;
  tipo?: "calcolo_roi";
  tolleranze?: { euro?: number; puntiPercentuali?: number };
  parametri: ParametriCalcoloRoi;
  input: InputCalcoloRoi;
  attesi: AttesiCalcoloRoi;
}

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

const eNumero = (valore: unknown): valore is number => typeof valore === "number" && Number.isFinite(valore);

function chiaviSconosciute(oggetto: Record<string, unknown>, ammesse: readonly string[]): string[] {
  return Object.keys(oggetto).filter((chiave) => !ammesse.includes(chiave));
}

/**
 * I problemi di forma di un caso (vuoto se va bene): chiavi sconosciute, attesi vuoti o scritti male,
 * tolleranze fuori misura. Il nome del file dice se è locale (numeri veri) o del repository.
 */
function problemiDelCaso(caso: unknown, nomeFile: string): string[] {
  if (!eOggetto(caso)) return ["Il caso non è un oggetto JSON."];
  const problemi: string[] = [];
  const ammesse: readonly string[] = nomeFile.endsWith(".locale.json") ? [...CHIAVI_CASO, ...CHIAVI_SOLO_LOCALI] : CHIAVI_CASO;
  for (const chiave of chiaviSconosciute(caso, ammesse)) problemi.push(`Chiave sconosciuta nel caso: «${chiave}».`);

  if (typeof caso.descrizione !== "string" || caso.descrizione.trim() === "") problemi.push("Manca la descrizione.");
  if (caso.tipo !== undefined && caso.tipo !== "calcolo_roi") problemi.push(`Tipo di caso sconosciuto: «${String(caso.tipo)}».`);
  if (!eOggetto(caso.parametri)) problemi.push("Mancano i parametri.");
  if (!eOggetto(caso.input)) problemi.push("Manca l'input.");

  if (caso.tolleranze !== undefined) {
    if (!eOggetto(caso.tolleranze)) problemi.push("Le tolleranze non sono un oggetto.");
    else {
      const tolleranze = caso.tolleranze;
      for (const chiave of chiaviSconosciute(tolleranze, Object.keys(TOLLERANZE_MASSIME))) {
        problemi.push(`Tolleranza sconosciuta: «${chiave}».`);
      }
      for (const [chiave, massima] of Object.entries(TOLLERANZE_MASSIME)) {
        const valore = tolleranze[chiave];
        if (valore !== undefined && !(eNumero(valore) && valore >= 0 && valore <= massima)) {
          problemi.push(`La tolleranza «${chiave}» deve essere un numero tra 0 e ${massima}.`);
        }
      }
    }
  }

  if (!eOggetto(caso.attesi)) return [...problemi, "Mancano gli attesi."];
  const attesi = caso.attesi;
  for (const chiave of chiaviSconosciute(attesi, [...ATTESI_PER_SCENARIO, ...ATTESI_SEMPLICI])) {
    problemi.push(`Atteso sconosciuto: «${chiave}».`);
  }
  let valoriAttesi = 0;
  for (const chiave of ATTESI_PER_SCENARIO) {
    const perScenario = attesi[chiave];
    if (perScenario === undefined) continue;
    if (!eOggetto(perScenario)) {
      problemi.push(`L'atteso «${chiave}» va scritto per scenario (peggiore, target, migliore).`);
      continue;
    }
    for (const scenario of chiaviSconosciute(perScenario, SCENARI)) problemi.push(`Scenario sconosciuto in «${chiave}»: «${scenario}».`);
    const scritti = SCENARI.filter((scenario) => perScenario[scenario] !== undefined);
    if (scritti.length === 0) problemi.push(`L'atteso «${chiave}» non ha nessuno scenario.`);
    for (const scenario of scritti) {
      if (eNumero(perScenario[scenario])) valoriAttesi += 1;
      else problemi.push(`L'atteso «${chiave}» (${scenario}) non è un numero.`);
    }
  }
  for (const chiave of ["imposte", "provvigioneAcquisto"] as const) {
    if (attesi[chiave] === undefined) continue;
    if (eNumero(attesi[chiave])) valoriAttesi += 1;
    else problemi.push(`L'atteso «${chiave}» non è un numero.`);
  }
  for (const chiave of ["offertaMax", "prezzoLimite"] as const) {
    if (attesi[chiave] === undefined) continue;
    if (attesi[chiave] === null || eNumero(attesi[chiave])) valoriAttesi += 1;
    else problemi.push(`L'atteso «${chiave}» deve essere un numero o null.`);
  }
  if (attesi.esito !== undefined) {
    if (ESITI.some((esito) => esito === attesi.esito)) valoriAttesi += 1;
    else problemi.push(`Esito atteso sconosciuto: «${String(attesi.esito)}».`);
  }
  if (attesi.codiciControlli !== undefined) {
    const codici = attesi.codiciControlli;
    if (Array.isArray(codici) && codici.every((codice) => typeof codice === "string")) valoriAttesi += 1;
    else problemi.push("I codici dei controlli attesi vanno scritti come elenco di testi.");
  }
  if (valoriAttesi === 0) problemi.push("Il caso non ha nessun valore atteso: non controllerebbe niente.");
  return problemi;
}

const CARTELLA = path.join(import.meta.dirname, "prove");
const FILE = readdirSync(CARTELLA)
  .filter((nome) => nome.endsWith(".json"))
  .sort();

// Un margine minimo sopra la tolleranza, perché il confronto non dipenda dall'ultima cifra del binario.
const MARGINE = 1e-9;

function controllaValore(etichetta: string, calcolato: number | null | undefined, atteso: number, tolleranza: number): void {
  expect(calcolato, `${etichetta}: il motore non dà un valore (atteso ${atteso})`).not.toBeNull();
  expect(calcolato, `${etichetta}: il motore non dà un valore (atteso ${atteso})`).not.toBeUndefined();
  const scarto = Math.abs((calcolato ?? Number.NaN) - atteso);
  expect(scarto, `${etichetta}: calcolato ${calcolato}, atteso ${atteso} (tolleranza ${tolleranza})`).toBeLessThanOrEqual(
    tolleranza + MARGINE,
  );
}

function controllaPerScenario(
  etichetta: string,
  attesi: ValoriPerScenario | undefined,
  scenari: PerScenario<RisultatoScenario>,
  leggi: (scenario: RisultatoScenario) => number | null,
  tolleranza: number,
): void {
  if (attesi === undefined) return;
  for (const scenario of SCENARI) {
    const atteso = attesi[scenario];
    if (atteso === undefined) continue;
    controllaValore(`${etichetta} (${scenario})`, leggi(scenari[scenario]), atteso, tolleranza);
  }
}

const inPunti = (valore: number | null): number | null => (valore === null ? null : valore * 100);

describe("controllo della forma dei casi d'accettazione", () => {
  const buono = {
    descrizione: "Caso finto",
    parametri: {},
    input: {},
    attesi: { offertaMax: 100000 + 0.5 },
  };

  it("un caso ben scritto non ha problemi", () => {
    expect(problemiDelCaso(buono, "prova.json")).toEqual([]);
    expect(problemiDelCaso({ ...buono, tolleranze: { euro: 1, puntiPercentuali: 0.01 } }, "prova.json")).toEqual([]);
    expect(problemiDelCaso({ ...buono, attesi: { codiciControlli: [] } }, "prova.json")).toEqual([]);
    expect(problemiDelCaso({ ...buono, attesi: { prezzoLimite: null } }, "prova.json")).toEqual([]);
  });

  it("un atteso scritto male o vuoto fa fallire il caso", () => {
    expect(problemiDelCaso({ ...buono, attesi: { offertaMassima: 100000 } }, "prova.json")).toEqual([
      "Atteso sconosciuto: «offertaMassima».",
      "Il caso non ha nessun valore atteso: non controllerebbe niente.",
    ]);
    expect(problemiDelCaso({ ...buono, attesi: {} }, "prova.json")).toEqual([
      "Il caso non ha nessun valore atteso: non controllerebbe niente.",
    ]);
    expect(problemiDelCaso({ ...buono, attesi: { utile: { target: "tanto", mediano: 5 } } }, "prova.json")).toEqual([
      "Scenario sconosciuto in «utile»: «mediano».",
      "L'atteso «utile» (target) non è un numero.",
      "Il caso non ha nessun valore atteso: non controllerebbe niente.",
    ]);
    expect(problemiDelCaso({ ...buono, attesi: { utile: {}, esito: "ottimo" } }, "prova.json")).toEqual([
      "L'atteso «utile» non ha nessuno scenario.",
      "Esito atteso sconosciuto: «ottimo».",
      "Il caso non ha nessun valore atteso: non controllerebbe niente.",
    ]);
    expect(problemiDelCaso({ ...buono, attesi: undefined }, "prova.json")).toEqual(["Mancano gli attesi."]);
  });

  it("chiavi sconosciute, tolleranze troppo larghe e numeri veri fuori dai file locali", () => {
    expect(problemiDelCaso({ ...buono, tolleranza: { euro: 1 } }, "prova.json")).toEqual(["Chiave sconosciuta nel caso: «tolleranza»."]);
    expect(problemiDelCaso({ ...buono, tolleranze: { euro: 1000, punti: 1 } }, "prova.json")).toEqual([
      "Tolleranza sconosciuta: «punti».",
      "La tolleranza «euro» deve essere un numero tra 0 e 1.",
    ]);
    expect(problemiDelCaso({ ...buono, tolleranze: { puntiPercentuali: 0.5 } }, "prova.json")).toEqual([
      "La tolleranza «puntiPercentuali» deve essere un numero tra 0 e 0.01.",
    ]);
    // L'elenco dei numeri veri può stare solo nei file locali, esclusi da git.
    const conElenco = { ...buono, valoriDaNonPubblicare: ["1"] };
    expect(problemiDelCaso(conElenco, "prova.locale.json")).toEqual([]);
    expect(problemiDelCaso(conElenco, "prova.json")).toEqual(["Chiave sconosciuta nel caso: «valoriDaNonPubblicare»."]);
    expect(problemiDelCaso(null, "prova.json")).toEqual(["Il caso non è un oggetto JSON."]);
  });
});

describe("prove di accettazione del Calcolo ROI", () => {
  it("c'è almeno il caso di esempio, che sta nel repository", () => {
    expect(FILE).toContain("accettazione.esempio.json");
  });

  for (const nome of FILE) {
    const letto: unknown = JSON.parse(readFileSync(path.join(CARTELLA, nome), "utf8"));
    const problemi = problemiDelCaso(letto, nome);

    describe(nome, () => {
      it("ha la forma { descrizione, parametri, input, attesi }, con chiavi note e almeno un atteso", () => {
        expect(problemi).toEqual([]);
      });

      it("il motore riproduce gli attesi", () => {
        // Con la forma sbagliata il confronto non avrebbe senso: lo segnala già la prova sopra.
        expect(problemi, "forma del caso").toEqual([]);
        const caso = letto as CasoAccettazione;
        const euro = caso.tolleranze?.euro ?? TOLLERANZE_PREDEFINITE.euro;
        const punti = caso.tolleranze?.puntiPercentuali ?? TOLLERANZE_PREDEFINITE.puntiPercentuali;
        const { attesi } = caso;
        const risultato = calcolaRoi(caso.input, caso.parametri);
        const { scenari } = risultato;

        controllaPerScenario("vendita", attesi.vendita, scenari, (s) => s.vendita, euro);
        if (attesi.imposte !== undefined) {
          for (const scenario of SCENARI) {
            controllaValore(`imposte (${scenario})`, scenari[scenario].voci.imposte, attesi.imposte, euro);
          }
        }
        if (attesi.provvigioneAcquisto !== undefined) {
          for (const scenario of SCENARI) {
            controllaValore(
              `provvigione d'acquisto (${scenario})`,
              scenari[scenario].voci.provvigioneAcquisto,
              attesi.provvigioneAcquisto,
              euro,
            );
          }
        }
        controllaPerScenario("oneri finanziari", attesi.oneriFinanziari, scenari, (s) => s.voci.oneriFinanziari, euro);
        controllaPerScenario("provvigione di vendita", attesi.provvigioneVendita, scenari, (s) => s.voci.provvigioneVendita, euro);
        controllaPerScenario("spese totali", attesi.speseTotali, scenari, (s) => s.speseTotali, euro);
        controllaPerScenario("utile", attesi.utile, scenari, (s) => s.utile, euro);
        controllaPerScenario("ROI %", attesi.roiPercentuale, scenari, (s) => inPunti(s.roi), punti);
        controllaPerScenario("cash out", attesi.cashOut, scenari, (s) => s.cashOut, euro);
        controllaPerScenario("ROE annuo %", attesi.roeAnnuoPercentuale, scenari, (s) => inPunti(s.roeAnnuo), punti);
        controllaPerScenario("utile netto", attesi.utileNetto, scenari, (s) => s.utileNetto, euro);
        controllaPerScenario("ROE netto annuo %", attesi.roeNettoAnnuoPercentuale, scenari, (s) => inPunti(s.roeNettoAnnuo), punti);

        if (attesi.offertaMax !== undefined) {
          if (attesi.offertaMax === null) expect(risultato.offertaMax, "offerta max").toBeNull();
          else controllaValore("offerta max", risultato.offertaMax, attesi.offertaMax, euro);
        }
        if (attesi.prezzoLimite !== undefined) {
          if (attesi.prezzoLimite === null) expect(risultato.prezzoLimite, "prezzo limite").toBeNull();
          else controllaValore("prezzo limite", risultato.prezzoLimite, attesi.prezzoLimite, euro);
        }
        if (attesi.esito !== undefined) expect(risultato.esito, "esito").toBe(attesi.esito);
        if (attesi.codiciControlli !== undefined) {
          const codici = risultato.controlli.map((controllo) => controllo.codice).sort();
          expect(codici, "codici dei controlli").toEqual([...attesi.codiciControlli].sort());
        }
      });
    });
  }
});
