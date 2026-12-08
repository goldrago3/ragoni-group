// Calcolo ROI: riproduce il template Google Sheets.
// Tre scenari (peggiore, target, migliore), le voci di spesa, utile, ROI, cash out, ROE annuo e
// ROE netto; poi l'offerta max e il prezzo limite (ricerca numerica sul prezzo) e l'esito.
import { avviso, ciSonoErrori, elenco, errore, testoEuro, testoPercentuale } from "./controlli";
import { lavoriNonAnticipati, oneriFinanziari, roeAnnuo, roiDa, utileNetto } from "./formule";
import { calcolaImposteAcquisto, type RisultatoImposte } from "./imposte";
import { dividi, numeroValido, sommaImporti } from "./numeri";
import {
  controllaParametriCalcoloRoi,
  REGIMI_ACQUISTO,
  type ParametriCalcolo,
  type ParametriCalcoloRoi,
  type RegimeAcquisto,
} from "./parametri";
import { cercaUltimoSopraSoglia } from "./risolutore";
import { espandiImporto, perOgniScenario } from "./scenari";
import {
  ETICHETTA_STIMA_FISCALE,
  SCENARI,
  type Controllo,
  type DataIso,
  type EtichettaStimaFiscale,
  type Importo,
  type PerScenario,
  type Scenario,
  type ValoreScenari,
} from "./tipi";
import { calcolaVendite, type RisultatoVendite, type UnitaFinale } from "./vendite";

// ── Voci ────────────────────────────────────────────────────────────────────────────────────────

export const CANALI = ["mercato_libero", "asta"] as const;
export type Canale = (typeof CANALI)[number];

export const VOCI_ALTRI_COSTI = [
  "condominio",
  "comuneCatasto",
  "costiMutuo",
  "utenzeVolture",
  "assicurazione",
  "avvocato",
  "stagingRenderPulizie",
  "altroForfait",
] as const;
export type VoceAltriCosti = (typeof VOCI_ALTRI_COSTI)[number];

export const NOMI_ALTRI_COSTI: Record<VoceAltriCosti, string> = {
  condominio: "Condominio",
  comuneCatasto: "Spese di comune e catasto",
  costiMutuo: "Costi del mutuo",
  utenzeVolture: "Utenze e volture",
  assicurazione: "Assicurazione",
  avvocato: "Avvocato",
  stagingRenderPulizie: "Staging, render e pulizie",
  altroForfait: "Altro (forfait)",
};

/** Le voci di spesa di uno scenario, nell'ordine del foglio. */
export const VOCI_SPESA = [
  "prezzoAcquisto",
  "imposte",
  "provvigioneAcquisto",
  "notaioOneriAsta",
  "opere",
  "imprevisti",
  "tecnicoPratiche",
  "altriCosti",
  "provvigioneVendita",
  "oneriFinanziari",
] as const;
export type VoceSpesa = (typeof VOCI_SPESA)[number];

export const NOMI_VOCI_SPESA: Record<VoceSpesa, string> = {
  prezzoAcquisto: "Prezzo d'acquisto",
  imposte: "Imposte",
  provvigioneAcquisto: "Provvigione d'acquisto",
  notaioOneriAsta: "Notaio o oneri d'asta",
  opere: "Opere",
  imprevisti: "Imprevisti",
  tecnicoPratiche: "Tecnico e pratiche",
  altriCosti: "Altri costi",
  provvigioneVendita: "Provvigione di vendita",
  oneriFinanziari: "Oneri finanziari",
};

/** Le voci calcolate che si possono scrivere a mano (es. il conto del notaio per le imposte). */
export const VOCI_SOVRASCRIVIBILI = ["imposte", "provvigioneAcquisto", "provvigioneVendita", "oneriFinanziari"] as const;
export type VoceSovrascrivibile = (typeof VOCI_SOVRASCRIVIBILI)[number];

// ── Dati in ingresso ────────────────────────────────────────────────────────────────────────────

