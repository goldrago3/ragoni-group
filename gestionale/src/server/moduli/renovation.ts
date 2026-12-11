// Ragoni Renovation: clienti e trattative, offerte dal listino, incarichi con le tranche della fee e
// il listino in vigore. Ogni funzione lavora con l'identità di chi chiama (comeUtente): la RLS decide
// cosa si legge e cosa si scrive (interni sì; il cliente solo le sue offerte e i suoi incarichi non in
// bozza, migrazione 0039; collaboratori e investitori niente). Le regole del dominio (stati, numeri
// delle offerte, voci che l'incarico può fatturare tutte, una sola offerta per incarico, un incarico
// firmato che non si cancella) le applica il server qui; i conti li fa il motore attraverso
// src/app/(interno)/renovation/_lib/conti.ts, sui parametri del gruppo «renovation».
import "server-only";
import { controllaParametriRenovation, type ParametriRenovation } from "@/conti";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { cercaContattoEsistente } from "@/server/annunci";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";
import { nomeGruppo, parametriInVigore, ParametriMancanti, type ParametriInVigore } from "@/server/parametri";
import { eInterno } from "@/server/ruoli";
import {
  controllaVoci,
  feeDiListino,
  fuoriListinoDi,
  imponibileDi,
  incaricoDaOfferta,
  NESSUN_ACQUISTO,
  percentualeDi,
  primoErrore,
  rigaDiListino,
  righeDiListino,
  scalatiDa,
  trancheDiFee,
  type Acquistati,
  type RigaCalcolata,
} from "@/app/(interno)/renovation/_lib/conti";
import {
  avanzaStatoCliente,
  eUuid,
  FASI_CLIENTE,
  MASSIMO_TRANCHE,
  NOMI_STATI_INCARICO,
  NOMI_STATI_OFFERTA,
  NOMI_STATI_TRANCHE,
  numeroOfferta,
  PASSAGGI_OFFERTA,
  passaggiIncarico,
  PASSAGGI_TRANCHE,
  STATI_CLIENTE,
  type FaseCliente,
  type ServizioCliente,
  type ServizioIncarico,
  type ServizioRiga,
  type StatoCliente,
  type StatoIncarico,
  type StatoOfferta,
  type StatoTranche,
  type VoceOfferta,
} from "@/app/(interno)/renovation/valori";

// ─── Comuni ───────────────────────────────────────────────────────────────────────────────────

export type Verso = "asc" | "desc";

function limiti(pagina: number, perPagina: number): { limite: number; salto: number } {
  const limite = Math.min(Math.max(Math.trunc(perPagina), 1), 200);
  return { limite, salto: (Math.max(Math.trunc(pagina), 1) - 1) * limite };
}

function dove(condizioni: Frammento[]): Frammento {
  return condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
}

/** Ogni termine della ricerca deve comparire nel testo (già normalizzato) di `testo`. */
function perParole(testo: string | undefined, dove: Frammento): Frammento | null {
  if (!testo) return null;
  const { termini } = preparaRicerca(testo);
  if (termini.length === 0) return null;
  return sql`(${sql.unisci(
    termini.map((t) => sql`${dove} like ${modelloLike(t)}`),
    " and ",
  )})`;
}

/**
 * I parametri in vigore a una data (quella dell'offerta o della firma), o quelli di oggi se a quella
 * data il listino non c'era ancora. Senza parametri del tutto parte ParametriMancanti.
 */
async function parametriAl(tx: Transazione, data: string | null): Promise<ParametriInVigore> {
  if (data) {
    try {
      return await parametriInVigore(tx, data);
    } catch (errore) {
      if (!(errore instanceof ParametriMancanti)) throw errore;
    }
  }
  return parametriInVigore(tx);
}

/** I gruppi che contano per il modulo e sono ancora di esempio, con il nome leggibile. */
function gruppiEsempio(p: ParametriInVigore, gruppi: readonly string[] = ["renovation"]): string[] {
  return p.diEsempio.filter((chiave) => gruppi.includes(chiave)).map(nomeGruppo);
}

/** Porta avanti lo stato del cliente dopo un fatto (mai indietro): il nuovo stato o null. */
async function avanzaCliente(tx: Transazione, clienteId: string, verso: StatoCliente): Promise<StatoCliente | null> {
  const riga = await tx.una<{ stato: StatoCliente }>(sql`select stato from public.clienti_renovation where id = ${clienteId}`);
  const nuovo = riga ? avanzaStatoCliente(riga.stato, verso) : null;
  if (!nuovo) return null;
  const toccate = await tx.esegui(sql`update public.clienti_renovation set stato = ${nuovo} where id = ${clienteId}`);
  return toccate > 0 ? nuovo : null;
}

export type Scelta = { id: string; nome: string };
export type CantiereBreve = { id: string; codice: string; nome: string; stato: string };

// ─── Clienti ──────────────────────────────────────────────────────────────────────────────────

export const ORDINI_CLIENTI = ["prossimo", "nome", "stato", "primo", "budget", "aggiornato"] as const;
export type OrdineClienti = (typeof ORDINI_CLIENTI)[number];

const ORDINE_CLIENTI: Readonly<Record<OrdineClienti, Frammento>> = {
  prossimo: sql`cr.quando`,
  nome: sql`lower(k.nome)`,
  stato: sql`array_position(${[...STATI_CLIENTE]}::text[], cr.stato)`,
  primo: sql`cr.primo_contatto`,
  budget: sql`cr.budget`,
  aggiornato: sql`cr.aggiornato_il`,
};

export type FiltriClienti = {
  testo?: string;
  /** Uno stato o una fase (in trattativa, con incarico, chiusi). */
  stato?: StatoCliente | FaseCliente;
  servizio?: ServizioCliente;
  ordina: OrdineClienti;
  verso: Verso;
  pagina: number;
  perPagina: number;
};

export type RigaCliente = {
  id: string;
  contatto_id: string;
  nome: string;
  telefono: string | null;
  email: string | null;
  stato: StatoCliente;
  servizio: ServizioCliente | null;
  zona: string | null;
  budget: number | null;
  prossimo_passo: string | null;
  quando: string | null;
  primo_contatto: string;
  aggiornato_il: string;
  offerte: number;
  incarichi_attivi: number;
};

function filtroStato(stato: StatoCliente | FaseCliente): Frammento {
  if (stato in FASI_CLIENTE) return sql`cr.stato = any(${[...FASI_CLIENTE[stato as FaseCliente]]}::text[])`;
  return sql`cr.stato = ${stato}`;
}

/** Una pagina dell'elenco dei clienti e il totale con gli stessi filtri. */
export async function elencoClienti(utente: Utente, f: FiltriClienti): Promise<{ righe: RigaCliente[]; totale: number }> {
  const condizioni: Frammento[] = [];
  const parole = perParole(f.testo, sql`(k.testo_ricerca || ' ' || public.normalizza(coalesce(cr.zona, '')))`);
  if (parole) condizioni.push(parole);
  if (f.stato) condizioni.push(filtroStato(f.stato));
  if (f.servizio) condizioni.push(sql`cr.servizio = ${f.servizio}`);
  const filtro = dove(condizioni);
  const { limite, salto } = limiti(f.pagina, f.perPagina);
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`
      select count(*)::int as totale from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id ${filtro}`);
    const righe = await tx.righe<RigaCliente>(sql`
      select cr.id, cr.contatto_id, k.nome, k.telefono, k.email, cr.stato, cr.servizio, cr.zona, cr.budget::float8 as budget,
        cr.prossimo_passo, cr.quando::text as quando, cr.primo_contatto::text as primo_contatto, cr.aggiornato_il::text as aggiornato_il,
        (select count(*)::int from public.offerte_renovation o where o.cliente_id = cr.id) as offerte,
        (select count(*)::int from public.incarichi i where i.cliente_id = cr.id and i.stato = 'attivo') as incarichi_attivi
      from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id
      ${filtro}
      order by ${ORDINE_CLIENTI[f.ordina]} ${sql.direzione(f.verso)} nulls last, lower(k.nome), cr.id
      limit ${limite} offset ${salto}`);
    return { righe, totale: conteggio?.totale ?? 0 };
  });
}

export type QuadroRenovation = {
  trattativa: number;
  conIncarico: number;
  chiusi: number;
  passiScaduti: number;
  offerteInviate: number;
  incarichiAttivi: number;
  /** Le tranche non ancora incassate degli incarichi attivi, IVA esclusa. */
  daIncassare: number;
};

