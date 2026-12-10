// Aste: triage dei lotti vivi, statistiche degli esiti e conti di legge di un esperimento
// (offerta minima dalla base, ribassi, base e minima dopo la gara).
import { eOggetto, errore } from "./controlli";
import { arrotonda, dividi, numeroValido, statoNumero } from "./numeri";
import type { Controllo } from "./tipi";

// ── Triage ──────────────────────────────────────────────────────────────────────────────────────

/**
 * verde: l'offerta minima è già entro il nostro prezzo limite.
 * giallo: rientra con un solo ribasso.
 * grigio: servono almeno due ribassi.
 * nd: manca un dato o non è valido (lo dicono i controlli).
 */
export type ColoreTriage = "verde" | "giallo" | "grigio" | "nd";

/** Oltre questo numero di ribassi non si conta più. */
export const RIBASSI_MASSIMI = 10;

/** Il ribasso a ogni asta deserta se non se ne indica un altro: un quarto (art. 591 c.p.c.). */
export const RIBASSO_PREDEFINITO = 0.25;

export type CodiceControlloAste = "dati_mancanti" | "dati_non_validi";

export interface InputTriageAsta {
  offertaMinima: number | null | undefined;
  /** Il nostro prezzo limite (dal Calcolo ROI). */
  prezzoLimite: number | null | undefined;
  /**
   * Ribasso a ogni asta deserta, frazione tra 0 e 1 esclusi: per legge di regola fino a un quarto
   * (art. 591 c.p.c.). Vuoto vale 0.25.
   */
  ribasso?: number | null;
}

export interface RisultatoTriageAsta {
  colore: ColoreTriage;
  /** Il numero minimo di ribassi perché l'offerta minima scenda al prezzo limite (0 = già dentro). */
  ribassiNecessari: number | null;
  /** Vero se non bastano nemmeno RIBASSI_MASSIMI ribassi. */
  oltreIlMassimo: boolean;
  /** L'offerta minima a cui il lotto regge: il prezzo limite (null se manca o non è valido). */
  cifraRientro: number | null;
  /** L'offerta minima dopo un ribasso. */
  offertaMinimaDopoUnRibasso: number | null;
  /**
   * L'offerta minima all'esperimento in cui il lotto rientra, al centesimo: dopo
   * `ribassiNecessari` ribassi, con lo stesso ribasso del triage (quella di oggi se è già verde).
   * Null se manca un dato o se non rientra nemmeno con RIBASSI_MASSIMI ribassi.
   */
  offertaMinimaAlRientro: number | null;
  controlli: Controllo<CodiceControlloAste>[];
}

// Tolleranza contro il rumore del binario: 0,75^n non è sempre esatto.
const MARGINE_EURO = 1e-6;

