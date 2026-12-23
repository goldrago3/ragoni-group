// Nomi, toni e frasi del modulo conti, per le pagine (server) e per i moduli nel browser.
// Stanno qui perché azioni.ts è un file "use server" ed esporta solo funzioni asincrone; dal
// modulo del server si importano solo tipi (spariscono nella compilazione), mai codice.
import type { Esito } from "@/conti";
import type { EsitoBene, TipoCalcolo } from "@/server/moduli/conti";
import type { Tono } from "@/ui";

export const NOMI_TIPI: Record<TipoCalcolo, string> = {
  preventivo: "Preventivo",
  definitivo: "Definitivo",
  veloce: "Max veloce",
};

/** «Preventivo v3»: come si chiama una versione di un calcolo. */
export function nomeCalcolo(tipo: TipoCalcolo, versione: number): string {
  return `${NOMI_TIPI[tipo]} v${versione}`;
}

export const ESITI = ["in_target", "borderline", "sotto_target", "incompleto"] as const satisfies readonly Esito[];

/** Le parole del foglio (PASSA, BORDERLINE, SOTTO TARGET), senza maiuscole. */
export const NOMI_ESITI: Record<Esito, string> = {
  in_target: "Passa",
  borderline: "Borderline",
  sotto_target: "Sotto target",
  incompleto: "Incompleto",
};

export const TONI_ESITI: Record<Esito, Tono> = {
  in_target: "positivo",
  borderline: "attenzione",
  sotto_target: "negativo",
  incompleto: "spento",
};

/** Che cosa vuol dire ogni esito (D-066: decide il ROI dello scenario target). */
export const SPIEGAZIONI_ESITI: Record<Esito, string> = {
  in_target: "Il ROI del target arriva alla soglia dell'offerta max.",
  borderline: "Il ROI del target sta tra la soglia del prezzo limite e quella dell'offerta max.",
  sotto_target: "Il ROI del target resta sotto la soglia del prezzo limite.",
  incompleto: "Mancano dati o parametri: l'esito non si può dire.",
};

export type FonteMax = "veloce" | "calcolo" | "manuale";

/** Da dove vengono offerta max e prezzo limite di un immobile. */
export const NOMI_FONTI: Record<FonteMax, string> = {
  veloce: "dal max veloce",
  calcolo: "dal Calcolo ROI",
  manuale: "scritti a mano",
};

/**
 * La regola di offerta max e prezzo limite dell'immobile, la stessa del server (salvaRoi,
 * salvaMaxVeloce e riallineaBene in src/server/moduli/conti.ts): un Calcolo ROI li aggiorna se non
 * sono scritti a mano, un max veloce solo se sono vuoti o vengono già da un max veloce.
 */
export const REGOLA_MAX_IMMOBILE =
  "Offerta max e prezzo limite dell'immobile vengono dall'ultimo Calcolo ROI con un'offerta, altrimenti dall'ultimo max veloce; quelli scritti a mano restano.";

/**
 * Il parametro dell'indirizzo per il filtro sull'esito. Non «esito»: quello è dei messaggi dopo le
 * azioni (MessaggioFlash lo legge e il browser lo toglie dall'indirizzo).
 */
export const PARAMETRO_ESITO_FILTRO = "giudizio";

/** Che cosa è successo a offerta max e prezzo limite dell'immobile dopo un salvataggio. */
export function testoEsitoBene(esito: EsitoBene, codice: string): string {
  switch (esito) {
    case "aggiornato":
      return `Offerta max e prezzo limite di ${codice} aggiornati.`;
    case "manuale":
      return `Offerta max e prezzo limite di ${codice} sono scritti a mano: restano com'erano.`;
    case "fonte_diversa":
      return `Offerta max e prezzo limite di ${codice} vengono da un Calcolo ROI o sono scritti a mano: il max veloce non li cambia.`;
    case "senza_offerta":
      return `Il calcolo non dà un'offerta max: offerta max e prezzo limite di ${codice} restano com'erano.`;
  }
}
