// Cessione del preliminare (facoltativa).
// Firmiamo un preliminare a prezzo P versando la caparra; poi cediamo il contratto a chi subentra.
// V è il prezzo finale che il cessionario accetta di pagare in totale: al venditore va il residuo
// (P - caparra), a noi il resto. Modello da confermare: vedi LEGGIMI.md.
import { avviso, elenco, errore } from "./controlli";
import { roiDa } from "./formule";
import { numeroValido } from "./numeri";
import { cercaUltimoSopraSoglia } from "./risolutore";
import type { Controllo, ImportoOPercentuale } from "./tipi";

/** Costo del denaro: tasso annuo × esposizione × mesi / 12, oppure un importo. */
export type CostoDenaroCessione =
  | {
      tipo: "tasso";
      tassoAnnuo: number;
      mesi: number;
      /** Capitale esposto. Vuoto = versato al preliminare + lavori. */
      esposizione?: number | null;
    }
  | { tipo: "importo"; valore: number };

export interface InputCessionePreliminare {
  /** P: prezzo del preliminare. */
  prezzoPreliminare: number | null;
  caparra: number | null;
  notaioRegistrazione?: number | null;
  /** L'utile minimo che vogliamo: serve al prezzo massimo del preliminare. */
  utileMinimo?: number | null;
  /** Agenzia al preliminare: importo, o percentuale sul prezzo del preliminare. */
  agenziaPreliminare?: ImportoOPercentuale | null;
  lavori?: number | null;
  /** V: quanto vale il contratto per chi subentra (il prezzo finale che paga in totale). */
  valoreCessione: number | null;
  /** Provvigione sulla cessione: importo, o percentuale sul valore di cessione. */
  provvigioneCessione?: ImportoOPercentuale | null;
  costoDenaro?: CostoDenaroCessione | null;
}

export type CodiceControlloCessione = "dati_mancanti" | "dati_non_validi" | "voci_non_compilate" | "caparra_oltre_prezzo" | "utile_minimo_non_raggiungibile";

export interface ContoCessione {
  caparra: number;
  notaioRegistrazione: number;
  agenziaPreliminare: number;
  /** Caparra + notaio e registrazione + agenzia al preliminare. */
  versatoAlPreliminare: number;
  /** V - (P - caparra). */
  incassoAllaCessione: number;
  lavori: number;
  provvigione: number;
  /** Capitale su cui si calcola il costo del denaro (null se il costo è un importo). */
  esposizione: number | null;
  costoDenaro: number;
  /** Incasso - versato - lavori - provvigione - costo del denaro. */
  utile: number;
  /** Utile / (versato + lavori + provvigione + costo del denaro). */
  roi: number | null;
}

export interface RisultatoCessionePreliminare {
  /** Null se mancano prezzo del preliminare, caparra o valore di cessione. */
  conto: ContoCessione | null;
  /** Il prezzo del preliminare più alto che dà ancora l'utile minimo. */
  prezzoMaxPreliminare: number | null;
  controlli: Controllo<CodiceControlloCessione>[];
}

function importoOPercentuale(voce: ImportoOPercentuale | null | undefined, base: number): number {
  if (voce === null || voce === undefined) return 0;
  const valore = numeroValido(voce.valore) ?? 0;
  return voce.tipo === "percentuale" ? base * valore : valore;
}

/** Il conto della cessione a un dato prezzo del preliminare. */
function contoAlPrezzo(input: InputCessionePreliminare, prezzo: number, caparra: number, valore: number): ContoCessione {
  const notaioRegistrazione = numeroValido(input.notaioRegistrazione) ?? 0;
  const agenziaPreliminare = importoOPercentuale(input.agenziaPreliminare, prezzo);
  const versatoAlPreliminare = caparra + notaioRegistrazione + agenziaPreliminare;
  // Il cessionario paga al venditore il residuo (P - caparra) e a noi il resto di V.
  const incassoAllaCessione = valore - (prezzo - caparra);
  const lavori = numeroValido(input.lavori) ?? 0;
  const provvigione = importoOPercentuale(input.provvigioneCessione, valore);

  let esposizione: number | null = null;
  let costoDenaro = 0;
  const denaro = input.costoDenaro;
  if (denaro?.tipo === "tasso") {
    esposizione = numeroValido(denaro.esposizione) ?? versatoAlPreliminare + lavori;
    costoDenaro = ((numeroValido(denaro.tassoAnnuo) ?? 0) * esposizione * (numeroValido(denaro.mesi) ?? 0)) / 12;
  } else if (denaro?.tipo === "importo") {
    costoDenaro = numeroValido(denaro.valore) ?? 0;
  }

  const utile = incassoAllaCessione - versatoAlPreliminare - lavori - provvigione - costoDenaro;
  return {
    caparra,
    notaioRegistrazione,
    agenziaPreliminare,
    versatoAlPreliminare,
    incassoAllaCessione,
    lavori,
    provvigione,
    esposizione,
    costoDenaro,
    utile,
    roi: roiDa(utile, versatoAlPreliminare + lavori + provvigione + costoDenaro),
  };
}

