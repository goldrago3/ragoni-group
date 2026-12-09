// Ragoni Renovation: il listino dei servizi.
// Call gratuita; advisory preliminare e pacchetto preventivi e computo (scalati dalla fee se il cliente
// firma); project management a scaglioni progressivi marginali sul budget lavori approvato, con un
// minimo, pagato in tranche; programma investitori; compenso dei partner che segnalano.
// I parametri arrivano dal database come JSON: prima di usarli se ne controlla la forma, così un
// listino incompleto dà un errore nei controlli e mai un'eccezione.
import { avviso, eOggetto, errore } from "./controlli";
import { aggiungiMesi, confrontaDate, eDataIso } from "./date";
import { centesimi, daCentesimi, inCentesimi, numeroValido, ripartisciCentesimi, statoNumero } from "./numeri";
import { controllaPartner, controllaProjectManagement, type ParametriRenovation } from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type Controllo, type DataIso, type EtichettaStimaFiscale } from "./tipi";

export type CodiceControlloRenovation =
  | "dati_mancanti"
  | "dati_non_validi"
  | "parametri_non_validi"
  | "scalati_oltre_fee"
  | "tranche_non_a_cento";

type ControlloRenovation = Controllo<CodiceControlloRenovation>;

/** Un campo dei parametri, letto senza fidarsi della forma (il gruppo può essere incompleto). */
function campo(parametri: unknown, nome: string): unknown {
  return eOggetto(parametri) ? parametri[nome] : undefined;
}

/**
 * Un importo che deve essere un numero non negativo. Mancante, non valido (testo, NaN, infinito) o
 * negativo danno un errore con il messaggio giusto e null.
 */
function controllaImporto(
  valore: unknown,
  messaggi: { mancante: string; nonValido: string },
  controlli: ControlloRenovation[],
): number | null {
  const stato = statoNumero(valore);
  if (stato === "mancante") {
    controlli.push(errore("dati_mancanti", messaggi.mancante));
    return null;
  }
  if (stato === "non_valido" || (valore as number) < 0) {
    controlli.push(errore("dati_non_validi", messaggi.nonValido));
    return null;
  }
  return valore as number;
}

// ── Listino ─────────────────────────────────────────────────────────────────────────────────────

export interface VoceListino {
  codice: "call" | "advisory" | "pacchetto" | "project_management" | "programma_investitori" | "partner";
  nome: string;
  /**
   * Prezzo fisso (imponibile, IVA esclusa), oppure null se dipende dal budget o dal prezzo, o se nei
   * parametri manca.
   */
  prezzo: number | null;
  nota: string;
}

function prezzoFisso(valore: unknown): number | null {
  const prezzo = numeroValido(valore);
  return prezzo !== null && prezzo >= 0 ? prezzo : null;
}

/** I mesi dei partner, se i parametri sono buoni (intero maggiore di zero), altrimenti null. */
function mesiPartner(parametri: unknown): number | null {
  const partner = campo(parametri, "partner");
  if (controllaPartner(partner).length > 0) return null;
  return campo(partner, "mesi") as number;
}

/** Le voci del listino in vigore, per mostrarle al cliente o nel gestionale. */
export function vociListino(parametri: ParametriRenovation): VoceListino[] {
  const mesi = mesiPartner(parametri);
  return [
    { codice: "call", nome: "Call conoscitiva", prezzo: 0, nota: "Gratuita." },
    {
      codice: "advisory",
      nome: "Advisory preliminare",
      prezzo: prezzoFisso(campo(parametri, "advisoryPreliminare")),
      nota: "Più IVA. Si scala dalla fee se il cliente firma.",
    },
    {
      codice: "pacchetto",
      nome: "Pacchetto preventivi e computo",
      prezzo: prezzoFisso(campo(parametri, "pacchettoPreventiviComputo")),
      nota: "Più IVA. Si scala dalla fee se il cliente firma.",
    },
    {
      codice: "project_management",
      nome: "Project management",
      prezzo: null,
      nota: "A scaglioni sul budget lavori approvato, con un minimo. Più IVA, in tranche.",
    },
    {
      codice: "programma_investitori",
      nome: "Programma investitori",
      prezzo: null,
      nota: "Percentuale del prezzo di vendita finale.",
    },
    {
      codice: "partner",
      nome: "Partner che segnalano",
      prezzo: null,
      nota:
        mesi === null
          ? "Percentuale della nostra fee per i mesi dalla segnalazione (da impostare nei parametri)."
          : `Percentuale della nostra fee per ${mesi} mesi dalla segnalazione.`,
    },
  ];
}

