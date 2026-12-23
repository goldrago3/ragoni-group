// Vendita delle unità finali nei due scenari del Calcolo ROI, come il blocco UNITA' del foglio:
// INPUT = il prezzo di chiusura realistico; TARGET = l'input; BEST = input × fattore, per eccesso
// al multiplo (nel foglio +2% ai 5.000), oppure il numero scritto a mano sopra la formula.
import { eOggetto } from "./controlli";
import { arrotondaPerDifetto, arrotondaPerEccesso, dividi, numeroValido, statoNumero } from "./numeri";
import { controllaParametriVendite, type ParametriVendite } from "./parametri";
import type { PerScenarioRoi } from "./tipi";

export interface UnitaFinale {
  nome: string;
  mq?: number | null;
  /** Prezzo di chiusura realistico (colonna INPUT): è il TARGET. Null o zero = non ancora stimato. */
  prezzo: number | null;
  /** Il BEST scritto a mano sopra la formula. Null = si calcola dal prezzo. */
  prezzoMigliore?: number | null;
}

export interface VenditaUnita {
  nome: string;
  mq: number | null;
  /** Il prezzo com'è stato scritto (colonna INPUT). */
  prezzo: number | null;
  /** Colonna TARGET: il prezzo, oppure null se manca o è zero (la cella vuota del foglio). */
  target: number | null;
  /** Colonna BEST: scritto a mano, oppure prezzo × fattore per eccesso al multiplo. */
  migliore: number | null;
  miglioreScrittoAMano: boolean;
  /** Prezzo target al mq dell'unità. */
  euroMq: number | null;
}

export interface RisultatoVendite {
  unita: VenditaUnita[];
  /**
   * Vendita totale per scenario (riga TOTALI). Null se nessuna unità ha un prezzo; il BEST è null
   * anche se a un'unità col prezzo manca il suo BEST (parametri delle vendite non validi).
   */
  totali: PerScenarioRoi<number | null>;
  /** Somma dei mq delle unità. */
  mq: number;
  /** Vendita al mq sui mq delle unità (riga €/mq). Null se i mq sono zero. */
  euroMq: PerScenarioRoi<number | null>;
  /** Unità senza prezzo (vuoto o zero): non contano nella vendita. */
  unitaSenzaPrezzo: string[];
  /** Unità con un prezzo negativo: non contano nella vendita. */
  unitaConPrezzoNegativo: string[];
  /** Unità con un prezzo scritto ma non numerico (testo, NaN, infinito): non contano nella vendita. */
  unitaConPrezzoNonValido: string[];
  /** Unità col BEST scritto a mano ma non valido (testo, negativo): vale quello calcolato. */
  unitaConMiglioreNonValido: string[];
  /** Unità col BEST scritto a mano più basso del TARGET: di solito è un errore di battitura. */
  unitaConMiglioreSottoTarget: string[];
  /** Voci dell'elenco che non sono un'unità (es. null): «unità 3». Non contano nella vendita. */
  unitaNonValide: string[];
}

/** Prezzo dell'unità nello scenario peggiore (vendite delle operazioni). Vuole parametri validi. */
export function prezzoPeggiore(prezzo: number, parametri: ParametriVendite): number {
  return arrotondaPerDifetto(prezzo * parametri.coefficientePeggiore, parametri.arrotondamentoPeggiore);
}

/** Il BEST di un'unità: prezzo × fattore, per eccesso al multiplo. Vuole parametri validi. */
export function prezzoListino(prezzo: number, parametri: ParametriVendite): number {
  return arrotondaPerEccesso(prezzo * parametri.coefficienteListino, parametri.arrotondamentoListino);
}

/** Lo stesso di prezzoListino, col nome che ha nel Calcolo ROI. */
export const prezzoMigliore = prezzoListino;

/**
 * Prezzi delle unità e vendita totale nei due scenari. L'elenco arriva anche da un JSON salvato:
 * le voci che non sono unità si saltano e si elencano, senza eccezioni. Con parametri null o non
 * validi il BEST si conosce solo dove è scritto a mano.
 */
