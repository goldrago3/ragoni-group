// I parametri dei conti. Arrivano sempre come argomento, mai come costanti nel codice: aliquote,
// provvigioni e soglie cambiano nel tempo e si impostano dal gestionale (Impostazioni > Parametri).
// Ogni gruppo ha la sua data di inizio validità (validiDal), perché le leggi e i listini cambiano
// in momenti diversi. Le percentuali sono frazioni: 0.03 = 3%.
import { eOggetto, errore } from "./controlli";
import { confrontaDate, eDataIso } from "./date";
import type { Controllo, DataIso, ImportoOPercentuale } from "./tipi";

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
export type AccontoOpere = ImportoOPercentuale;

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
  if (!Array.isArray(storico) || !eDataIso(data)) return null;
  let scelto: T | null = null;
  for (const voce of storico) {
    // Lo storico arriva dal database: una voce senza una data valida si salta.
    const validiDal = (voce as { validiDal?: unknown } | null | undefined)?.validiDal;
    if (!eDataIso(validiDal) || confrontaDate(validiDal, data) > 0) continue;
    if (scelto === null || confrontaDate(validiDal, scelto.validiDal) >= 0) scelto = voce;
  }
  return scelto;
}

// ── Controlli dei parametri ─────────────────────────────────────────────────────────────────────
// I parametri arrivano dal database come JSON: un gruppo salvato con una versione vecchia può non
// avere tutti i campi. I controlli accettano qualsiasi valore e ne guardano prima la forma, così un
// gruppo incompleto dà «parametri non validi» e mai un'eccezione.

export type CodiceControlloParametri = "parametri_non_validi";
type ControlloParametri = Controllo<CodiceControlloParametri>;

// Oltre il 1.000% un rendimento-obiettivo è scritto male (22 invece di 0,22): è un controllo, non un parametro.
const ROI_MASSIMO = 10;

function problema(messaggio: string): ControlloParametri {
  return errore("parametri_non_validi", messaggio);
}

function numeroFinito(valore: unknown): valore is number {
  return typeof valore === "number" && Number.isFinite(valore);
}

function controllaData(gruppo: string, data: unknown, problemi: ControlloParametri[]): void {
  if (!eDataIso(data)) problemi.push(problema(`${gruppo}: la data di inizio validità non è una data AAAA-MM-GG.`));
}

function controllaFrazione(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (!numeroFinito(valore) || valore < 0 || valore > 1) {
    problemi.push(problema(`${nome} deve essere una percentuale tra 0% e 100% (scritta come frazione: 0.03 = 3%).`));
  }
}

function controllaNonNegativo(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (!numeroFinito(valore) || valore < 0) problemi.push(problema(`${nome} deve essere un numero non negativo.`));
}

function controllaPositivo(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (!numeroFinito(valore) || valore <= 0) problemi.push(problema(`${nome} deve essere un numero maggiore di zero.`));
}

/** Controlla un rendimento (soglia o obiettivo). Vero se va bene, così i confronti tra soglie si fanno solo tra valori buoni. */
function controllaRoi(nome: string, valore: unknown, problemi: ControlloParametri[]): valore is number {
  if (!numeroFinito(valore) || valore <= -1 || valore > ROI_MASSIMO) {
    problemi.push(problema(`${nome} deve essere un rendimento tra -100% e 1.000% (scritto come frazione: 0.22 = 22%).`));
    return false;
  }
  return true;
}

/** Un importo fisso o una percentuale: la forma e il valore (percentuale tra 0 e 1, importo non negativo). */
function controllaImportoOPercentuale(nome: string, valore: unknown, problemi: ControlloParametri[]): void {
  if (!eOggetto(valore) || (valore.tipo !== "percentuale" && valore.tipo !== "importo")) {
    problemi.push(problema(`${nome} deve essere una percentuale o un importo fisso.`));
  } else if (valore.tipo === "percentuale") {
    controllaFrazione(nome, valore.valore, problemi);
  } else {
    controllaNonNegativo(nome, valore.valore, problemi);
  }
}

