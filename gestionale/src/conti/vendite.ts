// Vendita delle unità finali nei tre scenari.
// Peggiore = prezzo × coefficiente del peggiore, per difetto al multiplo; target = prezzo atteso;
// migliore = listino = prezzo × coefficiente del listino, per eccesso al multiplo.
import { eOggetto } from "./controlli";
import { arrotondaPerDifetto, arrotondaPerEccesso, dividi, numeroValido, statoNumero } from "./numeri";
import { controllaParametriVendite, type ParametriVendite } from "./parametri";
import type { PerScenario } from "./tipi";

export interface UnitaFinale {
  nome: string;
  mq?: number | null;
  /** Prezzo atteso (scenario target). Null = non ancora stimato. */
  prezzo: number | null;
}

export interface VenditaUnita {
  nome: string;
  mq: number | null;
  prezzo: number | null;
  peggiore: number | null;
  listino: number | null;
  /** Prezzo atteso al mq. */
  euroMq: number | null;
}

export interface RisultatoVendite {
  unita: VenditaUnita[];
  /**
   * Somma per scenario delle unità con un prezzo. Null se nessuna unità ha un prezzo; peggiore e
   * migliore null anche se i parametri delle vendite non sono validi.
   */
  totali: PerScenario<number | null>;
  /** Unità senza prezzo atteso: non contano nella vendita. */
  unitaSenzaPrezzo: string[];
  /** Unità con un prezzo negativo: non contano nella vendita. */
  unitaConPrezzoNegativo: string[];
  /** Unità con un prezzo scritto ma non numerico (testo, NaN, infinito): non contano nella vendita. */
  unitaConPrezzoNonValido: string[];
  /** Voci dell'elenco che non sono un'unità (es. null): «unità 3». Non contano nella vendita. */
  unitaNonValide: string[];
}

/** Prezzo dell'unità nello scenario peggiore. Vuole parametri validi (vedi controllaParametriVendite). */
export function prezzoPeggiore(prezzo: number, parametri: ParametriVendite): number {
  return arrotondaPerDifetto(prezzo * parametri.coefficientePeggiore, parametri.arrotondamentoPeggiore);
}

/** Prezzo di listino dell'unità (scenario migliore). Vuole parametri validi (vedi controllaParametriVendite). */
export function prezzoListino(prezzo: number, parametri: ParametriVendite): number {
  return arrotondaPerEccesso(prezzo * parametri.coefficienteListino, parametri.arrotondamentoListino);
}

/**
 * Prezzi delle unità e vendita totale nei tre scenari. L'elenco arriva anche da un JSON salvato:
 * le voci che non sono unità si saltano e si elencano, senza eccezioni. Con parametri null o non
 * validi si somma solo il target (i prezzi attesi): peggiore e listino restano null.
 */
export function calcolaVendite(unita: readonly UnitaFinale[], parametri: ParametriVendite | null): RisultatoVendite {
  const parametriValidi = parametri !== null && controllaParametriVendite(parametri).length === 0;
  const righe: VenditaUnita[] = [];
  const unitaSenzaPrezzo: string[] = [];
  const unitaConPrezzoNegativo: string[] = [];
  const unitaConPrezzoNonValido: string[] = [];
  const unitaNonValide: string[] = [];
  let peggiore = 0;
  let target = 0;
  let migliore = 0;
  let conPrezzo = 0;

  const elencoUnita: readonly unknown[] = Array.isArray(unita) ? unita : [];
  elencoUnita.forEach((voce, indice) => {
    if (!eOggetto(voce)) {
      unitaNonValide.push(`unità ${indice + 1}`);
      return;
    }
    const nome = typeof voce.nome === "string" && voce.nome.trim() !== "" ? voce.nome : `Unità ${indice + 1}`;
    const mq = numeroValido(voce.mq);
    const prezzo = numeroValido(voce.prezzo);
    const statoPrezzo = statoNumero(voce.prezzo);
    if (statoPrezzo === "mancante") unitaSenzaPrezzo.push(nome);
    else if (statoPrezzo === "non_valido") unitaConPrezzoNonValido.push(nome);
    else if (prezzo !== null && prezzo < 0) unitaConPrezzoNegativo.push(nome);
    const valido = prezzo !== null && prezzo >= 0;

    const riga: VenditaUnita = {
      nome,
      mq,
      prezzo,
      peggiore: valido && parametriValidi ? prezzoPeggiore(prezzo, parametri) : null,
      listino: valido && parametriValidi ? prezzoListino(prezzo, parametri) : null,
      euroMq: valido && mq !== null && mq > 0 ? dividi(prezzo, mq) : null,
    };
    righe.push(riga);

    if (valido) {
      conPrezzo += 1;
      peggiore += riga.peggiore ?? 0;
      target += prezzo;
      migliore += riga.listino ?? 0;
    }
  });

  const totali: PerScenario<number | null> =
    conPrezzo === 0
      ? { peggiore: null, target: null, migliore: null }
      : { peggiore: parametriValidi ? peggiore : null, target, migliore: parametriValidi ? migliore : null };
  return { unita: righe, totali, unitaSenzaPrezzo, unitaConPrezzoNegativo, unitaConPrezzoNonValido, unitaNonValide };
}
