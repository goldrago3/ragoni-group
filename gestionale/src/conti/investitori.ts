// Investitori: piano di un prestito a rendimento fisso e rendimento di una posizione.
// I dati arrivano dal gestionale (anche come JSON dal database): un numero che manca, che non è un
// numero o che è fuori misura dà un errore nei controlli e un risultato vuoto, mai un'eccezione.
import { TASSO_ANNUO_MASSIMO, eOggetto, errore } from "./controlli";
import { aggiungiMesi, eDataIso } from "./date";
import { annualizza } from "./formule";
import { daCentesimi, dividi, inCentesimi, numeroValido, statoNumero } from "./numeri";
import type { Controllo, DataIso } from "./tipi";

export type CodiceControlloInvestitori = "dati_mancanti" | "dati_non_validi";
type ControlloInvestitori = Controllo<CodiceControlloInvestitori>;

/**
 * Un numero obbligatorio: se manca o non è un numero aggiunge l'errore giusto e dà null.
 * `valido` dice se il numero va bene (es. non negativo); se no, errore con `messaggioNonValido`.
 */
function leggiNumero(
  valore: unknown,
  messaggi: { mancante: string; nonValido: string },
  valido: (numero: number) => boolean,
  controlli: ControlloInvestitori[],
): number | null {
  const stato = statoNumero(valore);
  if (stato === "mancante") {
    controlli.push(errore("dati_mancanti", messaggi.mancante));
    return null;
  }
  if (stato === "non_valido" || !valido(valore as number)) {
    controlli.push(errore("dati_non_validi", messaggi.nonValido));
    return null;
  }
  return valore as number;
}

const nonNegativo = (numero: number): boolean => numero >= 0;
const frazione = (numero: number): boolean => numero >= 0 && numero <= 1;
const tassoBuono = (numero: number): boolean => numero >= 0 && numero <= TASSO_ANNUO_MASSIMO;

const MESSAGGIO_TASSO =
  "Il tasso annuo deve essere tra 0% e 100%, scritto come frazione (0.08 = 8%): oltre il 100% l'anno è quasi sempre un errore di battitura.";

// ── Piano del prestito ──────────────────────────────────────────────────────────────────────────

export const PERIODICITA_INTERESSI = ["scadenza", "trimestrale", "semestrale", "annuale"] as const;
export type PeriodicitaInteressi = (typeof PERIODICITA_INTERESSI)[number];

const MESI_DEL_PERIODO: Record<Exclude<PeriodicitaInteressi, "scadenza">, number> = {
  trimestrale: 3,
  semestrale: 6,
  annuale: 12,
};

/**
 * Durata massima di un prestito: 50 anni. Oltre è un errore di battitura (giorni invece di mesi) e il
 * piano avrebbe migliaia di righe.
 */
export const MESI_MASSIMI_PRESTITO = 600;

export interface InputPianoPrestito {
  capitale: number;
  /** Tasso annuo, interesse semplice (frazione, al massimo 1 = 100%). */
  tassoAnnuo: number;
  dataInizio: DataIso;
  /** Durata in mesi interi (da 1 a 600). */
  mesi: number;
  /** Interessi alla scadenza oppure periodici. Il capitale si rende sempre alla scadenza. */
  interessi: PeriodicitaInteressi;
}

export interface RigaPiano {
  numero: number;
  data: DataIso;
  /** Mesi di interesse coperti dalla riga (l'ultima può essere più corta). */
  mesi: number;
  quotaInteressi: number;
  quotaCapitale: number;
  totale: number;
}

export interface PianoPrestito {
  righe: RigaPiano[];
  dataScadenza: DataIso | null;
  totaleInteressi: number;
  totaleCapitale: number;
  totale: number;
  controlli: ControlloInvestitori[];
}

