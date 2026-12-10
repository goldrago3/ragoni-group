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
//   La conferma si può ripetere (una risposta persa per strada): se la scheda di quella ricevuta
//   c'è già, risponde come la prima volta e il file resta; se chi conferma non la vede più (ha
//   perso il permesso nel frattempo), la conferma è rifiutata ma il file resta lo stesso. I file
//   mandati e mai confermati li toglie la pulizia notturna (togliFileMaiConfermati).
import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { segreto } from "./ambiente";
import {
  archivio,
  type Archivio,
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
import { db, ErroreDati, servizio, sql } from "./db";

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
  /** Quando scade il link per mandare il file (ms). */
  scade: number;
}

/** Dieci minuti dopo la scadenza del link, per finire di mandare un file grande da una connessione lenta. */
const MARGINE_CONFERMA = 600_000;

function firmaPrenotazione(corpo: string): string {
  return createHmac("sha256", segreto()).update(`caricamento:${corpo}`).digest("base64url");
}

function corpoRicevuta(ricevuta: string): unknown {
  try {
    return JSON.parse(Buffer.from(ricevuta.split(".")[0] ?? "", "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Che cosa dice una ricevuta di caricamento, senza controllarne la firma: l'id che avrà il
 * documento e la scadenza, cioè l'ultimo istante (ms) in cui la conferma è accettata. Serve a chi
 * tiene la ricevuta (il sopralluogo, nel telefono) per sapere se il file è già tra i documenti o
 * se conviene ripartire da capo, senza conoscere com'è fatta dentro; la firma la controlla
 * confermaCaricamento. null se non si legge.
 */
export function leggiRicevuta(ricevuta: string): { id: string; scadenza: number } | null {
  const dati = corpoRicevuta(ricevuta);
  if (!dati || typeof dati !== "object" || Array.isArray(dati)) return null;
  const { id, scade } = dati as { id?: unknown; scade?: unknown };
  if (!z.uuid().safeParse(id).success || typeof id !== "string") return null;
  if (typeof scade !== "number" || !Number.isFinite(scade)) return null;
  return { id, scadenza: scade + MARGINE_CONFERMA };
}

/** La prenotazione di una ricevuta firmata dal server; altrimenti «Caricamento non riconosciuto». */
function prenotazioneFirmata(ricevuta: string): Prenotazione {
  const [corpo, firma] = ricevuta.split(".");
  const attesa = corpo ? Buffer.from(firmaPrenotazione(corpo)) : Buffer.alloc(0);
  const data = Buffer.from(firma ?? "");
  if (!corpo || attesa.length !== data.length || !timingSafeEqual(attesa, data)) {
    throw new ErroreDati("regola", "Caricamento non riconosciuto.");
  }
  const prenotazione = corpoRicevuta(ricevuta);
  if (!prenotazione || typeof prenotazione !== "object") throw new ErroreDati("regola", "Caricamento non riconosciuto.");
  return prenotazione as Prenotazione;
}

/** La scheda di questa prenotazione c'è già (stesso id e stesso percorso), vista da chi conferma. */
async function giaConfermata(utente: Utente, p: Prenotazione): Promise<boolean> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`select id from public.documenti where id = ${p.id} and percorso = ${p.percorso}`),
  );
  return riga !== null;
}

/**
 * Il file di questa prenotazione appartiene a una scheda, anche se chi conferma non la vede più:
 * un collaboratore tolto dal cantiere tra due conferme non la rilegge (giaConfermata) e il suo
 * insert fallisce per le policy, non per il doppione. Si guarda col ruolo di servizio, come la
 * pulizia notturna (file_mai_confermati, 0035): una scheda con quel percorso, o qualcosa nel
 * registro per quel documento. Nel dubbio (database che non risponde) il file è di una scheda.
 */
async function fileDiUnaScheda(p: Prenotazione): Promise<boolean> {
  try {
    const database = await db();
    const riga = await database.come(servizio("file di una scheda, prima di toglierlo"), (tx) =>
      tx.una<{ usato: boolean }>(sql`
        select exists (select 1 from public.documenti d where d.percorso = ${p.percorso})
          or exists (select 1 from public.registro r where r.tabella = 'documenti' and r.riga_id = ${p.id}) as usato
      `),
    );
    return riga?.usato !== false;
  } catch {
    return true;
  }
}

/** Il doppione di una scheda di questa stessa prenotazione: l'id e il percorso vengono dalla ricevuta. */
function eDoppioneDellaScheda(errore: unknown): boolean {
  return (
    errore instanceof ErroreDati &&
    errore.codice === "doppione" &&
    (errore.vincolo === "documenti_pkey" || errore.vincolo === "documenti_percorso_key")
  );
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

/**
 * Secondo passo, dopo che il browser ha mandato il file: controlli e scheda. Si può ripetere: se
 * la scheda di questa ricevuta c'è già (la risposta di prima si è persa per strada), risponde con
 * lo stesso id e il file resta dov'è, anche dopo la scadenza. Togliere il file lì lascerebbe una
 * scheda con il link rotto.
 */
export async function confermaCaricamento(utente: Utente, ricevuta: string): Promise<{ id: string }> {
  const p = prenotazioneFirmata(ricevuta);
  if (p.utenteId !== utente.id) throw new ErroreDati("regola", "Caricamento scaduto: riprova.");
  if (await giaConfermata(utente, p)) return { id: p.id };
  if (p.scade + MARGINE_CONFERMA < Date.now()) throw new ErroreDati("regola", "Caricamento scaduto: riprova.");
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
    // Due conferme della stessa ricevuta insieme: l'altra ha scritto la scheda, il file è suo.
    // Vale anche per chi può scrivere la scheda ma non rileggerla (giaConfermata non la vede).
    if (eDoppioneDellaScheda(errore)) return { id: p.id };
    // Il file si toglie subito solo se non è di nessuna scheda; se resta per un dubbio e non lo è
    // davvero, lo toglie la pulizia notturna.
    if (!(await fileDiUnaScheda(p))) await archivio().elimina([p.percorso]).catch(() => {});
    throw errore;
  }
}

/** Quanti file al massimo per notte: la pulizia resta breve, e quelli in più aspettano la notte dopo. */
const FILE_PER_NOTTE = 200;

/**
 * La pulizia notturna dell'archivio (dalla route /api/conservazione): toglie i file mandati con
 * il link firmato e mai confermati, che senza scheda nessuno vede più. Quali sono lo dice il
 * database col ruolo di servizio (file_mai_confermati, 0035: da più di un giorno, con il percorso
 * dei documenti, nessuna scheda né adesso né nel registro); qui si tolgono dall'archivio, l'unico
 * modulo che ci scrive. Restituisce quanti.
 */
export async function togliFileMaiConfermati(deposito: Pick<Archivio, "elimina"> = archivio()): Promise<number> {
  const database = await db();
  const righe = await database.come(servizio("pulizia dei file mai confermati"), (tx) =>
    tx.righe<{ percorso: string }>(sql`select percorso from public.file_mai_confermati(${FILE_PER_NOTTE})`),
  );
  if (righe.length > 0) await deposito.elimina(righe.map((riga) => riga.percorso));
  return righe.length;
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
