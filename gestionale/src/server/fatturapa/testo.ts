// I testi della fattura: lo schema ammette solo il latino di base (ASCII) e, in alcuni campi, il
// latino-1 (lettere accentate). I caratteri tipografici più comuni, che arrivano da Word o dal
// telefono (apostrofo curvo, trattino lungo, euro), si sostituiscono da soli con un avviso;
// gli altri sono un errore.

import type { Segnalazione } from "./tipi";

/** Raccoglie errori e avvisi mentre si controlla la fattura. */
export class Segnalazioni {
  readonly errori: Segnalazione[] = [];
  readonly avvisi: Segnalazione[] = [];

  errore(campo: string, messaggio: string): void {
    this.errori.push({ campo, messaggio });
  }

  avviso(campo: string, messaggio: string): void {
    this.avvisi.push({ campo, messaggio });
  }
}

/** "latino": latino di base e latino-1 (à, è, ç...). "base": solo latino di base, senza accenti. */
export type Alfabeto = "latino" | "base";

const SOSTITUZIONI: Record<string, string> = {
  "‘": "'", "’": "'", "‚": "'", "‛": "'", "′": "'",
  "“": '"', "”": '"', "„": '"', "‟": '"', "″": '"',
  "‒": "-", "–": "-", "—": "-", "―": "-", "−": "-", "•": "-",
  "…": "...",
  "€": "EUR",
  " ": " ", " ": " ", " ": " ", " ": " ", " ": " ", " ": " ",
  " ": " ", " ": " ", " ": " ", " ": " ", " ": " ", "　": " ",
  // Caratteri invisibili: spariscono.
  "​": "", "‌": "", "‍": "", "⁠": "", "﻿": "",
};

/** Il carattere è ammesso dall'alfabeto? Niente caratteri di controllo. */
function ammesso(codice: number, alfabeto: Alfabeto): boolean {
  if (codice >= 0x20 && codice <= 0x7e) return true;
  return alfabeto === "latino" && codice >= 0xa0 && codice <= 0xff;
}

