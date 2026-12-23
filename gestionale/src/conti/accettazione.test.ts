// Prove di accettazione: il motore deve dare gli stessi numeri del foglio «Calcolo ROI».
//
// Ogni file in prove/ è { descrizione, tolleranze, casi: [{ nome, fonte, foglio, ingressi, attesi }] }.
// Gli «ingressi» sono le celle gialle del foglio, con i nomi del foglio; gli «attesi» sono le celle
// calcolate. Nel file di esempio (nel repository, numeri inventati) gli attesi li ha scritti una
// replica indipendente delle formule del foglio; nel file locale (numeri veri, escluso da git) sono i
// valori letti dai fogli. Se un caso non torna è sbagliato il motore: si corregge il motore, mai gli attesi.
//
// Ogni valore atteso si confronta: 0,005 € sugli importi, 1e-9 su ROI, ROE e percentuali; i testi
// e i vuoti devono essere uguali. Un atteso che il motore non conosce (una chiave scritta male) fa
// fallire la prova: così non può passare senza controllare niente.
//
// Le prove (non il motore) possono usare Node per leggere la cartella.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  calcolaCessionePreliminare,
  calcolaPreventivo,
  calcolaRoi,
  ETICHETTE_ESITO,
  NOMI_REGIMI,
  PARAMETRI_ESEMPIO,
  REGIMI_ACQUISTO,
  VOCI_ALTRI_COSTI,
  VOCI_PREVENTIVO,
  type EsitoScenario,
  type Importo,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type InputPreventivo,
  type ParametriCalcoloRoi,
  type PerScenarioRoi,
  type RegimeAcquisto,
  type RisultatoCalcoloRoi,
  type RisultatoCessionePreliminare,
  type RisultatoScenario,
  type ScenarioPreventivo,
  type VoceAltriCosti,
  type VocePreventivo,
} from "./index";

// ── La forma dei file ───────────────────────────────────────────────────────────────────────────

const FOGLI = ["definitivo", "cessione", "preventivo"] as const;
type Foglio = (typeof FOGLI)[number];

/** Le tolleranze massime ammesse: oltre, la prova non dimostrerebbe più che i conti sono gli stessi. */
const TOLLERANZE_MASSIME = { importi: 0.005, rapporti: 1e-9 } as const;
/** Quanti valori deve controllare almeno un caso, per foglio. */
const VALORI_MINIMI: Record<Foglio, number> = { definitivo: 40, cessione: 55, preventivo: 15 };
/** Le chiavi che sono rapporti (ROI, ROE, percentuali) e non importi in euro. */
const RAPPORTI: ReadonlySet<string> = new Set(["roi", "roePeriodo", "roeAnnuo", "roeAnnuoNetto", "accontoApplicato"]);

const CHIAVI_FILE = ["descrizione", "tolleranze", "casi"] as const;
/** L'elenco dei numeri veri (per purezza.test.ts) sta solo nel file locale. */
const CHIAVI_SOLO_LOCALI = ["valoriDaNonPubblicare"] as const;
const CHIAVI_CASO = ["nome", "fonte", "foglio", "ingressi", "attesi"] as const;

interface ParametriFoglio {
  provvigioneAcquisto?: number | null;
  provvigioneVendita?: number | null;
  tassoDenaro?: number | null;
  accontoPercentuale?: number | null;
  accontoEuro?: number | null;
  roiOffertaMax?: number | null;
  roiPrezzoLimite?: number | null;
  impostaUtile?: number | null;
  sogliaLavoriEuroMq?: number | null;
  /** Nel foglio sono dentro la formula del BEST: prezzo × fattore, per eccesso al multiplo. */
  fattoreBest?: number;
  arrotondamentoBest?: number;
}

interface ScenarioDefinitivoFoglio {
  prezzoAcquisto: number | null;
  notaio: number | null;
  opere: number | null;
  imprevisti: number | null;
  tecnico: number | null;
  durataMesi: number | null;
}

interface IngressiDefinitivo {
  unitaIniziali?: number | null;
  unitaFinali?: number | null;
  mqCommerciali: number | null;
  regime: string;
  rendita: number | null;
  parametri: ParametriFoglio;
  /** Le otto voci del dettaglio, nell'ordine del foglio. */
  altriCosti: Importo[];
  unita: { mq: number | null; prezzo: number | null; best?: number | null }[];
  target: ScenarioDefinitivoFoglio;
  best: ScenarioDefinitivoFoglio;
  cessione: { caparra: number | null; notaioPreliminare: number | null; utileMinimo: number | null } | null;
}

