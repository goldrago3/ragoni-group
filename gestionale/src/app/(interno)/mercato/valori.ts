// I valori della Pipeline del mercato libero, come li scrive il database (migrazione 0006) e
// come li legge una persona, più le poche regole pure che servono alle pagine: che cosa è «in
// evidenza», come si giudica il prezzo richiesto, come diventa un collegamento un telefono.
// Niente dipendenze dal server: le stesse regole valgono nelle pagine e nelle prove.
import { destinazioneSicura } from "@/server/ruoli";
import { tonoDaSoglie, type Tono } from "@/ui/tono";
import { giorniTra } from "@/lib/formato";

export const STATI = ["da_chiamare", "da_vedere", "da_offrire", "offerta_fatta", "trattativa", "archiviato"] as const;
export type StatoAnnuncio = (typeof STATI)[number];

/** Gli stati della Pipeline (tutti tranne «Archiviato», che sta nell'Archivio). */
export const STATI_VIVI = ["da_chiamare", "da_vedere", "da_offrire", "offerta_fatta", "trattativa"] as const;
export type StatoVivo = (typeof STATI_VIVI)[number];

/** In valutazione: le righe su cui si sta decidendo un prezzo. Sono sempre in evidenza. */
export const STATI_IN_VALUTAZIONE = ["da_offrire", "offerta_fatta", "trattativa"] as const satisfies readonly StatoVivo[];

export const NOMI_STATI: Record<StatoAnnuncio, string> = {
  da_chiamare: "Da chiamare",
  da_vedere: "Da vedere",
  da_offrire: "Da offrire",
  offerta_fatta: "Offerta fatta",
  trattativa: "Trattativa",
  archiviato: "Archiviato",
};

// Lo stato è un flusso, non un giudizio: neutro finché si lavora, rombo quando si aspetta una
// decisione sul prezzo, cerchio vuoto in archivio.
export const TONI_STATI: Record<StatoAnnuncio, Tono> = {
  da_chiamare: "neutro",
  da_vedere: "neutro",
  da_offrire: "attenzione",
  offerta_fatta: "attenzione",
  trattativa: "attenzione",
  archiviato: "spento",
};

export const STRUTTURE = ["acquisto", "cessione_preliminare", "da_decidere"] as const;
export type Struttura = (typeof STRUTTURE)[number];
export const NOMI_STRUTTURE: Record<Struttura, string> = {
  acquisto: "Acquisto",
  cessione_preliminare: "Cessione preliminare",
  da_decidere: "Da decidere",
};

export const MOTIVI = [
  "prezzo_numeri",
  "venduto_ritirato",
  "occupato",
  "urbanistica",
  "luce_distribuzione",
  "zona",
  "capitale",
  "fuori_modello",
  "non_convince",
  "in_pausa",
  "chiuso_senza_esito",
  "altro",
] as const;
export type Motivo = (typeof MOTIVI)[number];
export const NOMI_MOTIVI: Record<Motivo, string> = {
  prezzo_numeri: "Prezzo / numeri",
  venduto_ritirato: "Venduto / ritirato",
  occupato: "Occupato o non libero",
  urbanistica: "Urbanistica / abitabilità",
  luce_distribuzione: "Luce / distribuzione",
  zona: "Zona",
  capitale: "Capitale",
  fuori_modello: "Fuori modello",
  non_convince: "Non convince",
  in_pausa: "In pausa",
  chiuso_senza_esito: "Chiuso senza esito",
  altro: "Altro",
};

export const CATEGORIE = ["fraz", "cambio_uso", "occasione"] as const;
export type Categoria = (typeof CATEGORIE)[number];
/** Le categorie si scrivono in maiuscolo, come nel foglio da cui nasce la Pipeline. */
export const NOMI_CATEGORIE: Record<Categoria, string> = {
  fraz: "FRAZ",
  cambio_uso: "CAMBIO D'USO",
  occasione: "OCCASIONE",
};

export const OCCUPAZIONI = ["libero", "libero_al_rogito", "occupato", "locato", "da_chiedere"] as const;
export type Occupazione = (typeof OCCUPAZIONI)[number];
export const NOMI_OCCUPAZIONI: Record<Occupazione, string> = {
  libero: "Libero",
  libero_al_rogito: "Libero al rogito",
  occupato: "Occupato",
  locato: "Locato",
  da_chiedere: "Da chiedere",
};

/** Le colonne per cui si ordina la Pipeline. */
export const ORDINI = ["quando", "prezzo", "aggiornato"] as const;
export type Ordine = (typeof ORDINI)[number];

/** Quanti giorni prima una prossima mossa diventa «in evidenza». */
export const PREAVVISO_GIORNI = 7;