function controllaGruppoCalcolo(calcolo: unknown, problemi: ControlloParametri[]): void {
  if (!eOggetto(calcolo)) {
    problemi.push(problema("Mancano i parametri del calcolo (provvigioni, tasso, acconto opere, soglie e obiettivi)."));
    return;
  }
  controllaData("Parametri del calcolo", calcolo.validiDal, problemi);
  controllaFrazione("La provvigione d'acquisto", calcolo.provvigioneAcquisto, problemi);
  controllaFrazione("La provvigione di vendita", calcolo.provvigioneVendita, problemi);
  controllaFrazione("Il tasso del denaro", calcolo.tassoDenaroAnnuo, problemi);
  controllaFrazione("L'imposta sull'utile", calcolo.impostaUtile, problemi);
  controllaImportoOPercentuale("L'acconto opere", calcolo.accontoOpere, problemi);
  const offertaMax = calcolo.roiOffertaMax;
  const prezzoLimite = calcolo.roiPrezzoLimite;
  const offertaMaxBuono = controllaRoi("Il ROI dell'offerta max", offertaMax, problemi);
  const prezzoLimiteBuono = controllaRoi("Il ROI del prezzo limite", prezzoLimite, problemi);
  if (offertaMaxBuono && prezzoLimiteBuono && prezzoLimite > offertaMax) {
    problemi.push(problema("Il ROI del prezzo limite non può superare quello dell'offerta max."));
  }
  controllaRoi("L'obiettivo di ROI", calcolo.obiettivoRoi, problemi);
  controllaRoi("L'obiettivo di ROE annuo", calcolo.obiettivoRoeAnnuo, problemi);
  controllaNonNegativo("La soglia lavori €/mq", calcolo.sogliaLavoriEuroMq, problemi);
}

function controllaGruppoVendite(vendite: unknown, problemi: ControlloParametri[]): void {
  if (!eOggetto(vendite)) {
    problemi.push(problema("Mancano i parametri delle vendite (coefficienti e arrotondamenti)."));
    return;
  }
  controllaData("Parametri delle vendite", vendite.validiDal, problemi);
  controllaPositivo("Il coefficiente del peggiore", vendite.coefficientePeggiore, problemi);
  controllaPositivo("Il coefficiente del listino", vendite.coefficienteListino, problemi);
  controllaNonNegativo("L'arrotondamento del peggiore", vendite.arrotondamentoPeggiore, problemi);
  controllaNonNegativo("L'arrotondamento del listino", vendite.arrotondamentoListino, problemi);
}

/** I problemi dei parametri delle vendite (vuoto = vanno bene). Serve anche a calcolaVendite. */
export function controllaParametriVendite(vendite: unknown): ControlloParametri[] {
  const problemi: ControlloParametri[] = [];
  controllaGruppoVendite(vendite, problemi);
  return problemi;
}

/** I problemi della regola d'imposta di un regime (vuoto = va bene). Serve anche a calcolaImposteAcquisto. */
export function controllaRegolaImposte(regola: unknown, nomeRegime: string): ControlloParametri[] {
  const problemi: ControlloParametri[] = [];
  if (regola === null || regola === undefined) return [problema(`Mancano le imposte del regime «${nomeRegime}».`)];
  if (!eOggetto(regola)) return [problema(`Le imposte del regime «${nomeRegime}» non sono scritte bene.`)];
  if (regola.base !== "prezzo" && regola.base !== "valore_catastale") {
    problemi.push(problema(`La base delle imposte del regime «${nomeRegime}» deve essere il prezzo o il valore catastale.`));
  }
  controllaFrazione(`L'aliquota del regime «${nomeRegime}»`, regola.aliquota, problemi);
  controllaFrazione(`L'IVA del regime «${nomeRegime}»`, regola.iva, problemi);
  controllaNonNegativo(`Il minimo del regime «${nomeRegime}»`, regola.minimo, problemi);
  if (!Array.isArray(regola.fisse)) {
    problemi.push(problema(`Le imposte fisse del regime «${nomeRegime}» devono essere un elenco (anche vuoto).`));
  } else {
    for (const fissa of regola.fisse as unknown[]) {
      if (!eOggetto(fissa) || typeof fissa.nome !== "string") {
        problemi.push(problema(`Un'imposta fissa del regime «${nomeRegime}» non ha nome e importo.`));
        continue;
      }
      controllaNonNegativo(`L'imposta fissa «${fissa.nome}» del regime «${nomeRegime}»`, fissa.importo, problemi);
    }
  }
  const coefficiente = regola.coefficienteCatastale;
  if (regola.base === "valore_catastale" && !(numeroFinito(coefficiente) && coefficiente > 0)) {
    problemi.push(problema(`Il regime «${nomeRegime}» usa il valore catastale ma non ha un coefficiente positivo.`));
  }
  return problemi;
}

