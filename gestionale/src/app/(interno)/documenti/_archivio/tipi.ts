// Costanti e regole pure dell'archivio dei documenti, senza JSX né codice del server: le usano le
// pagine (/documenti e /documenti/[id]), il modulo nel browser, le azioni e le prove.
import { formatoNumero } from "@/lib/formato";

export const PERCORSO_ARCHIVIO = "/documenti";

/**
 * L'archivio filtrato su una persona, con la scelta dei suoi documenti da togliere (solo
 * l'amministratore): ci porta la pagina della cancellazione dei dati (Impostazioni › Privacy),
 * perché cancella_dati_contatto non tocca documenti e file, che possono servire per legge.
 */
export function indirizzoDocumentiDaTogliere(contattoId: string): string {
  return `${PERCORSO_ARCHIVIO}?persona=${encodeURIComponent(contattoId)}&elimina=1`;
}

/** Documenti per pagina nell'elenco. */
export const PER_PAGINA_ARCHIVIO = 50;

/** Il filtro «Chi lo vede» (?visibilita=), con le stesse chiavi del server. */
export const NOMI_VISIBILITA: Record<"cliente" | "investitori" | "collaboratori" | "interni", string> = {
  cliente: "Visibili al cliente",
  investitori: "Visibili agli investitori",
  collaboratori: "Visibili ai collaboratori",
  interni: "Solo per noi",
};

/** I nomi dei campi della modifica, per il riepilogo degli errori. */
export const NOMI_CAMPI_DOCUMENTO: Readonly<Record<string, string>> = {
  titolo: "Titolo",
  tipo: "Tipo",
  dataDocumento: "Data del documento",
  legame: "Riguarda",
  beneId: "Immobile",
  operazioneId: "Operazione",
  cantiereId: "Cantiere",
  contattoId: "Persona",
};

/**
 * Il legame scelto per un documento nuovo, come arriva dall'indirizzo (?legame=cantiere:<id>):
 * il campo nascosto per il modulo di caricamento. null se non è un legame valido.
 */
export const PREFISSI_LEGAME = { bene: "beneId", operazione: "operazioneId", cantiere: "cantiereId", persona: "contattoId" } as const;
export type PrefissoLegame = keyof typeof PREFISSI_LEGAME;

const LEGAME = /^(bene|operazione|cantiere|persona):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export function leggiLegameDocumento(valore: string | undefined): { prefisso: PrefissoLegame; id: string; campo: Record<string, string> } | null {
  const trovato = valore ? LEGAME.exec(valore.toLowerCase()) : null;
  if (!trovato) return null;
  const prefisso = trovato[1] as PrefissoLegame;
  const id = trovato[2] as string;
  return { prefisso, id, campo: { [PREFISSI_LEGAME[prefisso]]: id } };
}

/** «850 kB», «12,4 MB»: il peso di un file come si legge. */
export function pesoFile(byte: number): string {
  if (!Number.isFinite(byte) || byte <= 0) return "0 kB";
  if (byte < 1024 * 1024) return `${formatoNumero(Math.max(1, Math.round(byte / 1024)))} kB`;
  if (byte < 1024 * 1024 * 1024) return `${formatoNumero(byte / (1024 * 1024), { decimali: 1, minimiDecimali: 1 })} MB`;
  return `${formatoNumero(byte / (1024 * 1024 * 1024), { decimali: 1, minimiDecimali: 1 })} GB`;
}

/** Una data 'AAAA-MM-GG' vera (per i filtri dal/al dell'indirizzo), o undefined. */
export function dataValida(valore: string | undefined): string | undefined {
  if (!valore || !/^\d{4}-\d{2}-\d{2}$/.test(valore)) return undefined;
  const data = new Date(`${valore}T00:00:00Z`);
  return Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== valore ? undefined : valore;
}

/** Un id (uuid) dall'indirizzo, o undefined: un filtro sbagliato si ignora. */
export function idValido(valore: string | undefined): string | undefined {
  return valore && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valore) ? valore.toLowerCase() : undefined;
}

/** Chi apre l'archivio: amministratore e soci tutto, i collaboratori i documenti dei loro cantieri. */
export const RUOLI_ARCHIVIO = ["amministratore", "socio", "collaboratore"] as const;

/**
 * I tipi che di norma vanno conservati anche quando una persona chiede di cancellare i suoi dati
 * (le scritture contabili, per esempio, almeno dieci anni; contratti e rogiti a lungo): nella
 * cancellazione insieme partono non spuntati, e la pagina dice perché. Decide l'amministratore,
 * sentito il commercialista.
 */
export const TIPI_DA_CONSERVARE: readonly string[] = ["fattura", "ricevuta", "contratto", "preliminare", "rogito", "estratto_conto", "rendiconto"];

export function daConservare(tipo: string): boolean {
  return TIPI_DA_CONSERVARE.includes(tipo);
}
