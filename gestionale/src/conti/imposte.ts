// Imposte d'acquisto. Ogni regime è una regola generica nei parametri (base, aliquota, coefficiente,
// minimo, fisse, IVA): se cambia la legge si cambiano i parametri, non questo file.
import { testoPercentuale } from "./controlli";
import { numeroValido } from "./numeri";
import type { ParametriImposte, RegimeAcquisto } from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type EtichettaStimaFiscale } from "./tipi";

export interface DatiImposteAcquisto {
  regime: RegimeAcquisto;
  /** Prezzo d'acquisto in euro. */
  prezzo: number;
  /** Rendita catastale (non rivalutata). Null o zero = manca. */
  renditaCatastale: number | null;
}

export interface RisultatoImposte {
  etichetta: EtichettaStimaFiscale;
  regime: RegimeAcquisto;
  /** La base su cui si è calcolata la parte proporzionale. */
  tipoBase: "prezzo" | "valore_catastale";
  base: number;
  /** Vero se la regola voleva il valore catastale ma mancava la rendita: imposte stimate sul prezzo. */
  stimataSulPrezzo: boolean;
  /** Parte proporzionale (registro), minimo compreso. */
  proporzionale: number;
  minimoApplicato: boolean;
  iva: number;
  fisse: { nome: string; importo: number }[];
  totale: number;
  avvisi: string[];
}

/**
 * Calcola le imposte d'acquisto di un regime.
 * Totale = max(minimo, base × aliquota) + prezzo × IVA + imposte fisse.
 * Con base 'valore_catastale' la base è rendita × coefficiente (prezzo-valore); se la rendita manca
 * la base diventa il prezzo e il risultato è segnato come stima.
 */
export function calcolaImposteAcquisto(dati: DatiImposteAcquisto, parametri: ParametriImposte): RisultatoImposte {
  const prezzo = numeroValido(dati.prezzo) ?? 0;
  // Parametri arrivati incompleti (es. da un salvataggio vecchio): niente eccezioni, un avviso e zero.
  const regola = parametri.regimi[dati.regime] as ParametriImposte["regimi"][RegimeAcquisto] | undefined;
  if (regola === undefined) {
    return {
      etichetta: ETICHETTA_STIMA_FISCALE,
      regime: dati.regime,
      tipoBase: "prezzo",
      base: prezzo,
      stimataSulPrezzo: false,
      proporzionale: 0,
      minimoApplicato: false,
      iva: 0,
      fisse: [],
      totale: 0,
      avvisi: ["Mancano i parametri delle imposte per questo regime: imposte non calcolate."],
    };
  }
  const rendita = numeroValido(dati.renditaCatastale);
  const avvisi: string[] = [];

  let tipoBase: RisultatoImposte["tipoBase"] = "prezzo";
  let base = prezzo;
  let stimataSulPrezzo = false;

  if (regola.base === "valore_catastale") {
    const coefficiente = regola.coefficienteCatastale;
    if (rendita !== null && rendita > 0 && coefficiente !== null && coefficiente > 0) {
      tipoBase = "valore_catastale";
      base = rendita * coefficiente;
    } else {
      stimataSulPrezzo = true;
      avvisi.push(
        coefficiente === null || coefficiente <= 0
          ? "Manca il coefficiente catastale nei parametri: imposte stimate sul prezzo."
          : `Manca la rendita catastale: imposte stimate al ${testoPercentuale(regola.aliquota, 1)} sul prezzo.`,
      );
    }
  }

  const proporzionaleSenzaMinimo = base * regola.aliquota;
  const proporzionale = Math.max(regola.minimo, proporzionaleSenzaMinimo);
  const minimoApplicato = proporzionale > proporzionaleSenzaMinimo;
  const iva = prezzo * regola.iva;
  const fisse = regola.fisse.map((fissa) => ({ nome: fissa.nome, importo: fissa.importo }));
  const totale = proporzionale + iva + fisse.reduce((somma, fissa) => somma + fissa.importo, 0);

  return {
    etichetta: ETICHETTA_STIMA_FISCALE,
    regime: dati.regime,
    tipoBase,
    base,
    stimataSulPrezzo,
    proporzionale,
    minimoApplicato,
    iva,
    fisse,
    totale,
    avvisi,
  };
}
