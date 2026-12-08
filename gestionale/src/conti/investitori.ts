// Investitori: piano di un prestito a rendimento fisso e rendimento di una posizione.
import { errore } from "./controlli";
import { aggiungiMesi, eDataIso } from "./date";
import { annualizza } from "./formule";
import { daCentesimi, dividi, inCentesimi, numeroValido } from "./numeri";
import type { Controllo, DataIso } from "./tipi";

// ── Piano del prestito ──────────────────────────────────────────────────────────────────────────

export const PERIODICITA_INTERESSI = ["scadenza", "trimestrale", "semestrale", "annuale"] as const;
export type PeriodicitaInteressi = (typeof PERIODICITA_INTERESSI)[number];

const MESI_DEL_PERIODO: Record<Exclude<PeriodicitaInteressi, "scadenza">, number> = {
  trimestrale: 3,
  semestrale: 6,
  annuale: 12,
};

export interface InputPianoPrestito {
  capitale: number;
  /** Tasso annuo, interesse semplice (frazione). */
  tassoAnnuo: number;
  dataInizio: DataIso;
  /** Durata in mesi interi. */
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

export type CodiceControlloInvestitori = "dati_mancanti" | "dati_non_validi";

export interface PianoPrestito {
  righe: RigaPiano[];
  dataScadenza: DataIso | null;
  totaleInteressi: number;
  totaleCapitale: number;
  totale: number;
  controlli: Controllo<CodiceControlloInvestitori>[];
}

/**
 * Il piano di un prestito a rendimento fisso: righe con data, quota interessi e quota capitale.
 * Interessi = capitale × tasso × mesi / 12 per ogni periodo, al centesimo; l'ultima riga prende il
 * resto, così la somma è esattamente l'interesse dell'intera durata. Le date dei periodi si contano
 * dall'inizio (inizio + 3, + 6, … mesi), così un inizio a fine mese non scivola.
 */
export function pianoPrestito(input: InputPianoPrestito): PianoPrestito {
  const controlli: Controllo<CodiceControlloInvestitori>[] = [];
  const capitale = numeroValido(input.capitale);
  const tasso = numeroValido(input.tassoAnnuo);
  const mesi = numeroValido(input.mesi);
  if (capitale === null || capitale < 0) controlli.push(errore("dati_non_validi", "Il capitale deve essere un importo non negativo."));
  if (tasso === null || tasso < 0) controlli.push(errore("dati_non_validi", "Il tasso deve essere un numero non negativo."));
  if (mesi === null || !Number.isInteger(mesi) || mesi <= 0) {
    controlli.push(errore("dati_non_validi", "La durata deve essere un numero intero di mesi, maggiore di zero."));
  }
  if (!eDataIso(input.dataInizio)) controlli.push(errore("dati_mancanti", "Manca la data di inizio (AAAA-MM-GG)."));
  if (!PERIODICITA_INTERESSI.includes(input.interessi)) {
    controlli.push(errore("dati_non_validi", `Periodicità degli interessi sconosciuta: «${String(input.interessi)}».`));
  }
  if (controlli.length > 0 || capitale === null || tasso === null || mesi === null) {
    return { righe: [], dataScadenza: null, totaleInteressi: 0, totaleCapitale: 0, totale: 0, controlli };
  }

  const periodo = input.interessi === "scadenza" ? mesi : MESI_DEL_PERIODO[input.interessi];
  const capitaleCentesimi = inCentesimi(capitale);
  const totaleInteressi = inCentesimi((capitale * tasso * mesi) / 12);

  const righe: RigaPiano[] = [];
  let interessiAssegnati = 0;
  for (let inizio = 0; inizio < mesi; inizio += periodo) {
    const fine = Math.min(inizio + periodo, mesi);
    const mesiRiga = fine - inizio;
    const ultima = fine === mesi;
    const interessi = ultima ? totaleInteressi - interessiAssegnati : inCentesimi((capitale * tasso * mesiRiga) / 12);
    interessiAssegnati += interessi;
    const quotaCapitale = ultima ? capitaleCentesimi : 0;
    righe.push({
      numero: righe.length + 1,
      data: aggiungiMesi(input.dataInizio, fine),
      mesi: mesiRiga,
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
      compensoGestione: { tipo: "percentuale" | "importo"; valore: number } | null;
      mesi: number;
    };

export interface RendimentoPosizione {
  /** Quanto guadagna (negativo se perde). */
  guadagno: number;
  /** Guadagno / capitale. */
  rendimento: number | null;
  /** Rendimento annuo composto, come il ROE: (1 + r)^(12 / mesi) - 1. */
  rendimentoAnnuo: number | null;
  /** Rendimento annuo semplice: r × 12 / mesi (per un prestito fisso è il tasso). */
  tassoAnnuoSemplice: number | null;
}

/** Il rendimento da quanto si è messo e quanto si è ricevuto (es. dalla ripartizione a consuntivo). */
export function rendimentoDaImporti(capitale: number, ricevuto: number, mesi: number | null): RendimentoPosizione {
  const guadagno = ricevuto - capitale;
  const rendimento = capitale > 0 ? dividi(guadagno, capitale) : null;
  const mesiValidi = mesi !== null && mesi > 0 ? mesi : null;
  return {
    guadagno,
    rendimento,
    rendimentoAnnuo: annualizza(rendimento, mesiValidi),
    tassoAnnuoSemplice: rendimento === null || mesiValidi === null ? null : (rendimento * 12) / mesiValidi,
  };
}

/**
 * Il rendimento atteso di una posizione:
 * - prestito fisso: interesse semplice, capitale × tasso × mesi / 12;
 * - quota dell'utile o socio: utile × quota (con una perdita, la quota della perdita: la ripartizione
 *   vera di una perdita va pro quota del capitale, vedi ripartisciOperazione);
 * - per conto dell'investitore: la sua quota dell'utile meno il nostro compenso di gestione
 *   (percentuale sull'utile o importo fisso, mai oltre l'utile).
 */
export function rendimentoPosizione(posizione: PosizioneInvestitore): RendimentoPosizione {
  const { capitale, mesi } = posizione;
  switch (posizione.formula) {
    case "prestito_fisso": {
      const interessi = (capitale * posizione.tassoAnnuo * mesi) / 12;
      return rendimentoDaImporti(capitale, capitale + interessi, mesi);
    }
    case "quota_utile":
    case "socio":
      return rendimentoDaImporti(capitale, capitale + posizione.utileOperazione * posizione.quota, mesi);
    case "conto_investitore": {
      const quotaUtile = posizione.utileOperazione * (posizione.quota ?? 1);
      const compenso = posizione.compensoGestione;
      let trattenuto = 0;
      if (compenso !== null && quotaUtile > 0) {
        trattenuto = compenso.tipo === "percentuale" ? quotaUtile * compenso.valore : Math.min(compenso.valore, quotaUtile);
      }
      return rendimentoDaImporti(capitale, capitale + quotaUtile - trattenuto, mesi);
    }
  }
}