/** I numeri in testa alle pagine del modulo. */
export async function quadroRenovation(utente: Utente): Promise<QuadroRenovation> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<QuadroRenovation>(sql`
      select
        (select count(*)::int from public.clienti_renovation where stato = any(${[...FASI_CLIENTE.trattativa]}::text[])) as "trattativa",
        (select count(*)::int from public.clienti_renovation where stato = any(${[...FASI_CLIENTE.incarico]}::text[])) as "conIncarico",
        (select count(*)::int from public.clienti_renovation where stato = any(${[...FASI_CLIENTE.chiusi]}::text[])) as "chiusi",
        (select count(*)::int from public.clienti_renovation
          where quando < current_date and not (stato = any(${[...FASI_CLIENTE.chiusi]}::text[]))) as "passiScaduti",
        (select count(*)::int from public.offerte_renovation where stato = 'inviata') as "offerteInviate",
        (select count(*)::int from public.incarichi where stato = 'attivo') as "incarichiAttivi",
        (select coalesce(sum(t.importo), 0)::float8 from public.incarichi_tranche t join public.incarichi i on i.id = t.incarico_id
          where i.stato = 'attivo' and t.stato <> 'incassata') as "daIncassare"`),
  );
  return riga ?? { trattativa: 0, conIncarico: 0, chiusi: 0, passiScaduti: 0, offerteInviate: 0, incarichiAttivi: 0, daIncassare: 0 };
}

export type DatiCliente = {
  id: string;
  contatto_id: string;
  nome: string;
  nazionalita: string | null;
  telefono: string | null;
  email: string | null;
  linkedin: string | null;
  archiviato: boolean;
  anonimizzato: boolean;
  primo_contatto: string;
  come_ci_ha_conosciuti: string | null;
  partner_id: string | null;
  partner_nome: string | null;
  profilo: string | null;
  cosa_cerca: string | null;
  zona: string | null;
  budget: number | null;
  servizio: ServizioCliente | null;
  stato: StatoCliente;
  prossimo_passo: string | null;
  quando: string | null;
  note: string | null;
  creato_il: string;
  aggiornato_il: string;
};

export type OffertaBreve = { id: string; numero: string; data: string; valida_fino: string | null; stato: StatoOfferta; imponibile: number };
export type IncaricoBreve = {
  id: string;
  servizio: ServizioIncarico;
  stato: StatoIncarico;
  data_firma: string | null;
  fee_concordata: number | null;
  offerta_numero: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
};

export type SchedaCliente = { cliente: DatiCliente; offerte: OffertaBreve[]; incarichi: IncaricoBreve[]; cantieri: CantiereBreve[] };

const COLONNE_CLIENTE = sql`cr.id, cr.contatto_id, k.nome, k.nazionalita, k.telefono, k.email, k.linkedin, k.archiviato,
  (k.anonimizzato_il is not null) as anonimizzato, cr.primo_contatto::text as primo_contatto, cr.come_ci_ha_conosciuti,
  cr.partner_id, p.nome as partner_nome, cr.profilo, cr.cosa_cerca, cr.zona, cr.budget::float8 as budget, cr.servizio, cr.stato,
  cr.prossimo_passo, cr.quando::text as quando, cr.note, cr.creato_il::text as creato_il, cr.aggiornato_il::text as aggiornato_il`;

/** La scheda di un cliente con offerte, incarichi e cantieri; null se non c'è o non si vede. */
export async function schedaCliente(utente: Utente, id: string): Promise<SchedaCliente | null> {
  if (!eUuid(id)) return null; // un indirizzo scritto a mano: non trovato, non un errore
  return comeUtente(utente, async (tx) => {
    const cliente = await tx.una<DatiCliente>(sql`
      select ${COLONNE_CLIENTE}
      from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id left join public.contatti p on p.id = cr.partner_id
      where cr.id = ${id}`);
    if (!cliente) return null;
    const offerte = await tx.righe<OffertaBreve>(sql`
      select o.id, o.numero, o.data::text as data, o.valida_fino::text as valida_fino, o.stato, o.imponibile::float8 as imponibile
      from public.offerte_renovation o where o.cliente_id = ${id} order by o.data desc, o.numero desc`);
    const incarichi = await tx.righe<IncaricoBreve>(sql`
      select i.id, i.servizio, i.stato, i.data_firma::text as data_firma, i.fee_concordata::float8 as fee_concordata, o.numero as offerta_numero,
        c.id as cantiere_id, c.codice as cantiere_codice, c.nome as cantiere_nome
      from public.incarichi i left join public.offerte_renovation o on o.id = i.offerta_id left join public.cantieri c on c.id = i.cantiere_id
      where i.cliente_id = ${id} order by i.creato_il desc`);
    const cantieri = await cantieriDelCliente(tx, cliente.contatto_id);
    return { cliente, offerte, incarichi, cantieri };
  });
}

async function cantieriDelCliente(tx: Transazione, contattoId: string): Promise<CantiereBreve[]> {
  return tx.righe<CantiereBreve>(sql`
    select c.id, c.codice, c.nome, c.stato from public.cantieri c where c.cliente_id = ${contattoId} order by c.creato_il desc`);
}

/** Il nome e lo stato di un cliente (per titoli e modifiche), o null. */
export async function nomeCliente(utente: Utente, id: string): Promise<{ nome: string; stato: StatoCliente } | null> {
  if (!eUuid(id)) return null; // un indirizzo scritto a mano: non trovato, non un errore
  return comeUtente(utente, (tx) =>
    tx.una<{ nome: string; stato: StatoCliente }>(sql`
      select k.nome, cr.stato from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id where cr.id = ${id}`),
  );
}

export type OpzioniCliente = {
  /** Chi in rubrica non è ancora cliente Renovation: prima chi ha già la categoria «cliente». */
  persone: (Scelta & { cliente: boolean })[];
  /** I partner che segnalano clienti (categoria partner). */
  partner: Scelta[];
};

export async function opzioniCliente(utente: Utente): Promise<OpzioniCliente> {
  return comeUtente(utente, async (tx) => ({
    persone: await tx.righe<Scelta & { cliente: boolean }>(sql`
      select k.id, k.nome, ('cliente' = any(k.categorie)) as cliente from public.contatti k
      where k.anonimizzato_il is null and not k.archiviato
        and not exists (select 1 from public.clienti_renovation cr where cr.contatto_id = k.id)
      order by ('cliente' = any(k.categorie)) desc, lower(k.nome) limit 1000`),
    partner: await tx.righe<Scelta>(sql`
      select k.id, k.nome from public.contatti k
      where k.anonimizzato_il is null and not k.archiviato and 'partner' = any(k.categorie)
      order by lower(k.nome) limit 500`),
  }));
}

export type CampiCliente = {
  primoContatto: string;
  comeCiHaConosciuti: string | null;
  partnerId: string | null;
  profilo: string | null;
  cosaCerca: string | null;
  zona: string | null;
  budget: number | null;
  servizio: ServizioCliente | null;
  stato: StatoCliente;
  prossimoPasso: string | null;
  quando: string | null;
  note: string | null;
};

export type PersonaNuova = { nome: string; nazionalita: string | null; telefono: string | null; email: string | null; linkedin: string | null };

/**
 * Che cosa dire quando la persona scritta a mano è già in rubrica (la regola di
 * cercaContattoEsistente). Se è archiviata non compare tra le persone da scegliere: prima va
 * rimessa in rubrica dalla sua scheda, se no si resta senza via d'uscita.
 */
function messaggioDoppione(nome: string, trovatoPer: "email" | "telefono" | "nome", archiviata: boolean): string {
  const chi = trovatoPer === "nome" ? `«${nome}»` : `«${nome}» con ${trovatoPer === "email" ? "la stessa email" : "lo stesso telefono"}`;
  const ce = `In rubrica c'è già ${chi}${archiviata ? ", archiviata" : ""}`;
  const scegli = archiviata
    ? "rimettila in rubrica dalla sua scheda (in Rubrica, «Quali: Archiviati»), poi sceglila tra le persone in rubrica"
    : "sceglila tra le persone in rubrica";
  if (trovatoPer === "nome") return `${ce}. Se è lei, ${scegli}; se è un'altra persona, scrivi il suo telefono o la sua email.`;
  return `${ce}: ${scegli}.`;
}

/**
 * Un cliente nuovo: una persona già in rubrica (le si aggiunge la categoria «cliente») o una persona
 * nuova, che si crea in rubrica se non c'è già (regola dei doppioni di cercaContattoEsistente).
 */
