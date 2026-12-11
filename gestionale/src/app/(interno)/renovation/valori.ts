// Valori del modulo Renovation: stati e servizi come li ammettono i vincoli del database (migrazione
// 0008: la prova del modulo li confronta con pg_constraint), i loro nomi per le persone, i toni delle
// etichette, i passaggi di stato permessi e la frase sul nostro ruolo. È puro: lo usano pagine,
// azioni, il file server e le prove.
import { formatoNumero } from "@/lib/formato";
import type { Tono } from "@/ui";

// ─── Clienti ──────────────────────────────────────────────────────────────────────────────────

/** Gli stati della trattativa, nell'ordine in cui di solito si passa («perso» in fondo). */
export const STATI_CLIENTE = [
  "nuovo",
  "call_fissata",
  "call_fatta",
  "offerta_inviata",
  "advisory",
  "preventivi",
  "incarico_firmato",
  "in_cantiere",
  "concluso",
  "perso",
] as const;
export type StatoCliente = (typeof STATI_CLIENTE)[number];

export const NOMI_STATI_CLIENTE: Readonly<Record<StatoCliente, string>> = {
  nuovo: "Nuovo",
  call_fissata: "Call fissata",
  call_fatta: "Call fatta",
  offerta_inviata: "Offerta inviata",
  advisory: "Advisory in corso",
  preventivi: "Preventivi in corso",
  incarico_firmato: "Incarico firmato",
  in_cantiere: "In cantiere",
  concluso: "Concluso",
  perso: "Perso",
};

export const TONI_STATI_CLIENTE: Readonly<Record<StatoCliente, Tono>> = {
  nuovo: "attenzione",
  call_fissata: "attenzione",
  call_fatta: "neutro",
  offerta_inviata: "neutro",
  advisory: "positivo",
  preventivi: "positivo",
  incarico_firmato: "positivo",
  in_cantiere: "positivo",
  concluso: "spento",
  perso: "negativo",
};

/** Le tre fasi dell'elenco: per i filtri e per i numeri in testa alla pagina. */
export const FASI_CLIENTE = {
  trattativa: ["nuovo", "call_fissata", "call_fatta", "offerta_inviata", "advisory", "preventivi"],
  incarico: ["incarico_firmato", "in_cantiere"],
  chiusi: ["concluso", "perso"],
} as const satisfies Record<string, readonly StatoCliente[]>;
export type FaseCliente = keyof typeof FASI_CLIENTE;
export const NOMI_FASI_CLIENTE: Readonly<Record<FaseCliente, string>> = {
  trattativa: "In trattativa",
  incarico: "Con incarico",
  chiusi: "Conclusi e persi",
};

/** I servizi del listino che un cliente può chiedere. */
export const SERVIZI_CLIENTE = ["call", "advisory", "pacchetto_preventivi", "project_management", "programma_investitori"] as const;
export type ServizioCliente = (typeof SERVIZI_CLIENTE)[number];

/** Le voci di un'offerta: i servizi del listino più una voce libera. */
export const SERVIZI_RIGA = [...SERVIZI_CLIENTE, "altro"] as const;
export type ServizioRiga = (typeof SERVIZI_RIGA)[number];

/** I servizi che diventano un incarico (la call è gratuita). */
export const SERVIZI_INCARICO = ["advisory", "pacchetto_preventivi", "project_management", "programma_investitori"] as const;
export type ServizioIncarico = (typeof SERVIZI_INCARICO)[number];

export const NOMI_SERVIZI: Readonly<Record<ServizioRiga, string>> = {
  call: "Call conoscitiva",
  advisory: "Advisory preliminare",
  pacchetto_preventivi: "Pacchetto preventivi e computo",
  project_management: "Project management",
  programma_investitori: "Programma investitori",
  altro: "Altro",
};

/**
 * Se lo stato del cliente va portato avanti dopo un fatto (offerta inviata, incarico firmato): il
 * nuovo stato, oppure null se il cliente è già lì o più avanti. Un cliente «perso» che riceve
 * un'offerta torna in trattativa; uno «concluso» resta com'è (un lavoro nuovo si decide a mano).
 */