/** Il nome leggibile di un valore del database; per i valori sconosciuti il valore stesso. */
export function nomeDi<T extends string>(nomi: Record<T, string>, valore: string | null | undefined): string | null {
  if (!valore) return null;
  return Object.hasOwn(nomi, valore) ? nomi[valore as T] : valore;
}

export function eStatoVivo(stato: string): stato is StatoVivo {
  return (STATI_VIVI as readonly string[]).includes(stato);
}

export function inValutazione(stato: string): boolean {
  return (STATI_IN_VALUTAZIONE as readonly string[]).includes(stato);
}

/**
 * Perché una riga della Pipeline è in evidenza, oppure null. In evidenza: le righe in valutazione
 * (Da offrire, Offerta fatta, Trattativa) e quelle con «Quando» passato o entro 7 giorni.
 * Gli archiviati non sono mai in evidenza. `oggi` è il giorno di calendario a Roma (AAAA-MM-GG).
 * La stessa regola, in SQL, è in src/server/moduli/mercato.ts (filtro «Solo in evidenza»).
 */
export function motivoEvidenza(riga: { stato: string; quando: string | null }, oggi: string): string | null {
  if (riga.stato === "archiviato") return null;
  const motivi: string[] = [];
  if (inValutazione(riga.stato)) motivi.push("in valutazione");
  if (riga.quando) {
    const giorni = giorniTra(oggi, riga.quando);
    if (giorni < 0) motivi.push(giorni === -1 ? "prossima mossa scaduta ieri" : `prossima mossa scaduta da ${-giorni} giorni`);
    else if (giorni === 0) motivi.push("prossima mossa oggi");
    else if (giorni <= PREAVVISO_GIORNI) motivi.push(giorni === 1 ? "prossima mossa domani" : `prossima mossa tra ${giorni} giorni`);
  }
  return motivi.length > 0 ? motivi.join(", ") : null;
}

export interface GiudizioPrezzo {
  tono: Tono;
  /** La parola che accompagna il segno: il colore non viaggia mai da solo. */
  parola: string | null;
}

/**
 * Il prezzo richiesto rispetto ai conti del bene: entro l'offerta max (cerchio verde), tra max e
 * limite (rombo ambra), oltre il limite (triangolo rosso). Senza max o senza limite non si giudica.
 */
export function giudizioPrezzo(prezzo: number | null, max: number | null, limite: number | null): GiudizioPrezzo {
  if (prezzo === null) return { tono: "spento", parola: null };
  if (max === null || limite === null) return { tono: "neutro", parola: null };
  const tono = tonoDaSoglie(prezzo, { obiettivo: max, limite, meglio: "basso" });
  const parola = tono === "positivo" ? "entro l'offerta max" : tono === "attenzione" ? "tra offerta max e prezzo limite" : "oltre il prezzo limite";
  return { tono, parola };
}

/** Il numero da chiamare come collegamento tel: (solo cifre e il + iniziale); null se non è un numero. */
export function collegamentoTelefono(telefono: string | null | undefined): string | null {
  if (!telefono) return null;
  const pulito = telefono.trim();
  const cifre = pulito.replace(/\D/g, "");
  if (cifre.length < 6 || cifre.length > 15) return null;
  return `tel:${pulito.startsWith("+") ? "+" : ""}${cifre}`;
}

/** Un indirizzo web da aprire in un'altra finestra: solo http e https, mai javascript: o data:. */
export function collegamentoEsterno(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    const indirizzo = new URL(link);
    return indirizzo.protocol === "https:" || indirizzo.protocol === "http:" ? indirizzo.toString() : null;
  } catch {
    return null;
  }
}

/** Il sito di un annuncio, da scrivere al posto del link intero: «annunci.esempio.test». */
export function sitoDi(link: string | null | undefined): string | null {
  const sicuro = collegamentoEsterno(link);
  return sicuro ? new URL(sicuro).hostname.replace(/^www\./, "") : null;
}

/** Le pagine dove si può tornare dopo un comando rapido: solo quelle del modulo. */
const RITORNI = ["/mercato", "/immobili/"];

/**
 * Dove tornare dopo un comando rapido (cambio di stato, archiviazione): il campo «torna» arriva dal
 * modulo, quindi non è fidato. Solo percorsi interni del mercato e delle schede immobile.
 */
export function destinazioneRitorno(torna: string | null | undefined, ripiego: string): string {
  const sicura = destinazioneSicura(torna, ripiego);
  if (sicura === ripiego) return ripiego;
  const percorso = sicura.split(/[?#]/)[0] ?? "";
  const ammessa = RITORNI.some((inizio) => percorso === inizio || percorso.startsWith(inizio.endsWith("/") ? inizio : `${inizio}/`));
  return ammessa ? sicura : ripiego;
}
