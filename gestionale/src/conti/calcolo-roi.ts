// Calcolo ROI: riproduce il foglio «Calcolo ROI definitivo» del template, cella per cella.
// Due scenari, TARGET e BEST (D-066): per ciascuno le voci di spesa, utile, ROI, SERVONO (cash out),
// ROE sul periodo, ROE annuo e ROE annuo netto; poi l'esito, l'offerta max e il prezzo limite sul
// TARGET (in forma chiusa, come la LET del foglio) e i tre controlli. Le formule, riga per riga,
// sono in LEGGIMI.md; le prove di accettazione le confrontano con i valori dei fogli.
import { avviso, ciSonoErrori, elenco, eOggetto, errore, testoEuro, testoPercentuale } from "./controlli";
import { eDataIso } from "./date";
import { calcolaImposteAcquisto, imposteSulPrezzo, messaggioSenzaRendita, type RisultatoImposte } from "./imposte";
import { dividi, numeroValido, statoNumero, type StatoNumero } from "./numeri";
import {
  controllaParametriCalcoloRoi,
  parametriDelCalcolo,
  REGIMI_ACQUISTO,
  regolaDelRegime,
  type ParametriCalcoloRoi,
  type ParametriDelCalcolo,
  type ParametriImposte,
  type ParametriUsati,
  type RegimeAcquisto,
} from "./parametri";
import { espandiImportoRoi, perOgniScenarioRoi, statoPerScenarioRoi } from "./scenari";
import {
  ETICHETTA_STIMA_FISCALE,
  ETICHETTE_SCENARI_ROI,
  SCENARI_ROI,
  type Controllo,
  type DataIso,
  type EtichettaStimaFiscale,
  type Importo,
  type PerScenarioRoi,
  type ScenarioRoi,
  type ValoreScenariRoi,
} from "./tipi";
import { calcolaVendite, type RisultatoVendite, type UnitaFinale } from "./vendite";

// ── Voci ────────────────────────────────────────────────────────────────────────────────────────

export const CANALI = ["mercato_libero", "asta"] as const;
export type Canale = (typeof CANALI)[number];

/** Il dettaglio degli altri costi, nell'ordine del foglio: l'ultima voce è il forfait. */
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
  condominio: "Condominio (arretrati, anno in corso)",
  comuneCatasto: "Spese comune e catasto (reversali)",
  costiMutuo: "Costi mutuo (perizia, istruttoria)",
  utenzeVolture: "Utenze e volture",
  assicurazione: "Assicurazione",
  avvocato: "Avvocato",
  stagingRenderPulizie: "Staging, render, pulizie",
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
  prezzoAcquisto: "Prezzo acquisto",
  imposte: "Imposte acquisto",
  provvigioneAcquisto: "Provvigione acquisto (IVA incl.)",
  notaioOneriAsta: "Spese notaio (o oneri d'asta)",
  opere: "Opere / ristrutturazione",
  imprevisti: "Imprevisti",
  tecnicoPratiche: "Tecnico e pratiche",
  altriCosti: "Altri costi",
  provvigioneVendita: "Provvigione vendita (IVA incl.)",
  oneriFinanziari: "Oneri finanziari",
};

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
  /** Le unità che si vendono: prezzo (TARGET) e, se scritto a mano, il BEST. */
  unitaFinali: readonly UnitaFinale[];
  superfici?: Superfici;
  /** Predefinito: privato, seconda casa. */
  regime?: RegimeAcquisto;
  renditaCatastale?: number | null;
  /** Predefinito: mercato libero. Alle aste la provvigione d'acquisto predefinita è zero. */
  canale?: Canale;
  /** Prezzo d'acquisto: un numero vale nei due scenari, oppure uno per scenario. */
  prezzoAcquisto: ValoreScenariRoi<number | null>;
  durataMesi: ValoreScenariRoi<number | null>;
  notaioOneriAsta?: ValoreScenariRoi<Importo>;
  opere?: ValoreScenariRoi<Importo>;
  imprevisti?: ValoreScenariRoi<Importo>;
  tecnicoPratiche?: ValoreScenariRoi<Importo>;
  /** Il dettaglio degli altri costi: uguale nei due scenari e sempre al 100% (non segue l'acconto). */
  altriCosti?: Partial<Record<VoceAltriCosti, Importo>>;
  /** I parametri di questo calcolo: quello che manca si prende dai predefiniti in vigore. */
  parametri?: ParametriDelCalcolo | null;
}

// ── Risultato ───────────────────────────────────────────────────────────────────────────────────

/** L'esito di uno scenario, come la riga ESITO del foglio: PASSA, BORDERLINE, SOTTO TARGET. */
export type EsitoScenario = "in_target" | "borderline" | "sotto_target";
/** L'esito del calcolo: quello del TARGET, oppure «incompleto» se mancano dati o ci sono errori. */
export type Esito = EsitoScenario | "incompleto";