/**
 * Il piano di un prestito a rendimento fisso: righe con data, quota interessi e quota capitale.
 * Interessi = capitale × tasso × mesi / 12 (interesse semplice). Si arrotondano al centesimo gli
 * interessi maturati dall'inizio a ogni scadenza, e ogni riga è la differenza tra due di questi: così
 * la somma è esattamente l'interesse dell'intera durata e nessuna riga va sotto zero, nemmeno con
 * importi piccoli e tante righe. Le date dei periodi si contano dall'inizio (inizio + 3, + 6, … mesi),
 * così un inizio a fine mese non scivola.
 */
export function pianoPrestito(input: InputPianoPrestito): PianoPrestito {
  const controlli: ControlloInvestitori[] = [];
  const capitale = leggiNumero(
    input.capitale,
    { mancante: "Manca il capitale del prestito.", nonValido: "Il capitale deve essere un importo non negativo." },
    nonNegativo,
    controlli,
  );
  const tasso = leggiNumero(input.tassoAnnuo, { mancante: "Manca il tasso annuo.", nonValido: MESSAGGIO_TASSO }, tassoBuono, controlli);
  const mesi = leggiNumero(
    input.mesi,
    {
      mancante: "Manca la durata in mesi.",
      nonValido: `La durata deve essere un numero intero di mesi, da 1 a ${MESI_MASSIMI_PRESTITO}.`,
    },
    (numero) => Number.isInteger(numero) && numero > 0 && numero <= MESI_MASSIMI_PRESTITO,
    controlli,
  );
  if (!eDataIso(input.dataInizio)) controlli.push(errore("dati_mancanti", "Manca la data di inizio (AAAA-MM-GG)."));
  if (!PERIODICITA_INTERESSI.includes(input.interessi)) {
    controlli.push(errore("dati_non_validi", `Periodicità degli interessi sconosciuta: «${String(input.interessi)}».`));
  }
  if (controlli.length > 0 || capitale === null || tasso === null || mesi === null) {
    return { righe: [], dataScadenza: null, totaleInteressi: 0, totaleCapitale: 0, totale: 0, controlli };
  }

  const periodo = input.interessi === "scadenza" ? mesi : MESI_DEL_PERIODO[input.interessi];
  const capitaleCentesimi = inCentesimi(capitale);
  const maturatiFinoA = (mese: number): number => inCentesimi((capitale * tasso * mese) / 12);
  const totaleInteressi = maturatiFinoA(mesi);

  const righe: RigaPiano[] = [];
  let interessiAssegnati = 0;
  for (let inizio = 0; inizio < mesi; inizio += periodo) {
    const fine = Math.min(inizio + periodo, mesi);
    const ultima = fine === mesi;
    // All'ultima scadenza i maturati sono il totale: la somma delle righe torna esatta.
    const interessi = maturatiFinoA(fine) - interessiAssegnati;
    interessiAssegnati += interessi;
    const quotaCapitale = ultima ? capitaleCentesimi : 0;
    righe.push({
      numero: righe.length + 1,
      data: aggiungiMesi(input.dataInizio, fine),
      mesi: fine - inizio,
      quotaInteressi: daCentesimi(interessi),
      quotaCapitale: daCentesimi(quotaCapitale),
      totale: daCentesimi(interessi + quotaCapitale),
    });
  }

  return {
    righe,
    dataScadenza: aggiungiMesi(input.dataInizio, mesi),
    totaleInteressi: daCentesimi(totaleInteressi),
    totaleCapitale: daCentesimi(capitaleCentesimi),
    totale: daCentesimi(totaleInteressi + capitaleCentesimi),
    controlli,
  };
}

// ── Rendimento di una posizione ─────────────────────────────────────────────────────────────────

/** Il compenso di gestione: una percentuale dell'utile (frazione tra 0 e 1) o un importo fisso. */
export interface CompensoGestionePosizione {
  tipo: "percentuale" | "importo";
  valore: number;
}

