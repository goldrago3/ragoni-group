// L'archivio dei documenti: l'elenco di tutti i documenti (per immobile, operazione, cantiere,
// persona, tipo, data e visibilità, con la ricerca a parole), la scheda di un documento, la modifica
// dei dati e la cancellazione. Tutto gira con i permessi di chi chiede (comeUtente): un
// collaboratore vede solo i documenti dei cantieri a cui è assegnato e segnati per i
// collaboratori; i documenti d'identità li vede solo l'amministratore (policy restrittiva della
// 0040, e qui lo stesso filtro, perché un errore in una policy non basti a mostrarli).
// Caricare un documento resta in src/server/documenti.ts (caricaDocumento, preparaCaricamento).
import "server-only";
import { z } from "zod";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { archivio, type Archivio } from "@/server/archivio";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento } from "@/server/db";
import { TIPI_DOCUMENTO, type TipoDocumento } from "@/server/documenti";

/** Chiave nell'indirizzo (?ordina=) → espressione SQL. Solo queste. */
export const ORDINI_ARCHIVIO = {
  data: "coalesce(d.data_documento, d.creato_il::date)",
  titolo: "lower(d.titolo)",
  tipo: "d.tipo",
  peso: "d.dimensione",
  caricato: "d.creato_il",
} as const;
export type OrdineArchivio = keyof typeof ORDINI_ARCHIVIO;

/** Chi, oltre agli interni, può vedere il documento. «interni» = nessun esterno. */
export const VISIBILITA_ARCHIVIO = ["cliente", "investitori", "collaboratori", "interni"] as const;
export type VisibilitaArchivio = (typeof VISIBILITA_ARCHIVIO)[number];

export interface FiltriArchivio {
  testo?: string;
  tipo?: TipoDocumento;
  beneId?: string;
  operazioneId?: string;
  cantiereId?: string;
  contattoId?: string;
  /** Sulla data del documento o, se manca, del caricamento: 'AAAA-MM-GG'. */
  dal?: string;
  al?: string;
  visibilita?: VisibilitaArchivio;
  ordina: OrdineArchivio;
  verso: "asc" | "desc";
  pagina: number;
  perPagina: number;
}

/** Un type, non un'interface: tx.righe<T> vuole T assegnabile a Riga. */
export type RigaArchivio = {
  id: string;
  titolo: string;
  tipo: TipoDocumento;
  nome_file: string;
  mime: string;
  dimensione: number;
  data_documento: string | null;
  creato_il: string;
  visibile_cliente: boolean;
  visibile_investitori: boolean;
  visibile_collaboratori: boolean;
  bene_id: string | null;
  bene_codice: string | null;
  bene_nome: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  operazione_nome: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
  contatto_id: string | null;
  contatto_nome: string | null;
};

export type SchedaDocumento = RigaArchivio & {
  percorso: string;
  impronta: string;
  aggiornato_il: string;
  sopralluogo_id: string | null;
  diario_id: string | null;
  /** Il nome di chi l'ha caricato, se chi guarda può leggerlo (gli interni sì). */
  caricato_da_nome: string | null;
  fatture: { id: string; numero: string; data: string; direzione: "attiva" | "passiva"; ruolo: "xml" | "pdf" }[];
};

const id = z.uuid();

/**
 * Le colonne e i legami. I nomi di immobile, operazione, cantiere e persona arrivano con le policy
 * di chi guarda: un tecnico legge il suo cantiere e il suo immobile, non le operazioni né la
 * rubrica; un'impresa il cantiere solo da cantieri_impresa() (senza il budget).
 */