/** Le diciture del foglio (e dell'enum del database: in_target, borderline, sotto_target). */
export const ETICHETTE_ESITO: Record<EsitoScenario, string> = {
  in_target: "PASSA",
  borderline: "BORDERLINE",
  sotto_target: "SOTTO TARGET",
};

export type CodiceControlloRoi =
  | "parametri_non_validi"
  | "dati_mancanti"
  | "dati_non_validi"
  | "durata_non_positiva"
  | "unita_senza_prezzo"
  | "best_da_controllare"
  | "voci_non_compilate"
  | "altri_costi_non_compilati"
  | "importo_negativo"
  | "senza_rendita"
  | "mq_commerciali_mancanti"
  | "mq_commerciali_non_validi"
  | "computo_da_verificare"
  | "soglia_non_raggiungibile"
  | "roi_sotto_obiettivo"
  | "roe_sotto_obiettivo";

/**
 * Uno scenario. «Null = non si sa», mai zero: senza prezzo d'acquisto o senza vendita, con parametri
 * non validi o con un dato scritto male (testo, NaN, infinito) i conti che ne dipendono valgono null.
 * Le voci di costo vuote invece contano zero, come una cella vuota del foglio, con il loro avviso.
 */
export interface RisultatoScenario {
  scenario: ScenarioRoi;
  durataMesi: number | null;
  /** Vendita totale dello scenario. Null se nessuna unità ha un prezzo. */
  vendita: number | null;
  /** Le voci di spesa: una voce vuota resta null ma nei totali conta zero. */
  voci: Record<VoceSpesa, number | null>;
  /** Null se le imposte non si sono calcolate (prezzo mancante, regime o parametri non validi). */
  dettaglioImposte: RisultatoImposte | null;
  /** Opere + imprevisti + tecnico e pratiche (le voci vuote contano zero): la base dell'acconto. */
  cantiere: number;
  /** «% acconto opere applicata»: la percentuale, oppure l'importo in euro diviso il cantiere (al più 1). */
  accontoApplicato: number | null;
  /** La parte del cantiere che si paga dopo l'incasso: cantiere × (1 − acconto applicato). */
  cantiereNonAnticipato: number | null;
  speseTotali: number | null;
  /** Utile lordo (il «Margine operazione» del cruscotto): vendita − spese totali. */
  utile: number | null;
  /** Imposta sull'utile: max(0, utile) × aliquota. */
  impostaUtile: number | null;
  utileNetto: number | null;
  /** ROI = utile / spese totali. */
  roi: number | null;
  /** SERVONO, il cash out effettivo: i soldi da avere pronti. */
  cashOut: number | null;
  /** ROE sul periodo = utile / SERVONO. */
  roePeriodo: number | null;
  roeAnnuo: number | null;
  /** ROE annuo netto: dopo l'imposta sull'utile. */
  roeNettoAnnuo: number | null;
  /** La riga ESITO dello scenario. Null se manca il prezzo o il ROI non si calcola. */
  esito: EsitoScenario | null;
  /** Opere + imprevisti (le voci vuote contano zero): serve al controllo dei lavori al mq. */
  lavori: number;
}

export type StatoAltriCosti = "completo" | "voci_vuote" | "solo_forfait" | "dettaglio_vuoto";

/** I tre controlli del foglio (celle C13, C14 con C15, C16), con le stesse diciture. */
export interface ControlliFoglio {
  altriCosti: { stato: StatoAltriCosti; vuote: number; testo: string };
  /** Lavori €/mq = (opere + imprevisti) del TARGET / mq commerciali. Sotto la soglia: computo da verificare. */
  lavori: { euroMq: number | null; soglia: number | null; sottoSoglia: boolean | null };
  datiObbligatori: { inseriti: number; totale: number; mancanti: string[]; testo: string };
}

export interface RisultatoCalcoloRoi {
  etichettaFiscale: EtichettaStimaFiscale;
  /** Da quando valgono i parametri usati. Null se il gruppo manca o non ha una data valida. */
  parametriValidiDal: { calcolo: DataIso | null; vendite: DataIso | null; imposte: DataIso | null };
  /** I parametri con cui il calcolo è stato fatto: i predefiniti più quelli del calcolo. Null se non validi. */
  parametri: ParametriUsati | null;
  /** Null se nei dati il regime non è uno di quelli previsti. */
  regime: RegimeAcquisto | null;
  /** Null se nei dati il canale non è uno di quelli previsti. */
  canale: Canale | null;
  vendite: RisultatoVendite;
  /** Il dettaglio degli altri costi e il totale (le voci vuote contano zero). */
  altriCosti: { dettaglio: Record<VoceAltriCosti, Importo>; totale: number };
  scenari: PerScenarioRoi<RisultatoScenario>;
  /** Prezzo d'acquisto a cui il ROI del TARGET vale la soglia dell'offerta max. Può venire negativo. */
  offertaMax: number | null;
  /** Prezzo d'acquisto a cui il ROI del TARGET vale la soglia del prezzo limite. Può venire negativo. */
  prezzoLimite: number | null;
  esito: Esito;
  /** Per scenario: il ROI e il ROE annuo raggiungono gli obiettivi? Null se non si calcolano. */
  obiettivi: PerScenarioRoi<{ roi: boolean | null; roeAnnuo: boolean | null }>;
  indicatori: { prezzoAcquistoEuroMq: PerScenarioRoi<number | null> };
  controlliFoglio: ControlliFoglio;
  controlli: Controllo<CodiceControlloRoi>[];
}

