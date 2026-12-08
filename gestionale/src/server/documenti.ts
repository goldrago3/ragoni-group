// Caricare e aprire i documenti. La scheda in public.documenti si scrive e si legge sempre con
// l'identità di chi chiede: se le policy non lo permettono (per esempio un tecnico su un
// cantiere non suo), il file non entra nell'archivio e non se ne ottiene il link.
//
// Due strade per caricare:
// - fino a 4 MB il file passa dal server (azione del modulo): contenuto controllato,
//   impronta calcolata, scheda e file salvati insieme;
// - oltre, fino a 50 MB, il browser lo manda direttamente all'archivio con un link firmato
//   (Vercel non accetta richieste più grandi); poi il server lo rilegge, lo controlla allo
//   stesso modo e solo allora scrive la scheda. Se il controllo non passa, il file si toglie.
import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { segreto } from "./ambiente";
import {
  archivio,
  DIMENSIONE_DIRETTA,
  DIMENSIONE_MASSIMA,
  DURATA_LINK,
  estensioneCoerente,
  eMimeAmmesso,
  nomeFileSicuro,
  percorsoDocumento,
  riconosciTipo,
  siMostra,
  type AmbitoArchivio,
} from "./archivio";
import { comeUtente, type Utente } from "./contesto";
import { ErroreDati, sql } from "./db";

export const TIPI_DOCUMENTO = [
  "contratto", "preliminare", "rogito", "perizia", "avviso_vendita", "visura", "planimetria",
  "ape", "titolo_edilizio", "condominio", "preventivo", "computo", "sal", "variante",
  "fattura", "ricevuta", "foto", "identita", "estratto_conto", "rendiconto", "corrispondenza", "altro",
] as const;
export type TipoDocumento = (typeof TIPI_DOCUMENTO)[number];

export const NOMI_TIPI_DOCUMENTO: Record<TipoDocumento, string> = {
  contratto: "Contratto",
  preliminare: "Preliminare",
  rogito: "Rogito",
  perizia: "Perizia",
  avviso_vendita: "Avviso di vendita",
  visura: "Visura",
  planimetria: "Planimetria",
  ape: "APE",
  titolo_edilizio: "Titolo edilizio",
  condominio: "Condominio",
  preventivo: "Preventivo",
  computo: "Computo",
  sal: "SAL",
  variante: "Variante",
  fattura: "Fattura",
  ricevuta: "Ricevuta",
  foto: "Foto",
  identita: "Documento d'identità",
  estratto_conto: "Estratto conto",
  rendiconto: "Rendiconto",
  corrispondenza: "Corrispondenza",
  altro: "Altro",
};

const idFacoltativo = z.uuid().optional();

export const schemaNuovoDocumento = z
  .object({
    titolo: z.string().trim().min(1, "Scrivi un titolo.").max(200),
    tipo: z.enum(TIPI_DOCUMENTO),
    dataDocumento: z.iso.date().optional(),
    beneId: idFacoltativo,
    operazioneId: idFacoltativo,
    cantiereId: idFacoltativo,
    contattoId: idFacoltativo,
    sopralluogoId: idFacoltativo,
    diarioId: idFacoltativo,
    visibileCliente: z.boolean().default(false),
    visibileInvestitori: z.boolean().default(false),
    visibileCollaboratori: z.boolean().default(true),
  })
  .refine((d) => d.beneId || d.operazioneId || d.cantiereId || d.contattoId, {
    message: "Il documento deve riguardare un immobile, un'operazione, un cantiere o una persona.",
  });
export type NuovoDocumento = z.input<typeof schemaNuovoDocumento>;
type DocumentoValido = z.output<typeof schemaNuovoDocumento>;

/** La cartella dell'archivio: la più specifica tra quelle a cui il documento appartiene. */
function ambitoDi(d: DocumentoValido): { ambito: AmbitoArchivio; id: string } {
  if (d.diarioId) return { ambito: "diario", id: d.diarioId };
  if (d.sopralluogoId) return { ambito: "sopralluoghi", id: d.sopralluogoId };
  if (d.cantiereId) return { ambito: "cantieri", id: d.cantiereId };
  if (d.operazioneId) return { ambito: "operazioni", id: d.operazioneId };
  if (d.beneId) return { ambito: "beni", id: d.beneId };
  return { ambito: "contatti", id: d.contattoId as string };
}

