// Operazioni: stati e passaggi, gate, unità in vendita, cronoprogramma, letture del Calcolo ROI e
// del libro cassa, prospetto di ripartizione. Funzioni pure, senza database né JSX: le usano le
// pagine, il file del server (src/server/moduli/operazioni.ts) e le prove (valori.test.ts).
// I conti veri li fa il motore (@/conti): qui si preparano i suoi dati e si leggono i risultati.
import {
  confrontaDate,
  eDataIso,
  numeroValido,
  ripartisciOperazione,
  SCENARI,
  utileNetto,
  type ApportoPersona,
  type InputRipartizione,
  type MovimentoCassa,
  type PartecipanteRipartizione,
  type PrevisioneConsuntivo,
  type RigaRipartizione,
  type RisultatoRipartizione,
  type Scenario,
} from "@/conti";
import { formatoData, formatoNumero } from "@/lib/formato";
import type { GruppoOpzioni, Tono } from "@/ui";
import { NOMI_SEZIONI, SEZIONI, type Sezione } from "../immobili/valori";

// ─── Stati e passaggi ────────────────────────────────────────────────────────────────────────────

/** Gli stati del vincolo della tabella operazioni, nell'ordine del percorso. */
export const STATI_OPERAZIONE = [
  "da_offrire",
  "offerta_fatta",
  "accettata",
  "acquistata",
  "in_lavori",
  "in_vendita",
  "chiusa",
  "abbandonata",
] as const;
export type StatoOperazione = (typeof STATI_OPERAZIONE)[number];

/** Il percorso normale, da «Da offrire» a «Chiusa». «Abbandonata» ne esce. */
export const PERCORSO = ["da_offrire", "offerta_fatta", "accettata", "acquistata", "in_lavori", "in_vendita", "chiusa"] as const;

export const NOMI_STATI: Record<StatoOperazione, string> = {
  da_offrire: "Da offrire",
  offerta_fatta: "Offerta fatta",
  accettata: "Accettata",
  acquistata: "Acquistata",
  in_lavori: "In lavori",
  in_vendita: "In vendita",
  chiusa: "Chiusa",
  abbandonata: "Abbandonata",
};

// Gli stati sono fasi, non giudizi: tono neutro finché l'operazione è viva, spento quando è finita.
export const TONI_STATI: Record<StatoOperazione, Tono> = {
  da_offrire: "neutro",
  offerta_fatta: "neutro",
  accettata: "neutro",
  acquistata: "neutro",
  in_lavori: "neutro",
  in_vendita: "neutro",
  chiusa: "positivo",
  abbandonata: "spento",
};

export const DESCRIZIONI_STATI: Record<StatoOperazione, string> = {
  da_offrire: "Immobile da studiare e offrire: gate, check list e calcolo prima dell'offerta.",
  offerta_fatta: "Offerta presentata, o asta partecipata: si aspetta la risposta.",
  accettata: "Offerta accettata o preliminare firmato: i gate si chiudono prima del rogito.",
  acquistata: "Rogito fatto, o decreto di trasferimento: l'immobile è nostro.",
  in_lavori: "Cantiere in corso: cronoprogramma e cassa sotto controllo.",
  in_vendita: "Unità in vendita una per una, fino all'ultimo rogito.",
  chiusa: "Tutto venduto: si restituiscono i capitali e si divide l'utile.",
  abbandonata: "Operazione lasciata: resta in archivio con il motivo nelle note.",
};

export function eStatoOperazione(valore: unknown): valore is StatoOperazione {
  return typeof valore === "string" && (STATI_OPERAZIONE as readonly string[]).includes(valore);
}

export const STRUTTURE = ["acquisto", "cessione_preliminare", "da_decidere"] as const;
export type Struttura = (typeof STRUTTURE)[number];
export const NOMI_STRUTTURE: Record<Struttura, string> = {
  acquisto: "Acquisto",
  cessione_preliminare: "Cessione del preliminare",
  da_decidere: "Struttura da decidere",
};
export const DESCRIZIONI_STRUTTURE: Record<Struttura, string> = {
  acquisto: "Compriamo l'immobile, facciamo i lavori e rivendiamo.",
  cessione_preliminare: "Firmiamo il preliminare e lo cediamo a un altro compratore, senza comprare.",
  da_decidere: "La struttura si sceglie più avanti.",
};

export const TIPI_OPERAZIONE = ["frazionamento", "cambio_uso", "ristrutturazione", "rivendita", "altro"] as const;
export type TipoOperazione = (typeof TIPI_OPERAZIONE)[number];
export const NOMI_TIPI: Record<TipoOperazione, string> = {
  frazionamento: "Frazionamento",
  cambio_uso: "Cambio d'uso",
  ristrutturazione: "Ristrutturazione",
  rivendita: "Rivendita",
  altro: "Altro",
};

// Passaggi ammessi: un passo avanti sul percorso, con due scorciatoie (senza lavori si mette in
// vendita appena comprato; con la cessione del preliminare si vende il preliminare senza comprare),
// un passo indietro per correggere, «Abbandonata» solo prima dell'acquisto (dopo l'immobile è
// nostro e l'operazione si chiude vendendo), da «Chiusa» solo la riapertura.
const PASSAGGI: Record<StatoOperazione, readonly StatoOperazione[]> = {
  da_offrire: ["offerta_fatta", "abbandonata"],
  offerta_fatta: ["accettata", "da_offrire", "abbandonata"],
  accettata: ["acquistata", "in_vendita", "offerta_fatta", "abbandonata"],
  acquistata: ["in_lavori", "in_vendita", "accettata"],
  in_lavori: ["in_vendita", "acquistata"],
  in_vendita: ["chiusa", "in_lavori"],
  chiusa: ["in_vendita"],
  abbandonata: ["da_offrire"],
};

/** Dove si può andare da uno stato: la vendita del preliminare solo con la sua struttura. */
export function passaggiAmmessi(stato: StatoOperazione, struttura: Struttura): StatoOperazione[] {
  return PASSAGGI[stato].filter((verso) => !(stato === "accettata" && verso === "in_vendita" && struttura !== "cessione_preliminare"));
}

