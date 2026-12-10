// Il sopralluogo da telefono (pagine /sopralluogo): scegliere l'immobile, aprire il sopralluogo,
// salvare note, check list rapida e chi c'era mentre si gira, chiuderlo con giudizio e orari.
// Le foto sono documenti con sopralluogo_id e bene_id (src/server/documenti.ts).
//
// Tutto gira con i permessi di chi usa la pagina: i sopralluoghi li leggono e scrivono solo gli
// interni (policy della 0006); le foto, senza cantiere né operazione, non le vede nessun esterno
// (policy dei documenti). Niente controlli di ruolo qui: decide la RLS, e una scrittura che non
// tocca righe diventa «non trovato».
import "server-only";
import { z } from "zod";
import {
  compilateDa,
  GIUDIZI,
  leggiVerifiche,
  MASSIMO_NOTA_VOCE,
  MASSIMO_NOTE,
  MASSIMO_PRESENTI,
  minutiTra,
  titoloFoto,
  unisciVerifiche,
  VOCI,
  type Giudizio,
  type StatoSopralluogo,
  type VerificheLette,
  type VociCompilate,
} from "@/app/(interno)/sopralluogo/valori";
import { campo } from "@/lib/moduli";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { CON_RISERVATI } from "@/server/beni-riservati";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento } from "@/server/db";
import type { NuovoDocumento } from "@/server/documenti";

// ─── Pezzi di SQL ─────────────────────────────────────────────────────────────────────────

