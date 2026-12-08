// L'invio delle fatture allo SDI (Sistema di Interscambio dell'Agenzia delle Entrate) passa da un
// intermediario accreditato. Il gestionale parla solo con questa interfaccia: ogni intermediario,
// e la simulazione per lo sviluppo, la implementa. Quale intermediario usare lo decide Luca.

/** A che punto è una fattura inviata. */
export type StatoInvio =
  /** Il file è partito, si aspetta l'esito dello SDI. */
  | "inviata"
  /** NS: lo SDI l'ha scartata. Va corretta e rimandata con lo stesso numero e un file nuovo. */
  | "scartata"
  /** RC: recapitata al cliente. */
  | "consegnata"
  /** MC: lo SDI non è riuscito a recapitarla, ma la fattura è emessa e il cliente la trova online. */
  | "non_consegnata"
  /** NE con esito EC01: accettata (solo pubblica amministrazione). */
  | "accettata"
  /** NE con esito EC02: rifiutata (solo pubblica amministrazione). */
  | "rifiutata"
  /** DT: la pubblica amministrazione non ha risposto entro 15 giorni. */
  | "decorrenza_termini";

/** Le ricevute e notifiche che lo SDI manda a chi ha trasmesso la fattura. */
export type TipoRicevuta = "RC" | "NS" | "MC" | "NE" | "DT" | "AT";

export const TIPI_RICEVUTA: Record<TipoRicevuta, string> = {
  RC: "Ricevuta di consegna",
  NS: "Notifica di scarto",
  MC: "Notifica di mancata consegna",
  NE: "Notifica di esito del committente (pubblica amministrazione)",
  DT: "Notifica di decorrenza termini (pubblica amministrazione)",
  AT: "Attestazione di trasmissione con impossibilità di recapito (pubblica amministrazione)",
};

export interface Ricevuta {
  tipo: TipoRicevuta;
  /** Quando lo SDI l'ha emessa, in formato ISO 8601. */
  data: string;
  /** Il contenuto, in parole. */
  messaggio: string;
  /** Per gli scarti: il codice d'errore dello SDI, per esempio 00200 (file non conforme al formato). */
  codice?: string;
  /** Per gli scarti: gli errori uno per uno. */
  errori?: string[];
}

/** Il file da inviare, come lo restituisce generaFatturaPA. */
export interface FileFattura {
  xml: string;
  nomeFile: string;
}

export interface EsitoInvio {
  /** L'identificativo dell'invio, da salvare in fatture.sdi_identificativo (al massimo 60 caratteri). */
  identificativo: string;
  stato: StatoInvio;
}

export interface StatoSdi {
  stato: StatoInvio;
  /** Le ricevute arrivate finora, dalla più vecchia. */
  ricevute: Ricevuta[];
}

export interface InvioSdi {
  /** Il nome dell'intermediario, quello di SDI_FORNITORE («finto» per la simulazione). */
  readonly nome: string;
  /** true se le fatture non arrivano davvero allo SDI. */
  readonly simulato: boolean;
  /** Manda il file. Uno scarto non è un'eccezione: è lo stato «scartata» con la sua ricevuta NS. */
  invia(file: FileFattura): Promise<EsitoInvio>;
  /** Lo stato di un invio e le ricevute arrivate finora. */
  stato(identificativo: string): Promise<StatoSdi>;
}

/** Un problema dell'invio in sé (intermediario non configurato, invio sconosciuto...), non della fattura. */
export class ErroreSdi extends Error {
  constructor(messaggio: string) {
    super(messaggio);
    this.name = "ErroreSdi";
  }
}