export function avanzaStatoCliente(attuale: StatoCliente, verso: StatoCliente): StatoCliente | null {
  if (attuale === verso) return null;
  if (attuale === "perso") return verso;
  if (attuale === "concluso") return null;
  return STATI_CLIENTE.indexOf(attuale) < STATI_CLIENTE.indexOf(verso) ? verso : null;
}

// ─── Offerte ──────────────────────────────────────────────────────────────────────────────────

export const STATI_OFFERTA = ["bozza", "inviata", "accettata", "rifiutata", "scaduta"] as const;
export type StatoOfferta = (typeof STATI_OFFERTA)[number];

export const NOMI_STATI_OFFERTA: Readonly<Record<StatoOfferta, string>> = {
  bozza: "Bozza",
  inviata: "Inviata",
  accettata: "Accettata",
  rifiutata: "Rifiutata",
  scaduta: "Scaduta",
};

export const TONI_STATI_OFFERTA: Readonly<Record<StatoOfferta, Tono>> = {
  bozza: "neutro",
  inviata: "attenzione",
  accettata: "positivo",
  rifiutata: "negativo",
  scaduta: "spento",
};

/**
 * I passaggi di stato di un'offerta. In bozza si scrive; inviata il cliente la vede e risponde;
 * accettata torna inviata solo finché non c'è l'incarico (lo controlla il server); rifiutata o
 * scaduta si riapre come inviata (la stessa offerta, magari con una nuova validità).
 */
export const PASSAGGI_OFFERTA: Readonly<Record<StatoOfferta, readonly StatoOfferta[]>> = {
  bozza: ["inviata"],
  inviata: ["accettata", "rifiutata", "scaduta", "bozza"],
  accettata: ["inviata"],
  rifiutata: ["inviata"],
  scaduta: ["inviata"],
};

/** Il nome del comando che porta un'offerta da uno stato all'altro. */
export function comandoOfferta(da: StatoOfferta, a: StatoOfferta): string {
  if (a === "inviata") return da === "bozza" ? "Segna come inviata" : da === "accettata" ? "Annulla l'accettazione" : "Riapri l'offerta";
  if (a === "bozza") return "Riporta in bozza";
  return `Segna come ${NOMI_STATI_OFFERTA[a].toLowerCase()}`;
}

/** Il numero di un'offerta: anno e progressivo a tre cifre almeno («2026-007»), come vuole il vincolo. */
export function numeroOfferta(anno: number, progressivo: number): string {
  return `${anno}-${String(Math.max(1, Math.trunc(progressivo))).padStart(3, "0")}`;
}

/** Il progressivo di un numero d'offerta («2026-007» → 7), o null se il numero non ha la forma giusta. */
export function progressivoOfferta(numero: string): number | null {
  const parti = /^(\d{4})-(\d{3,})$/.exec(numero);
  return parti?.[2] ? Number(parti[2]) : null;
}

// ─── Incarichi e tranche ──────────────────────────────────────────────────────────────────────

export const STATI_INCARICO = ["bozza", "attivo", "concluso", "annullato"] as const;
export type StatoIncarico = (typeof STATI_INCARICO)[number];

export const NOMI_STATI_INCARICO: Readonly<Record<StatoIncarico, string>> = {
  bozza: "Bozza",
  attivo: "Attivo",
  concluso: "Concluso",
  annullato: "Annullato",
};

export const TONI_STATI_INCARICO: Readonly<Record<StatoIncarico, Tono>> = {
  bozza: "neutro",
  attivo: "positivo",
  concluso: "spento",
  annullato: "negativo",
};

/**
 * In bozza si controlla la fee; firmato diventa attivo (e il cliente lo vede); poi concluso o
 * annullato. Da annullato si torna indietro in un modo solo, che sceglie passaggiIncarico.
 */
export const PASSAGGI_INCARICO: Readonly<Record<StatoIncarico, readonly StatoIncarico[]>> = {
  bozza: ["attivo", "annullato"],
  attivo: ["concluso", "annullato"],
  concluso: ["attivo"],
  annullato: ["bozza", "attivo"],
};

