// I parametri dei conti. Arrivano sempre come argomento, mai come costanti nel codice: aliquote,
// provvigioni e soglie cambiano nel tempo e si impostano dal gestionale (Impostazioni > Parametri).
// Ogni gruppo ha la sua data di inizio validità (validiDal), perché le leggi e i listini cambiano
// in momenti diversi. Le percentuali sono frazioni: 0.03 = 3%.
import { errore } from "./controlli";
import { confrontaDate, eDataIso } from "./date";
import type { Controllo, DataIso } from "./tipi";

// ── Regimi d'acquisto ───────────────────────────────────────────────────────────────────────────

export const REGIMI_ACQUISTO = ["privato_seconda_casa", "privato_prima_casa", "impresa_iva", "societa"] as const;
export type RegimeAcquisto = (typeof REGIMI_ACQUISTO)[number];

export const NOMI_REGIMI: Record<RegimeAcquisto, string> = {
  privato_seconda_casa: "Da privato, seconda casa",
  privato_prima_casa: "Da privato, prima casa",
  impresa_iva: "Da impresa con IVA",
  societa: "Acquisto come società",
};

// ── Calcolo ROI ─────────────────────────────────────────────────────────────────────────────────

/** Quanto dei lavori (opere + imprevisti) paghiamo prima di vendere: una percentuale o un importo fisso. */
export type AccontoOpere = { tipo: "percentuale"; valore: number } | { tipo: "importo"; valore: number };

export interface ParametriCalcolo {
  validiDal: DataIso;
  /** Provvigione d'acquisto, IVA inclusa, sul prezzo. Vale 0 alle aste e se vende un privato senza agenzia. */
  provvigioneAcquisto: number;
  /** Provvigione di vendita, IVA inclusa, sul ricavo di ogni scenario. */
  provvigioneVendita: number;
  /** Costo annuo del denaro. Con 0 gli oneri finanziari valgono 0. */
  tassoDenaroAnnuo: number;
  accontoOpere: AccontoOpere;
  /** ROI dello scenario peggiore che fissa l'offerta massima. */
  roiOffertaMax: number;
  /** ROI dello scenario peggiore che fissa il prezzo limite (sotto l'offerta massima). */
  roiPrezzoLimite: number;
  /** Imposta sull'utile, per l'utile netto e il ROE netto. */
  impostaUtile: number;
  /** Sotto questo costo dei lavori (€ per mq commerciale) il computo va verificato. */
  sogliaLavoriEuroMq: number;
  obiettivoRoi: number;
  obiettivoRoeAnnuo: number;
}

/**
 * Prezzi delle unità finali nei tre scenari. Peggiore: prezzo × coefficiente, per difetto al multiplo.
 * Migliore (listino): prezzo × coefficiente, per eccesso al multiplo. Target: il prezzo atteso.
 */
export interface ParametriVendite {
  validiDal: DataIso;
  coefficientePeggiore: number;
  arrotondamentoPeggiore: number;
  coefficienteListino: number;
  arrotondamentoListino: number;
}

/** Un'imposta in misura fissa (es. ipotecaria 50 €). */
export interface ImpostaFissa {
  nome: string;
  importo: number;
}

/**
 * Le imposte di un regime d'acquisto in forma generica, così cambiano i parametri e non il codice:
 * parte proporzionale = max(minimo, base × aliquota), più IVA sul prezzo, più le imposte fisse.
 * Base 'valore_catastale' = rendita × coefficiente (prezzo-valore); senza rendita si stima sul prezzo.
 */
export interface RegolaImposteAcquisto {
  descrizione: string;
  base: "prezzo" | "valore_catastale";
  aliquota: number;
  /** Moltiplicatore della rendita catastale (es. 126). Serve solo con base 'valore_catastale'. */
  coefficienteCatastale: number | null;
  /** Minimo della parte proporzionale (es. 1.000 € di registro). */
  minimo: number;
  fisse: ImpostaFissa[];
  /** IVA sul prezzo (0 se l'acquisto non è soggetto a IVA). */
  iva: number;
}

