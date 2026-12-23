// I parametri dei conti. Arrivano sempre come argomento, mai come costanti nel codice: aliquote,
// provvigioni e soglie cambiano nel tempo e si impostano dal gestionale (Impostazioni > Parametri).
// Ogni gruppo ha la sua data di inizio validità (validiDal), perché le leggi e i listini cambiano
// in momenti diversi. Le percentuali sono frazioni: 0.03 = 3%.
import { eOggetto, errore } from "./controlli";
import { confrontaDate, eDataIso } from "./date";
import type { Controllo, DataIso, ImportoOPercentuale } from "./tipi";

// ── Regimi d'acquisto ───────────────────────────────────────────────────────────────────────────

// I primi quattro sono i regimi del foglio, con gli stessi nomi; «società» è in più (registro sul
// prezzo, senza prezzo-valore). `impresa_iva` è l'IVA al 10%: il nome resta quello dei dati salvati.
export const REGIMI_ACQUISTO = [
  "privato_seconda_casa",
  "privato_prima_casa",
  "impresa_iva",
  "impresa_iva_4",
  "societa",
] as const;
export type RegimeAcquisto = (typeof REGIMI_ACQUISTO)[number];

export const NOMI_REGIMI: Record<RegimeAcquisto, string> = {
  privato_seconda_casa: "Privato 2ª casa",
  privato_prima_casa: "Privato 1ª casa",
  impresa_iva: "Impresa IVA 10%",
  impresa_iva_4: "Impresa IVA 4%",
  societa: "Acquisto come società",
};

// ── Calcolo ROI ─────────────────────────────────────────────────────────────────────────────────

/**
 * Quanto del cantiere (opere + imprevisti + tecnico e pratiche) paghiamo prima di vendere: una
 * percentuale o un importo fisso. Gli altri costi pesano sempre al 100%.
 */
export type AccontoOpere = ImportoOPercentuale;

/**
 * I parametri del Calcolo ROI: sono i PREDEFINITI. Ogni calcolo parte da qui e può cambiarli per sé
 * (vedi ParametriDelCalcolo): «ogni caso è a sé».
 */
export interface ParametriCalcolo {
  validiDal: DataIso;
  /** Provvigione d'acquisto, IVA inclusa, sul prezzo. Alle aste e da privato senza agenzia si mette 0. */
  provvigioneAcquisto: number;
  /** Provvigione di vendita, IVA inclusa, sul ricavo di ogni scenario. */
  provvigioneVendita: number;
  /** Costo annuo del denaro. Con 0 gli oneri finanziari valgono 0. */
  tassoDenaroAnnuo: number;
  accontoOpere: AccontoOpere;
  /** ROI dello scenario TARGET che fissa l'offerta massima (soglia PASSA). */
  roiOffertaMax: number;
  /** ROI dello scenario TARGET che fissa il prezzo limite (soglia BORDERLINE, sotto l'offerta massima). */
  roiPrezzoLimite: number;
  /** Imposta sull'utile, per l'utile netto e il ROE netto. */
  impostaUtile: number;
  /** Sotto questo costo dei lavori (€ per mq commerciale) il computo va verificato. */
  sogliaLavoriEuroMq: number;
  obiettivoRoi: number;
  obiettivoRoeAnnuo: number;
}

/**
 * I parametri che un calcolo può cambiare per sé: sono le celle PARAMETRI del foglio (C30:C37 e
 * C15). Quello che manca (null) si prende dai predefiniti di Impostazioni in vigore.
 */
export interface ParametriDelCalcolo {
  provvigioneAcquisto?: number | null;
  provvigioneVendita?: number | null;
  tassoDenaroAnnuo?: number | null;
  /** «% acconto opere»: la quota di opere, imprevisti e tecnico da anticipare (1 = tutti). */
  accontoOperePercentuale?: number | null;
  /** «Acconto opere in €»: se è maggiore di zero vince sulla percentuale. */
  accontoOpereEuro?: number | null;
  roiOffertaMax?: number | null;
  roiPrezzoLimite?: number | null;
  impostaUtile?: number | null;
  sogliaLavoriEuroMq?: number | null;
}

