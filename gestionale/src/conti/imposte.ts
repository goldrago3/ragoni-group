// Imposte d'acquisto. Ogni regime è una regola generica nei parametri (base, aliquota, coefficiente,
// minimo, fisse, IVA): se cambia la legge si cambiano i parametri, non questo file.
import { eOggetto, testoPercentuale } from "./controlli";
import { numeroValido, statoNumero } from "./numeri";
import {
  controllaRegolaImposte,
  NOMI_REGIMI,
  type ParametriImposte,
  type RegimeAcquisto,
  type RegolaImposteAcquisto,
} from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type EtichettaStimaFiscale } from "./tipi";

export interface DatiImposteAcquisto {
  regime: RegimeAcquisto;
  /** Prezzo d'acquisto in euro. Null = manca: le imposte non si calcolano. */
  prezzo: number | null;
  /** Rendita catastale (non rivalutata). Null o zero = manca; negativa o non numerica = non valida. */
  renditaCatastale: number | null;
}

export interface RisultatoImposte {
  etichetta: EtichettaStimaFiscale;
  regime: RegimeAcquisto;
  /** La base su cui si è calcolata la parte proporzionale. */
  tipoBase: "prezzo" | "valore_catastale";
  /** Null se le imposte non si calcolano (vedi gli avvisi). */
  base: number | null;
  /** Vero se la regola voleva il valore catastale ma mancava la rendita: imposte stimate sul prezzo. */
  stimataSulPrezzo: boolean;
  /** Parte proporzionale (registro), minimo compreso. */
  proporzionale: number | null;
  minimoApplicato: boolean;
  iva: number | null;
  fisse: { nome: string; importo: number }[];
  /** Il totale. Null se mancano dati o parametri: le imposte non valgono zero, non si sanno. */
  totale: number | null;
  avvisi: string[];
}

/** L'avviso delle imposte stimate sul prezzo perché manca la rendita (lo usa anche il Calcolo ROI). */
export function messaggioSenzaRendita(aliquota: number): string {
  return `Manca la rendita catastale: imposte stimate al ${testoPercentuale(aliquota, 1)} sul prezzo.`;
}

/**
 * Calcola le imposte d'acquisto di un regime.
 * Totale = max(minimo, base × aliquota) + prezzo × IVA + imposte fisse.
 * Con base 'valore_catastale' la base è rendita × coefficiente (prezzo-valore); se la rendita manca
 * la base diventa il prezzo e il risultato è segnato come stima. Con prezzo mancante, rendita non
 * valida o parametri incompleti il totale è null, con l'avviso che spiega perché: mai un'eccezione.
 */
export function calcolaImposteAcquisto(dati: DatiImposteAcquisto, parametri: ParametriImposte): RisultatoImposte {
  const nonCalcolate = (tipoBase: RisultatoImposte["tipoBase"], avvisi: string[]): RisultatoImposte => ({
    etichetta: ETICHETTA_STIMA_FISCALE,
    regime: dati.regime,
    tipoBase,
    base: null,
    stimataSulPrezzo: false,
    proporzionale: null,
    minimoApplicato: false,
    iva: null,
    fisse: [],
    totale: null,
    avvisi,
  });

  // Parametri arrivati incompleti (es. da un salvataggio vecchio): niente eccezioni, imposte non calcolate.
  // Si leggono solo le chiavi proprie: un regime come «toString» non deve pescare dal prototipo.
  const regimi: unknown = eOggetto(parametri) ? parametri.regimi : undefined;
  const regola: unknown = eOggetto(regimi) && Object.hasOwn(regimi, dati.regime) ? regimi[dati.regime] : undefined;
  const nomeRegime = Object.hasOwn(NOMI_REGIMI, dati.regime) ? NOMI_REGIMI[dati.regime] : String(dati.regime);
  const problemi = controllaRegolaImposte(regola, nomeRegime);
  if (problemi.length > 0) {
    return nonCalcolate("prezzo", [...problemi.map((problema) => problema.messaggio), "Imposte non calcolate."]);
  }
  // Da qui la regola ha la forma giusta: controllaRegolaImposte l'ha appena verificata.
  const valida = regola as RegolaImposteAcquisto;

  const prezzo = numeroValido(dati.prezzo);
  if (prezzo === null || prezzo < 0) {
    return nonCalcolate(valida.base, [
      statoNumero(dati.prezzo) === "mancante"
        ? "Manca il prezzo: imposte non calcolate."
        : "Il prezzo non è valido (deve essere un numero non negativo): imposte non calcolate.",
    ]);
  }

  const avvisi: string[] = [];
  let tipoBase: RisultatoImposte["tipoBase"] = "prezzo";
  let base = prezzo;
  let stimataSulPrezzo = false;

  if (valida.base === "valore_catastale") {
    const rendita = numeroValido(dati.renditaCatastale);
    if (statoNumero(dati.renditaCatastale) === "non_valido" || (rendita !== null && rendita < 0)) {
      return nonCalcolate("valore_catastale", [
        "La rendita catastale non è valida (deve essere un numero maggiore di zero): imposte non calcolate.",
      ]);
    }
    if (rendita !== null && rendita > 0) {
      tipoBase = "valore_catastale";
      // Il controllo della regola garantisce un coefficiente positivo con questa base.
      base = rendita * (valida.coefficienteCatastale ?? 0);
    } else {
      stimataSulPrezzo = true;
      avvisi.push(messaggioSenzaRendita(valida.aliquota));
    }
  }

  const proporzionaleSenzaMinimo = base * valida.aliquota;
  const proporzionale = Math.max(valida.minimo, proporzionaleSenzaMinimo);
  const minimoApplicato = proporzionale > proporzionaleSenzaMinimo;
  const iva = prezzo * valida.iva;
  const fisse = valida.fisse.map((fissa) => ({ nome: fissa.nome, importo: fissa.importo }));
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