/** Il passo naturale dopo questo stato: il comando principale della scheda. */
export function prossimoPasso(stato: StatoOperazione, struttura: Struttura, tipo: TipoOperazione | null): StatoOperazione | null {
  switch (stato) {
    case "da_offrire":
      return "offerta_fatta";
    case "offerta_fatta":
      return "accettata";
    case "accettata":
      return struttura === "cessione_preliminare" ? "in_vendita" : "acquistata";
    case "acquistata":
      return tipo === "rivendita" ? "in_vendita" : "in_lavori";
    case "in_lavori":
      return "in_vendita";
    case "in_vendita":
      return "chiusa";
    case "chiusa":
      return null;
    case "abbandonata":
      return "da_offrire";
  }
}

const COMANDI_AVANTI: Partial<Record<StatoOperazione, string>> = {
  offerta_fatta: "Segna l'offerta fatta",
  accettata: "Offerta accettata",
  acquistata: "Segna l'acquisto",
  in_lavori: "Inizia i lavori",
  in_vendita: "Metti in vendita",
  chiusa: "Chiudi l'operazione",
};

/** Il testo del comando che porta da uno stato all'altro. */
export function comandoPassaggio(da: StatoOperazione, verso: StatoOperazione): string {
  if (verso === "abbandonata") return "Abbandona l'operazione";
  if (da === "abbandonata") return "Riprendi l'operazione";
  if (da === "chiusa") return "Riapri l'operazione";
  const indiceDa = (PERCORSO as readonly string[]).indexOf(da);
  const indiceVerso = (PERCORSO as readonly string[]).indexOf(verso);
  if (indiceVerso < indiceDa) return `Torna a «${NOMI_STATI[verso]}»`;
  return COMANDI_AVANTI[verso] ?? `Passa a «${NOMI_STATI[verso]}»`;
}

/** Che cosa chiede ogni passaggio: si mostra sopra il modulo. */
export function spiegazionePassaggio(da: StatoOperazione, verso: StatoOperazione): string {
  if (da === "chiusa") return "La data di chiusura si toglie. Si può riaprire solo se il prospetto di ripartizione non è approvato.";
  if (verso === "abbandonata") return "Scrivi perché: il motivo resta nelle note dell'operazione, con la data.";
  if (verso === "offerta_fatta") return "Servono la data e l'importo dell'offerta (per un'asta, l'offerta presentata).";
  if (verso === "accettata") return "Se il preliminare è firmato, scrivi la sua data.";
  if (verso === "acquistata") return "Servono la data del rogito e il prezzo d'acquisto, e i cinque gate devono essere chiusi.";
  if (verso === "chiusa") return "La data di chiusura è oggi, se non scrivi un'altra data. Poi si prepara il prospetto di ripartizione.";
  return DESCRIZIONI_STATI[verso];
}

/** I dati che un passaggio può scrivere: tutti facoltativi, quali servono lo dice campiRichiesti. */
export interface DatiPassaggio {
  dataOfferta?: string;
  importoOfferta?: number;
  dataPreliminare?: string;
  dataAcquisto?: string;
  prezzoAcquisto?: number;
  dataChiusura?: string;
  motivo?: string;
}

/** L'operazione com'è prima del passaggio (solo ciò che serve ai controlli). */
export interface OperazionePerPassaggio {
  stato: StatoOperazione;
  struttura: Struttura;
  dataOfferta: string | null;
  importoOfferta: number | null;
  dataPreliminare: string | null;
  dataAcquisto: string | null;
  prezzoAcquisto: number | null;
  dataChiusura: string | null;
  note: string | null;
}

/** I campi del modulo che un passaggio chiede, con il valore che c'è già: errori per campo. */
export function campiRichiesti(op: OperazionePerPassaggio, verso: StatoOperazione, dati: DatiPassaggio): Record<string, string> {
  const errori: Record<string, string> = {};
  if (verso === "offerta_fatta") {
    if (!(dati.dataOfferta ?? op.dataOfferta)) errori.dataOfferta = "Scrivi la data dell'offerta.";
    if ((dati.importoOfferta ?? op.importoOfferta) === null || (dati.importoOfferta ?? op.importoOfferta) === undefined) {
      errori.importoOfferta = "Scrivi l'importo offerto, in euro.";
    }
  }
  if (verso === "acquistata") {
    if (!(dati.dataAcquisto ?? op.dataAcquisto)) errori.dataAcquisto = "Scrivi la data del rogito.";
    if ((dati.prezzoAcquisto ?? op.prezzoAcquisto) === null || (dati.prezzoAcquisto ?? op.prezzoAcquisto) === undefined) {
      errori.prezzoAcquisto = "Scrivi il prezzo d'acquisto, in euro.";
    }
  }
  if (verso === "abbandonata" && !dati.motivo?.trim()) errori.motivo = "Scrivi perché si abbandona: resta nelle note.";
  const dataOfferta = dati.dataOfferta ?? op.dataOfferta;
  const dataAcquisto = dati.dataAcquisto ?? op.dataAcquisto;
  if (verso === "acquistata" && dataOfferta && dataAcquisto && eDataIso(dataOfferta) && eDataIso(dataAcquisto) && confrontaDate(dataAcquisto, dataOfferta) < 0) {
    errori.dataAcquisto = "Il rogito non può venire prima dell'offerta.";
  }
  if (verso === "chiusa" && dati.dataChiusura && dataAcquisto && eDataIso(dataAcquisto) && confrontaDate(dati.dataChiusura, dataAcquisto) < 0) {
    errori.dataChiusura = "La chiusura non può venire prima dell'acquisto.";
  }
  return errori;
}

const LIMITE_NOTE = 8000;

/** La riga che il passaggio ad «Abbandonata» aggiunge alle note. */
export function rigaAbbandono(motivo: string, oggi: string): string {
  return `Abbandonata il ${formatoData(oggi)}: ${motivo.trim()}`;
}

/**
 * Tutti i controlli di un passaggio, con il contesto letto dal database (gate e ripartizioni):
 * un elenco di frasi, vuoto se si può fare. Lo usa il server prima di scrivere.
 */