/** Il contenuto passa i controlli? Restituisce il tipo vero e l'impronta. */
function controllaContenuto(contenuto: Uint8Array, nomeFile: string): { mime: string; impronta: string } {
  if (contenuto.length === 0) throw new ErroreDati("vincolo", "Il file è vuoto.");
  if (contenuto.length > DIMENSIONE_MASSIMA) throw new ErroreDati("vincolo", "Il file supera i 50 MB.");
  const mime = riconosciTipo(contenuto, nomeFile);
  if (!mime) {
    throw new ErroreDati("vincolo", "Tipo di file non ammesso: PDF, immagini, Word, Excel, XML, CSV o testo.");
  }
  if (!estensioneCoerente(nomeFile, mime)) {
    throw new ErroreDati("vincolo", "Il nome del file non corrisponde al suo contenuto.");
  }
  return { mime, impronta: createHash("sha256").update(contenuto).digest("hex") };
}

async function inserisciScheda(
  utente: Utente,
  id: string,
  d: DocumentoValido,
  file: { percorso: string; nomeFile: string; mime: string; dimensione: number; impronta: string },
  dopo?: () => Promise<void>,
): Promise<void> {
  await comeUtente(utente, async (tx) => {
    await tx.esegui(sql`
      insert into public.documenti (
        id, titolo, tipo, percorso, nome_file, mime, dimensione, impronta, data_documento,
        bene_id, operazione_id, cantiere_id, contatto_id, sopralluogo_id, diario_id,
        visibile_cliente, visibile_investitori, visibile_collaboratori
      ) values (
        ${id}, ${d.titolo}, ${d.tipo}, ${file.percorso}, ${file.nomeFile}, ${file.mime}, ${file.dimensione},
        ${file.impronta}, ${d.dataDocumento ?? null},
        ${d.beneId ?? null}, ${d.operazioneId ?? null}, ${d.cantiereId ?? null}, ${d.contattoId ?? null},
        ${d.sopralluogoId ?? null}, ${d.diarioId ?? null},
        ${d.visibileCliente}, ${d.visibileInvestitori}, ${d.visibileCollaboratori}
      )
    `);
    // Il file si salva dentro la transazione: se l'archivio non risponde, la scheda non resta.
    if (dopo) await dopo();
  });
}

/** Carica un file piccolo (fino a 4 MB) arrivato al server con un modulo. */
export async function caricaDocumento(utente: Utente, file: File, dati: NuovoDocumento): Promise<{ id: string }> {
  const d = schemaNuovoDocumento.parse(dati);
  if (file.size > DIMENSIONE_DIRETTA) {
    throw new ErroreDati("vincolo", "Il file è più grande di 4 MB: si carica con il caricamento diretto.");
  }
  const contenuto = new Uint8Array(await file.arrayBuffer());
  const nomeFile = nomeFileSicuro(file.name);
  const { mime, impronta } = controllaContenuto(contenuto, nomeFile);
  const id = randomUUID();
  const { ambito, id: idAmbito } = ambitoDi(d);
  const percorso = percorsoDocumento(ambito, idAmbito, id, nomeFile);
  await inserisciScheda(utente, id, d, { percorso, nomeFile, mime, dimensione: contenuto.length, impronta }, () =>
    archivio().salva(percorso, contenuto, mime),
  );
  return { id };
}

// ─── Caricamento diretto dei file grandi ──────────────────────────────────────────────────

interface Prenotazione {
  id: string;
  utenteId: string;
  percorso: string;
  nomeFile: string;
  dati: DocumentoValido;
  scade: number;
}

function firmaPrenotazione(corpo: string): string {
  return createHmac("sha256", segreto()).update(`caricamento:${corpo}`).digest("base64url");
}

const ANNULLA = Symbol("prova-dei-permessi");

/**
 * Primo passo: controlla i dati e il permesso (inserendo la scheda in una transazione che
 * poi si annulla), poi restituisce il link firmato per mandare il file all'archivio e una
 * ricevuta firmata da presentare alla conferma.
 */