function controllaGruppoImposte(imposte: unknown, problemi: ControlloParametri[]): void {
  if (!eOggetto(imposte)) {
    problemi.push(problema("Mancano i parametri delle imposte d'acquisto."));
    return;
  }
  controllaData("Imposte d'acquisto", imposte.validiDal, problemi);
  const regimi = imposte.regimi;
  if (!eOggetto(regimi)) {
    problemi.push(problema("Mancano le imposte dei regimi d'acquisto."));
    return;
  }
  for (const regime of REGIMI_ACQUISTO) problemi.push(...controllaRegolaImposte(regimi[regime], NOMI_REGIMI[regime]));
}

/**
 * Controlla i parametri del Calcolo ROI. Un elenco vuoto vuol dire che vanno bene. Accetta qualsiasi
 * valore (anche un JSON incompleto): non lancia mai eccezioni.
 */
export function controllaParametriCalcoloRoi(parametri: unknown): ControlloParametri[] {
  if (!eOggetto(parametri)) return [problema("Mancano i parametri del Calcolo ROI.")];
  const problemi: ControlloParametri[] = [];
  controllaGruppoCalcolo(parametri.calcolo, problemi);
  controllaGruppoVendite(parametri.vendite, problemi);
  controllaGruppoImposte(parametri.imposte, problemi);
  return problemi;
}

/** Controlla i parametri del max veloce. Accetta qualsiasi valore: non lancia mai eccezioni. */
export function controllaParametriMaxVeloce(parametri: unknown): ControlloParametri[] {
  if (!eOggetto(parametri)) return [problema("Mancano i parametri del max veloce.")];
  const problemi: ControlloParametri[] = [];
  controllaData("Parametri del max veloce", parametri.validiDal, problemi);
  const roiMax = parametri.roiMax;
  const roiLimite = parametri.roiLimite;
  const roiMaxBuono = controllaRoi("Il ROI max", roiMax, problemi);
  const roiLimiteBuono = controllaRoi("Il ROI limite", roiLimite, problemi);
  if (roiMaxBuono && roiLimiteBuono && roiLimite > roiMax) {
    problemi.push(problema("Il ROI limite non può superare il ROI max."));
  }
  controllaFrazione("Gli imprevisti", parametri.imprevisti, problemi);
  controllaNonNegativo("Il forfait", parametri.forfait, problemi);
  controllaFrazione("La provvigione di vendita", parametri.provvigioneVendita, problemi);
  controllaFrazione("Le imposte", parametri.imposte, problemi);
  controllaFrazione("La provvigione d'acquisto", parametri.provvigioneAcquisto, problemi);
  const lavori = parametri.lavoriEuroMq;
  if (!eOggetto(lavori)) {
    problemi.push(problema("Mancano i lavori €/mq di riferimento (minimo e massimo)."));
  } else {
    const minimo = lavori.minimo;
    const massimo = lavori.massimo;
    controllaNonNegativo("I lavori €/mq minimi", minimo, problemi);
    controllaNonNegativo("I lavori €/mq massimi", massimo, problemi);
    if (numeroFinito(minimo) && minimo >= 0 && numeroFinito(massimo) && massimo >= 0 && minimo > massimo) {
      problemi.push(problema("I lavori €/mq minimi superano i massimi."));
    }
  }
  if (!eOggetto(parametri.uscitePerZona)) {
    problemi.push(problema("Mancano le uscite €/mq per zona."));
  } else {
    for (const [zona, uscita] of Object.entries(parametri.uscitePerZona)) {
      controllaPositivo(`L'uscita €/mq della zona «${zona}»`, uscita, problemi);
    }
  }
  return problemi;
}