export interface ParametriImposte {
  validiDal: DataIso;
  regimi: Record<RegimeAcquisto, RegolaImposteAcquisto>;
}

/** Quello che serve al Calcolo ROI. */
export interface ParametriCalcoloRoi {
  calcolo: ParametriCalcolo;
  vendite: ParametriVendite;
  imposte: ParametriImposte;
}

// ── Max veloce da annuncio ──────────────────────────────────────────────────────────────────────

export interface ParametriMaxVeloce {
  validiDal: DataIso;
  roiMax: number;
  roiLimite: number;
  /** Imprevisti in percentuale sui lavori. */
  imprevisti: number;
  /** Altri costi a forfait, in euro. */
  forfait: number;
  provvigioneVendita: number;
  /** Imposte d'acquisto stimate in percentuale sul prezzo. */
  imposte: number;
  provvigioneAcquisto: number;
  /** Costo dei lavori di riferimento, € per mq: si calcola per entrambi gli estremi. */
  lavoriEuroMq: { minimo: number; massimo: number };
  /** Uscita di riferimento per zona, € per mq, nello scenario peggiore. */
  uscitePerZona: Record<string, number>;
}

// ── Ragoni Renovation ───────────────────────────────────────────────────────────────────────────

/** Uno scaglione del project management: aliquota marginale fino a `fino` euro (null = oltre). */
export interface Scaglione {
  fino: number | null;
  aliquota: number;
}

export interface ParametriRenovation {
  validiDal: DataIso;
  /** IVA sui servizi. */
  iva: number;
  /** Advisory preliminare, imponibile. Si scala dalla fee se il cliente firma. */
  advisoryPreliminare: number;
  /** Pacchetto preventivi e computo, imponibile. Si scala dalla fee se il cliente firma. */
  pacchettoPreventiviComputo: number;
  projectManagement: { scaglioni: Scaglione[]; minimo: number };
  /** Ripartizione della fee in tranche (frazioni che sommano a 1). */
  tranche: number[];
  /** Programma investitori: percentuale del prezzo di vendita finale. */
  programmaInvestitori: number;
  /** Partner che segnalano: percentuale della nostra fee, per i mesi indicati dalla segnalazione. */
  partner: { percentuale: number; mesi: number };
}

/** Tutti i parametri dei conti insieme (la forma di PARAMETRI_ESEMPIO). */
export interface ParametriConti extends ParametriCalcoloRoi {
  maxVeloce: ParametriMaxVeloce;
  renovation: ParametriRenovation;
}

// ── Storico ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Dallo storico di un gruppo di parametri, quello in vigore in una data: il più recente con
 * validiDal non successivo alla data. Null se nessuno era ancora in vigore.
 */
export function scegliInVigore<T extends { validiDal: DataIso }>(storico: readonly T[], data: DataIso): T | null {
  let scelto: T | null = null;
  for (const voce of storico) {
    if (!eDataIso(voce.validiDal) || confrontaDate(voce.validiDal, data) > 0) continue;
    if (scelto === null || confrontaDate(voce.validiDal, scelto.validiDal) >= 0) scelto = voce;
  }
  return scelto;
}

// ── Controlli dei parametri ─────────────────────────────────────────────────────────────────────

export type CodiceControlloParametri = "parametri_non_validi";
type ControlloParametri = Controllo<CodiceControlloParametri>;

function problema(messaggio: string): ControlloParametri {
  return errore("parametri_non_validi", messaggio);
}

function controllaData(gruppo: string, data: unknown, problemi: ControlloParametri[]): void {
  if (!eDataIso(data)) problemi.push(problema(`${gruppo}: la data di inizio validità non è una data AAAA-MM-GG.`));
}

function controllaFrazione(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0 || valore > 1) {
    problemi.push(problema(`${nome} deve essere una percentuale tra 0% e 100% (scritta come frazione: 0.03 = 3%).`));
  }
}

