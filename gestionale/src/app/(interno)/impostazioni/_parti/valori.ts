// Nomi e piccole regole delle Impostazioni, senza dipendere dal server: nomi leggibili di tabelle,
// eventi, canali e azioni del registro; i campi di una voce del registro con il prima e il dopo;
// le istruzioni per collegare Claude con un token; le schede in testa alle pagine.
import type { Scheda, Tono } from "@/ui";
import { ASSENTE, formatoNumero } from "@/lib/formato";
import { etichettaDa } from "../parametri/forme";

/** Le parti delle Impostazioni, nell'ordine del menu. Utenti e inviti e chiavi di cifratura solo per l'amministratore. */
export function schedeImpostazioni(eAdmin: boolean): Scheda[] {
  return [
    { etichetta: "Parametri", href: "/impostazioni/parametri" },
    ...(eAdmin ? [{ etichetta: "Utenti e inviti", href: "/impostazioni/utenti" }] : []),
    { etichetta: "Token MCP", href: "/impostazioni/token" },
    { etichetta: "Registro attività", href: "/impostazioni/registro" },
    { etichetta: "Privacy", href: "/impostazioni/privacy" },
    ...(eAdmin ? [{ etichetta: "Chiavi di cifratura", href: "/impostazioni/chiavi" }] : []),
  ];
}

// ── Registro ─────────────────────────────────────────────────────────────────────────────────

export const NOMI_TABELLE: Readonly<Record<string, string>> = {
  amministratori: "Amministratori",
  profili: "Persone con accesso",
  inviti: "Inviti",
  parametri: "Parametri",
  token_mcp: "Token MCP",
  contatti: "Rubrica",
  contatti_riservati: "Dati riservati delle persone",
  contatti_storico: "Storico dei contatti",
  collegamenti: "Collegamenti",
  note_ai: "Note AI",
  beni: "Immobili",
  beni_riservati: "Dati riservati degli immobili",
  annunci: "Annunci",
  checklist_voci: "Checklist",
  sopralluoghi: "Sopralluoghi",
  lotti: "Lotti d'asta",
  esiti_asta: "Esiti delle aste",
  calcoli: "Calcoli ROI",
  operazioni: "Operazioni",
  operazioni_gate: "Gate delle operazioni",
  unita: "Unità",
  ripartizioni: "Ripartizioni",
  attivita: "Attività",
  salvadanai: "Salvadanai",
  movimenti: "Movimenti",
  quadrature: "Quadrature",
  estratti_conto: "Estratti conto",
  righe_estratto: "Righe degli estratti conto",
  posizioni: "Posizioni degli investitori",
  flussi: "Flussi degli investitori",
  posizioni_note: "Note delle posizioni",
  flussi_note: "Note dei flussi",
  stime_posizioni: "Stime delle posizioni",
  cantieri: "Cantieri",
  cantieri_assegnazioni: "Persone dei cantieri",
  clienti_renovation: "Clienti Renovation",
  offerte_renovation: "Offerte Renovation",
  offerte_righe: "Righe delle offerte",
  incarichi: "Incarichi",
  incarichi_tranche: "Tranche degli incarichi",
  computo_voci: "Computo",
  preventivi: "Preventivi",
  preventivi_voci: "Voci dei preventivi",
  prezziario: "Prezziario",
  sal: "SAL",
  sal_voci: "Voci dei SAL",
  varianti: "Varianti",
  pagamenti: "Pagamenti",
  diario: "Diario di cantiere",
  documenti: "Documenti",
  fatture: "Fatture",
  fatture_righe: "Righe delle fatture",
  scadenze: "Scadenze",
  importazioni: "Importazioni",
  richieste: "Richieste dal sito",
  iscritti: "Iscritti agli avvisi",
  immobili: "Immobili del sito",
  progetti: "Progetti del sito",
  eventi: "Eventi",
};

/**
 * Gli eventi che registra_evento accetta, con il nome da leggere. Un evento senza nome qui non si
 * può filtrare nel registro (il filtro accetta solo queste chiavi): una prova confronta l'elenco
 * con l'ultima versione di registra_evento nelle migrazioni.
 */
export const NOMI_EVENTI: Readonly<Record<string, string>> = {
  accesso: "Accesso",
  accesso_negato: "Accesso negato",
  uscita: "Uscita",
  uscita_ovunque: "Uscita da tutti i dispositivi",
  mfa_attivata: "Seconda verifica attivata",
  mfa_verificata: "Seconda verifica fatta",
  mfa_azzerata: "Seconda verifica azzerata",
  password_cambiata: "Password cambiata",
  invito_inviato: "Invito mandato",
  invito_accettato: "Invito accettato",
  token_creato: "Token MCP creato",
  token_revocato: "Token MCP revocato",
  esportazione_dati: "Esportazione di dati personali",
  cancellazione_dati: "Cancellazione di dati personali",
  file_scaricato: "File scaricato",
  importazione: "Importazione",
  blocco_accesso: "Accesso bloccato",
  mfa_negata: "Codice della seconda verifica sbagliato",
  token_rifiutato: "Token MCP rifiutato",
  permesso_negato: "Pagina o comando non permesso",
  chiavi_ricifrate: "Dati riservati ricifrati con la chiave attiva",
  richiesta_dati: "Richiesta dei propri dati",
};