// ── Calcolo ─────────────────────────────────────────────────────────────────────────────────────

// Tolleranza nei confronti con le soglie: al prezzo dell'offerta max il ROI vale la soglia, ma il
// binario può dare 0.24999999999999997 invece di 0.25.
const MARGINE_SOGLIE = 1e-9;

/** I dati obbligatori del foglio sono otto: sette celle più la vendita. */
const DATI_OBBLIGATORI = 8;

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

/** Una voce di spesa letta dai dati: i valori per scenario e, per ciascuno, com'era scritto. */
interface VoceLetta {
  nome: string;
  valori: PerScenarioRoi<Importo>;
  stati: PerScenarioRoi<StatoNumero>;
}

function leggiVoce(nome: string, valore: ValoreScenariRoi<Importo> | undefined): VoceLetta {
  return { nome, valori: espandiImportoRoi(valore), stati: statoPerScenarioRoi(valore) };
}

/** Tutto quello che non cambia al variare del prezzo d'acquisto. */
interface Contesto {
  /** Null se i parametri non sono validi: allora nessun conto, solo i dati letti. */
  conti: { usati: ParametriUsati; imposte: ParametriImposte } | null;
  /** Null se il regime nei dati non è valido: le imposte non si sanno. */
  regime: RegimeAcquisto | null;
  /** La rendita com'è nei dati: calcolaImposteAcquisto distingue mancante e non valida. */
  rendita: number | null;
  vendite: RisultatoVendite;
  durate: PerScenarioRoi<number | null>;
  notaioOneriAsta: PerScenarioRoi<Importo>;
  opere: PerScenarioRoi<Importo>;
  imprevisti: PerScenarioRoi<Importo>;
  tecnicoPratiche: PerScenarioRoi<Importo>;
  /** Totale degli altri costi: le voci vuote contano zero. */
  altriCosti: number;
  /** Per scenario: c'è una voce scritta ma non numerica? Allora i totali non si calcolano. */
  vociNonValide: PerScenarioRoi<boolean>;
}

/** I mesi che entrano nei conti: una durata vuota o non positiva conta zero, come N() nel foglio. */
function mesiDelConto(durata: number | null): number {
  return durata !== null && durata > 0 ? durata : 0;
}

/**
 * «% acconto opere applicata» (riga 36): con l'acconto in euro è l'importo diviso il cantiere, al
 * più 1 (e zero se il cantiere è zero); altrimenti è la percentuale.
 */
function accontoApplicato(usati: ParametriUsati, cantiere: number): number {
  const euro = usati.accontoOpereEuro;
  if (euro !== null && euro > 0) return cantiere <= 0 ? 0 : Math.min(1, euro / cantiere);
  return usati.accontoOperePercentuale;
}

/** Porta un rendimento sul periodo a 12 mesi, come il foglio: −1 se si perde tutto o di più. */
function annuo(rendimento: number, mesi: number): number {
  return 1 + rendimento <= 0 ? -1 : (1 + rendimento) ** (12 / mesi) - 1;
}

/** L'esito dal ROI contro le due soglie (PASSA, BORDERLINE, SOTTO TARGET). */
export function esitoDaRoi(roi: number, soglie: { roiOffertaMax: number; roiPrezzoLimite: number }): EsitoScenario {
  if (roi >= soglie.roiOffertaMax - MARGINE_SOGLIE) return "in_target";
  if (roi >= soglie.roiPrezzoLimite - MARGINE_SOGLIE) return "borderline";
  return "sotto_target";
}