type ScenarioPreventivoFoglio = { vendita: number | null } & Record<VocePreventivo, Importo>;

interface IngressiPreventivo {
  prezzoAcquisto: number | null;
  regime: string;
  rendita: number | null;
  durataMesi: number | null;
  parametri: ParametriFoglio;
  target: ScenarioPreventivoFoglio;
  best: ScenarioPreventivoFoglio;
}

interface Caso {
  nome: string;
  fonte?: string;
  foglio: Foglio;
  ingressi: unknown;
  attesi: unknown;
}

interface FileCasi {
  descrizione: string;
  tolleranze?: { importi?: number; rapporti?: number };
  casi: Caso[];
}

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

const eNumero = (valore: unknown): valore is number => typeof valore === "number" && Number.isFinite(valore);

function chiaviSconosciute(oggetto: Record<string, unknown>, ammesse: readonly string[]): string[] {
  return Object.keys(oggetto).filter((chiave) => !ammesse.includes(chiave));
}

/** Quanti valori (foglie) ha un albero di attesi. */
function contaValori(valore: unknown): number {
  if (Array.isArray(valore)) return valore.reduce<number>((somma, voce) => somma + contaValori(voce), 0);
  if (eOggetto(valore)) return Object.values(valore).reduce<number>((somma, voce) => somma + contaValori(voce), 0);
  return 1;
}

