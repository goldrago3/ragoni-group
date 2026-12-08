// Vendita delle unità finali nei tre scenari.
// Peggiore = prezzo × coefficiente del peggiore, per difetto al multiplo; target = prezzo atteso;
// migliore = listino = prezzo × coefficiente del listino, per eccesso al multiplo.
import { arrotondaPerDifetto, arrotondaPerEccesso, dividi, numeroValido } from "./numeri";
import type { ParametriVendite } from "./parametri";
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
  /** Somma per scenario delle unità con un prezzo. Null se nessuna unità ha un prezzo. */
  totali: PerScenario<number | null>;
  /** Unità senza prezzo atteso: non contano nella vendita. */
  unitaSenzaPrezzo: string[];
  /** Unità con un prezzo negativo: non contano nella vendita. */
  unitaConPrezzoNegativo: string[];
}

/** Prezzo dell'unità nello scenario peggiore. */
export function prezzoPeggiore(prezzo: number, parametri: ParametriVendite): number {
  return arrotondaPerDifetto(prezzo * parametri.coefficientePeggiore, parametri.arrotondamentoPeggiore);
}

/** Prezzo di listino dell'unità (scenario migliore). */
export function prezzoListino(prezzo: number, parametri: ParametriVendite): number {
  return arrotondaPerEccesso(prezzo * parametri.coefficienteListino, parametri.arrotondamentoListino);
}

/** Prezzi delle unità e vendita totale nei tre scenari. */
export function calcolaVendite(unita: readonly UnitaFinale[], parametri: ParametriVendite): RisultatoVendite {
  const righe: VenditaUnita[] = [];
  const unitaSenzaPrezzo: string[] = [];
  const unitaConPrezzoNegativo: string[] = [];
  let peggiore = 0;
  let target = 0;
  let migliore = 0;
  let conPrezzo = 0;

  for (const voce of unita) {
    const mq = numeroValido(voce.mq);
    const prezzo = numeroValido(voce.prezzo);
    if (prezzo === null) unitaSenzaPrezzo.push(voce.nome);
    else if (prezzo < 0) unitaConPrezzoNegativo.push(voce.nome);
    const valido = prezzo !== null && prezzo >= 0;

    const riga: VenditaUnita = {
      nome: voce.nome,
      mq,
      prezzo,
      peggiore: valido ? prezzoPeggiore(prezzo, parametri) : null,
      listino: valido ? prezzoListino(prezzo, parametri) : null,
      euroMq: valido && mq !== null && mq > 0 ? dividi(prezzo, mq) : null,
    };
    righe.push(riga);

    if (valido) {
      conPrezzo += 1;
      peggiore += riga.peggiore ?? 0;
      target += prezzo;
      migliore += riga.listino ?? 0;
    }
  }

  const totali: PerScenario<number | null> =
    conPrezzo === 0 ? { peggiore: null, target: null, migliore: null } : { peggiore, target, migliore };
  return { unita: righe, totali, unitaSenzaPrezzo, unitaConPrezzoNegativo };
}