function colonne(utente: Utente): Frammento {
  const cantiere =
    utente.ruolo === "collaboratore"
      ? sql`coalesce(c.codice, ci.codice) as cantiere_codice, coalesce(c.nome, ci.nome) as cantiere_nome`
      : sql`c.codice as cantiere_codice, c.nome as cantiere_nome`;
  return sql`d.id, d.titolo, d.tipo, d.nome_file, d.mime, d.dimensione::float8 as dimensione,
    d.data_documento::text as data_documento, d.creato_il::text as creato_il,
    d.visibile_cliente, d.visibile_investitori, d.visibile_collaboratori,
    d.bene_id, b.codice as bene_codice, b.nome as bene_nome,
    d.operazione_id, o.codice as operazione_codice, o.nome as operazione_nome,
    d.cantiere_id, ${cantiere},
    d.contatto_id, k.nome as contatto_nome`;
}

function legami(utente: Utente): Frammento {
  const impresa = utente.ruolo === "collaboratore" ? sql`left join public.cantieri_impresa() ci on ci.id = d.cantiere_id` : sql.vuoto;
  return sql`left join public.beni b on b.id = d.bene_id
    left join public.operazioni o on o.id = d.operazione_id
    left join public.cantieri c on c.id = d.cantiere_id
    ${impresa}
    left join public.contatti k on k.id = d.contatto_id`;
}

/** I documenti d'identità: solo per l'amministratore, anche se una policy sbagliasse. */
function soloAmmessi(utente: Utente): Frammento | null {
  return utente.eAdmin ? null : sql`d.tipo <> 'identita'`;
}

function condizioni(utente: Utente, f: Omit<FiltriArchivio, "ordina" | "verso" | "pagina" | "perPagina">): Frammento[] {
  const dove: Frammento[] = [];
  const ammessi = soloAmmessi(utente);
  if (ammessi) dove.push(ammessi);
  if (f.testo) {
    const { termini, codice } = preparaRicerca(f.testo);
    const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`d.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
    // «ml31» cerca anche i documenti dell'immobile, dell'operazione o del cantiere con quel codice.
    const perCodice = codice
      ? sql`(b.codice = ${codice} or o.codice = ${codice} or c.codice = ${codice} or c.codice like ${`${codice}/%`})`
      : null;
    const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
    if (condizione) dove.push(condizione);
  }
  if (f.tipo) dove.push(sql`d.tipo = ${f.tipo}`);
  if (f.beneId && id.safeParse(f.beneId).success) dove.push(sql`d.bene_id = ${f.beneId}`);
  if (f.operazioneId && id.safeParse(f.operazioneId).success) dove.push(sql`d.operazione_id = ${f.operazioneId}`);
  if (f.cantiereId && id.safeParse(f.cantiereId).success) dove.push(sql`d.cantiere_id = ${f.cantiereId}`);
  if (f.contattoId && id.safeParse(f.contattoId).success) dove.push(sql`d.contatto_id = ${f.contattoId}`);
  if (f.dal) dove.push(sql`coalesce(d.data_documento, d.creato_il::date) >= ${f.dal}::date`);
  if (f.al) dove.push(sql`coalesce(d.data_documento, d.creato_il::date) <= ${f.al}::date`);
  switch (f.visibilita) {
    case "cliente":
      dove.push(sql`d.visibile_cliente and d.cantiere_id is not null`);
      break;
    case "investitori":
      dove.push(sql`d.visibile_investitori`);
      break;
    case "collaboratori":
      dove.push(sql`d.visibile_collaboratori and d.cantiere_id is not null`);
      break;
    case "interni":
      dove.push(sql`not d.visibile_cliente and not d.visibile_investitori and (d.cantiere_id is null or not d.visibile_collaboratori)`);
      break;
    default:
      break;
  }
  return dove;
}

function where(dove: Frammento[]): Frammento {
  return dove.length > 0 ? sql`where ${sql.unisci(dove, " and ")}` : sql.vuoto;
}

/** Una pagina dell'archivio e il totale, con i permessi di chi guarda. */
export async function elencoDocumenti(utente: Utente, f: FiltriArchivio): Promise<{ righe: RigaArchivio[]; totale: number; peso: number }> {
  const perPagina = Math.min(Math.max(Math.trunc(f.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(f.pagina), 1);
  const filtro = where(condizioni(utente, f));
  // Un'espressione fissa di ORDINI_ARCHIVIO scelta con una chiave già controllata
  // (sql.colonna vuole un nome semplice, qui ci sono espressioni).
  const ordine = sql.grezzo(ORDINI_ARCHIVIO[f.ordina] ?? ORDINI_ARCHIVIO.data);
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number; peso: number }>(
      sql`select count(*)::int as totale, coalesce(sum(d.dimensione), 0)::float8 as peso from public.documenti d ${legami(utente)} ${filtro}`,
    );
    const righe = await tx.righe<RigaArchivio>(sql`
      select ${colonne(utente)}
      from public.documenti d ${legami(utente)}
      ${filtro}
      order by ${ordine} ${sql.direzione(f.verso)} nulls last, d.creato_il desc, d.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    return { righe, totale: conteggio?.totale ?? 0, peso: conteggio?.peso ?? 0 };
  });
}