export async function creaCliente(utente: Utente, persona: { contattoId: string } | { nuova: PersonaNuova }, c: CampiCliente): Promise<{ id: string; nome: string }> {
  return comeUtente(utente, async (tx) => {
    let contatto: { id: string; nome: string } | null;
    if ("nuova" in persona) {
      const n = persona.nuova;
      const trovato = await cercaContattoEsistente(tx, { nome: n.nome, telefono: n.telefono, email: n.email });
      if (trovato) {
        const stato = await tx.una<{ archiviato: boolean }>(sql`select archiviato from public.contatti where id = ${trovato.id}`);
        throw new ErroreDati("doppione", messaggioDoppione(trovato.nome, trovato.trovatoPer, stato?.archiviato ?? false));
      }
      contatto = await tx.una<{ id: string; nome: string }>(sql`
        insert into public.contatti (tipo, nome, categorie, telefono, email, linkedin, nazionalita)
        values ('persona', ${n.nome}, ${["cliente"]}::text[], ${n.telefono}, ${n.email?.trim().toLowerCase() || null}, ${n.linkedin}, ${n.nazionalita})
        returning id, nome`);
    } else {
      contatto = await tx.una<{ id: string; nome: string }>(sql`
        update public.contatti set categorie = case when 'cliente' = any(categorie) then categorie else array_append(categorie, 'cliente') end
        where id = ${persona.contattoId} and anonimizzato_il is null
        returning id, nome`);
      if (!contatto) throw new ErroreDati("non_trovato", "Persona non trovata in rubrica.");
      const gia = await tx.una<{ id: string }>(sql`select id from public.clienti_renovation where contatto_id = ${contatto.id}`);
      if (gia) throw new ErroreDati("doppione", `${contatto.nome} è già tra i clienti Renovation.`);
    }
    if (!contatto) throw new ErroreDati("sconosciuto");
    if (c.partnerId && c.partnerId === contatto.id) throw new ErroreDati("regola", "Il partner che segnala non può essere il cliente stesso.");
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.clienti_renovation (contatto_id, primo_contatto, come_ci_ha_conosciuti, partner_id, profilo, cosa_cerca, zona, budget,
        servizio, stato, prossimo_passo, quando, note)
      values (${contatto.id}, ${c.primoContatto}, ${c.comeCiHaConosciuti}, ${c.partnerId}, ${c.profilo}, ${c.cosaCerca}, ${c.zona}, ${c.budget},
        ${c.servizio}, ${c.stato}, ${c.prossimoPasso}, ${c.quando}, ${c.note})
      returning id`);
    if (!nuovo) throw new ErroreDati("sconosciuto");
    return { id: nuovo.id, nome: contatto.nome };
  });
}

/** Salva la scheda di trattativa (il modulo manda tutti i campi: un campo vuoto cancella il dato). */
export async function modificaCliente(utente: Utente, id: string, c: CampiCliente): Promise<{ nome: string }> {
  const riga = await comeUtente(utente, async (tx) => {
    const cliente = await tx.una<{ contatto_id: string }>(sql`select contatto_id from public.clienti_renovation where id = ${id}`);
    if (!cliente) return null;
    if (c.partnerId && c.partnerId === cliente.contatto_id) throw new ErroreDati("regola", "Il partner che segnala non può essere il cliente stesso.");
    return tx.una<{ nome: string }>(sql`
      update public.clienti_renovation cr set primo_contatto = ${c.primoContatto}, come_ci_ha_conosciuti = ${c.comeCiHaConosciuti},
        partner_id = ${c.partnerId}, profilo = ${c.profilo}, cosa_cerca = ${c.cosaCerca}, zona = ${c.zona}, budget = ${c.budget},
        servizio = ${c.servizio}, stato = ${c.stato}, prossimo_passo = ${c.prossimoPasso}, quando = ${c.quando}, note = ${c.note}
      from public.contatti k
      where cr.id = ${id} and k.id = cr.contatto_id
      returning k.nome`);
  });
  if (!riga) throw new ErroreDati("non_trovato", "Cliente non trovato.");
  return riga;
}

/** Solo lo stato della trattativa (il comando rapido della scheda). */
export async function cambiaStatoClienteDi(utente: Utente, id: string, stato: StatoCliente): Promise<{ nome: string }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ nome: string }>(sql`
      update public.clienti_renovation cr set stato = ${stato} from public.contatti k
      where cr.id = ${id} and k.id = cr.contatto_id returning k.nome`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Cliente non trovato.");
  return riga;
}

/**
 * Toglie la scheda di trattativa di un cliente senza offerte né incarichi (inserito per errore). La
 * persona resta in rubrica; lo storico resta nel registro.
 */
export async function eliminaCliente(utente: Utente, id: string): Promise<{ nome: string }> {
  return comeUtente(utente, async (tx) => {
    const cliente = await tx.una<{ nome: string; offerte: number; incarichi: number }>(sql`
      select k.nome,
        (select count(*)::int from public.offerte_renovation o where o.cliente_id = cr.id) as offerte,
        (select count(*)::int from public.incarichi i where i.cliente_id = cr.id) as incarichi
      from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id where cr.id = ${id}`);
    if (!cliente) throw new ErroreDati("non_trovato", "Cliente non trovato.");
    if (cliente.offerte > 0 || cliente.incarichi > 0) {
      throw new ErroreDati("regola", "Il cliente ha offerte o incarichi: non si cancella. Segnalo come «Perso» o «Concluso».");
    }
    const tolti = await tx.esegui(sql`delete from public.clienti_renovation where id = ${id}`);
    if (tolti === 0) throw new ErroreDati("non_trovato", "Cliente non trovato.");
    return { nome: cliente.nome };
  });
}

// ─── Offerte ──────────────────────────────────────────────────────────────────────────────────

export const ORDINI_OFFERTE = ["data", "numero", "imponibile", "valida"] as const;
export type OrdineOfferte = (typeof ORDINI_OFFERTE)[number];

const ORDINE_OFFERTE: Readonly<Record<OrdineOfferte, Frammento>> = {
  data: sql`o.data`,
  numero: sql`o.numero`,
  imponibile: sql`o.imponibile`,
  valida: sql`o.valida_fino`,
};

export type FiltriOfferte = {
  testo?: string;
  stato?: StatoOfferta;
  ordina: OrdineOfferte;
  verso: Verso;
  pagina: number;
  perPagina: number;
};

export type RigaElencoOfferta = {
  id: string;
  numero: string;
  data: string;
  valida_fino: string | null;
  stato: StatoOfferta;
  imponibile: number;
  budget_lavori: number | null;
  cliente_id: string;
  cliente_nome: string;
  incarico_id: string | null;
  voci: number;
};

export async function elencoOfferte(utente: Utente, f: FiltriOfferte): Promise<{ righe: RigaElencoOfferta[]; totale: number; perStato: Partial<Record<StatoOfferta, number>> }> {
  const condizioni: Frammento[] = [];
  const parole = perParole(f.testo, sql`(o.numero || ' ' || k.testo_ricerca)`);
  if (parole) condizioni.push(parole);
  const senzaStato = dove(condizioni);
  if (f.stato) condizioni.push(sql`o.stato = ${f.stato}`);
  const filtro = dove(condizioni);
  const { limite, salto } = limiti(f.pagina, f.perPagina);
  const base = sql`from public.offerte_renovation o join public.clienti_renovation cr on cr.id = o.cliente_id join public.contatti k on k.id = cr.contatto_id`;
  return comeUtente(utente, async (tx) => {
    const conteggi = await tx.righe<{ stato: StatoOfferta; quante: number }>(sql`select o.stato, count(*)::int as quante ${base} ${senzaStato} group by o.stato`);
    const perStato: Partial<Record<StatoOfferta, number>> = {};
    for (const c of conteggi) perStato[c.stato] = c.quante;
    const totale = f.stato ? (perStato[f.stato] ?? 0) : conteggi.reduce((s, c) => s + c.quante, 0);
    const righe = await tx.righe<RigaElencoOfferta>(sql`
      select o.id, o.numero, o.data::text as data, o.valida_fino::text as valida_fino, o.stato, o.imponibile::float8 as imponibile,
        o.budget_lavori::float8 as budget_lavori, cr.id as cliente_id, k.nome as cliente_nome,
        (select i.id from public.incarichi i where i.offerta_id = o.id) as incarico_id,
        (select count(*)::int from public.offerte_righe r where r.offerta_id = o.id) as voci
      ${base} ${filtro}
      order by ${ORDINE_OFFERTE[f.ordina]} ${sql.direzione(f.verso)} nulls last, o.numero desc
      limit ${limite} offset ${salto}`);
    return { righe, totale, perStato };
  });
}

export type TestaOfferta = {
  id: string;
  numero: string;
  data: string;
  valida_fino: string | null;
  stato: StatoOfferta;
  budget_lavori: number | null;
  imponibile: number;
  note: string | null;
  cliente_id: string;
  contatto_id: string;
  cliente_nome: string;
  cliente_email: string | null;
  cliente_stato: StatoCliente;
  creato_il: string;
  aggiornato_il: string;
};

export type RigaOfferta = { id: string; servizio: ServizioRiga; descrizione: string; importo: number; scalabile: boolean; posizione: number };

/** I dati della nostra società da stampare in testa all'offerta (parametro «societa»), se ci sono. */
export type SocietaRenovation = { denominazione: string; partitaIva: string | null; indirizzo: string | null; email: string | null };

export type SchedaOfferta = {
  offerta: TestaOfferta;
  righe: RigaOfferta[];
  incarico: { id: string; stato: StatoIncarico } | null;
  /** Advisory e pacchetto acquistati in offerte accettate prima: si scalano dalla fee. */
  acquistati: Acquistati;
  /** Il listino in vigore alla data dell'offerta. */
  renovation: ParametriRenovation;
  listinoDal: string;
  esempio: string[];
  societa: SocietaRenovation | null;
};

function testo(valore: unknown): string | null {
  return typeof valore === "string" && valore.trim() !== "" ? valore.trim() : null;
}

function oggetto(valore: unknown): Record<string, unknown> {
  return typeof valore === "object" && valore !== null ? (valore as Record<string, unknown>) : {};
}

/** Il parametro «societa» si legge senza fidarsi della forma: solo testi, e null se manca il nome. */
function societaDa(p: ParametriInVigore): SocietaRenovation | null {
  const renovation = oggetto(oggetto(p.grezzi.societa?.valore).renovation);
  const denominazione = testo(renovation.denominazione);
  if (!denominazione) return null;
  const sede = oggetto(renovation.sede);
  const via = [testo(sede.indirizzo), testo(sede.numeroCivico)].filter(Boolean).join(" ");
  const luogo = [testo(sede.cap), testo(sede.comune), testo(sede.provincia) ? `(${testo(sede.provincia)})` : null].filter(Boolean).join(" ");
  return {
    denominazione,
    partitaIva: testo(renovation.partitaIva),
    indirizzo: [via, luogo].filter(Boolean).join(", ") || null,
    email: testo(oggetto(renovation.contatti).email),
  };
}

async function righeDi(tx: Transazione, offertaId: string): Promise<RigaOfferta[]> {
  return tx.righe<RigaOfferta>(sql`
    select r.id, r.servizio, r.descrizione, r.importo::float8 as importo, r.scalabile, r.posizione::int as posizione
    from public.offerte_righe r where r.offerta_id = ${offertaId} order by r.posizione, r.id`);
}

/**
 * Advisory e pacchetto che il cliente ha acquistato in offerte accettate senza project management
 * (escluso `escludi`, l'offerta che si sta scrivendo): si scalano dalla fee quando firma.
 */
async function acquistatiPrima(tx: Transazione, clienteId: string, escludi: string | null): Promise<Acquistati> {
  const r = await tx.una<Acquistati>(sql`
    select coalesce(sum(r.importo) filter (where r.servizio = 'advisory'), 0)::float8 as advisory,
      coalesce(sum(r.importo) filter (where r.servizio = 'pacchetto_preventivi'), 0)::float8 as pacchetto
    from public.offerte_righe r join public.offerte_renovation o on o.id = r.offerta_id
    where o.cliente_id = ${clienteId} and o.stato = 'accettata' and r.scalabile and o.id is distinct from ${escludi}::uuid
      and not exists (select 1 from public.offerte_righe pm where pm.offerta_id = o.id and pm.servizio = 'project_management')`);
  return r ?? NESSUN_ACQUISTO;
}

const COLONNE_TESTA = sql`o.id, o.numero, o.data::text as data, o.valida_fino::text as valida_fino, o.stato, o.budget_lavori::float8 as budget_lavori,
  o.imponibile::float8 as imponibile, o.note, o.cliente_id, cr.contatto_id, k.nome as cliente_nome, k.email as cliente_email, cr.stato as cliente_stato,
  o.creato_il::text as creato_il, o.aggiornato_il::text as aggiornato_il`;

/** L'offerta con le sue voci, l'incarico che ne è nato e il listino della sua data; null se non si vede. */
export async function schedaOfferta(utente: Utente, id: string): Promise<SchedaOfferta | null> {
  if (!eUuid(id)) return null; // un indirizzo scritto a mano: non trovato, non un errore
  return comeUtente(utente, async (tx) => {
    const offerta = await tx.una<TestaOfferta>(sql`
      select ${COLONNE_TESTA}
      from public.offerte_renovation o join public.clienti_renovation cr on cr.id = o.cliente_id join public.contatti k on k.id = cr.contatto_id
      where o.id = ${id}`);
    if (!offerta) return null;
    const righe = await righeDi(tx, id);
    const incarico = await tx.una<{ id: string; stato: StatoIncarico }>(sql`select i.id, i.stato from public.incarichi i where i.offerta_id = ${id}`);
    const acquistati = await acquistatiPrima(tx, offerta.cliente_id, id);
    const p = await parametriAl(tx, offerta.data);
    return {
      offerta,
      righe,
      incarico,
      acquistati,
      renovation: p.conti.renovation,
      listinoDal: p.conti.renovation.validiDal,
      esempio: gruppiEsempio(p, ["renovation", "societa"]),
      societa: societaDa(p),
    };
  });
}

/** I clienti tra cui scegliere per un'offerta nuova: prima quelli ancora aperti. */
export async function clientiPerOfferta(utente: Utente): Promise<(Scelta & { stato: StatoCliente; budget: number | null })[]> {
  return comeUtente(utente, (tx) =>
    tx.righe<Scelta & { stato: StatoCliente; budget: number | null }>(sql`
      select cr.id, k.nome, cr.stato, cr.budget::float8 as budget
      from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id
      order by (cr.stato = any(${[...FASI_CLIENTE.chiusi]}::text[])), lower(k.nome) limit 1000`),
  );
}

/** Ciò che serve al modulo dell'offerta nuova: il listino di oggi (gli importi li calcola creaOfferta). */
export async function preparaOfferta(utente: Utente): Promise<{ renovation: ParametriRenovation; esempio: string[] }> {
  return comeUtente(utente, async (tx) => {
    const p = await parametriInVigore(tx);
    return { renovation: p.conti.renovation, esempio: gruppiEsempio(p) };
  });
}

export type NuovaOfferta = {
  clienteId: string;
  data: string;
  validaFino: string | null;
  budgetLavori: number | null;
  prezzoVendita: number | null;
  note: string | null;
  voci: readonly VoceOfferta[];
};

/** Il prossimo numero dell'anno: lo sceglie il codice (nessun contatore nel database). */
async function prossimoNumero(tx: Transazione, data: string): Promise<string> {
  const anno = Number(data.slice(0, 4));
  const r = await tx.una<{ ultimo: number }>(sql`
    select coalesce(max(split_part(numero, '-', 2)::int), 0)::int as ultimo from public.offerte_renovation where numero like ${`${anno}-%`}`);
  return numeroOfferta(anno, (r?.ultimo ?? 0) + 1);
}

/** Due offerte create insieme possono prendere lo stesso numero: la seconda riprova (vincolo unico). */
async function conNumeroLibero<T>(lavoro: () => Promise<T>): Promise<T> {
  for (let tentativo = 1; ; tentativo++) {
    try {
      return await lavoro();
    } catch (errore) {
      const doppio = errore instanceof ErroreDati && errore.codice === "doppione" && errore.vincolo === "offerte_renovation_numero_key";
      if (!doppio || tentativo >= 3) throw errore;
    }
  }
}

async function scriviRighe(tx: Transazione, offertaId: string, righe: readonly RigaCalcolata[], ultima: number): Promise<void> {
  let posizione = ultima;
  for (const r of righe) {
    posizione += 1;
    await tx.esegui(sql`
      insert into public.offerte_righe (offerta_id, servizio, descrizione, importo, scalabile, posizione)
      values (${offertaId}, ${r.servizio}, ${r.descrizione}, ${r.importo}, ${r.scalabile}, ${posizione})`);
  }
}

/** L'imponibile dell'offerta torna la somma delle sue voci (dopo ogni voce aggiunta o tolta). */
async function aggiornaImponibile(tx: Transazione, offertaId: string): Promise<void> {
  const righe = await righeDi(tx, offertaId);
  await tx.esegui(sql`update public.offerte_renovation set imponibile = ${imponibileDi(righe)} where id = ${offertaId}`);
}

/** Un'offerta in bozza, bloccata per la modifica; se non è in bozza lo dice. */
async function offertaInBozza(tx: Transazione, id: string): Promise<{ numero: string; cliente_id: string; data: string; budget_lavori: number | null }> {
  const o = await tx.una<{ numero: string; stato: StatoOfferta; cliente_id: string; data: string; budget_lavori: number | null }>(sql`
    select numero, stato, cliente_id, data::text as data, budget_lavori::float8 as budget_lavori
    from public.offerte_renovation where id = ${id} for update`);
  if (!o) throw new ErroreDati("non_trovato", "Offerta non trovata.");
  if (o.stato !== "bozza") throw new ErroreDati("regola", `L'offerta ${o.numero} è «${NOMI_STATI_OFFERTA[o.stato].toLowerCase()}»: si cambia solo in bozza.`);
  return o;
}

/**
 * Un'offerta nuova, in bozza, con le voci scelte dal listino in vigore alla sua data. Il numero è
 * il prossimo dell'anno dell'offerta.
 */
export async function creaOfferta(utente: Utente, d: NuovaOfferta): Promise<{ id: string; numero: string }> {
  return conNumeroLibero(() =>
    comeUtente(utente, async (tx) => {
      const cliente = await tx.una<{ id: string }>(sql`select id from public.clienti_renovation where id = ${d.clienteId}`);
      if (!cliente) throw new ErroreDati("non_trovato", "Cliente non trovato.");
      const p = await parametriAl(tx, d.data);
      const acquistati = await acquistatiPrima(tx, d.clienteId, null);
      const { righe, controlli } = righeDiListino(d.voci, { budgetLavori: d.budgetLavori, prezzoVendita: d.prezzoVendita, acquistati }, p.conti.renovation);
      const problema = primoErrore([...controlli, ...controllaVoci(righe)]);
      if (problema) throw new ErroreDati("regola", problema);
      const numero = await prossimoNumero(tx, d.data);
      const offerta = await tx.una<{ id: string }>(sql`
        insert into public.offerte_renovation (cliente_id, numero, data, valida_fino, budget_lavori, imponibile, note)
        values (${d.clienteId}, ${numero}, ${d.data}, ${d.validaFino}, ${d.budgetLavori}, ${imponibileDi(righe)}, ${d.note})
        returning id`);
      if (!offerta) throw new ErroreDati("sconosciuto");
      await scriviRighe(tx, offerta.id, righe, 0);
      return { id: offerta.id, numero };
    }),
  );
}

export type CampiOfferta = { data: string; validaFino: string | null; budgetLavori: number | null; note: string | null };

/** Data, validità, budget e note di un'offerta in bozza (le voci non cambiano da sole). */
export async function modificaOfferta(utente: Utente, id: string, d: CampiOfferta): Promise<{ numero: string }> {
  return comeUtente(utente, async (tx) => {
    const o = await offertaInBozza(tx, id);
    if (d.data.slice(0, 4) !== o.numero.slice(0, 4)) {
      throw new ErroreDati("regola", `Il numero ${o.numero} è dell'anno ${o.numero.slice(0, 4)}: per un altro anno crea un'offerta nuova.`);
    }
    await tx.esegui(sql`
      update public.offerte_renovation set data = ${d.data}, valida_fino = ${d.validaFino}, budget_lavori = ${d.budgetLavori}, note = ${d.note}
      where id = ${id}`);
    return { numero: o.numero };
  });
}

export type NuovaVoce =
  | { tipo: "listino"; voce: VoceOfferta; prezzoVendita: number | null }
  | { tipo: "libera"; servizio: ServizioRiga; descrizione: string; importo: number; scalabile: boolean };

/**
 * Aggiunge una voce a un'offerta in bozza: dal listino (il project management sul budget
 * dell'offerta, scalando ciò che c'è già) o libera, scritta a mano. Valgono le regole delle voci
 * (controllaVoci): una sola voce di project management, programma investitori da solo.
 */
export async function aggiungiVoce(utente: Utente, offertaId: string, v: NuovaVoce): Promise<{ numero: string; descrizione: string }> {
  return comeUtente(utente, async (tx) => {
    const o = await offertaInBozza(tx, offertaId);
    const esistenti = await righeDi(tx, offertaId);
    let riga: RigaCalcolata;
    if (v.tipo === "listino") {
      const p = await parametriAl(tx, o.data);
      const scalati = scalatiDa(esistenti, await acquistatiPrima(tx, o.cliente_id, offertaId));
      const esito = rigaDiListino(v.voce, { budgetLavori: o.budget_lavori, prezzoVendita: v.prezzoVendita, scalati }, p.conti.renovation);
      if (!esito.riga) throw new ErroreDati("regola", primoErrore(esito.controlli) ?? "Voce non disponibile nel listino.");
      riga = esito.riga;
    } else {
      riga = { servizio: v.servizio, descrizione: v.descrizione, importo: v.importo, scalabile: v.scalabile };
    }
    const problema = primoErrore(controllaVoci([...esistenti, riga]));
    if (problema) throw new ErroreDati("regola", problema);
    await scriviRighe(tx, offertaId, [riga], esistenti.reduce((m, r) => Math.max(m, r.posizione), 0));
    await aggiornaImponibile(tx, offertaId);
    return { numero: o.numero, descrizione: riga.descrizione };
  });
}

/** Toglie una voce da un'offerta in bozza. */
export async function togliVoce(utente: Utente, rigaId: string): Promise<{ offertaId: string; numero: string }> {
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<{ offerta_id: string }>(sql`select offerta_id from public.offerte_righe where id = ${rigaId}`);
    if (!r) throw new ErroreDati("non_trovato", "Voce non trovata.");
    const o = await offertaInBozza(tx, r.offerta_id);
    await tx.esegui(sql`delete from public.offerte_righe where id = ${rigaId}`);
    await aggiornaImponibile(tx, r.offerta_id);
    return { offertaId: r.offerta_id, numero: o.numero };
  });
}