export interface Superfici {
  commerciali?: number | null;
  netti?: number | null;
  balconi?: number | null;
  lordi?: number | null;
  giardino?: number | null;
}

export interface UnitaIniziale {
  nome: string;
  mq?: number | null;
  note?: string | null;
}

export interface InputCalcoloRoi {
  immobile?: string | null;
  link?: string | null;
  unitaIniziali?: readonly UnitaIniziale[];
  /** Le unità che si vendono, con il prezzo atteso (scenario target). */
  unitaFinali: readonly UnitaFinale[];
  superfici?: Superfici;
  /** Predefinito: privato, seconda casa. */
  regime?: RegimeAcquisto;
  renditaCatastale?: number | null;
  /** Predefinito: mercato libero. */
  canale?: Canale;
  /** Vende un privato senza agenzia: niente provvigione d'acquisto. */
  vendutoDaPrivatoSenzaAgenzia?: boolean;
  /** Prezzo d'acquisto, uguale nei tre scenari. */
  prezzoAcquisto: number | null;
  durataMesi: ValoreScenari<number | null>;
  notaioOneriAsta?: ValoreScenari<Importo>;
  opere?: ValoreScenari<Importo>;
  imprevisti?: ValoreScenari<Importo>;
  tecnicoPratiche?: ValoreScenari<Importo>;
  altriCosti?: Partial<Record<VoceAltriCosti, ValoreScenari<Importo>>>;
  /** Valori scritti a mano che sostituiscono il calcolo, scenario per scenario. */
  sovrascritture?: Partial<Record<VoceSovrascrivibile, ValoreScenari<Importo>>>;
}

// ── Risultato ───────────────────────────────────────────────────────────────────────────────────

export type Esito = "in_target" | "borderline" | "sotto_target" | "incompleto";

export type CodiceControlloRoi =
  | "parametri_non_validi"
  | "dati_mancanti"
  | "dati_non_validi"
  | "durata_non_positiva"
  | "unita_senza_prezzo"
  | "voci_non_compilate"
  | "altri_costi_non_compilati"
  | "importo_negativo"
  | "senza_rendita"
  | "valori_manuali"
  | "mq_commerciali_mancanti"
  | "computo_da_verificare"
  | "soglia_non_raggiungibile"
  | "roi_sotto_obiettivo"
  | "roe_sotto_obiettivo";

export interface RisultatoScenario {
  scenario: Scenario;
  durataMesi: number | null;
  /** Ricavo dello scenario. Null se nessuna unità ha un prezzo. */
  vendita: number | null;
  voci: Record<VoceSpesa, number>;
  dettaglioAltriCosti: Record<VoceAltriCosti, Importo>;
  dettaglioImposte: RisultatoImposte;
  /** Voci scritte a mano in questo scenario. */
  sovrascritte: VoceSovrascrivibile[];
  speseTotali: number;
  utile: number | null;
  roi: number | null;
  /** Opere + imprevisti. */
  lavori: number;
  lavoriNonAnticipati: number;
  cashOut: number;
  roeAnnuo: number | null;
  utileNetto: number | null;
  roeNettoAnnuo: number | null;
}

export interface RisultatoCalcoloRoi {
  etichettaFiscale: EtichettaStimaFiscale;
  parametriValidiDal: { calcolo: DataIso; vendite: DataIso; imposte: DataIso };
  regime: RegimeAcquisto;
  canale: Canale;
  vendite: RisultatoVendite;
  scenari: PerScenario<RisultatoScenario>;
  /** Prezzo d'acquisto a cui il ROI del peggiore vale la soglia dell'offerta max. */
  offertaMax: number | null;
  /** Prezzo d'acquisto a cui il ROI del peggiore vale la soglia del prezzo limite. */
  prezzoLimite: number | null;
  esito: Esito;
  /** Per scenario: il ROI e il ROE annuo raggiungono gli obiettivi? Null se non si calcolano. */
  obiettivi: PerScenario<{ roi: boolean | null; roeAnnuo: boolean | null }>;
  indicatori: {
    prezzoAcquistoEuroMq: number | null;
    lavoriEuroMq: PerScenario<number | null>;
    venditaEuroMq: PerScenario<number | null>;
  };
  controlli: Controllo<CodiceControlloRoi>[];
}