export function controllaPassaggio(
  op: OperazionePerPassaggio,
  verso: StatoOperazione,
  dati: DatiPassaggio,
  contesto: { gate: readonly { gate: string; stato: string }[]; ripartizioneApprovata: boolean; oggi: string },
): string[] {
  if (verso === op.stato) return [`L'operazione è già «${NOMI_STATI[verso]}».`];
  if (!passaggiAmmessi(op.stato, op.struttura).includes(verso)) {
    if (op.stato === "accettata" && verso === "in_vendita") {
      return ["Si mette in vendita senza comprare solo con la cessione del preliminare: cambia prima la struttura."];
    }
    if (verso === "abbandonata") return ["Dopo l'acquisto l'operazione non si abbandona: si chiude vendendo."];
    return [`Da «${NOMI_STATI[op.stato]}» non si passa a «${NOMI_STATI[verso]}».`];
  }
  const problemi = Object.values(campiRichiesti(op, verso, dati));
  if (verso === "acquistata") {
    const { daChiudere } = riepilogoGate(contesto.gate);
    if (daChiudere.length > 0) {
      problemi.push(`Per segnare l'acquisto i gate devono essere tutti chiusi (una condizione sospensiva va sciolta prima del rogito). Da chiudere: ${daChiudere.join(", ")}.`);
    }
  }
  if (op.stato === "chiusa" && contesto.ripartizioneApprovata) {
    problemi.push("Il prospetto di ripartizione è approvato: annulla prima l'approvazione, poi riapri l'operazione.");
  }
  if (verso === "abbandonata" && dati.motivo) {
    const note = op.note ? `${op.note}\n${rigaAbbandono(dati.motivo, contesto.oggi)}` : rigaAbbandono(dati.motivo, contesto.oggi);
    if (note.length > LIMITE_NOTE) problemi.push("Le note dell'operazione sono piene: accorciale prima di abbandonare.");
  }
  return problemi;
}

/** I valori che il passaggio scrive nell'operazione: quelli di prima, più i nuovi. */
export function campiDelPassaggio(op: OperazionePerPassaggio, verso: StatoOperazione, dati: DatiPassaggio, oggi: string): Omit<OperazionePerPassaggio, "stato" | "struttura"> {
  const campi = {
    dataOfferta: op.dataOfferta,
    importoOfferta: op.importoOfferta,
    dataPreliminare: op.dataPreliminare,
    dataAcquisto: op.dataAcquisto,
    prezzoAcquisto: op.prezzoAcquisto,
    dataChiusura: op.dataChiusura,
    note: op.note,
  };
  if (verso === "offerta_fatta") {
    campi.dataOfferta = dati.dataOfferta ?? op.dataOfferta;
    campi.importoOfferta = dati.importoOfferta ?? op.importoOfferta;
  }
  if (verso === "accettata" && dati.dataPreliminare) campi.dataPreliminare = dati.dataPreliminare;
  if (verso === "acquistata") {
    campi.dataAcquisto = dati.dataAcquisto ?? op.dataAcquisto;
    campi.prezzoAcquisto = dati.prezzoAcquisto ?? op.prezzoAcquisto;
  }
  if (verso === "chiusa") campi.dataChiusura = dati.dataChiusura ?? oggi;
  // Riaperta: non è più chiusa, la data di chiusura non vale più (la legge anche l'area investitori).
  if (op.stato === "chiusa" && verso !== "chiusa") campi.dataChiusura = null;
  if (verso === "abbandonata" && dati.motivo) {
    const riga = rigaAbbandono(dati.motivo, oggi);
    campi.note = op.note ? `${op.note}\n${riga}` : riga;
  }
  return campi;
}

/** Avvisi prima di chiudere: non bloccano, ma si leggono. */
export function avvisiChiusura(dati: {
  unita: readonly { stato: string }[];
  attivita: readonly { stato: string }[];
  ripartizioni: number;
}): string[] {
  const avvisi: string[] = [];
  const nonVendute = dati.unita.filter((u) => u.stato !== "venduta").length;
  if (nonVendute > 0) avvisi.push(nonVendute === 1 ? "Un'unità non risulta venduta." : `${nonVendute} unità non risultano vendute.`);
  const aperte = dati.attivita.filter((a) => a.stato !== "fatta").length;
  if (aperte > 0) avvisi.push(aperte === 1 ? "Un'attività del cronoprogramma non è segnata come fatta." : `${aperte} attività del cronoprogramma non sono segnate come fatte.`);
  if (dati.ripartizioni === 0) avvisi.push("Il prospetto di ripartizione non è ancora salvato: lo prepari dalla scheda, alla voce Ripartizione.");
  return avvisi;
}

/** Il punto del percorso: «passo 4 di 7». Null per un'operazione abbandonata. */
export function passoDelPercorso(stato: StatoOperazione): { passo: number; di: number } | null {
  const indice = (PERCORSO as readonly string[]).indexOf(stato);
  return indice < 0 ? null : { passo: indice + 1, di: PERCORSO.length };
}

// ─── Gate ────────────────────────────────────────────────────────────────────────────────────────

export const GATE = ["conformita", "frazionabilita", "occupazione", "titolo_vincoli", "condominio"] as const;
export type Gate = (typeof GATE)[number];
export const NOMI_GATE: Record<Gate, string> = {
  conformita: "Conformità urbanistica e catastale",
  frazionabilita: "Frazionabilità o cambio d'uso",
  occupazione: "Occupazione",
  titolo_vincoli: "Titolo e vincoli",
  condominio: "Condominio",
};
export const DESCRIZIONI_GATE: Record<Gate, string> = {
  conformita: "Stato legittimo, sanatorie, planimetria catastale uguale allo stato dei luoghi.",
  frazionabilita: "Si può frazionare o cambiare destinazione: regolamento edilizio, oneri, parere del tecnico.",
  occupazione: "Libero, occupato o locato: quando e come si libera.",
  titolo_vincoli: "Provenienza, ipoteche, servitù, prelazioni e vincoli (paesaggistici, storici).",
  condominio: "Spese insolute, lavori deliberati, regolamento (divieti d'uso).",
};
export function eGate(valore: unknown): valore is Gate {
  return typeof valore === "string" && (GATE as readonly string[]).includes(valore);
}

