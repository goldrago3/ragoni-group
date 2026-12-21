import "server-only";
// La vetrina del sito pubblico: gli immobili in vendita o in affitto e i progetti fatti, con le
// pagine /immobili/<slug> e /progetti/<slug> del sito. Qui si scrivono e si pubblicano; il sito
// mostra solo quelli pubblicati (la policy per anon, 0002). L'indirizzo (slug) nasce dal titolo
// e non cambia da solo quando il titolo cambia, così i link già mandati restano buoni.
import { slugDa, type Contratto, type Intervento, type StatoVetrina, type TipoVetrina } from "@/app/(interno)/sito/valori";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Transazione } from "@/server/db";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Tabella = "immobili" | "progetti";

/** Uno slug libero: quello scritto, o dal titolo, con -2, -3… se è già preso da un'altra riga. */
async function slugLibero(tx: Transazione, tabella: Tabella, voluto: string, id: string | null): Promise<string> {
  const base = slugDa(voluto) || (tabella === "immobili" ? "immobile" : "progetto");
  const nome = sql.grezzo(`public.${tabella}`);
  for (let n = 1; n < 200; n++) {
    const candidato = n === 1 ? base : `${base.slice(0, 110)}-${n}`;
    const preso = await tx.una(sql`select 1 from ${nome} where slug = ${candidato} and id is distinct from ${id}::uuid`);
    if (!preso) return candidato;
  }
  throw new ErroreDati("regola", "Indirizzo della pagina già usato: scrivine uno diverso.");
}

// ---------------------------------------------------------------------------------------------
// Immobili

export type RigaImmobileSito = {
  id: string;
  slug: string;
  pubblicato: boolean;
  titolo: string;
  contratto: Contratto;
  stato: StatoVetrina;
  citta: string;
  zona: string | null;
  tipo: TipoVetrina;
  mq: number;
  prezzo: number | null;
  pubblicato_il: string;
  foto: number;
};

export type SchedaImmobileSito = RigaImmobileSito & {
  titolo_en: string | null;
  indirizzo: string | null;
  locali: number | null;
  bagni: number | null;
  piano: string | null;
  classe_energetica: string | null;
  sintesi: string;
  sintesi_en: string | null;
  testo: string | null;
  testo_en: string | null;
};

export interface DatiImmobileSito {
  slug?: string | undefined;
  pubblicato: boolean;
  titolo: string;
  titoloEn?: string | undefined;
  contratto: Contratto;
  stato: StatoVetrina;
  citta: string;
  zona?: string | undefined;
  indirizzo?: string | undefined;
  tipo: TipoVetrina;
  mq: number;
  locali?: number | undefined;
  bagni?: number | undefined;
  piano?: string | undefined;
  classeEnergetica?: string | undefined;
  prezzo?: number | undefined;
  sintesi: string;
  sintesiEn?: string | undefined;
  testo?: string | undefined;
  testoEn?: string | undefined;
  pubblicatoIl?: string | undefined;
}

const COLONNE_IMMOBILE = sql`i.id, i.slug, i.pubblicato, i.titolo, i.contratto, i.stato, i.citta, i.zona, i.tipo, i.mq::float8 as mq,
  i.prezzo::float8 as prezzo, i.pubblicato_il::text as pubblicato_il,
  (select count(*)::int from public.immobili_foto f where f.immobile_id = i.id) as foto`;

export async function elencoImmobiliSito(utente: Utente): Promise<RigaImmobileSito[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<RigaImmobileSito>(sql`select ${COLONNE_IMMOBILE} from public.immobili i order by i.pubblicato desc, i.pubblicato_il desc, i.titolo, i.id`),
  );
}

export async function schedaImmobileSito(utente: Utente, id: string): Promise<SchedaImmobileSito | null> {
  if (!ID.test(id)) return null;
  return comeUtente(utente, (tx) =>
    tx.una<SchedaImmobileSito>(sql`
      select ${COLONNE_IMMOBILE}, i.titolo_en, i.indirizzo, i.locali, i.bagni, i.piano, i.classe_energetica,
        i.sintesi, i.sintesi_en, i.testo, i.testo_en
      from public.immobili i where i.id = ${id}
    `),
  );
}

/** Crea (senza id) o salva un immobile della vetrina. */
export async function scriviImmobileSito(utente: Utente, id: string | null, d: DatiImmobileSito): Promise<{ id: string; slug: string; titolo: string }> {
  if (id !== null && !ID.test(id)) throw new ErroreDati("non_trovato", "Immobile non trovato.");
  return comeUtente(utente, async (tx) => {
    let slug: string;
    if (d.slug) slug = await slugLibero(tx, "immobili", d.slug, id);
    else if (id) {
      const prima = await tx.una<{ slug: string }>(sql`select slug from public.immobili where id = ${id}`);
      if (!prima) throw new ErroreDati("non_trovato", "Immobile non trovato.");
      slug = prima.slug;
    } else slug = await slugLibero(tx, "immobili", d.titolo, null);
    const valori = sql`${slug}, ${d.pubblicato}, ${d.titolo}, ${d.titoloEn ?? null}, ${d.contratto}, ${d.stato}, ${d.citta}, ${d.zona ?? null},
      ${d.indirizzo ?? null}, ${d.tipo}, ${d.mq}, ${d.locali ?? null}, ${d.bagni ?? null}, ${d.piano ?? null}, ${d.classeEnergetica ?? null},
      ${d.prezzo ?? null}, ${d.sintesi}, ${d.sintesiEn ?? null}, ${d.testo ?? null}, ${d.testoEn ?? null}, coalesce(${d.pubblicatoIl ?? null}::date, current_date)`;
    const colonne = sql`slug, pubblicato, titolo, titolo_en, contratto, stato, citta, zona, indirizzo, tipo, mq, locali, bagni, piano,
      classe_energetica, prezzo, sintesi, sintesi_en, testo, testo_en, pubblicato_il`;
    const riga = id
      ? await tx.una<{ id: string; slug: string; titolo: string }>(sql`update public.immobili set (${colonne}) = (${valori}) where id = ${id} returning id, slug, titolo`)
      : await tx.una<{ id: string; slug: string; titolo: string }>(sql`insert into public.immobili (${colonne}) values (${valori}) returning id, slug, titolo`);
    if (!riga) throw new ErroreDati(id ? "non_trovato" : "permesso", id ? "Immobile non trovato." : "Non puoi aggiungere immobili al sito.");
    return riga;
  });
}