// ── Calcolo ─────────────────────────────────────────────────────────────────────────────────────

// Tolleranza nei confronti con le soglie: al prezzo dell'offerta max il ROI vale la soglia, ma il
// binario può dare 0.21999999999999997 invece di 0.22.
const MARGINE_SOGLIE = 1e-9;

const NOMI_SCENARI: Record<Scenario, string> = { peggiore: "peggiore", target: "target", migliore: "migliore" };

function perVoceAltriCosti<T>(calcola: (voce: VoceAltriCosti) => T): Record<VoceAltriCosti, T> {
  return {
    condominio: calcola("condominio"),
    comuneCatasto: calcola("comuneCatasto"),
    costiMutuo: calcola("costiMutuo"),
    utenzeVolture: calcola("utenzeVolture"),
    assicurazione: calcola("assicurazione"),
    avvocato: calcola("avvocato"),
    stagingRenderPulizie: calcola("stagingRenderPulizie"),
    altroForfait: calcola("altroForfait"),
  };
}

function perVoceSovrascrivibile<T>(calcola: (voce: VoceSovrascrivibile) => T): Record<VoceSovrascrivibile, T> {
  return {
    imposte: calcola("imposte"),
    provvigioneAcquisto: calcola("provvigioneAcquisto"),
    provvigioneVendita: calcola("provvigioneVendita"),
    oneriFinanziari: calcola("oneriFinanziari"),
  };
}

/** Tutto quello che non cambia al variare del prezzo d'acquisto (la ricerca dell'offerta max lo riusa). */
interface Contesto {
  parametri: ParametriCalcoloRoi;
  regime: RegimeAcquisto;
  rendita: number | null;
  senzaProvvigioneAcquisto: boolean;
  vendite: RisultatoVendite;
  durate: PerScenario<number | null>;
  notaioOneriAsta: PerScenario<Importo>;
  opere: PerScenario<Importo>;
  imprevisti: PerScenario<Importo>;
  tecnicoPratiche: PerScenario<Importo>;
  altriCosti: Record<VoceAltriCosti, PerScenario<Importo>>;
  sovrascritture: Record<VoceSovrascrivibile, PerScenario<Importo>>;
}

function durataValida(durata: number | null): number | null {
  return durata !== null && durata > 0 ? durata : null;
}

