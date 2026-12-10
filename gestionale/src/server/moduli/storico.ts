// Lo storico di una riga, dal registro attività: chi ha cambiato che cosa e quando, con il
// valore prima e dopo di ogni campo. Lo leggono solo amministratore e soci (policy del
// registro); per gli altri l'elenco è vuoto. Una scheda può avere accanto tabelle con la stessa
// chiave (le note interne di una posizione, i dati riservati di un immobile): il loro storico
// entra in quello della scheda.
import "server-only";
import { comeUtente, type Utente } from "../contesto";
import { sql } from "../db";

export interface Cambio {
  campo: string;
  prima: unknown;
  dopo: unknown;
}

export interface VoceStorico {
  id: string;
  quando: string;
  chi: string | null;
  canale: "web" | "mcp" | "sistema";
  azione: "inserimento" | "modifica" | "cancellazione" | "evento";
  evento: string | null;
  cambi: Cambio[];
}

/** Campi tecnici che cambiano da soli (o non cambiano mai): nello storico non dicono niente. */
const IGNORATI = new Set(["id", "aggiornato_il", "testo_ricerca", "creato_il", "creato_da", "aggiornato_da"]);

/** I campi cambiati tra prima e dopo (nell'ordine del dopo). */
export function cambiTra(prima: Record<string, unknown> | null, dopo: Record<string, unknown> | null): Cambio[] {
  const chiavi = new Set([...Object.keys(dopo ?? {}), ...Object.keys(prima ?? {})]);
  const cambi: Cambio[] = [];
  for (const campo of chiavi) {
    if (IGNORATI.has(campo)) continue;
    const a = prima?.[campo] ?? null;
    const b = dopo?.[campo] ?? null;
    // «***» prima e dopo: un dato personale cambiato, che il registro non scrive (registra_modifica).
    const nascosto = a === "***" && b === "***";
    if (nascosto || JSON.stringify(a) !== JSON.stringify(b)) cambi.push({ campo, prima: a, dopo: b });
  }
  return cambi;
}

/**
 * Lo storico di una riga. Con più tabelle, la prima è quella della scheda e le altre le stanno
 * accanto con la stessa chiave (per esempio ["posizioni", "posizioni_note"]): creare o togliere
 * una loro riga è una modifica della scheda, e si mostra come tale.
 */
export async function storicoDi(utente: Utente, tabella: string | readonly string[], rigaId: string, limite = 50): Promise<VoceStorico[]> {
  const tabelle = typeof tabella === "string" ? [tabella] : [...tabella];
  const [principale] = tabelle;
  if (principale === undefined || tabelle.some((t) => !/^[a-z_]{1,63}$/.test(t))) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      tabella: string;
      quando: string;
      chi: string | null;
      canale: VoceStorico["canale"];
      azione: VoceStorico["azione"];
      evento: string | null;
      prima: Record<string, unknown> | null;
      dopo: Record<string, unknown> | null;
    }>(sql`
      select r.id::text as id, r.tabella, r.quando::text as quando, p.nome as chi, r.canale, r.azione, r.evento, r.prima, r.dopo
      from public.registro r
      left join public.profili p on p.id = r.utente_id
      where r.tabella = any(${tabelle}::text[]) and r.riga_id = ${rigaId}
      order by r.id desc
      limit ${Math.min(Math.max(limite, 1), 200)}
    `),
  );
  return righe.map((r) => {
    const accanto = r.tabella !== principale && r.azione !== "evento";
    return {
      id: r.id,
      quando: r.quando,
      chi: r.chi,
      canale: r.canale,
      azione: accanto ? "modifica" : r.azione,
      evento: r.evento,
      cambi: r.azione === "modifica" || accanto ? cambiTra(r.prima, r.dopo) : [],
    };
  });
}

export interface NotaAi {
  [chiave: string]: unknown;
  id: string;
  testo: string;
  autore: string;
  creato_il: string;
}

export type LegameNota = { beneId: string } | { operazioneId: string } | { cantiereId: string } | { contattoId: string };

const COLONNE_NOTA = ["n.bene_id", "n.operazione_id", "n.cantiere_id", "n.contatto_id"] as const;

/** Le note AI legate a una scheda, in coda: la più vecchia per prima, come sono state aggiunte. */
export async function noteAiDi(utente: Utente, legame: LegameNota): Promise<NotaAi[]> {
  const [colonna, id] =
    "beneId" in legame
      ? ["n.bene_id", legame.beneId]
      : "operazioneId" in legame
        ? ["n.operazione_id", legame.operazioneId]
        : "cantiereId" in legame
          ? ["n.cantiere_id", legame.cantiereId]
          : ["n.contatto_id", legame.contattoId];
  return comeUtente(utente, (tx) =>
    tx.righe<NotaAi>(sql`
      select n.id, n.testo, n.autore, n.creato_il::text as creato_il
      from public.note_ai n
      where ${sql.colonna(colonna, COLONNE_NOTA)} = ${id}
      order by n.creato_il, n.id
      limit 500
    `),
  );
}
