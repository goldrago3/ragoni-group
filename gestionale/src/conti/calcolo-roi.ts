// Calcolo ROI: riproduce il template Google Sheets.
// Tre scenari (peggiore, target, migliore), le voci di spesa, utile, ROI, cash out, ROE annuo e
// ROE netto; poi l'offerta max e il prezzo limite (ricerca numerica sul prezzo) e l'esito.
import { avviso, ciSonoErrori, elenco, eOggetto, errore, testoEuro, testoPercentuale } from "./controlli";
import { eDataIso } from "./date";
import { lavoriNonAnticipati, oneriFinanziari, roeAnnuo, roiDa, utileNetto } from "./formule";
import { calcolaImposteAcquisto, messaggioSenzaRendita, type RisultatoImposte } from "./imposte";
import { dividi, numeroValido, sommaImporti, statoNumero, type StatoNumero } from "./numeri";
import {
  controllaParametriCalcoloRoi,
  REGIMI_ACQUISTO,
  type ParametriCalcolo,
  type ParametriCalcoloRoi,
  type ParametriImposte,
  type RegimeAcquisto,
} from "./parametri";
import { cercaUltimoSopraSoglia } from "./risolutore";
import { espandiImporto, perOgniScenario, statoPerScenario } from "./scenari";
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
  | "mq_commerciali_non_validi"
  | "computo_da_verificare"
  | "soglia_non_raggiungibile"
  | "roi_sotto_obiettivo"
  | "roe_sotto_obiettivo";

/**
 * Uno scenario. «Null = non si sa», mai zero: senza un prezzo d'acquisto valido, con parametri non
 * validi o con un dato scritto male (testo, NaN, infinito) i conti che ne dipendono valgono null.
 */
export interface RisultatoScenario {
  scenario: Scenario;
  durataMesi: number | null;
  /** Ricavo dello scenario. Null se nessuna unità ha un prezzo. */
  vendita: number | null;
  /**
   * Le voci di spesa. Una voce vuota resta null (come una cella vuota) ma nelle spese totali conta
   * zero, con il suo avviso. Le voci calcolate sono null se manca quello che serve per calcolarle.
   */
  voci: Record<VoceSpesa, number | null>;
  dettaglioAltriCosti: Record<VoceAltriCosti, Importo>;
  /** Null se le imposte non si sono calcolate (prezzo mancante, regime o parametri non validi). */
  dettaglioImposte: RisultatoImposte | null;
  /** Voci scritte a mano in questo scenario. */
  sovrascritte: VoceSovrascrivibile[];
  speseTotali: number | null;
  utile: number | null;
  roi: number | null;
  /** Opere + imprevisti (le voci vuote contano zero). */
  lavori: number;
  lavoriNonAnticipati: number | null;
  cashOut: number | null;
  roeAnnuo: number | null;
  utileNetto: number | null;
  roeNettoAnnuo: number | null;
}