/**
 * I passaggi permessi a un incarico. Un incarico annullato torna in bozza solo se non è mai stato
 * firmato (data della firma vuota: annullare una bozza la svuota); uno firmato si riapre, attivo,
 * e non torna mai in bozza: così non si cancella con le sue tranche, fatturate o incassate.
 */
export function passaggiIncarico(stato: StatoIncarico, firmato: boolean): readonly StatoIncarico[] {
  if (stato !== "annullato") return PASSAGGI_INCARICO[stato];
  return firmato ? ["attivo"] : ["bozza"];
}

export function comandoIncarico(da: StatoIncarico, a: StatoIncarico): string {
  if (a === "attivo") return da === "bozza" ? "Segna come firmato" : "Riapri l'incarico";
  if (a === "concluso") return "Segna come concluso";
  if (a === "annullato") return "Annulla l'incarico";
  return "Riporta in bozza";
}

export const STATI_TRANCHE = ["da_fatturare", "fatturata", "incassata"] as const;
export type StatoTranche = (typeof STATI_TRANCHE)[number];

export const NOMI_STATI_TRANCHE: Readonly<Record<StatoTranche, string>> = {
  da_fatturare: "Da fatturare",
  fatturata: "Fatturata",
  incassata: "Incassata",
};

export const TONI_STATI_TRANCHE: Readonly<Record<StatoTranche, Tono>> = {
  da_fatturare: "attenzione",
  fatturata: "neutro",
  incassata: "positivo",
};

export const PASSAGGI_TRANCHE: Readonly<Record<StatoTranche, readonly StatoTranche[]>> = {
  da_fatturare: ["fatturata", "incassata"],
  fatturata: ["incassata", "da_fatturare"],
  incassata: ["fatturata"],
};

export function comandoTranche(da: StatoTranche, a: StatoTranche): string {
  if (a === "da_fatturare") return "Riporta da fatturare";
  if (a === "fatturata") return da === "incassata" ? "Non ancora incassata" : "Segna fatturata";
  return "Segna incassata";
}

/** Al massimo dodici tranche per incarico (vincolo del database). */
export const MASSIMO_TRANCHE = 12;

// ─── Listino ──────────────────────────────────────────────────────────────────────────────────

/** Le voci del listino che si mettono in un'offerta, nell'ordine in cui si stampano. */
export const VOCI_OFFERTA = ["call", "advisory", "pacchetto", "project_management", "programma_investitori"] as const;
export type VoceOfferta = (typeof VOCI_OFFERTA)[number];

/** Il servizio della riga che nasce da una voce del listino. */
export const SERVIZIO_DI_VOCE: Readonly<Record<VoceOfferta, ServizioCliente>> = {
  call: "call",
  advisory: "advisory",
  pacchetto: "pacchetto_preventivi",
  project_management: "project_management",
  programma_investitori: "programma_investitori",
};

/** La frase che sta su ogni offerta e sul listino: chi fa che cosa in un cantiere del cliente. */
export const FRASE_CONSULENTE =
  "Ragoni Renovation è consulente, non impresa né direttore dei lavori; imprese e direttore dei lavori lavorano e fatturano direttamente al cliente.";

/** Le note di offerte e incarichi le legge anche il cliente: lo si dice accanto a ogni campo. */
export const AIUTO_NOTE_CLIENTE = "Le legge anche il cliente. Le note interne vanno nella scheda del cliente.";

/** Un identificativo valido (uuid), prima di usarlo in una query o in un indirizzo. */
export function eUuid(testo: string | null | undefined): testo is string {
  return typeof testo === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(testo);
}

/** Vero se lo stato è tra quelli ammessi (per i valori letti da un modulo o dall'indirizzo). */
export function traI<T extends string>(valori: readonly T[], valore: string | null | undefined): valore is T {
  return typeof valore === "string" && (valori as readonly string[]).includes(valore);
}

/** Un importo come si scrive nel campo: 50000 → «50.000», 1250,5 → «1.250,50». Vuoto se manca. */
export function testoImporto(valore: number | null | undefined): string {
  if (valore === null || valore === undefined) return "";
  return formatoNumero(valore, { decimali: 2, minimiDecimali: Number.isInteger(valore) ? 0 : 2 });
}
