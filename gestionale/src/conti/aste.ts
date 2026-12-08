// Aste: triage dei lotti vivi e statistiche degli esiti.
import { dividi, numeroValido } from "./numeri";

// ── Triage ──────────────────────────────────────────────────────────────────────────────────────

/**
 * verde: l'offerta minima è già entro il nostro prezzo limite.
 * giallo: rientra con un solo ribasso.
 * grigio: servono almeno due ribassi.
 * nd: manca un dato.
 */
export type ColoreTriage = "verde" | "giallo" | "grigio" | "nd";

/** Oltre questo numero di ribassi non si conta più. */
export const RIBASSI_MASSIMI = 10;

export interface InputTriageAsta {
  offertaMinima: number | null | undefined;
  /** Il nostro prezzo limite (dal Calcolo ROI). */
  prezzoLimite: number | null | undefined;
  /** Ribasso a ogni asta deserta: per legge fino a un quarto (art. 591 c.p.c.). Predefinito 0.25. */
  ribasso?: number;
}

export interface RisultatoTriageAsta {
  colore: ColoreTriage;
  /** Il numero minimo di ribassi perché l'offerta minima scenda al prezzo limite (0 = già dentro). */
  ribassiNecessari: number | null;
  /** Vero se non bastano nemmeno RIBASSI_MASSIMI ribassi. */
  oltreIlMassimo: boolean;
  /** L'offerta minima a cui il lotto regge: il prezzo limite. */
  cifraRientro: number | null;
  /** L'offerta minima dopo un ribasso. */
  offertaMinimaDopoUnRibasso: number | null;
}

// Tolleranza contro il rumore del binario: 0,75^n non è sempre esatto.
const MARGINE_EURO = 1e-6;

export function triageAsta({ offertaMinima, prezzoLimite, ribasso = 0.25 }: InputTriageAsta): RisultatoTriageAsta {
  const minima = numeroValido(offertaMinima);
  const limite = numeroValido(prezzoLimite);
  const vuoto: RisultatoTriageAsta = {
    colore: "nd",
    ribassiNecessari: null,
    oltreIlMassimo: false,
    cifraRientro: limite,
    offertaMinimaDopoUnRibasso: null,
  };
  if (minima === null || limite === null || minima < 0 || !(ribasso > 0 && ribasso < 1)) return vuoto;

  const fattore = 1 - ribasso;
  let ribassiNecessari: number | null = null;
  for (let ribassi = 0; ribassi <= RIBASSI_MASSIMI; ribassi += 1) {
    if (minima * fattore ** ribassi <= limite + MARGINE_EURO) {
      ribassiNecessari = ribassi;
      break;
    }
  }

  const colore: ColoreTriage =
    ribassiNecessari === 0 ? "verde" : ribassiNecessari === 1 ? "giallo" : "grigio";
  return {
    colore,
    ribassiNecessari,
    oltreIlMassimo: ribassiNecessari === null,
    cifraRientro: limite,
    offertaMinimaDopoUnRibasso: minima * fattore,
  };
}

// ── Esiti ───────────────────────────────────────────────────────────────────────────────────────

export interface EsitoAsta {
  base: number | null;
  offertaMinima: number | null;
  /** La nostra offerta massima per quel lotto. */
  nostroMax: number | null;
  aggiudicazione: number | null;
  mq: number | null;
  deserta: boolean;
}

export interface AnalisiEsitoAsta {
  /** Aggiudicazione / base. */
  percentualeSullaBase: number | null;
  /** Aggiudicazione al mq. */
  euroMq: number | null;
  /** Offerta minima al mq (per il censimento). */
  euroMqAllaMinima: number | null;
  /** Aggiudicazione - nostro max: quanto mancava (positivo) o quanto avanzava (negativo). */
  mancavaAlNostroMax: number | null;
  /** Il nostro max avrebbe vinto: nostro max > aggiudicazione (a parità no). */
  nostroMaxAvrebbeVinto: boolean | null;
}

export interface StatisticheEsitiAste {
  esiti: AnalisiEsitoAsta[];
  totale: number;
  aggiudicate: number;
  deserte: number;
  /** Deserte / totale. */
  percentualeDeserte: number | null;
  /** Mediana di aggiudicazione / base, solo sulle aggiudicate. */
  medianaAggiudicazioneSuBase: number | null;
  /** Quante delle aggiudicate avremmo vinto col nostro max. */
  vinteColNostroMax: number;
}

/** € al mq all'offerta minima: il dato del censimento. */
export function euroMqAllaMinima(offertaMinima: number | null, mq: number | null): number | null {
  const minima = numeroValido(offertaMinima);
  const superficie = numeroValido(mq);
  if (minima === null || superficie === null || superficie <= 0) return null;
  return dividi(minima, superficie);
}

/** Mediana di un elenco di numeri (media dei due centrali se sono pari). Null se è vuoto. */
export function mediana(valori: readonly number[]): number | null {
  if (valori.length === 0) return null;
  const ordinati = [...valori].sort((a, b) => a - b);
  const meta = Math.floor(ordinati.length / 2);
  const centrale = ordinati[meta] ?? 0;
  return ordinati.length % 2 === 1 ? centrale : ((ordinati[meta - 1] ?? 0) + centrale) / 2;
}

export function analizzaEsitoAsta(esito: EsitoAsta): AnalisiEsitoAsta {
  const base = numeroValido(esito.base);
  const mq = numeroValido(esito.mq);
  const nostroMax = numeroValido(esito.nostroMax);
  // Un'asta deserta non ha aggiudicazione, anche se per errore il campo è compilato.
  const aggiudicazione = esito.deserta ? null : numeroValido(esito.aggiudicazione);
  return {
    percentualeSullaBase: aggiudicazione === null || base === null || base <= 0 ? null : dividi(aggiudicazione, base),
    euroMq: aggiudicazione === null || mq === null || mq <= 0 ? null : dividi(aggiudicazione, mq),
    euroMqAllaMinima: euroMqAllaMinima(esito.offertaMinima, esito.mq),
    mancavaAlNostroMax: aggiudicazione === null || nostroMax === null ? null : aggiudicazione - nostroMax,
    nostroMaxAvrebbeVinto: aggiudicazione === null || nostroMax === null ? null : nostroMax > aggiudicazione,
  };
}

export function statisticheEsitiAste(esiti: readonly EsitoAsta[]): StatisticheEsitiAste {
  const analisi = esiti.map(analizzaEsitoAsta);
  const deserte = esiti.filter((esito) => esito.deserta).length;
  const aggiudicate = esiti.filter((esito) => !esito.deserta && numeroValido(esito.aggiudicazione) !== null).length;
  const rapporti = analisi
    .map((voce) => voce.percentualeSullaBase)
    .filter((valore): valore is number => valore !== null);
  return {
    esiti: analisi,
    totale: esiti.length,
    aggiudicate,
    deserte,
    percentualeDeserte: esiti.length === 0 ? null : deserte / esiti.length,
    medianaAggiudicazioneSuBase: mediana(rapporti),
    vinteColNostroMax: analisi.filter((voce) => voce.nostroMaxAvrebbeVinto === true).length,
  };
}