/** I parametri con cui un calcolo è stato fatto davvero: i predefiniti più quelli scritti nel calcolo. */
export interface ParametriUsati {
  provvigioneAcquisto: number;
  provvigioneVendita: number;
  tassoDenaroAnnuo: number;
  accontoOperePercentuale: number;
  /** Null (o zero) = vale la percentuale. */
  accontoOpereEuro: number | null;
  roiOffertaMax: number;
  roiPrezzoLimite: number;
  impostaUtile: number;
  sogliaLavoriEuroMq: number;
}

/**
 * Prezzi delle unità finali. Il Calcolo ROI usa solo il BEST: prezzo target × coefficienteListino,
 * per eccesso al multiplo arrotondamentoListino (nel foglio: +2% ai 5.000). I nomi sono quelli dei
 * dati salvati: «listino» è il BEST. Il peggiore (prezzo × coefficiente, per difetto) non serve al
 * Calcolo ROI: resta nei parametri già salvati.
 */
export interface ParametriVendite {
  validiDal: DataIso;
  coefficientePeggiore: number;
  arrotondamentoPeggiore: number;
  /** Il fattore del BEST (1,02 = +2%). */
  coefficienteListino: number;
  /** A quale multiplo si arrotonda il BEST, per eccesso (5000 = ai 5.000 €). */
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
  /** Uscita di riferimento per zona, € per mq, nello scenario TARGET. */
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

/** L'IVA del regime «Impresa IVA 4%» quando i parametri salvati non lo hanno ancora. */
const IVA_AGEVOLATA = 0.04;

/**
 * La regola d'imposta di un regime, letta dai parametri senza fidarsi della forma (arrivano da JSON).
 * Il regime «Impresa IVA 4%» è arrivato dopo: se nei parametri salvati manca, vale la regola di
 * «Impresa IVA 10%» con l'IVA al 4% (stesse imposte fisse). Undefined se la regola non c'è.
 * Nel database la stessa regola la scrive la migrazione 0047, con la stessa descrizione: chi cambia
 * l'una cambia l'altra (lo controlla `test/db/parametri.test.ts`).
 */
export function regolaDelRegime(imposte: unknown, regime: RegimeAcquisto): unknown {
  const regimi: unknown = eOggetto(imposte) ? imposte.regimi : undefined;
  if (!eOggetto(regimi)) return undefined;
  // Solo le chiavi proprie: un regime come «toString» non deve pescare dal prototipo.
  const propria = (chiave: string): unknown => (Object.hasOwn(regimi, chiave) ? regimi[chiave] : undefined);
  const regola = propria(regime);
  if (regola !== undefined && regola !== null) return regola;
  if (regime === "impresa_iva_4") {
    const ordinaria = propria("impresa_iva");
    if (eOggetto(ordinaria)) {
      return { ...ordinaria, descrizione: "IVA 4% sul prezzo, più registro, ipotecaria e catastale fisse", iva: IVA_AGEVOLATA };
    }
  }
  return regola;
}

/** Le imposte con tutti i regimi: aggiunge «Impresa IVA 4%» se i parametri salvati non lo hanno. */
export function completaParametriImposte(imposte: ParametriImposte): ParametriImposte {
  const regimi = { ...imposte.regimi };
  for (const regime of REGIMI_ACQUISTO) {
    const regola = regolaDelRegime(imposte, regime);
    if (regola !== undefined && regola !== null) regimi[regime] = regola as RegolaImposteAcquisto;
  }
  return { ...imposte, regimi };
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
  for (const regime of REGIMI_ACQUISTO) {
    problemi.push(...controllaRegolaImposte(regolaDelRegime(imposte, regime), NOMI_REGIMI[regime]));
  }
}

/**
 * I parametri di un calcolo: i predefiniti (già controllati) con sopra quelli scritti nel calcolo.
 * Un valore mancante (null, vuoto) lascia il predefinito; un valore scritto male (testo, fuori
 * dall'intervallo) dà un problema e lascia anch'esso il predefinito. `senzaAgenzia` vale per le aste:
 * se il calcolo non dice la provvigione d'acquisto, lì il predefinito è zero.
 */
export function parametriDelCalcolo(
  predefiniti: ParametriCalcolo,
  scritti: unknown,
  opzioni: { senzaAgenzia?: boolean } = {},
): { usati: ParametriUsati; problemi: string[] } {
  const problemi: string[] = [];
  const dati: Record<string, unknown> = eOggetto(scritti) ? scritti : {};
  if (scritti !== undefined && scritti !== null && !eOggetto(scritti)) {
    problemi.push("I parametri di questo calcolo non sono scritti bene: valgono i predefiniti.");
  }
  const letto = (chiave: keyof ParametriDelCalcolo, nome: string, predefinito: number, valido: (n: number) => boolean, regola: string): number => {
    const valore = dati[chiave];
    if (valore === undefined || valore === null || valore === "") return predefinito;
    if (!numeroFinito(valore) || !valido(valore)) {
      problemi.push(`${nome} di questo calcolo non è valida: ${regola}. Vale il predefinito.`);
      return predefinito;
    }
    return valore;
  };
  const frazione = (n: number): boolean => n >= 0 && n <= 1;
  const rendimento = (n: number): boolean => n > -1 && n <= ROI_MASSIMO;
  const nonNegativo = (n: number): boolean => n >= 0;
  const TRA_0_E_100 = "deve essere una percentuale tra 0% e 100%";
  const RENDIMENTO = "deve essere un rendimento tra -100% e 1.000%";

  const acconto = predefiniti.accontoOpere;
  const usati: ParametriUsati = {
    provvigioneAcquisto: letto(
      "provvigioneAcquisto",
      "La provvigione d'acquisto",
      opzioni.senzaAgenzia === true ? 0 : predefiniti.provvigioneAcquisto,
      frazione,
      TRA_0_E_100,
    ),
    provvigioneVendita: letto("provvigioneVendita", "La provvigione di vendita", predefiniti.provvigioneVendita, frazione, TRA_0_E_100),
    tassoDenaroAnnuo: letto("tassoDenaroAnnuo", "Il tasso del denaro", predefiniti.tassoDenaroAnnuo, frazione, TRA_0_E_100),
    accontoOperePercentuale: letto(
      "accontoOperePercentuale",
      "La percentuale di acconto opere",
      acconto.tipo === "percentuale" ? acconto.valore : 1,
      frazione,
      TRA_0_E_100,
    ),
    accontoOpereEuro: null,
    roiOffertaMax: letto("roiOffertaMax", "La soglia ROI dell'offerta max", predefiniti.roiOffertaMax, rendimento, RENDIMENTO),
    roiPrezzoLimite: letto("roiPrezzoLimite", "La soglia ROI del prezzo limite", predefiniti.roiPrezzoLimite, rendimento, RENDIMENTO),
    impostaUtile: letto("impostaUtile", "L'aliquota dell'imposta sull'utile", predefiniti.impostaUtile, frazione, TRA_0_E_100),
    sogliaLavoriEuroMq: letto(
      "sogliaLavoriEuroMq",
      "La soglia lavori €/mq",
      predefiniti.sogliaLavoriEuroMq,
      nonNegativo,
      "deve essere un numero non negativo",
    ),
  };
  // L'acconto in euro: se il calcolo scrive una percentuale e non un importo, l'importo predefinito
  // non vale più (altrimenti vincerebbe sulla percentuale appena scritta).
  const euroScritti = dati.accontoOpereEuro;
  const percentualeScritta = dati.accontoOperePercentuale;
  const predefinitoEuro =
    acconto.tipo === "importo" && (percentualeScritta === undefined || percentualeScritta === null || percentualeScritta === "")
      ? acconto.valore
      : null;
  if (euroScritti === undefined || euroScritti === null || euroScritti === "") usati.accontoOpereEuro = predefinitoEuro;
  else if (!numeroFinito(euroScritti) || euroScritti < 0) {
    problemi.push("L'acconto opere in euro di questo calcolo non è valido: deve essere un numero non negativo. Vale il predefinito.");
    usati.accontoOpereEuro = predefinitoEuro;
  } else usati.accontoOpereEuro = euroScritti;

  if (usati.roiPrezzoLimite > usati.roiOffertaMax) {
    problemi.push("In questo calcolo la soglia ROI del prezzo limite supera quella dell'offerta max.");
  }
  return { usati, problemi };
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