/** Una posizione di un investitore in un'operazione, con una delle tre formule. */
export type PosizioneInvestitore =
  | { formula: "prestito_fisso"; capitale: number; tassoAnnuo: number; mesi: number }
  | { formula: "quota_utile" | "socio"; capitale: number; quota: number; utileOperazione: number; mesi: number }
  | {
      formula: "conto_investitore";
      capitale: number;
      utileOperazione: number;
      /** Quota dell'utile dell'investitore (predefinita 1: l'operazione è tutta per lui). */
      quota?: number;
      compensoGestione: CompensoGestionePosizione | null;
      mesi: number;
    };

export interface RendimentoPosizione {
  /** Quanto guadagna (negativo se perde). Null se i dati non bastano o non sono validi: lo dicono i controlli. */
  guadagno: number | null;
  /** Guadagno / capitale. */
  rendimento: number | null;
  /** Rendimento annuo composto, come il ROE: (1 + r)^(12 / mesi) - 1. */
  rendimentoAnnuo: number | null;
  /** Rendimento annuo semplice: r × 12 / mesi (per un prestito fisso è il tasso). */
  tassoAnnuoSemplice: number | null;
  controlli: ControlloInvestitori[];
}

function rendimentoVuoto(controlli: ControlloInvestitori[]): RendimentoPosizione {
  return { guadagno: null, rendimento: null, rendimentoAnnuo: null, tassoAnnuoSemplice: null, controlli };
}

/**
 * Il rendimento da quanto si è messo e quanto si è ricevuto (es. dalla ripartizione a consuntivo).
 * Senza mesi (o con mesi non positivi) i valori annui sono null: non si possono annualizzare.
 */
export function rendimentoDaImporti(capitale: number, ricevuto: number, mesi: number | null): RendimentoPosizione {
  const controlli: ControlloInvestitori[] = [];
  const messo = leggiNumero(
    capitale,
    { mancante: "Manca il capitale messo.", nonValido: "Il capitale messo deve essere un importo non negativo." },
    nonNegativo,
    controlli,
  );
  const avuto = leggiNumero(
    ricevuto,
    { mancante: "Manca quanto si è ricevuto.", nonValido: "Quanto si è ricevuto non è un numero valido." },
    () => true,
    controlli,
  );
  if (messo === null || avuto === null) return rendimentoVuoto(controlli);
  const guadagno = avuto - messo;
  const rendimento = messo > 0 ? dividi(guadagno, messo) : null;
  const durata = numeroValido(mesi);
  const mesiValidi = durata !== null && durata > 0 ? durata : null;
  return {
    guadagno,
    rendimento,
    rendimentoAnnuo: annualizza(rendimento, mesiValidi),
    tassoAnnuoSemplice: rendimento === null || mesiValidi === null ? null : (rendimento * 12) / mesiValidi,
    controlli,
  };
}

/**
 * Il compenso di gestione trattenuto sulla quota dell'utile: percentuale (tra 0% e 100%) o importo
 * fisso (non negativo), mai sotto zero e mai oltre l'utile. Null, con un errore, se non è scritto bene.
 */
function compensoTrattenuto(compenso: unknown, quotaUtile: number, controlli: ControlloInvestitori[]): number | null {
  if (compenso === null || compenso === undefined) return 0;
  if (!eOggetto(compenso) || (compenso.tipo !== "percentuale" && compenso.tipo !== "importo")) {
    controlli.push(errore("dati_non_validi", "Il compenso di gestione deve essere una percentuale dell'utile o un importo fisso."));
    return null;
  }
  const percentuale = compenso.tipo === "percentuale";
  const valore = leggiNumero(
    compenso.valore,
    percentuale
      ? {
          mancante: "Manca la percentuale del compenso di gestione.",
          nonValido: "La percentuale del compenso di gestione deve essere tra 0% e 100% (frazione: 0.2 = 20%).",
        }
      : {
          mancante: "Manca l'importo del compenso di gestione.",
          nonValido: "L'importo del compenso di gestione deve essere un numero non negativo.",
        },
    percentuale ? frazione : nonNegativo,
    controlli,
  );
  if (valore === null) return null;
  if (quotaUtile <= 0) return 0;
  const trattenuto = percentuale ? quotaUtile * valore : valore;
  return Math.min(Math.max(0, trattenuto), quotaUtile);
}

