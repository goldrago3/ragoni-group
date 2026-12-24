// Cessione del preliminare: riproduce il secondo foglio dei file («CESSIONE DEL PRELIMINARE»).
// Firmiamo un preliminare versando la caparra e poi cediamo il contratto ai compratori finali.
// Il conto economico si rifà al prezzo scritto nel preliminare (può essere diverso da quello
// dell'acquisto); sopra ci stanno il blocco della cessione (righe 23-31 del foglio) e il blocco
// «Se la cessione salta e compriamo noi» (righe 34-37). Formule riga per riga in LEGGIMI.md.
import { avviso, elenco, errore, testoEuro } from "./controlli";
import { calcolaRoi, type InputCalcoloRoi, type RisultatoCalcoloRoi, type RisultatoScenario } from "./calcolo-roi";
import { dividi, numeroValido, statoNumero } from "./numeri";
import type { ParametriCalcoloRoi, ParametriUsati } from "./parametri";
import { eValorePerScenarioRoi, perOgniScenarioRoi } from "./scenari";
import {
  ETICHETTE_SCENARI_ROI,
  SCENARI_ROI,
  type Controllo,
  type PerScenarioRoi,
  type ScenarioRoi,
  type ValoreScenariRoi,
} from "./tipi";

export interface InputCessionePreliminare {
  /**
   * Prezzo d'acquisto scritto nel preliminare, per scenario. Dove manca vale quello del calcolo
   * d'acquisto (è il predefinito: di solito sono uguali).
   */
  prezzoAcquisto?: ValoreScenariRoi<number | null> | null;
  /** Caparra ai venditori (torna alla cessione). Vuota o zero: la cessione non si calcola. */
  caparra: number | null;
  /** Notaio e registrazione del preliminare. */
  notaioRegistrazione?: number | null;
  /** Utile minimo voluto: serve al prezzo max del preliminare. */
  utileMinimo?: number | null;
}

export type CodiceControlloCessione =
  | "dati_non_validi"
  | "caparra_oltre_prezzo"
  | "utile_minimo_non_raggiungibile"
  | "utile_sotto_minimo";

/** «Se la cessione salta e compriamo noi» (righe 34-37 del foglio). */
export interface SeLaCessioneSalta {
  /** Utile se compriamo, tolto il notaio del preliminare. */
  utile: number | null;
  /** Cassa in più da trovare per il rogito. */
  cassaInPiu: number | null;
  /** Cassa totale se compriamo. */
  cassaTotale: number | null;
  /** ROI se compriamo. */
  roi: number | null;
}

/** Il blocco della cessione per uno scenario (righe 23-31 del foglio). Null dove il foglio è vuoto. */
export interface ScenarioCessione {
  scenario: ScenarioRoi;
  /** Prezzo d'acquisto nel preliminare (ai venditori). */
  prezzoAcquisto: number | null;
  /** Prezzo di vendita ai compratori finali. */
  prezzoVendita: number | null;
  /** Prezzo della cessione (vendita − acquisto). */
  prezzoCessione: number | null;
  /** Lavori e cantiere: opere, imprevisti, tecnico e altri costi. */
  lavoriCantiere: number | null;
  /** Agenzie, notaio e costo del denaro. */
  agenzieNotaioDenaro: number | null;
  /** UTILE DELLA CESSIONE. */
  utile: number | null;
  /** Cassa alla firma (caparra + agenzia + notaio). */
  cassaAllaFirma: number | null;
  /** Cassa totale con i lavori. */
  cassaTotale: number | null;
  /** Prezzo max del preliminare (con l'utile minimo). */
  prezzoMaxPreliminare: number | null;
  seSalta: SeLaCessioneSalta;
}

export interface RisultatoCessionePreliminare {
  /** Falso senza caparra (vuota o zero): come nel foglio, il blocco resta vuoto. */
  attiva: boolean;
  caparra: number | null;
  notaioRegistrazione: number | null;
  utileMinimo: number | null;
  /** Il conto economico rifatto al prezzo del preliminare: è quello che vale «se compriamo noi». */
  conto: RisultatoCalcoloRoi;
  scenari: PerScenarioRoi<ScenarioCessione>;
  controlli: Controllo<CodiceControlloCessione>[];
}