/** Prima lettera maiuscola, per le etichette a inizio frase. */
export function maiuscola(testo: string): string {
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

export interface RegolaTesto {
  /** Il campo nel modello, es. "righe[0].descrizione". */
  campo: string;
  /** Come si chiama il campo nei messaggi, es. "la descrizione della riga 1": al singolare («ha 81 caratteri»). */
  etichetta: string;
  massimo: number;
  minimo?: number;
  alfabeto?: Alfabeto;
  obbligatorio?: boolean;
}

/**
 * Pulisce un testo per la fattura: a capo e tabulazioni diventano spazi, i caratteri tipografici
 * comuni si sostituiscono, poi si controllano caratteri e lunghezza. Restituisce undefined se il
 * testo manca o ha errori (già segnalati).
 */
export function pulisciTesto(valore: unknown, regola: RegolaTesto, segnalazioni: Segnalazioni): string | undefined {
  const { campo, etichetta, massimo, minimo = 1, alfabeto = "latino", obbligatorio = false } = regola;
  if (valore === undefined || valore === null || (typeof valore === "string" && valore.trim() === "")) {
    if (obbligatorio) segnalazioni.errore(campo, `Manca ${etichetta}.`);
    return undefined;
  }
  if (typeof valore !== "string") {
    segnalazioni.errore(campo, `${maiuscola(etichetta)} deve essere un testo.`);
    return undefined;
  }

  const sostituiti = new Map<string, string>();
  const nonAmmessi = new Set<string>();
  let pulito = "";
  // NFC: le lettere accentate scritte come lettera più accento (testi copiati da Mac o da PDF)
  // tornano un carattere solo, quello del latino-1.
  for (const carattere of valore.normalize("NFC").replace(/[\t\r\n]+/g, " ")) {
    let nuovo = SOSTITUZIONI[carattere] ?? carattere;
    // Lo spazio indivisibile è latino-1, ma non latino di base.
    if (alfabeto === "base" && nuovo === " ") nuovo = " ";
    if (nuovo !== carattere && nuovo !== "") sostituiti.set(carattere, nuovo);
    for (const parte of nuovo) {
      if (ammesso(parte.codePointAt(0) ?? 0, alfabeto)) pulito += parte;
      else nonAmmessi.add(parte);
    }
  }
  pulito = pulito.trim();

  if (nonAmmessi.size > 0) {
    const elenco = [...nonAmmessi].map((carattere) => `«${descriviCarattere(carattere)}»`).join(", ");
    const cosa =
      alfabeto === "base"
        ? "solo lettere senza accenti, cifre e simboli semplici"
        : "solo lettere latine (anche accentate), cifre e i simboli più comuni";
    segnalazioni.errore(campo, `${maiuscola(etichetta)} contiene caratteri non ammessi (${elenco}): il formato FatturaPA accetta ${cosa}.`);
    return undefined;
  }
  if (pulito === "") {
    if (obbligatorio) segnalazioni.errore(campo, `Manca ${etichetta}.`);
    return undefined;
  }
  if (pulito.length > massimo) {
    segnalazioni.errore(campo, `${maiuscola(etichetta)} ha ${pulito.length} caratteri: il massimo è ${massimo}.`);
    return undefined;
  }
  if (pulito.length < minimo) {
    segnalazioni.errore(campo, `${maiuscola(etichetta)} ha ${pulito.length} caratteri: il minimo è ${minimo}.`);
    return undefined;
  }
  for (const [prima, dopo] of sostituiti) {
    segnalazioni.avviso(campo, `${maiuscola(etichetta)}: «${prima}» è diventato «${dopo === " " ? "spazio" : dopo}» (il formato FatturaPA non lo ammette).`);
  }
  return pulito;
}

/** Il codice di un carattere, U+0301. */
export function codiceCarattere(codice: number): string {
  return `U+${codice.toString(16).toUpperCase().padStart(4, "0")}`;
}

/**
 * I caratteri che non si vedono o non stanno da soli (controlli, accenti staccati dalla lettera,
 * spazi speciali, surrogati spaiati) si mostrano col loro codice, gli altri come sono.
 */
export function descriviCarattere(carattere: string): string {
  if (carattere === " ") return carattere;
  const codice = codiceCarattere(carattere.codePointAt(0) ?? 0);
  // Un accento che dopo la normalizzazione resta da solo non si capirebbe: lo si dice a parole.
  if (/^\p{M}$/u.test(carattere)) return `${codice}, un accento staccato dalla lettera`;
  if (/^[\p{C}\p{Z}]$/u.test(carattere)) return codice;
  return carattere;
}

/** Un valore lungo, accorciato per i messaggi (al massimo 60 caratteri). */
export function accorcia(valore: string): string {
  // Si guarda solo l'inizio: 122 unità UTF-16 contengono almeno 61 caratteri, se ce ne sono di più.
  const caratteri = [...valore.slice(0, 122)];
  return caratteri.length > 60 ? `${caratteri.slice(0, 57).join("")}...` : valore;
}

/** Il carattere può stare in un documento XML 1.0? */
export function carattereXmlAmmesso(codice: number): boolean {
  return (
    codice === 0x09 ||
    codice === 0x0a ||
    codice === 0x0d ||
    (codice >= 0x20 && codice <= 0xd7ff) ||
    (codice >= 0xe000 && codice <= 0xfffd) ||
    (codice >= 0x10000 && codice <= 0x10ffff)
  );
}

/**
 * La posizione del primo carattere che in un XML non può stare (controlli, U+FFFE, U+FFFF,
 * surrogati spaiati), o -1. Un surrogato spaiato non si può nemmeno scrivere in UTF-8.
 */
export function primoCarattereNonXml(testo: string): number {
  for (let i = 0; i < testo.length; i++) {
    const codice = testo.charCodeAt(i);
    if (codice >= 0xd800 && codice <= 0xdbff) {
      const seguente = testo.charCodeAt(i + 1);
      if (seguente >= 0xdc00 && seguente <= 0xdfff) i++;
      else return i;
    } else if (!carattereXmlAmmesso(codice)) {
      return i;
    }
  }
  return -1;
}

/** Il motivo, per i messaggi, per cui il carattere alla posizione data non può stare in un XML. */
export function motivoCarattereNonXml(testo: string, posizione: number): string {
  const codice = testo.charCodeAt(posizione);
  if (codice < 0x20) return `c'è un carattere di controllo non ammesso (${codiceCarattere(codice)})`;
  // Surrogati spaiati, U+FFFE e U+FFFF: non sono caratteri veri.
  return `c'è un carattere non valido (${codiceCarattere(codice)})`;
}

/** Il numero di riga (da 1) di una posizione nel testo. */
export function rigaDi(testo: string, posizione: number): number {
  let riga = 1;
  for (let i = 0; i < posizione && i < testo.length; i++) if (testo.charCodeAt(i) === 10) riga++;
  return riga;
}

/** Le cinque entità predefinite di XML. */
export function escapeXml(testo: string): string {
  return testo.replace(/[&<>"']/g, (carattere) => {
    switch (carattere) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&apos;";
    }
  });
}

/** Divide un testo lungo in pezzi di al massimo `lunghezza` caratteri, se possibile tra le parole. */
export function dividiTesto(testo: string, lunghezza: number): string[] {
  const pezzi: string[] = [];
  let resto = testo;
  while (resto.length > lunghezza) {
    let taglio = resto.lastIndexOf(" ", lunghezza);
    if (taglio < lunghezza / 2) taglio = lunghezza;
    pezzi.push(resto.slice(0, taglio).trim());
    resto = resto.slice(taglio).trim();
  }
  if (resto) pezzi.push(resto);
  return pezzi;
}