/** Un istante come testo ISO in UTC, con i millesimi: lo leggono <Data> e il browser. */
function iso(colonna: string): Frammento {
  return sql`to_char(${sql.grezzo(colonna)} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

/** Un istante come valore del campo data e ora ('AAAA-MM-GGTHH:MM'), nell'ora di Roma. */
function locale(colonna: string): Frammento {
  return sql`to_char(${sql.grezzo(colonna)} at time zone 'Europe/Rome', 'YYYY-MM-DD"T"HH24:MI')`;
}

/** Un valore del campo data e ora (ora di Roma) come timestamptz; null resta null. */
function istanteRoma(valore: string | undefined | null): Frammento {
  return sql`(${valore ?? null}::timestamp at time zone 'Europe/Rome')`;
}

function giudizioDa(valore: string | null): Giudizio | null {
  return valore && (GIUDIZI as readonly string[]).includes(valore) ? (valore as Giudizio) : null;
}

function jsonDa(testo: string | null): unknown {
  if (!testo) return [];
  try {
    return JSON.parse(testo) as unknown;
  } catch {
    return [];
  }
}

// ─── Schemi dei moduli (le azioni li usano con leggiModulo) ──────────────────────────────

const idSopralluogo = campo.id({ obbligatorio: "Sopralluogo mancante: ricarica la pagina." });

function vuotoComeAssente(valore: unknown): unknown {
  return typeof valore === "string" && valore.trim() === "" ? undefined : valore;
}

const DATA_ORA_SBAGLIATA = "Scrivi data e ora, per esempio 10/12/2026 alle 10:30.";

export const schemaInizio = z.object({
  bene: campo.id({ obbligatorio: "Immobile mancante: sceglilo dalla pagina Sopralluogo." }),
});

export const schemaNote = z.object({ sopralluogo: idSopralluogo, note: campo.testo({ massimo: MASSIMO_NOTE }) });

export const schemaPresenti = z.object({ sopralluogo: idSopralluogo, presenti: campo.testo({ massimo: MASSIMO_PRESENTI }) });

/** Per ogni voce rapida: valore_<chiave> tra i valori della voce, nota_<chiave> breve. */
const campiVerifiche: Record<string, z.ZodType> = {};
for (const voce of VOCI) {
  campiVerifiche[`valore_${voce.chiave}`] = campo.scelta(voce.valori.map((v) => v.valore) as [string, ...string[]]);
  campiVerifiche[`nota_${voce.chiave}`] = campo.testo({ massimo: MASSIMO_NOTA_VOCE });
}
export const schemaVerifiche = z.object({ sopralluogo: idSopralluogo, ...campiVerifiche });

export const schemaConclusione = z
  .object({
    sopralluogo: idSopralluogo,
    giudizio: campo.scelta(GIUDIZI),
    inizio: z.preprocess(
      vuotoComeAssente,
      z.iso
        .datetime({ local: true, error: (problema) => (problema.input === undefined ? "Scrivi l'ora di inizio." : DATA_ORA_SBAGLIATA) })
        .transform((valore) => valore.slice(0, 16)),
    ),
    fine: z.preprocess(
      vuotoComeAssente,
      z.iso
        .datetime({ local: true, error: DATA_ORA_SBAGLIATA })
        .transform((valore) => valore.slice(0, 16))
        .optional(),
    ),
  })
  .superRefine((dati, contesto) => {
    const minuti = minutiTra(dati.inizio, dati.fine);
    if (minuti === null) return;
    if (minuti < 0) contesto.addIssue({ code: "custom", path: ["fine"], message: "La fine viene prima dell'inizio: controlla le ore." });
    else if (minuti > 24 * 60) contesto.addIssue({ code: "custom", path: ["fine"], message: "Più di 24 ore dall'inizio: controlla il giorno della fine." });
  });

/** Le voci compilate dai dati già controllati da schemaVerifiche. */
export function verificheDalModulo(dati: Readonly<Record<string, unknown>>): VociCompilate {
  return compilateDa(dati);
}

// ─── Scelta dell'immobile ─────────────────────────────────────────────────────────────────

export type ImmobileScelta = {
  beneId: string;
  codice: string;
  nome: string;
  canale: string;
  annuncio: { stato: string; prossimaMossa: string | null; quando: string | null } | null;
  lotto: { stato: string; visita: string | null } | null;
  /** L'ultimo sopralluogo concluso. */
  ultimo: { quando: string; giudizio: Giudizio | null } | null;
  /** Un sopralluogo ancora aperto su questo immobile (di chiunque). */
  inCorsoId: string | null;
};

export type SopralluogoAperto = {
  id: string;
  beneId: string;
  codice: string;
  nome: string;
  inizio: string;
  autore: string | null;
  /** L'ha aperto chi guarda. */
  mio: boolean;
  foto: number;
};

export interface SceltaSopralluogo {
  aperti: SopralluogoAperto[];
  /** Lotti d'asta con la visita fissata (o una visita in arrivo), dalla più vicina. */
  visite: ImmobileScelta[];
  /** Immobili «Da vedere» della Pipeline, dalla prossima mossa più vicina. */
  daVedere: ImmobileScelta[];
  /** Gli ultimi visti: gli immobili dei sopralluoghi conclusi più recenti. */
  recenti: ImmobileScelta[];
}

type RigaScelta = {
  bene_id: string;
  codice: string;
  nome: string;
  canale: string;
  annuncio_stato: string | null;
  prossima_mossa: string | null;
  annuncio_quando: string | null;
  lotto_stato: string | null;
  visita: string | null;
  ultimo_quando: string | null;
  ultimo_giudizio: string | null;
  in_corso_id: string | null;
};

type RigaAperta = { id: string; bene_id: string; codice: string; nome: string; inizio: string; autore: string | null; mio: boolean; foto: number };

const COLONNE_SCELTA = sql`b.id as bene_id, b.codice, b.nome, b.canale,
  a.stato as annuncio_stato, a.prossima_mossa, a.quando::text as annuncio_quando,
  l.stato as lotto_stato, ${iso("l.visita")} as visita,
  u.ultimo_quando, u.ultimo_giudizio,
  (select s2.id from public.sopralluoghi s2
    where s2.bene_id = b.id and s2.stato = 'in_corso' order by s2.quando desc limit 1) as in_corso_id`;

// annunci e lotti hanno un bene_id unico: al massimo una riga ciascuno.
const DA_SCELTA = sql`from public.beni b
  left join public.annunci a on a.bene_id = b.id
  left join public.lotti l on l.bene_id = b.id
  left join lateral (
    select s1.quando as ultimo, ${iso("s1.quando")} as ultimo_quando, s1.giudizio as ultimo_giudizio
    from public.sopralluoghi s1
    where s1.bene_id = b.id and s1.stato = 'concluso'
    order by s1.quando desc
    limit 1
  ) u on true`;

function scelta(r: RigaScelta): ImmobileScelta {
  return {
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    canale: r.canale,
    annuncio: r.annuncio_stato ? { stato: r.annuncio_stato, prossimaMossa: r.prossima_mossa, quando: r.annuncio_quando } : null,
    lotto: r.lotto_stato ? { stato: r.lotto_stato, visita: r.visita } : null,
    ultimo: r.ultimo_quando ? { quando: r.ultimo_quando, giudizio: giudizioDa(r.ultimo_giudizio) } : null,
    inCorsoId: r.in_corso_id,
  };
}

/** Ogni immobile una volta sola: la prima lista in cui compare vince. */
function senzaDoppioni(liste: ImmobileScelta[][], giaVisti: Iterable<string>): ImmobileScelta[][] {
  const visti = new Set(giaVisti);
  return liste.map((lista) =>
    lista.filter((i) => {
      if (visti.has(i.beneId)) return false;
      visti.add(i.beneId);
      return true;
    }),
  );
}

/** Che cosa mettere in testa alla pagina Sopralluogo, per chi guarda. */
export async function sceltaSopralluogo(utente: Utente): Promise<SceltaSopralluogo> {
  return comeUtente(utente, async (tx) => {
    const aperti = await tx.righe<RigaAperta>(sql`
      select s.id, s.bene_id, b.codice, b.nome, ${iso("s.quando")} as inizio, p.nome as autore,
        coalesce(s.autore_id = ${utente.id}, false) as mio,
        (select count(*) from public.documenti d where d.sopralluogo_id = s.id and d.mime like 'image/%')::int as foto
      from public.sopralluoghi s
      join public.beni b on b.id = s.bene_id
      left join public.profili p on p.id = s.autore_id
      where s.stato = 'in_corso'
      order by coalesce(s.autore_id = ${utente.id}, false) desc, s.quando desc
      limit 10
    `);
    const visite = await tx.righe<RigaScelta>(sql`
      select ${COLONNE_SCELTA} ${DA_SCELTA}
      where l.id is not null and l.censimento not in ('scartato', 'chiuso')
        and (l.stato = 'visita_fissata'
          or (l.visita >= now() - interval '12 hours' and l.stato not in ('visitato', 'abbandonato', 'aggiudicato', 'non_aggiudicato')))
      order by l.visita asc nulls last, b.codice
      limit 20
    `);
    const daVedere = await tx.righe<RigaScelta>(sql`
      select ${COLONNE_SCELTA} ${DA_SCELTA}
      where a.stato = 'da_vedere'
      order by a.quando asc nulls last, b.codice
      limit 30
    `);
    const recenti = await tx.righe<RigaScelta>(sql`
      select ${COLONNE_SCELTA} ${DA_SCELTA}
      where u.ultimo is not null
      order by u.ultimo desc
      limit 20
    `);
    const [primeVisite = [], primiDaVedere = [], primiRecenti = []] = senzaDoppioni(
      [visite.map(scelta), daVedere.map(scelta), recenti.map(scelta)],
      aperti.map((a) => a.bene_id),
    );
    return {
      aperti: aperti.map((a) => ({ id: a.id, beneId: a.bene_id, codice: a.codice, nome: a.nome, inizio: a.inizio, autore: a.autore, mio: a.mio, foto: a.foto })),
      visite: primeVisite,
      daVedere: primiDaVedere,
      recenti: primiRecenti.slice(0, 8),
    };
  });
}

/** Ricerca per codice («ML-031», «ml31») o per indirizzo, a parole in qualsiasi ordine. */
export async function cercaImmobili(utente: Utente, testo: string, limite = 20): Promise<ImmobileScelta[]> {
  const { termini, codice } = preparaRicerca(testo);
  const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`b.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice ? sql`b.codice = ${codice}` : null;
  const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
  if (!condizione) return [];
  const quanti = Math.min(Math.max(Math.trunc(limite), 1), 50);
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<RigaScelta>(sql`
      select ${COLONNE_SCELTA} ${DA_SCELTA}
      where ${condizione}
      order by (b.codice = ${codice ?? ""}) desc, u.ultimo desc nulls last, b.aggiornato_il desc
      limit ${quanti}
    `),
  );
  return righe.map(scelta);
}