export const STATI_GATE = ["aperto", "chiuso", "condizione_sospensiva"] as const;
export type StatoGate = (typeof STATI_GATE)[number];
export const NOMI_STATI_GATE: Record<StatoGate, string> = {
  aperto: "Aperto",
  chiuso: "Chiuso",
  condizione_sospensiva: "Condizione sospensiva",
};
export const DESCRIZIONI_STATI_GATE: Record<StatoGate, string> = {
  aperto: "Da verificare.",
  chiuso: "Verificato: si può andare avanti.",
  condizione_sospensiva: "Nel preliminare c'è una condizione: va sciolta prima del rogito.",
};
export const TONI_STATI_GATE: Record<StatoGate, Tono> = { aperto: "neutro", chiuso: "positivo", condizione_sospensiva: "attenzione" };

/** Quanti gate chiusi, sospesi e aperti, e i nomi di quelli ancora da chiudere (anche se mancano). */
export function riepilogoGate(gate: readonly { gate: string; stato: string }[]): { chiusi: number; sospesi: number; aperti: number; daChiudere: string[] } {
  const perGate = new Map(gate.map((g) => [g.gate, g.stato]));
  const daChiudere = GATE.filter((g) => perGate.get(g) !== "chiuso").map((g) => NOMI_GATE[g]);
  return {
    chiusi: GATE.filter((g) => perGate.get(g) === "chiuso").length,
    sospesi: GATE.filter((g) => perGate.get(g) === "condizione_sospensiva").length,
    aperti: GATE.filter((g) => perGate.get(g) !== "chiuso" && perGate.get(g) !== "condizione_sospensiva").length,
    daChiudere,
  };
}

/** Gli stati dopo l'acquisto: lì un gate non chiuso è un'anomalia da segnalare. */
export function dopoAcquisto(stato: StatoOperazione): boolean {
  return stato === "acquistata" || stato === "in_lavori" || stato === "in_vendita" || stato === "chiusa";
}

// ─── Unità in vendita ────────────────────────────────────────────────────────────────────────────

export const STATI_UNITA = ["progetto", "in_vendita", "proposta", "preliminare", "venduta"] as const;
export type StatoUnita = (typeof STATI_UNITA)[number];
export const NOMI_STATI_UNITA: Record<StatoUnita, string> = {
  progetto: "In progetto",
  in_vendita: "In vendita",
  proposta: "Proposta",
  preliminare: "Compromesso",
  venduta: "Venduta (rogito)",
};
export const TONI_STATI_UNITA: Record<StatoUnita, Tono> = {
  progetto: "spento",
  in_vendita: "neutro",
  proposta: "attenzione",
  preliminare: "attenzione",
  venduta: "positivo",
};

export interface DatiUnita {
  nome: string;
  mq?: number;
  prezzoAtteso?: number;
  prezzoListino?: number;
  stato: StatoUnita;
  prezzoVendita?: number;
  acquirenteId?: string;
  dataProposta?: string;
  dataPreliminare?: string;
  dataRogito?: string;
  note?: string;
}

/** Le regole di un'unità: la data dello stato in cui è, il prezzo del rogito, l'ordine delle date. */
export function controllaUnita(d: DatiUnita): Record<string, string> {
  const errori: Record<string, string> = {};
  if (d.stato === "proposta" && !d.dataProposta) errori.dataProposta = "Scrivi la data della proposta.";
  if (d.stato === "preliminare" && !d.dataPreliminare) errori.dataPreliminare = "Scrivi la data del compromesso.";
  if (d.stato === "venduta") {
    if (d.prezzoVendita === undefined) errori.prezzoVendita = "Scrivi il prezzo del rogito.";
    if (!d.dataRogito) errori.dataRogito = "Scrivi la data del rogito.";
  }
  if (d.dataProposta && d.dataPreliminare && confrontaDate(d.dataPreliminare, d.dataProposta) < 0) {
    errori.dataPreliminare = "Il compromesso non può venire prima della proposta.";
  }
  const primaDelRogito = d.dataPreliminare ?? d.dataProposta;
  if (primaDelRogito && d.dataRogito && confrontaDate(d.dataRogito, primaDelRogito) < 0) {
    errori.dataRogito = "Il rogito non può venire prima di proposta e compromesso.";
  }
  return errori;
}

export interface TotaliVendite {
  unita: number;
  vendute: number;
  inTrattativa: number;
  /** Somma dei prezzi attesi scritti; null se nessuna unità ce l'ha. */
  previsto: number | null;
  /** Unità senza prezzo atteso: il previsto è incompleto. */
  senzaPrezzoAtteso: number;
  listino: number | null;
  /** Somma dei prezzi dei rogiti; null se non c'è ancora nessuna vendita. */
  realizzato: number | null;
  /** Il previsto delle sole unità vendute (null se a una manca il prezzo atteso). */
  previstoVendute: number | null;
  /** Realizzato meno previsto, sulle unità vendute. */
  scostamento: number | null;
  /** Rogiti fatti, prezzi concordati e attesi per il resto; null se a un'unità manca ogni prezzo. */
  proiezione: number | null;
}

type UnitaPerTotali = { stato: string; prezzoAtteso: number | null; prezzoListino: number | null; prezzoVendita: number | null };

function somma(valori: readonly number[]): number {
  return Math.round(valori.reduce((totale, valore) => totale + valore * 100, 0)) / 100;
}

function sommaPresenti(valori: readonly (number | null)[]): number | null {
  const presenti = valori.filter((v): v is number => v !== null);
  return presenti.length > 0 ? somma(presenti) : null;
}

export function totaliVendite(unita: readonly UnitaPerTotali[]): TotaliVendite {
  const vendute = unita.filter((u) => u.stato === "venduta");
  const realizzato = vendute.length > 0 ? somma(vendute.map((u) => u.prezzoVendita ?? 0)) : null;
  const previstoVendute = vendute.length > 0 && vendute.every((u) => u.prezzoAtteso !== null) ? somma(vendute.map((u) => u.prezzoAtteso ?? 0)) : null;
  const perUnita = unita.map((u) => {
    if (u.stato === "venduta") return u.prezzoVendita;
    if (u.stato === "proposta" || u.stato === "preliminare") return u.prezzoVendita ?? u.prezzoAtteso;
    return u.prezzoAtteso;
  });
  return {
    unita: unita.length,
    vendute: vendute.length,
    inTrattativa: unita.filter((u) => u.stato === "proposta" || u.stato === "preliminare").length,
    previsto: sommaPresenti(unita.map((u) => u.prezzoAtteso)),
    senzaPrezzoAtteso: unita.filter((u) => u.prezzoAtteso === null).length,
    listino: sommaPresenti(unita.map((u) => u.prezzoListino)),
    realizzato,
    previstoVendute,
    scostamento: realizzato !== null && previstoVendute !== null ? somma([realizzato, -previstoVendute]) : null,
    proiezione: unita.length > 0 && perUnita.every((v) => v !== null) ? somma(perUnita as number[]) : null,
  };
}

