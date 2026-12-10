// La modalità sopralluogo da telefono: la scelta dell'immobile (sopralluoghi in corso, immobili
// da vedere, ultimi visti, ricerca per codice o indirizzo), il sopralluogo con la check list
// rapida, le note, chi c'era, l'ora di inizio e di fine, e le foto, che sono documenti con
// sopralluogo_id e bene_id. Tutto con l'identità di chi chiede: i sopralluoghi sono solo degli
// interni (policy sopralluoghi_interni) e le foto, senza cantiere né visibilità per gli esterni,
// le vedono solo loro (documenti_interni).
import "server-only";
import { randomUUID } from "node:crypto";
import { formatoData } from "@/lib/formato";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";
import type { NuovoDocumento } from "@/server/documenti";
import {
  eGiudizio,
  leggiVerifiche,
  unisciVerifiche,
  type Giudizio,
  type ModificheTaccuino,
  type Verifica,
} from "@/app/(interno)/sopralluogo/valori";

/**
 * Un istante come testo ISO in UTC («2026-12-10T09:32:00Z»): lo leggono uguale il server e tutti
 * i browser (il testo di timestamptz con lo spazio non piace a tutti). Colonne scritte qui, mai
 * dall'utente.
 */
function iso(colonna: string): Frammento {
  return sql.grezzo(`to_char(${colonna} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

/** Un valore del campo data e ora (ora di Roma, «2026-12-10T10:32») come istante. */
function istanteRoma(valore: string): Frammento {
  return sql`(${valore}::timestamp at time zone 'Europe/Rome')`;
}

// ─── Scelta dell'immobile ────────────────────────────────────────────────────────────────────

/** Un immobile da scegliere, con ciò che serve a capire perché è in elenco. */
export type ImmobileDaScegliere = {
  beneId: string;
  codice: string;
  nome: string;
  statoAnnuncio: string | null;
  prossimaMossa: string | null;
  /** 'AAAA-MM-GG': la data della prossima mossa in Pipeline. */
  quandoMossa: string | null;
  statoLotto: string | null;
  /** La visita fissata dell'asta (ISO). */
  visita: string | null;
  ultimoSopralluogo: string | null;
  ultimoGiudizio: string | null;
  /** Il sopralluogo in corso sull'immobile, se c'è: si riprende quello invece di iniziarne un altro. */
  inCorsoId: string | null;
};

export type SopralluogoInCorso = {
  id: string;
  beneId: string;
  codice: string;
  nome: string;
  quando: string;
  autore: string | null;
  foto: number;
  /** Iniziato da chi chiede. */
  mio: boolean;
};

export interface PaginaScelta {
  inCorso: SopralluogoInCorso[];
  daVedere: ImmobileDaScegliere[];
  ultimi: ImmobileDaScegliere[];
  /** Null senza ricerca. */
  risultati: ImmobileDaScegliere[] | null;
}

export const LIMITE_RISULTATI = 20;

const SCELTA = sql`
  b.id as "beneId", b.codice, b.nome,
  a.stato as "statoAnnuncio", a.prossima_mossa as "prossimaMossa", a.quando::text as "quandoMossa",
  l.stato as "statoLotto", ${iso("l.visita")} as visita,
  ultimo.quando as "ultimoSopralluogo", ultimo.giudizio as "ultimoGiudizio",
  corso.id as "inCorsoId"`;

const CONTESTO = sql`
  left join public.annunci a on a.bene_id = b.id
  left join public.lotti l on l.bene_id = b.id
  left join lateral (
    select ${iso("s.quando")} as quando, s.giudizio
    from public.sopralluoghi s where s.bene_id = b.id and not s.in_corso
    order by s.quando desc limit 1
  ) ultimo on true
  left join lateral (
    select s.id from public.sopralluoghi s
    where s.bene_id = b.id and s.in_corso
    order by s.quando desc limit 1
  ) corso on true`;

/** In testa: in Pipeline «Da vedere» e lotti d'asta con la visita fissata. */
const DA_VEDERE = sql`(a.stato = 'da_vedere' or l.stato = 'visita_fissata')`;

const FOTO_DI = sql`(select count(*)::int from public.documenti d where d.sopralluogo_id = s.id and d.mime like 'image/%')`;

/** Ricerca per codice («ml31» trova ML-031) o per parole dell'indirizzo, in qualsiasi ordine. */
function condizioneRicerca(testo: string): Frammento {
  const { termini, codice } = preparaRicerca(testo);
  const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`b.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice ? sql`b.codice = ${codice}` : null;
  const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
  return condizione ?? sql`false`;
}

/** Tutto ciò che serve alla pagina di scelta, in una transazione. Con un testo, la ricerca al posto degli elenchi. */
export async function paginaScelta(utente: Utente, testo?: string): Promise<PaginaScelta> {
  const cercato = testo?.trim();
  return comeUtente(utente, async (tx) => {
    const inCorso = await tx.righe<SopralluogoInCorso>(sql`
      select s.id, s.bene_id as "beneId", b.codice, b.nome, ${iso("s.quando")} as quando, p.nome as autore,
        ${FOTO_DI} as foto, coalesce(s.autore_id = auth.uid(), false) as mio
      from public.sopralluoghi s
      join public.beni b on b.id = s.bene_id
      left join public.profili p on p.id = s.autore_id
      where s.in_corso
      order by s.quando desc
      limit 20
    `);
    if (cercato) {
      const risultati = await tx.righe<ImmobileDaScegliere>(sql`
        select ${SCELTA} from public.beni b ${CONTESTO}
        where ${condizioneRicerca(cercato)}
        order by ${DA_VEDERE} desc nulls last, b.aggiornato_il desc, b.codice
        limit ${LIMITE_RISULTATI}
      `);
      return { inCorso, daVedere: [], ultimi: [], risultati };
    }
    const daVedere = await tx.righe<ImmobileDaScegliere>(sql`
      select ${SCELTA} from public.beni b ${CONTESTO}
      where ${DA_VEDERE}
      order by coalesce(l.visita, a.quando::timestamptz) asc nulls last, b.codice
      limit 30
    `);
    const ultimi = await tx.righe<ImmobileDaScegliere>(sql`
      select ${SCELTA}
      from (
        select distinct on (s.bene_id) s.bene_id, s.quando
        from public.sopralluoghi s
        where not s.in_corso
        order by s.bene_id, s.quando desc
      ) recenti
      join public.beni b on b.id = recenti.bene_id
      ${CONTESTO}
      where corso.id is null
      order by recenti.quando desc
      limit 10
    `);
    return { inCorso, daVedere, ultimi, risultati: null };
  });
}

// ─── L'immobile e il suo contesto ────────────────────────────────────────────────────────────

export type BeneSopralluogo = {
  id: string;
  codice: string;
  nome: string;
  tipologia: string | null;
  piano: string | null;
  mq: number | null;
  occupazione: string | null;
};

export type AnnuncioSopralluogo = { stato: string; prossimaMossa: string | null; quando: string | null; agente: string | null; telefono: string | null };
export type LottoSopralluogo = { stato: string; visita: string | null; custode: string | null; telefono: string | null };

export interface ContestoBene {
  bene: BeneSopralluogo;
  /** In Pipeline, con l'agente da chiamare se alla porta non apre nessuno. */
  annuncio: AnnuncioSopralluogo | null;
  /** All'asta, con il custode. */
  lotto: LottoSopralluogo | null;
  /** La check list documentale (scheda immobile): quante voci, chiuse e con problemi. */
  checklist: { totale: number; chiuse: number; problemi: number };
  /** Nomi da toccare per «Chi c'era»: noi, l'agente, il custode. */
  persone: string[];
}

async function contestoBene(tx: Transazione, beneId: string): Promise<ContestoBene | null> {
  const bene = await tx.una<BeneSopralluogo>(sql`
    select b.id, b.codice, b.nome, b.tipologia, b.piano, b.mq_commerciali::float8 as mq, b.occupazione
    from public.beni b where b.id = ${beneId}
  `);
  if (!bene) return null;
  const annuncio = await tx.una<AnnuncioSopralluogo>(sql`
    select a.stato, a.prossima_mossa as "prossimaMossa", a.quando::text as quando, c.nome as agente, c.telefono
    from public.annunci a left join public.contatti c on c.id = a.contatto_id
    where a.bene_id = ${beneId}
  `);
  const lotto = await tx.una<LottoSopralluogo>(sql`
    select l.stato, ${iso("l.visita")} as visita, c.nome as custode, c.telefono
    from public.lotti l left join public.contatti c on c.id = l.custode_id
    where l.bene_id = ${beneId}
  `);
  const checklist = await tx.una<{ totale: number; chiuse: number; problemi: number }>(sql`
    select count(*)::int as totale,
      count(*) filter (where stato in ('verificato', 'non_serve'))::int as chiuse,
      count(*) filter (where stato = 'problema')::int as problemi
    from public.checklist_voci where bene_id = ${beneId}
  `);
  const squadra = await tx.righe<{ nome: string }>(sql`
    select nome from public.profili where attivo and ruolo in ('amministratore', 'socio') order by nome limit 12
  `);
  const persone = [
    ...squadra.map((p) => p.nome),
    annuncio?.agente ? `${annuncio.agente} (agente)` : null,
    lotto?.custode ? `${lotto.custode} (custode)` : null,
  ].filter((nome): nome is string => Boolean(nome));
  return { bene, annuncio, lotto, checklist: checklist ?? { totale: 0, chiuse: 0, problemi: 0 }, persone: [...new Set(persone)] };
}

export type SopralluogoBreve = {
  id: string;
  quando: string;
  fine: string | null;
  inCorso: boolean;
  giudizio: string | null;
  autore: string | null;
  foto: number;
};

export interface ImmobilePerSopralluogo extends ContestoBene {
  /** Il sopralluogo già in corso sull'immobile (il più recente), da riprendere. */
  inCorso: SopralluogoBreve | null;
  precedenti: SopralluogoBreve[];
}

/** L'immobile da visitare, con quello che serve alla porta; null se non c'è o non si vede. */
export async function immobilePerSopralluogo(utente: Utente, beneId: string): Promise<ImmobilePerSopralluogo | null> {
  return comeUtente(utente, async (tx) => {
    const contesto = await contestoBene(tx, beneId);
    if (!contesto) return null;
    const sopralluoghi = await tx.righe<SopralluogoBreve>(sql`
      select s.id, ${iso("s.quando")} as quando, ${iso("s.fine")} as fine, s.in_corso as "inCorso", s.giudizio,
        p.nome as autore, ${FOTO_DI} as foto
      from public.sopralluoghi s left join public.profili p on p.id = s.autore_id
      where s.bene_id = ${beneId}
      order by s.quando desc
      limit 20
    `);
    const inCorso = sopralluoghi.find((s) => s.inCorso) ?? null;
    return { ...contesto, inCorso, precedenti: sopralluoghi.filter((s) => s.id !== inCorso?.id) };
  });
}

/** La chiave del sopralluogo nuovo, scritta nel modulo: se lo stesso modulo parte due volte, il sopralluogo resta uno. */
export function nuovaChiaveSopralluogo(): string {
  return randomUUID();
}

// ─── Il sopralluogo ──────────────────────────────────────────────────────────────────────────

export type Sopralluogo = {
  id: string;
  beneId: string;
  quando: string;
  /** Iniziato dal telefono e non ancora concluso. */
  inCorso: boolean;
  /** Null mentre è in corso, e nei sopralluoghi scritti senza ora di fine. */
  fine: string | null;
  presenti: string | null;
  note: string | null;
  giudizio: Giudizio | null;
  verifiche: Verifica[];
  autore: string | null;
  aggiornatoIl: string;
};

export type FotoSopralluogo = { id: string; titolo: string; percorso: string; nome_file: string; mime: string; creatoIl: string };

export interface SchedaSopralluogo extends ContestoBene {
  sopralluogo: Sopralluogo;
  /** I documenti legati al sopralluogo (di norma foto), dal primo caricato. */
  foto: FotoSopralluogo[];
}

type RigaSopralluogo = Omit<Sopralluogo, "giudizio" | "verifiche"> & { giudizio: string | null; verifiche: unknown };

/** Il sopralluogo con il suo immobile e le foto; null se non c'è o se chi chiede non lo vede. */
export async function leggiSopralluogo(utente: Utente, id: string): Promise<SchedaSopralluogo | null> {
  return comeUtente(utente, async (tx) => {
    const riga = await tx.una<RigaSopralluogo>(sql`
      select s.id, s.bene_id as "beneId", ${iso("s.quando")} as quando, s.in_corso as "inCorso", ${iso("s.fine")} as fine,
        s.presenti, s.note,
        s.giudizio, s.verifiche, p.nome as autore, ${iso("s.aggiornato_il")} as "aggiornatoIl"
      from public.sopralluoghi s left join public.profili p on p.id = s.autore_id
      where s.id = ${id}
    `);
    if (!riga) return null;
    const contesto = await contestoBene(tx, riga.beneId);
    if (!contesto) return null;
    const foto = await tx.righe<FotoSopralluogo>(sql`
      select d.id, d.titolo, d.percorso, d.nome_file, d.mime, ${iso("d.creato_il")} as "creatoIl"
      from public.documenti d
      where d.sopralluogo_id = ${id}
      order by d.creato_il, d.id
    `);
    const sopralluogo: Sopralluogo = {
      ...riga,
      giudizio: eGiudizio(riga.giudizio) ? riga.giudizio : null,
      verifiche: leggiVerifiche(riga.verifiche),
    };
    return { ...contesto, sopralluogo, foto };
  });
}

export type RiferimentoSopralluogo = { id: string; beneId: string; codice: string; nome: string };

/**
 * Inizia un sopralluogo sull'immobile, adesso. La chiave viene dal modulo: un secondo invio dello
 * stesso modulo (doppio tocco, connessione lenta) ritrova lo stesso sopralluogo invece di farne due.
 * Su un immobile c'è al massimo un sopralluogo in corso (indice della 0034): se un altro l'ha già
 * iniziato si riprende quello (`ripreso`), così foto e note di chi è arrivato insieme stanno nello
 * stesso posto; «Chi c'era» resta quello scritto da chi l'ha iniziato.
 */
export async function creaSopralluogo(
  utente: Utente,
  dati: { id: string; beneId: string; presenti?: string },
): Promise<RiferimentoSopralluogo & { ripreso: boolean }> {
  return comeUtente(utente, async (tx) => {
    const bene = await tx.una<{ codice: string; nome: string }>(sql`select codice, nome from public.beni where id = ${dati.beneId}`);
    if (!bene) throw new ErroreDati("non_trovato", "Immobile non trovato.");
    // Senza bersaglio: un conflitto sulla chiave (lo stesso modulo) o sull'immobile (già in corso)
    // non scrive niente, e sotto si capisce quale dei due.
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.sopralluoghi (id, bene_id, presenti, in_corso)
      values (${dati.id}, ${dati.beneId}, ${dati.presenti ?? null}, true)
      on conflict do nothing
      returning id
    `);
    if (nuovo) return { id: nuovo.id, beneId: dati.beneId, ...bene, ripreso: false };
    const stesso = await tx.una<{ beneId: string }>(sql`select bene_id as "beneId" from public.sopralluoghi where id = ${dati.id}`);
    if (stesso) {
      if (stesso.beneId !== dati.beneId) throw new ErroreDati("doppione", "Questo modulo è già stato usato: torna alla scelta dell'immobile.");
      return { id: dati.id, beneId: dati.beneId, ...bene, ripreso: false };
    }
    const inCorso = await tx.una<{ id: string }>(sql`
      select id from public.sopralluoghi where bene_id = ${dati.beneId} and in_corso order by quando desc limit 1
    `);
    if (inCorso) return { id: inCorso.id, beneId: dati.beneId, ...bene, ripreso: true };
    throw new ErroreDati("regola", "Sopralluogo non iniziato: riprova.");
  });
}

/**
 * Salva i pezzi del taccuino che sono cambiati (note, chi c'era, voci della check list). La riga
 * si blocca mentre si uniscono le verifiche: due salvataggi insieme non si perdono le voci.
 */
export async function salvaTaccuino(utente: Utente, id: string, modifiche: ModificheTaccuino): Promise<{ aggiornatoIl: string }> {
  return comeUtente(utente, async (tx) => {
    const attuale = await tx.una<{ verifiche: unknown; aggiornatoIl: string }>(sql`
      select verifiche, ${iso("aggiornato_il")} as "aggiornatoIl" from public.sopralluoghi where id = ${id} for update
    `);
    if (!attuale) throw new ErroreDati("non_trovato", "Sopralluogo non trovato.");
    const cambi: Frammento[] = [];
    if (modifiche.note !== undefined) cambi.push(sql`note = ${modifiche.note}`);
    if (modifiche.presenti !== undefined) cambi.push(sql`presenti = ${modifiche.presenti}`);
    if (modifiche.voci && modifiche.voci.length > 0) {
      cambi.push(sql`verifiche = ${JSON.stringify(unisciVerifiche(attuale.verifiche, modifiche.voci))}::jsonb`);
    }
    if (cambi.length === 0) return { aggiornatoIl: attuale.aggiornatoIl };
    const riga = await tx.una<{ aggiornatoIl: string }>(sql`
      update public.sopralluoghi set ${sql.unisci(cambi, ", ")} where id = ${id}
      returning ${iso("aggiornato_il")} as "aggiornatoIl"
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato.");
    return riga;
  });
}

/** I problemi delle ore, uguali nell'azione (che li mette sotto il campo giusto) e nelle prove. */
export const ERRORI_ORE = {
  inizioFuturo: "L'ora di inizio è nel futuro: correggila.",
  fineAvanti: "L'ora di fine viene prima dell'inizio: correggi le ore.",
  fineFutura: "L'ora di fine è nel futuro: correggila.",
} as const;

export interface Chiusura {
  /** «concludi» chiude adesso (o all'ora data); «correggi» cambia ore e giudizio di uno concluso. */
  modo: "concludi" | "correggi";
  /** Null = «decido dopo». */
  giudizio: Giudizio | null;
  /** Campo data e ora, ora di Roma; senza, l'inizio resta quello che era. */
  inizio?: string;
  /** Campo data e ora, ora di Roma; senza, adesso (concludi) o quella che era (correggi). */
  fine?: string;
}

/** Il rifiuto di correggere ore e giudizio di un sopralluogo che intanto qualcuno ha riaperto. */
export const RIAPERTO = "Il sopralluogo è stato riaperto: ricarica la pagina.";

/**
 * Conclude il sopralluogo (o ne corregge ore e giudizio): la fine non prima dell'inizio né nel
 * futuro. Correggere vale solo per uno concluso: il modulo di correzione aperto prima di una
 * riapertura non deve richiuderlo mentre un altro ci sta lavorando.
 */
export async function chiudiSopralluogo(utente: Utente, id: string, chiusura: Chiusura): Promise<RiferimentoSopralluogo> {
  const inizio = chiusura.inizio ? istanteRoma(chiusura.inizio) : sql`s.quando`;
  // Senza ora scritta: correggendo resta quella che era; concludendo è adesso, ma un sopralluogo
  // già concluso (doppio tocco, risposta persa e nuovo invio) tiene la fine della prima volta.
  const fine = chiusura.fine
    ? istanteRoma(chiusura.fine)
    : chiusura.modo === "correggi"
      ? sql`s.fine`
      : sql`(case when s.in_corso then now() else coalesce(s.fine, now()) end)`;
  return comeUtente(utente, async (tx) => {
    // «for update»: la riga resta ferma fino alla fine, così una riapertura arriva prima o dopo, non in mezzo.
    const controllo = await tx.una<{ inCorso: boolean; ordinate: boolean; futura: boolean; inizioFuturo: boolean }>(sql`
      select s.in_corso as "inCorso",
        coalesce(${fine} >= ${inizio}, true) as ordinate,
        coalesce(${fine} > now() + interval '10 minutes', false) as futura,
        ${inizio} > now() + interval '10 minutes' as "inizioFuturo"
      from public.sopralluoghi s where s.id = ${id}
      for update
    `);
    if (!controllo) throw new ErroreDati("non_trovato", "Sopralluogo non trovato.");
    if (chiusura.modo === "correggi" && controllo.inCorso) throw new ErroreDati("regola", RIAPERTO);
    if (controllo.inizioFuturo) throw new ErroreDati("regola", ERRORI_ORE.inizioFuturo);
    if (!controllo.ordinate) throw new ErroreDati("regola", ERRORI_ORE.fineAvanti);
    if (controllo.futura) throw new ErroreDati("regola", ERRORI_ORE.fineFutura);
    const riga = await tx.una<RiferimentoSopralluogo>(sql`
      update public.sopralluoghi s set quando = ${inizio}, fine = ${fine}, giudizio = ${chiusura.giudizio}${chiusura.modo === "concludi" ? sql`, in_corso = false` : sql.vuoto}
      from public.beni b
      where s.id = ${id} and b.id = s.bene_id
      returning s.id, s.bene_id as "beneId", b.codice, b.nome
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato.");
    return riga;
  });
}

/** Il rifiuto di riaprire un sopralluogo quando sull'immobile ce n'è già un altro in corso. */
export const GIA_IN_CORSO = "Sull'immobile c'è già un sopralluogo in corso: concludi quello, poi riapri questo.";

/** Rimette in corso un sopralluogo concluso (per aggiungere foto o voci dal posto), se sull'immobile non ce n'è un altro. */
export async function riapriSopralluogo(utente: Utente, id: string): Promise<RiferimentoSopralluogo> {
  let riga: RiferimentoSopralluogo | null;
  try {
    riga = await comeUtente(utente, async (tx) => {
      const altro = await tx.una<{ id: string }>(sql`
        select altro.id from public.sopralluoghi s
        join public.sopralluoghi altro on altro.bene_id = s.bene_id and altro.in_corso and altro.id <> s.id
        where s.id = ${id}
        limit 1
      `);
      if (altro) throw new ErroreDati("regola", GIA_IN_CORSO);
      return tx.una<RiferimentoSopralluogo>(sql`
        update public.sopralluoghi s set in_corso = true, fine = null
        from public.beni b
        where s.id = ${id} and b.id = s.bene_id
        returning s.id, s.bene_id as "beneId", b.codice, b.nome
      `);
    });
  } catch (errore) {
    // Due riaperture nello stesso istante: l'indice della 0034 ne lascia passare una sola.
    if (errore instanceof ErroreDati && errore.codice === "doppione") throw new ErroreDati("regola", GIA_IN_CORSO);
    throw errore;
  }
  if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato.");
  return riga;
}

/** Cancella il sopralluogo. Le foto restano tra i documenti dell'immobile (sopralluogo_id torna vuoto). */
export async function eliminaSopralluogo(utente: Utente, id: string): Promise<RiferimentoSopralluogo & { foto: number }> {
  return comeUtente(utente, async (tx) => {
    const foto = await tx.una<{ foto: number }>(sql`select count(*)::int as foto from public.documenti where sopralluogo_id = ${id}`);
    const riga = await tx.una<RiferimentoSopralluogo>(sql`
      delete from public.sopralluoghi s
      using public.beni b
      where s.id = ${id} and b.id = s.bene_id
      returning s.id, s.bene_id as "beneId", b.codice, b.nome
    `);
    if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato.");
    return { ...riga, foto: foto?.foto ?? 0 };
  });
}

/**
 * La scheda del documento per una foto del sopralluogo: legata al sopralluogo e al suo immobile,
 * senza cantiere né operazione e invisibile a clienti, investitori e collaboratori. Se chi carica
 * non vede il sopralluogo, non trovato: la foto non parte nemmeno.
 */
export async function documentoFoto(utente: Utente, sopralluogoId: string): Promise<NuovoDocumento> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ beneId: string; giorno: string; documenti: number }>(sql`
      select s.bene_id as "beneId", (s.quando at time zone 'Europe/Rome')::date::text as giorno,
        (select count(*)::int from public.documenti d where d.sopralluogo_id = s.id) as documenti
      from public.sopralluoghi s where s.id = ${sopralluogoId}
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Sopralluogo non trovato: ricarica la pagina.");
  return {
    titolo: `Sopralluogo del ${formatoData(riga.giorno)}, foto ${riga.documenti + 1}`,
    tipo: "foto",
    dataDocumento: riga.giorno,
    beneId: riga.beneId,
    sopralluogoId,
    visibileCliente: false,
    visibileInvestitori: false,
    visibileCollaboratori: false,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Il corpo della ricevuta di caricamento (src/server/documenti.ts); la firma la controlla confermaCaricamento. */
function corpoRicevuta(ricevuta: string): { id?: unknown; scade?: unknown } | null {
  try {
    const dati: unknown = JSON.parse(Buffer.from(ricevuta.split(".")[0] ?? "", "base64url").toString("utf8"));
    return dati && typeof dati === "object" && !Array.isArray(dati) ? (dati as { id?: unknown; scade?: unknown }) : null;
  } catch {
    return null;
  }
}

/**
 * La ricevuta è scaduta, o lo sta per essere: confermarla sarebbe rifiutato (confermaCaricamento
 * concede dieci minuti dopo la scadenza del link; qui mezzo minuto in meno, per non arrivarci a
 * ridosso). Non è un rifiuto: la foto riparte da capo con un link nuovo. Una ricevuta che non si
 * legge non è «scaduta»: ci pensa la conferma a rifiutarla.
 */
export function ricevutaScaduta(ricevuta: string, adesso: number = Date.now()): boolean {
  const scade = corpoRicevuta(ricevuta)?.scade;
  return typeof scade === "number" && scade + 600_000 - 30_000 < adesso;
}

/**
 * La foto di questa ricevuta di caricamento è già tra i documenti? Serve prima di ripetere una
 * conferma la cui risposta si è persa per strada (connessione che cade): ripetuta su un
 * documento già salvato, la conferma fallirebbe e toglierebbe il file dall'archivio. Della
 * ricevuta conta solo l'id del documento, cercato con i permessi di chi chiede; la firma la
 * controlla confermaCaricamento quando serve davvero.
 */
export async function fotoGiaSalvata(utente: Utente, ricevuta: string): Promise<boolean> {
  const id = corpoRicevuta(ricevuta)?.id;
  if (typeof id !== "string" || !UUID.test(id)) return false;
  const riga = await comeUtente(utente, (tx) => tx.una<{ id: string }>(sql`select id from public.documenti where id = ${id}`));
  return riga !== null;
}