// ─── L'immobile da visitare ───────────────────────────────────────────────────────────────

export type ContattoImmobile = { id: string; nome: string; ruolo: string; telefono: string | null; azienda: string | null };

export type SopralluogoPrecedente = {
  id: string;
  stato: StatoSopralluogo;
  inizio: string;
  fine: string | null;
  giudizio: Giudizio | null;
  autoreId: string | null;
  autore: string | null;
};

export type ImmobileDaVisitare = {
  beneId: string;
  codice: string;
  nome: string;
  canale: string;
  tipologia: string | null;
  piano: string | null;
  mq: number | null;
  /** L'occupazione scritta nella scheda immobile. */
  occupazione: string | null;
  /** Le Note mie dell'amministratore: qui solo da leggere. */
  noteMie: string | null;
  annuncio: { stato: string; prossimaMossa: string | null; quando: string | null } | null;
  lotto: { stato: string; visita: string | null; tribunale: string | null; rge: string | null } | null;
  /** Chi chiamare: il contatto dell'annuncio, custode e delegato del lotto, le persone collegate. */
  contatti: ContattoImmobile[];
  /** I nomi di amministratore e soci, per «Chi c'era». */
  interni: string[];
  /** Gli ultimi sopralluoghi dell'immobile, compresi quelli in corso. */
  sopralluoghi: SopralluogoPrecedente[];
};