function controllaNonNegativo(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore < 0) {
    problemi.push(problema(`${nome} deve essere un numero non negativo.`));
  }
}

function controllaRoi(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (typeof valore !== "number" || !Number.isFinite(valore) || valore <= -1) {
    problemi.push(problema(`${nome} deve essere un rendimento maggiore di -100%.`));
  }
}

/** Controlla i parametri del Calcolo ROI. Un elenco vuoto vuol dire che vanno bene. */
export function controllaParametriCalcoloRoi(parametri: ParametriCalcoloRoi): ControlloParametri[] {
  const problemi: ControlloParametri[] = [];
  const { calcolo, vendite, imposte } = parametri;

  controllaData("Parametri del calcolo", calcolo.validiDal, problemi);
  controllaFrazione("La provvigione d'acquisto", calcolo.provvigioneAcquisto, problemi);
  controllaFrazione("La provvigione di vendita", calcolo.provvigioneVendita, problemi);
  controllaFrazione("Il tasso del denaro", calcolo.tassoDenaroAnnuo, problemi);
  controllaFrazione("L'imposta sull'utile", calcolo.impostaUtile, problemi);
  if (calcolo.accontoOpere.tipo === "percentuale") {
    controllaFrazione("L'acconto opere", calcolo.accontoOpere.valore, problemi);
  } else {
    controllaNonNegativo("L'acconto opere", calcolo.accontoOpere.valore, problemi);
  }
  controllaRoi("Il ROI dell'offerta max", calcolo.roiOffertaMax, problemi);
  controllaRoi("Il ROI del prezzo limite", calcolo.roiPrezzoLimite, problemi);
  if (calcolo.roiPrezzoLimite > calcolo.roiOffertaMax) {
    problemi.push(problema("Il ROI del prezzo limite non può superare quello dell'offerta max."));
  }
  controllaRoi("L'obiettivo di ROI", calcolo.obiettivoRoi, problemi);
  controllaRoi("L'obiettivo di ROE annuo", calcolo.obiettivoRoeAnnuo, problemi);
  controllaNonNegativo("La soglia lavori €/mq", calcolo.sogliaLavoriEuroMq, problemi);

  controllaData("Parametri delle vendite", vendite.validiDal, problemi);
  if (!(vendite.coefficientePeggiore > 0)) problemi.push(problema("Il coefficiente del peggiore deve essere positivo."));
  if (!(vendite.coefficienteListino > 0)) problemi.push(problema("Il coefficiente del listino deve essere positivo."));
  controllaNonNegativo("L'arrotondamento del peggiore", vendite.arrotondamentoPeggiore, problemi);
  controllaNonNegativo("L'arrotondamento del listino", vendite.arrotondamentoListino, problemi);

  controllaData("Imposte d'acquisto", imposte.validiDal, problemi);
  for (const regime of REGIMI_ACQUISTO) {
    const regola = imposte.regimi[regime];
    const nome = NOMI_REGIMI[regime];
    if (!regola) {
      problemi.push(problema(`Mancano le imposte del regime «${nome}».`));
      continue;
    }
    controllaFrazione(`L'aliquota del regime «${nome}»`, regola.aliquota, problemi);
    controllaFrazione(`L'IVA del regime «${nome}»`, regola.iva, problemi);
    controllaNonNegativo(`Il minimo del regime «${nome}»`, regola.minimo, problemi);
    for (const fissa of regola.fisse) {
      controllaNonNegativo(`L'imposta fissa «${fissa.nome}» del regime «${nome}»`, fissa.importo, problemi);
    }
    if (regola.base === "valore_catastale" && !(regola.coefficienteCatastale !== null && regola.coefficienteCatastale > 0)) {
      problemi.push(problema(`Il regime «${nome}» usa il valore catastale ma non ha un coefficiente positivo.`));
    }
  }
  return problemi;
}