// ── Project management ──────────────────────────────────────────────────────────────────────────

export interface DettaglioScaglione {
  /** Da quale importo del budget parte lo scaglione. */
  da: number;
  /** Fin dove arriva (null = oltre). */
  fino: number | null;
  aliquota: number;
  /** La parte del budget che cade nello scaglione. */
  imponibile: number;
  /** La fee dello scaglione, al centesimo: le fee del dettaglio sommano esatte a feeScaglioni. */
  fee: number;
}

export interface RisultatoFeeProjectManagement {
  budgetLavori: number | null;
  dettaglio: DettaglioScaglione[];
  /** Somma degli scaglioni al centesimo, prima del minimo. */
  feeScaglioni: number;
  /** Il minimo dei parametri (null se i parametri del project management non sono validi). */
  minimo: number | null;
  minimoApplicato: boolean;
  /** La fee imponibile (IVA esclusa), al centesimo. Con un errore nei controlli vale zero. */
  fee: number;
  controlli: ControlloRenovation[];
}

/**
 * Fee di project management a scaglioni progressivi marginali: ogni scaglione si applica solo alla parte
 * del budget che ci cade dentro (come l'IRPEF). Poi si applica il minimo.
 */
export function feeProjectManagement(budgetLavori: number | null, parametri: ParametriRenovation): RisultatoFeeProjectManagement {
  const controlli: ControlloRenovation[] = [];
  const projectManagement = campo(parametri, "projectManagement");
  const problemi = controllaProjectManagement(projectManagement);
  controlli.push(...problemi);
  const budget = controllaImporto(
    budgetLavori,
    { mancante: "Manca il budget lavori approvato.", nonValido: "Il budget lavori non è valido: deve essere un numero non negativo." },
    controlli,
  );
  const minimo = problemi.length === 0 ? parametri.projectManagement.minimo : null;
  if (budget === null || minimo === null) {
    return { budgetLavori: numeroValido(budgetLavori), dettaglio: [], feeScaglioni: 0, minimo, minimoApplicato: false, fee: 0, controlli };
  }

  const righe: Omit<DettaglioScaglione, "fee">[] = [];
  const esatte: number[] = [];
  let da = 0;
  for (const scaglione of parametri.projectManagement.scaglioni) {
    const fino = scaglione.fino;
    const tetto = fino === null ? budget : Math.min(budget, fino);
    const imponibile = Math.max(0, tetto - da);
    righe.push({ da, fino, aliquota: scaglione.aliquota, imponibile });
    esatte.push(imponibile * scaglione.aliquota);
    if (fino === null) break;
    da = fino;
  }
  // La somma si fa in double come nel foglio e si arrotonda una volta sola; poi i centesimi del totale
  // si dividono tra gli scaglioni coi resti maggiori, così il dettaglio mostrato somma esatto alla fee.
  const feeScaglioni = centesimi(esatte.reduce((somma, fee) => somma + fee, 0));
  const parti = ripartisciCentesimi(inCentesimi(feeScaglioni), esatte);
  const dettaglio = righe.map((riga, indice) => ({ ...riga, fee: daCentesimi(parti[indice] ?? 0) }));
  const minimoApplicato = feeScaglioni < minimo;
  return {
    budgetLavori: budget,
    dettaglio,
    feeScaglioni,
    minimo,
    minimoApplicato,
    fee: centesimi(Math.max(feeScaglioni, minimo)),
    controlli,
  };
}

export interface RisultatoFeeNetta {
  fee: number;
  advisoryScalato: number;
  pacchettoScalato: number;
  /** Fee dopo gli scalati, mai sotto zero. Con un errore nei controlli vale zero. */
  feeNetta: number;
  controlli: ControlloRenovation[];
}

/** Un importo pagato da scalare: vuoto vale zero (non pagato); negativo o non valido è un errore e non si scala. */
function importoPagato(nome: string, valore: unknown, controlli: ControlloRenovation[]): number {
  if (statoNumero(valore) === "mancante") return 0;
  const importo = numeroValido(valore);
  if (importo === null || importo < 0) {
    controlli.push(errore("dati_non_validi", `L'importo pagato ${nome} non è valido (deve essere un numero non negativo): non si scala.`));
    return 0;
  }
  return importo;
}

/**
 * Fee netta quando il cliente firma: dalla fee si scalano advisory e pacchetto già pagati.
 * Si passano gli importi pagati davvero (imponibili), non quelli del listino di oggi: il listino può
 * essere cambiato da quando il cliente li ha pagati.
 */