type RigaBene = {
  id: string;
  codice: string;
  nome: string;
  canale: string;
  tipologia: string | null;
  piano: string | null;
  mq: number | null;
  occupazione: string | null;
  note_mie: string | null;
  annuncio_stato: string | null;
  prossima_mossa: string | null;
  annuncio_quando: string | null;
  lotto_stato: string | null;
  visita: string | null;
  tribunale: string | null;
  rge: string | null;
};

/** Tutto quello che serve davanti alla porta. null se l'immobile non c'è o non si vede. */
export async function immobileDaVisitare(utente: Utente, beneId: string): Promise<ImmobileDaVisitare | null> {
  return comeUtente(utente, async (tx) => {
    const b = await tx.una<RigaBene>(sql`
      select b.id, b.codice, b.nome, b.canale, b.tipologia, b.piano, b.mq_commerciali::float8 as mq, b.occupazione, br.note_mie,
        a.stato as annuncio_stato, a.prossima_mossa, a.quando::text as annuncio_quando,
        l.stato as lotto_stato, ${iso("l.visita")} as visita, l.tribunale, l.rge
      from public.beni b
      ${CON_RISERVATI}
      left join public.annunci a on a.bene_id = b.id
      left join public.lotti l on l.bene_id = b.id
      where b.id = ${beneId}
    `);
    if (!b) return null;
    // Una persona sola volta, col ruolo più preciso (quello dei collegamenti prima degli altri).
    const contatti = await tx.righe<ContattoImmobile & { ordine: number }>(sql`
      select distinct on (k.id) k.id, k.nome, k.telefono, k.azienda, x.ruolo, x.ordine
      from (
        select c.contatto_id as contatto, c.ruolo, 1 as ordine from public.collegamenti c where c.bene_id = ${beneId}
        union all
        select l.custode_id, 'custode', 2 from public.lotti l where l.bene_id = ${beneId} and l.custode_id is not null
        union all
        select l.delegato_id, 'delegato', 3 from public.lotti l where l.bene_id = ${beneId} and l.delegato_id is not null
        union all
        select a.contatto_id, 'annuncio', 4 from public.annunci a where a.bene_id = ${beneId} and a.contatto_id is not null
      ) x
      join public.contatti k on k.id = x.contatto
      where k.anonimizzato_il is null
      order by k.id, x.ordine
    `);
    const interni = await tx.righe<{ nome: string }>(sql`
      select p.nome from public.profili p
      where p.attivo and p.ruolo in ('amministratore', 'socio')
      order by p.nome
      limit 20
    `);
    const sopralluoghi = await tx.righe<{
      id: string;
      stato: StatoSopralluogo;
      inizio: string;
      fine: string | null;
      giudizio: string | null;
      autore_id: string | null;
      autore: string | null;
    }>(sql`
      select s.id, s.stato, ${iso("s.quando")} as inizio, ${iso("s.fine")} as fine, s.giudizio, s.autore_id, p.nome as autore
      from public.sopralluoghi s
      left join public.profili p on p.id = s.autore_id
      where s.bene_id = ${beneId}
      order by s.quando desc
      limit 10
    `);
    return {
      beneId: b.id,
      codice: b.codice,
      nome: b.nome,
      canale: b.canale,
      tipologia: b.tipologia,
      piano: b.piano,
      mq: b.mq,
      occupazione: b.occupazione,
      noteMie: b.note_mie,
      annuncio: b.annuncio_stato ? { stato: b.annuncio_stato, prossimaMossa: b.prossima_mossa, quando: b.annuncio_quando } : null,
      lotto: b.lotto_stato ? { stato: b.lotto_stato, visita: b.visita, tribunale: b.tribunale, rge: b.rge } : null,
      contatti: contatti
        .sort((x, y) => x.ordine - y.ordine || x.nome.localeCompare(y.nome, "it"))
        .slice(0, 8)
        .map(({ ordine: _ordine, ...c }) => c),
      interni: interni.map((i) => i.nome),
      sopralluoghi: sopralluoghi.map((s) => ({
        id: s.id,
        stato: s.stato,
        inizio: s.inizio,
        fine: s.fine,
        giudizio: giudizioDa(s.giudizio),
        autoreId: s.autore_id,
        autore: s.autore,
      })),
    };
  });
}