export interface RisultatoCalcoloRoi {
  etichettaFiscale: EtichettaStimaFiscale;
  /** Da quando valgono i parametri usati. Null se il gruppo manca o non ha una data valida. */
  parametriValidiDal: { calcolo: DataIso | null; vendite: DataIso | null; imposte: DataIso | null };
  /** Null se nei dati il regime non è uno di quelli previsti. */
  regime: RegimeAcquisto | null;
  /** Null se nei dati il canale non è uno di quelli previsti. */
  canale: Canale | null;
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

/** Una voce di spesa letta dai dati: i valori per scenario e, per ciascuno, com'era scritto. */
interface VoceLetta {
  nome: string;
  valori: PerScenario<Importo>;
  stati: PerScenario<StatoNumero>;
}

function leggiVoce(nome: string, valore: ValoreScenari<Importo> | undefined): VoceLetta {
  return { nome, valori: espandiImporto(valore), stati: statoPerScenario(valore) };
}

/** Tutto quello che non cambia al variare del prezzo d'acquisto (la ricerca dell'offerta max lo riusa). */
interface Contesto {
  /** Null se i parametri non sono validi: allora nessun conto, solo i dati letti. */
  conti: { calcolo: ParametriCalcolo; imposte: ParametriImposte } | null;
  /** Null se il regime nei dati non è valido: le imposte non si sanno (salvo valori scritti a mano). */
  regime: RegimeAcquisto | null;
  /** La rendita com'è nei dati: calcolaImposteAcquisto distingue mancante e non valida. */
  rendita: number | null;
  /** Null se il canale nei dati non è valido: la provvigione d'acquisto non si sa. */
  senzaProvvigioneAcquisto: boolean | null;
  vendite: RisultatoVendite;
  durate: PerScenario<number | null>;
  notaioOneriAsta: PerScenario<Importo>;
  opere: PerScenario<Importo>;
  imprevisti: PerScenario<Importo>;
  tecnicoPratiche: PerScenario<Importo>;
  altriCosti: Record<VoceAltriCosti, PerScenario<Importo>>;
  sovrascritture: Record<VoceSovrascrivibile, PerScenario<Importo>>;
  /** Per scenario: c'è una voce scritta ma non numerica? Allora i totali non si calcolano. */
  vociNonValide: PerScenario<boolean>;
}

function durataValida(durata: number | null): number | null {
  return durata !== null && durata > 0 ? durata : null;
}

/** Uno scenario a un dato prezzo d'acquisto (null = prezzo mancante o non valido). */
function calcolaScenario(contesto: Contesto, scenario: Scenario, prezzo: number | null): RisultatoScenario {
  const { conti } = contesto;
  const durata = durataValida(contesto.durate[scenario]);
  const vendita = contesto.vendite.totali[scenario];
  const manuale = (voce: VoceSovrascrivibile): Importo => contesto.sovrascritture[voce][scenario];
  const sovrascritte = VOCI_SOVRASCRIVIBILI.filter((voce) => manuale(voce) !== null);

  // Le voci vuote restano null nel dettaglio e nei totali contano zero, come una cella vuota nel foglio.
  const notaioOneriAsta = contesto.notaioOneriAsta[scenario];
  const opere = contesto.opere[scenario];
  const imprevisti = contesto.imprevisti[scenario];
  const tecnicoPratiche = contesto.tecnicoPratiche[scenario];
  const dettaglioAltriCosti = perVoceAltriCosti((voce) => contesto.altriCosti[voce][scenario]);
  const altriCosti = sommaImporti(Object.values(dettaglioAltriCosti));

  const dettaglioImposte =
    conti === null || prezzo === null || contesto.regime === null
      ? null
      : calcolaImposteAcquisto({ regime: contesto.regime, prezzo, renditaCatastale: contesto.rendita }, conti.imposte);
  const imposte = manuale("imposte") ?? dettaglioImposte?.totale ?? null;
  // Alle aste e quando vende un privato senza agenzia la provvigione d'acquisto è zero.
  const provvigioneAcquisto =
    manuale("provvigioneAcquisto") ??
    (contesto.senzaProvvigioneAcquisto === true
      ? 0
      : conti === null || prezzo === null || contesto.senzaProvvigioneAcquisto === null
        ? null
        : prezzo * conti.calcolo.provvigioneAcquisto);
  const provvigioneVendita =
    manuale("provvigioneVendita") ?? (conti === null || vendita === null ? null : vendita * conti.calcolo.provvigioneVendita);

  // Oneri finanziari: tasso × (spese senza provvigione di vendita e senza oneri) × mesi / 12.
  // Quello che non si sa (prezzo, imposte, un dato scritto male) non diventa zero: i totali restano null.
  const capitaleImpiegato =
    conti === null || prezzo === null || imposte === null || provvigioneAcquisto === null || contesto.vociNonValide[scenario]
      ? null
      : prezzo +
        imposte +
        provvigioneAcquisto +
        (notaioOneriAsta ?? 0) +
        (opere ?? 0) +
        (imprevisti ?? 0) +
        (tecnicoPratiche ?? 0) +
        altriCosti;
  const oneri =
    manuale("oneriFinanziari") ??
    (conti === null
      ? null
      : conti.calcolo.tassoDenaroAnnuo === 0
        ? 0
        : capitaleImpiegato === null || durata === null
          ? null
          : oneriFinanziari(conti.calcolo.tassoDenaroAnnuo, capitaleImpiegato, durata));

  const speseTotali =
    capitaleImpiegato === null || provvigioneVendita === null || oneri === null
      ? null
      : capitaleImpiegato + provvigioneVendita + oneri;
  const utile = vendita === null || speseTotali === null ? null : vendita - speseTotali;
  const lavori = (opere ?? 0) + (imprevisti ?? 0);
  const nonAnticipati = conti === null ? null : lavoriNonAnticipati(lavori, conti.calcolo.accontoOpere);
  // Cash out: quello che esce prima di vendere. La provvigione di vendita e i lavori non anticipati
  // si pagano col ricavo.
  const cashOut =
    speseTotali === null || provvigioneVendita === null || nonAnticipati === null
      ? null
      : speseTotali - provvigioneVendita - nonAnticipati;
  const netto = utile === null || conti === null ? null : utileNetto(utile, conti.calcolo.impostaUtile);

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

/** La data di validità di un gruppo di parametri, senza fidarsi della forma (arrivano da JSON). */
function validoDal(parametri: unknown, gruppo: keyof ParametriCalcoloRoi): DataIso | null {
  if (!eOggetto(parametri)) return null;
  const valore = parametri[gruppo];
  return eOggetto(valore) && eDataIso(valore.validiDal) ? valore.validiDal : null;
}

/**
 * Il Calcolo ROI di un immobile. I parametri arrivano dal gestionale (o da PARAMETRI_ESEMPIO nelle
 * prove). Le imposte e il ROE netto sono stime fiscali: il risultato porta l'etichetta apposta.
 * Non lancia eccezioni: dati e parametri sbagliati diventano controlli, e i conti che ne dipendono null.
 */
export function calcolaRoi(input: InputCalcoloRoi, parametri: ParametriCalcoloRoi): RisultatoCalcoloRoi {
  const controlli: Controllo<CodiceControlloRoi>[] = [...controllaParametriCalcoloRoi(parametri)];
  // Con parametri non validi non si calcola nessun conto: i dati si leggono e si controllano lo stesso.
  const conti = controlli.length === 0 ? { calcolo: parametri.calcolo, imposte: parametri.imposte } : null;

  // Regime e canale.
  const regimeRichiesto = input.regime ?? "privato_seconda_casa";
  const regime: RegimeAcquisto | null = REGIMI_ACQUISTO.includes(regimeRichiesto) ? regimeRichiesto : null;
  if (regime === null) {
    controlli.push(errore("dati_non_validi", `Regime d'acquisto sconosciuto: «${String(regimeRichiesto)}».`));
  }
  const canaleRichiesto = input.canale ?? "mercato_libero";
  const canale: Canale | null = CANALI.includes(canaleRichiesto) ? canaleRichiesto : null;
  if (canale === null) {
    controlli.push(errore("dati_non_validi", `Canale sconosciuto: «${String(canaleRichiesto)}».`));
  }

  // Prezzo d'acquisto: mancante e non valido sono cose diverse, ma in tutti e due i casi gli scenari
  // al prezzo inserito non si calcolano (niente conti a prezzo zero).
  const statoPrezzo = statoNumero(input.prezzoAcquisto);
  const prezzoLetto = numeroValido(input.prezzoAcquisto);
  if (statoPrezzo === "mancante") controlli.push(errore("dati_mancanti", "Manca il prezzo d'acquisto."));
  else if (statoPrezzo === "non_valido") controlli.push(errore("dati_non_validi", "Il prezzo d'acquisto non è un numero valido."));
  else if (prezzoLetto !== null && prezzoLetto < 0) {
    controlli.push(errore("dati_non_validi", "Il prezzo d'acquisto non può essere negativo."));
  }
  const prezzo = prezzoLetto !== null && prezzoLetto >= 0 ? prezzoLetto : null;

  // Vendite.
  const vendite = calcolaVendite(input.unitaFinali, conti === null ? null : parametri.vendite);
  if (vendite.unitaNonValide.length > 0) {
    controlli.push(
      errore("dati_non_validi", `Unità finali scritte male: ${elenco(vendite.unitaNonValide)}. Non contano nella vendita.`),
    );
  }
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
  if (vendite.unitaConPrezzoNonValido.length > 0) {
    controlli.push(
      errore(
        "dati_non_validi",
        `Prezzo atteso non valido (non è un numero) per: ${elenco(vendite.unitaConPrezzoNonValido)}. Non contano nella vendita.`,
      ),
    );
  }

  // Durate.
  const durate = espandiImporto(input.durataMesi);
  const statiDurata = statoPerScenario(input.durataMesi);
  const nomiScenari = (scenari: readonly Scenario[]): string => elenco(scenari.map((s) => NOMI_SCENARI[s]));
  const senzaDurata = SCENARI.filter((scenario) => statiDurata[scenario] === "mancante");
  const durataNonValida = SCENARI.filter((scenario) => statiDurata[scenario] === "non_valido");
  const durataNonPositiva = SCENARI.filter((scenario) => {
    const durata = durate[scenario];
    return durata !== null && durata <= 0;
  });
  if (senzaDurata.length > 0) {
    controlli.push(errore("dati_mancanti", `Manca la durata in mesi: scenario ${nomiScenari(senzaDurata)}.`));
  }
  if (durataNonValida.length > 0) {
    controlli.push(errore("dati_non_validi", `La durata in mesi non è un numero valido: scenario ${nomiScenari(durataNonValida)}.`));
  }
  if (durataNonPositiva.length > 0) {
    controlli.push(
      errore(
        "durata_non_positiva",
        `La durata deve essere maggiore di zero mesi: scenario ${nomiScenari(durataNonPositiva)}. ` +
          "Senza durata non si calcolano ROE annuo e oneri finanziari.",
      ),
    );
  }

  // Voci di spesa.
  const notaioOneriAsta = leggiVoce(NOMI_VOCI_SPESA.notaioOneriAsta, input.notaioOneriAsta);
  const opere = leggiVoce(NOMI_VOCI_SPESA.opere, input.opere);
  const imprevisti = leggiVoce(NOMI_VOCI_SPESA.imprevisti, input.imprevisti);
  const tecnicoPratiche = leggiVoce(NOMI_VOCI_SPESA.tecnicoPratiche, input.tecnicoPratiche);
  const altriCosti = perVoceAltriCosti((voce) => leggiVoce(NOMI_ALTRI_COSTI[voce], input.altriCosti?.[voce]));
  const sovrascritture = perVoceSovrascrivibile((voce) => leggiVoce(NOMI_VOCI_SPESA[voce], input.sovrascritture?.[voce]));

  const vociPrincipali = [notaioOneriAsta, opere, imprevisti, tecnicoPratiche];
  const vociAltriCosti = VOCI_ALTRI_COSTI.map((voce) => altriCosti[voce]);
  const tutteLeVoci = [...vociPrincipali, ...vociAltriCosti, ...VOCI_SOVRASCRIVIBILI.map((voce) => sovrascritture[voce])];
  const mancaInQualcheScenario = (voce: VoceLetta): boolean => SCENARI.some((s) => voce.stati[s] === "mancante");

  const vociVuote = vociPrincipali.filter(mancaInQualcheScenario).map((voce) => voce.nome);
  if (vociVuote.length > 0) {
    controlli.push(
      avviso(
        "voci_non_compilate",
        `Voci non compilate: ${elenco(vociVuote)}. Nel totale contano zero: se la spesa non c'è, scrivi 0.`,
      ),
    );
  }
  const altriVuoti = vociAltriCosti.filter(mancaInQualcheScenario).map((voce) => voce.nome);
  if (altriVuoti.length > 0) {
    controlli.push(
      avviso(
        "altri_costi_non_compilati",
        `Altri costi non compilati: ${elenco(altriVuoti)}. Una voce vuota non vale zero: se la spesa non c'è, scrivi 0.`,
      ),
    );
  }
  // Un valore scritto ma non numerico (testo, NaN, infinito) non è una voce vuota: è un errore, e
  // nello scenario dove compare i totali non si calcolano.
  const nonValide = tutteLeVoci.filter((voce) => SCENARI.some((s) => voce.stati[s] === "non_valido")).map((voce) => voce.nome);
  if (nonValide.length > 0) {
    controlli.push(
      errore(
        "dati_non_validi",
        `Valori che non sono numeri in: ${elenco(nonValide)}. Correggili: finché restano così spese, utile e ROI non si calcolano.`,
      ),
    );
  }
  const vociNonValide = perOgniScenario((s) => tutteLeVoci.some((voce) => voce.stati[s] === "non_valido"));
  const negative = tutteLeVoci.filter((voce) => SCENARI.some((s) => (voce.valori[s] ?? 0) < 0)).map((voce) => voce.nome);
  if (negative.length > 0) {
    controlli.push(avviso("importo_negativo", `Importi negativi in: ${elenco(negative)}. Controlla che siano voluti.`));
  }
  const manuali = VOCI_SOVRASCRIVIBILI.filter((voce) => SCENARI.some((s) => sovrascritture[voce].valori[s] !== null));
  if (manuali.length > 0) {
    controlli.push(
      avviso(
        "valori_manuali",
        `Valori scritti a mano al posto del calcolo: ${elenco(manuali.map((voce) => NOMI_VOCI_SPESA[voce]))}.`,
      ),
    );
  }

  // Rendita catastale: vuota (o zero) vuol dire che manca; negativa o non numerica non è valida.
  const statoRendita = statoNumero(input.renditaCatastale);
  const renditaLetta = numeroValido(input.renditaCatastale);
  const renditaNonValida = statoRendita === "non_valido" || (renditaLetta !== null && renditaLetta < 0);
  if (renditaNonValida) {
    controlli.push(
      errore("dati_non_validi", "La rendita catastale non è valida: deve essere un numero maggiore di zero (vuota se non la sai)."),
    );
  }

  const contesto: Contesto = {
    conti,
    regime,
    rendita: input.renditaCatastale ?? null,
    senzaProvvigioneAcquisto: canale === "asta" || input.vendutoDaPrivatoSenzaAgenzia === true ? true : canale === null ? null : false,
    vendite,
    durate,
    notaioOneriAsta: notaioOneriAsta.valori,
    opere: opere.valori,
    imprevisti: imprevisti.valori,
    tecnicoPratiche: tecnicoPratiche.valori,
    altriCosti: perVoceAltriCosti((voce) => altriCosti[voce].valori),
    sovrascritture: perVoceSovrascrivibile((voce) => sovrascritture[voce].valori),
    vociNonValide,
  };
  const scenari = perOgniScenario((scenario) => calcolaScenario(contesto, scenario, prezzo));

  // Senza rendita le imposte sono una stima sul prezzo (se non sono state scritte a mano).
  const regola = conti === null || regime === null ? null : conti.imposte.regimi[regime];
  const renditaMancante = !renditaNonValida && !(renditaLetta !== null && renditaLetta > 0);
  if (
    regola !== null &&
    regola.base === "valore_catastale" &&
    renditaMancante &&
    SCENARI.some((s) => sovrascritture.imposte.valori[s] === null)
  ) {
    controlli.push(avviso("senza_rendita", messaggioSenzaRendita(regola.aliquota)));
  }

  // Costo dei lavori al mq commerciale.
  const statoMq = statoNumero(input.superfici?.commerciali);
  const mqLetti = numeroValido(input.superfici?.commerciali);
  const mqValidi = mqLetti !== null && mqLetti > 0 ? mqLetti : null;
  const lavoriEuroMq = perOgniScenario((s) =>
    mqValidi === null || vociNonValide[s] ? null : dividi(scenari[s].lavori, mqValidi),
  );
  if (statoMq === "mancante") {
    controlli.push(
      avviso("mq_commerciali_mancanti", "Mancano i mq commerciali: non si può controllare il costo dei lavori al mq."),
    );
  } else if (mqValidi === null) {
    controlli.push(
      avviso(
        "mq_commerciali_non_validi",
        "I mq commerciali non sono validi (devono essere un numero maggiore di zero): non si può controllare il costo dei lavori al mq.",
      ),
    );
  } else if (conti !== null) {
    let piuBasso: Scenario | null = null;
    for (const scenario of SCENARI) {
      const valore = lavoriEuroMq[scenario];
      if (valore === null) continue;
      const minimo = piuBasso === null ? null : lavoriEuroMq[piuBasso];
      if (minimo === null || minimo === undefined || valore < minimo) piuBasso = scenario;
    }
    const valore = piuBasso === null ? null : lavoriEuroMq[piuBasso];
    if (piuBasso !== null && valore !== null && valore < conti.calcolo.sogliaLavoriEuroMq) {
      controlli.push(
        avviso(
          "computo_da_verificare",
          `Lavori (opere + imprevisti) a ${testoEuro(valore, 0)}/mq commerciale nello scenario ${NOMI_SCENARI[piuBasso]}: ` +
            `sotto la soglia di ${testoEuro(conti.calcolo.sogliaLavoriEuroMq, 0)}/mq. Computo da verificare.`,
          piuBasso,
        ),
      );
    }
  }

  // Offerta max e prezzo limite: il prezzo a cui il ROI del peggiore vale la soglia. Si cerca solo se,
  // prezzo a parte, il peggiore si calcola (una prova a prezzo zero lo dice): altrimenti il ROI non
  // si sa a nessun prezzo e la soglia non c'entra.
  const peggiore = "peggiore";
  const ricercaPossibile =
    conti !== null && vendite.totali[peggiore] !== null && calcolaScenario(contesto, peggiore, 0).speseTotali !== null;
  const roiPeggioreAlPrezzo = (prova: number): number | null => calcolaScenario(contesto, peggiore, prova).roi;
  const offertaMax =
    ricercaPossibile && conti !== null ? cercaUltimoSopraSoglia(roiPeggioreAlPrezzo, conti.calcolo.roiOffertaMax) : null;
  const prezzoLimite =
    ricercaPossibile && conti !== null ? cercaUltimoSopraSoglia(roiPeggioreAlPrezzo, conti.calcolo.roiPrezzoLimite) : null;
  if (ricercaPossibile && conti !== null && prezzoLimite === null) {
    controlli.push(
      avviso(
        "soglia_non_raggiungibile",
        `Nemmeno a prezzo zero lo scenario peggiore arriva al ROI del prezzo limite (${testoPercentuale(conti.calcolo.roiPrezzoLimite, 0)}).`,
      ),
    );
  } else if (ricercaPossibile && conti !== null && offertaMax === null) {
    controlli.push(
      avviso(
        "soglia_non_raggiungibile",
        `Nemmeno a prezzo zero lo scenario peggiore arriva al ROI dell'offerta max (${testoPercentuale(conti.calcolo.roiOffertaMax, 0)}).`,
      ),
    );
  }

  // Esito: si guarda il peggiore, coerente con offerta max e prezzo limite.
  const roiPeggiore = scenari.peggiore.roi;
  const esito: Esito =
    conti === null || ciSonoErrori(controlli) || roiPeggiore === null ? "incompleto" : esitoDaRoi(roiPeggiore, conti.calcolo);

  // Obiettivi di ROI e ROE: l'avviso guarda lo scenario target, quello atteso.
  const obiettivi = perOgniScenario((s) => ({
    roi: conti === null ? null : raggiunge(scenari[s].roi, conti.calcolo.obiettivoRoi),
    roeAnnuo: conti === null ? null : raggiunge(scenari[s].roeAnnuo, conti.calcolo.obiettivoRoeAnnuo),
  }));
  const target = scenari.target;
  if (conti !== null && obiettivi.target.roi === false && target.roi !== null) {
    controlli.push(
      avviso(
        "roi_sotto_obiettivo",
        `ROI dello scenario target al ${testoPercentuale(target.roi)}: sotto l'obiettivo del ${testoPercentuale(conti.calcolo.obiettivoRoi, 0)}.`,
        "target",
      ),
    );
  }
  if (conti !== null && obiettivi.target.roeAnnuo === false && target.roeAnnuo !== null) {
    controlli.push(
      avviso(
        "roe_sotto_obiettivo",
        `ROE annuo dello scenario target al ${testoPercentuale(target.roeAnnuo)}: sotto l'obiettivo del ${testoPercentuale(conti.calcolo.obiettivoRoeAnnuo, 0)}.`,
        "target",
      ),
    );
  }

  return {
    etichettaFiscale: ETICHETTA_STIMA_FISCALE,
    parametriValidiDal: {
      calcolo: validoDal(parametri, "calcolo"),
      vendite: validoDal(parametri, "vendite"),
      imposte: validoDal(parametri, "imposte"),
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
      prezzoAcquistoEuroMq: mqValidi === null || prezzo === null ? null : dividi(prezzo, mqValidi),
      lavoriEuroMq,
      venditaEuroMq: perOgniScenario((s) => {
        const vendita = scenari[s].vendita;
        return mqValidi === null || vendita === null ? null : dividi(vendita, mqValidi);
      }),
    },
    controlli,
  };
}