export function feeNetta(
  fee: number,
  pagati: { advisory?: number | null; pacchetto?: number | null },
): RisultatoFeeNetta {
  const controlli: ControlloRenovation[] = [];
  // Senza l'elenco dei pagati (null, letto male) non si scala niente: è come non aver pagato nulla.
  const advisoryScalato = importoPagato("dell'advisory", campo(pagati, "advisory"), controlli);
  const pacchettoScalato = importoPagato("del pacchetto", campo(pagati, "pacchetto"), controlli);
  const base = numeroValido(fee);
  if (base === null || base < 0) {
    controlli.push(errore("dati_non_validi", "La fee non è un importo valido (deve essere un numero non negativo): fee netta non calcolata."));
    return { fee, advisoryScalato, pacchettoScalato, feeNetta: 0, controlli };
  }
  const netta = base - advisoryScalato - pacchettoScalato;
  if (netta < 0) {
    controlli.push(avviso("scalati_oltre_fee", "Advisory e pacchetto superano la fee: la fee netta resta a zero."));
  }
  return { fee, advisoryScalato, pacchettoScalato, feeNetta: centesimi(Math.max(0, netta)), controlli };
}

// ── Tranche e IVA ───────────────────────────────────────────────────────────────────────────────

export interface RisultatoTranche {
  /** Gli importi delle tranche, al centesimo. Vuoto se c'è un errore nei controlli. */
  importi: number[];
  controlli: ControlloRenovation[];
}

/**
 * Divide un importo in tranche secondo le percentuali. Ogni tranche è arrotondata al centesimo,
 * l'ultima prende il resto: la somma torna esatta al centesimo.
 */
export function tranche(importo: number | null, percentuali: readonly number[]): RisultatoTranche {
  const controlli: ControlloRenovation[] = [];
  const totale = controllaImporto(
    importo,
    {
      mancante: "Manca l'importo da dividere in tranche.",
      nonValido: "L'importo da dividere in tranche non è valido: deve essere un numero non negativo.",
    },
    controlli,
  );
  const quote: unknown = percentuali;
  if (!Array.isArray(quote) || quote.length === 0) {
    controlli.push(errore("dati_mancanti", "Mancano le percentuali delle tranche."));
    return { importi: [], controlli };
  }
  const elenco = quote as unknown[];
  if (elenco.some((quota) => numeroValido(quota) === null || (quota as number) < 0 || (quota as number) > 1)) {
    controlli.push(errore("dati_non_validi", "Le percentuali delle tranche devono essere numeri tra 0% e 100% (frazioni: 0.3 = 30%)."));
    return { importi: [], controlli };
  }
  const valide = elenco as number[];
  const somma = valide.reduce((parziale, quota) => parziale + quota, 0);
  if (somma > 1 + 1e-9) {
    // Oltre il 100% l'ultima tranche verrebbe negativa: meglio fermarsi e dirlo.
    controlli.push(errore("dati_non_validi", "Le percentuali delle tranche superano il 100%."));
    return { importi: [], controlli };
  }
  if (totale === null) return { importi: [], controlli };
  if (Math.abs(somma - 1) > 1e-9) {
    controlli.push(
      avviso("tranche_non_a_cento", "Le percentuali delle tranche non sommano a 100%: l'ultima tranche prende il resto."),
    );
  }
  const totaleCentesimi = inCentesimi(totale);
  const importi: number[] = [];
  let assegnati = 0;
  valide.forEach((quota, indice) => {
    const ultima = indice === valide.length - 1;
    const parte = ultima ? totaleCentesimi - assegnati : inCentesimi(totale * quota);
    importi.push(daCentesimi(parte));
    assegnati += parte;
  });
  return { importi, controlli };
}

export interface TotaliConIva {
  etichettaFiscale: EtichettaStimaFiscale;
  /** Null se l'imponibile o l'aliquota non sono validi (lo dicono i controlli). */
  imponibile: number | null;
  aliquota: number | null;
  iva: number | null;
  totale: number | null;
  controlli: ControlloRenovation[];
}

/**
 * Imponibile, IVA e totale, al centesimo. Un imponibile negativo (nota di credito) dà IVA e totale
 * negativi; l'aliquota va tra 0% e 100%.
 */
