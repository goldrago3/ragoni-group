import "server-only";
// Le foto della vetrina: quelle degli immobili (immobili_foto) e dei progetti (progetti_foto, con
// il momento: prima, dopo o galleria). Il file va nel bucket pubblico «foto» dentro la stessa
// transazione della riga: se il deposito non risponde la riga non resta, e una foto tolta sparisce
// anche dal bucket. L'ordine è la colonna posizione, da 0: la prima foto è la copertina.
import { randomUUID } from "node:crypto";
import { comeUtente, type Utente } from "@/server/contesto";
import { DIMENSIONE_DIRETTA, riconosciTipo } from "@/server/archivio";
import { depositoFoto, type DepositoFoto } from "@/server/archivio/foto";
import { ErroreDati, sql, type Transazione } from "@/server/db";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TabellaVetrina = "immobili" | "progetti";
export const MOMENTI = ["galleria", "prima", "dopo"] as const;
export type Momento = (typeof MOMENTI)[number];
/** Quante foto può avere una scheda: oltre, il sito diventa lento e nessuno le guarda. */
export const MASSIMO_FOTO = 40;

const ESTENSIONE: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export type FotoVetrina = {
  id: string;
  percorso: string;
  alt: string;
  alt_en: string | null;
  posizione: number;
  momento: Momento | null;
  indirizzo: string;
};

type RigaFoto = Omit<FotoVetrina, "indirizzo">;

function nomi(tabella: TabellaVetrina) {
  return tabella === "immobili"
    ? { scheda: sql.grezzo("public.immobili"), foto: sql.grezzo("public.immobili_foto"), chiave: sql.grezzo("immobile_id"), momento: sql.grezzo("null::text") }
    : { scheda: sql.grezzo("public.progetti"), foto: sql.grezzo("public.progetti_foto"), chiave: sql.grezzo("progetto_id"), momento: sql.grezzo("momento") };
}

function controllaId(id: string, messaggio = "Scheda non trovata."): void {
  if (!ID.test(id)) throw new ErroreDati("non_trovato", messaggio);
}

async function righe(tx: Transazione, tabella: TabellaVetrina, schedaId: string): Promise<RigaFoto[]> {
  const n = nomi(tabella);
  return tx.righe<RigaFoto>(sql`
    select id, percorso, alt, alt_en, posizione, ${n.momento} as momento
    from ${n.foto} where ${n.chiave} = ${schedaId}
    order by posizione, creato_il, id
  `);
}

/** Le foto di una scheda, in ordine, con l'indirizzo per mostrarle. */
export async function elencoFotoVetrina(utente: Utente, tabella: TabellaVetrina, schedaId: string, deposito: DepositoFoto = depositoFoto()): Promise<FotoVetrina[]> {
  controllaId(schedaId);
  const elenco = await comeUtente(utente, (tx) => righe(tx, tabella, schedaId));
  return elenco.map((f) => ({ ...f, indirizzo: deposito.indirizzo(f.percorso) }));
}

export interface NuovaFoto {
  alt?: string | undefined;
  altEn?: string | undefined;
  momento?: Momento | undefined;
}

/** Il contenuto è davvero una foto ammessa dal bucket? Restituisce il tipo vero. */
export function controllaFoto(contenuto: Uint8Array, nomeFile: string): string {
  if (contenuto.length === 0) throw new ErroreDati("vincolo", "Il file è vuoto.");
  if (contenuto.length > DIMENSIONE_DIRETTA) throw new ErroreDati("vincolo", "La foto supera i 4 MB.");
  const mime = riconosciTipo(contenuto, nomeFile);
  if (!mime || !ESTENSIONE[mime]) throw new ErroreDati("vincolo", "Sul sito vanno foto JPEG, PNG o WebP.");
  return mime;
}