/** Controlla i parametri del max veloce. */
export function controllaParametriMaxVeloce(parametri: ParametriMaxVeloce): ControlloParametri[] {
  const problemi: ControlloParametri[] = [];
  controllaData("Parametri del max veloce", parametri.validiDal, problemi);
  controllaRoi("Il ROI max", parametri.roiMax, problemi);
  controllaRoi("Il ROI limite", parametri.roiLimite, problemi);
  controllaFrazione("Gli imprevisti", parametri.imprevisti, problemi);
  controllaNonNegativo("Il forfait", parametri.forfait, problemi);
  controllaFrazione("La provvigione di vendita", parametri.provvigioneVendita, problemi);
  controllaFrazione("Le imposte", parametri.imposte, problemi);
  controllaFrazione("La provvigione d'acquisto", parametri.provvigioneAcquisto, problemi);
  controllaNonNegativo("I lavori €/mq minimi", parametri.lavoriEuroMq.minimo, problemi);
  controllaNonNegativo("I lavori €/mq massimi", parametri.lavoriEuroMq.massimo, problemi);
  if (parametri.lavoriEuroMq.minimo > parametri.lavoriEuroMq.massimo) {
    problemi.push(problema("I lavori €/mq minimi superano i massimi."));
  }
  for (const [zona, uscita] of Object.entries(parametri.uscitePerZona)) {
    controllaNonNegativo(`L'uscita €/mq della zona «${zona}»`, uscita, problemi);
  }
  return problemi;
}

/** Controlla i parametri di Ragoni Renovation. */
export function controllaParametriRenovation(parametri: ParametriRenovation): ControlloParametri[] {
  const problemi: ControlloParametri[] = [];
  controllaData("Listino di Ragoni Renovation", parametri.validiDal, problemi);
  controllaFrazione("L'IVA", parametri.iva, problemi);
  controllaNonNegativo("L'advisory preliminare", parametri.advisoryPreliminare, problemi);
  controllaNonNegativo("Il pacchetto preventivi e computo", parametri.pacchettoPreventiviComputo, problemi);
  controllaNonNegativo("Il minimo del project management", parametri.projectManagement.minimo, problemi);

  const scaglioni = parametri.projectManagement.scaglioni;
  if (scaglioni.length === 0) problemi.push(problema("Il project management non ha scaglioni."));
  // Senza un ultimo scaglione «oltre», la parte di budget sopra l'ultimo limite non pagherebbe nulla.
  if (scaglioni.length > 0 && scaglioni[scaglioni.length - 1]?.fino !== null) {
    problemi.push(problema("L'ultimo scaglione del project management deve essere senza limite («oltre»)."));
  }
  let precedente = 0;
  scaglioni.forEach((scaglione, indice) => {
    controllaFrazione(`L'aliquota dello scaglione ${indice + 1}`, scaglione.aliquota, problemi);
    const ultimo = indice === scaglioni.length - 1;
    if (scaglione.fino === null) {
      if (!ultimo) problemi.push(problema("Solo l'ultimo scaglione può essere senza limite («oltre»)."));
    } else {
      if (!(scaglione.fino > precedente)) problemi.push(problema("I limiti degli scaglioni devono crescere."));
      precedente = scaglione.fino;
    }
  });

  if (parametri.tranche.length === 0) problemi.push(problema("Mancano le tranche della fee."));
  parametri.tranche.forEach((quota, indice) => controllaFrazione(`La tranche ${indice + 1}`, quota, problemi));
  const sommaTranche = parametri.tranche.reduce((somma, quota) => somma + quota, 0);
  if (parametri.tranche.length > 0 && Math.abs(sommaTranche - 1) > 1e-9) {
    problemi.push(problema("Le tranche della fee devono sommare a 100%."));
  }
  controllaFrazione("Il programma investitori", parametri.programmaInvestitori, problemi);
  controllaFrazione("La percentuale dei partner", parametri.partner.percentuale, problemi);
  if (!Number.isInteger(parametri.partner.mesi) || parametri.partner.mesi < 0) {
    problemi.push(problema("I mesi dei partner devono essere un numero intero non negativo."));
  }
  return problemi;
}