// ---------------------------------------------------------------------------------------------
// Progetti

export type RigaProgettoSito = {
  id: string;
  slug: string;
  pubblicato: boolean;
  titolo: string;
  citta: string;
  intervento: Intervento;
  mq: number;
  durata_mesi: number;
  anno: number;
  foto: number;
};

export type SchedaProgettoSito = RigaProgettoSito & {
  titolo_en: string | null;
  unita_prima: number | null;
  unita_dopo: number | null;
  sintesi: string;
  sintesi_en: string | null;
  testo: string | null;
  testo_en: string | null;
};

export interface DatiProgettoSito {
  slug?: string | undefined;
  pubblicato: boolean;
  titolo: string;
  titoloEn?: string | undefined;
  citta: string;
  intervento: Intervento;
  mq: number;
  durataMesi: number;
  anno: number;
  unitaPrima?: number | undefined;
  unitaDopo?: number | undefined;
  sintesi: string;
  sintesiEn?: string | undefined;
  testo?: string | undefined;
  testoEn?: string | undefined;
}

const COLONNE_PROGETTO = sql`p.id, p.slug, p.pubblicato, p.titolo, p.citta, p.intervento, p.mq::float8 as mq, p.durata_mesi::float8 as durata_mesi,
  p.anno, (select count(*)::int from public.progetti_foto f where f.progetto_id = p.id) as foto`;

export async function elencoProgettiSito(utente: Utente): Promise<RigaProgettoSito[]> {
  return comeUtente(utente, (tx) => tx.righe<RigaProgettoSito>(sql`select ${COLONNE_PROGETTO} from public.progetti p order by p.pubblicato desc, p.anno desc, p.titolo, p.id`));
}

export async function schedaProgettoSito(utente: Utente, id: string): Promise<SchedaProgettoSito | null> {
  if (!ID.test(id)) return null;
  return comeUtente(utente, (tx) =>
    tx.una<SchedaProgettoSito>(sql`
      select ${COLONNE_PROGETTO}, p.titolo_en, p.unita_prima, p.unita_dopo, p.sintesi, p.sintesi_en, p.testo, p.testo_en
      from public.progetti p where p.id = ${id}
    `),
  );
}

export async function scriviProgettoSito(utente: Utente, id: string | null, d: DatiProgettoSito): Promise<{ id: string; slug: string; titolo: string }> {
  if (id !== null && !ID.test(id)) throw new ErroreDati("non_trovato", "Progetto non trovato.");
  if (d.intervento !== "frazionamento" && (d.unitaPrima !== undefined || d.unitaDopo !== undefined)) {
    throw new ErroreDati("regola", "Le unità prima e dopo servono solo ai frazionamenti: toglile, o scegli «Frazionamento».");
  }
  return comeUtente(utente, async (tx) => {
    let slug: string;
    if (d.slug) slug = await slugLibero(tx, "progetti", d.slug, id);
    else if (id) {
      const prima = await tx.una<{ slug: string }>(sql`select slug from public.progetti where id = ${id}`);
      if (!prima) throw new ErroreDati("non_trovato", "Progetto non trovato.");
      slug = prima.slug;
    } else slug = await slugLibero(tx, "progetti", d.titolo, null);
    const colonne = sql`slug, pubblicato, titolo, titolo_en, citta, intervento, mq, durata_mesi, anno, unita_prima, unita_dopo, sintesi, sintesi_en, testo, testo_en`;
    const valori = sql`${slug}, ${d.pubblicato}, ${d.titolo}, ${d.titoloEn ?? null}, ${d.citta}, ${d.intervento}, ${d.mq}, ${d.durataMesi}, ${d.anno},
      ${d.unitaPrima ?? null}, ${d.unitaDopo ?? null}, ${d.sintesi}, ${d.sintesiEn ?? null}, ${d.testo ?? null}, ${d.testoEn ?? null}`;
    const riga = id
      ? await tx.una<{ id: string; slug: string; titolo: string }>(sql`update public.progetti set (${colonne}) = (${valori}) where id = ${id} returning id, slug, titolo`)
      : await tx.una<{ id: string; slug: string; titolo: string }>(sql`insert into public.progetti (${colonne}) values (${valori}) returning id, slug, titolo`);
    if (!riga) throw new ErroreDati(id ? "non_trovato" : "permesso", id ? "Progetto non trovato." : "Non puoi aggiungere progetti al sito.");
    return riga;
  });
}

/** Mette online o toglie dal sito, senza toccare il resto. */
export async function pubblicaVetrina(utente: Utente, tabella: Tabella, id: string, pubblicato: boolean): Promise<{ titolo: string }> {
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Scheda non trovata.");
  const nome = sql.grezzo(`public.${tabella}`);
  const riga = await comeUtente(utente, (tx) => tx.una<{ titolo: string }>(sql`update ${nome} set pubblicato = ${pubblicato} where id = ${id} returning titolo`));
  if (!riga) throw new ErroreDati("non_trovato", "Scheda non trovata.");
  return riga;
}
