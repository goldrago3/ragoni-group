// Ragoni Renovation: il listino dei servizi.
// Call gratuita; advisory preliminare e pacchetto preventivi e computo (scalati dalla fee se il cliente
// firma); project management a scaglioni progressivi marginali sul budget lavori approvato, con un
// minimo, pagato in tranche; programma investitori; compenso dei partner che segnalano.
import { avviso, errore } from "./controlli";
import { aggiungiMesi, confrontaDate, eDataIso } from "./date";
import { centesimi, daCentesimi, inCentesimi, numeroValido } from "./numeri";
import type { ParametriRenovation } from "./parametri";
import { ETICHETTA_STIMA_FISCALE, type Controllo, type DataIso, type EtichettaStimaFiscale } from "./tipi";

// ── Listino ─────────────────────────────────────────────────────────────────────────────────────

export interface VoceListino {
  codice: "call" | "advisory" | "pacchetto" | "project_management" | "programma_investitori" | "partner";
  nome: string;
  /** Prezzo fisso (imponibile, IVA esclusa), oppure null se dipende dal budget o dal prezzo. */
  prezzo: number | null;
  nota: string;
}

/** Le voci del listino in vigore, per mostrarle al cliente o nel gestionale. */
export function vociListino(parametri: ParametriRenovation): VoceListino[] {
  return [
    { codice: "call", nome: "Call conoscitiva", prezzo: 0, nota: "Gratuita." },
    {
      codice: "advisory",
      nome: "Advisory preliminare",
      prezzo: parametri.advisoryPreliminare,
      nota: "Più IVA. Si scala dalla fee se il cliente firma.",
    },
    {
      codice: "pacchetto",
      nome: "Pacchetto preventivi e computo",
      prezzo: parametri.pacchettoPreventiviComputo,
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
      nota: `Percentuale della nostra fee per ${parametri.partner.mesi} mesi dalla segnalazione.`,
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
  fee: number;
}

export type CodiceControlloRenovation = "dati_mancanti" | "dati_non_validi" | "scalati_oltre_fee" | "tranche_non_a_cento";

export interface RisultatoFeeProjectManagement {
  budgetLavori: number | null;
  dettaglio: DettaglioScaglione[];
  /** Somma degli scaglioni, prima del minimo. */
  feeScaglioni: number;
  minimo: number;
  minimoApplicato: boolean;
  /** La fee imponibile (IVA esclusa), al centesimo. */
  fee: number;
  controlli: Controllo<CodiceControlloRenovation>[];
}

/**
 * Fee di project management a scaglioni progressivi marginali: ogni scaglione si applica solo alla parte
 * del budget che ci cade dentro (come l'IRPEF). Poi si applica il minimo.
 */
export function feeProjectManagement(budgetLavori: number | null, parametri: ParametriRenovation): RisultatoFeeProjectManagement {
  const budget = numeroValido(budgetLavori);
  const minimo = parametri.projectManagement.minimo;
  const controlli: Controllo<CodiceControlloRenovation>[] = [];
  if (budget === null) controlli.push(errore("dati_mancanti", "Manca il budget lavori approvato."));
  else if (budget < 0) controlli.push(errore("dati_non_validi", "Il budget lavori non può essere negativo."));
  if (budget === null || budget < 0) {
    return { budgetLavori: budget, dettaglio: [], feeScaglioni: 0, minimo, minimoApplicato: false, fee: 0, controlli };
  }

  const dettaglio: DettaglioScaglione[] = [];
  let da = 0;
  for (const scaglione of parametri.projectManagement.scaglioni) {
    const fino = scaglione.fino;
    const tetto = fino === null ? budget : Math.min(budget, fino);
    const imponibile = Math.max(0, tetto - da);
    dettaglio.push({ da, fino, aliquota: scaglione.aliquota, imponibile, fee: imponibile * scaglione.aliquota });
    if (fino === null) break;
    da = fino;
  }
  const feeScaglioni = dettaglio.reduce((somma, voce) => somma + voce.fee, 0);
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
  /** Fee dopo gli scalati, mai sotto zero. */
  feeNetta: number;
  controlli: Controllo<CodiceControlloRenovation>[];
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
  const advisoryScalato = Math.max(0, numeroValido(pagati.advisory) ?? 0);
  const pacchettoScalato = Math.max(0, numeroValido(pagati.pacchetto) ?? 0);
  const netta = fee - advisoryScalato - pacchettoScalato;
  const controlli: Controllo<CodiceControlloRenovation>[] = [];
  if (netta < 0) {
    controlli.push(avviso("scalati_oltre_fee", "Advisory e pacchetto superano la fee: la fee netta resta a zero."));
  }
  return { fee, advisoryScalato, pacchettoScalato, feeNetta: centesimi(Math.max(0, netta)), controlli };
}

// ── Tranche e IVA ───────────────────────────────────────────────────────────────────────────────

export interface RisultatoTranche {
  importi: number[];
  controlli: Controllo<CodiceControlloRenovation>[];
}

/**
 * Divide un importo in tranche secondo le percentuali. Ogni tranche è arrotondata al centesimo,
 * l'ultima prende il resto: la somma torna esatta al centesimo.
 */
export function tranche(importo: number, percentuali: readonly number[]): RisultatoTranche {
  const controlli: Controllo<CodiceControlloRenovation>[] = [];
  if (percentuali.length === 0) {
    controlli.push(errore("dati_mancanti", "Mancano le percentuali delle tranche."));
    return { importi: [], controlli };
  }
  const somma = percentuali.reduce((totale, quota) => totale + quota, 0);
  if (Math.abs(somma - 1) > 1e-9) {
    controlli.push(
      avviso("tranche_non_a_cento", "Le percentuali delle tranche non sommano a 100%: l'ultima tranche prende il resto."),
    );
  }
  const totaleCentesimi = inCentesimi(importo);
  const importi: number[] = [];
  let assegnati = 0;
  percentuali.forEach((quota, indice) => {
    const ultima = indice === percentuali.length - 1;
    const parte = ultima ? totaleCentesimi - assegnati : inCentesimi(importo * quota);
    importi.push(daCentesimi(parte));
    assegnati += parte;
  });
  return { importi, controlli };
}

export interface TotaliConIva {
  etichettaFiscale: EtichettaStimaFiscale;
  imponibile: number;
  aliquota: number;
  iva: number;
  totale: number;
}

/** Imponibile, IVA e totale, al centesimo. */
export function totaliConIva(imponibile: number, aliquotaIva: number): TotaliConIva {
  const base = centesimi(imponibile);
  const iva = centesimi(base * aliquotaIva);
  return { etichettaFiscale: ETICHETTA_STIMA_FISCALE, imponibile: base, aliquota: aliquotaIva, iva, totale: centesimi(base + iva) };
}

// ── Programma investitori e partner ─────────────────────────────────────────────────────────────

/** Compenso del programma investitori: percentuale del prezzo di vendita finale, al centesimo. */
export function feeProgrammaInvestitori(prezzoVenditaFinale: number, parametri: ParametriRenovation): number {
  return centesimi(prezzoVenditaFinale * parametri.programmaInvestitori);
}

/**
 * Vero se la data della fee cade nei `mesi` mesi dalla segnalazione, giorno corrispondente compreso
 * (come si contano i termini a mesi: dal 15 marzo, dodici mesi arrivano al 15 marzo dell'anno dopo).
 */
export function rientraNeiMesi(dataSegnalazione: DataIso, dataFee: DataIso, mesi: number): boolean {
  if (!eDataIso(dataSegnalazione) || !eDataIso(dataFee)) return false;
  if (confrontaDate(dataFee, dataSegnalazione) < 0) return false;
  return confrontaDate(dataFee, aggiungiMesi(dataSegnalazione, mesi)) <= 0;
}

export interface CompensoPartner {
  rientra: boolean;
  /** Ultimo giorno utile per una fee che dà diritto al compenso. */
  scadenza: DataIso | null;
  compenso: number;
}

/** Compenso del partner che ha segnalato il cliente: percentuale della nostra fee, se rientra nei mesi. */
export function compensoPartner(
  dati: { feeNostra: number; dataSegnalazione: DataIso; dataFee: DataIso },
  parametri: ParametriRenovation,
): CompensoPartner {
  const { percentuale, mesi } = parametri.partner;
  const scadenza = eDataIso(dati.dataSegnalazione) ? aggiungiMesi(dati.dataSegnalazione, mesi) : null;
  const rientra = rientraNeiMesi(dati.dataSegnalazione, dati.dataFee, mesi);
  return { rientra, scadenza, compenso: rientra ? centesimi(dati.feeNostra * percentuale) : 0 };
}