// ─── Cronoprogramma ──────────────────────────────────────────────────────────────────────────────

export const STATI_ATTIVITA = ["da_fare", "in_corso", "fatta", "bloccata"] as const;
export type StatoAttivita = (typeof STATI_ATTIVITA)[number];
export const NOMI_STATI_ATTIVITA: Record<StatoAttivita, string> = { da_fare: "Da fare", in_corso: "In corso", fatta: "Fatta", bloccata: "Bloccata" };
export const TONI_STATI_ATTIVITA: Record<StatoAttivita, Tono> = { da_fare: "neutro", in_corso: "neutro", fatta: "positivo", bloccata: "negativo" };

/** Doveva essere finita e non lo è. */
export function inRitardo(a: { stato: string; fine: string | null }, oggi: string): boolean {
  return a.stato !== "fatta" && a.fine !== null && eDataIso(a.fine) && confrontaDate(a.fine, oggi) < 0;
}

export function avanzamentoAttivita(
  attivita: readonly { stato: string; fine: string | null; completamento: number }[],
  oggi: string,
): { totale: number; fatte: number; inRitardo: number; bloccate: number; media: number | null } {
  return {
    totale: attivita.length,
    fatte: attivita.filter((a) => a.stato === "fatta").length,
    inRitardo: attivita.filter((a) => inRitardo(a, oggi)).length,
    bloccate: attivita.filter((a) => a.stato === "bloccata").length,
    // Media semplice del completamento: una frazione, come le percentuali del motore dei conti.
    media: attivita.length > 0 ? Math.round(attivita.reduce((t, a) => t + a.completamento, 0) / attivita.length) / 100 : null,
  };
}

/** Un'attività segnata fatta è fatta al 100%: il completamento si allinea allo stato. */
export function completamentoCoerente(stato: StatoAttivita, completamento: number | undefined): number {
  if (stato === "fatta") return 100;
  return Math.min(100, Math.max(0, Math.round(completamento ?? 0)));
}

// ─── Check list documentale del bene ─────────────────────────────────────────────────────────────

export interface RigaChecklist {
  sezione: Sezione;
  nome: string;
  totale: number;
  verificate: number;
  ricevute: number;
  /** Da chiedere o richieste: ancora da avere. */
  mancanti: number;
  problemi: number;
  nonServe: number;
}

export function riepilogoChecklist(voci: readonly { sezione: string; stato: string }[]): { righe: RigaChecklist[]; totale: Omit<RigaChecklist, "sezione" | "nome"> } {
  const righe = SEZIONI.map((sezione): RigaChecklist => {
    const sue = voci.filter((v) => v.sezione === sezione);
    const conta = (...stati: string[]) => sue.filter((v) => stati.includes(v.stato)).length;
    return {
      sezione,
      nome: NOMI_SEZIONI[sezione],
      totale: sue.length,
      verificate: conta("verificato"),
      ricevute: conta("ricevuto"),
      mancanti: conta("da_chiedere", "richiesto"),
      problemi: conta("problema"),
      nonServe: conta("non_serve"),
    };
  });
  const totale = { totale: 0, verificate: 0, ricevute: 0, mancanti: 0, problemi: 0, nonServe: 0 };
  for (const r of righe) {
    totale.totale += r.totale;
    totale.verificate += r.verificate;
    totale.ricevute += r.ricevute;
    totale.mancanti += r.mancanti;
    totale.problemi += r.problemi;
    totale.nonServe += r.nonServe;
  }
  return { righe, totale };
}

// ─── Calcolo ROI collegato ───────────────────────────────────────────────────────────────────────

export interface NumeriScenario {
  roi: number | null;
  roeAnnuo: number | null;
  utile: number | null;
  vendita: number | null;
  speseTotali: number | null;
}

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

/**
 * I numeri per scenario di un Calcolo ROI salvato, letti dal suo risultato (JSON) senza fidarsi
 * della forma: un valore che manca o non è un numero resta null. Null se non ci sono scenari.
 */
export function scenariDaRisultato(risultato: unknown): Record<Scenario, NumeriScenario> | null {
  if (!eOggetto(risultato) || !eOggetto(risultato.scenari)) return null;
  const scenari = risultato.scenari;
  let trovati = 0;
  const uno = (scenario: Scenario): NumeriScenario => {
    const s = scenari[scenario];
    if (!eOggetto(s)) return { roi: null, roeAnnuo: null, utile: null, vendita: null, speseTotali: null };
    trovati += 1;
    return {
      roi: numeroValido(s.roi),
      roeAnnuo: numeroValido(s.roeAnnuo),
      utile: numeroValido(s.utile),
      vendita: numeroValido(s.vendita),
      speseTotali: numeroValido(s.speseTotali),
    };
  };
  const esito = { peggiore: uno("peggiore"), target: uno("target"), migliore: uno("migliore") };
  return trovati > 0 ? esito : null;
}

/** Il previsto per il consuntivo: lo scenario target del calcolo (le colonne salvate se il JSON manca). */
export function previsioneDaCalcolo(calcolo: { roiTarget: number | null; roeTarget: number | null; risultato: unknown }): PrevisioneConsuntivo {
  const target = scenariDaRisultato(calcolo.risultato)?.target;
  return {
    utile: target?.utile ?? null,
    roi: target?.roi ?? calcolo.roiTarget,
    roeAnnuo: target?.roeAnnuo ?? calcolo.roeTarget,
  };
}

export const NOMI_SCENARI: Record<Scenario, string> = { peggiore: "Peggiore", target: "Target", migliore: "Migliore" };
export { SCENARI };

// ─── Libro cassa ─────────────────────────────────────────────────────────────────────────────────