const VUOTO: Omit<ScenarioCessione, "scenario"> = {
  prezzoAcquisto: null,
  prezzoVendita: null,
  prezzoCessione: null,
  lavoriCantiere: null,
  agenzieNotaioDenaro: null,
  utile: null,
  cassaAllaFirma: null,
  cassaTotale: null,
  prezzoMaxPreliminare: null,
  seSalta: { utile: null, cassaInPiu: null, cassaTotale: null, roi: null },
};

/** Il prezzo del preliminare per scenario: quello scritto per la cessione, altrimenti quello dell'acquisto. */
function prezziDelPreliminare(
  acquisto: ValoreScenariRoi<number | null>,
  cessione: ValoreScenariRoi<number | null> | null | undefined,
): PerScenarioRoi<number | null> {
  const leggi = (valore: unknown, scenario: ScenarioRoi): unknown => (eValorePerScenarioRoi(valore) ? valore[scenario] : valore);
  return perOgniScenarioRoi((scenario) => {
    const scritto: unknown = leggi(cessione, scenario);
    // Un valore scritto male non ripiega sull'acquisto: resta com'è e il conto lo segnala.
    const valore = statoNumero(scritto) === "mancante" ? leggi(acquisto, scenario) : scritto;
    return valore as number | null;
  });
}

/** Il blocco della cessione di uno scenario, dalle righe del conto economico. */
function bloccoScenario(
  conto: RisultatoScenario,
  usati: ParametriUsati,
  altriCosti: number,
  dati: { caparra: number; notaio: number; utileMinimo: number },
): ScenarioCessione {
  const { caparra, notaio, utileMinimo } = dati;
  const prezzo = conto.voci.prezzoAcquisto;
  const vendita = conto.vendita;
  const acconto = conto.accontoApplicato ?? 0;
  const provvigioneVendita = conto.voci.provvigioneVendita ?? 0;
  // tasso × mesi / 12: una durata vuota conta zero, come N() nel foglio.
  const mesi = conto.durataMesi !== null && conto.durataMesi > 0 ? conto.durataMesi : 0;
  const denaro = (usati.tassoDenaroAnnuo * mesi) / 12;
  // Riga 26: opere, imprevisti, tecnico e altri costi.
  const lavoriCantiere = conto.cantiere + altriCosti;
  // Quello su cui gira il costo del denaro, senza l'agenzia: caparra, notaio, cantiere anticipato, altri costi.
  const esposto = caparra + notaio + conto.cantiere * acconto + altriCosti;

  const agenzia = prezzo === null ? null : prezzo * usati.provvigioneAcquisto;
  // Riga 25: vuota se manca (o è zero) il prezzo o la vendita.
  const prezzoCessione = prezzo === null || prezzo === 0 || vendita === null || vendita === 0 ? null : vendita - prezzo;
  // Riga 27: agenzia d'acquisto + agenzia di vendita + notaio del preliminare + costo del denaro.
  const agenzieNotaioDenaro =
    agenzia === null
      ? null
      : agenzia +
        provvigioneVendita +
        notaio +
        ((caparra + agenzia + notaio + conto.cantiere * acconto + altriCosti) * usati.tassoDenaroAnnuo * mesi) / 12;
  const utile = prezzoCessione === null || agenzieNotaioDenaro === null ? null : prezzoCessione - lavoriCantiere - agenzieNotaioDenaro;
  const cassaAllaFirma = agenzia === null ? null : caparra + agenzia + notaio;
  const cassaTotale = cassaAllaFirma === null ? null : cassaAllaFirma + lavoriCantiere;
  // Riga 31: il prezzo del preliminare a cui l'utile della cessione vale l'utile minimo (forma chiusa).
  const prezzoMaxPreliminare =
    vendita === null || vendita === 0 || utileMinimo === 0
      ? null
      : (vendita - notaio - lavoriCantiere - provvigioneVendita - denaro * esposto - utileMinimo) /
        (1 + usati.provvigioneAcquisto * (1 + denaro));

  // Righe 34-37: se la cessione salta compriamo noi, e il notaio del preliminare è una spesa in più.
  const utileSeSalta = conto.utile === null ? null : conto.utile - notaio;
  const cassaTotaleSeSalta = conto.cashOut === null ? null : conto.cashOut + notaio;
  return {
    scenario: conto.scenario,
    prezzoAcquisto: prezzo,
    prezzoVendita: vendita,
    prezzoCessione,
    lavoriCantiere,
    agenzieNotaioDenaro,
    utile,
    cassaAllaFirma,
    cassaTotale,
    prezzoMaxPreliminare,
    seSalta: {
      utile: utileSeSalta,
      cassaInPiu: cassaTotaleSeSalta === null || cassaTotale === null ? null : cassaTotaleSeSalta - cassaTotale,
      cassaTotale: cassaTotaleSeSalta,
      roi:
        utileSeSalta === null || conto.speseTotali === null || conto.speseTotali === 0
          ? null
          : dividi(utileSeSalta, conto.speseTotali + notaio),
    },
  };
}