/**
 * Riporta la voce di project management al listino: fee sul budget dell'offerta, meno advisory e
 * pacchetto (di questa offerta e acquistati prima). Serve dopo un cambio di budget o di voci.
 */
export async function ricalcolaProjectManagement(utente: Utente, offertaId: string): Promise<{ numero: string; importo: number }> {
  return comeUtente(utente, async (tx) => {
    const o = await offertaInBozza(tx, offertaId);
    const righe = await righeDi(tx, offertaId);
    const voci = righe.filter((r) => r.servizio === "project_management");
    const prima = voci[0];
    if (!prima) throw new ErroreDati("regola", "L'offerta non ha una voce di project management.");
    if (voci.length > 1) throw new ErroreDati("regola", "L'offerta ha più voci di project management: tienine una sola e riprova.");
    const p = await parametriAl(tx, o.data);
    const acquistati = await acquistatiPrima(tx, o.cliente_id, offertaId);
    const esito = rigaDiListino("project_management", { budgetLavori: o.budget_lavori, prezzoVendita: null, scalati: scalatiDa(righe, acquistati) }, p.conti.renovation);
    if (!esito.riga) throw new ErroreDati("regola", primoErrore(esito.controlli) ?? "Fee non calcolabile.");
    await tx.esegui(sql`update public.offerte_righe set importo = ${esito.riga.importo}, descrizione = ${esito.riga.descrizione} where id = ${prima.id}`);
    await aggiornaImponibile(tx, offertaId);
    return { numero: o.numero, importo: esito.riga.importo };
  });
}