/** Uno scenario a un dato prezzo d'acquisto (null = prezzo mancante o non valido). */
function calcolaScenario(contesto: Contesto, scenario: ScenarioRoi, prezzo: number | null): RisultatoScenario {
  const { conti } = contesto;
  const durata = contesto.durate[scenario];
  const mesi = mesiDelConto(durata);
  const vendita = contesto.vendite.totali[scenario];

  // Le voci vuote restano null nel dettaglio e nei totali contano zero, come una cella vuota nel foglio.
  const notaioOneriAsta = contesto.notaioOneriAsta[scenario];
  const opere = contesto.opere[scenario];
  const imprevisti = contesto.imprevisti[scenario];
  const tecnicoPratiche = contesto.tecnicoPratiche[scenario];
  const altriCosti = contesto.altriCosti;
  const cantiere = (opere ?? 0) + (imprevisti ?? 0) + (tecnicoPratiche ?? 0);
  const acconto = conti === null ? null : accontoApplicato(conti.usati, cantiere);

  const dettaglioImposte =
    conti === null || prezzo === null || contesto.regime === null
      ? null
      : calcolaImposteAcquisto({ regime: contesto.regime, prezzo, renditaCatastale: contesto.rendita }, conti.imposte);
  const imposte = dettaglioImposte?.totale ?? null;
  const provvigioneAcquisto = conti === null || prezzo === null ? null : prezzo * conti.usati.provvigioneAcquisto;
  const provvigioneVendita = conti === null || vendita === null ? null : vendita * conti.usati.provvigioneVendita;

  // La base degli oneri e del cash out (riga 39 senza gli oneri): acquisto, imposte, agenzia, notaio,
  // la quota di cantiere anticipata e gli altri costi per intero. Quello che non si sa (prezzo,
  // imposte, un dato scritto male) non diventa zero: i totali restano null.
  const anticipato =
    conti === null || acconto === null || prezzo === null || imposte === null || provvigioneAcquisto === null || contesto.vociNonValide[scenario]
      ? null
      : prezzo + imposte + provvigioneAcquisto + (notaioOneriAsta ?? 0) + cantiere * acconto + altriCosti;
  // Oneri finanziari (riga 35): base × tasso × mesi / 12.
  const oneri = conti === null || anticipato === null ? null : (anticipato * conti.usati.tassoDenaroAnnuo * mesi) / 12;

  // Spese totali (riga 37): tutte le voci, provvigione di vendita e oneri compresi.
  const speseTotali =
    prezzo === null || imposte === null || provvigioneAcquisto === null || provvigioneVendita === null || oneri === null
      ? null
      : prezzo +
        imposte +
        provvigioneAcquisto +
        (notaioOneriAsta ?? 0) +
        (opere ?? 0) +
        (imprevisti ?? 0) +
        (tecnicoPratiche ?? 0) +
        altriCosti +
        provvigioneVendita +
        oneri;
  const utile = vendita === null || speseTotali === null ? null : vendita - speseTotali;
  const impostaUtile = utile === null || conti === null ? null : Math.max(0, utile) * conti.usati.impostaUtile;
  const utileNetto = utile === null || impostaUtile === null ? null : utile - impostaUtile;
  // SERVONO (riga 39): non include la provvigione di vendita né il cantiere pagato dopo l'incasso.
  const cashOut = anticipato === null || oneri === null ? null : anticipato + oneri;

  const roi = utile === null || speseTotali === null ? null : dividi(utile, speseTotali);
  const roePeriodo = utile === null || cashOut === null ? null : dividi(utile, cashOut);
  const roeAnnuo = roePeriodo === null || mesi === 0 ? null : annuo(roePeriodo, mesi);
  const roeNetto = utileNetto === null || cashOut === null ? null : dividi(utileNetto, cashOut);
  const roeNettoAnnuo = roeNetto === null || mesi === 0 ? null : annuo(roeNetto, mesi);

  return {
    scenario,
    durataMesi: durata,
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
    dettaglioImposte,
    cantiere,
    accontoApplicato: acconto,
    cantiereNonAnticipato: acconto === null ? null : cantiere * (1 - acconto),
    speseTotali,
    utile,
    impostaUtile,
    utileNetto,
    roi,
    cashOut,
    roePeriodo,
    roeAnnuo,
    roeNettoAnnuo,
    esito: conti === null || prezzo === null || roi === null ? null : esitoDaRoi(roi, conti.usati),
    lavori: (opere ?? 0) + (imprevisti ?? 0),
  };
}

/**
 * Offerta max e prezzo limite in forma chiusa, come la LET del foglio (celle F14 e F15): il prezzo
 * d'acquisto a cui il ROI del TARGET vale la soglia. Con spese = (1 + mm) × (P × (1 + aliquota +
 * provvigione) + fisse + notaio) + cantiere × (1 + mm × acconto) + altri × (1 + mm) + vendita × pv
 * e ROI = soglia quando spese = vendita / (1 + soglia), dove mm = tasso × mesi / 12.
 * Null se la vendita del TARGET manca o è zero. Può venire negativo: nemmeno gratis si arriva alla soglia.
 */