/** Una cosa a cui un documento può essere legato, per i filtri e per il caricamento. */
export type VoceLegame = { id: string; codice: string | null; nome: string; documenti: number };

export interface OpzioniArchivio {
  beni: VoceLegame[];
  operazioni: VoceLegame[];
  cantieri: VoceLegame[];
  persone: VoceLegame[];
  /** Quanti documenti per tipo (solo i tipi presenti). */
  tipi: { tipo: TipoDocumento; documenti: number }[];
}

/**
 * Per i filtri: solo le cose che hanno almeno un documento visibile a chi guarda, con quanti.
 * Elenchi brevi anche con una rubrica lunga.
 */
export async function opzioniArchivio(utente: Utente): Promise<OpzioniArchivio> {
  const ammessi = soloAmmessi(utente);
  const filtro = ammessi ? sql`and ${ammessi}` : sql.vuoto;
  return comeUtente(utente, async (tx) => {
    const beni = await tx.righe<VoceLegame>(sql`
      select b.id, b.codice, b.nome, count(*)::int as documenti
      from public.documenti d join public.beni b on b.id = d.bene_id
      where true ${filtro} group by b.id, b.codice, b.nome order by b.codice`);
    const operazioni = await tx.righe<VoceLegame>(sql`
      select o.id, o.codice, o.nome, count(*)::int as documenti
      from public.documenti d join public.operazioni o on o.id = d.operazione_id
      where true ${filtro} group by o.id, o.codice, o.nome order by o.codice`);
    // L'impresa non legge la riga del cantiere: il codice e il nome li dà cantieri_impresa().
    const impresa = utente.ruolo === "collaboratore";
    const cantieri = await tx.righe<VoceLegame>(sql`
      select d.cantiere_id as id,
        max(${impresa ? sql`coalesce(c.codice, ci.codice)` : sql`c.codice`}) as codice,
        coalesce(max(${impresa ? sql`coalesce(c.nome, ci.nome)` : sql`c.nome`}), 'Cantiere') as nome,
        count(*)::int as documenti
      from public.documenti d
      left join public.cantieri c on c.id = d.cantiere_id
      ${impresa ? sql`left join public.cantieri_impresa() ci on ci.id = d.cantiere_id` : sql.vuoto}
      where d.cantiere_id is not null ${filtro}
      group by d.cantiere_id order by 2 nulls last`);
    const persone = await tx.righe<VoceLegame>(sql`
      select k.id, null::text as codice, k.nome, count(*)::int as documenti
      from public.documenti d join public.contatti k on k.id = d.contatto_id
      where true ${filtro} group by k.id, k.nome order by lower(k.nome)`);
    const tipi = await tx.righe<{ tipo: TipoDocumento; documenti: number }>(sql`
      select d.tipo, count(*)::int as documenti from public.documenti d where true ${filtro} group by d.tipo order by d.tipo`);
    return { beni, operazioni, cantieri, persone, tipi };
  });
}