export function calcolaCessionePreliminare(input: InputCessionePreliminare): RisultatoCessionePreliminare {
  const controlli: Controllo<CodiceControlloCessione>[] = [];
  const prezzo = numeroValido(input.prezzoPreliminare);
  const caparra = numeroValido(input.caparra);
  const valore = numeroValido(input.valoreCessione);
  const utileMinimo = numeroValido(input.utileMinimo);

  const mancanti: string[] = [];
  if (prezzo === null) mancanti.push("prezzo del preliminare");
  if (caparra === null) mancanti.push("caparra");
  if (valore === null) mancanti.push("valore di cessione");
  if (mancanti.length > 0) controlli.push(errore("dati_mancanti", `Mancano: ${elenco(mancanti)}.`));

  const negativi: string[] = [];
  if (prezzo !== null && prezzo < 0) negativi.push("prezzo del preliminare");
  if (caparra !== null && caparra < 0) negativi.push("caparra");
  if (valore !== null && valore < 0) negativi.push("valore di cessione");
  if (negativi.length > 0) controlli.push(errore("dati_non_validi", `Non possono essere negativi: ${elenco(negativi)}.`));

  const denaro = input.costoDenaro;
  if (denaro?.tipo === "tasso" && (!(denaro.tassoAnnuo >= 0) || !(denaro.mesi >= 0))) {
    controlli.push(errore("dati_non_validi", "Tasso e mesi del costo del denaro non possono essere negativi."));
  }

  const vuote: string[] = [];
  if (numeroValido(input.notaioRegistrazione) === null) vuote.push("notaio e registrazione");
  if (input.agenziaPreliminare === null || input.agenziaPreliminare === undefined) vuote.push("agenzia al preliminare");
  if (numeroValido(input.lavori) === null) vuote.push("lavori");
  if (input.provvigioneCessione === null || input.provvigioneCessione === undefined) vuote.push("provvigione sulla cessione");
  if (denaro === null || denaro === undefined) vuote.push("costo del denaro");
  if (vuote.length > 0) {
    controlli.push(
      avviso("voci_non_compilate", `Voci non compilate: ${elenco(vuote)}. Contano zero: se la spesa non c'è, scrivi 0.`),
    );
  }

  if (prezzo !== null && caparra !== null && caparra > prezzo) {
    controlli.push(avviso("caparra_oltre_prezzo", "La caparra supera il prezzo del preliminare."));
  }

  const calcolabile = controlli.every((controllo) => controllo.livello !== "errore");
  if (!calcolabile || prezzo === null || caparra === null || valore === null) {
    return { conto: null, prezzoMaxPreliminare: null, controlli };
  }

  const conto = contoAlPrezzo(input, prezzo, caparra, valore);
  // Prezzo massimo del preliminare: l'utile scende al crescere di P, si cerca dove vale l'utile minimo.
  const prezzoMaxPreliminare =
    utileMinimo === null
      ? null
      : cercaUltimoSopraSoglia((prova) => contoAlPrezzo(input, prova, caparra, valore).utile, utileMinimo);
  if (utileMinimo !== null && prezzoMaxPreliminare === null) {
    controlli.push(
      avviso("utile_minimo_non_raggiungibile", "Nemmeno con un preliminare a prezzo zero si arriva all'utile minimo."),
    );
  }
  return { conto, prezzoMaxPreliminare, controlli };
}