/** Entrata o uscita per il salvadanaio dell'operazione (gli spostamenti dipendono dal verso). */
export function versoMovimento(m: { tipo: string; salvadanaioId: string; versoSalvadanaioId: string | null }, salvadanaioId: string): "entrata" | "uscita" {
  if (m.tipo === "spostamento") return m.versoSalvadanaioId === salvadanaioId ? "entrata" : "uscita";
  return m.tipo === "versamento" || m.tipo === "incasso" ? "entrata" : "uscita";
}

/**
 * Il cash out effettivo: il punto più basso di incassi meno spese dell'operazione, in ordine di
 * data (le spese di tasca contano: sono costi dell'operazione). Null se non c'è nessuna spesa.
 */
export function cashOutDaMovimenti(movimenti: readonly MovimentoCassa[], salvadanaioId: string): number | null {
  const suoi = movimenti
    .filter((m) => m.salvadanaio === salvadanaioId && (m.tipo === "spesa" || m.tipo === "incasso"))
    .slice()
    .sort((a, b) => confrontaDate(a.data, b.data) || (a.tipo === b.tipo ? 0 : a.tipo === "spesa" ? -1 : 1));
  if (!suoi.some((m) => m.tipo === "spesa")) return null;
  let corrente = 0;
  let minimo = 0;
  for (const m of suoi) {
    corrente += Math.round((m.tipo === "incasso" ? m.importo : -m.importo) * 100);
    minimo = Math.min(minimo, corrente);
  }
  return -minimo / 100;
}

export interface PrestitoDiTasca {
  contattoId: string;
  nome: string;
  importo: number;
}

/**
 * Le spese pagate di tasca (fuori dal conto) sono prestiti della persona all'operazione (D-008):
 * rientrano alla chiusura, prima dell'utile. Per chi non ha posizioni nell'operazione, quello che gli
 * è già tornato (restituzioni, spostamenti verso il suo salvadanaio) le ha già rimborsate; per chi ha
 * una posizione quei movimenti sono il rimborso del capitale, che sta nei flussi della posizione.
 */
export function prestitiDiTasca(apporti: readonly ApportoPersona[], nomi: ReadonlyMap<string, string>, conPosizione: ReadonlySet<string>): PrestitoDiTasca[] {
  const perPersona = new Map<string, number>();
  for (const a of apporti) {
    const giaTornato = conPosizione.has(a.persona) ? 0 : a.restituzioni + a.spostamentiFuori;
    const netto = Math.round((a.speseFuoriBanca - a.incassiFuoriBanca - giaTornato) * 100);
    if (a.speseFuoriBanca > 0) perPersona.set(a.persona, (perPersona.get(a.persona) ?? 0) + netto);
  }
  return [...perPersona.entries()]
    .filter(([, centesimi]) => centesimi > 0)
    .map(([contattoId, centesimi]) => ({ contattoId, nome: nomi.get(contattoId) ?? "Persona senza nome", importo: centesimi / 100 }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "it"));
}

/** Capitale nel libro cassa di chi non ha una posizione: senza posizione non rientra nel prospetto. */
export function capitaliSenzaPosizione(apporti: readonly ApportoPersona[], nomi: ReadonlyMap<string, string>, conPosizione: ReadonlySet<string>): PrestitoDiTasca[] {
  return apporti
    .filter((a) => !conPosizione.has(a.persona))
    .map((a) => ({ contattoId: a.persona, nome: nomi.get(a.persona) ?? "Persona senza nome", importo: Math.round((a.versamenti + a.spostamentiDentro) * 100) / 100 }))
    .filter((a) => a.importo > 0);
}

/**
 * Il capitale di ogni persona secondo il libro cassa (versato meno tornato) contro quello delle sue
 * posizioni (versamenti meno rimborsi registrati nei flussi): le differenze vanno sistemate prima
 * di salvare il prospetto, se no qualcuno riceve troppo o troppo poco.
 */
export function confrontoCapitali(
  posizioni: readonly { contattoId: string; nome: string; capitale: number }[],
  apporti: readonly ApportoPersona[],
): { contattoId: string; nome: string; posizioni: number; libroCassa: number }[] {
  const perPosizioni = new Map<string, { nome: string; centesimi: number }>();
  for (const p of posizioni) {
    const prima = perPosizioni.get(p.contattoId);
    perPosizioni.set(p.contattoId, { nome: p.nome, centesimi: (prima?.centesimi ?? 0) + Math.round(p.capitale * 100) });
  }
  const perLibro = new Map<string, number>();
  for (const a of apporti) {
    const netto = Math.round((a.versamenti + a.spostamentiDentro - a.restituzioni - a.spostamentiFuori) * 100);
    perLibro.set(a.persona, (perLibro.get(a.persona) ?? 0) + netto);
  }
  return [...perPosizioni.entries()]
    .filter(([contattoId, { centesimi }]) => (perLibro.get(contattoId) ?? 0) !== centesimi)
    .map(([contattoId, { nome, centesimi }]) => ({ contattoId, nome, posizioni: centesimi / 100, libroCassa: (perLibro.get(contattoId) ?? 0) / 100 }));
}

// ─── Prospetto di ripartizione ───────────────────────────────────────────────────────────────────

export const PREFISSO_TASCA = "tasca:";

/** Le spese di tasca come prestiti senza interessi: il motore li fa rientrare per primi, con i prestiti. */
export function partecipantiDiTasca(prestiti: readonly PrestitoDiTasca[]): PartecipanteRipartizione[] {
  return prestiti.map((p) => ({
    id: `${PREFISSO_TASCA}${p.contattoId}`,
    nome: `${p.nome} · spese pagate di tasca`,
    formula: "prestito_fisso" as const,
    capitaleVersato: p.importo,
    tassoAnnuo: 0,
    mesi: 0,
  }));
}

export interface LibroPerProspetto {
  saldo: number;
  bloccato: number;
  disponibile: number;
  speso: number;
  incassato: number;
}

export interface DatiProspetto {
  /** I partecipanti dalle posizioni firmate (partecipantiRipartizione del modulo investitori). */
  partecipanti: readonly PartecipanteRipartizione[];
  prestitiDiTasca: readonly PrestitoDiTasca[];
  libro: LibroPerProspetto | null;
  /** La cassa scritta a mano; null = quella del libro cassa (disponibile). */
  cassaScritta: number | null;
  /** L'imposta sull'utile dei parametri in vigore (frazione); null se i parametri mancano. */
  impostaUtile: number | null;
}