export async function preparaCaricamento(
  utente: Utente,
  file: { nome: string; dimensione: number; mime: string },
  dati: NuovoDocumento,
): Promise<{ indirizzo: string; ricevuta: string }> {
  const d = schemaNuovoDocumento.parse(dati);
  if (!Number.isInteger(file.dimensione) || file.dimensione <= 0 || file.dimensione > DIMENSIONE_MASSIMA) {
    throw new ErroreDati("vincolo", "Il file supera i 50 MB.");
  }
  const nomeFile = nomeFileSicuro(file.nome);
  if (!eMimeAmmesso(file.mime) || !estensioneCoerente(nomeFile, file.mime)) {
    throw new ErroreDati("vincolo", "Tipo di file non ammesso: PDF, immagini, Word, Excel, XML, CSV o testo.");
  }
  const id = randomUUID();
  const { ambito, id: idAmbito } = ambitoDi(d);
  const percorso = percorsoDocumento(ambito, idAmbito, id, nomeFile);

  // Prova dei permessi: stessa scheda, poi tutto annullato.
  try {
    await inserisciScheda(
      utente,
      id,
      d,
      { percorso, nomeFile, mime: file.mime, dimensione: file.dimensione, impronta: "0".repeat(64) },
      async () => {
        throw ANNULLA;
      },
    );
  } catch (errore) {
    if (errore !== ANNULLA) throw errore;
  }

  const { indirizzo } = await archivio().linkCaricamento(percorso);
  const prenotazione: Prenotazione = { id, utenteId: utente.id, percorso, nomeFile, dati: d, scade: Date.now() + DURATA_LINK.carica * 1000 };
  const corpo = Buffer.from(JSON.stringify(prenotazione)).toString("base64url");
  return { indirizzo, ricevuta: `${corpo}.${firmaPrenotazione(corpo)}` };
}

/** Secondo passo, dopo che il browser ha mandato il file: controlli e scheda. */
export async function confermaCaricamento(utente: Utente, ricevuta: string): Promise<{ id: string }> {
  const [corpo, firma] = ricevuta.split(".");
  const attesa = corpo ? Buffer.from(firmaPrenotazione(corpo)) : Buffer.alloc(0);
  const data = Buffer.from(firma ?? "");
  if (!corpo || attesa.length !== data.length || !timingSafeEqual(attesa, data)) {
    throw new ErroreDati("regola", "Caricamento non riconosciuto.");
  }
  const p = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")) as Prenotazione;
  // Dieci minuti in più per finire di mandare un file grande da una connessione lenta.
  if (p.utenteId !== utente.id || p.scade + 600_000 < Date.now()) {
    throw new ErroreDati("regola", "Caricamento scaduto: riprova.");
  }
  let contenuto: Uint8Array;
  try {
    contenuto = await archivio().leggi(p.percorso);
  } catch {
    throw new ErroreDati("non_trovato", "Il file non è arrivato all'archivio: riprova.");
  }
  try {
    const { mime, impronta } = controllaContenuto(contenuto, p.nomeFile);
    await inserisciScheda(utente, p.id, p.dati, { percorso: p.percorso, nomeFile: p.nomeFile, mime, dimensione: contenuto.length, impronta });
    return { id: p.id };
  } catch (errore) {
    await archivio().elimina([p.percorso]).catch(() => {});
    throw errore;
  }
}

// ─── Aprire un documento ──────────────────────────────────────────────────────────────────

/**
 * Il link per aprire un documento, se chi chiede lo può vedere. «scarica» registra l'evento
 * nel registro attività; «mostra» (foto in una galleria) no, ma dura comunque pochi minuti.
 */
export async function linkDocumento(utente: Utente, id: string, modo: "scarica" | "mostra"): Promise<string | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const documento = await comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ percorso: string; nome_file: string; mime: string }>(
      sql`select percorso, nome_file, mime from public.documenti where id = ${id}`,
    );
    if (riga && modo === "scarica") {
      await tx.esegui(sql`select public.registra_evento('file_scaricato', ${JSON.stringify({ documento: id })}::jsonb)`);
    }
    return riga;
  });
  if (!documento) return null;
  const allegato = modo === "scarica" || !siMostra(documento.mime);
  return archivio().link(documento.percorso, {
    nomeFile: documento.nome_file,
    secondi: modo === "scarica" ? DURATA_LINK.scarica : DURATA_LINK.mostra,
    allegato,
  });
}

/** I link delle foto di una pagina in una volta sola (già filtrate dalle policy). */
export async function linkFoto(documenti: ReadonlyArray<{ id: string; percorso: string; nome_file: string }>): Promise<Map<string, string>> {
  const mappa = new Map<string, string>();
  await Promise.all(
    documenti.map(async (d) => {
      try {
        mappa.set(d.id, await archivio().link(d.percorso, { nomeFile: d.nome_file, secondi: DURATA_LINK.mostra, allegato: false }));
      } catch {
        // Una foto mancante non deve rompere la pagina.
      }
    }),
  );
  return mappa;
}
