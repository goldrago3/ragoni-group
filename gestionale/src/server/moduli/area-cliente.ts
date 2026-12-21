import "server-only";
// L'area del cliente di Ragoni Renovation: il suo cantiere (avanzamento, spesa, SAL, aggiornamenti)
// e i pagamenti alle imprese con i documenti. Tutto si legge con l'identità del cliente: le
// policy (0005, 0008, 0020) gli danno solo i cantieri dove è il committente, i SAL non in bozza, i
// pagamenti non annullati, il diario e i documenti che abbiamo reso visibili a lui, e il
// cronoprogramma da cronoprogramma_cliente() senza note né responsabile. Qui si scelgono solo i
// campi da mostrare: niente note interne, nota del direttore, ritenute o compensi.
import { comeUtente, type Utente } from "@/server/contesto";
import { sql } from "@/server/db";
import { cronoprogrammaCliente, diarioDi, leggiCantiere, pagamentiDi, salDi, variantiDi, type AttivitaCliente } from "./cantieri";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CantiereDelCliente = { id: string; nome: string; stato: string };

/** I cantieri dove chi chiede è il committente: prima quelli in corso. */
export async function cantieriDelCliente(utente: Utente): Promise<CantiereDelCliente[]> {
  if (utente.ruolo !== "cliente") return [];
  return comeUtente(utente, (tx) =>
    tx.righe<CantiereDelCliente>(sql`
      select c.id, c.nome, c.stato from public.cantieri c
      where c.cliente_id = (select public.mio_contatto())
      order by case c.stato when 'in_corso' then 0 when 'sospeso' then 1 when 'preparazione' then 2 else 3 end,
        coalesce(c.inizio_effettivo, c.inizio_previsto) desc nulls last, c.nome
    `),
  );
}

export interface SalCliente {
  id: string;
  numero: number;
  impresa: string | null;
  dal: string | null;
  al: string | null;
  data: string;
  importo: number;
  stato: string;
}

export interface CantiereCliente {
  id: string;
  nome: string;
  stato: string;
  indirizzo: string | null;
  descrizione: string | null;
  inizio: string | null;
  finePrevista: string | null;
  fineEffettiva: string | null;
  budget: number | null;
  aggiornatoIl: string;
}

export interface DatiCantiereCliente {
  cantiere: CantiereCliente;
  /** Gli altri cantieri dello stesso cliente, per passare dall'uno all'altro. */
  altri: CantiereDelCliente[];
  attivita: AttivitaCliente[];
  sal: SalCliente[];
  varianti: { numero: number; data: string; descrizione: string; importo: number; stato: string }[];
  pagamenti: { id: string; impresa: string | null; descrizione: string; importo: number; stato: string; dataPrevista: string | null; dataPagamento: string | null }[];
  aggiornamenti: { id: string; data: string; testo: string }[];
}

async function indirizzoDi(utente: Utente, cantiereId: string): Promise<string | null> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ via: string | null; civico: string | null; comune: string }>(sql`
      select b.via, b.civico, b.comune from public.cantieri c join public.beni b on b.id = c.bene_id where c.id = ${cantiereId}
    `),
  );
  if (!riga) return null;
  const strada = [riga.via, riga.civico].filter(Boolean).join(" ");
  return [strada, riga.comune].filter(Boolean).join(", ");
}

/** Il cantiere del cliente (quello chiesto, se è suo, o il primo); null se non ne ha. */
export async function datiCantiereCliente(utente: Utente, cantiereId?: string): Promise<DatiCantiereCliente | null> {
  const cantieri = await cantieriDelCliente(utente);
  const scelto = cantiereId && ID.test(cantiereId) ? cantieri.find((c) => c.id === cantiereId) : cantieri[0];
  if (!scelto) return null;
  const [c, indirizzo, attivita, sal, varianti, pagamenti, diario] = await Promise.all([
    leggiCantiere(utente, scelto.id),
    indirizzoDi(utente, scelto.id),
    cronoprogrammaCliente(utente, scelto.id),
    salDi(utente, scelto.id),
    variantiDi(utente, scelto.id),
    pagamentiDi(utente, scelto.id),
    diarioDi(utente, scelto.id, { pagina: 1, perPagina: 20 }),
  ]);
  if (!c) return null;
  return {
    cantiere: {
      id: c.id,
      nome: c.nome,
      stato: c.stato,
      indirizzo,
      descrizione: c.descrizione,
      inizio: c.inizio_effettivo ?? c.inizio_previsto,
      finePrevista: c.fine_prevista,
      fineEffettiva: c.fine_effettiva,
      budget: c.budget_lavori,
      aggiornatoIl: c.aggiornato_il,
    },
    altri: cantieri.filter((x) => x.id !== scelto.id),
    attivita,
    // Le bozze non arrivano (policy sal_cliente); per sicurezza si tolgono anche qui.
    sal: sal
      .filter((s) => s.stato !== "bozza")
      .map((s) => ({ id: s.id, numero: s.numero, impresa: s.impresa_nome, dal: s.periodo_dal, al: s.periodo_al, data: s.data, importo: s.importo, stato: s.stato })),
    varianti: varianti.map((v) => ({ numero: v.numero, data: v.data, descrizione: v.descrizione, importo: v.importo, stato: v.stato })),
    pagamenti: pagamenti
      .filter((p) => p.stato !== "annullato")
      .map((p) => ({
        id: p.id,
        impresa: p.beneficiario_nome,
        descrizione: p.descrizione,
        importo: p.importo,
        stato: p.stato,
        dataPrevista: p.data_prevista,
        dataPagamento: p.data_pagamento,
      })),
    aggiornamenti: diario.voci.filter((v) => v.visibile_cliente).map((v) => ({ id: v.id, data: v.data, testo: v.testo })),
  };
}

export interface DocumentoCantiere {
  id: string;
  titolo: string;
  tipo: string;
  data: string;
  nomeFile: string;
  mime: string;
  dimensione: number;
}

/** I documenti del cantiere resi visibili al cliente, dal più recente; le foto stanno negli aggiornamenti. */
export async function documentiCantiereCliente(utente: Utente, cantiereId: string): Promise<DocumentoCantiere[]> {
  if (utente.ruolo !== "cliente" || !ID.test(cantiereId)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{ id: string; titolo: string; tipo: string; data: string; nome_file: string; mime: string; dimensione: number }>(sql`
      select d.id, d.titolo, d.tipo, coalesce(d.data_documento, d.creato_il::date)::text as data, d.nome_file, d.mime,
        d.dimensione::float8 as dimensione
      from public.documenti d
      where d.cantiere_id = ${cantiereId} and d.visibile_cliente and d.tipo not in ('foto', 'identita')
      order by coalesce(d.data_documento, d.creato_il::date) desc, d.creato_il desc, d.id
      limit 200
    `),
  );
  return righe.map((r) => ({ id: r.id, titolo: r.titolo, tipo: r.tipo, data: r.data, nomeFile: r.nome_file, mime: r.mime, dimensione: Number(r.dimensione) }));
}