export interface ProspettoCalcolato {
  input: InputRipartizione | null;
  risultato: RisultatoRipartizione | null;
  fonteCassa: "libro_cassa" | "scritta" | null;
  cassaDaRipartire: number | null;
  /** Cassa scritta meno disponibile del libro cassa. */
  rettifica: number | null;
  ricavi: number | null;
  costi: number | null;
  /** Ricavi meno costi del libro cassa: l'utile dell'operazione, prima delle imposte. */
  utileOperazione: number | null;
  aliquota: number | null;
  /** Stima, da validare col commercialista. */
  imposta: number | null;
  utileNetto: number | null;
}

/** Il prospetto: la cassa da ripartire e i partecipanti al motore dei conti, più i numeri di contorno. */
export function componiProspetto(d: DatiProspetto): ProspettoCalcolato {
  const cassa = d.cassaScritta ?? d.libro?.disponibile ?? null;
  const fonteCassa = d.cassaScritta !== null ? "scritta" : d.libro ? "libro_cassa" : null;
  const partecipanti = [...d.partecipanti, ...partecipantiDiTasca(d.prestitiDiTasca)];
  const input = cassa !== null ? { cassaFinale: cassa, partecipanti } : null;
  const ricavi = d.libro?.incassato ?? null;
  const costi = d.libro?.speso ?? null;
  const utileOperazione = ricavi !== null && costi !== null ? Math.round((ricavi - costi) * 100) / 100 : null;
  const netto = utileOperazione !== null && d.impostaUtile !== null ? Math.round(utileNetto(utileOperazione, d.impostaUtile) * 100) / 100 : null;
  return {
    input,
    risultato: input ? ripartisciOperazione(input) : null,
    fonteCassa,
    cassaDaRipartire: cassa,
    rettifica: d.cassaScritta !== null && d.libro ? Math.round((d.cassaScritta - d.libro.disponibile) * 100) / 100 : null,
    ricavi,
    costi,
    utileOperazione,
    aliquota: d.impostaUtile,
    imposta: utileOperazione !== null && netto !== null ? Math.round((utileOperazione - netto) * 100) / 100 : null,
    utileNetto: netto,
  };
}

/** Il JSON che si salva nella colonna prospetto: dati del motore, risultato e numeri di contorno. */
export function prospettoDaSalvare(
  p: ProspettoCalcolato,
  contorno: { libro: LibroPerProspetto | null; prestitiDiTasca: readonly PrestitoDiTasca[]; parametriEsempio: boolean; calcolatoIl: string },
): Record<string, unknown> {
  const ipotesi = [
    p.fonteCassa === "scritta" ? "Cassa da ripartire scritta a mano, con una rettifica rispetto al libro cassa." : "Cassa da ripartire dal libro cassa: saldo meno impegni da pagare.",
    "Prima rientrano i prestiti (con gli interessi) e le spese pagate di tasca, poi i capitali, poi si divide l'utile secondo le quote.",
  ];
  return {
    formato: 1,
    calcolatoIl: contorno.calcolatoIl,
    ipotesi,
    cassa: { fonte: p.fonteCassa, daRipartire: p.cassaDaRipartire, rettifica: p.rettifica, libro: contorno.libro },
    prestitiDiTasca: contorno.prestitiDiTasca,
    imposte: { aliquota: p.aliquota, imposta: p.imposta, utileNetto: p.utileNetto, parametriEsempio: contorno.parametriEsempio },
    input: p.input,
    risultato: p.risultato,
  };
}

export interface ProspettoSalvato {
  input: InputRipartizione | null;
  risultato: RisultatoRipartizione | null;
  /** Rifatto oggi col motore, il risultato è lo stesso? Null se non si può rifare. */
  coerente: boolean | null;
  ipotesi: string[];
  cassaDaRipartire: number | null;
  fonteCassa: string | null;
  rettifica: number | null;
  libro: LibroPerProspetto | null;
  prestitiDiTasca: PrestitoDiTasca[];
  imposte: { aliquota: number | null; imposta: number | null; utileNetto: number | null; parametriEsempio: boolean } | null;
  calcolatoIl: string | null;
}

const CAMPI_RIGA = ["capitaleVersato", "capitaleRestituito", "interessi", "quotaUtile", "compensoPagato", "compensoRicevuto", "totale", "perditaCapitale"] as const;

/** Due risultati del motore uguali riga per riga (il JSON del database cambia l'ordine delle chiavi). */
export function stessaRipartizione(a: RisultatoRipartizione, b: RisultatoRipartizione): boolean {
  if (a.righe.length !== b.righe.length || a.utile !== b.utile || a.perditaTotale !== b.perditaTotale || a.cassaFinale !== b.cassaFinale) return false;
  return a.righe.every((riga) => {
    const altra = b.righe.find((r) => r.id === riga.id);
    return altra !== undefined && CAMPI_RIGA.every((campo) => riga[campo] === altra[campo]);
  });
}

function rigaLeggibile(valore: unknown): valore is RigaRipartizione {
  return eOggetto(valore) && typeof valore.id === "string" && typeof valore.nome === "string" && CAMPI_RIGA.every((c) => typeof valore[c] === "number");
}

function libroDa(valore: unknown): LibroPerProspetto | null {
  if (!eOggetto(valore)) return null;
  const numeri = ["saldo", "bloccato", "disponibile", "speso", "incassato"].map((c) => numeroValido(valore[c]));
  if (numeri.some((n) => n === null)) return null;
  const [saldo, bloccato, disponibile, speso, incassato] = numeri as [number, number, number, number, number];
  return { saldo, bloccato, disponibile, speso, incassato };
}

/**
 * Un prospetto salvato, letto senza fidarsi della forma (lo scrivono anche i dati dimostrativi e
 * lo strumento MCP): dati del motore, risultato (rifatto se manca) e la prova che il motore di oggi
 * dà lo stesso risultato.
 */