/** L'evento della richiesta dei propri dati dall'area riservata (0036): il filtro rapido dell'amministratore. */
export const EVENTO_RICHIESTA_DATI = "richiesta_dati";

export const NOMI_CANALI: Readonly<Record<string, string>> = { web: "Web", mcp: "Claude (MCP)", sistema: "Sistema" };

export const NOMI_AZIONI: Readonly<Record<string, string>> = {
  inserimento: "Inserimento",
  modifica: "Modifica",
  cancellazione: "Cancellazione",
  evento: "Evento",
};

export function nomeTabella(tabella: string): string {
  return NOMI_TABELLE[tabella] ?? etichettaDa(tabella);
}

export function nomeEvento(evento: string | null): string {
  if (!evento) return "Evento";
  return NOMI_EVENTI[evento] ?? etichettaDa(evento);
}

/** Che cosa è successo, in poche parole: «Modifica · Immobili», «Token MCP creato». */
export function cosaESuccesso(voce: { azione: string; evento: string | null; tabella: string }): string {
  if (voce.azione === "evento") return nomeEvento(voce.evento);
  return `${NOMI_AZIONI[voce.azione] ?? voce.azione} · ${nomeTabella(voce.tabella)}`;
}

/** Le colonne che il registro non tiene comunque (D-registro): si saltano anche nel dettaglio. */
const COLONNE_TECNICHE = new Set(["aggiornato_il", "testo_ricerca"]);

/** Il valore che il registro scrive al posto di un dato personale. */
export const NASCOSTO = "***";

/** I nomi dei dettagli degli eventi e delle colonne che etichettaDa non saprebbe dire bene. */
export const ETICHETTE_CAMPI: Readonly<Record<string, string>> = {
  token: "Token",
  permesso: "Permesso",
  giorni: "Durata in giorni",
  utente: "Persona",
  utente_id: "Persona",
  motivo: "Motivo",
  invito: "Invito",
  ruolo: "Ruolo",
  contatto: "Scheda in rubrica",
  contatto_id: "Scheda in rubrica",
  esito: "Esito",
  fonte: "Fonte",
  richieste: "Richieste dal sito",
  iscritti: "Iscritti agli avvisi",
  bene_id: "Immobile",
  operazione_id: "Operazione",
  cantiere_id: "Cantiere",
  controparte_id: "Controparte",
  beneficiario_id: "Beneficiario",
  creato_da: "Creato da",
  invitato_da: "Invitato da",
  note_mie: "Note mie",
  valido_dal: "Valido dal",
};

export function etichettaCampo(campo: string): string {
  return ETICHETTE_CAMPI[campo] ?? etichettaDa(campo);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Il collegamento di un valore del registro che è la chiave di un'altra scheda (la persona di un
 * token, il contatto di un'esportazione, l'immobile di un lotto): solo percorsi interni, e la
 * scheda di una persona con accesso solo per l'amministratore, l'unico che la apre.
 */
export function collegamentoDettaglio(campo: string, valore: unknown, eAdmin: boolean): string | null {
  if (typeof valore !== "string" || !UUID.test(valore)) return null;
  if (["utente", "utente_id", "invitato_da", "creato_da"].includes(campo)) return eAdmin ? `/impostazioni/utenti/${valore}` : null;
  if (["contatto", "contatto_id", "controparte_id", "beneficiario_id"].includes(campo)) return `/rubrica/${valore}`;
  if (campo === "bene_id") return `/immobili/${valore}`;
  if (campo === "operazione_id") return `/operazioni/${valore}`;
  if (campo === "cantiere_id") return `/cantieri/${valore}`;
  return null;
}

export interface CampoRegistro {
  campo: string;
  etichetta: string;
  prima: unknown;
  dopo: unknown;
}

/**
 * I campi di una voce del registro con il valore di prima e di dopo: per una modifica solo
 * quelli cambiati (il registro tiene solo quelli), per inserimenti ed eventi il dopo, per le
 * cancellazioni il prima. L'ordine è quello della riga. Niente da coprire: il registro lo leggono
 * solo gli interni, che leggono anche le Note mie (D-006 vieta di scriverle, non di leggerle), e le
 * colonne personali dei trigger (nomi, recapiti, dati riservati) il database le scrive già come
 * «***». Gli altri campi restano in chiaro: lo dicono le pagine del registro e della privacy.
 */
