// I cinque toni del gestionale: dicono come sta un valore o uno stato.
// Il colore non viaggia mai da solo: ogni tono ha un segno di forma diversa (vedi Segno in icone.tsx)
// e una parola, visibile o per i lettori di schermo.
//
//   neutro     quadrato nero       lavoro in corso, nessun giudizio (Nuovo, Da chiamare)
//   positivo   cerchio verde       in target, reggono, chiuso bene (Acquistato, Pagata)
//   attenzione rombo ambra         borderline, da guardare presto (In scadenza)
//   negativo   triangolo rosso     sotto target, errore, scaduto (Scaduta, Scartata da SDI)
//   spento     cerchio vuoto       non disponibile, chiuso senza esito (Archiviato, Deserta)

import type { Lingua } from "@/lib/formato";

export const TONI = ["neutro", "positivo", "attenzione", "negativo", "spento"] as const;
export type Tono = (typeof TONI)[number];

/** La parola di ogni tono, per chi non vede il colore. */
export const PAROLE_TONO: Record<Tono, string> = {
  neutro: "",
  positivo: "in target",
  attenzione: "borderline",
  negativo: "fuori target",
  spento: "non disponibile",
};

const PAROLE_TONO_EN: Record<Tono, string> = {
  neutro: "",
  positivo: "on target",
  attenzione: "borderline",
  negativo: "off target",
  spento: "not available",
};

/** La parola del tono nella lingua della pagina: l'area riservata è anche in inglese. */
export function parolaTono(tono: Tono, lingua: Lingua = "it"): string {
  return lingua === "en" ? PAROLE_TONO_EN[tono] : PAROLE_TONO[tono];
}

/**
 * Due soglie per giudicare un numero.
 * - Prezzi: `{ obiettivo: prezzoMax, limite: prezzoLimite, meglio: "basso" }`.
 * - ROI e margini: `{ obiettivo: roiObiettivo, limite: roiMinimo, meglio: "alto" }`.
 */
export interface Soglie {
  /** Il valore che vogliamo: il prezzo max, il ROI obiettivo. */
  obiettivo: number;
  /** Il valore oltre il quale non regge più: il prezzo limite, il ROI minimo. */
  limite: number;
  /** "basso" = più basso è meglio (prezzi, costi); "alto" = più alto è meglio (ROI, margini). */
  meglio: "basso" | "alto";
}

/**
 * Il tono di un numero rispetto alle soglie: positivo entro l'obiettivo, attenzione tra obiettivo
 * e limite, negativo oltre il limite. Senza valore è «spento»; senza soglie è «neutro».
 */
export function tonoDaSoglie(valore: number | null | undefined, soglie: Soglie | null | undefined): Tono {
  if (typeof valore !== "number" || !Number.isFinite(valore)) return "spento";
  if (!soglie) return "neutro";
  if (soglie.meglio === "basso") {
    if (valore <= soglie.obiettivo) return "positivo";
    if (valore <= soglie.limite) return "attenzione";
    return "negativo";
  }
  if (valore >= soglie.obiettivo) return "positivo";
  if (valore >= soglie.limite) return "attenzione";
  return "negativo";
}

/**
 * Il tono di una scadenza dai giorni che mancano (negativi = già scaduta):
 * negativo se scaduta, attenzione entro il preavviso, neutro più in là.
 */
export function tonoScadenza(giorni: number | null | undefined, preavviso = 7): Tono {
  if (typeof giorni !== "number" || !Number.isFinite(giorni)) return "spento";
  if (giorni < 0) return "negativo";
  if (giorni <= preavviso) return "attenzione";
  return "neutro";
}
