// Imposte d'acquisto. Ogni regime è una regola generica nei parametri (base, aliquota, coefficiente,
// minimo, fisse, IVA): se cambia la legge si cambiano i parametri, non questo file.
import { testoPercentuale } from "./controlli";
import { numeroValido, statoNumero } from "./numeri";
import {
  controllaRegolaImposte,
  NOMI_REGIMI,
  regolaDelRegime,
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

/** La regola valida di un regime, oppure i problemi che impediscono di usarla. */
function leggiRegola(
  parametri: ParametriImposte,
  regime: RegimeAcquisto,
): { regola: RegolaImposteAcquisto; problemi: null } | { regola: null; problemi: string[] } {
  // Parametri arrivati incompleti (es. da un salvataggio vecchio): niente eccezioni.
  const regola = regolaDelRegime(parametri, regime);
  const nomeRegime = Object.hasOwn(NOMI_REGIMI, regime) ? NOMI_REGIMI[regime] : String(regime);
  const problemi = controllaRegolaImposte(regola, nomeRegime);
  if (problemi.length > 0) return { regola: null, problemi: problemi.map((problema) => problema.messaggio) };
  // Da qui la regola ha la forma giusta: controllaRegolaImposte l'ha appena verificata.
  return { regola: regola as RegolaImposteAcquisto, problemi: null };
}

/**
 * Le imposte d'acquisto viste come una retta sul prezzo: imposte(P) = P × aliquota + fisse, per
 * P > 0. È quello che serve alla forma chiusa di offerta max e prezzo limite (come la LET del foglio).
 */
export interface ImposteSulPrezzo {
  /** La parte che cresce col prezzo: IVA, più il registro quando si calcola sul prezzo. */
  aliquota: number;
  /** La parte che non dipende dal prezzo: imposte fisse, più il registro sul valore catastale. */
  fisse: number;
  /**
   * Solo per i regimi col registro sul prezzo e un minimo (non sono nel foglio): sotto il prezzo
   * minimo / aliquotaRegistro il registro vale il minimo e la retta cambia pendenza.
   */
  minimoSulPrezzo: { minimo: number; aliquotaRegistro: number } | null;
}

/**
 * La retta delle imposte di un regime. Null se la regola o la rendita non sono valide.
 * Come nel foglio: con la rendita il registro è fisso (prezzo-valore, minimo compreso); senza
 * rendita si stima sul prezzo, senza minimo.
 */
export function imposteSulPrezzo(
  regime: RegimeAcquisto,
  renditaCatastale: number | null,
  parametri: ParametriImposte,
): ImposteSulPrezzo | null {
  const letta = leggiRegola(parametri, regime);
  if (letta.regola === null) return null;
  const regola = letta.regola;
  const sommaFisse = regola.fisse.reduce((somma, fissa) => somma + fissa.importo, 0);
  if (regola.base === "valore_catastale") {
    const rendita = numeroValido(renditaCatastale);
    if (statoNumero(renditaCatastale) === "non_valido" || (rendita !== null && rendita < 0)) return null;
    if (rendita !== null && rendita > 0) {
      const registro = Math.max(regola.minimo, rendita * (regola.coefficienteCatastale ?? 0) * regola.aliquota);
      return { aliquota: regola.iva, fisse: registro + sommaFisse, minimoSulPrezzo: null };
    }
    return { aliquota: regola.aliquota + regola.iva, fisse: sommaFisse, minimoSulPrezzo: null };
  }
  if (regola.minimo > 0 && regola.aliquota > 0) {
    return {
      aliquota: regola.aliquota + regola.iva,
      fisse: sommaFisse,
      minimoSulPrezzo: { minimo: regola.minimo, aliquotaRegistro: regola.aliquota },
    };
  }
  return { aliquota: regola.aliquota + regola.iva, fisse: sommaFisse + regola.minimo, minimoSulPrezzo: null };
}

/**
 * Calcola le imposte d'acquisto di un regime, come la riga «Imposte acquisto» del foglio.
 *   - prezzo zero: imposte zero;
 *   - base 'valore_catastale' con la rendita: max(minimo, rendita × coefficiente × aliquota) + fisse;
 *   - base 'valore_catastale' senza rendita: prezzo × aliquota + fisse (stima, senza minimo);
 *   - base 'prezzo': max(minimo, prezzo × aliquota) + prezzo × IVA + fisse.
 * Con prezzo mancante, rendita non valida o parametri incompleti il totale è null, con l'avviso che
 * spiega perché: mai un'eccezione.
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

  const letta = leggiRegola(parametri, dati.regime);
  if (letta.regola === null) return nonCalcolate("prezzo", [...letta.problemi, "Imposte non calcolate."]);
  const valida = letta.regola;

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

  // Come nel foglio: a prezzo zero non ci sono imposte (nemmeno le fisse).
  if (prezzo === 0) {
    return {
      etichetta: ETICHETTA_STIMA_FISCALE,
      regime: dati.regime,
      tipoBase,
      base: tipoBase === "prezzo" ? 0 : base,
      stimataSulPrezzo,
      proporzionale: 0,
      minimoApplicato: false,
      iva: 0,
      fisse: [],
      totale: 0,
      avvisi,
    };
  }

  const proporzionaleSenzaMinimo = base * valida.aliquota;
  // Il minimo non si applica alla stima sul prezzo fatta perché manca la rendita (il foglio non lo fa).
  const proporzionale = stimataSulPrezzo ? proporzionaleSenzaMinimo : Math.max(valida.minimo, proporzionaleSenzaMinimo);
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