/**
 * La cessione del preliminare di un calcolo. `input` è lo stesso del Calcolo ROI d'acquisto: qui il
 * conto si rifà al prezzo del preliminare. Senza caparra (vuota o zero) il blocco resta vuoto, come
 * nel foglio. Non lancia eccezioni: i dati sbagliati diventano controlli.
 */
export function calcolaCessionePreliminare(
  input: InputCalcoloRoi,
  cessione: InputCessionePreliminare,
  parametri: ParametriCalcoloRoi,
): RisultatoCessionePreliminare {
  const controlli: Controllo<CodiceControlloCessione>[] = [];
  const conto = calcolaRoi({ ...input, prezzoAcquisto: prezziDelPreliminare(input.prezzoAcquisto, cessione.prezzoAcquisto) }, parametri);

  // Caparra, notaio e utile minimo: vuoti contano zero; scritti male (testo, negativi) sono errori.
  const nonValidi: string[] = [];
  const leggi = (valore: unknown, nome: string): number | null => {
    const numero = numeroValido(valore);
    if (statoNumero(valore) === "non_valido" || (numero !== null && numero < 0)) {
      nonValidi.push(nome);
      return null;
    }
    return numero;
  };
  const caparra = leggi(cessione.caparra, "caparra");
  const notaioRegistrazione = leggi(cessione.notaioRegistrazione, "notaio e registrazione del preliminare");
  const utileMinimo = leggi(cessione.utileMinimo, "utile minimo");
  if (nonValidi.length > 0) {
    controlli.push(
      errore("dati_non_validi", `Nella cessione non sono numeri validi (vanno scritti non negativi): ${elenco(nonValidi)}.`),
    );
  }

  const attiva = nonValidi.length === 0 && caparra !== null && caparra > 0;
  const usati = conto.parametri;
  if (!attiva || usati === null || caparra === null) {
    return {
      attiva: false,
      caparra,
      notaioRegistrazione,
      utileMinimo,
      conto,
      scenari: perOgniScenarioRoi((scenario) => ({ ...VUOTO, scenario })),
      controlli,
    };
  }

  const dati = { caparra, notaio: notaioRegistrazione ?? 0, utileMinimo: utileMinimo ?? 0 };
  const scenari = perOgniScenarioRoi((scenario) => bloccoScenario(conto.scenari[scenario], usati, conto.altriCosti.totale, dati));

  const caparraOltre = SCENARI_ROI.filter((scenario) => {
    const prezzo = scenari[scenario].prezzoAcquisto;
    return prezzo !== null && caparra > prezzo;
  });
  if (caparraOltre.length > 0) {
    controlli.push(
      avviso(
        "caparra_oltre_prezzo",
        `La caparra supera il prezzo d'acquisto del preliminare: scenario ${elenco(caparraOltre.map((s) => ETICHETTE_SCENARI_ROI[s]))}.`,
      ),
    );
  }
  // I due avvisi sull'utile minimo guardano il TARGET, come l'offerta max.
  const target = scenari.target;
  if (target.prezzoMaxPreliminare !== null && target.prezzoMaxPreliminare < 0) {
    controlli.push(
      avviso(
        "utile_minimo_non_raggiungibile",
        "Nemmeno con un preliminare a prezzo zero lo scenario TARGET arriva all'utile minimo.",
        "target",
      ),
    );
  } else if (target.utile !== null && dati.utileMinimo > 0 && target.utile < dati.utileMinimo - 0.005) {
    controlli.push(
      avviso(
        "utile_sotto_minimo",
        `L'utile della cessione nello scenario TARGET (${testoEuro(target.utile, 0)}) è sotto l'utile minimo voluto ` +
          `(${testoEuro(dati.utileMinimo, 0)}): il prezzo del preliminare supera il prezzo max.`,
        "target",
      ),
    );
  }

  return { attiva: true, caparra, notaioRegistrazione, utileMinimo, conto, scenari, controlli };
}