/**
 * Cambia lo stato di un'offerta lungo i passaggi permessi. Inviata: ci vuole almeno una voce, le
 * voci rispettano le regole (l'incarico che ne nascerà le fattura tutte) e il cliente passa a
 * «Offerta inviata» se era più indietro. Un'offerta accettata con l'incarico non torna indietro.
 */
export async function cambiaStatoOffertaDi(utente: Utente, id: string, a: StatoOfferta): Promise<{ numero: string; cliente: StatoCliente | null }> {
  return comeUtente(utente, async (tx) => {
    const o = await tx.una<{ numero: string; stato: StatoOfferta; cliente_id: string; voci: number; incarico: boolean }>(sql`
      select o.numero, o.stato, o.cliente_id,
        (select count(*)::int from public.offerte_righe r where r.offerta_id = o.id) as voci,
        exists (select 1 from public.incarichi i where i.offerta_id = o.id) as incarico
      from public.offerte_renovation o where o.id = ${id} for update`);
    if (!o) throw new ErroreDati("non_trovato", "Offerta non trovata.");
    if (!PASSAGGI_OFFERTA[o.stato].includes(a)) {
      throw new ErroreDati("regola", `L'offerta ${o.numero} è «${NOMI_STATI_OFFERTA[o.stato].toLowerCase()}»: non passa a «${NOMI_STATI_OFFERTA[a].toLowerCase()}».`);
    }
    if (a === "inviata" && o.voci === 0) throw new ErroreDati("regola", "Aggiungi almeno una voce prima di segnare l'offerta come inviata.");
    if (a === "inviata") {
      const problema = primoErrore(controllaVoci(await righeDi(tx, id)));
      if (problema) throw new ErroreDati("regola", problema);
    }
    if (o.stato === "accettata" && o.incarico) throw new ErroreDati("regola", "Dall'offerta è nato l'incarico: per tornare indietro cancella prima l'incarico in bozza.");
    await tx.esegui(sql`update public.offerte_renovation set stato = ${a} where id = ${id}`);
    const cliente = a === "inviata" ? await avanzaCliente(tx, o.cliente_id, "offerta_inviata") : null;
    return { numero: o.numero, cliente };
  });
}

/** Cancella un'offerta in bozza con le sue voci. */
export async function eliminaOfferta(utente: Utente, id: string): Promise<{ numero: string; clienteId: string }> {
  return comeUtente(utente, async (tx) => {
    const o = await offertaInBozza(tx, id);
    await tx.esegui(sql`delete from public.offerte_renovation where id = ${id}`);
    return { numero: o.numero, clienteId: o.cliente_id };
  });
}

// ─── Incarichi ────────────────────────────────────────────────────────────────────────────────

export const ORDINI_INCARICHI = ["firma", "cliente", "fee", "scadenza"] as const;
export type OrdineIncarichi = (typeof ORDINI_INCARICHI)[number];

const ORDINE_INCARICHI: Readonly<Record<OrdineIncarichi, Frammento>> = {
  firma: sql`i.data_firma`,
  cliente: sql`lower(k.nome)`,
  fee: sql`i.fee_concordata`,
  scadenza: sql`(select min(t.scadenza) from public.incarichi_tranche t where t.incarico_id = i.id and t.stato <> 'incassata')`,
};

