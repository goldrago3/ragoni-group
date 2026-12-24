// Costanti e nomi dello scadenzario, senza JSX né codice del server: li usano le pagine, le azioni,
// il server e le prove. I tipi delle scadenze scritte a mano sono quelli del vincolo su
// scadenze.tipo (0009); lo scadenzario (vista public.scadenzario, 0010) ne aggiunge altri: aste,
// visite, prossime mosse, attività del cronoprogramma.
import type { Tono } from "@/ui";

export const TIPI_SCADENZA = ["pagamento", "incasso", "fiscale", "documento", "appuntamento", "altro"] as const;
export type TipoScadenza = (typeof TIPI_SCADENZA)[number];

export const STATI_SCADENZA = ["aperta", "fatta", "annullata"] as const;
export type StatoScadenza = (typeof STATI_SCADENZA)[number];
export const NOMI_STATI_SCADENZA: Record<StatoScadenza, string> = { aperta: "Da fare", fatta: "Fatta", annullata: "Annullata" };

/** Tutti i tipi che compaiono nello scadenzario, con il loro nome. */
export const NOMI_TIPI_SCADENZARIO: Record<string, string> = {
  pagamento: "Pagamento",
  incasso: "Incasso",
  fiscale: "Fisco",
  documento: "Documento",
  appuntamento: "Appuntamento",
  altro: "Altro",
  asta_termine: "Termine offerte",
  asta_gara: "Asta",
  visita: "Visita",
  prossima_mossa: "Prossima mossa",
  attivita: "Attività",
};

export const TONI_TIPI_SCADENZARIO: Record<string, Tono> = {
  pagamento: "negativo",
  incasso: "positivo",
  fiscale: "attenzione",
  asta_termine: "attenzione",
  asta_gara: "attenzione",
};

/** I gruppi del filtro «Mostra» (?mostra=): ognuno con i suoi tipi. */
export const GRUPPI_SCADENZARIO = {
  soldi: ["pagamento", "incasso", "fiscale"],
  aste: ["asta_termine", "asta_gara", "visita"],
  lavori: ["attivita", "prossima_mossa", "appuntamento", "documento", "altro"],
} as const;
export type GruppoScadenzario = keyof typeof GRUPPI_SCADENZARIO;

/** I tipi che il riassunto somma come «da pagare» (il fisco è un pagamento) e «da incassare». */
export const TIPI_DA_PAGARE = ["pagamento", "fiscale"] as const;
export const TIPI_DA_INCASSARE = ["incasso"] as const;

/** Una somma dello scadenzario, fatta dal database fino all'orizzonte, scadute comprese. */
export type SommaScadenzario = {
  importo: number;
  /** Le voci con l'importo: sono nella somma. */
  conImporto: number;
  /** Le voci senza importo: fuori dalla somma, e si dice quante sono. */
  senzaImporto: number;
};

export type SommeScadenzario = { daPagare: SommaScadenzario; daIncassare: SommaScadenzario };
export const GRUPPI: readonly GruppoScadenzario[] = ["soldi", "aste", "lavori"];
export const NOMI_GRUPPI: Record<GruppoScadenzario, string> = {
  soldi: "Pagamenti, incassi e fisco",
  aste: "Aste e visite",
  lavori: "Attività, mosse e appuntamenti",
};

/** Quante settimane guardare avanti (?settimane=). */
export const ORIZZONTI = ["4", "8", "13", "26"] as const;
export const NOMI_ORIZZONTI: Record<(typeof ORIZZONTI)[number], string> = {
  "4": "4 settimane",
  "8": "8 settimane",
  "13": "3 mesi",
  "26": "6 mesi",
};
/** L'orizzonte dentro una frase: «niente in scadenza nelle prossime 8 settimane». */
export const PROSSIMI_ORIZZONTI: Record<(typeof ORIZZONTI)[number], string> = {
  "4": "nelle prossime 4 settimane",
  "8": "nelle prossime 8 settimane",
  "13": "nei prossimi 3 mesi",
  "26": "nei prossimi 6 mesi",
};

/** Una voce dello scadenzario, come la dà la vista. */
export type VoceScadenzario = {
  data: string;
  /** «09:30», a Roma, per aste e visite con l'ora. */
  ora: string | null;
  tipo: string;
  titolo: string;
  importo: number | null;
  codice: string | null;
  /** Il nome dell'operazione, del cantiere o dell'immobile del codice. */
  nome: string | null;
  riferimento: string;
  riferimento_id: string;
  fonte: string;
  fonte_id: string;
};

/** Il titolo di una voce diviso in due: che cosa c'è da fare e, in piccolo, di chi o dove. */
export interface TitoloVoce {
  cosa: string;
  dove: string | null;
}