/** Le cose a cui si può legare un documento nuovo, per il caricamento dall'archivio. */
export interface ScelteCaricamento {
  beni: VoceLegame[];
  operazioni: VoceLegame[];
  cantieri: VoceLegame[];
  persone: VoceLegame[];
}

/**
 * Tutte le cose visibili a chi carica (non solo quelle con documenti). Il collaboratore carica solo
 * nei suoi cantieri (policy documenti_caricamento_collaboratori): per lui niente immobili,
 * operazioni né persone. Le persone archiviate o anonimizzate non si propongono.
 */
export async function scelteCaricamento(utente: Utente): Promise<ScelteCaricamento> {
  return comeUtente(utente, async (tx) => {
    if (utente.ruolo === "collaboratore") {
      const cantieri = await tx.righe<VoceLegame>(sql`
        select x.id, x.codice, x.nome, 0 as documenti from (
          select c.id, c.codice, c.nome from public.cantieri c
          union select ci.id, ci.codice, ci.nome from public.cantieri_impresa() ci
        ) x order by x.codice`);
      return { beni: [], operazioni: [], cantieri, persone: [] };
    }
    const beni = await tx.righe<VoceLegame>(sql`select b.id, b.codice, b.nome, 0 as documenti from public.beni b order by b.codice limit 2000`);
    const operazioni = await tx.righe<VoceLegame>(sql`select o.id, o.codice, o.nome, 0 as documenti from public.operazioni o order by o.codice limit 2000`);
    const cantieri = await tx.righe<VoceLegame>(sql`select c.id, c.codice, c.nome, 0 as documenti from public.cantieri c order by c.codice limit 2000`);
    const persone = await tx.righe<VoceLegame>(sql`
      select k.id, null::text as codice, k.nome, 0 as documenti from public.contatti k
      where not k.archiviato and k.anonimizzato_il is null order by lower(k.nome) limit 2000`);
    return { beni, operazioni, cantieri, persone };
  });
}

/** Un documento, o null se non esiste o se chi guarda non lo vede: per lui è uguale. */
export async function schedaDocumento(utente: Utente, idDocumento: string): Promise<SchedaDocumento | null> {
  if (!id.safeParse(idDocumento).success) return null;
  const ammessi = soloAmmessi(utente);
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<Omit<SchedaDocumento, "fatture">>(sql`
      select ${colonne(utente)}, d.percorso, d.impronta, d.aggiornato_il::text as aggiornato_il,
        d.sopralluogo_id, d.diario_id, p.nome as caricato_da_nome
      from public.documenti d ${legami(utente)}
      left join public.profili p on p.id = d.caricato_da
      where d.id = ${idDocumento} ${ammessi ? sql`and ${ammessi}` : sql.vuoto}
    `);
    if (!riga) return null;
    // Le fatture che hanno questo file come XML o PDF: le leggono solo gli interni.
    const fatture = await tx.righe<SchedaDocumento["fatture"][number]>(sql`
      select f.id, f.numero, f.data::text as data, f.direzione,
        case when f.xml_documento_id = ${idDocumento} then 'xml' else 'pdf' end as ruolo
      from public.fatture f
      where f.xml_documento_id = ${idDocumento} or f.pdf_documento_id = ${idDocumento}
      order by f.data desc
    `);
    return { ...riga, fatture };
  });
}

export const schemaModificaDocumento = z
  .object({
    titolo: z.string().trim().min(1, "Scrivi un titolo.").max(200, "Al massimo 200 caratteri."),
    tipo: z.enum(TIPI_DOCUMENTO),
    dataDocumento: z.iso.date().optional(),
    beneId: z.uuid().optional(),
    operazioneId: z.uuid().optional(),
    cantiereId: z.uuid().optional(),
    contattoId: z.uuid().optional(),
    visibileCliente: z.boolean(),
    visibileInvestitori: z.boolean(),
    visibileCollaboratori: z.boolean(),
  })
  .refine((d) => d.beneId || d.operazioneId || d.cantiereId || d.contattoId, {
    message: "Il documento deve riguardare un immobile, un'operazione, un cantiere o una persona.",
    path: ["legame"],
  });