export type FiltriIncarichi = {
  testo?: string;
  stato?: StatoIncarico;
  servizio?: ServizioIncarico;
  ordina: OrdineIncarichi;
  verso: Verso;
  pagina: number;
  perPagina: number;
};

export type RigaElencoIncarico = {
  id: string;
  servizio: ServizioIncarico;
  stato: StatoIncarico;
  data_firma: string | null;
  fee_concordata: number | null;
  cliente_id: string;
  cliente_nome: string;
  offerta_id: string | null;
  offerta_numero: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
  incassato: number;
  da_incassare: number;
  prossima_scadenza: string | null;
};

export async function elencoIncarichi(utente: Utente, f: FiltriIncarichi): Promise<{ righe: RigaElencoIncarico[]; totale: number }> {
  const condizioni: Frammento[] = [];
  const parole = perParole(f.testo, sql`(k.testo_ricerca || ' ' || coalesce(o.numero, '') || ' ' || lower(coalesce(c.codice, '')))`);
  if (parole) condizioni.push(parole);
  if (f.stato) condizioni.push(sql`i.stato = ${f.stato}`);
  if (f.servizio) condizioni.push(sql`i.servizio = ${f.servizio}`);
  const filtro = dove(condizioni);
  const { limite, salto } = limiti(f.pagina, f.perPagina);
  const base = sql`from public.incarichi i join public.clienti_renovation cr on cr.id = i.cliente_id join public.contatti k on k.id = cr.contatto_id
    left join public.offerte_renovation o on o.id = i.offerta_id left join public.cantieri c on c.id = i.cantiere_id`;
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale ${base} ${filtro}`);
    const righe = await tx.righe<RigaElencoIncarico>(sql`
      select i.id, i.servizio, i.stato, i.data_firma::text as data_firma, i.fee_concordata::float8 as fee_concordata,
        cr.id as cliente_id, k.nome as cliente_nome, o.id as offerta_id, o.numero as offerta_numero,
        c.id as cantiere_id, c.codice as cantiere_codice, c.nome as cantiere_nome,
        (select coalesce(sum(t.importo), 0)::float8 from public.incarichi_tranche t where t.incarico_id = i.id and t.stato = 'incassata') as incassato,
        (select coalesce(sum(t.importo), 0)::float8 from public.incarichi_tranche t where t.incarico_id = i.id and t.stato <> 'incassata') as da_incassare,
        (select min(t.scadenza)::text from public.incarichi_tranche t where t.incarico_id = i.id and t.stato <> 'incassata') as prossima_scadenza
      ${base} ${filtro}
      order by ${ORDINE_INCARICHI[f.ordina]} ${sql.direzione(f.verso)} nulls last, i.creato_il desc
      limit ${limite} offset ${salto}`);
    return { righe, totale: conteggio?.totale ?? 0 };
  });
}

export type DatiIncarico = {
  id: string;
  servizio: ServizioIncarico;
  stato: StatoIncarico;
  data_firma: string | null;
  budget_lavori: number | null;
  prezzo_vendita: number | null;
  fee_calcolata: number | null;
  scomputo: number;
  fee_concordata: number | null;
  note: string | null;
  contratto_id: string | null;
  contratto_titolo: string | null;
  cliente_id: string;
  cliente_nome: string;
  contatto_id: string;
  primo_contatto: string;
  partner_id: string | null;
  partner_nome: string | null;
  offerta_id: string | null;
  offerta_numero: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
  creato_il: string;
  aggiornato_il: string;
};

export type RigaTranche = {
  id: string;
  numero: number;
  descrizione: string;
  percentuale: number | null;
  importo: number;
  scadenza: string | null;
  stato: StatoTranche;
  fattura_id: string | null;
};

export type SchedaIncarico = {
  incarico: DatiIncarico;
  tranche: RigaTranche[];
  /** I cantieri del cliente, per il collegamento. */
  cantieri: CantiereBreve[];
  /** I documenti della persona, per scegliere il contratto. */
  documenti: (Scelta & { tipo: string })[];
  /** Il listino in vigore alla firma (o oggi). */
  renovation: ParametriRenovation;
  esempio: string[];
  /** Le voci dell'offerta che la fee di listino non comprende (scritte a mano): sono nella fee concordata. */
  fuoriListino: number;
};

async function trancheDi(tx: Transazione, incaricoId: string): Promise<RigaTranche[]> {
  return tx.righe<RigaTranche>(sql`
    select t.id, t.numero::int as numero, t.descrizione, t.percentuale::float8 as percentuale, t.importo::float8 as importo,
      t.scadenza::text as scadenza, t.stato, t.fattura_id
    from public.incarichi_tranche t where t.incarico_id = ${incaricoId} order by t.numero`);
}

/** L'incarico con le tranche, i cantieri e i documenti del cliente e il listino; null se non si vede. */
export async function schedaIncarico(utente: Utente, id: string): Promise<SchedaIncarico | null> {
  if (!eUuid(id)) return null; // un indirizzo scritto a mano: non trovato, non un errore
  return comeUtente(utente, async (tx) => {
    const incarico = await tx.una<DatiIncarico>(sql`
      select i.id, i.servizio, i.stato, i.data_firma::text as data_firma, i.budget_lavori::float8 as budget_lavori,
        i.prezzo_vendita::float8 as prezzo_vendita, i.fee_calcolata::float8 as fee_calcolata, i.scomputo::float8 as scomputo,
        i.fee_concordata::float8 as fee_concordata, i.note, i.contratto_id, d.titolo as contratto_titolo,
        cr.id as cliente_id, k.nome as cliente_nome, cr.contatto_id, cr.primo_contatto::text as primo_contatto,
        cr.partner_id, p.nome as partner_nome, o.id as offerta_id, o.numero as offerta_numero,
        c.id as cantiere_id, c.codice as cantiere_codice, c.nome as cantiere_nome,
        i.creato_il::text as creato_il, i.aggiornato_il::text as aggiornato_il
      from public.incarichi i
        join public.clienti_renovation cr on cr.id = i.cliente_id
        join public.contatti k on k.id = cr.contatto_id
        left join public.contatti p on p.id = cr.partner_id
        left join public.offerte_renovation o on o.id = i.offerta_id
        left join public.cantieri c on c.id = i.cantiere_id
        left join public.documenti d on d.id = i.contratto_id
      where i.id = ${id}`);
    if (!incarico) return null;
    const tranche = await trancheDi(tx, id);
    const cantieri = await cantieriDelCliente(tx, incarico.contatto_id);
    const documenti = await tx.righe<Scelta & { tipo: string }>(sql`
      select d.id, d.titolo as nome, d.tipo from public.documenti d where d.contatto_id = ${incarico.contatto_id}
      order by (d.tipo = 'contratto') desc, d.creato_il desc limit 200`);
    const p = await parametriAl(tx, incarico.data_firma);
    const fuoriListino = incarico.offerta_id ? fuoriListinoDi(await righeDi(tx, incarico.offerta_id), incarico.servizio) : 0;
    return { incarico, tranche, cantieri, documenti, renovation: p.conti.renovation, esempio: gruppiEsempio(p), fuoriListino };
  });
}

export type IncaricoDelCantiere = { id: string; servizio: ServizioIncarico; stato: StatoIncarico; cliente_nome: string };

/**
 * Gli incarichi di Ragoni Renovation legati a un cantiere, per il collegamento dalla sua scheda.
 * Solo per gli interni: il cliente legge i suoi incarichi firmati (policy incarichi_cliente), ma la
 * scheda del cantiere nel guscio interno non è sua; collaboratori e investitori non li leggono.
 */
export async function incarichiDelCantiere(utente: Utente, cantiereId: string): Promise<IncaricoDelCantiere[]> {
  if (!eInterno(utente.ruolo) || !eUuid(cantiereId)) return [];
  return comeUtente(utente, (tx) =>
    tx.righe<IncaricoDelCantiere>(sql`
      select i.id, i.servizio, i.stato, k.nome as cliente_nome
      from public.incarichi i
        join public.clienti_renovation cr on cr.id = i.cliente_id
        join public.contatti k on k.id = cr.contatto_id
      where i.cantiere_id = ${cantiereId}
      order by i.data_firma desc nulls last, i.creato_il desc
      limit 20`),
  );
}

/**
 * L'incarico che nasce da un'offerta accettata, in bozza, con la fee e le tranche del listino in
 * vigore alla data dell'offerta: la fee concordata è l'imponibile dell'offerta, così le tranche
 * fatturano tutte le sue voci (incaricoDaOfferta). Se il cliente ha un solo cantiere, è già collegato.
 */
export async function creaIncaricoDaOfferta(utente: Utente, offertaId: string): Promise<{ id: string }> {
  return comeUtente(utente, async (tx) => {
    const o = await tx.una<{ id: string; numero: string; stato: StatoOfferta; cliente_id: string; contatto_id: string; data: string; budget_lavori: number | null; incarico: boolean }>(sql`
      select o.id, o.numero, o.stato, o.cliente_id, cr.contatto_id, o.data::text as data, o.budget_lavori::float8 as budget_lavori,
        exists (select 1 from public.incarichi i where i.offerta_id = o.id) as incarico
      from public.offerte_renovation o join public.clienti_renovation cr on cr.id = o.cliente_id
      where o.id = ${offertaId} for update of o`);
    if (!o) throw new ErroreDati("non_trovato", "Offerta non trovata.");
    if (o.incarico) throw new ErroreDati("regola", `L'offerta ${o.numero} ha già il suo incarico.`);
    if (o.stato !== "accettata") throw new ErroreDati("regola", "L'incarico nasce da un'offerta accettata: segnala prima l'offerta come accettata.");
    const righe = await righeDi(tx, o.id);
    const p = await parametriAl(tx, o.data);
    const acquistati = await acquistatiPrima(tx, o.cliente_id, o.id);
    const calcolo = incaricoDaOfferta(righe, { budgetLavori: o.budget_lavori, acquistati }, p.conti.renovation);
    const problema = primoErrore(calcolo.controlli);
    if (calcolo.servizio === null || problema) throw new ErroreDati("regola", problema ?? "L'offerta non ha servizi da incarico.");
    const cantieri = await tx.righe<{ id: string }>(sql`select id from public.cantieri where cliente_id = ${o.contatto_id} and stato <> 'chiuso'`);
    const cantiereId = cantieri.length === 1 ? (cantieri[0]?.id ?? null) : null;
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.incarichi (cliente_id, offerta_id, cantiere_id, servizio, budget_lavori, fee_calcolata, scomputo, fee_concordata, stato)
      values (${o.cliente_id}, ${o.id}, ${cantiereId}, ${calcolo.servizio}, ${o.budget_lavori}, ${calcolo.feeCalcolata}, ${calcolo.scomputo},
        ${calcolo.feeConcordata}, 'bozza')
      returning id`);
    if (!nuovo) throw new ErroreDati("sconosciuto");
    for (const t of calcolo.tranche) {
      await tx.esegui(sql`
        insert into public.incarichi_tranche (incarico_id, numero, descrizione, percentuale, importo)
        values (${nuovo.id}, ${t.numero}, ${t.descrizione}, ${t.percentuale}, ${t.importo})`);
    }
    return { id: nuovo.id };
  });
}

export type CampiIncarico = {
  dataFirma: string | null;
  budgetLavori: number | null;
  prezzoVendita: number | null;
  scomputo: number;
  feeConcordata: number | null;
  cantiereId: string | null;
  contrattoId: string | null;
  note: string | null;
};

/** Un incarico in bozza o attivo, bloccato per la modifica. */
async function incaricoModificabile(tx: Transazione, id: string) {
  const i = await tx.una<{ servizio: ServizioIncarico; stato: StatoIncarico; fee_calcolata: number | null; fee_concordata: number | null; data_firma: string | null; cliente_id: string; contatto_id: string }>(sql`
    select i.servizio, i.stato, i.fee_calcolata::float8 as fee_calcolata, i.fee_concordata::float8 as fee_concordata, i.data_firma::text as data_firma,
      i.cliente_id, cr.contatto_id
    from public.incarichi i join public.clienti_renovation cr on cr.id = i.cliente_id where i.id = ${id} for update of i`);
  if (!i) throw new ErroreDati("non_trovato", "Incarico non trovato.");
  if (i.stato === "concluso" || i.stato === "annullato") {
    throw new ErroreDati("regola", `L'incarico è «${NOMI_STATI_INCARICO[i.stato].toLowerCase()}»: riaprilo per cambiarlo.`);
  }
  return i;
}