/**
 * La vista scrive il titolo come «Fattura 45/2026 · Impianti Finti Srl»: nell'agenda la prima
 * parte è quello che si legge, il resto sta sotto in piccolo. Un titolo scritto a mano con il
 * punto in mezzo si divide allo stesso modo; uno che comincia col punto resta intero.
 */
export function dividiTitolo(titolo: string): TitoloVoce {
  const [cosa = "", ...resto] = titolo.split(" · ").map((parte) => parte.trim());
  const dove = resto.filter((parte) => parte !== "").join(", ");
  if (cosa === "") return { cosa: titolo.trim(), dove: null };
  return { cosa, dove: dove === "" ? null : dove };
}

/** Le due righe di una voce nell'agenda: il titolo e, sotto in piccolo, di chi o dove e il nome accanto al codice. */
export interface RigheVoce {
  /** Quello che si legge per primo, ed è il collegamento alla scheda. */
  principale: string;
  /** Di chi o dove, dal titolo; null se non c'è o se è lo stesso nome che sta accanto al codice. */
  dove: string | null;
  /** Il nome dell'immobile, dell'operazione o del cantiere, accanto al codice; null se è già scritto sopra. */
  nome: string | null;
}

/**
 * Che cosa scrivere di una voce, senza dire due volte la stessa cosa. Per aste, visite e termini
 * il titolo è solo il nome del tipo, che è già nell'etichetta colorata: lì in primo piano va
 * l'immobile. Il «dove» del titolo che è lo stesso nome accanto al codice non si ripete.
 */
export function righeVoce(voce: Pick<VoceScadenzario, "tipo" | "titolo" | "codice" | "nome">): RigheVoce {
  const titolo = dividiTitolo(voce.titolo);
  const tipo = NOMI_TIPI_SCADENZARIO[voce.tipo];
  const soloIlTipo = tipo !== undefined && titolo.cosa.localeCompare(tipo, "it", { sensitivity: "base" }) === 0;
  const alPostoDelTipo = soloIlTipo ? (titolo.dove ?? voce.nome) : null;
  const principale = alPostoDelTipo ?? titolo.cosa;
  const nome = voce.codice && voce.nome && !principale.includes(voce.nome) ? voce.nome : null;
  const resto = alPostoDelTipo !== null && alPostoDelTipo === titolo.dove ? null : titolo.dove;
  const dove = resto && !(voce.nome && (resto.includes(voce.nome) || voce.nome.includes(resto))) ? resto : null;
  return { principale, dove, nome };
}

/**
 * La scheda di una voce: la scadenza scritta a mano ha la sua; le altre portano alla scheda della
 * cosa (fattura, operazione, cantiere, immobile, incarico o cliente di Renovation). Un riferimento
 * che non si conosce resta senza collegamento, piuttosto che con uno sbagliato.
 */
export function indirizzoVoce(voce: Pick<VoceScadenzario, "riferimento" | "riferimento_id" | "fonte" | "fonte_id">): string | null {
  if (voce.fonte === "scadenze") return `/scadenze/${voce.fonte_id}`;
  switch (voce.riferimento) {
    case "fattura":
      return `/fatture/${voce.riferimento_id}`;
    case "operazione":
      return `/operazioni/${voce.riferimento_id}`;
    case "cantiere":
      return `/cantieri/${voce.riferimento_id}`;
    case "bene":
      return `/immobili/${voce.riferimento_id}`;
    case "incarico":
      return `/renovation/incarichi/${voce.riferimento_id}`;
    case "cliente":
      return `/renovation/clienti/${voce.riferimento_id}`;
    default:
      return null;
  }
}

/** L'indirizzo della scheda della cosa a cui la voce è legata (per il codice in piccolo). */
export function indirizzoRiferimento(voce: Pick<VoceScadenzario, "riferimento" | "riferimento_id">): string | null {
  switch (voce.riferimento) {
    case "operazione":
      return `/operazioni/${voce.riferimento_id}`;
    case "cantiere":
      return `/cantieri/${voce.riferimento_id}`;
    case "bene":
      return `/immobili/${voce.riferimento_id}`;
    default:
      return null;
  }
}

export const NOMI_CAMPI_SCADENZA: Readonly<Record<string, string>> = {
  titolo: "Che cosa",
  data: "Data",
  tipo: "Tipo",
  importo: "Importo",
  legame: "Riguarda",
  note: "Note",
};

/** Il legame scelto nel modulo: «operazione:<id>», «cantiere:<id>», «bene:<id>». */
export function leggiLegame(valore: string | undefined): { beneId?: string; operazioneId?: string; cantiereId?: string } | null {
  if (!valore) return {};
  const trovato = /^(bene|operazione|cantiere):([0-9a-f-]{36})$/.exec(valore);
  if (!trovato) return null;
  const id = trovato[2] as string;
  if (trovato[1] === "bene") return { beneId: id };
  if (trovato[1] === "operazione") return { operazioneId: id };
  return { cantiereId: id };
}