/** I problemi del project management (scaglioni e minimo). Serve anche a feeProjectManagement. */
export function controllaProjectManagement(projectManagement: unknown): ControlloParametri[] {
  if (!eOggetto(projectManagement)) return [problema("Mancano gli scaglioni del project management.")];
  const problemi: ControlloParametri[] = [];
  controllaNonNegativo("Il minimo del project management", projectManagement.minimo, problemi);
  const scaglioni: unknown = projectManagement.scaglioni;
  if (!Array.isArray(scaglioni) || scaglioni.length === 0) {
    problemi.push(problema("Il project management non ha scaglioni."));
    return problemi;
  }
  const elenco = scaglioni as unknown[];
  let precedente = 0;
  elenco.forEach((scaglione, indice) => {
    if (!eOggetto(scaglione)) {
      problemi.push(problema(`Lo scaglione ${indice + 1} del project management non è scritto bene.`));
      return;
    }
    controllaFrazione(`L'aliquota dello scaglione ${indice + 1}`, scaglione.aliquota, problemi);
    const ultimo = indice === elenco.length - 1;
    if (scaglione.fino === null) {
      if (!ultimo) problemi.push(problema("Solo l'ultimo scaglione può essere senza limite («oltre»)."));
    } else if (!numeroFinito(scaglione.fino) || !(scaglione.fino > precedente)) {
      problemi.push(problema("I limiti degli scaglioni devono crescere."));
    } else {
      precedente = scaglione.fino;
      // Senza un ultimo scaglione «oltre», la parte di budget sopra l'ultimo limite non pagherebbe nulla.
      if (ultimo) problemi.push(problema("L'ultimo scaglione del project management deve essere senza limite («oltre»)."));
    }
  });
  return problemi;
}

/** I problemi delle tranche della fee (frazioni che sommano a 1). */
export function controllaTranche(tranche: unknown): ControlloParametri[] {
  if (!Array.isArray(tranche) || tranche.length === 0) return [problema("Mancano le tranche della fee.")];
  const problemi: ControlloParametri[] = [];
  const quote = tranche as unknown[];
  quote.forEach((quota, indice) => controllaFrazione(`La tranche ${indice + 1}`, quota, problemi));
  if (problemi.length === 0) {
    const somma = quote.reduce<number>((totale, quota) => totale + (quota as number), 0);
    if (Math.abs(somma - 1) > 1e-9) problemi.push(problema("Le tranche della fee devono sommare a 100%."));
  }
  return problemi;
}

/** I problemi dei parametri dei partner che segnalano (percentuale e mesi interi, più di zero). */
export function controllaPartner(partner: unknown): ControlloParametri[] {
  if (!eOggetto(partner)) return [problema("Mancano i parametri dei partner che segnalano.")];
  const problemi: ControlloParametri[] = [];
  controllaFrazione("La percentuale dei partner", partner.percentuale, problemi);
  if (!Number.isInteger(partner.mesi) || (partner.mesi as number) <= 0) {
    problemi.push(problema("I mesi dei partner devono essere un numero intero maggiore di zero."));
  }
  return problemi;
}

/** Controlla i parametri di Ragoni Renovation. Accetta qualsiasi valore: non lancia mai eccezioni. */
export function controllaParametriRenovation(parametri: unknown): ControlloParametri[] {
  if (!eOggetto(parametri)) return [problema("Mancano i parametri di Ragoni Renovation.")];
  const problemi: ControlloParametri[] = [];
  controllaData("Listino di Ragoni Renovation", parametri.validiDal, problemi);
  controllaFrazione("L'IVA", parametri.iva, problemi);
  controllaNonNegativo("L'advisory preliminare", parametri.advisoryPreliminare, problemi);
  controllaNonNegativo("Il pacchetto preventivi e computo", parametri.pacchettoPreventiviComputo, problemi);
  problemi.push(...controllaProjectManagement(parametri.projectManagement));
  problemi.push(...controllaTranche(parametri.tranche));
  controllaFrazione("Il programma investitori", parametri.programmaInvestitori, problemi);
  problemi.push(...controllaPartner(parametri.partner));
  return problemi;
}