/**
 * Salva i dati dell'incarico. La fee di listino la ricalcola il server: dal budget (project
 * management) o dal prezzo di vendita (programma investitori), coi parametri in vigore alla firma.
 */
export async function modificaIncarico(utente: Utente, id: string, d: CampiIncarico): Promise<{ feeCalcolata: number | null; avviso: string | null }> {
  return comeUtente(utente, async (tx) => {
    const i = await incaricoModificabile(tx, id);
    if (i.stato !== "bozza" && !d.dataFirma) throw new ErroreDati("regola", "L'incarico è firmato: la data della firma resta.");
    if (d.cantiereId) {
      const c = await tx.una<{ id: string }>(sql`select id from public.cantieri where id = ${d.cantiereId} and cliente_id = ${i.contatto_id}`);
      if (!c) throw new ErroreDati("regola", "Il cantiere scelto non è di questo cliente.");
    }
    if (d.contrattoId) {
      const doc = await tx.una<{ id: string }>(sql`select id from public.documenti where id = ${d.contrattoId} and contatto_id = ${i.contatto_id}`);
      if (!doc) throw new ErroreDati("regola", "Il contratto scelto non è tra i documenti del cliente.");
    }
    const p = await parametriAl(tx, d.dataFirma);
    const listino = feeDiListino(i.servizio, { budgetLavori: d.budgetLavori, prezzoVendita: d.prezzoVendita, attuale: i.fee_calcolata }, p.conti.renovation);
    await tx.esegui(sql`
      update public.incarichi set data_firma = ${d.dataFirma}, budget_lavori = ${d.budgetLavori}, prezzo_vendita = ${d.prezzoVendita},
        fee_calcolata = ${listino.fee}, scomputo = ${d.scomputo}, fee_concordata = ${d.feeConcordata}, cantiere_id = ${d.cantiereId},
        contratto_id = ${d.contrattoId}, note = ${d.note}
      where id = ${id}`);
    return { feeCalcolata: listino.fee, avviso: listino.fee === null ? primoErrore(listino.controlli) : null };
  });
}

/**
 * Cambia lo stato di un incarico lungo i passaggi permessi (passaggiIncarico). Firmato (da bozza ad
 * attivo) vuole la data della firma; da lì il cliente lo vede, e la sua trattativa passa a
 * «Incarico firmato». Annullare una bozza svuota la data scritta in anticipo: così la data della
 * firma resta il segno che l'incarico è stato firmato, e un incarico firmato e annullato si riapre
 * ma non torna in bozza (dove si cancellerebbe con le sue tranche).
 */
export async function cambiaStatoIncaricoDi(utente: Utente, id: string, a: StatoIncarico, dataFirma: string | null = null): Promise<{ cliente: StatoCliente | null }> {
  return comeUtente(utente, async (tx) => {
    const i = await tx.una<{ stato: StatoIncarico; data_firma: string | null; cliente_id: string }>(sql`
      select stato, data_firma::text as data_firma, cliente_id from public.incarichi where id = ${id} for update`);
    if (!i) throw new ErroreDati("non_trovato", "Incarico non trovato.");
    if (!passaggiIncarico(i.stato, i.data_firma !== null).includes(a)) {
      if (i.stato === "annullato" && a === "bozza") {
        throw new ErroreDati("regola", "L'incarico è stato firmato: non torna in bozza e non si cancella. Se serve, riaprilo.");
      }
      if (i.stato === "annullato" && a === "attivo") {
        throw new ErroreDati("regola", "L'incarico non è mai stato firmato: riportalo in bozza e segnalo come firmato con la data della firma.");
      }
      throw new ErroreDati("regola", `L'incarico è «${NOMI_STATI_INCARICO[i.stato].toLowerCase()}»: non passa a «${NOMI_STATI_INCARICO[a].toLowerCase()}».`);
    }
    if (a === "attivo" && i.stato === "bozza") {
      const firma = dataFirma ?? i.data_firma;
      if (!firma) throw new ErroreDati("regola", "Scrivi la data della firma.");
      await tx.esegui(sql`update public.incarichi set stato = 'attivo', data_firma = ${firma} where id = ${id}`);
      return { cliente: await avanzaCliente(tx, i.cliente_id, "incarico_firmato") };
    }
    if (a === "annullato" && i.stato === "bozza") {
      await tx.esegui(sql`update public.incarichi set stato = 'annullato', data_firma = null where id = ${id}`);
      return { cliente: null };
    }
    await tx.esegui(sql`update public.incarichi set stato = ${a} where id = ${id}`);
    return { cliente: null };
  });
}

/**
 * Cancella un incarico in bozza con le sue tranche (l'offerta torna senza incarico). Mai se qualcosa
 * è già stato fatturato: una tranche fatturata, incassata o con la sua fattura, o una fattura
 * collegata all'incarico. Ricreato dall'offerta, si fatturerebbe di nuovo.
 */