// ─── Il sopralluogo ───────────────────────────────────────────────────────────────────────

/**
 * Apre un sopralluogo in corso sull'immobile, con chi lo apre già tra i presenti. Se chi lo apre
 * ne ha già uno aperto lì nelle ultime 12 ore (doppio tocco, pagina ricaricata) riprende quello.
 */
export async function iniziaSopralluogo(utente: Utente, beneId: string): Promise<{ id: string; codice: string; nome: string; ripreso: boolean }> {
  return comeUtente(utente, async (tx) => {
    const bene = await tx.una<{ codice: string; nome: string }>(sql`select codice, nome from public.beni where id = ${beneId}`);
    if (!bene) throw new ErroreDati("non_trovato", "Immobile non trovato.");
    const aperto = await tx.una<{ id: string }>(sql`
      select id from public.sopralluoghi
      where bene_id = ${beneId} and stato = 'in_corso' and autore_id = ${utente.id} and quando > now() - interval '12 hours'
      order by quando desc
      limit 1
    `);
    if (aperto) return { id: aperto.id, codice: bene.codice, nome: bene.nome, ripreso: true };
    const presenti = utente.nome.trim().slice(0, MASSIMO_PRESENTI) || null;
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.sopralluoghi (bene_id, stato, presenti) values (${beneId}, 'in_corso', ${presenti}) returning id
    `);
    if (!nuovo) throw new ErroreDati("permesso");
    return { id: nuovo.id, codice: bene.codice, nome: bene.nome, ripreso: false };
  });
}

export type Sopralluogo = {
  id: string;
  beneId: string;
  codice: string;
  nome: string;
  /** L'occupazione scritta nella scheda immobile, accanto alla voce della check list. */
  occupazioneBene: string | null;
  stato: StatoSopralluogo;
  /** Istanti ISO (UTC). */
  inizio: string;
  fine: string | null;
  /** Gli stessi, come valori del campo data e ora nell'ora di Roma; e l'ora di adesso. */
  inizioLocale: string;
  fineLocale: string | null;
  adessoLocale: string;
  minutiTrascorsi: number;
  /** È cominciato oggi (a Roma). */
  oggi: boolean;
  note: string | null;
  presenti: string | null;
  giudizio: Giudizio | null;
  verifiche: VerificheLette;
  autoreId: string | null;
  autore: string | null;
  foto: number;
  aggiornatoIl: string;
};

type RigaSopralluogo = {
  id: string;
  bene_id: string;
  codice: string;
  nome: string;
  occupazione_bene: string | null;
  stato: StatoSopralluogo;
  inizio: string;
  fine: string | null;
  inizio_locale: string;
  fine_locale: string | null;
  adesso_locale: string;
  minuti_trascorsi: number;
  oggi: boolean;
  note: string | null;
  presenti: string | null;
  giudizio: string | null;
  verifiche: string | null;
  autore_id: string | null;
  autore: string | null;
  foto: number;
  aggiornato_il: string;
};

/** Il sopralluogo, o null se non esiste o non si vede (per chi guarda è lo stesso). */
export async function leggiSopralluogo(utente: Utente, id: string): Promise<Sopralluogo | null> {
  const r = await comeUtente(utente, (tx) =>
    tx.una<RigaSopralluogo>(sql`
      select s.id, s.bene_id, b.codice, b.nome, b.occupazione as occupazione_bene, s.stato,
        ${iso("s.quando")} as inizio, ${iso("s.fine")} as fine,
        ${locale("s.quando")} as inizio_locale, ${locale("s.fine")} as fine_locale, ${locale("now()")} as adesso_locale,
        floor(extract(epoch from now() - s.quando) / 60)::int as minuti_trascorsi,
        (s.quando at time zone 'Europe/Rome')::date = (now() at time zone 'Europe/Rome')::date as oggi,
        s.note, s.presenti, s.giudizio, s.verifiche::text as verifiche, s.autore_id, p.nome as autore,
        (select count(*) from public.documenti d where d.sopralluogo_id = s.id and d.mime like 'image/%')::int as foto,
        ${iso("s.aggiornato_il")} as aggiornato_il
      from public.sopralluoghi s
      join public.beni b on b.id = s.bene_id
      left join public.profili p on p.id = s.autore_id
      where s.id = ${id}
    `),
  );
  if (!r) return null;
  return {
    id: r.id,
    beneId: r.bene_id,
    codice: r.codice,
    nome: r.nome,
    occupazioneBene: r.occupazione_bene,
    stato: r.stato,
    inizio: r.inizio,
    fine: r.fine,
    inizioLocale: r.inizio_locale,
    fineLocale: r.fine_locale,
    adessoLocale: r.adesso_locale,
    minutiTrascorsi: r.minuti_trascorsi,
    oggi: r.oggi,
    note: r.note,
    presenti: r.presenti,
    giudizio: giudizioDa(r.giudizio),
    verifiche: leggiVerifiche(jsonDa(r.verifiche)),
    autoreId: r.autore_id,
    autore: r.autore,
    foto: r.foto,
    aggiornatoIl: r.aggiornato_il,
  };
}

/** Una foto del sopralluogo, per la galleria (il percorso serve solo a firmare il link). */
export type FotoSopralluogo = { id: string; titolo: string; percorso: string; nome_file: string; creato_il: string };

/** Le foto del sopralluogo, dalla prima: le policy dei documenti le mostrano solo agli interni. */
export async function fotoSopralluogo(utente: Utente, sopralluogoId: string): Promise<FotoSopralluogo[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<FotoSopralluogo>(sql`
      select d.id, d.titolo, d.percorso, d.nome_file, ${iso("d.creato_il")} as creato_il
      from public.documenti d
      where d.sopralluogo_id = ${sopralluogoId} and d.mime like 'image/%'
      order by d.creato_il, d.id
      limit 300
    `),
  );
}

async function aggiorna(utente: Utente, id: string, modifica: Frammento): Promise<{ aggiornatoIl: string }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ aggiornato_il: string }>(sql`update public.sopralluoghi set ${modifica} where id = ${id} returning ${iso("aggiornato_il")} as aggiornato_il`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è stato eliminato.");
  return { aggiornatoIl: riga.aggiornato_il };
}

export async function salvaNote(utente: Utente, id: string, note: string | undefined): Promise<{ aggiornatoIl: string }> {
  return aggiorna(utente, id, sql`note = ${note?.slice(0, MASSIMO_NOTE) ?? null}`);
}

export async function salvaPresenti(utente: Utente, id: string, presenti: string | undefined): Promise<{ aggiornatoIl: string }> {
  return aggiorna(utente, id, sql`presenti = ${presenti?.slice(0, MASSIMO_PRESENTI) ?? null}`);
}

/**
 * Salva la check list rapida. Le altre verifiche già scritte (da Claude o da un sopralluogo di
 * prima) restano: la riga si blocca, si legge, si unisce e si riscrive nella stessa transazione.
 */
export async function salvaVerifiche(utente: Utente, id: string, compilate: Readonly<VociCompilate>): Promise<{ aggiornatoIl: string }> {
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<{ verifiche: string }>(sql`select verifiche::text as verifiche from public.sopralluoghi where id = ${id} for update`);
    if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è stato eliminato.");
    const unite = unisciVerifiche(jsonDa(riga.verifiche), compilate);
    const fatto = await tx.una<{ aggiornato_il: string }>(sql`
      update public.sopralluoghi set verifiche = ${JSON.stringify(unite)}::jsonb where id = ${id} returning ${iso("aggiornato_il")} as aggiornato_il
    `);
    if (!fatto) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è stato eliminato.");
    return { aggiornatoIl: fatto.aggiornato_il };
  });
}

export interface Conclusione {
  giudizio?: Giudizio;
  /** 'AAAA-MM-GGTHH:MM', ora di Roma. */
  inizio: string;
  fine?: string;
}

/**
 * Chiude il sopralluogo (o ne corregge giudizio e orari, se è già chiuso). Le ore non possono
 * stare nel futuro (dieci minuti di tolleranza per gli orologi); fine e inizio li controllano lo
 * schema del modulo e il vincolo sopralluoghi_orari.
 */
export async function concludiSopralluogo(
  utente: Utente,
  id: string,
  dati: Conclusione,
): Promise<{ beneId: string; codice: string; nome: string; eraInCorso: boolean }> {
  return comeUtente(utente, async (tx) => {
    const prima = await tx.una<{ stato: StatoSopralluogo; futuro: boolean }>(sql`
      select s.stato,
        (${istanteRoma(dati.inizio)} > now() + interval '10 minutes'
          or coalesce(${istanteRoma(dati.fine)} > now() + interval '10 minutes', false)) as futuro
      from public.sopralluoghi s
      where s.id = ${id}
      for update
    `);
    if (!prima) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è stato eliminato.");
    if (prima.futuro) throw new ErroreDati("regola", "Le ore non possono essere nel futuro: controlla inizio e fine.");
    const riga = await tx.una<{ bene_id: string; codice: string; nome: string }>(sql`
      update public.sopralluoghi s
      set stato = 'concluso', giudizio = ${dati.giudizio ?? null}, quando = ${istanteRoma(dati.inizio)}, fine = ${istanteRoma(dati.fine)}
      from public.beni b
      where s.id = ${id} and b.id = s.bene_id
      returning s.bene_id, b.codice, b.nome
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è stato eliminato.");
    return { beneId: riga.bene_id, codice: riga.codice, nome: riga.nome, eraInCorso: prima.stato === "in_corso" };
  });
}