export function calcolaVendite(unita: readonly UnitaFinale[], parametri: ParametriVendite | null): RisultatoVendite {
  const parametriValidi = parametri !== null && controllaParametriVendite(parametri).length === 0;
  const righe: VenditaUnita[] = [];
  const unitaSenzaPrezzo: string[] = [];
  const unitaConPrezzoNegativo: string[] = [];
  const unitaConPrezzoNonValido: string[] = [];
  const unitaConMiglioreNonValido: string[] = [];
  const unitaConMiglioreSottoTarget: string[] = [];
  const unitaNonValide: string[] = [];
  let target = 0;
  let migliore = 0;
  let mq = 0;
  let conTarget = 0;
  let conMigliore = 0;
  let senzaMigliore = 0;

  const elencoUnita: readonly unknown[] = Array.isArray(unita) ? unita : [];
  elencoUnita.forEach((voce, indice) => {
    if (!eOggetto(voce)) {
      unitaNonValide.push(`unità ${indice + 1}`);
      return;
    }
    const nome = typeof voce.nome === "string" && voce.nome.trim() !== "" ? voce.nome : `Unità ${indice + 1}`;
    const mqUnita = numeroValido(voce.mq);
    const prezzo = numeroValido(voce.prezzo);
    const statoPrezzo = statoNumero(voce.prezzo);
    if (statoPrezzo === "non_valido") unitaConPrezzoNonValido.push(nome);
    else if (prezzo !== null && prezzo < 0) unitaConPrezzoNegativo.push(nome);
    else if (prezzo === null || prezzo === 0) unitaSenzaPrezzo.push(nome);
    // Come nel foglio: un prezzo vuoto o zero lascia vuote le colonne TARGET e BEST.
    const prezzoTarget = prezzo !== null && prezzo > 0 ? prezzo : null;

    const scritto = numeroValido(voce.prezzoMigliore);
    const statoScritto = statoNumero(voce.prezzoMigliore);
    const scrittoValido = scritto !== null && scritto >= 0;
    if (statoScritto === "non_valido" || (scritto !== null && scritto < 0)) unitaConMiglioreNonValido.push(nome);
    const calcolato = prezzoTarget !== null && parametriValidi ? prezzoListino(prezzoTarget, parametri) : null;
    const prezzoBest = scrittoValido ? scritto : calcolato;
    if (scrittoValido && prezzoTarget !== null && scritto < prezzoTarget) unitaConMiglioreSottoTarget.push(nome);

    righe.push({
      nome,
      mq: mqUnita,
      prezzo,
      target: prezzoTarget,
      migliore: prezzoBest,
      miglioreScrittoAMano: scrittoValido,
      euroMq: prezzoTarget !== null && mqUnita !== null && mqUnita > 0 ? dividi(prezzoTarget, mqUnita) : null,
    });

    if (mqUnita !== null && mqUnita > 0) mq += mqUnita;
    if (prezzoTarget !== null) {
      conTarget += 1;
      target += prezzoTarget;
    }
    if (prezzoBest !== null) {
      conMigliore += 1;
      migliore += prezzoBest;
    } else if (prezzoTarget !== null) {
      senzaMigliore += 1;
    }
  });

  const totali: PerScenarioRoi<number | null> = {
    target: conTarget === 0 ? null : target,
    migliore: conMigliore === 0 || senzaMigliore > 0 ? null : migliore,
  };
  return {
    unita: righe,
    totali,
    mq,
    euroMq: {
      target: totali.target === null || mq === 0 ? null : dividi(totali.target, mq),
      migliore: totali.migliore === null || mq === 0 ? null : dividi(totali.migliore, mq),
    },
    unitaSenzaPrezzo,
    unitaConPrezzoNegativo,
    unitaConPrezzoNonValido,
    unitaConMiglioreNonValido,
    unitaConMiglioreSottoTarget,
    unitaNonValide,
  };
}