export function campiDelRegistro(prima: unknown, dopo: unknown): CampoRegistro[] {
  const vecchio = eOggetto(prima) ? prima : {};
  const nuovo = eOggetto(dopo) ? dopo : {};
  const chiavi = [...new Set([...Object.keys(nuovo), ...Object.keys(vecchio)])].filter((chiave) => !COLONNE_TECNICHE.has(chiave));
  return chiavi.map((campo) => ({ campo, etichetta: etichettaCampo(campo), prima: vecchio[campo], dopo: nuovo[campo] }));
}

const PERCORSI_RIGA = { bene: "/immobili", operazione: "/operazioni", cantiere: "/cantieri", contatto: "/rubrica" } as const;

/** La scheda della riga di una voce del registro (immobile, operazione, cantiere, persona), se c'è. */
export function collegamentoRiga(voce: { tipoRiga: keyof typeof PERCORSI_RIGA | null; rigaId: string | null }): string | null {
  if (!voce.tipoRiga || !voce.rigaId) return null;
  return `${PERCORSI_RIGA[voce.tipoRiga]}/${voce.rigaId}`;
}

function eOggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

/** true se il valore va mostrato come testo strutturato (oggetti ed elenchi del JSON). */
export function eStruttura(valore: unknown): boolean {
  return typeof valore === "object" && valore !== null;
}

/** Un valore del registro come si legge: «—» se manca, «sì» e «no», numeri all'italiana, JSON impaginato. */
export function testoValore(valore: unknown): string {
  if (valore === undefined || valore === null || valore === "") return ASSENTE;
  if (valore === NASCOSTO) return "nascosto (dato personale)";
  if (typeof valore === "boolean") return valore ? "sì" : "no";
  if (typeof valore === "number") return formatoNumero(valore, { decimali: 6, minimiDecimali: 0 });
  if (typeof valore === "string") return valore;
  return JSON.stringify(valore, null, 2);
}

// ── Stati e toni ─────────────────────────────────────────────────────────────────────────────

export const STATI_INVITO: Readonly<Record<"in_attesa" | "accettato" | "revocato" | "scaduto", { nome: string; tono: Tono }>> = {
  in_attesa: { nome: "In attesa", tono: "attenzione" },
  accettato: { nome: "Accettato", tono: "positivo" },
  revocato: { nome: "Revocato", tono: "spento" },
  scaduto: { nome: "Scaduto", tono: "spento" },
};

export const STATI_TOKEN: Readonly<Record<"attivo" | "scaduto" | "revocato", { nome: string; tono: Tono }>> = {
  attivo: { nome: "Attivo", tono: "positivo" },
  scaduto: { nome: "Scaduto", tono: "spento" },
  revocato: { nome: "Revocato", tono: "spento" },
};

export const STATI_MFA: Readonly<Record<"attiva" | "azzerata" | "non_risulta", { nome: string; tono: Tono }>> = {
  attiva: { nome: "Attiva", tono: "positivo" },
  azzerata: { nome: "Azzerata", tono: "attenzione" },
  non_risulta: { nome: "Non risulta", tono: "neutro" },
};

export const NOMI_LINGUE_PROFILO: Readonly<Record<"it" | "en", string>> = { it: "Italiano", en: "Inglese" };

// ── Token MCP ────────────────────────────────────────────────────────────────────────────────

export const PERMESSI_TOKEN = ["lettura", "scrittura"] as const;
export type PermessoToken = (typeof PERMESSI_TOKEN)[number];

export const NOMI_PERMESSI: Readonly<Record<PermessoToken, string>> = { lettura: "Solo lettura", scrittura: "Lettura e scrittura" };

/** Le durate proposte per un token nuovo, in giorni (il database ne accetta al massimo 366). */
export const DURATE_TOKEN = ["30", "90", "180", "365"] as const;
export type DurataToken = (typeof DURATE_TOKEN)[number];

export const NOMI_DURATE: Readonly<Record<DurataToken, string>> = { "30": "30 giorni", "90": "3 mesi", "180": "6 mesi", "365": "1 anno" };

export interface IstruzioniMcp {
  url: string;
  intestazione: string;
  comando: string;
  configurazione: string;
}

/** Come collegare Claude al gestionale con un token: indirizzo, intestazione, comando e configurazione. */
export function istruzioniMcp(indirizzo: string, token: string): IstruzioniMcp {
  const url = `${indirizzo.replace(/\/+$/, "")}/api/mcp`;
  const intestazione = `Authorization: Bearer ${token}`;
  return {
    url,
    intestazione,
    comando: `claude mcp add --transport http ragoni-gestionale ${url} --header "${intestazione}"`,
    configurazione: JSON.stringify({ mcpServers: { "ragoni-gestionale": { type: "http", url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
  };
}