export type ModificaDocumento = z.input<typeof schemaModificaDocumento>;

/**
 * Cambia i dati di un documento (solo interni: per gli altri l'update non tocca righe). Le foto
 * del sopralluogo e del diario tengono i loro legami: si cambiano titolo, tipo, data e visibilità.
 */
export async function modificaDocumento(utente: Utente, idDocumento: string, dati: ModificaDocumento): Promise<{ id: string; titolo: string }> {
  if (!id.safeParse(idDocumento).success) throw new ErroreDati("non_trovato", "Documento non trovato.");
  const d = schemaModificaDocumento.parse(dati);
  if (d.tipo === "identita" && !utente.eAdmin) {
    throw new ErroreDati("permesso", "Solo l'amministratore tiene i documenti d'identità.");
  }
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string; titolo: string }>(sql`
      update public.documenti set
        titolo = ${d.titolo}, tipo = ${d.tipo}, data_documento = ${d.dataDocumento ?? null},
        bene_id = case when sopralluogo_id is null and diario_id is null then ${d.beneId ?? null}::uuid else bene_id end,
        operazione_id = case when sopralluogo_id is null and diario_id is null then ${d.operazioneId ?? null}::uuid else operazione_id end,
        cantiere_id = case when sopralluogo_id is null and diario_id is null then ${d.cantiereId ?? null}::uuid else cantiere_id end,
        contatto_id = case when sopralluogo_id is null and diario_id is null then ${d.contattoId ?? null}::uuid else contatto_id end,
        visibile_cliente = ${d.visibileCliente}, visibile_investitori = ${d.visibileInvestitori},
        visibile_collaboratori = ${d.visibileCollaboratori}
      where id = ${idDocumento}
      returning id, titolo
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Documento non trovato.");
  return riga;
}

export type DocumentoEliminato = { id: string; titolo: string; percorso: string };

/** Al massimo tanti documenti in una volta (la pagina della persona li elenca tutti con le caselle). */
export const MASSIMO_ELIMINABILI = 500;

/**
 * Toglie documenti dall'archivio: le schede e i loro file. Solo l'amministratore (policy
 * documenti_cancellazione_solo_admin, 0040; qui lo diciamo prima, con un messaggio chiaro). Serve
 * anche alla privacy: dall'archivio filtrato per persona l'amministratore sceglie i documenti di
 * quella persona (per esempio quelli d'identità) e li toglie tutti insieme. La cancellazione resta
 * nel registro (trigger documenti_registro). I file si tolgono dentro la transazione: se l'archivio
 * non risponde, le schede restano e si può riprovare; non resta mai una scheda senza il suo file.
 * Le fatture e i movimenti che puntavano al documento restano, senza il file (on delete set null).
 */
export async function eliminaDocumenti(
  utente: Utente,
  ids: readonly string[],
  deposito: Pick<Archivio, "elimina"> = archivio(),
): Promise<DocumentoEliminato[]> {
  if (!utente.eAdmin) throw new ErroreDati("permesso", "Solo l'amministratore elimina i documenti dall'archivio.");
  const validi = [...new Set(ids.filter((x) => id.safeParse(x).success))];
  if (validi.length === 0) throw new ErroreDati("non_trovato", "Nessun documento scelto.");
  if (validi.length > MASSIMO_ELIMINABILI) throw new ErroreDati("vincolo", `Al massimo ${MASSIMO_ELIMINABILI} documenti alla volta.`);
  return comeUtente(utente, async (tx) => {
    const tolti = await tx.righe<DocumentoEliminato>(sql`delete from public.documenti where id = any(${validi}::uuid[]) returning id, titolo, percorso`);
    if (tolti.length === 0) throw new ErroreDati("non_trovato", "Documento non trovato.");
    await deposito.elimina(tolti.map((t) => t.percorso));
    return tolti;
  });
}