/** Elimina il sopralluogo. Le foto restano tra i documenti dell'immobile (sopralluogo_id si svuota). */
export async function eliminaSopralluogo(utente: Utente, id: string): Promise<{ beneId: string; codice: string; nome: string; foto: number }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ bene_id: string; codice: string; nome: string; foto: number }>(sql`
      delete from public.sopralluoghi s
      using public.beni b, (select count(*)::int as n from public.documenti d where d.sopralluogo_id = ${id}) f
      where s.id = ${id} and b.id = s.bene_id
      returning s.bene_id, b.codice, b.nome, f.n as foto
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è già stato eliminato.");
  return { beneId: riga.bene_id, codice: riga.codice, nome: riga.nome, foto: riga.foto };
}

// ─── Foto ─────────────────────────────────────────────────────────────────────────────────

/**
 * La scheda di una nuova foto del sopralluogo: titolo numerato, data della visita, legata al
 * sopralluogo e all'immobile, invisibile a collaboratori, investitori e clienti.
 */
export async function documentoFoto(utente: Utente, sopralluogoId: string): Promise<NuovoDocumento> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ bene_id: string; giorno: string; foto: number }>(sql`
      select s.bene_id, ((s.quando at time zone 'Europe/Rome')::date)::text as giorno,
        (select count(*) from public.documenti d where d.sopralluogo_id = s.id)::int as foto
      from public.sopralluoghi s
      where s.id = ${sopralluogoId}
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: forse è stato eliminato.");
  return {
    titolo: titoloFoto(riga.giorno, riga.foto + 1),
    tipo: "foto",
    dataDocumento: riga.giorno,
    beneId: riga.bene_id,
    sopralluogoId,
    visibileCliente: false,
    visibileInvestitori: false,
    visibileCollaboratori: false,
  };
}

/**
 * L'id del documento scritto nella ricevuta di un caricamento diretto (src/server/documenti.ts:
 * corpo in base64url, punto, firma), se si legge. Serve a non confermare due volte la stessa
 * foto quando la risposta della prima conferma si è persa per strada.
 */
export function documentoDellaRicevuta(ricevuta: string): string | null {
  const [corpo] = ricevuta.split(".");
  if (!corpo) return null;
  try {
    const dati: unknown = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8"));
    const id = typeof dati === "object" && dati !== null && "id" in dati ? (dati as { id: unknown }).id : null;
    return typeof id === "string" && z.uuid().safeParse(id).success ? id : null;
  } catch {
    return null;
  }
}

/** Il documento c'è già (e chi chiede lo vede)? */
export async function documentoEsiste(utente: Utente, documentoId: string): Promise<boolean> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ esiste: boolean }>(sql`select exists (select 1 from public.documenti where id = ${documentoId}) as esiste`),
  );
  return riga?.esiste ?? false;
}