/** Uno scenario a un dato prezzo d'acquisto. */
function calcolaScenario(contesto: Contesto, scenario: Scenario, prezzo: number): RisultatoScenario {
  const { calcolo } = contesto.parametri;
  const durata = durataValida(contesto.durate[scenario]);
  const vendita = contesto.vendite.totali[scenario];
  const manuale = (voce: VoceSovrascrivibile): Importo => contesto.sovrascritture[voce][scenario];
  const sovrascritte = VOCI_SOVRASCRIVIBILI.filter((voce) => manuale(voce) !== null);

  const dettaglioImposte = calcolaImposteAcquisto(
    { regime: contesto.regime, prezzo, renditaCatastale: contesto.rendita },
    contesto.parametri.imposte,
  );
  const imposte = manuale("imposte") ?? dettaglioImposte.totale;
  // Alle aste e quando vende un privato senza agenzia la provvigione d'acquisto è zero.
  const provvigioneAcquisto =
    manuale("provvigioneAcquisto") ?? (contesto.senzaProvvigioneAcquisto ? 0 : prezzo * calcolo.provvigioneAcquisto);
  const notaioOneriAsta = contesto.notaioOneriAsta[scenario] ?? 0;
  const opere = contesto.opere[scenario] ?? 0;
  const imprevisti = contesto.imprevisti[scenario] ?? 0;
  const tecnicoPratiche = contesto.tecnicoPratiche[scenario] ?? 0;
  const dettaglioAltriCosti = perVoceAltriCosti((voce) => contesto.altriCosti[voce][scenario]);
  const altriCosti = sommaImporti(Object.values(dettaglioAltriCosti));
  const provvigioneVendita =
    manuale("provvigioneVendita") ?? (vendita === null ? 0 : vendita * calcolo.provvigioneVendita);

  // Oneri finanziari: tasso × (spese senza provvigione di vendita e senza oneri) × mesi / 12.
  const capitaleImpiegato =
    prezzo + imposte + provvigioneAcquisto + notaioOneriAsta + opere + imprevisti + tecnicoPratiche + altriCosti;
  const oneri =
    manuale("oneriFinanziari") ??
    (durata === null ? 0 : oneriFinanziari(calcolo.tassoDenaroAnnuo, capitaleImpiegato, durata));

  const speseTotali = capitaleImpiegato + provvigioneVendita + oneri;
  const utile = vendita === null ? null : vendita - speseTotali;
  const lavori = opere + imprevisti;
  const nonAnticipati = lavoriNonAnticipati(lavori, calcolo.accontoOpere);
  // Cash out: quello che esce prima di vendere. La provvigione di vendita e i lavori non anticipati
  // si pagano col ricavo.
  const cashOut = speseTotali - provvigioneVendita - nonAnticipati;
  const netto = utile === null ? null : utileNetto(utile, calcolo.impostaUtile);

  return {
    scenario,
    durataMesi: contesto.durate[scenario],
    vendita,
    voci: {
      prezzoAcquisto: prezzo,
      imposte,
      provvigioneAcquisto,
      notaioOneriAsta,
      opere,
      imprevisti,
      tecnicoPratiche,
      altriCosti,
      provvigioneVendita,
      oneriFinanziari: oneri,
    },
    dettaglioAltriCosti,
    dettaglioImposte,
    sovrascritte,
    speseTotali,
    utile,
    roi: roiDa(utile, speseTotali),
    lavori,
    lavoriNonAnticipati: nonAnticipati,
    cashOut,
    roeAnnuo: roeAnnuo(utile, cashOut, durata),
    utileNetto: netto,
    roeNettoAnnuo: roeAnnuo(netto, cashOut, durata),
  };
}

/** L'esito dal ROI dello scenario peggiore (lo stesso scenario dell'offerta max e del prezzo limite). */
export function esitoDaRoi(roiPeggiore: number, calcolo: Pick<ParametriCalcolo, "roiOffertaMax" | "roiPrezzoLimite">): Esito {
  if (roiPeggiore >= calcolo.roiOffertaMax - MARGINE_SOGLIE) return "in_target";
  if (roiPeggiore >= calcolo.roiPrezzoLimite - MARGINE_SOGLIE) return "borderline";
  return "sotto_target";
}

function raggiunge(valore: number | null, obiettivo: number): boolean | null {
  return valore === null ? null : valore >= obiettivo - MARGINE_SOGLIE;
}

/**
 * Il Calcolo ROI di un immobile. I parametri arrivano dal gestionale (o da PARAMETRI_ESEMPIO nelle
 * prove). Le imposte e il ROE netto sono stime fiscali: il risultato porta l'etichetta apposta.
 */