export function leggiProspetto(prospetto: unknown): ProspettoSalvato {
  const p = eOggetto(prospetto) ? prospetto : {};
  const input = eOggetto(p.input) && Array.isArray(p.input.partecipanti) ? (p.input as unknown as InputRipartizione) : null;
  const salvato = eOggetto(p.risultato) && Array.isArray(p.risultato.righe) && p.risultato.righe.every(rigaLeggibile) ? (p.risultato as unknown as RisultatoRipartizione) : null;
  const rifatto = input ? ripartisciOperazione(input) : null;
  const risultato = salvato ?? rifatto;
  const cassa = eOggetto(p.cassa) ? p.cassa : {};
  const imposte = eOggetto(p.imposte) ? p.imposte : null;
  const prestiti = Array.isArray(p.prestitiDiTasca)
    ? (p.prestitiDiTasca as unknown[]).filter(
        (v): v is PrestitoDiTasca => eOggetto(v) && typeof v.contattoId === "string" && typeof v.nome === "string" && typeof v.importo === "number",
      )
    : [];
  return {
    input,
    risultato,
    coerente: salvato && rifatto ? stessaRipartizione(salvato, rifatto) : null,
    ipotesi: Array.isArray(p.ipotesi) ? (p.ipotesi as unknown[]).filter((v): v is string => typeof v === "string") : [],
    cassaDaRipartire: numeroValido(cassa.daRipartire) ?? (input ? numeroValido(input.cassaFinale) : null),
    fonteCassa: typeof cassa.fonte === "string" ? cassa.fonte : null,
    rettifica: numeroValido(cassa.rettifica),
    libro: libroDa(cassa.libro),
    prestitiDiTasca: prestiti,
    imposte: imposte
      ? {
          aliquota: numeroValido(imposte.aliquota),
          imposta: numeroValido(imposte.imposta),
          utileNetto: numeroValido(imposte.utileNetto),
          parametriEsempio: imposte.parametriEsempio === true,
        }
      : null,
    calcolatoIl: typeof p.calcolatoIl === "string" ? p.calcolatoIl : null,
  };
}

/** Le fasi in cui il prospetto si salva: si prepara a vendite finite, si approva a operazione chiusa. */
export function siSalvaIlProspetto(stato: StatoOperazione): boolean {
  return stato === "in_vendita" || stato === "chiusa";
}

// ─── Contatti per le scelte ──────────────────────────────────────────────────────────────────────

const GRUPPI_CONTATTI: readonly { nome: string; categorie: readonly string[] }[] = [
  { nome: "Tecnici, notai e professionisti", categorie: ["tecnico", "professionista", "notaio"] },
  { nome: "Imprese e fornitori", categorie: ["impresa", "impiantista", "fornitore"] },
  { nome: "Agenti, venditori e procedure", categorie: ["agente", "venditore", "delegato", "custode"] },
  { nome: "Soci, investitori e partner", categorie: ["socio", "investitore", "partner"] },
];

/** Le persone della rubrica in gruppi per categoria, per una tendina che si scorre col pollice. */
export function opzioniContatti(contatti: readonly { id: string; nome: string; categorie: readonly string[] }[]): GruppoOpzioni[] {
  const gruppi = GRUPPI_CONTATTI.map((g) => ({ gruppo: g.nome, opzioni: [] as { valore: string; etichetta: string }[] }));
  const altri: { valore: string; etichetta: string }[] = [];
  for (const k of contatti) {
    const indice = GRUPPI_CONTATTI.findIndex((g) => g.categorie.some((c) => k.categorie.includes(c)));
    const voce = { valore: k.id, etichetta: k.nome };
    if (indice >= 0) gruppi[indice]?.opzioni.push(voce);
    else altri.push(voce);
  }
  return [...gruppi, { gruppo: "Altri", opzioni: altri }].filter((g) => g.opzioni.length > 0);
}

// ─── Testi per i campi ───────────────────────────────────────────────────────────────────────────

/** Un importo come lo scrive una persona nel campo: «185.000», «1.250,5». Vuoto se manca. */
export function testoImporto(valore: number | null | undefined): string {
  if (valore === null || valore === undefined) return "";
  return formatoNumero(valore, { decimali: 2, minimiDecimali: Number.isInteger(valore) ? 0 : 2 });
}

/** Un numero per il campo, senza separatori delle migliaia inutili per mq e mesi. */
export function testoNumero(valore: number | null | undefined): string {
  if (valore === null || valore === undefined) return "";
  return formatoNumero(valore, { decimali: 2, minimiDecimali: 0 });
}

/** Un nome dalla tabella dei nomi, o null se il valore non c'è. */
export function nomeDa<T extends string>(nomi: Record<T, string>, valore: string | null | undefined): string | null {
  if (!valore) return null;
  return (nomi as Record<string, string>)[valore] ?? null;
}

// ─── Elenco, libro cassa, identificativi ─────────────────────────────────────────────────────────

/** Gli ordinamenti dell'elenco per stato (chiuse, abbandonate): nell'indirizzo, ?ordina=…&verso=… */
export const ORDINAMENTI_ELENCO = ["aggiornato", "codice", "acquisto", "chiusura"] as const;

export const NOMI_TIPI_MOVIMENTO: Record<string, string> = {
  versamento: "Versamento",
  restituzione: "Restituzione",
  spesa: "Spesa",
  incasso: "Incasso",
  spostamento: "Spostamento",
};

/** Le voci di spese e incassi: le stesse del Calcolo ROI (vincolo della tabella movimenti). */
export const NOMI_VOCI_MOVIMENTO: Record<string, string> = {
  acquisto: "Acquisto",
  imposte: "Imposte",
  provvigione_acquisto: "Provvigione d'acquisto",
  notaio: "Notaio",
  oneri_asta: "Oneri d'asta",
  opere: "Opere",
  imprevisti: "Imprevisti",
  tecnico: "Tecnico",
  condominio: "Condominio",
  comune_catasto: "Comune e catasto",
  mutuo: "Mutuo",
  utenze: "Utenze",
  assicurazione: "Assicurazione",
  avvocato: "Avvocato",
  staging: "Home staging",
  provvigione_vendita: "Provvigione di vendita",
  interessi: "Interessi",
  compenso_gestione: "Compenso di gestione",
  caparra: "Caparra",
  vendita: "Vendita",
  cessione_preliminare: "Cessione del preliminare",
  rimborso: "Rimborso",
  altro: "Altro",
};

export { eUuid } from "../investitori/valori";
