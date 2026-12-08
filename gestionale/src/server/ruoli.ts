// I ruoli del gestionale e dove porta ciascuno. Funzioni pure, usate dal server e dalle prove.

export const RUOLI = ["amministratore", "socio", "collaboratore", "investitore", "cliente"] as const;
export type Ruolo = (typeof RUOLI)[number];

export const NOMI_RUOLI: Record<Ruolo, string> = {
  amministratore: "Amministratore",
  socio: "Socio",
  collaboratore: "Collaboratore",
  investitore: "Investitore",
  cliente: "Cliente Renovation",
};

export function eRuolo(valore: unknown): valore is Ruolo {
  return typeof valore === "string" && (RUOLI as readonly string[]).includes(valore);
}

/** Amministratore e soci: lavorano nel gestionale, con la seconda verifica obbligatoria. */
export function eInterno(ruolo: Ruolo): boolean {
  return ruolo === "amministratore" || ruolo === "socio";
}

/** Investitori e clienti: vedono solo l'area riservata, in italiano o in inglese. */
export function eEsterno(ruolo: Ruolo): boolean {
  return ruolo === "investitore" || ruolo === "cliente";
}

/** La pagina di partenza di ogni ruolo. */
export function casaDi(ruolo: Ruolo): string {
  if (eInterno(ruolo)) return "/";
  if (ruolo === "collaboratore") return "/cantieri";
  return "/area";
}

/** Le sole pagine dell'accesso a cui si torna dopo il codice: la password nuova la vuole già fatto. */
const RITORNI_ACCESSO = ["/accesso/nuova-password/scegli"];

/**
 * Dove tornare dopo l'accesso: solo un percorso interno al gestionale. Tutto il resto
 * (indirizzi di altri siti, «//altro.sito», percorsi dell'accesso stesso) porta al ripiego.
 */
export function destinazioneSicura(da: string | null | undefined, ripiego: string): string {
  if (da && RITORNI_ACCESSO.includes(da)) return da;
  if (!da || da.length > 300) return ripiego;
  if (!da.startsWith("/") || da.startsWith("//") || da.startsWith("/\\")) return ripiego;
  // (caratteri di controllo cercati apposta)
  if (/[\u0000-\u001f\\]/.test(da)) return ripiego;
  if (da === "/accesso" || da.startsWith("/accesso/") || da.startsWith("/api/")) return ripiego;
  return da;
}