export async function eliminaIncarico(utente: Utente, id: string): Promise<{ clienteId: string; offertaId: string | null }> {
  return comeUtente(utente, async (tx) => {
    const i = await tx.una<{ stato: StatoIncarico; cliente_id: string; offerta_id: string | null; fatturato: boolean }>(sql`
      select i.stato, i.cliente_id, i.offerta_id,
        (exists (select 1 from public.incarichi_tranche t where t.incarico_id = i.id and (t.stato <> 'da_fatturare' or t.fattura_id is not null))
          or exists (select 1 from public.fatture f where f.incarico_id = i.id)) as fatturato
      from public.incarichi i where i.id = ${id} for update of i`);
    if (!i) throw new ErroreDati("non_trovato", "Incarico non trovato.");
    if (i.stato !== "bozza") throw new ErroreDati("regola", "Si cancella solo un incarico in bozza: questo si annulla.");
    if (i.fatturato) throw new ErroreDati("regola", "L'incarico ha tranche o fatture già emesse: non si cancella, si annulla.");
    await tx.esegui(sql`delete from public.incarichi where id = ${id}`);
    return { clienteId: i.cliente_id, offertaId: i.offerta_id };
  });
}

/**
 * Rifà le tranche dalla fee concordata con le frazioni del listino. Solo se nessuna è già
 * fatturata o incassata; le scadenze già scritte restano sulla tranche con lo stesso numero.
 */
export async function ricalcolaTranche(utente: Utente, id: string): Promise<{ quante: number }> {
  return comeUtente(utente, async (tx) => {
    const i = await incaricoModificabile(tx, id);
    const esistenti = await trancheDi(tx, id);
    if (esistenti.some((t) => t.stato !== "da_fatturare")) {
      throw new ErroreDati("regola", "Ci sono tranche già fatturate o incassate: correggi le singole tranche.");
    }
    const p = await parametriAl(tx, i.data_firma);
    const calcolo = trancheDiFee(i.fee_concordata, i.servizio, p.conti.renovation);
    const problema = primoErrore(calcolo.controlli);
    if (problema) throw new ErroreDati("regola", problema);
    const scadenze = new Map(esistenti.map((t) => [t.numero, t.scadenza]));
    await tx.esegui(sql`delete from public.incarichi_tranche where incarico_id = ${id}`);
    for (const t of calcolo.tranche) {
      await tx.esegui(sql`
        insert into public.incarichi_tranche (incarico_id, numero, descrizione, percentuale, importo, scadenza)
        values (${id}, ${t.numero}, ${t.descrizione}, ${t.percentuale}, ${t.importo}, ${scadenze.get(t.numero) ?? null})`);
    }
    return { quante: calcolo.tranche.length };
  });
}

export type CampiTranche = { descrizione: string; importo: number; scadenza: string | null };

/**
 * Aggiunge una tranche (la prossima per numero) o ne modifica una. L'importo di una tranche già
 * fatturata o incassata non cambia; la frazione della fee si ricava dall'importo.
 */
export async function salvaTranche(utente: Utente, incaricoId: string, trancheId: string | null, d: CampiTranche): Promise<{ numero: number }> {
  return comeUtente(utente, async (tx) => {
    const i = await incaricoModificabile(tx, incaricoId);
    const percentuale = percentualeDi(d.importo, i.fee_concordata);
    if (trancheId) {
      const t = await tx.una<{ numero: number; stato: StatoTranche; importo: number }>(sql`
        select numero::int as numero, stato, importo::float8 as importo from public.incarichi_tranche
        where id = ${trancheId} and incarico_id = ${incaricoId} for update`);
      if (!t) throw new ErroreDati("non_trovato", "Tranche non trovata.");
      if (t.stato !== "da_fatturare" && Math.abs(t.importo - d.importo) >= 0.005) {
        throw new ErroreDati("regola", `La tranche è «${NOMI_STATI_TRANCHE[t.stato].toLowerCase()}»: l'importo non cambia. Riportala prima da fatturare.`);
      }
      await tx.esegui(sql`
        update public.incarichi_tranche set descrizione = ${d.descrizione}, importo = ${d.importo}, scadenza = ${d.scadenza}, percentuale = ${percentuale}
        where id = ${trancheId}`);
      return { numero: t.numero };
    }
    const ultima = await tx.una<{ numero: number }>(sql`select coalesce(max(numero), 0)::int as numero from public.incarichi_tranche where incarico_id = ${incaricoId}`);
    const numero = (ultima?.numero ?? 0) + 1;
    if (numero > MASSIMO_TRANCHE) throw new ErroreDati("regola", `Al massimo ${MASSIMO_TRANCHE} tranche per incarico.`);
    await tx.esegui(sql`
      insert into public.incarichi_tranche (incarico_id, numero, descrizione, percentuale, importo, scadenza)
      values (${incaricoId}, ${numero}, ${d.descrizione}, ${percentuale}, ${d.importo}, ${d.scadenza})`);
    return { numero };
  });
}

/** Fatturata, incassata o di nuovo da fatturare, lungo i passaggi permessi; mai su un incarico in bozza o annullato. */
export async function cambiaStatoTrancheDi(utente: Utente, trancheId: string, a: StatoTranche): Promise<{ incaricoId: string; numero: number }> {
  return comeUtente(utente, async (tx) => {
    const t = await tx.una<{ incarico_id: string; numero: number; stato: StatoTranche; stato_incarico: StatoIncarico }>(sql`
      select t.incarico_id, t.numero::int as numero, t.stato, i.stato as stato_incarico
      from public.incarichi_tranche t join public.incarichi i on i.id = t.incarico_id where t.id = ${trancheId} for update of t`);
    if (!t) throw new ErroreDati("non_trovato", "Tranche non trovata.");
    if (t.stato_incarico === "bozza") throw new ErroreDati("regola", "L'incarico è in bozza: segnalo come firmato prima di fatturare.");
    if (t.stato_incarico === "annullato") throw new ErroreDati("regola", "L'incarico è annullato: le sue tranche non si fatturano.");
    if (!PASSAGGI_TRANCHE[t.stato].includes(a)) {
      throw new ErroreDati("regola", `La tranche è «${NOMI_STATI_TRANCHE[t.stato].toLowerCase()}»: non passa a «${NOMI_STATI_TRANCHE[a].toLowerCase()}».`);
    }
    await tx.esegui(sql`update public.incarichi_tranche set stato = ${a} where id = ${trancheId}`);
    return { incaricoId: t.incarico_id, numero: t.numero };
  });
}

/** Cancella una tranche ancora da fatturare. */
export async function eliminaTranche(utente: Utente, trancheId: string): Promise<{ incaricoId: string; numero: number }> {
  return comeUtente(utente, async (tx) => {
    const t = await tx.una<{ incarico_id: string; numero: number; stato: StatoTranche }>(sql`
      select incarico_id, numero::int as numero, stato from public.incarichi_tranche where id = ${trancheId}`);
    if (!t) throw new ErroreDati("non_trovato", "Tranche non trovata.");
    await incaricoModificabile(tx, t.incarico_id);
    if (t.stato !== "da_fatturare") throw new ErroreDati("regola", "Si cancella solo una tranche ancora da fatturare.");
    await tx.esegui(sql`delete from public.incarichi_tranche where id = ${trancheId}`);
    return { incaricoId: t.incarico_id, numero: t.numero };
  });
}

/** Una tranche con il suo incarico, per la pagina di modifica; null se non si vede. */
export async function schedaTranche(
  utente: Utente,
  trancheId: string,
): Promise<{ tranche: RigaTranche; incaricoId: string; statoIncarico: StatoIncarico; feeConcordata: number | null; clienteNome: string } | null> {
  if (!eUuid(trancheId)) return null;
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<RigaTranche & { incarico_id: string; stato_incarico: StatoIncarico; fee_concordata: number | null; cliente_nome: string }>(sql`
      select t.id, t.numero::int as numero, t.descrizione, t.percentuale::float8 as percentuale, t.importo::float8 as importo,
        t.scadenza::text as scadenza, t.stato, t.fattura_id, t.incarico_id, i.stato as stato_incarico,
        i.fee_concordata::float8 as fee_concordata, k.nome as cliente_nome
      from public.incarichi_tranche t join public.incarichi i on i.id = t.incarico_id
        join public.clienti_renovation cr on cr.id = i.cliente_id join public.contatti k on k.id = cr.contatto_id
      where t.id = ${trancheId}`);
    if (!r) return null;
    const { incarico_id, stato_incarico, fee_concordata, cliente_nome, ...tranche } = r;
    return { tranche, incaricoId: incarico_id, statoIncarico: stato_incarico, feeConcordata: fee_concordata, clienteNome: cliente_nome };
  });
}

// ─── Listino ──────────────────────────────────────────────────────────────────────────────────

export type ListinoInVigore = {
  renovation: ParametriRenovation;
  validoDal: string;
  /** Il listino è ancora quello di esempio della migrazione. */
  esempio: boolean;
  /** Che cosa non va nei parametri (vuoto se il listino è completo). */
  problemi: string[];
};

/** Il listino Renovation in vigore oggi, con i suoi problemi se i parametri sono incompleti. */
export async function listinoInVigore(utente: Utente): Promise<ListinoInVigore> {
  return comeUtente(utente, async (tx) => {
    const p = await parametriInVigore(tx);
    const renovation = p.conti.renovation;
    return {
      renovation,
      validoDal: renovation.validiDal,
      esempio: p.diEsempio.includes("renovation"),
      problemi: controllaParametriRenovation(renovation).map((c) => c.messaggio),
    };
  });
}