export function triageAsta({ offertaMinima, prezzoLimite, ribasso }: InputTriageAsta): RisultatoTriageAsta {
  const controlli: Controllo<CodiceControlloAste>[] = [];
  const statoMinima = statoNumero(offertaMinima);
  const minima = numeroValido(offertaMinima);
  if (statoMinima === "mancante") controlli.push(errore("dati_mancanti", "Manca l'offerta minima."));
  else if (minima === null || minima < 0) {
    controlli.push(errore("dati_non_validi", "L'offerta minima non è valida: deve essere un numero non negativo."));
  }
  const statoLimite = statoNumero(prezzoLimite);
  const limite = numeroValido(prezzoLimite);
  if (statoLimite === "mancante") controlli.push(errore("dati_mancanti", "Manca il prezzo limite (dal Calcolo ROI)."));
  else if (limite === null || limite <= 0) {
    controlli.push(errore("dati_non_validi", "Il prezzo limite non è valido: deve essere un numero maggiore di zero."));
  }
  const quota = ribasso === undefined || ribasso === null ? RIBASSO_PREDEFINITO : numeroValido(ribasso);
  if (quota === null || !(quota > 0 && quota < 1)) {
    controlli.push(
      errore("dati_non_validi", "Il ribasso deve essere una percentuale tra 0% e 100%, esclusi (frazione: 0.25 = 25%)."),
    );
  }
  const limiteBuono = limite !== null && limite > 0 ? limite : null;
  if (controlli.length > 0 || minima === null || limiteBuono === null || quota === null) {
    return {
      colore: "nd",
      ribassiNecessari: null,
      oltreIlMassimo: false,
      cifraRientro: limiteBuono,
      offertaMinimaDopoUnRibasso: null,
      offertaMinimaAlRientro: null,
      controlli,
    };
  }

  const fattore = 1 - quota;
  let ribassiNecessari: number | null = null;
  for (let ribassi = 0; ribassi <= RIBASSI_MASSIMI; ribassi += 1) {
    if (minima * fattore ** ribassi <= limiteBuono + MARGINE_EURO) {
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
    cifraRientro: limiteBuono,
    offertaMinimaDopoUnRibasso: minima * fattore,
    offertaMinimaAlRientro: ribassiNecessari === null ? null : minimaDopo(minima, fattore, ribassiNecessari),
    controlli,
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

/** Un importo d'asta: un numero maggiore di zero, altrimenti null (vuoto, testo, zero o negativo non si contano). */
function importoAsta(valore: unknown): number | null {
  const numero = numeroValido(valore);
  return numero !== null && numero > 0 ? numero : null;
}

/** € al mq all'offerta minima: il dato del censimento. */
export function euroMqAllaMinima(offertaMinima: number | null, mq: number | null): number | null {
  const minima = importoAsta(offertaMinima);
  const superficie = importoAsta(mq);
  if (minima === null || superficie === null) return null;
  return dividi(minima, superficie);
}

/**
 * Mediana di un elenco di numeri (media dei due centrali se sono pari). Null se è vuoto. Le voci che
 * non sono numeri finiti non contano: un NaN rovinerebbe l'ordinamento e quindi la mediana.
 */
export function mediana(valori: readonly number[]): number | null {
  const elencoLetto: unknown = valori;
  const voci: readonly unknown[] = Array.isArray(elencoLetto) ? elencoLetto : [];
  const ordinati = voci
    .filter((valore): valore is number => typeof valore === "number" && Number.isFinite(valore))
    .sort((a, b) => a - b);
  if (ordinati.length === 0) return null;
  const meta = Math.floor(ordinati.length / 2);
  const centrale = ordinati[meta] ?? 0;
  return ordinati.length % 2 === 1 ? centrale : ((ordinati[meta - 1] ?? 0) + centrale) / 2;
}

/**
 * Un esito letto senza fidarsi della forma (arriva anche da dati salvati): una voce che non è un oggetto
 * vale come un esito senza dati, e solo `deserta: true` vuol dire deserta.
 */
function leggiEsito(esito: unknown): { campi: Partial<Record<keyof EsitoAsta, unknown>>; deserta: boolean } {
  const campi: Partial<Record<keyof EsitoAsta, unknown>> = eOggetto(esito) ? esito : {};
  return { campi, deserta: campi.deserta === true };
}

export function analizzaEsitoAsta(esito: EsitoAsta): AnalisiEsitoAsta {
  const { campi, deserta } = leggiEsito(esito);
  const base = importoAsta(campi.base);
  const mq = importoAsta(campi.mq);
  const nostroMax = importoAsta(campi.nostroMax);
  // Un'asta deserta non ha aggiudicazione, anche se per errore il campo è compilato.
  const aggiudicazione = deserta ? null : importoAsta(campi.aggiudicazione);
  return {
    percentualeSullaBase: aggiudicazione === null || base === null || base <= 0 ? null : dividi(aggiudicazione, base),
    euroMq: aggiudicazione === null || mq === null || mq <= 0 ? null : dividi(aggiudicazione, mq),
    euroMqAllaMinima: euroMqAllaMinima(numeroValido(campi.offertaMinima), numeroValido(campi.mq)),
    mancavaAlNostroMax: aggiudicazione === null || nostroMax === null ? null : aggiudicazione - nostroMax,
    nostroMaxAvrebbeVinto: aggiudicazione === null || nostroMax === null ? null : nostroMax > aggiudicazione,
  };
}

export function statisticheEsitiAste(esiti: readonly EsitoAsta[]): StatisticheEsitiAste {
  const elencoLetto: unknown = esiti;
  const voci: readonly unknown[] = Array.isArray(elencoLetto) ? elencoLetto : [];
  const letti = voci.map(leggiEsito);
  const analisi = voci.map((voce) => analizzaEsitoAsta(voce as EsitoAsta));
  const deserte = letti.filter((esito) => esito.deserta).length;
  const aggiudicate = letti.filter((esito) => !esito.deserta && importoAsta(esito.campi.aggiudicazione) !== null).length;
  const rapporti = analisi
    .map((voce) => voce.percentualeSullaBase)
    .filter((valore): valore is number => valore !== null);
  return {
    esiti: analisi,
    totale: voci.length,
    aggiudicate,
    deserte,
    percentualeDeserte: voci.length === 0 ? null : deserte / voci.length,
    medianaAggiudicazioneSuBase: mediana(rapporti),
    vinteColNostroMax: analisi.filter((voce) => voce.nostroMaxAvrebbeVinto === true).length,
  };
}

// ── Conti di legge di un esperimento ────────────────────────────────────────────────────────────
// Offerta minima dalla base, base dopo un ribasso, minima dopo più ribassi, base e minima dopo la
// gara. Le frazioni (offerta minima sulla base, ribasso a ogni asta deserta) le dà sempre chi
// chiama, dai parametri in vigore: qui non c'è nessun valore scritto. Un dato che manca o non è
// valido dà null, mai un numero inventato. Server e moduli nel browser usano queste funzioni,
// così i conti non divergono.

/** Una frazione maggiore di zero, fino a uno compreso o escluso; null se non lo è. */
function frazione(valore: unknown, { inclusoUno }: { inclusoUno: boolean }): number | null {
  const numero = numeroValido(valore);
  if (numero === null || numero <= 0) return null;
  if (inclusoUno ? numero > 1 : numero >= 1) return null;
  return numero;
}

/** L'offerta minima dopo `ribassi` ribassi del fattore dato, al centesimo: la regola del triage. */
function minimaDopo(minima: number, fattore: number, ribassi: number): number {
  return arrotonda(minima * fattore ** ribassi, 2);
}

/**
 * L'offerta minima di un esperimento: il prezzo base per la frazione dei parametri (per legge
 * tre quarti, art. 571 c.p.c.), al centesimo. Null se manca la base o il parametro.
 */
export function offertaMinimaDaBase(base: number | null | undefined, frazioneMinima: number | null | undefined): number | null {
  const importo = importoAsta(base);
  const quota = frazione(frazioneMinima, { inclusoUno: true });
  if (importo === null || quota === null) return null;
  return arrotonda(importo * quota, 2);
}

/**
 * Il prezzo base dell'esperimento dopo un'asta deserta: ribassato della frazione dei parametri
 * (fino a un quarto, art. 591 c.p.c.), al centesimo. Null se manca la base o il parametro.
 */
export function baseDopoRibasso(base: number | null | undefined, ribasso: number | null | undefined): number | null {
  const importo = importoAsta(base);
  const quota = frazione(ribasso, { inclusoUno: false });
  if (importo === null || quota === null) return null;
  return arrotonda(importo * (1 - quota), 2);
}

/**
 * L'offerta minima dopo `ribassi` aste deserte di fila: a ogni ribasso la base scende della
 * frazione dei parametri e la minima con lei (la stessa regola del triage). Con 0 ribassi è la
 * minima di oggi, anche senza parametro. Null se manca un dato.
 */
export function offertaMinimaDopoRibassi(
  minima: number | null | undefined,
  ribasso: number | null | undefined,
  ribassi: number | null | undefined,
): number | null {
  const importo = importoAsta(minima);
  if (importo === null) return null;
  if (typeof ribassi !== "number" || !Number.isInteger(ribassi) || ribassi < 0) return null;
  if (ribassi === 0) return arrotonda(importo, 2);
  const quota = frazione(ribasso, { inclusoUno: false });
  if (quota === null) return null;
  return minimaDopo(importo, 1 - quota, ribassi);
}

export interface DatiProssimoEsperimento {
  /** Rinviata o sospesa: si resta allo stesso esperimento, con le stesse condizioni. */
  rinvio: boolean;
  /** Base e offerta minima di oggi. */
  base: number | null;
  minima: number | null;
  /** Quelle scritte da chi registra l'esito: vincono sempre. */
  nuovaBase?: number | null | undefined;
  nuovaMinima?: number | null | undefined;
  /** Dai parametri in vigore: offerta minima come frazione della base e ribasso. */
  frazioneMinima: number | null | undefined;
  ribasso: number | null | undefined;
}

/**
 * Base e offerta minima dopo la gara, quando chi registra l'esito non le scrive. Dopo un rinvio
 * restano quelle di oggi. Dopo un'asta deserta la base scende del ribasso e la minima si rifà
 * dalla base con la frazione; senza base scende del ribasso la minima di oggi (è la stessa regola:
 * la minima è una frazione fissa della base), così la cifra nota non si perde. Una base scritta a
 * mano rifà la minima con la frazione. Senza parametri resta mancante: mai un numero inventato.
 */
export function prossimoEsperimento(dati: DatiProssimoEsperimento): { base: number | null; minima: number | null } {
  const baseScritta = dati.nuovaBase ?? null;
  const base = baseScritta ?? (dati.rinvio ? dati.base : baseDopoRibasso(dati.base, dati.ribasso));
  const minimaScritta = dati.nuovaMinima ?? null;
  if (minimaScritta !== null) return { base, minima: minimaScritta };
  if (baseScritta !== null) return { base, minima: offertaMinimaDaBase(baseScritta, dati.frazioneMinima) };
  if (dati.rinvio) return { base, minima: dati.minima };
  if (dati.base === null) return { base, minima: offertaMinimaDopoRibassi(dati.minima, dati.ribasso, 1) };
  return { base, minima: offertaMinimaDaBase(base, dati.frazioneMinima) };
}
