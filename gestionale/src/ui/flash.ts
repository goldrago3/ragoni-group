// Messaggi «flash»: la conferma o l'errore che compare una volta sola dopo un salvataggio.
// Due strade, entrambe disegnate dal server:
// - parametro nell'indirizzo: redirect("/mercato?esito=salvato") e la pagina traduce il codice
//   con un dizionario di messaggi (vedi MessaggioFlash in ui/server.tsx);
// - cookie «flash», scritto da una Server Function con scriviFlash() prima del redirect, quando il
//   testo dipende dai dati («Offerta su ML-031 salvata»).
// Il cookie dura un minuto e lo cancella il browser appena il messaggio è comparso: non contiene
// niente di riservato, per questo non è httpOnly.
// Questo file non importa next/headers: si può usare anche dai componenti client.
import type { TipoAvviso } from "./avvisi";

export const COOKIE_FLASH = "flash";
export const PARAMETRO_ESITO = "esito";

export interface Flash {
  tipo: TipoAvviso;
  /** La frase principale: «Immobile salvato». */
  testo: string;
  /** Una seconda riga facoltativa: che cosa succede adesso. */
  dettaglio?: string;
}

const TIPI: readonly TipoAvviso[] = ["info", "successo", "attenzione", "errore"];

/** Opzioni del cookie: breve, su tutto il sito, mandato solo dalle pagine nostre. */
export const OPZIONI_COOKIE_FLASH = {
  path: "/",
  maxAge: 60,
  sameSite: "lax",
  httpOnly: false,
  secure: process.env.NODE_ENV === "production",
} as const;

export function codificaFlash(flash: Flash): string {
  return JSON.stringify(flash);
}

/** Legge il cookie; qualunque cosa non torni (testo vecchio, manomesso, troppo lungo) è null. */
export function decodificaFlash(valore: string | null | undefined): Flash | null {
  if (!valore || valore.length > 1000) return null;
  try {
    const dati: unknown = JSON.parse(valore);
    if (typeof dati !== "object" || dati === null) return null;
    const { tipo, testo, dettaglio } = dati as Record<string, unknown>;
    if (typeof tipo !== "string" || !TIPI.includes(tipo as TipoAvviso)) return null;
    if (typeof testo !== "string" || testo.trim() === "") return null;
    return {
      tipo: tipo as TipoAvviso,
      testo,
      ...(typeof dettaglio === "string" && dettaglio !== "" ? { dettaglio } : {}),
    };
  } catch {
    return null;
  }
}