/** I problemi di forma di un file di casi (vuoto se va bene). Il nome dice se è il file locale. */
function problemiDelFile(letto: unknown, nomeFile: string): string[] {
  if (!eOggetto(letto)) return ["Il file non è un oggetto JSON."];
  const problemi: string[] = [];
  const ammesse: readonly string[] = nomeFile.endsWith(".locale.json") ? [...CHIAVI_FILE, ...CHIAVI_SOLO_LOCALI] : CHIAVI_FILE;
  for (const chiave of chiaviSconosciute(letto, ammesse)) problemi.push(`Chiave sconosciuta nel file: «${chiave}».`);
  if (typeof letto.descrizione !== "string" || letto.descrizione.trim() === "") problemi.push("Manca la descrizione.");

  if (letto.tolleranze !== undefined) {
    if (!eOggetto(letto.tolleranze)) problemi.push("Le tolleranze non sono un oggetto.");
    else {
      const tolleranze = letto.tolleranze;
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

  if (!Array.isArray(letto.casi) || letto.casi.length === 0) return [...problemi, "Il file non ha casi."];
  (letto.casi as unknown[]).forEach((caso, indice) => {
    const dove = `Caso ${indice + 1}`;
    if (!eOggetto(caso)) {
      problemi.push(`${dove}: non è un oggetto.`);
      return;
    }
    for (const chiave of chiaviSconosciute(caso, CHIAVI_CASO)) problemi.push(`${dove}: chiave sconosciuta «${chiave}».`);
    if (typeof caso.nome !== "string" || caso.nome.trim() === "") problemi.push(`${dove}: manca il nome.`);
    const foglio = FOGLI.find((voce) => voce === caso.foglio);
    if (foglio === undefined) problemi.push(`${dove}: foglio sconosciuto «${String(caso.foglio)}».`);
    if (!eOggetto(caso.ingressi)) problemi.push(`${dove}: mancano gli ingressi.`);
    else if (typeof caso.ingressi.regime !== "string" || regimeDelFoglio(caso.ingressi.regime) === null) {
      problemi.push(`${dove}: regime sconosciuto «${String(caso.ingressi.regime)}».`);
    }
    if (!eOggetto(caso.attesi)) problemi.push(`${dove}: mancano gli attesi.`);
    else if (foglio !== undefined && contaValori(caso.attesi) < VALORI_MINIMI[foglio]) {
      problemi.push(`${dove}: gli attesi sono troppo pochi (${contaValori(caso.attesi)}): non controllerebbero il foglio.`);
    }
  });
  return problemi;
}

// ── Dal foglio al motore ────────────────────────────────────────────────────────────────────────

/** Il regime scritto come nel foglio («Privato 2ª casa») → la chiave del motore. */
function regimeDelFoglio(nome: string): RegimeAcquisto | null {
  return REGIMI_ACQUISTO.find((regime) => NOMI_REGIMI[regime] === nome) ?? null;
}

function regimeObbligatorio(nome: string): RegimeAcquisto {
  const regime = regimeDelFoglio(nome);
  if (regime === null) throw new Error(`Regime sconosciuto: «${nome}».`);
  return regime;
}

/**
 * I parametri del motore per un caso: le imposte sono quelle di legge (le stesse costanti della
 * formula del foglio), il fattore e l'arrotondamento del BEST vanno nei parametri delle vendite.
 * Tutto il resto si scrive come «parametri di questo calcolo», così la prova passa dalla stessa
 * strada di un calcolo vero: i predefiniti di esempio restano sotto e non devono contare.
 */
function parametriDelCaso(scritti: ParametriFoglio): ParametriCalcoloRoi {
  return {
    calcolo: PARAMETRI_ESEMPIO.calcolo,
    imposte: PARAMETRI_ESEMPIO.imposte,
    vendite: {
      ...PARAMETRI_ESEMPIO.vendite,
      coefficienteListino: scritti.fattoreBest ?? PARAMETRI_ESEMPIO.vendite.coefficienteListino,
      arrotondamentoListino: scritti.arrotondamentoBest ?? PARAMETRI_ESEMPIO.vendite.arrotondamentoListino,
    },
  };
}

function parametriDelCalcolo(scritti: ParametriFoglio): NonNullable<InputCalcoloRoi["parametri"]> {
  return {
    provvigioneAcquisto: scritti.provvigioneAcquisto ?? null,
    provvigioneVendita: scritti.provvigioneVendita ?? null,
    tassoDenaroAnnuo: scritti.tassoDenaro ?? null,
    accontoOperePercentuale: scritti.accontoPercentuale ?? null,
    // Nel foglio una cella vuota non sostituisce la percentuale: qui lo zero dice «nessun importo».
    accontoOpereEuro: scritti.accontoEuro ?? 0,
    roiOffertaMax: scritti.roiOffertaMax ?? null,
    roiPrezzoLimite: scritti.roiPrezzoLimite ?? null,
    impostaUtile: scritti.impostaUtile ?? null,
    sogliaLavoriEuroMq: scritti.sogliaLavoriEuroMq ?? null,
  };
}

function inputDefinitivo(ingressi: IngressiDefinitivo): InputCalcoloRoi {
  const altriCosti: Partial<Record<VoceAltriCosti, Importo>> = {};
  VOCI_ALTRI_COSTI.forEach((voce, indice) => {
    altriCosti[voce] = ingressi.altriCosti[indice] ?? null;
  });
  const perScenario = (leggi: (scenario: ScenarioDefinitivoFoglio) => number | null): PerScenarioRoi<number | null> => ({
    target: leggi(ingressi.target),
    migliore: leggi(ingressi.best),
  });
  return {
    immobile: "Caso d'accettazione",
    superfici: { commerciali: ingressi.mqCommerciali },
    regime: regimeObbligatorio(ingressi.regime),
    renditaCatastale: ingressi.rendita,
    canale: "mercato_libero",
    unitaFinali: ingressi.unita.map((unita, indice) => ({
      nome: `Unità ${indice + 1}`,
      mq: unita.mq,
      prezzo: unita.prezzo,
      prezzoMigliore: unita.best ?? null,
    })),
    prezzoAcquisto: perScenario((s) => s.prezzoAcquisto),
    durataMesi: perScenario((s) => s.durataMesi),
    notaioOneriAsta: perScenario((s) => s.notaio),
    opere: perScenario((s) => s.opere),
    imprevisti: perScenario((s) => s.imprevisti),
    tecnicoPratiche: perScenario((s) => s.tecnico),
    altriCosti,
    parametri: parametriDelCalcolo(ingressi.parametri),
  };
}

function inputPreventivo(ingressi: IngressiPreventivo): InputPreventivo {
  const voci: Partial<Record<VocePreventivo, PerScenarioRoi<Importo>>> = {};
  for (const voce of VOCI_PREVENTIVO) voci[voce] = { target: ingressi.target[voce], migliore: ingressi.best[voce] };
  return {
    immobile: "Caso d'accettazione",
    prezzoAcquisto: ingressi.prezzoAcquisto,
    regime: regimeObbligatorio(ingressi.regime),
    renditaCatastale: ingressi.rendita,
    canale: "mercato_libero",
    durataMesi: ingressi.durataMesi,
    vendita: { target: ingressi.target.vendita, migliore: ingressi.best.vendita },
    voci,
    parametri: {
      provvigioneAcquisto: ingressi.parametri.provvigioneAcquisto ?? null,
      provvigioneVendita: ingressi.parametri.provvigioneVendita ?? null,
      roiOffertaMax: ingressi.parametri.roiOffertaMax ?? null,
      roiPrezzoLimite: ingressi.parametri.roiPrezzoLimite ?? null,
    },
  };
}

// ── Dal motore al foglio: i risultati con i nomi delle celle del file ───────────────────────────

const esitoDelFoglio = (esito: EsitoScenario | null): string | null => (esito === null ? null : ETICHETTE_ESITO[esito]);

function scenarioDefinitivo(s: RisultatoScenario): Record<string, unknown> {
  return {
    vendita: s.vendita,
    imposte: s.voci.imposte,
    provvigioneAcquisto: s.voci.provvigioneAcquisto,
    altriCosti: s.voci.altriCosti,
    provvigioneVendita: s.voci.provvigioneVendita,
    oneriFinanziari: s.voci.oneriFinanziari,
    accontoApplicato: s.accontoApplicato,
    speseTotali: s.speseTotali,
    utileLordo: s.utile,
    impostaUtile: s.impostaUtile,
    servono: s.cashOut,
    roi: s.roi,
    roePeriodo: s.roePeriodo,
    roeAnnuo: s.roeAnnuo,
    roeAnnuoNetto: s.roeNettoAnnuo,
    esito: esitoDelFoglio(s.esito),
  };
}

function valoriDefinitivo(r: RisultatoCalcoloRoi): Record<string, unknown> {
  const input = r.vendite.unita.reduce((somma, unita) => somma + (unita.prezzo ?? 0), 0);
  return {
    unita: { target: r.vendite.unita.map((u) => u.target), best: r.vendite.unita.map((u) => u.migliore) },
    totali: {
      mq: r.vendite.mq,
      input,
      target: r.vendite.totali.target,
      best: r.vendite.totali.migliore,
      euroMqInput: r.vendite.mq === 0 ? null : input / r.vendite.mq,
      euroMqTarget: r.vendite.euroMq.target,
      euroMqBest: r.vendite.euroMq.migliore,
    },
    target: scenarioDefinitivo(r.scenari.target),
    best: scenarioDefinitivo(r.scenari.migliore),
    offertaMax: r.offertaMax,
    prezzoLimite: r.prezzoLimite,
    controlli: {
      altriCosti: r.controlliFoglio.altriCosti.testo,
      totaleAltriCosti: r.altriCosti.totale,
      lavoriEuroMq: r.controlliFoglio.lavori.euroMq,
      datiObbligatori: r.controlliFoglio.datiObbligatori.testo,
    },
  };
}

function valoriCessione(r: RisultatoCessionePreliminare): Record<string, unknown> {
  const blocco = (scenario: "target" | "migliore"): Record<string, unknown> => {
    const s = r.scenari[scenario];
    return {
      prezzoAcquisto: s.prezzoAcquisto,
      prezzoVendita: s.prezzoVendita,
      prezzoCessione: s.prezzoCessione,
      lavoriCantiere: s.lavoriCantiere,
      agenzieNotaioDenaro: s.agenzieNotaioDenaro,
      utile: s.utile,
      cassaAllaFirma: s.cassaAllaFirma,
      cassaTotale: s.cassaTotale,
      prezzoMaxPreliminare: s.prezzoMaxPreliminare,
    };
  };
  return {
    cessione: { target: blocco("target"), best: blocco("migliore") },
    seSalta: { target: r.scenari.target.seSalta, best: r.scenari.migliore.seSalta },
  };
}

function valoriPreventivo(scenari: PerScenarioRoi<ScenarioPreventivo>): Record<string, unknown> {
  const scenario = (s: ScenarioPreventivo): Record<string, unknown> => ({
    imposte: s.imposte,
    provvigioneAcquisto: s.provvigioneAcquisto,
    provvigioneVendita: s.provvigioneVendita,
    speseTotali: s.speseTotali,
    utileLordo: s.utile,
    capitaleImpiegato: s.capitaleImpiegato,
    roi: s.roi,
    roeAnnuo: s.roeAnnuo,
    esito: esitoDelFoglio(s.esito),
  });
  return { target: scenario(scenari.target), best: scenario(scenari.migliore) };
}

/** Quello che il motore calcola per un caso, con i nomi degli attesi. */
function valoriDelMotore(caso: Caso): Record<string, unknown> {
  if (caso.foglio === "preventivo") {
    const ingressi = caso.ingressi as IngressiPreventivo;
    return valoriPreventivo(calcolaPreventivo(inputPreventivo(ingressi), parametriDelCaso(ingressi.parametri)).scenari);
  }
  const ingressi = caso.ingressi as IngressiDefinitivo;
  const parametri = parametriDelCaso(ingressi.parametri);
  const input = inputDefinitivo(ingressi);
  const cessione: InputCessionePreliminare | null =
    ingressi.cessione === null || ingressi.cessione === undefined
      ? null
      : {
          caparra: ingressi.cessione.caparra,
          notaioRegistrazione: ingressi.cessione.notaioPreliminare,
          utileMinimo: ingressi.cessione.utileMinimo,
        };
  if (caso.foglio === "definitivo") {
    const valori = valoriDefinitivo(calcolaRoi(input, parametri));
    // Il foglio del Definitivo ha anche il riquadro della cessione, allo stesso prezzo d'acquisto.
    return cessione === null ? valori : { ...valori, ...valoriCessione(calcolaCessionePreliminare(input, cessione, parametri)) };
  }
  if (cessione === null) throw new Error("Un caso del foglio della cessione deve avere caparra, notaio e utile minimo.");
  const risultato = calcolaCessionePreliminare(input, cessione, parametri);
  return { ...valoriDefinitivo(risultato.conto), ...valoriCessione(risultato) };
}

// ── Il confronto ────────────────────────────────────────────────────────────────────────────────

interface Esiti {
  valori: number;
  scartoImporti: number;
  scartoRapporti: number;
  errori: string[];
}

interface Tolleranze {
  importi: number;
  rapporti: number;
}

/** Confronta ogni valore atteso con quello del motore. `chiave` è il nome dell'ultima cella attraversata. */
function confronta(atteso: unknown, calcolato: unknown, percorso: string, chiave: string, tolleranze: Tolleranze, esiti: Esiti): void {
  if (Array.isArray(atteso)) {
    if (!Array.isArray(calcolato) || calcolato.length !== atteso.length) {
      esiti.errori.push(`${percorso}: il foglio ha ${atteso.length} valori, il motore ${Array.isArray(calcolato) ? calcolato.length : "nessuno"}.`);
      return;
    }
    atteso.forEach((voce, indice) => confronta(voce, calcolato[indice], `${percorso}[${indice}]`, chiave, tolleranze, esiti));
    return;
  }
  if (eOggetto(atteso)) {
    for (const [nome, voce] of Object.entries(atteso)) {
      if (!eOggetto(calcolato) || !Object.hasOwn(calcolato, nome)) {
        esiti.errori.push(`${percorso}.${nome}: il motore non ha questo valore (chiave scritta male?).`);
        continue;
      }
      confronta(voce, calcolato[nome], `${percorso}.${nome}`, nome, tolleranze, esiti);
    }
    return;
  }
  esiti.valori += 1;
  if (atteso === null || typeof atteso === "string") {
    if (atteso !== calcolato) esiti.errori.push(`${percorso}: foglio ${JSON.stringify(atteso)}, motore ${JSON.stringify(calcolato)}.`);
    return;
  }
  if (!eNumero(atteso)) {
    esiti.errori.push(`${percorso}: l'atteso non è un numero, un testo o null.`);
    return;
  }
  if (!eNumero(calcolato)) {
    esiti.errori.push(`${percorso}: foglio ${atteso}, il motore non dà un numero (${JSON.stringify(calcolato)}).`);
    return;
  }
  const scarto = Math.abs(atteso - calcolato);
  const rapporto = RAPPORTI.has(chiave);
  if (rapporto) esiti.scartoRapporti = Math.max(esiti.scartoRapporti, scarto);
  else esiti.scartoImporti = Math.max(esiti.scartoImporti, scarto);
  if (scarto > (rapporto ? tolleranze.rapporti : tolleranze.importi)) {
    esiti.errori.push(`${percorso}: foglio ${atteso}, motore ${calcolato} (scarto ${scarto.toExponential(3)}).`);
  }
}

function confrontaCaso(caso: Caso, tolleranze: Tolleranze): Esiti {
  const esiti: Esiti = { valori: 0, scartoImporti: 0, scartoRapporti: 0, errori: [] };
  confronta(caso.attesi, valoriDelMotore(caso), "attesi", "attesi", tolleranze, esiti);
  return esiti;
}

// ── Le prove ────────────────────────────────────────────────────────────────────────────────────

const CARTELLA = path.join(import.meta.dirname, "prove");
const FILE_ESEMPIO = "accettazione.esempio.json";
const FILE_LOCALE = "accettazione.locale.json";
const FILE = [FILE_ESEMPIO, FILE_LOCALE].filter((nome) => existsSync(path.join(CARTELLA, nome)));

describe("controllo della forma dei file d'accettazione", () => {
  const attesi = Object.fromEntries(Array.from({ length: 40 }, (_, indice) => [`valore${indice}`, indice]));
  const caso = { nome: "Caso finto", foglio: "definitivo", ingressi: { regime: "Privato 2ª casa" }, attesi };
  const buono = { descrizione: "File finto", casi: [caso] };

  it("un file ben scritto non ha problemi", () => {
    expect(problemiDelFile(buono, "prova.json")).toEqual([]);
    expect(problemiDelFile({ ...buono, tolleranze: { importi: 0.005, rapporti: 1e-9 } }, "prova.json")).toEqual([]);
  });

  it("chiavi sconosciute, tolleranze troppo larghe, attesi scarsi e regimi sbagliati fanno fallire il file", () => {
    expect(problemiDelFile({ ...buono, tolleranza: {} }, "prova.json")).toEqual(["Chiave sconosciuta nel file: «tolleranza»."]);
    expect(problemiDelFile({ ...buono, tolleranze: { importi: 1, punti: 1 } }, "prova.json")).toEqual([
      "Tolleranza sconosciuta: «punti».",
      "La tolleranza «importi» deve essere un numero tra 0 e 0.005.",
    ]);
    expect(problemiDelFile({ ...buono, tolleranze: { rapporti: 1e-6 } }, "prova.json")).toEqual([
      "La tolleranza «rapporti» deve essere un numero tra 0 e 1e-9.",
    ]);
    expect(problemiDelFile({ ...buono, casi: [] }, "prova.json")).toEqual(["Il file non ha casi."]);
    expect(problemiDelFile({ ...buono, casi: [{ ...caso, attesi: { roi: 0.2 } }] }, "prova.json")).toEqual([
      "Caso 1: gli attesi sono troppo pochi (1): non controllerebbero il foglio.",
    ]);
    expect(problemiDelFile({ ...buono, casi: [{ ...caso, foglio: "riepilogo", note: "x" }] }, "prova.json")).toEqual([
      "Caso 1: chiave sconosciuta «note».",
      "Caso 1: foglio sconosciuto «riepilogo».",
    ]);
    expect(problemiDelFile({ ...buono, casi: [{ ...caso, ingressi: { regime: "Privato terza casa" } }] }, "prova.json")).toEqual([
      "Caso 1: regime sconosciuto «Privato terza casa».",
    ]);
    expect(problemiDelFile(null, "prova.json")).toEqual(["Il file non è un oggetto JSON."]);
  });

  it("l'elenco dei numeri veri può stare solo nel file locale, escluso da git", () => {
    const conElenco = { ...buono, valoriDaNonPubblicare: ["1"] };
    expect(problemiDelFile(conElenco, "prova.locale.json")).toEqual([]);
    expect(problemiDelFile(conElenco, "prova.json")).toEqual(["Chiave sconosciuta nel file: «valoriDaNonPubblicare»."]);
  });

  it("un atteso che il motore non conosce, o diverso, fa fallire il confronto", () => {
    const tolleranze = { importi: 0.005, rapporti: 1e-9 };
    const esiti: Esiti = { valori: 0, scartoImporti: 0, scartoRapporti: 0, errori: [] };
    confronta({ roi: 0.2, utile: 100, esito: "PASSA", vuoto: null }, { roi: 0.2, utile: 100.004, esito: "PASSA", vuoto: null }, "a", "a", tolleranze, esiti);
    expect(esiti.errori).toEqual([]);
    expect(esiti.valori).toBe(4);
    confronta({ roi: 0.2, utile: 100, offertaMassima: 1, esito: "PASSA", vuoto: null }, { roi: 0.20000001, utile: 100.006, esito: "BORDERLINE", vuoto: 0 }, "a", "a", tolleranze, esiti);
    expect(esiti.errori).toHaveLength(5);
  });
});

describe("prove di accettazione: il motore dà i numeri del foglio", () => {
  it("c'è il file di esempio, che sta nel repository", () => {
    expect(FILE).toContain(FILE_ESEMPIO);
  });

  for (const nome of FILE) {
    const letto: unknown = JSON.parse(readFileSync(path.join(CARTELLA, nome), "utf8"));
    const problemi = problemiDelFile(letto, nome);

    describe(nome, () => {
      it("ha la forma giusta: chiavi note, tolleranze strette, attesi abbastanza", () => {
        expect(problemi).toEqual([]);
      });
      // Con la forma sbagliata il confronto non avrebbe senso: lo segnala già la prova sopra.
      if (problemi.length > 0) return;

      const file = letto as FileCasi;
      const tolleranze: Tolleranze = {
        importi: file.tolleranze?.importi ?? TOLLERANZE_MASSIME.importi,
        rapporti: file.tolleranze?.rapporti ?? TOLLERANZE_MASSIME.rapporti,
      };
      const righe: string[] = [];

      it.each(file.casi.map((caso) => [caso.nome, caso] as const))("%s", (_nome, caso) => {
        const esiti = confrontaCaso(caso, tolleranze);
        righe.push(
          `${caso.nome}: ${esiti.valori} valori, scarto massimo ${esiti.scartoImporti.toExponential(2)} € sugli importi, ` +
            `${esiti.scartoRapporti.toExponential(2)} su ROI e ROE`,
        );
        expect(esiti.errori).toEqual([]);
        expect(esiti.valori).toBeGreaterThanOrEqual(VALORI_MINIMI[caso.foglio]);
      });

      it("la cessione col suo prezzo rifà il conto a quel prezzo, qualunque sia quello dell'acquisto", () => {
        for (const caso of file.casi.filter((voce) => voce.foglio === "cessione")) {
          const ingressi = caso.ingressi as IngressiDefinitivo;
          if (ingressi.cessione === null) continue;
          const parametri = parametriDelCaso(ingressi.parametri);
          const input = inputDefinitivo(ingressi);
          const cessione = {
            caparra: ingressi.cessione.caparra,
            notaioRegistrazione: ingressi.cessione.notaioPreliminare,
            utileMinimo: ingressi.cessione.utileMinimo,
          };
          // L'acquisto a un altro prezzo, la cessione al prezzo del foglio: il risultato non cambia.
          const altroPrezzo = { target: (ingressi.target.prezzoAcquisto ?? 0) + 12345, migliore: (ingressi.best.prezzoAcquisto ?? 0) + 6789 };
          const conPrezzoSuo = calcolaCessionePreliminare(
            { ...input, prezzoAcquisto: altroPrezzo },
            { ...cessione, prezzoAcquisto: { target: ingressi.target.prezzoAcquisto, migliore: ingressi.best.prezzoAcquisto } },
            parametri,
          );
          expect(conPrezzoSuo, caso.nome).toEqual(calcolaCessionePreliminare(input, cessione, parametri));
        }
      });

      // Per il resoconto della verifica: RESOCONTO_ACCETTAZIONE=1 npx vitest run src/conti/accettazione.test.ts
      it("resoconto del confronto", () => {
        expect(righe).toHaveLength(file.casi.length);
        if (process.env.RESOCONTO_ACCETTAZIONE === "1") console.info(`\n${nome}\n${righe.map((riga) => `  ${riga}`).join("\n")}`);
      });
    });
  }
});