function prezzoASoglia(contesto: Contesto, soglia: number): number | null {
  const { conti } = contesto;
  const vendita = contesto.vendite.totali.target;
  if (conti === null || contesto.regime === null || vendita === null || vendita === 0 || contesto.vociNonValide.target) return null;
  const retta = imposteSulPrezzo(contesto.regime, contesto.rendita, conti.imposte);
  if (retta === null) return null;

  const { usati } = conti;
  const mm = (usati.tassoDenaroAnnuo * mesiDelConto(contesto.durate.target)) / 12;
  const notaio = contesto.notaioOneriAsta.target ?? 0;
  const cantiere = (contesto.opere.target ?? 0) + (contesto.imprevisti.target ?? 0) + (contesto.tecnicoPratiche.target ?? 0);
  const acconto = accontoApplicato(usati, cantiere);
  const prezzo = (aliquota: number, fisse: number): number =>
    (vendita / (1 + soglia) -
      cantiere * (1 + mm * acconto) -
      contesto.altriCosti * (1 + mm) -
      vendita * usati.provvigioneVendita -
      (1 + mm) * (fisse + notaio)) /
    ((1 + mm) * (1 + aliquota + usati.provvigioneAcquisto));

  const lineare = prezzo(retta.aliquota, retta.fisse);
  // I regimi col registro sul prezzo e un minimo (non sono nel foglio): se a quel prezzo il registro
  // sarebbe sotto il minimo, la retta giusta è quella col registro fisso al minimo.
  const minimo = retta.minimoSulPrezzo;
  if (minimo !== null && lineare * minimo.aliquotaRegistro < minimo.minimo) {
    return prezzo(retta.aliquota - minimo.aliquotaRegistro, retta.fisse + minimo.minimo);
  }
  return lineare;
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

function nomiScenari(scenari: readonly ScenarioRoi[]): string {
  return elenco(scenari.map((scenario) => ETICHETTE_SCENARI_ROI[scenario]));
}

/**
 * Il Calcolo ROI di un immobile. I parametri arrivano dal gestionale (o da PARAMETRI_ESEMPIO nelle
 * prove) e sono i predefiniti: quelli scritti nel calcolo (input.parametri) li sostituiscono.
 * Le imposte e il ROE netto sono stime fiscali: il risultato porta l'etichetta apposta.
 * Non lancia eccezioni: dati e parametri sbagliati diventano controlli, e i conti che ne dipendono null.
 */
export function calcolaRoi(input: InputCalcoloRoi, parametri: ParametriCalcoloRoi): RisultatoCalcoloRoi {
  const controlli: Controllo<CodiceControlloRoi>[] = [...controllaParametriCalcoloRoi(parametri)];
  // Con parametri non validi non si calcola nessun conto: i dati si leggono e si controllano lo stesso.
  const parametriValidi = controlli.length === 0;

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

  // I parametri di questo calcolo sopra i predefiniti.
  let usati: ParametriUsati | null = null;
  if (parametriValidi) {
    const letti = parametriDelCalcolo(parametri.calcolo, input.parametri, { senzaAgenzia: canale === "asta" });
    usati = letti.usati;
    for (const problema of letti.problemi) controlli.push(errore("dati_non_validi", problema));
  }
  const conti = usati === null ? null : { usati, imposte: parametri.imposte };

  // Prezzo d'acquisto, per scenario: mancante e non valido sono cose diverse, ma in tutti e due i casi
  // lo scenario non si calcola (niente conti a prezzo zero: il foglio lì darebbe un ROI senza senso).
  const prezziLetti = espandiImportoRoi(input.prezzoAcquisto);
  const statiPrezzo = statoPerScenarioRoi(input.prezzoAcquisto);
  const senzaPrezzo = SCENARI_ROI.filter((s) => statiPrezzo[s] === "mancante");
  const prezzoNonValido = SCENARI_ROI.filter((s) => statiPrezzo[s] === "non_valido");
  const prezzoNegativo = SCENARI_ROI.filter((s) => (prezziLetti[s] ?? 0) < 0);
  if (senzaPrezzo.length > 0) {
    controlli.push(errore("dati_mancanti", `Manca il prezzo d'acquisto: scenario ${nomiScenari(senzaPrezzo)}.`));
  }
  if (prezzoNonValido.length > 0) {
    controlli.push(errore("dati_non_validi", `Il prezzo d'acquisto non è un numero valido: scenario ${nomiScenari(prezzoNonValido)}.`));
  }
  if (prezzoNegativo.length > 0) {
    controlli.push(errore("dati_non_validi", `Il prezzo d'acquisto non può essere negativo: scenario ${nomiScenari(prezzoNegativo)}.`));
  }
  const prezzi = perOgniScenarioRoi((s) => {
    const prezzo = prezziLetti[s];
    return prezzo !== null && prezzo >= 0 ? prezzo : null;
  });

  // Vendite.
  const vendite = calcolaVendite(input.unitaFinali, parametriValidi ? parametri.vendite : null);
  if (vendite.unitaNonValide.length > 0) {
    controlli.push(
      errore("dati_non_validi", `Unità finali scritte male: ${elenco(vendite.unitaNonValide)}. Non contano nella vendita.`),
    );
  }
  if (vendite.totali.target === null) {
    controlli.push(errore("dati_mancanti", "Manca il prezzo di almeno un'unità finale: senza vendita non c'è utile."));
  } else if (vendite.unitaSenzaPrezzo.length > 0) {
    controlli.push(
      avviso("unita_senza_prezzo", `Unità senza prezzo: ${elenco(vendite.unitaSenzaPrezzo)}. Non contano nella vendita.`),
    );
  }
  if (vendite.unitaConPrezzoNegativo.length > 0) {
    controlli.push(
      errore("dati_non_validi", `Prezzo negativo per: ${elenco(vendite.unitaConPrezzoNegativo)}. Non contano nella vendita.`),
    );
  }
  if (vendite.unitaConPrezzoNonValido.length > 0) {
    controlli.push(
      errore(
        "dati_non_validi",
        `Prezzo non valido (non è un numero) per: ${elenco(vendite.unitaConPrezzoNonValido)}. Non contano nella vendita.`,
      ),
    );
  }
  if (vendite.unitaConMiglioreNonValido.length > 0) {
    controlli.push(
      errore(
        "dati_non_validi",
        `BEST scritto a mano non valido per: ${elenco(vendite.unitaConMiglioreNonValido)}. Vale quello calcolato.`,
      ),
    );
  }
  if (vendite.unitaConMiglioreSottoTarget.length > 0) {
    controlli.push(
      avviso(
        "best_da_controllare",
        `BEST scritto a mano più basso del TARGET per: ${elenco(vendite.unitaConMiglioreSottoTarget)}. Controlla che sia voluto.`,
      ),
    );
  }

  // Durate.
  const durate = espandiImportoRoi(input.durataMesi);
  const statiDurata = statoPerScenarioRoi(input.durataMesi);
  const senzaDurata = SCENARI_ROI.filter((scenario) => statiDurata[scenario] === "mancante");
  const durataNonValida = SCENARI_ROI.filter((scenario) => statiDurata[scenario] === "non_valido");
  const durataNonPositiva = SCENARI_ROI.filter((scenario) => {
    const durata = durate[scenario];
    return durata !== null && durata <= 0;
  });
  if (senzaDurata.length > 0) {
    controlli.push(
      errore(
        "dati_mancanti",
        `Manca la durata in mesi: scenario ${nomiScenari(senzaDurata)}. Senza durata gli oneri finanziari contano zero e il ROE annuo non si calcola.`,
      ),
    );
  }
  if (durataNonValida.length > 0) {
    controlli.push(errore("dati_non_validi", `La durata in mesi non è un numero valido: scenario ${nomiScenari(durataNonValida)}.`));
  }
  if (durataNonPositiva.length > 0) {
    controlli.push(
      errore(
        "durata_non_positiva",
        `La durata deve essere maggiore di zero mesi: scenario ${nomiScenari(durataNonPositiva)}. ` +
          "Senza durata gli oneri finanziari contano zero e il ROE annuo non si calcola.",
      ),
    );
  }

  // Voci di spesa.
  const notaioOneriAsta = leggiVoce(NOMI_VOCI_SPESA.notaioOneriAsta, input.notaioOneriAsta);
  const opere = leggiVoce(NOMI_VOCI_SPESA.opere, input.opere);
  const imprevisti = leggiVoce(NOMI_VOCI_SPESA.imprevisti, input.imprevisti);
  const tecnicoPratiche = leggiVoce(NOMI_VOCI_SPESA.tecnicoPratiche, input.tecnicoPratiche);
  const vociPrincipali = [notaioOneriAsta, opere, imprevisti, tecnicoPratiche];

  // Altri costi: un valore per voce, uguale nei due scenari.
  const altriScritti: Record<string, unknown> = eOggetto(input.altriCosti) ? input.altriCosti : {};
  const dettaglioAltriCosti = perVoceAltriCosti((voce) => numeroValido(altriScritti[voce]));
  const statiAltriCosti = perVoceAltriCosti((voce) => statoNumero(altriScritti[voce]));
  const totaleAltriCosti = VOCI_ALTRI_COSTI.reduce((somma, voce) => somma + (dettaglioAltriCosti[voce] ?? 0), 0);

  const vociVuote = vociPrincipali.filter((voce) => SCENARI_ROI.some((s) => voce.stati[s] === "mancante")).map((voce) => voce.nome);
  if (vociVuote.length > 0) {
    controlli.push(
      avviso(
        "voci_non_compilate",
        `Voci non compilate: ${elenco(vociVuote)}. Nel totale contano zero: se la spesa non c'è, scrivi 0.`,
      ),
    );
  }
  const altriVuoti = VOCI_ALTRI_COSTI.filter((voce) => statiAltriCosti[voce] === "mancante");
  if (altriVuoti.length > 0) {
    controlli.push(
      avviso(
        "altri_costi_non_compilati",
        `Altri costi non compilati: ${elenco(altriVuoti.map((voce) => NOMI_ALTRI_COSTI[voce]))}. ` +
          "Una voce vuota non vale zero: se la spesa non c'è, scrivi 0.",
      ),
    );
  }
  // Un valore scritto ma non numerico (testo, NaN, infinito) non è una voce vuota: è un errore, e
  // nello scenario dove compare i totali non si calcolano.
  const altriNonValidi = VOCI_ALTRI_COSTI.filter((voce) => statiAltriCosti[voce] === "non_valido");
  const nonValide = [
    ...vociPrincipali.filter((voce) => SCENARI_ROI.some((s) => voce.stati[s] === "non_valido")).map((voce) => voce.nome),
    ...altriNonValidi.map((voce) => NOMI_ALTRI_COSTI[voce]),
  ];
  if (nonValide.length > 0) {
    controlli.push(
      errore(
        "dati_non_validi",
        `Valori che non sono numeri in: ${elenco(nonValide)}. Correggili: finché restano così spese, utile e ROI non si calcolano.`,
      ),
    );
  }
  const vociNonValide = perOgniScenarioRoi(
    (s) => altriNonValidi.length > 0 || vociPrincipali.some((voce) => voce.stati[s] === "non_valido"),
  );
  const negative = [
    ...vociPrincipali.filter((voce) => SCENARI_ROI.some((s) => (voce.valori[s] ?? 0) < 0)).map((voce) => voce.nome),
    ...VOCI_ALTRI_COSTI.filter((voce) => (dettaglioAltriCosti[voce] ?? 0) < 0).map((voce) => NOMI_ALTRI_COSTI[voce]),
  ];
  if (negative.length > 0) {
    controlli.push(avviso("importo_negativo", `Importi negativi in: ${elenco(negative)}. Controlla che siano voluti.`));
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
    vendite,
    durate,
    notaioOneriAsta: notaioOneriAsta.valori,
    opere: opere.valori,
    imprevisti: imprevisti.valori,
    tecnicoPratiche: tecnicoPratiche.valori,
    altriCosti: totaleAltriCosti,
    vociNonValide,
  };
  const scenari = perOgniScenarioRoi((scenario) => calcolaScenario(contesto, scenario, prezzi[scenario]));

  // Senza rendita le imposte dei regimi a prezzo-valore sono una stima sul prezzo.
  const regola = conti === null || regime === null ? null : regolaDelRegime(conti.imposte, regime);
  const renditaMancante = !renditaNonValida && !(renditaLetta !== null && renditaLetta > 0);
  if (eOggetto(regola) && regola.base === "valore_catastale" && typeof regola.aliquota === "number" && renditaMancante) {
    controlli.push(avviso("senza_rendita", messaggioSenzaRendita(regola.aliquota)));
  }

  // ── I tre controlli del foglio ──
  // Altri costi (C13): quante voci del dettaglio sono compilate. Uno zero scritto conta come compilato.
  const compilate = VOCI_ALTRI_COSTI.filter((voce) => statiAltriCosti[voce] === "valido").length;
  const forfaitCompilato = statiAltriCosti.altroForfait === "valido";
  const vuote = VOCI_ALTRI_COSTI.length - compilate;
  const statoAltriCosti: StatoAltriCosti =
    compilate === 0
      ? "dettaglio_vuoto"
      : compilate === 1 && forfaitCompilato
        ? "solo_forfait"
        : vuote > 0
          ? "voci_vuote"
          : "completo";
  const testoAltriCosti: Record<StatoAltriCosti, string> = {
    dettaglio_vuoto: "MANCA: dettaglio vuoto",
    solo_forfait: "PARZIALE: solo forfait",
    voci_vuote: `PARZIALE: ${vuote} voci vuote`,
    completo: "OK: completo",
  };

  // Lavori €/mq (C14): (opere + imprevisti) del TARGET sui mq commerciali; vuoto senza mq o senza opere.
  const statoMq = statoNumero(input.superfici?.commerciali);
  const mqLetti = numeroValido(input.superfici?.commerciali);
  const mqValidi = mqLetti !== null && mqLetti > 0 ? mqLetti : null;
  const opereTarget = opere.valori.target;
  const lavoriEuroMq =
    mqValidi === null || opereTarget === null || opereTarget === 0 || vociNonValide.target ? null : dividi(scenari.target.lavori, mqValidi);
  const sogliaLavori = usati === null ? null : usati.sogliaLavoriEuroMq;
  const sottoSoglia = lavoriEuroMq === null || sogliaLavori === null ? null : lavoriEuroMq < sogliaLavori;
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
  } else if (sottoSoglia === true && lavoriEuroMq !== null && sogliaLavori !== null) {
    controlli.push(
      avviso(
        "computo_da_verificare",
        `Lavori (opere + imprevisti) a ${testoEuro(lavoriEuroMq, 0)}/mq commerciale: ` +
          `sotto la soglia di ${testoEuro(sogliaLavori, 0)}/mq. Verifica il computo prima di fidarti del ROI.`,
        "target",
      ),
    );
  }

  // Dati obbligatori (C16): unità finali, mq commerciali, e per il TARGET prezzo, notaio, opere,
  // tecnico e durata (basta che siano scritti, anche zero), più una vendita maggiore di zero.
  const haUnitaFinali = vendite.unita.length > 0;
  const obbligatori: [string, boolean][] = [
    ["unità finali", haUnitaFinali],
    ["mq commerciali", mqLetti !== null],
    ["prezzo d'acquisto", prezziLetti.target !== null],
    ["spese notaio", notaioOneriAsta.valori.target !== null],
    ["opere", opere.valori.target !== null],
    ["tecnico e pratiche", tecnicoPratiche.valori.target !== null],
    ["durata", durate.target !== null],
    ["prezzi di vendita", (vendite.totali.target ?? 0) > 0],
  ];
  const mancanti = obbligatori.filter(([, presente]) => !presente).map(([nome]) => nome);
  const inseriti = DATI_OBBLIGATORI - mancanti.length;

  // Offerta max e prezzo limite: forma chiusa sul TARGET.
  const offertaMax = conti === null ? null : prezzoASoglia(contesto, conti.usati.roiOffertaMax);
  const prezzoLimite = conti === null ? null : prezzoASoglia(contesto, conti.usati.roiPrezzoLimite);
  if (conti !== null && prezzoLimite !== null && prezzoLimite < 0) {
    controlli.push(
      avviso(
        "soglia_non_raggiungibile",
        `Nemmeno a prezzo zero lo scenario TARGET arriva al ROI del prezzo limite (${testoPercentuale(conti.usati.roiPrezzoLimite, 0)}).`,
      ),
    );
  } else if (conti !== null && offertaMax !== null && offertaMax < 0) {
    controlli.push(
      avviso(
        "soglia_non_raggiungibile",
        `Nemmeno a prezzo zero lo scenario TARGET arriva al ROI dell'offerta max (${testoPercentuale(conti.usati.roiOffertaMax, 0)}).`,
      ),
    );
  }

  // Esito del calcolo: quello del TARGET, lo stesso scenario dell'offerta max e del prezzo limite.
  const esitoTarget = scenari.target.esito;
  const esito: Esito = conti === null || ciSonoErrori(controlli) || esitoTarget === null ? "incompleto" : esitoTarget;

  // Obiettivi di ROI e ROE: l'avviso guarda lo scenario TARGET.
  const calcolo = parametriValidi ? parametri.calcolo : null;
  const obiettivi = perOgniScenarioRoi((s) => ({
    roi: calcolo === null ? null : raggiunge(scenari[s].roi, calcolo.obiettivoRoi),
    roeAnnuo: calcolo === null ? null : raggiunge(scenari[s].roeAnnuo, calcolo.obiettivoRoeAnnuo),
  }));
  const target = scenari.target;
  if (calcolo !== null && obiettivi.target.roi === false && target.roi !== null) {
    controlli.push(
      avviso(
        "roi_sotto_obiettivo",
        `ROI dello scenario TARGET al ${testoPercentuale(target.roi)}: sotto l'obiettivo del ${testoPercentuale(calcolo.obiettivoRoi, 0)}.`,
        "target",
      ),
    );
  }
  if (calcolo !== null && obiettivi.target.roeAnnuo === false && target.roeAnnuo !== null) {
    controlli.push(
      avviso(
        "roe_sotto_obiettivo",
        `ROE annuo dello scenario TARGET al ${testoPercentuale(target.roeAnnuo)}: sotto l'obiettivo del ${testoPercentuale(calcolo.obiettivoRoeAnnuo, 0)}.`,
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
    parametri: usati,
    regime,
    canale,
    vendite,
    altriCosti: { dettaglio: dettaglioAltriCosti, totale: totaleAltriCosti },
    scenari,
    offertaMax,
    prezzoLimite,
    esito,
    obiettivi,
    indicatori: {
      prezzoAcquistoEuroMq: perOgniScenarioRoi((s) => {
        const prezzo = prezzi[s];
        return mqValidi === null || prezzo === null ? null : dividi(prezzo, mqValidi);
      }),
    },
    controlliFoglio: {
      altriCosti: { stato: statoAltriCosti, vuote, testo: testoAltriCosti[statoAltriCosti] },
      lavori: { euroMq: lavoriEuroMq, soglia: sogliaLavori, sottoSoglia },
      datiObbligatori: {
        inseriti,
        totale: DATI_OBBLIGATORI,
        mancanti,
        testo: inseriti === DATI_OBBLIGATORI ? `OK: tutti (${DATI_OBBLIGATORI})` : `MANCA: ${mancanti.length} dati`,
      },
    },
    controlli,
  };
}