export function totaliConIva(imponibile: number | null, aliquotaIva: number | null): TotaliConIva {
  const controlli: ControlloRenovation[] = [];
  const statoImponibile = statoNumero(imponibile);
  if (statoImponibile === "mancante") controlli.push(errore("dati_mancanti", "Manca l'imponibile."));
  else if (statoImponibile === "non_valido") controlli.push(errore("dati_non_validi", "L'imponibile non è un numero valido."));
  const aliquota = numeroValido(aliquotaIva);
  if (aliquota === null || aliquota < 0 || aliquota > 1) {
    controlli.push(errore("dati_non_validi", "L'aliquota IVA deve essere una percentuale tra 0% e 100% (frazione: 0.22 = 22%)."));
  }
  if (statoImponibile !== "valido" || aliquota === null || aliquota < 0 || aliquota > 1) {
    return { etichettaFiscale: ETICHETTA_STIMA_FISCALE, imponibile: null, aliquota: null, iva: null, totale: null, controlli };
  }
  const base = centesimi(imponibile as number);
  const iva = centesimi(base * aliquota);
  return { etichettaFiscale: ETICHETTA_STIMA_FISCALE, imponibile: base, aliquota, iva, totale: centesimi(base + iva), controlli };
}

// ── Programma investitori e partner ─────────────────────────────────────────────────────────────

/**
 * Compenso del programma investitori: percentuale del prezzo di vendita finale, al centesimo.
 * Null se il prezzo non è un numero non negativo o se la percentuale nei parametri non è valida.
 */
export function feeProgrammaInvestitori(prezzoVenditaFinale: number | null, parametri: ParametriRenovation): number | null {
  const prezzo = numeroValido(prezzoVenditaFinale);
  const percentuale = numeroValido(campo(parametri, "programmaInvestitori"));
  if (prezzo === null || prezzo < 0 || percentuale === null || percentuale < 0 || percentuale > 1) return null;
  return centesimi(prezzo * percentuale);
}

/**
 * Vero se la data della fee cade nei `mesi` mesi dalla segnalazione, giorno corrispondente compreso
 * (come si contano i termini a mesi: dal 15 marzo, dodici mesi arrivano al 15 marzo dell'anno dopo).
 * Con date non valide o mesi che non sono un intero non negativo è falso.
 */
export function rientraNeiMesi(dataSegnalazione: DataIso, dataFee: DataIso, mesi: number): boolean {
  if (!eDataIso(dataSegnalazione) || !eDataIso(dataFee)) return false;
  if (!Number.isInteger(mesi) || mesi < 0) return false;
  if (confrontaDate(dataFee, dataSegnalazione) < 0) return false;
  return confrontaDate(dataFee, aggiungiMesi(dataSegnalazione, mesi)) <= 0;
}

export interface CompensoPartner {
  rientra: boolean;
  /** Ultimo giorno utile per una fee che dà diritto al compenso. */
  scadenza: DataIso | null;
  /** Il compenso al centesimo; zero se non rientra o se c'è un errore nei controlli. */
  compenso: number;
  controlli: ControlloRenovation[];
}

function controllaData(nome: string, data: unknown, controlli: ControlloRenovation[]): data is DataIso {
  if (eDataIso(data)) return true;
  if (data === null || data === undefined || data === "") controlli.push(errore("dati_mancanti", `Manca la data ${nome}.`));
  else controlli.push(errore("dati_non_validi", `La data ${nome} non è una data AAAA-MM-GG valida.`));
  return false;
}

/** Compenso del partner che ha segnalato il cliente: percentuale della nostra fee, se rientra nei mesi. */
export function compensoPartner(
  dati: { feeNostra: number; dataSegnalazione: DataIso; dataFee: DataIso },
  parametri: ParametriRenovation,
): CompensoPartner {
  const controlli: ControlloRenovation[] = [];
  const problemi = controllaPartner(campo(parametri, "partner"));
  controlli.push(...problemi);
  // I dati si leggono senza fidarsi della forma: senza dati mancano le date e la fee, con i loro errori.
  const dataSegnalazione = campo(dati, "dataSegnalazione");
  const dataFee = campo(dati, "dataFee");
  const segnalazione = controllaData("della segnalazione", dataSegnalazione, controlli) ? dataSegnalazione : null;
  const arrivoFee = controllaData("della fee", dataFee, controlli) ? dataFee : null;
  const fee = controllaImporto(
    campo(dati, "feeNostra"),
    { mancante: "Manca la nostra fee.", nonValido: "La nostra fee non è valida: deve essere un numero non negativo." },
    controlli,
  );
  if (problemi.length > 0) return { rientra: false, scadenza: null, compenso: 0, controlli };

  const { percentuale, mesi } = parametri.partner;
  const scadenza = segnalazione === null ? null : aggiungiMesi(segnalazione, mesi);
  const rientra = segnalazione !== null && arrivoFee !== null && rientraNeiMesi(segnalazione, arrivoFee, mesi);
  return { rientra, scadenza, compenso: rientra && fee !== null ? centesimi(fee * percentuale) : 0, controlli };
}
