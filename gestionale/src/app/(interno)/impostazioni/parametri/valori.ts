// Dai valori di un gruppo di parametri al modulo e ritorno, senza dipendere dal server:
// - valoriIniziali: il JSON del gruppo diventa testo all'italiana nei campi («3,5» per il 3,5%);
// - schemaVersione + valoreDa: il modulo inviato, controllato campo per campo, torna JSON;
// - differenze: che cosa cambia rispetto alla versione in vigore, voce per voce;
// - controllaVersione: i controlli del motore dei conti sulla versione nuova;
// - versioneInVigore e statoVersione: quale versione vale oggi, quali verranno, quali sono superate.
//
// I nomi dei campi del modulo sono i percorsi nel JSON, con il punto: «v.regimi.societa.aliquota»,
// e per le righe il numero della riga: «v.projectManagement.scaglioni.0.fino».
import { z } from "zod";
import {
  controllaParametriCalcoloRoi,
  controllaParametriMaxVeloce,
  controllaParametriRenovation,
  PARAMETRI_ESEMPIO,
  type Controllo,
} from "@/conti";
import { ASSENTE, formatoEuro, formatoNumero, formatoPercentuale } from "@/lib/formato";
import { campo } from "@/lib/moduli";
import type { CampoForma, CampoSemplice, ControlloGruppo } from "./forme";
import { indiciDa, PREFISSO, righeDelModulo } from "./righe";

export { indiciDa, PREFISSO, righeDelModulo, RIGHE_IN_PIU } from "./righe";

type Oggetto = Record<string, unknown>;