/**
 * Il rendimento atteso di una posizione:
 * - prestito fisso: interesse semplice, capitale × tasso × mesi / 12;
 * - quota dell'utile o socio: utile × quota (con una perdita, la quota della perdita: la ripartizione
 *   vera di una perdita va pro quota del capitale, vedi ripartisciOperazione);
 * - per conto dell'investitore: la sua quota dell'utile meno il nostro compenso di gestione
 *   (percentuale sull'utile o importo fisso, mai oltre l'utile).
 * Quote e percentuali vanno tra 0 e 1, il tasso tra 0% e 100%: fuori misura è un errore, non un conto.
 */
export function rendimentoPosizione(posizione: PosizioneInvestitore): RendimentoPosizione {
  const controlli: ControlloInvestitori[] = [];
  const capitale = leggiNumero(
    posizione.capitale,
    { mancante: "Manca il capitale della posizione.", nonValido: "Il capitale della posizione deve essere un importo non negativo." },
    nonNegativo,
    controlli,
  );
  switch (posizione.formula) {
    case "prestito_fisso": {
      const tasso = leggiNumero(posizione.tassoAnnuo, { mancante: "Manca il tasso annuo.", nonValido: MESSAGGIO_TASSO }, tassoBuono, controlli);
      const mesi = leggiNumero(
        posizione.mesi,
        { mancante: "Manca la durata in mesi.", nonValido: "La durata deve essere un numero di mesi maggiore di zero." },
        (numero) => numero > 0,
        controlli,
      );
      if (capitale === null || tasso === null || mesi === null) return rendimentoVuoto(controlli);
      const interessi = (capitale * tasso * mesi) / 12;
      return conControlli(rendimentoDaImporti(capitale, capitale + interessi, mesi), controlli);
    }
    case "quota_utile":
    case "socio": {
      const quota = leggiQuota(posizione.quota, controlli);
      const utile = leggiUtile(posizione.utileOperazione, controlli);
      if (capitale === null || quota === null || utile === null) return rendimentoVuoto(controlli);
      return conControlli(rendimentoDaImporti(capitale, capitale + utile * quota, posizione.mesi), controlli);
    }
    case "conto_investitore": {
      const quota = posizione.quota === undefined ? 1 : leggiQuota(posizione.quota, controlli);
      const utile = leggiUtile(posizione.utileOperazione, controlli);
      if (capitale === null || quota === null || utile === null) return rendimentoVuoto(controlli);
      const quotaUtile = utile * quota;
      const trattenuto = compensoTrattenuto(posizione.compensoGestione, quotaUtile, controlli);
      if (trattenuto === null) return rendimentoVuoto(controlli);
      return conControlli(rendimentoDaImporti(capitale, capitale + quotaUtile - trattenuto, posizione.mesi), controlli);
    }
    default:
      controlli.push(errore("dati_non_validi", `Formula della posizione sconosciuta: «${String((posizione as { formula?: unknown }).formula)}».`));
      return rendimentoVuoto(controlli);
  }
}

function leggiQuota(valore: unknown, controlli: ControlloInvestitori[]): number | null {
  return leggiNumero(
    valore,
    { mancante: "Manca la quota dell'utile.", nonValido: "La quota dell'utile deve essere tra 0% e 100% (frazione: 0.4 = 40%)." },
    frazione,
    controlli,
  );
}

function leggiUtile(valore: unknown, controlli: ControlloInvestitori[]): number | null {
  return leggiNumero(
    valore,
    { mancante: "Manca l'utile dell'operazione.", nonValido: "L'utile dell'operazione non è un numero valido." },
    () => true,
    controlli,
  );
}

/** Mette davanti i controlli della posizione a quelli del calcolo sugli importi. */
function conControlli(risultato: RendimentoPosizione, controlli: ControlloInvestitori[]): RendimentoPosizione {
  return { ...risultato, controlli: [...controlli, ...risultato.controlli] };
}