/** Carica una foto in fondo alla scheda. */
export async function caricaFotoVetrina(
  utente: Utente,
  tabella: TabellaVetrina,
  schedaId: string,
  file: { nome: string; contenuto: Uint8Array },
  dati: NuovaFoto = {},
  deposito: DepositoFoto = depositoFoto(),
): Promise<{ id: string }> {
  controllaId(schedaId);
  const mime = controllaFoto(file.contenuto, file.nome);
  const id = randomUUID();
  const percorso = `${tabella}/${schedaId.toLowerCase()}/${id}.${ESTENSIONE[mime]}`;
  const alt = (dati.alt ?? "").trim().slice(0, 200);
  const altEn = dati.altEn?.trim().slice(0, 200) || null;
  const n = nomi(tabella);
  await comeUtente(utente, async (tx) => {
    const scheda = await tx.una(sql`select 1 from ${n.scheda} where id = ${schedaId} for update`);
    if (!scheda) throw new ErroreDati("non_trovato", "Scheda non trovata.");
    const conto = await tx.una<{ quante: number; prossima: number }>(
      sql`select count(*)::int as quante, coalesce(max(posizione) + 1, 0)::int as prossima from ${n.foto} where ${n.chiave} = ${schedaId}`,
    );
    if ((conto?.quante ?? 0) >= MASSIMO_FOTO) throw new ErroreDati("regola", `Al massimo ${MASSIMO_FOTO} foto per scheda.`);
    const posizione = conto?.prossima ?? 0;
    if (tabella === "immobili") {
      await tx.esegui(sql`
        insert into public.immobili_foto (id, immobile_id, percorso, alt, alt_en, posizione)
        values (${id}, ${schedaId}, ${percorso}, ${alt}, ${altEn}, ${posizione})
      `);
    } else {
      await tx.esegui(sql`
        insert into public.progetti_foto (id, progetto_id, percorso, momento, alt, alt_en, posizione)
        values (${id}, ${schedaId}, ${percorso}, ${dati.momento ?? "galleria"}, ${alt}, ${altEn}, ${posizione})
      `);
    }
    // Dentro la transazione: se il deposito non risponde, la riga non resta.
    await deposito.salva(percorso, file.contenuto, mime);
  });
  return { id };
}

/** Corregge il testo alternativo (e per i progetti il momento) di una foto. */
export async function correggiFotoVetrina(utente: Utente, tabella: TabellaVetrina, fotoId: string, dati: { alt: string; altEn: string; momento?: Momento | undefined }): Promise<void> {
  controllaId(fotoId, "Foto non trovata.");
  const alt = dati.alt.trim().slice(0, 200);
  const altEn = dati.altEn.trim().slice(0, 200) || null;
  const cambiate = await comeUtente(utente, (tx) =>
    tabella === "immobili"
      ? tx.esegui(sql`update public.immobili_foto set alt = ${alt}, alt_en = ${altEn} where id = ${fotoId}`)
      : tx.esegui(sql`update public.progetti_foto set alt = ${alt}, alt_en = ${altEn}, momento = coalesce(${dati.momento ?? null}, momento) where id = ${fotoId}`),
  );
  if (cambiate === 0) throw new ErroreDati("non_trovato", "Foto non trovata.");
}

/** Sposta una foto di un posto (prima o dopo). Le posizioni si rinumerano da 0, senza buchi. */
export async function spostaFotoVetrina(utente: Utente, tabella: TabellaVetrina, fotoId: string, verso: "prima" | "dopo"): Promise<void> {
  controllaId(fotoId, "Foto non trovata.");
  const n = nomi(tabella);
  await comeUtente(utente, async (tx) => {
    const foto = await tx.una<{ scheda: string }>(sql`select ${n.chiave} as scheda from ${n.foto} where id = ${fotoId}`);
    if (!foto) throw new ErroreDati("non_trovato", "Foto non trovata.");
    await tx.una(sql`select 1 from ${n.scheda} where id = ${foto.scheda} for update`);
    const ordine = (await righe(tx, tabella, foto.scheda)).map((f) => f.id);
    const da = ordine.indexOf(fotoId);
    const a = verso === "prima" ? da - 1 : da + 1;
    if (a >= 0 && a < ordine.length) [ordine[da], ordine[a]] = [ordine[a] as string, ordine[da] as string];
    for (const [posizione, id] of ordine.entries()) {
      await tx.esegui(sql`update ${n.foto} set posizione = ${posizione} where id = ${id} and posizione is distinct from ${posizione}`);
    }
  });
}

/** Toglie una foto dalla scheda e dal bucket. */
export async function togliFotoVetrina(utente: Utente, tabella: TabellaVetrina, fotoId: string, deposito: DepositoFoto = depositoFoto()): Promise<void> {
  controllaId(fotoId, "Foto non trovata.");
  const n = nomi(tabella);
  await comeUtente(utente, async (tx) => {
    const tolta = await tx.una<{ percorso: string }>(sql`delete from ${n.foto} where id = ${fotoId} returning percorso`);
    if (!tolta) throw new ErroreDati("non_trovato", "Foto non trovata.");
    await deposito.elimina([tolta.percorso]);
  });
}