function eOggetto(valore: unknown): valore is Oggetto {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

function testoNumero(numero: number, decimali: number): string {
  return formatoNumero(numero, { decimali, minimiDecimali: 0 });
}

function comeNumero(valore: unknown): number | undefined {
  const numero = typeof valore === "string" && valore.trim() !== "" ? Number(valore) : valore;
  return typeof numero === "number" && Number.isFinite(numero) ? numero : undefined;
}

// ── Dal JSON ai campi del modulo ─────────────────────────────────────────────────────────────

function testoSemplice(definizione: CampoSemplice, valore: unknown): string | undefined {
  switch (definizione.tipo) {
    case "percentuale":
      return typeof valore === "number" ? testoNumero(valore * 100, 6) : undefined;
    case "importo": {
      const numero = comeNumero(valore);
      return numero === undefined ? undefined : testoNumero(numero, 2);
    }
    case "numero":
      return typeof valore === "number" ? testoNumero(valore, definizione.decimali ?? 6) : undefined;
    case "intero":
      return typeof valore === "number" ? testoNumero(valore, 0) : undefined;
    case "testo":
      return typeof valore === "string" ? valore : typeof valore === "number" ? String(valore) : undefined;
    case "si_no":
      return valore === true ? "1" : undefined;
    case "scelta":
      return typeof valore === "string" ? valore : undefined;
  }
}

function scriviValori(campi: readonly CampoForma[], oggetto: Oggetto, prefisso: string, valori: Record<string, string>): void {
  for (const definizione of campi) {
    const nome = `${prefisso}.${definizione.chiave}`;
    const valore = oggetto[definizione.chiave];
    switch (definizione.tipo) {
      case "gruppo":
        scriviValori(definizione.campi, eOggetto(valore) ? valore : {}, nome, valori);
        break;
      case "importo_o_percentuale":
        if (eOggetto(valore) && typeof valore.valore === "number") {
          const importo = valore.tipo === "importo";
          valori[`${nome}.tipo`] = importo ? "importo" : "percentuale";
          valori[`${nome}.valore`] = importo ? testoNumero(valore.valore, 2) : testoNumero(valore.valore * 100, 6);
        }
        break;
      case "righe":
        if (Array.isArray(valore)) {
          valore.forEach((riga: unknown, indice) => {
            if (!eOggetto(riga)) return;
            for (const colonna of definizione.colonne) {
              const testo = testoSemplice(colonna, riga[colonna.chiave]);
              if (testo !== undefined) valori[`${nome}.${indice}.${colonna.chiave}`] = testo;
            }
          });
        }
        break;
      case "elenco":
        if (Array.isArray(valore)) {
          valore.forEach((voce: unknown, indice) => {
            const testo = testoSemplice(definizione.elemento, voce);
            if (testo !== undefined) valori[`${nome}.${indice}`] = testo;
          });
        }
        break;
      case "mappa":
        if (eOggetto(valore)) {
          Object.entries(valore).forEach(([chiave, voce], indice) => {
            valori[`${nome}.${indice}.chiave`] = chiave;
            const testo = testoSemplice(definizione.valore, voce);
            if (testo !== undefined) valori[`${nome}.${indice}.valore`] = testo;
          });
        }
        break;
      case "fisso":
        break;
      default: {
        const testo = testoSemplice(definizione, valore);
        if (testo !== undefined) valori[nome] = testo;
      }
    }
  }
}

/** I valori di una versione come testo nei campi del modulo (all'italiana). */
export function valoriIniziali(campi: readonly CampoForma[], valore: Oggetto | null | undefined): Record<string, string> {
  const valori: Record<string, string> = {};
  scriviValori(campi, valore ?? {}, PREFISSO, valori);
  return valori;
}

// ── Dal modulo al JSON ───────────────────────────────────────────────────────────────────────

type Regola = (dati: Oggetto, ctx: z.RefinementCtx) => void;

const RIGA_INCOMPLETA = "Completa la riga o svuotala tutta.";

function schemaSemplice(definizione: CampoSemplice, richiesto: boolean): z.ZodType {
  const obbligo = (messaggio: string) => (richiesto ? { obbligatorio: messaggio } : {});
  switch (definizione.tipo) {
    case "percentuale":
      return campo.percentuale({
        ...obbligo("Scrivi la percentuale, per esempio 3,5."),
        minimo: definizione.minimo ?? 0,
        massimo: definizione.massimo ?? 100,
      });
    case "importo":
      return campo.importo(obbligo("Scrivi l'importo in euro, per esempio 2.500."));
    case "numero": {
      const limiti = {
        ...(definizione.minimo !== undefined ? { minimo: definizione.minimo } : {}),
        ...(definizione.massimo !== undefined ? { massimo: definizione.massimo } : {}),
      };
      // Obbligatorio o no, un tipo solo: su un'unione di schemi refine non si potrebbe chiamare.
      const schema: z.ZodType<number | undefined, unknown> = campo.numero(
        { ...obbligo("Scrivi un numero, per esempio 1,03."), ...limiti },
        definizione.decimali ?? 6,
      );
      return definizione.positivo ? schema.refine((v) => v === undefined || v > 0, "Deve essere maggiore di zero.") : schema;
    }
    case "intero":
      return campo.intero({
        ...obbligo("Scrivi un numero intero, per esempio 12."),
        ...(definizione.minimo !== undefined ? { minimo: definizione.minimo } : {}),
        ...(definizione.massimo !== undefined ? { massimo: definizione.massimo } : {}),
      });
    case "testo": {
      // Obbligatorio o no, il tipo resta uno solo: così transform e refine si possono concatenare.
      const base: z.ZodType<string | undefined, unknown> = campo.testo({ ...obbligo("Scrivi questo dato."), massimo: definizione.massimo ?? 500 });
      const maiuscolo: z.ZodType<string | undefined, unknown> = definizione.maiuscolo ? base.transform((v) => v?.toUpperCase()) : base;
      const formato = definizione.formato;
      if (!formato) return maiuscolo;
      const regola = new RegExp(formato.regola);
      return maiuscolo.refine((v) => v === undefined || regola.test(v), formato.messaggio);
    }
    case "si_no":
      return campo.casella();
    case "scelta": {
      const valori = definizione.opzioni.map((opzione) => opzione.valore) as unknown as readonly [string, ...string[]];
      return campo.scelta(valori, obbligo("Scegli un valore dell'elenco."));
    }
  }
}

/** Una cella che si può lasciare vuota anche in una riga compilata. */
function puoMancare(definizione: CampoSemplice): boolean {
  if (definizione.tipo === "si_no") return true;
  if (definizione.tipo === "testo") return Boolean(definizione.facoltativo);
  if (definizione.tipo === "importo" || definizione.tipo === "numero") return definizione.vuoto !== undefined;
  return false;
}

function serveAlmeno(minimo: number): string {
  return minimo === 1 ? "Serve almeno una riga compilata." : `Servono almeno ${minimo} righe compilate.`;
}

function aggiungiSchemi(campi: readonly CampoForma[], prefisso: string, nomi: readonly string[], forme: Record<string, z.ZodType>, regole: Regola[]): void {
  for (const definizione of campi) {
    const base = `${prefisso}.${definizione.chiave}`;
    switch (definizione.tipo) {
      case "gruppo":
        aggiungiSchemi(definizione.campi, base, nomi, forme, regole);
        break;
      case "importo_o_percentuale":
        forme[`${base}.tipo`] = campo.scelta(["percentuale", "importo"] as const, { obbligatorio: "Scegli se è una percentuale o un importo." });
        forme[`${base}.valore`] = campo.numero({ obbligatorio: "Scrivi il valore, per esempio 80.", minimo: 0 }, 6);
        regole.push((dati, ctx) => {
          const valore = dati[`${base}.valore`];
          if (dati[`${base}.tipo`] === "percentuale" && typeof valore === "number" && valore > 100) {
            ctx.addIssue({ code: "custom", path: [`${base}.valore`], message: "La percentuale va da 0 a 100." });
          }
        });
        break;
      case "righe": {
        const indici = indiciDa(nomi, base);
        for (const indice of indici) {
          for (const colonna of definizione.colonne) forme[`${base}.${indice}.${colonna.chiave}`] = schemaSemplice(colonna, false);
        }
        regole.push((dati, ctx) => {
          let piene = 0;
          for (const indice of indici) {
            const celle = definizione.colonne
              .filter((colonna) => colonna.tipo !== "si_no")
              .map((colonna) => ({ colonna, nome: `${base}.${indice}.${colonna.chiave}` }));
            if (!celle.some((cella) => dati[cella.nome] !== undefined)) continue;
            piene += 1;
            for (const cella of celle) {
              if (dati[cella.nome] === undefined && !puoMancare(cella.colonna)) {
                ctx.addIssue({ code: "custom", path: [cella.nome], message: RIGA_INCOMPLETA });
              }
            }
          }
          const prima = definizione.colonne[0];
          if (piene < (definizione.minimo ?? 0) && prima) {
            ctx.addIssue({ code: "custom", path: [`${base}.${indici[0] ?? 0}.${prima.chiave}`], message: serveAlmeno(definizione.minimo ?? 0) });
          }
        });
        break;
      }
      case "elenco": {
        const indici = indiciDa(nomi, base);
        for (const indice of indici) forme[`${base}.${indice}`] = schemaSemplice(definizione.elemento, false);
        regole.push((dati, ctx) => {
          const piene = indici.filter((indice) => dati[`${base}.${indice}`] !== undefined).length;
          if (piene < (definizione.minimo ?? 0)) {
            ctx.addIssue({ code: "custom", path: [`${base}.${indici[0] ?? 0}`], message: serveAlmeno(definizione.minimo ?? 0) });
          }
        });
        break;
      }
      case "mappa": {
        const indici = indiciDa(nomi, base);
        for (const indice of indici) {
          forme[`${base}.${indice}.chiave`] = campo.testo({ massimo: 80 });
          forme[`${base}.${indice}.valore`] = schemaSemplice(definizione.valore, false);
        }
        regole.push((dati, ctx) => {
          const viste = new Set<string>();
          let piene = 0;
          for (const indice of indici) {
            const nomeChiave = `${base}.${indice}.chiave`;
            const nomeValore = `${base}.${indice}.valore`;
            const chiave = dati[nomeChiave];
            const valore = dati[nomeValore];
            if (chiave === undefined && valore === undefined) continue;
            piene += 1;
            if (chiave === undefined) ctx.addIssue({ code: "custom", path: [nomeChiave], message: RIGA_INCOMPLETA });
            if (valore === undefined) ctx.addIssue({ code: "custom", path: [nomeValore], message: RIGA_INCOMPLETA });
            if (typeof chiave === "string") {
              const confronto = chiave.toLocaleLowerCase("it-IT");
              if (viste.has(confronto)) ctx.addIssue({ code: "custom", path: [nomeChiave], message: "Questo nome c'è già in un'altra riga." });
              viste.add(confronto);
            }
          }
          if (piene < (definizione.minimo ?? 0)) {
            ctx.addIssue({ code: "custom", path: [`${base}.${indici[0] ?? 0}.chiave`], message: serveAlmeno(definizione.minimo ?? 0) });
          }
        });
        break;
      }
      case "fisso":
        break;
      default:
        forme[base] = schemaSemplice(definizione, !puoMancare(definizione));
    }
  }
}

/** I comandi del modulo: mostrare le differenze o salvare dopo averle viste. */
export const INTENTI = ["anteprima", "salva"] as const;
export type Intento = (typeof INTENTI)[number];

/**
 * Lo schema del modulo di una versione nuova. `nomi` sono i nomi dei campi inviati: dicono
 * quante righe ha mandato il modulo per scaglioni, zone e simili.
 */
export function schemaVersione(campi: readonly CampoForma[], nomi: readonly string[]) {
  const forme: Record<string, z.ZodType> = {
    validoDal: campo.data({ obbligatorio: "Scrivi da quando valgono i valori nuovi." }),
    nota: campo.testo({ obbligatorio: "Scrivi in una riga perché cambiano: resta nello storico.", massimo: 500 }),
    intento: z.enum(INTENTI).catch("anteprima"),
    controllo: z.string().max(200).optional(),
  };
  const regole: Regola[] = [];
  aggiungiSchemi(campi, PREFISSO, nomi, forme, regole);
  return z.object(forme).superRefine((dati, ctx) => {
    for (const regola of regole) regola(dati, ctx);
  });
}

function convertiSemplice(definizione: CampoSemplice, valore: unknown): unknown {
  switch (definizione.tipo) {
    case "importo":
      if (typeof valore !== "number") return null;
      return definizione.comeTesto ? valore.toFixed(2) : valore;
    case "numero":
    case "percentuale":
    case "intero":
      return typeof valore === "number" ? valore : null;
    case "si_no":
      return valore === true;
    case "testo":
    case "scelta":
      return typeof valore === "string" ? valore : undefined;
  }
}

function costruisci(campi: readonly CampoForma[], dati: Oggetto, nomi: readonly string[], precedente: Oggetto | null, prefisso: string): Oggetto {
  const risultato: Oggetto = {};
  for (const definizione of campi) {
    const base = `${prefisso}.${definizione.chiave}`;
    const prima = precedente?.[definizione.chiave];
    switch (definizione.tipo) {
      case "gruppo":
        risultato[definizione.chiave] = costruisci(definizione.campi, dati, nomi, eOggetto(prima) ? prima : null, base);
        break;
      case "importo_o_percentuale": {
        const tipo = dati[`${base}.tipo`];
        const valore = dati[`${base}.valore`];
        if (typeof valore === "number" && (tipo === "percentuale" || tipo === "importo")) {
          risultato[definizione.chiave] = { tipo, valore: tipo === "percentuale" ? Math.round(valore * 1e6) / 1e8 : Math.round(valore * 100) / 100 };
        }
        break;
      }
      case "righe":
        risultato[definizione.chiave] = indiciDa(nomi, base).flatMap((indice) => {
          const celle = definizione.colonne.filter((colonna) => colonna.tipo !== "si_no");
          if (!celle.some((colonna) => dati[`${base}.${indice}.${colonna.chiave}`] !== undefined)) return [];
          const riga: Oggetto = {};
          for (const colonna of definizione.colonne) {
            const valore = convertiSemplice(colonna, dati[`${base}.${indice}.${colonna.chiave}`]);
            if (valore !== undefined) riga[colonna.chiave] = valore;
          }
          return [riga];
        });
        break;
      case "elenco":
        risultato[definizione.chiave] = indiciDa(nomi, base)
          .map((indice) => dati[`${base}.${indice}`])
          .filter((valore) => valore !== undefined)
          .map((valore) => convertiSemplice(definizione.elemento, valore));
        break;
      case "mappa": {
        const mappa: Oggetto = {};
        for (const indice of indiciDa(nomi, base)) {
          const chiave = dati[`${base}.${indice}.chiave`];
          const valore = dati[`${base}.${indice}.valore`];
          if (typeof chiave === "string" && valore !== undefined) mappa[chiave] = convertiSemplice(definizione.valore, valore);
        }
        risultato[definizione.chiave] = mappa;
        break;
      }
      case "fisso":
        if (prima !== undefined) risultato[definizione.chiave] = prima;
        break;
      default: {
        const valore = convertiSemplice(definizione, dati[base]);
        if (valore !== undefined) risultato[definizione.chiave] = valore;
      }
    }
  }
  return risultato;
}

/**
 * Il JSON della versione nuova dai campi controllati dallo schema. I valori che il modulo non
 * sa scrivere (forma «fisso») si copiano dalla versione in vigore.
 */
export function valoreDa(campi: readonly CampoForma[], dati: Oggetto, nomi: readonly string[], precedente: Oggetto | null | undefined): Oggetto {
  return costruisci(campi, dati, nomi, precedente ?? null, PREFISSO);
}

// ── Le differenze tra due versioni ───────────────────────────────────────────────────────────

export interface Differenza {
  /** Il percorso della voce, stabile: per le chiavi di React. */
  chiave: string;
  /** La voce come la legge una persona: «Regimi d'acquisto › Acquisto come società › Aliquota». */
  voce: string;
  prima: string;
  dopo: string;
  tipo: "cambiato" | "aggiunto" | "tolto";
}

interface Foglia {
  voce: string;
  testo: string;
  grezzo: string;
}

/** Un valore semplice come si legge: «3,5%», «2.500 €», «126», «sì». */
export function testoLeggibile(definizione: CampoSemplice, valore: unknown): string {
  if (valore === null || valore === undefined || valore === "") {
    if (valore === null && "vuoto" in definizione && definizione.vuoto) return definizione.vuoto;
    return definizione.tipo === "si_no" ? "no" : ASSENTE;
  }
  switch (definizione.tipo) {
    case "percentuale":
      return typeof valore === "number" ? formatoPercentuale(valore, { decimali: 4, minimiDecimali: 0 }) : String(valore);
    case "importo": {
      const numero = comeNumero(valore);
      if (numero === undefined) return String(valore);
      return formatoEuro(numero, { decimali: Number.isInteger(numero) ? 0 : 2 });
    }
    case "numero":
    case "intero": {
      if (typeof valore !== "number") return String(valore);
      const numero = testoNumero(valore, definizione.tipo === "intero" ? 0 : (definizione.decimali ?? 6));
      return definizione.unita ? `${numero} ${definizione.unita}` : numero;
    }
    case "si_no":
      return valore === true ? "sì" : "no";
    case "scelta":
      return definizione.opzioni.find((opzione) => opzione.valore === valore)?.etichetta ?? String(valore);
    case "testo":
      return String(valore);
  }
}

/** Una percentuale o un importo fisso, come si legge. */
export function testoImportoOPercentuale(valore: unknown): string {
  if (!eOggetto(valore) || typeof valore.valore !== "number") return ASSENTE;
  return valore.tipo === "importo"
    ? formatoEuro(valore.valore, { decimali: Number.isInteger(valore.valore) ? 0 : 2 })
    : `${formatoPercentuale(valore.valore, { decimali: 4, minimiDecimali: 0 })} dei lavori`;
}

function raccogliFoglie(campi: readonly CampoForma[], oggetto: Oggetto, chiavi: string, voci: readonly string[], foglie: Map<string, Foglia>): void {
  for (const definizione of campi) {
    const chiave = `${chiavi}.${definizione.chiave}`;
    const voce = [...voci, definizione.etichetta];
    const valore = oggetto[definizione.chiave];
    const metti = (percorso: string, nomi: readonly string[], testo: string, grezzo: unknown) =>
      foglie.set(percorso, { voce: nomi.join(" › "), testo, grezzo: JSON.stringify(grezzo ?? null) });
    switch (definizione.tipo) {
      case "gruppo":
        raccogliFoglie(definizione.campi, eOggetto(valore) ? valore : {}, chiave, voce, foglie);
        break;
      case "importo_o_percentuale":
        metti(chiave, voce, testoImportoOPercentuale(valore), valore);
        break;
      case "righe":
        if (Array.isArray(valore)) {
          valore.forEach((riga: unknown, indice) => {
            const contenuto = eOggetto(riga) ? riga : {};
            for (const colonna of definizione.colonne) {
              metti(`${chiave}.${indice}.${colonna.chiave}`, [...voce, `${definizione.nomeRiga} ${indice + 1}`, colonna.etichetta], testoLeggibile(colonna, contenuto[colonna.chiave]), contenuto[colonna.chiave]);
            }
          });
        }
        break;
      case "elenco":
        if (Array.isArray(valore)) {
          valore.forEach((elemento: unknown, indice) => {
            metti(`${chiave}.${indice}`, [...voce, `${definizione.nomeRiga} ${indice + 1}`], testoLeggibile(definizione.elemento, elemento), elemento);
          });
        }
        break;
      case "mappa":
        if (eOggetto(valore)) {
          for (const [nome, elemento] of Object.entries(valore)) {
            metti(`${chiave}.${nome}`, [...voce, nome], testoLeggibile(definizione.valore, elemento), elemento);
          }
        }
        break;
      case "fisso":
        metti(chiave, voce, valore === undefined ? ASSENTE : JSON.stringify(valore).slice(0, 200), valore);
        break;
      default:
        metti(chiave, voce, testoLeggibile(definizione, valore), valore);
    }
  }
}

/** Che cosa cambia da `prima` a `dopo`, voce per voce, e quante voci restano uguali. */
export function differenze(campi: readonly CampoForma[], prima: Oggetto | null | undefined, dopo: Oggetto): { cambi: Differenza[]; invariati: number } {
  const vecchie = new Map<string, Foglia>();
  const nuove = new Map<string, Foglia>();
  raccogliFoglie(campi, prima ?? {}, PREFISSO, [], vecchie);
  raccogliFoglie(campi, dopo, PREFISSO, [], nuove);
  const cambi: Differenza[] = [];
  let invariati = 0;
  for (const [chiave, nuova] of nuove) {
    const vecchia = vecchie.get(chiave);
    if (vecchia ? vecchia.grezzo === nuova.grezzo : nuova.grezzo === "null") invariati += 1;
    else if (!vecchia) cambi.push({ chiave, voce: nuova.voce, prima: ASSENTE, dopo: nuova.testo, tipo: "aggiunto" });
    else cambi.push({ chiave, voce: nuova.voce, prima: vecchia.testo, dopo: nuova.testo, tipo: "cambiato" });
  }
  for (const [chiave, vecchia] of vecchie) {
    if (!nuove.has(chiave) && vecchia.grezzo !== "null") cambi.push({ chiave, voce: vecchia.voce, prima: vecchia.testo, dopo: ASSENTE, tipo: "tolto" });
  }
  return { cambi, invariati };
}

// ── I controlli del motore dei conti ─────────────────────────────────────────────────────────

export interface EsitoControllo {
  /** Errori: la versione non si può salvare. */
  errori: string[];
  /** Avvisi: si può salvare, ma va letto. */
  avvisi: string[];
}

/**
 * I controlli della versione nuova. Per i gruppi del Calcolo ROI il motore vuole calcolo, vendite e
 * imposte insieme: gli altri due gruppi si prendono dai valori d'esempio, che sono validi, così
 * gli errori riguardano solo il gruppo che si sta cambiando.
 */
export function controllaVersione(controllo: ControlloGruppo | undefined, valore: Oggetto, validoDal: string): EsitoControllo {
  const gruppo = { ...valore, validiDal: validoDal };
  const base = { calcolo: PARAMETRI_ESEMPIO.calcolo, vendite: PARAMETRI_ESEMPIO.vendite, imposte: PARAMETRI_ESEMPIO.imposte };
  let controlli: readonly Controllo[] = [];
  switch (controllo) {
    case "calcolo":
      controlli = controllaParametriCalcoloRoi({ ...base, calcolo: gruppo });
      break;
    case "vendite":
      controlli = controllaParametriCalcoloRoi({ ...base, vendite: gruppo });
      break;
    case "imposte":
      controlli = controllaParametriCalcoloRoi({ ...base, imposte: gruppo });
      break;
    case "max_veloce":
      controlli = controllaParametriMaxVeloce(gruppo);
      break;
    case "renovation":
      controlli = controllaParametriRenovation(gruppo);
      break;
    case "aste": {
      const errori: string[] = [];
      const { offertaMinima, ribasso } = valore;
      if (typeof offertaMinima !== "number" || offertaMinima <= 0 || offertaMinima > 1) errori.push("L'offerta minima deve essere una percentuale del prezzo base tra 1% e 100%.");
      if (typeof ribasso !== "number" || ribasso < 0 || ribasso >= 1) errori.push("Il ribasso deve essere una percentuale tra 0% e 99%.");
      return { errori, avvisi: [] };
    }
    default:
      return { errori: [], avvisi: [] };
  }
  return {
    errori: controlli.filter((c) => c.livello === "errore").map((c) => c.messaggio),
    avvisi: controlli.filter((c) => c.livello !== "errore").map((c) => c.messaggio),
  };
}

/** Il testo su cui si calcola l'impronta dell'anteprima: chiavi in ordine, sempre uguale. */
export function testoCanonico(valore: unknown): string {
  if (Array.isArray(valore)) return `[${valore.map(testoCanonico).join(",")}]`;
  if (eOggetto(valore)) {
    return `{${Object.keys(valore)
      .sort()
      .filter((chiave) => valore[chiave] !== undefined)
      .map((chiave) => `${JSON.stringify(chiave)}:${testoCanonico(valore[chiave])}`)
      .join(",")}}`;
  }
  return JSON.stringify(valore ?? null);
}

// ── Le versioni nel tempo ────────────────────────────────────────────────────────────────────

export interface VersioneNelTempo {
  id: string;
  /** AAAA-MM-GG */
  validoDal: string;
  /** Data e ora d'inserimento (testo di Postgres o ISO). */
  creatoIl: string;
}

export type StatoVersione = "in_vigore" | "futura" | "superata";

function istante(testo: string): number {
  const numero = Date.parse(testo);
  return Number.isNaN(numero) ? 0 : numero;
}

/** La versione che vale a `oggi`: la più recente già iniziata; a pari data, l'ultima inserita. */
export function versioneInVigore<T extends VersioneNelTempo>(versioni: readonly T[], oggi: string): T | null {
  let scelta: T | null = null;
  for (const versione of versioni) {
    if (versione.validoDal > oggi) continue;
    if (
      scelta === null ||
      versione.validoDal > scelta.validoDal ||
      (versione.validoDal === scelta.validoDal && istante(versione.creatoIl) > istante(scelta.creatoIl))
    ) {
      scelta = versione;
    }
  }
  return scelta;
}

export function statoVersione(versione: VersioneNelTempo, inVigore: VersioneNelTempo | null, oggi: string): StatoVersione {
  if (versione.validoDal > oggi) return "futura";
  return inVigore?.id === versione.id ? "in_vigore" : "superata";
}

/** La prossima versione già decisa (la prima con data futura), se c'è. */
export function prossimaVersione<T extends VersioneNelTempo>(versioni: readonly T[], oggi: string): T | null {
  let scelta: T | null = null;
  for (const versione of versioni) {
    if (versione.validoDal <= oggi) continue;
    if (scelta === null || versione.validoDal < scelta.validoDal) scelta = versione;
  }
  return scelta;
}

// ── Nomi dei campi e controlli della data ───────────────────────────────────────────────────

/**
 * Il nome leggibile di ogni campo del modulo («Regimi d'acquisto › Società › Aliquota»), righe
 * comprese: serve al riepilogo degli errori in testa al modulo.
 */
export function nomiDeiCampi(campi: readonly CampoForma[], valori: Readonly<Record<string, string>>): Record<string, string> {
  const nomi: Record<string, string> = { validoDal: "Valido dal", nota: "Nota" };
  const visita = (elenco: readonly CampoForma[], prefisso: string, voci: readonly string[]) => {
    for (const definizione of elenco) {
      const base = `${prefisso}.${definizione.chiave}`;
      const voce = [...voci, definizione.etichetta];
      switch (definizione.tipo) {
        case "gruppo":
          visita(definizione.campi, base, voce);
          break;
        case "importo_o_percentuale":
          nomi[`${base}.tipo`] = voce.join(" › ");
          nomi[`${base}.valore`] = voce.join(" › ");
          break;
        case "righe":
          for (const indice of righeDelModulo(valori, base)) {
            for (const colonna of definizione.colonne) {
              nomi[`${base}.${indice}.${colonna.chiave}`] = [...voce, `${definizione.nomeRiga} ${indice + 1}`, colonna.etichetta].join(" › ");
            }
          }
          break;
        case "elenco":
          for (const indice of righeDelModulo(valori, base)) nomi[`${base}.${indice}`] = [...voce, `${definizione.nomeRiga} ${indice + 1}`].join(" › ");
          break;
        case "mappa":
          for (const indice of righeDelModulo(valori, base)) {
            const riga = [...voce, `${definizione.nomeRiga} ${indice + 1}`];
            nomi[`${base}.${indice}.chiave`] = [...riga, definizione.etichettaChiave].join(" › ");
            nomi[`${base}.${indice}.valore`] = [...riga, definizione.valore.etichetta].join(" › ");
          }
          break;
        case "fisso":
          break;
        default:
          nomi[base] = voce.join(" › ");
      }
    }
  };
  visita(campi, PREFISSO, []);
  return nomi;
}

function dataLeggibile(data: string): string {
  const [anno, mese, giorno] = data.split("-");
  return `${giorno}/${mese}/${anno}`;
}

/**
 * Che cosa vuol dire la data scelta, rispetto a oggi e alle versioni che ci sono già: le date
 * assurde sono errori, quelle passate o già usate sono avvisi da leggere prima di salvare.
 */
export function controllaData(validoDal: string, oggi: string, versioni: readonly VersioneNelTempo[]): EsitoControllo {
  const errori: string[] = [];
  const avvisi: string[] = [];
  const limite = `${Number(oggi.slice(0, 4)) + 10}${oggi.slice(4)}`;
  if (validoDal < "2000-01-01") errori.push("La data di validità è troppo lontana: scrivi una data dal 2000 in poi.");
  if (validoDal > limite) errori.push("La data di validità è oltre dieci anni da oggi: controlla l'anno.");
  if (errori.length > 0) return { errori, avvisi };
  if (validoDal < oggi) {
    avvisi.push(`Vale dal ${dataLeggibile(validoDal)}, una data passata: i conti che usano i parametri in vigore da quel giorno in poi cambiano.`);
  }
  if (versioni.some((versione) => versione.validoDal === validoDal)) {
    avvisi.push(`C'è già una versione che vale dal ${dataLeggibile(validoDal)}: da quel giorno vale questa nuova, l'ultima inserita.`);
  }
  const successiva = versioni.filter((versione) => versione.validoDal > validoDal).sort((a, b) => a.validoDal.localeCompare(b.validoDal))[0];
  if (successiva) {
    avvisi.push(`Dal ${dataLeggibile(successiva.validoDal)} vale già un'altra versione: questa vale solo fino al giorno prima.`);
  }
  return { errori, avvisi };
}