export function calcolaRoi(input: InputCalcoloRoi, parametri: ParametriCalcoloRoi): RisultatoCalcoloRoi {
  const { calcolo } = parametri;
  const controlli: Controllo<CodiceControlloRoi>[] = [...controllaParametriCalcoloRoi(parametri)];
  const parametriValidi = controlli.length === 0;

  // Regime e canale.
  const regimeRichiesto = input.regime ?? "privato_seconda_casa";
  const regime: RegimeAcquisto = REGIMI_ACQUISTO.includes(regimeRichiesto) ? regimeRichiesto : "privato_seconda_casa";
  if (regime !== regimeRichiesto) {
    controlli.push(errore("dati_non_validi", `Regime d'acquisto sconosciuto: «${String(regimeRichiesto)}».`));
  }
  const canaleRichiesto = input.canale ?? "mercato_libero";
  const canale: Canale = CANALI.includes(canaleRichiesto) ? canaleRichiesto : "mercato_libero";
  if (canale !== canaleRichiesto) {
    controlli.push(errore("dati_non_validi", `Canale sconosciuto: «${String(canaleRichiesto)}».`));
  }

  // Prezzo d'acquisto.
  const prezzoInserito = numeroValido(input.prezzoAcquisto);
  if (prezzoInserito === null) controlli.push(errore("dati_mancanti", "Manca il prezzo d'acquisto."));
  else if (prezzoInserito < 0) controlli.push(errore("dati_non_validi", "Il prezzo d'acquisto non può essere negativo."));
  const prezzo = prezzoInserito !== null && prezzoInserito >= 0 ? prezzoInserito : 0;

  // Vendite.
  const vendite = calcolaVendite(input.unitaFinali ?? [], parametri.vendite);
  if (vendite.totali.target === null) {
    controlli.push(errore("dati_mancanti", "Manca il prezzo atteso di almeno un'unità finale."));
  } else if (vendite.unitaSenzaPrezzo.length > 0) {
    controlli.push(
      avviso("unita_senza_prezzo", `Unità senza prezzo atteso: ${elenco(vendite.unitaSenzaPrezzo)}. Non contano nella vendita.`),
    );
  }
  if (vendite.unitaConPrezzoNegativo.length > 0) {
    controlli.push(
      errore("dati_non_validi", `Prezzo atteso negativo per: ${elenco(vendite.unitaConPrezzoNegativo)}. Non contano nella vendita.`),
    );
  }

  // Durate.
  const durate = espandiImporto(input.durataMesi);
  const senzaDurata = SCENARI.filter((scenario) => durate[scenario] === null);
  const durataNonPositiva = SCENARI.filter((scenario) => {
    const durata = durate[scenario];
    return durata !== null && durata <= 0;
  });
  if (senzaDurata.length > 0) {
    controlli.push(errore("dati_mancanti", `Manca la durata in mesi: scenario ${elenco(senzaDurata.map((s) => NOMI_SCENARI[s]))}.`));
  }
  if (durataNonPositiva.length > 0) {
    controlli.push(
      errore(
        "durata_non_positiva",
        `La durata deve essere maggiore di zero mesi: scenario ${elenco(durataNonPositiva.map((s) => NOMI_SCENARI[s]))}. ` +
          "Senza durata non si calcolano ROE annuo e oneri finanziari.",
      ),
    );
  }

  // Voci di spesa.
  const notaioOneriAsta = espandiImporto(input.notaioOneriAsta);
  const opere = espandiImporto(input.opere);
  const imprevisti = espandiImporto(input.imprevisti);
  const tecnicoPratiche = espandiImporto(input.tecnicoPratiche);
  const altriCosti = perVoceAltriCosti((voce) => espandiImporto(input.altriCosti?.[voce]));
  const sovrascritture = perVoceSovrascrivibile((voce) => espandiImporto(input.sovrascritture?.[voce]));

  const vociPrincipali: [string, PerScenario<Importo>][] = [
    [NOMI_VOCI_SPESA.notaioOneriAsta, notaioOneriAsta],
    [NOMI_VOCI_SPESA.opere, opere],
    [NOMI_VOCI_SPESA.imprevisti, imprevisti],
    [NOMI_VOCI_SPESA.tecnicoPratiche, tecnicoPratiche],
  ];
  const mancaInQualcheScenario = (valori: PerScenario<Importo>): boolean => SCENARI.some((s) => valori[s] === null);
  const vociVuote = vociPrincipali.filter(([, valori]) => mancaInQualcheScenario(valori)).map(([nome]) => nome);
  if (vociVuote.length > 0) {
    controlli.push(
      avviso(
        "voci_non_compilate",
        `Voci non compilate: ${elenco(vociVuote)}. Nel totale contano zero: se la spesa non c'è, scrivi 0.`,
      ),
    );
  }
  const altriVuoti = VOCI_ALTRI_COSTI.filter((voce) => mancaInQualcheScenario(altriCosti[voce]));
  if (altriVuoti.length > 0) {
    controlli.push(
      avviso(
        "altri_costi_non_compilati",
        `Altri costi non compilati: ${elenco(altriVuoti.map((voce) => NOMI_ALTRI_COSTI[voce]))}. ` +
          "Una voce vuota non vale zero: se la spesa non c'è, scrivi 0.",
      ),
    );
  }
  const tutteLeVoci: [string, PerScenario<Importo>][] = [
    ...vociPrincipali,
    ...VOCI_ALTRI_COSTI.map((voce): [string, PerScenario<Importo>] => [NOMI_ALTRI_COSTI[voce], altriCosti[voce]]),
    ...VOCI_SOVRASCRIVIBILI.map((voce): [string, PerScenario<Importo>] => [NOMI_VOCI_SPESA[voce], sovrascritture[voce]]),
  ];
  const negative = tutteLeVoci
    .filter(([, valori]) => SCENARI.some((s) => (valori[s] ?? 0) < 0))
    .map(([nome]) => nome);
  if (negative.length > 0) {
    controlli.push(avviso("importo_negativo", `Importi negativi in: ${elenco(negative)}. Controlla che siano voluti.`));
  }
  const manuali = VOCI_SOVRASCRIVIBILI.filter((voce) => SCENARI.some((s) => sovrascritture[voce][s] !== null));
  if (manuali.length > 0) {
    controlli.push(
      avviso(
        "valori_manuali",
        `Valori scritti a mano al posto del calcolo: ${elenco(manuali.map((voce) => NOMI_VOCI_SPESA[voce]))}.`,
      ),
    );
  }

  const contesto: Contesto = {
    parametri,
    regime,
    rendita: numeroValido(input.renditaCatastale),
    senzaProvvigioneAcquisto: canale === "asta" || input.vendutoDaPrivatoSenzaAgenzia === true,
    vendite,
    durate,
    notaioOneriAsta,
    opere,
    imprevisti,
    tecnicoPratiche,
    altriCosti,
    sovrascritture,
  };
  const scenari = perOgniScenario((scenario) => calcolaScenario(contesto, scenario, prezzo));

  // Senza rendita le imposte sono una stima sul prezzo (se non sono state scritte a mano).
  const imposteStimate = SCENARI.find(
    (s) => scenari[s].dettaglioImposte.stimataSulPrezzo && !scenari[s].sovrascritte.includes("imposte"),
  );
  if (imposteStimate !== undefined) {
    const testo = scenari[imposteStimate].dettaglioImposte.avvisi[0] ?? "Imposte stimate sul prezzo.";
    controlli.push(avviso("senza_rendita", testo));
  }

  // Costo dei lavori al mq commerciale.
  const mqCommerciali = numeroValido(input.superfici?.commerciali);
  const mqValidi = mqCommerciali !== null && mqCommerciali > 0 ? mqCommerciali : null;
  const lavoriEuroMq = perOgniScenario((s) => (mqValidi === null ? null : dividi(scenari[s].lavori, mqValidi)));
  if (mqValidi === null) {
    controlli.push(
      avviso("mq_commerciali_mancanti", "Mancano i mq commerciali: non si può controllare il costo dei lavori al mq."),
    );
  } else {
    let piuBasso: Scenario | null = null;
    for (const scenario of SCENARI) {
      const valore = lavoriEuroMq[scenario] ?? 0;
      if (piuBasso === null || valore < (lavoriEuroMq[piuBasso] ?? 0)) piuBasso = scenario;
    }
    const valore = piuBasso === null ? null : lavoriEuroMq[piuBasso];
    if (piuBasso !== null && valore !== null && valore < calcolo.sogliaLavoriEuroMq) {
      controlli.push(
        avviso(
          "computo_da_verificare",
          `Lavori (opere + imprevisti) a ${testoEuro(valore, 0)}/mq commerciale nello scenario ${NOMI_SCENARI[piuBasso]}: ` +
            `sotto la soglia di ${testoEuro(calcolo.sogliaLavoriEuroMq, 0)}/mq. Computo da verificare.`,
          piuBasso,
        ),
      );
    }
  }

  // Offerta max e prezzo limite: il prezzo a cui il ROI del peggiore vale la soglia.
  const peggiore = "peggiore";
  const oneriCalcolabili =
    calcolo.tassoDenaroAnnuo === 0 ||
    durataValida(durate[peggiore]) !== null ||
    sovrascritture.oneriFinanziari[peggiore] !== null;
  const ricercaPossibile = parametriValidi && vendite.totali[peggiore] !== null && oneriCalcolabili;
  const roiPeggioreAlPrezzo = (prova: number): number | null => calcolaScenario(contesto, peggiore, prova).roi;
  const offertaMax = ricercaPossibile ? cercaUltimoSopraSoglia(roiPeggioreAlPrezzo, calcolo.roiOffertaMax) : null;
  const prezzoLimite = ricercaPossibile ? cercaUltimoSopraSoglia(roiPeggioreAlPrezzo, calcolo.roiPrezzoLimite) : null;
  if (ricercaPossibile && prezzoLimite === null) {
    controlli.push(
      avviso(
        "soglia_non_raggiungibile",
        `Nemmeno a prezzo zero lo scenario peggiore arriva al ROI del prezzo limite (${testoPercentuale(calcolo.roiPrezzoLimite, 0)}).`,
      ),
    );
  } else if (ricercaPossibile && offertaMax === null) {
    controlli.push(
      avviso(
        "soglia_non_raggiungibile",
        `Nemmeno a prezzo zero lo scenario peggiore arriva al ROI dell'offerta max (${testoPercentuale(calcolo.roiOffertaMax, 0)}).`,
      ),
    );
  }

  // Esito: si guarda il peggiore, coerente con offerta max e prezzo limite.
  const roiPeggiore = scenari.peggiore.roi;
  const esito: Esito = ciSonoErrori(controlli) || roiPeggiore === null ? "incompleto" : esitoDaRoi(roiPeggiore, calcolo);

  // Obiettivi di ROI e ROE: l'avviso guarda lo scenario target, quello atteso.
  const obiettivi = perOgniScenario((s) => ({
    roi: raggiunge(scenari[s].roi, calcolo.obiettivoRoi),
    roeAnnuo: raggiunge(scenari[s].roeAnnuo, calcolo.obiettivoRoeAnnuo),
  }));
  const target = scenari.target;
  if (obiettivi.target.roi === false && target.roi !== null) {
    controlli.push(
      avviso(
        "roi_sotto_obiettivo",
        `ROI dello scenario target al ${testoPercentuale(target.roi)}: sotto l'obiettivo del ${testoPercentuale(calcolo.obiettivoRoi, 0)}.`,
        "target",
      ),
    );
  }
  if (obiettivi.target.roeAnnuo === false && target.roeAnnuo !== null) {
    controlli.push(
      avviso(
        "roe_sotto_obiettivo",
        `ROE annuo dello scenario target al ${testoPercentuale(target.roeAnnuo)}: sotto l'obiettivo del ${testoPercentuale(calcolo.obiettivoRoeAnnuo, 0)}.`,
        "target",
      ),
    );
  }

  return {
    etichettaFiscale: ETICHETTA_STIMA_FISCALE,
    parametriValidiDal: {
      calcolo: parametri.calcolo.validiDal,
      vendite: parametri.vendite.validiDal,
      imposte: parametri.imposte.validiDal,
    },
    regime,
    canale,
    vendite,
    scenari,
    offertaMax,
    prezzoLimite,
    esito,
    obiettivi,
    indicatori: {
      prezzoAcquistoEuroMq: mqValidi === null || prezzoInserito === null ? null : dividi(prezzoInserito, mqValidi),
      lavoriEuroMq,
      venditaEuroMq: perOgniScenario((s) => {
        const vendita = scenari[s].vendita;
        return mqValidi === null || vendita === null ? null : dividi(vendita, mqValidi);
      }),
    },
    controlli,
  };
}
