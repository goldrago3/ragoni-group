// Fatture, scadenzario e FatturaPA. Tutto gira con i permessi di chi chiede (comeUtente): fatture e
// scadenze sono degli interni (amministratore e soci); il cliente legge solo le fatture emesse a
// lui, e mai la nota interna (fatture_interne, 0040).
//
// Il giro di una fattura emessa: bozza (si scrive e si corregge, con un numero provvisorio) →
// emessa (prende il numero della serie della società e il progressivo d'invio, dopo il controllo
// FatturaPA) → inviata allo SDI → consegnata, oppure scartata (si corregge e si rimanda, con un
// progressivo nuovo) → incassata. Una fattura ricevuta si registra come «da pagare» e poi si segna
// pagata. I totali li calcola _lib/totali.ts, gli stessi del file FatturaPA.
//
// Il file FatturaPA si genera con @/server/fatturapa e si controlla con lo schema ufficiale prima di
// ogni scaricamento e invio; si invia con @/server/sdi (in sviluppo la simulazione, che lo dice).
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { dividiNomeCognome } from "@/app/(interno)/fatture/_lib/nome";
import { numeroBozza, postoNellaSerie, prossimoNumero } from "@/app/(interno)/fatture/_lib/numerazione";
import { calcolaTotali, DECIMALI, decimali, type TotaliFattura } from "@/app/(interno)/fatture/_lib/totali";
import {
  DIREZIONI,
  MASSIMO_RIGHE,
  SOCIETA,
  STATI,
  type Direzione,
  type FiltroScadenza,
  type OrdineFatture,
  type Societa,
  type Stato,
} from "@/app/(interno)/fatture/tipi";
import {
  GRUPPI_SCADENZARIO,
  STATI_SCADENZA,
  TIPI_DA_INCASSARE,
  TIPI_DA_PAGARE,
  TIPI_SCADENZA,
  type GruppoScadenzario,
  type SommeScadenzario,
  type StatoScadenza,
  type TipoScadenza,
  type VoceScadenzario,
} from "@/app/(interno)/scadenze/tipi";
import { piuGiorni, lunediDi } from "@/app/(interno)/scadenze/_lib/settimane";
import { adesso, dataIso } from "@/lib/formato";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { archivio, percorsoDocumento, type Archivio } from "@/server/archivio";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";
import {
  controllaFattura,
  FatturaNonValida,
  generaFatturaPA,
  NATURE,
  TIPI_DOCUMENTO,
  validaFatturaPA,
  type Cedente,
  type Cliente,
  type FatturaAttiva,
  type Natura,
  type RegimeFiscale,
  type Segnalazione,
  type TipoDocumento as TipoDocumentoFatturaPA,
} from "@/server/fatturapa";
import { parametriInVigore } from "@/server/parametri";
import { leggiRiservati } from "@/server/riservati";
import {
  ErroreSdi,
  scegliInvioSdi,
  statoFatturaDopoInvio,
  TIPI_RICEVUTA,
  type EsitoInvio,
  type InvioSdi,
  type Ricevuta,
  type StatoInvio,
  type StatoSdi,
} from "@/server/sdi";

const id = z.uuid();
const eUuid = (valore: unknown): valore is string => id.safeParse(valore).success;

/** Un istante come testo ISO in UTC (per <time> e DataRelativa). */
function istante(colonna: string): Frammento {
  return sql.grezzo(`to_char(${colonna} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
}

function oggiDi(opzioni: { oggi?: string | undefined }): string {
  return opzioni.oggi ?? dataIso(adesso());
}

// ─── Elenco ───────────────────────────────────────────────────────────────────────────────

const ORDINI_SQL: Record<OrdineFatture, string> = {
  data: "f.data",
  numero: "f.numero",
  totale: "f.totale",
  scadenza: "f.scadenza",
  controparte: "lower(k.nome)",
};

export interface FiltriFatture {
  direzione?: Direzione | undefined;
  stato?: Stato | undefined;
  societa?: Societa | undefined;
  controparteId?: string | undefined;
  anno?: number | undefined;
  scadenza?: FiltroScadenza | undefined;
  testo?: string | undefined;
  operazioneId?: string | undefined;
  cantiereId?: string | undefined;
  ordina: OrdineFatture;
  verso: "asc" | "desc";
  pagina: number;
  perPagina: number;
  /** Oggi, 'AAAA-MM-GG' (nelle prove un giorno fisso). */
  oggi?: string | undefined;
}

export type RigaFattura = {
  id: string;
  direzione: Direzione;
  societa: Societa;
  tipo_documento: string;
  numero: string;
  data: string;
  stato: Stato;
  controparte_id: string;
  controparte_nome: string;
  operazione_id: string | null;
  operazione_codice: string | null;
  operazione_nome: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
  imponibile: number;
  iva: number;
  totale: number;
  ritenuta: number;
  scadenza: string | null;
  pagata_il: string | null;
  sdi_stato: string | null;
};

export interface SommeFatture {
  /** Quante fatture con i filtri. */
  totale: number;
  /** Totale documento delle fatture non in bozza né annullate. */
  importo: number;
  /** Netto ancora da incassare (emesse) e da pagare (ricevute). */
  daIncassare: number;
  daPagare: number;
  /** Quante sono scadute e non pagate. */
  scadute: number;
}

const APERTA = sql`f.stato not in ('bozza', 'pagata', 'annullata')`;

const COLONNE_FATTURA = sql`f.id, f.direzione, f.societa, f.tipo_documento, f.numero, f.data::text as data, f.stato,
  f.controparte_id, k.nome as controparte_nome,
  f.operazione_id, o.codice as operazione_codice, o.nome as operazione_nome,
  f.cantiere_id, c.codice as cantiere_codice, c.nome as cantiere_nome,
  f.imponibile::float8 as imponibile, f.iva::float8 as iva, f.totale::float8 as totale, f.ritenuta::float8 as ritenuta,
  f.scadenza::text as scadenza, f.pagata_il::text as pagata_il, f.sdi_stato`;

const LEGAMI_FATTURA = sql`join public.contatti k on k.id = f.controparte_id
  left join public.operazioni o on o.id = f.operazione_id
  left join public.cantieri c on c.id = f.cantiere_id`;

function condizioniFatture(f: FiltriFatture, oggi: string): Frammento[] {
  const dove: Frammento[] = [];
  if (f.direzione) dove.push(sql`f.direzione = ${f.direzione}`);
  if (f.stato) dove.push(sql`f.stato = ${f.stato}`);
  if (f.societa) dove.push(sql`f.societa = ${f.societa}`);
  if (f.controparteId !== undefined) dove.push(eUuid(f.controparteId) ? sql`f.controparte_id = ${f.controparteId}` : sql`false`);
  if (f.operazioneId !== undefined) dove.push(eUuid(f.operazioneId) ? sql`f.operazione_id = ${f.operazioneId}` : sql`false`);
  if (f.cantiereId !== undefined) dove.push(eUuid(f.cantiereId) ? sql`f.cantiere_id = ${f.cantiereId}` : sql`false`);
  if (f.anno) dove.push(sql`f.data >= make_date(${f.anno}::int, 1, 1) and f.data < make_date(${f.anno}::int + 1, 1, 1)`);
  switch (f.scadenza) {
    case "aperte":
      dove.push(APERTA);
      break;
    case "scadute":
      dove.push(sql`${APERTA} and f.scadenza < ${oggi}::date`);
      break;
    case "settimana":
      dove.push(sql`${APERTA} and f.scadenza between ${oggi}::date and ${oggi}::date + 7`);
      break;
    case "mese":
      dove.push(sql`${APERTA} and f.scadenza between ${oggi}::date and ${oggi}::date + 30`);
      break;
    case "senza":
      dove.push(sql`f.scadenza is null`);
      break;
    default:
      break;
  }
  if (f.testo) {
    const { termini, codice } = preparaRicerca(f.testo);
    const parole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`f.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
    const perCodice = codice ? sql`(o.codice = ${codice} or c.codice = ${codice})` : null;
    const numero = sql`lower(f.numero) = lower(${f.testo.trim().slice(0, 20)})`;
    const condizione = [perCodice, parole, numero].filter((x): x is Frammento => x !== null);
    dove.push(sql`(${sql.unisci(condizione, " or ")})`);
  }
  return dove;
}

function dove(condizioni: Frammento[]): Frammento {
  return condizioni.length > 0 ? sql`where ${sql.unisci(condizioni, " and ")}` : sql.vuoto;
}

/** Una pagina delle fatture e le somme di tutte quelle filtrate. */
export async function elencoFatture(utente: Utente, f: FiltriFatture): Promise<{ righe: RigaFattura[]; somme: SommeFatture }> {
  const oggi = oggiDi(f);
  const perPagina = Math.min(Math.max(Math.trunc(f.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(f.pagina), 1);
  const filtro = dove(condizioniFatture(f, oggi));
  // Un'espressione fissa di ORDINI_SQL scelta con una chiave già controllata.
  const ordine = sql.grezzo(ORDINI_SQL[f.ordina] ?? ORDINI_SQL.data);
  return comeUtente(utente, async (tx) => {
    const somme = await tx.una<{ totale: number; importo: number; da_incassare: number; da_pagare: number; scadute: number }>(sql`
      select count(*)::int as totale,
        coalesce(sum(f.totale) filter (where f.stato not in ('bozza', 'annullata')), 0)::float8 as importo,
        coalesce(sum(f.totale - f.ritenuta) filter (where f.direzione = 'attiva' and ${APERTA}), 0)::float8 as da_incassare,
        coalesce(sum(f.totale - f.ritenuta) filter (where f.direzione = 'passiva' and ${APERTA}), 0)::float8 as da_pagare,
        (count(*) filter (where ${APERTA} and f.scadenza < ${oggi}::date))::int as scadute
      from public.fatture f ${LEGAMI_FATTURA} ${filtro}
    `);
    const righe = await tx.righe<RigaFattura>(sql`
      select ${COLONNE_FATTURA}
      from public.fatture f ${LEGAMI_FATTURA}
      ${filtro}
      order by ${ordine} ${sql.direzione(f.verso)} nulls last, f.data desc, f.creato_il desc, f.id
      limit ${perPagina} offset ${(pagina - 1) * perPagina}
    `);
    return {
      righe,
      somme: {
        totale: somme?.totale ?? 0,
        importo: somme?.importo ?? 0,
        daIncassare: somme?.da_incassare ?? 0,
        daPagare: somme?.da_pagare ?? 0,
        scadute: somme?.scadute ?? 0,
      },
    };
  });
}

/** Per i filtri: gli anni con fatture e le controparti che ne hanno almeno una. */
export async function opzioniFiltriFatture(utente: Utente): Promise<{ anni: number[]; controparti: { id: string; nome: string }[] }> {
  return comeUtente(utente, async (tx) => {
    const anni = await tx.righe<{ anno: number }>(sql`select distinct extract(year from f.data)::int as anno from public.fatture f order by 1 desc`);
    const controparti = await tx.righe<{ id: string; nome: string }>(sql`
      select k.id, k.nome from public.contatti k
      where exists (select 1 from public.fatture f where f.controparte_id = k.id)
      order by lower(k.nome) limit 1000`);
    return { anni: anni.map((a) => a.anno), controparti };
  });
}

// ─── Le scelte del modulo ─────────────────────────────────────────────────────────────────

export type ControparteScelta = {
  id: string;
  nome: string;
  tipo: "persona" | "societa";
  partita_iva: string | null;
  codice_destinatario: string | null;
  pec: string | null;
};

export interface ScelteFattura {
  controparti: ControparteScelta[];
  operazioni: { id: string; codice: string; nome: string }[];
  cantieri: { id: string; codice: string; nome: string }[];
  /** Le aliquote IVA che compaiono nei parametri in vigore, in percento (22, 10): suggerimenti. */
  aliquote: number[];
  nature: { codice: Natura; descrizione: string }[];
  tipiDocumento: { codice: TipoDocumentoFatturaPA; nome: string }[];
  /** Le nostre società come le dicono i parametri; esempio = dati ancora da sostituire. */
  societa: { chiave: Societa; denominazione: string; esempio: boolean }[];
}

/** Tutte le aliquote «iva» scritte nei parametri (frazioni: 0,22), in percento e senza doppioni. */
function aliquoteDaParametri(valore: unknown, trovate = new Set<number>()): Set<number> {
  if (Array.isArray(valore)) for (const v of valore) aliquoteDaParametri(v, trovate);
  else if (valore && typeof valore === "object") {
    for (const [chiave, v] of Object.entries(valore)) {
      if (chiave === "iva" && typeof v === "number" && v > 0 && v < 1) trovate.add(Math.round(v * 10_000) / 100);
      else aliquoteDaParametri(v, trovate);
    }
  }
  return trovate;
}

export async function scelteFattura(utente: Utente): Promise<ScelteFattura> {
  return comeUtente(utente, async (tx) => {
    const controparti = await tx.righe<ControparteScelta>(sql`
      select k.id, k.nome, k.tipo, k.partita_iva, k.codice_destinatario, k.pec
      from public.contatti k where not k.archiviato and k.anonimizzato_il is null
      order by lower(k.nome) limit 3000`);
    const operazioni = await tx.righe<{ id: string; codice: string; nome: string }>(sql`
      select o.id, o.codice, o.nome from public.operazioni o order by o.codice desc limit 1000`);
    const cantieri = await tx.righe<{ id: string; codice: string; nome: string }>(sql`
      select c.id, c.codice, c.nome from public.cantieri c order by c.codice desc limit 1000`);
    const parametri = await parametriInVigore(tx);
    const aliquote = [...aliquoteDaParametri(Object.values(parametri.grezzi).map((g) => g.valore))].sort((a, b) => b - a);
    const gruppoSocieta = parametri.grezzi.societa;
    const societa = SOCIETA.map((chiave) => {
      const dati = (gruppoSocieta?.valore as Record<string, { denominazione?: unknown }> | undefined)?.[chiave];
      return {
        chiave,
        denominazione: typeof dati?.denominazione === "string" ? dati.denominazione : chiave,
        esempio: gruppoSocieta?.esempio ?? true,
      };
    });
    return {
      controparti,
      operazioni,
      cantieri,
      aliquote,
      nature: (Object.keys(NATURE) as Natura[]).map((codice) => ({ codice, descrizione: NATURE[codice] })),
      tipiDocumento: (Object.keys(TIPI_DOCUMENTO) as TipoDocumentoFatturaPA[]).map((codice) => ({ codice, nome: TIPI_DOCUMENTO[codice] })),
      societa,
    };
  });
}

// ─── Scheda ───────────────────────────────────────────────────────────────────────────────

export type RigaDettaglio = {
  id: string;
  numero_linea: number;
  descrizione: string;
  quantita: number;
  unita_misura: string | null;
  prezzo_unitario: number;
  aliquota_iva: number;
  natura: string | null;
  riferimento_normativo: string | null;
  importo: number;
};

export type ControparteFattura = {
  id: string;
  nome: string;
  tipo: "persona" | "societa";
  partita_iva: string | null;
  codice_destinatario: string | null;
  pec: string | null;
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string;
  archiviato: boolean;
  anonimizzato: boolean;
  /** C'è il codice fiscale tra i dati riservati (sì o no, mai il dato). */
  ha_codice_fiscale: boolean;
};

export type SchedaFattura = RigaFattura & {
  incarico_id: string | null;
  descrizione: string | null;
  sdi_identificativo: string | null;
  sdi_aggiornato_il: string | null;
  sdi_progressivo: string | null;
  xml_documento_id: string | null;
  pdf_documento_id: string | null;
  movimento_id: string | null;
  creato_il: string;
  aggiornato_il: string;
  note: string | null;
  sdi_messaggio: string | null;
  righe: RigaDettaglio[];
  controparte: ControparteFattura;
  riepiloghi: TotaliFattura["riepiloghi"];
};

async function leggiScheda(tx: Transazione, idFattura: string): Promise<SchedaFattura | null> {
  const riga = await tx.una<Omit<SchedaFattura, "righe" | "controparte" | "riepiloghi">>(sql`
    select ${COLONNE_FATTURA}, f.incarico_id, f.descrizione, f.sdi_identificativo,
      ${istante("f.sdi_aggiornato_il")} as sdi_aggiornato_il, f.sdi_progressivo,
      f.xml_documento_id, f.pdf_documento_id, f.movimento_id,
      ${istante("f.creato_il")} as creato_il, ${istante("f.aggiornato_il")} as aggiornato_il,
      n.note, n.sdi_messaggio
    from public.fatture f ${LEGAMI_FATTURA}
    left join public.fatture_interne n on n.id = f.id
    where f.id = ${idFattura}
  `);
  if (!riga) return null;
  const righe = await tx.righe<RigaDettaglio>(sql`
    select r.id, r.numero_linea, r.descrizione, r.quantita::float8 as quantita, r.unita_misura,
      r.prezzo_unitario::float8 as prezzo_unitario, r.aliquota_iva::float8 as aliquota_iva, r.natura,
      r.riferimento_normativo, r.importo::float8 as importo
    from public.fatture_righe r where r.fattura_id = ${idFattura} order by r.numero_linea
  `);
  const controparte = await tx.una<ControparteFattura>(sql`
    select k.id, k.nome, k.tipo, k.partita_iva, k.codice_destinatario, k.pec, k.indirizzo, k.cap, k.comune,
      k.provincia, k.nazione, k.archiviato, k.anonimizzato_il is not null as anonimizzato,
      coalesce((select r.codice_fiscale from public.riservati_presenti(k.id) r), false) as ha_codice_fiscale
    from public.contatti k where k.id = ${riga.controparte_id}
  `);
  if (!controparte) return null;
  const { riepiloghi } = calcolaTotali(
    righe.map((r) => ({
      quantita: r.quantita,
      prezzoUnitario: r.prezzo_unitario,
      aliquotaIva: r.aliquota_iva,
      natura: r.natura,
      riferimentoNormativo: r.riferimento_normativo,
    })),
    riga.ritenuta,
  );
  return { ...riga, righe, controparte, riepiloghi };
}

/** Una fattura con righe e controparte, o null se non c'è o chi guarda non la vede. */
export async function schedaFattura(utente: Utente, idFattura: string): Promise<SchedaFattura | null> {
  if (!eUuid(idFattura)) return null;
  return comeUtente(utente, (tx) => leggiScheda(tx, idFattura));
}

// ─── Scrittura ────────────────────────────────────────────────────────────────────────────

export type DatiRiga = {
  descrizione: string;
  quantita: number;
  unitaMisura?: string | undefined;
  prezzoUnitario: number;
  aliquotaIva: number;
  natura?: string | undefined;
  riferimentoNormativo?: string | undefined;
};

export interface DatiFattura {
  direzione: Direzione;
  societa: Societa;
  tipoDocumento: string;
  /** Solo per le ricevute: il numero del fornitore. Le emesse lo prendono all'emissione. */
  numero?: string | undefined;
  data: string;
  controparteId: string;
  operazioneId?: string | undefined;
  cantiereId?: string | undefined;
  descrizione?: string | undefined;
  scadenza?: string | undefined;
  /** Solo per le ricevute: l'importo della ritenuta d'acconto scritto dal fornitore. */
  ritenuta?: number | undefined;
  righe: DatiRiga[];
}

export type EsitoSalvataggio = { ok: true; id: string; numero: string; totali: TotaliFattura } | { ok: false; errori: Record<string, string> };

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Le regole del dominio, con gli errori per campo (stessi nomi del modulo). */
export function controllaDatiFattura(d: DatiFattura): Record<string, string> {
  const errori: Record<string, string> = {};
  if (!DIREZIONI.includes(d.direzione)) errori.direzione = "Scegli se è una fattura emessa o ricevuta.";
  if (!SOCIETA.includes(d.societa)) errori.societa = "Scegli la società.";
  if (!(d.tipoDocumento in TIPI_DOCUMENTO)) errori.tipoDocumento = "Scegli il tipo di documento.";
  if (!DATA.test(d.data)) errori.data = "Scrivi la data della fattura.";
  if (!eUuid(d.controparteId)) errori.controparte = d.direzione === "passiva" ? "Scegli il fornitore dalla rubrica." : "Scegli il cliente dalla rubrica.";
  if (d.operazioneId !== undefined && !eUuid(d.operazioneId)) errori.operazione = "Operazione non valida.";
  if (d.cantiereId !== undefined && !eUuid(d.cantiereId)) errori.cantiere = "Cantiere non valido.";
  if (d.descrizione !== undefined && d.descrizione.length > 1000) errori.descrizione = "Al massimo 1.000 caratteri.";
  if (d.scadenza !== undefined && (!DATA.test(d.scadenza) || (DATA.test(d.data) && d.scadenza < d.data))) {
    errori.scadenza = "La scadenza del pagamento non può venire prima della data della fattura.";
  }
  if (d.direzione === "passiva") {
    const numero = d.numero?.trim() ?? "";
    if (!numero) errori.numero = "Scrivi il numero della fattura, come lo ha scritto il fornitore.";
    else if (numero.length > 20) errori.numero = "Al massimo 20 caratteri.";
  } else if (d.ritenuta) {
    errori.ritenuta = "Le fatture che emettiamo noi non hanno ritenuta d'acconto.";
  }
  if (d.ritenuta !== undefined && (!Number.isFinite(d.ritenuta) || d.ritenuta < 0)) errori.ritenuta = "La ritenuta non può essere negativa.";
  else if (d.ritenuta !== undefined && decimali(d.ritenuta) > DECIMALI.importo) errori.ritenuta = "Al massimo 2 decimali: i centesimi, per esempio 200,50.";
  if (d.righe.length === 0) errori.righe = "Scrivi almeno una riga: che cosa si fattura, quantità e prezzo.";
  if (d.righe.length > MASSIMO_RIGHE) errori.righe = `Al massimo ${MASSIMO_RIGHE} righe: oltre, dividi la fattura.`;
  d.righe.forEach((r, i) => {
    const campo = (nome: string) => `righe.${i}.${nome}`;
    if (!r.descrizione.trim()) errori[campo("descrizione")] = "Scrivi che cosa si fattura.";
    else if (r.descrizione.length > 1000) errori[campo("descrizione")] = "Al massimo 1.000 caratteri.";
    // Il database tiene millesimi di quantità e centesimi di prezzo: con più decimali la riga salvata
    // non sarebbe quella scritta, e i totali della fattura non tornerebbero con le righe.
    if (!(r.quantita > 0) || r.quantita > 999_999_999) errori[campo("quantita")] = "La quantità deve essere più di zero.";
    else if (decimali(r.quantita) > DECIMALI.quantita) errori[campo("quantita")] = "Al massimo 3 decimali nella quantità, per esempio 2,125.";
    if (!Number.isFinite(r.prezzoUnitario) || Math.abs(r.prezzoUnitario) > 1_000_000_000) errori[campo("prezzoUnitario")] = "Scrivi il prezzo unitario.";
    else if (decimali(r.prezzoUnitario) > DECIMALI.importo) errori[campo("prezzoUnitario")] = "Al massimo 2 decimali nel prezzo: i centesimi, per esempio 1.250,50.";
    if (r.unitaMisura !== undefined && r.unitaMisura.length > 10) errori[campo("unitaMisura")] = "Al massimo 10 caratteri (ore, mq, pz).";
    if (!Number.isFinite(r.aliquotaIva) || r.aliquotaIva < 0 || r.aliquotaIva > 100) {
      errori[campo("aliquotaIva")] = "L'aliquota va da 0 a 100, in percento (22 per il 22%).";
    } else if (decimali(r.aliquotaIva) > DECIMALI.aliquota) {
      errori[campo("aliquotaIva")] = "Al massimo 2 decimali nell'aliquota, per esempio 22 o 5,5.";
    } else if (r.aliquotaIva === 0 && !r.natura) {
      errori[campo("natura")] = "Senza IVA serve la natura: dice perché l'IVA non c'è (esente, non imponibile, inversione contabile…).";
    } else if (r.aliquotaIva > 0 && r.natura) {
      errori[campo("natura")] = "La natura si indica solo con l'aliquota 0: togli l'una o l'altra.";
    }
    if (r.natura && !(r.natura in NATURE)) errori[campo("natura")] = "Natura non valida: scegline una dall'elenco.";
    if (r.riferimentoNormativo !== undefined && r.riferimentoNormativo.length > 100) errori[campo("riferimentoNormativo")] = "Al massimo 100 caratteri.";
  });
  if (Object.keys(errori).length === 0 && d.ritenuta) {
    const { totale } = calcolaTotali(d.righe, d.ritenuta);
    if (d.ritenuta > totale) errori.ritenuta = "La ritenuta non può superare il totale della fattura.";
  }
  return errori;
}

/** Le righe come vanno nel database: niente riferimento normativo dove c'è l'IVA. */
function righePulite(righe: readonly DatiRiga[]): DatiRiga[] {
  return righe.map((r) => ({
    descrizione: r.descrizione.trim(),
    quantita: r.quantita,
    unitaMisura: r.unitaMisura?.trim() || undefined,
    prezzoUnitario: r.prezzoUnitario,
    aliquotaIva: r.aliquotaIva,
    natura: r.aliquotaIva === 0 ? r.natura : undefined,
    riferimentoNormativo: r.aliquotaIva === 0 ? r.riferimentoNormativo?.trim() || undefined : undefined,
  }));
}

async function scriviRighe(tx: Transazione, idFattura: string, righe: readonly DatiRiga[]): Promise<void> {
  await tx.esegui(sql`delete from public.fatture_righe where fattura_id = ${idFattura}`);
  for (const [i, r] of righe.entries()) {
    await tx.esegui(sql`
      insert into public.fatture_righe
        (fattura_id, numero_linea, descrizione, quantita, unita_misura, prezzo_unitario, aliquota_iva, natura, riferimento_normativo)
      values (${idFattura}, ${i + 1}, ${r.descrizione}, ${r.quantita}, ${r.unitaMisura ?? null}, ${r.prezzoUnitario},
        ${r.aliquotaIva}, ${r.natura ?? null}, ${r.riferimentoNormativo ?? null})
    `);
  }
}

/** Il doppione di numero di una fattura ricevuta, detto sul campo giusto. */
function erroreDoppione(errore: unknown): Record<string, string> | null {
  if (errore instanceof ErroreDati && errore.codice === "doppione") {
    return { numero: "Di questo fornitore c'è già una fattura con questo numero nello stesso anno." };
  }
  return null;
}

/**
 * Una fattura nuova. Le emesse nascono in bozza, con un numero provvisorio; le ricevute come «da
 * pagare», con il numero del fornitore. Imponibile e IVA li calcola il server dalle righe.
 */
export async function creaFattura(utente: Utente, dati: DatiFattura): Promise<EsitoSalvataggio> {
  const errori = controllaDatiFattura(dati);
  if (Object.keys(errori).length > 0) return { ok: false, errori };
  const righe = righePulite(dati.righe);
  const ritenuta = dati.direzione === "passiva" ? (dati.ritenuta ?? 0) : 0;
  const totali = calcolaTotali(righe, ritenuta);
  const nuovo = randomUUID();
  const numero = dati.direzione === "attiva" ? numeroBozza(nuovo) : (dati.numero ?? "").trim();
  try {
    await comeUtente(utente, async (tx) => {
      await tx.esegui(sql`
        insert into public.fatture (id, direzione, societa, tipo_documento, numero, data, controparte_id, operazione_id,
          cantiere_id, descrizione, imponibile, iva, ritenuta, scadenza, stato)
        values (${nuovo}, ${dati.direzione}, ${dati.societa}, ${dati.tipoDocumento}, ${numero}, ${dati.data}, ${dati.controparteId},
          ${dati.operazioneId ?? null}, ${dati.cantiereId ?? null}, ${dati.descrizione?.trim() || null},
          ${totali.imponibile}, ${totali.iva}, ${ritenuta}, ${dati.scadenza ?? null},
          ${dati.direzione === "attiva" ? "bozza" : "ricevuta"})
      `);
      await scriviRighe(tx, nuovo, righe);
    });
  } catch (errore) {
    const doppione = erroreDoppione(errore);
    if (doppione) return { ok: false, errori: doppione };
    throw errore;
  }
  return { ok: true, id: nuovo, numero, totali };
}

/** Quando una fattura si può ancora correggere: bozza o scartata (emesse), da pagare (ricevute). */
const MODIFICABILE = sql`((direzione = 'attiva' and stato in ('bozza', 'scartata')) or (direzione = 'passiva' and stato in ('bozza', 'ricevuta')))`;

/**
 * Nessun invio allo SDI in corso. Il segno (fatture.sdi_invio_dal, 0040) lo mette il server quando
 * un invio parte e lo toglie salvando l'esito; se resta più di dieci minuti il server è caduto a
 * metà (un invio dura pochi secondi) e non vale più. Sta nella riga della fattura, così vale nelle
 * condizioni degli update anche se la riga cambia tra lettura e scrittura. Colonna senza alias.
 */
const SENZA_INVIO_IN_CORSO = sql`(sdi_invio_dal is null or sdi_invio_dal < now() - interval '10 minutes')`;
const INVIO_IN_CORSO = "Questa fattura sta partendo per lo SDI proprio adesso: aspetta qualche secondo e ricarica la pagina.";

/**
 * Dopo uno scarto la fattura si rimanda con lo stesso numero e la stessa data (LEGGIMI dello SDI); il
 * numero è della serie della società e dell'anno, quindi nemmeno la società cambia. Per cambiarle
 * si annulla e se ne fa una nuova. Gli errori per campo, o null se va bene.
 */
function campiFissiDopoScarto(prima: { societa: Societa; data: string }, dati: DatiFattura): Record<string, string> | null {
  const errori: Record<string, string> = {};
  if (dati.societa !== prima.societa) {
    errori.societa = "Dopo uno scarto la società resta la stessa: il numero è della sua serie. Per cambiarla annulla la fattura e fanne una nuova.";
  }
  if (dati.data !== prima.data) {
    errori.data = "Dopo uno scarto la data resta la stessa: lo SDI la vuole uguale. Per cambiarla annulla la fattura e fanne una nuova.";
  }
  return Object.keys(errori).length > 0 ? errori : null;
}

/**
 * Corregge una fattura (dati e righe insieme). Una emessa, inviata o consegnata non si tocca più:
 * si corregge con una nota di credito. Una scartata dallo SDI sì: si corregge e si rimanda con lo
 * stesso numero, la stessa società e la stessa data (il file prende un progressivo nuovo). Il verso
 * non cambia, e mentre la fattura parte per lo SDI non si tocca.
 */
export async function salvaFattura(utente: Utente, idFattura: string, dati: DatiFattura): Promise<EsitoSalvataggio> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  const errori = controllaDatiFattura(dati);
  if (Object.keys(errori).length > 0) return { ok: false, errori };
  const righe = righePulite(dati.righe);
  const ritenuta = dati.direzione === "passiva" ? (dati.ritenuta ?? 0) : 0;
  const totali = calcolaTotali(righe, ritenuta);
  try {
    return await comeUtente(utente, async (tx): Promise<EsitoSalvataggio> => {
      const prima = await tx.una<{ direzione: Direzione; stato: Stato; numero: string; societa: Societa; data: string; in_invio: boolean }>(sql`
        select direzione, stato, numero, societa, data::text as data, not ${SENZA_INVIO_IN_CORSO} as in_invio
        from public.fatture where id = ${idFattura}
      `);
      if (!prima) throw new ErroreDati("non_trovato", "Fattura non trovata.");
      if (prima.direzione !== dati.direzione) throw new ErroreDati("regola", "Una fattura emessa non diventa ricevuta, né il contrario.");
      if (prima.in_invio) throw new ErroreDati("regola", INVIO_IN_CORSO);
      if (prima.direzione === "attiva" && prima.stato === "scartata") {
        const fissi = campiFissiDopoScarto(prima, dati);
        if (fissi) return { ok: false, errori: fissi };
      }
      const numeroNuovo = prima.direzione === "passiva" ? (dati.numero ?? "").trim() : prima.numero;
      // Le stesse regole anche nella condizione: valgono pure se la riga è cambiata dopo la lettura.
      const fatto = await tx.una<{ numero: string }>(sql`
        update public.fatture set
          societa = ${dati.societa}, tipo_documento = ${dati.tipoDocumento}, numero = ${numeroNuovo}, data = ${dati.data},
          controparte_id = ${dati.controparteId}, operazione_id = ${dati.operazioneId ?? null}, cantiere_id = ${dati.cantiereId ?? null},
          descrizione = ${dati.descrizione?.trim() || null}, imponibile = ${totali.imponibile}, iva = ${totali.iva},
          ritenuta = ${ritenuta}, scadenza = ${dati.scadenza ?? null}
        where id = ${idFattura} and ${MODIFICABILE} and ${SENZA_INVIO_IN_CORSO}
          and (stato <> 'scartata' or (societa = ${dati.societa} and data = ${dati.data}::date))
        returning numero
      `);
      if (!fatto) {
        throw new ErroreDati(
          "regola",
          prima.direzione === "attiva"
            ? "Questa fattura è già emessa: non si modifica più. Per correggerla serve una nota di credito."
            : "Questa fattura è già pagata o annullata: non si modifica più.",
        );
      }
      await scriviRighe(tx, idFattura, righe);
      return { ok: true, id: idFattura, numero: fatto.numero, totali };
    });
  } catch (errore) {
    const doppione = erroreDoppione(errore);
    if (doppione) return { ok: false, errori: doppione };
    throw errore;
  }
}

/** Cancella una bozza, o una fattura ricevuta non ancora pagata (registrata per errore). */
export async function eliminaFattura(utente: Utente, idFattura: string): Promise<{ numero: string; direzione: Direzione }> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  return comeUtente(utente, async (tx) => {
    const tolta = await tx.una<{ numero: string; direzione: Direzione }>(sql`
      delete from public.fatture
      where id = ${idFattura} and ((direzione = 'attiva' and stato = 'bozza') or (direzione = 'passiva' and stato <> 'pagata'))
      returning numero, direzione
    `);
    if (tolta) return tolta;
    const esiste = await tx.una<{ direzione: Direzione }>(sql`select direzione from public.fatture where id = ${idFattura}`);
    if (!esiste) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    throw new ErroreDati(
      "regola",
      esiste.direzione === "attiva"
        ? "Si cancellano solo le bozze. Una fattura emessa si annulla (se non è partita) o si corregge con una nota di credito."
        : "Una fattura pagata non si cancella: togli prima il pagamento.",
    );
  });
}

/** La nota interna (solo interni): vuota la toglie. */
export async function salvaNotaFattura(utente: Utente, idFattura: string, testo: string | undefined): Promise<void> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  const nota = testo?.trim() || null;
  if (nota && nota.length > 2000) throw new ErroreDati("vincolo", "La nota può avere al massimo 2.000 caratteri.");
  await comeUtente(utente, async (tx) => {
    const esiste = await tx.una<{ id: string }>(sql`select id from public.fatture where id = ${idFattura}`);
    if (!esiste) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    await tx.esegui(sql`
      insert into public.fatture_interne (id, note) values (${idFattura}, ${nota})
      on conflict (id) do update set note = excluded.note
    `);
  });
}

// ─── Stati: emissione, annullamento, pagamento ────────────────────────────────────────────

const schemaSocietaParametri = z.object({
  denominazione: z.string().min(1),
  partitaIva: z.string().min(1),
  codiceFiscale: z.string().optional(),
  regimeFiscale: z.string().min(1),
  sede: z.object({
    indirizzo: z.string(),
    numeroCivico: z.string().optional(),
    cap: z.string().optional(),
    comune: z.string(),
    provincia: z.string().optional(),
    nazione: z.string(),
  }),
  rea: z
    .object({
      ufficio: z.string(),
      numero: z.string(),
      capitaleSociale: z.union([z.string(), z.number()]).optional(),
      socioUnico: z.boolean().optional(),
      inLiquidazione: z.boolean(),
    })
    .optional(),
  contatti: z.object({ telefono: z.string().optional(), email: z.string().optional() }).optional(),
  pagamento: z.object({ iban: z.string().optional(), istitutoFinanziario: z.string().optional() }).optional(),
  prefissoNumero: z.string().regex(/^[A-Z]{0,3}$/),
});
type SocietaParametri = z.output<typeof schemaSocietaParametri>;

/** I dati della società che emette, dai parametri in vigore alla data: mai scritti nel codice. */
async function datiSocieta(tx: Transazione, societa: Societa, data: string): Promise<{ dati: SocietaParametri; esempio: boolean }> {
  const parametri = await parametriInVigore(tx, data);
  const gruppo = parametri.grezzi.societa;
  const letto = schemaSocietaParametri.safeParse((gruppo?.valore as Record<string, unknown> | undefined)?.[societa]);
  if (!gruppo || !letto.success) {
    throw new ErroreDati(
      "regola",
      "Mancano o sono incompleti i dati della società nei parametri (denominazione, partita IVA, sede, prefisso dei numeri): l'amministratore li imposta in Impostazioni > Parametri.",
    );
  }
  return { dati: letto.data, esempio: gruppo.esempio };
}

/** Il prossimo numero della serie (società, anno) e la data dell'ultima fattura emessa. */
async function serie(tx: Transazione, societa: Societa, anno: number, prefisso: string, tranne: string): Promise<{ numero: string; ultimaData: string | null }> {
  const emesse = await tx.righe<{ numero: string; data: string }>(sql`
    select numero, data::text as data from public.fatture
    where direzione = 'attiva' and societa = ${societa} and stato <> 'bozza' and id <> ${tranne}
      and data >= make_date(${anno}::int, 1, 1) and data < make_date(${anno}::int + 1, 1, 1)
  `);
  const nellaSerie = emesse.filter((e) => postoNellaSerie(e.numero, prefisso, anno) !== null);
  const ultimaData = nellaSerie.reduce<string | null>((max, e) => (max === null || e.data > max ? e.data : max), null);
  return { numero: prossimoNumero(prefisso, anno, emesse.map((e) => e.numero)), ultimaData };
}

/** Un progressivo d'invio mai usato (prossimo_progressivo_sdi, 0040): lo danno solo gli interni. */
async function nuovoProgressivo(tx: Transazione): Promise<string> {
  const riga = await tx.una<{ valore: string }>(sql`select public.prossimo_progressivo_sdi() as valore`);
  if (!riga) throw new ErroreDati("permesso");
  return riga.valore;
}

/**
 * Emette una bozza: controlla il file FatturaPA (con il codice fiscale segnaposto, se serve, per
 * non leggere i dati riservati a ogni controllo), le dà il numero della serie e il progressivo
 * d'invio. La data non può essere nel futuro né prima dell'ultima fattura emessa della serie: i
 * numeri devono andare con le date.
 */
export async function emettiFattura(
  utente: Utente,
  idFattura: string,
  opzioni: { oggi?: string; orologio?: () => Date } = {},
): Promise<{ numero: string; avvisi: Segnalazione[] }> {
  const oggi = oggiDi(opzioni);
  const controllo = await controlloFatturaPA(utente, idFattura, { orologio: opzioni.orologio });
  if (!controllo) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  if (controllo.errori.length > 0) {
    throw new ErroreDati("regola", `La fattura non si può emettere: ${controllo.errori.map((e) => e.messaggio).join(" ")}`);
  }
  return comeUtente(utente, async (tx) => {
    const f = await tx.una<{ direzione: Direzione; stato: Stato; societa: Societa; data: string }>(
      sql`select direzione, stato, societa, data::text as data from public.fatture where id = ${idFattura}`,
    );
    if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    if (f.direzione !== "attiva" || f.stato !== "bozza") throw new ErroreDati("regola", "Si emettono solo le bozze delle fatture nostre.");
    if (f.data > oggi) throw new ErroreDati("regola", "La data della fattura è nel futuro: lo SDI la scarterebbe. Metti la data di oggi o una passata.");
    const anno = Number(f.data.slice(0, 4));
    // Un'emissione alla volta per serie: due persone insieme non prendono lo stesso numero.
    await tx.esegui(sql`select pg_advisory_xact_lock(hashtext(${`fatture:${f.societa}:${anno}`}))`);
    const { dati } = await datiSocieta(tx, f.societa, f.data);
    const { numero, ultimaData } = await serie(tx, f.societa, anno, dati.prefissoNumero, idFattura);
    if (ultimaData && f.data < ultimaData) {
      throw new ErroreDati(
        "regola",
        `L'ultima fattura emessa di questa società ha data ${ultimaData.split("-").reverse().join("/")}: questa non può avere una data precedente, i numeri devono seguire le date.`,
      );
    }
    const progressivo = await nuovoProgressivo(tx);
    const fatto = await tx.una<{ numero: string }>(sql`
      update public.fatture set numero = ${numero}, stato = 'emessa', sdi_progressivo = ${progressivo}
      where id = ${idFattura} and stato = 'bozza'
      returning numero
    `);
    if (!fatto) throw new ErroreDati("regola", "La fattura è cambiata nel frattempo: ricarica la pagina.");
    return { numero: fatto.numero, avvisi: controllo.avvisi };
  });
}

/**
 * Riporta in bozza una fattura emessa e mai partita, se è l'ultima della sua serie: il numero torna
 * libero senza lasciare buchi. Altrimenti si annulla.
 */
export async function riportaInBozza(utente: Utente, idFattura: string): Promise<void> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  await comeUtente(utente, async (tx) => {
    const f = await tx.una<{
      direzione: Direzione;
      stato: Stato;
      societa: Societa;
      data: string;
      numero: string;
      sdi_identificativo: string | null;
      in_invio: boolean;
    }>(sql`
      select direzione, stato, societa, data::text as data, numero, sdi_identificativo, not ${SENZA_INVIO_IN_CORSO} as in_invio
      from public.fatture where id = ${idFattura}
    `);
    if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    if (f.direzione !== "attiva" || f.stato !== "emessa" || f.sdi_identificativo) {
      throw new ErroreDati("regola", "Torna in bozza solo una fattura emessa e mai inviata allo SDI.");
    }
    if (f.in_invio) throw new ErroreDati("regola", INVIO_IN_CORSO);
    const anno = Number(f.data.slice(0, 4));
    await tx.esegui(sql`select pg_advisory_xact_lock(hashtext(${`fatture:${f.societa}:${anno}`}))`);
    const { dati } = await datiSocieta(tx, f.societa, f.data);
    const posto = postoNellaSerie(f.numero, dati.prefissoNumero, anno);
    const { numero: prossimo } = await serie(tx, f.societa, anno, dati.prefissoNumero, idFattura);
    if (posto !== null && postoNellaSerie(prossimo, dati.prefissoNumero, anno) !== posto) {
      throw new ErroreDati("regola", "Dopo questa sono state emesse altre fatture: riportarla in bozza lascerebbe un buco nei numeri. Annullala.");
    }
    const tornata = await tx.esegui(sql`
      update public.fatture set stato = 'bozza', numero = ${numeroBozza(idFattura)}, sdi_progressivo = null
      where id = ${idFattura} and stato = 'emessa' and sdi_identificativo is null and ${SENZA_INVIO_IN_CORSO}
    `);
    if (tornata === 0) throw new ErroreDati("regola", "La fattura è cambiata nel frattempo: ricarica la pagina.");
  });
}

/**
 * Annulla una fattura. Le emesse solo se non sono mai arrivate al cliente (bozza, emessa e mai
 * inviata, scartata): una fattura consegnata si storna con una nota di credito. Le ricevute se non
 * sono pagate.
 */
export async function annullaFattura(utente: Utente, idFattura: string): Promise<{ numero: string }> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  return comeUtente(utente, async (tx) => {
    const fatto = await tx.una<{ numero: string }>(sql`
      update public.fatture set stato = 'annullata'
      where id = ${idFattura} and ${SENZA_INVIO_IN_CORSO} and (
        (direzione = 'attiva' and (stato = 'bozza' or stato = 'scartata' or (stato = 'emessa' and sdi_identificativo is null)))
        or (direzione = 'passiva' and stato in ('bozza', 'ricevuta')))
      returning numero
    `);
    if (fatto) return fatto;
    const esiste = await tx.una<{ in_invio: boolean }>(sql`select not ${SENZA_INVIO_IN_CORSO} as in_invio from public.fatture where id = ${idFattura}`);
    if (!esiste) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    if (esiste.in_invio) throw new ErroreDati("regola", INVIO_IN_CORSO);
    throw new ErroreDati("regola", "Questa fattura non si annulla: è già arrivata al cliente o è pagata. Per stornarla serve una nota di credito.");
  });
}

/** Segna incassata (emesse) o pagata (ricevute), alla data data. */
export async function segnaPagata(utente: Utente, idFattura: string, data: string): Promise<void> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  if (!DATA.test(data)) throw new ErroreDati("vincolo", "Scrivi la data del pagamento.");
  await comeUtente(utente, async (tx) => {
    const fatto = await tx.una<{ id: string }>(sql`
      update public.fatture set stato = 'pagata', pagata_il = ${data}
      where id = ${idFattura} and (
        (direzione = 'attiva' and stato in ('emessa', 'inviata', 'consegnata'))
        or (direzione = 'passiva' and stato = 'ricevuta'))
      returning id
    `);
    if (!fatto) throw new ErroreDati("regola", "Si segnano pagate solo le fatture emesse o ricevute, non le bozze, le scartate o le annullate.");
  });
}

/** Toglie il pagamento segnato per errore: la fattura torna come prima. */
export async function togliPagamento(utente: Utente, idFattura: string): Promise<void> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  await comeUtente(utente, async (tx) => {
    const f = await tx.una<{ direzione: Direzione; stato: Stato; sdi_stato: string | null }>(
      sql`select direzione, stato, sdi_stato from public.fatture where id = ${idFattura}`,
    );
    if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    if (f.stato !== "pagata") throw new ErroreDati("regola", "La fattura non è segnata pagata.");
    let prima: Stato = f.direzione === "passiva" ? "ricevuta" : "emessa";
    if (f.direzione === "attiva" && f.sdi_stato) {
      try {
        prima = statoFatturaDopoInvio(f.sdi_stato as StatoInvio);
      } catch {
        prima = "emessa";
      }
    }
    await tx.esegui(sql`update public.fatture set stato = ${prima}, pagata_il = null where id = ${idFattura} and stato = 'pagata'`);
  });
}

// ─── FatturaPA ────────────────────────────────────────────────────────────────────────────

/**
 * Un codice fiscale finto ma ben formato, per controllare in pagina il file di un cliente privato
 * senza leggere i dati riservati a ogni visita. Non finisce mai in un file scaricato o inviato:
 * lì va quello vero, che legge solo l'amministratore.
 */
export const SEGNAPOSTO_CODICE_FISCALE = "SMPMRA80A01A000R";

/** Come si legge il codice fiscale del cliente: di norma dai dati riservati, solo l'amministratore. */
export type LettoreCodiceFiscale = (utente: Utente, contattoId: string) => Promise<string | null>;

const codiceFiscaleDaRiservati: LettoreCodiceFiscale = async (utente, contattoId) => {
  if (!utente.eAdmin) {
    throw new ErroreDati(
      "permesso",
      "Il cliente è un privato senza partita IVA: nel file va il suo codice fiscale, che legge solo l'amministratore. Chiedi a lui di scaricare o inviare questa fattura.",
    );
  }
  return (await leggiRiservati(utente, contattoId))?.codiceFiscale ?? null;
};

/** Il cliente come lo vuole il generatore: denominazione per le società, nome e cognome per le persone. */
export function clienteFatturaPA(k: ControparteFattura, codiceFiscale: string | null): Cliente {
  const sede = {
    indirizzo: k.indirizzo ?? "",
    cap: k.cap ?? undefined,
    comune: k.comune ?? "",
    provincia: k.provincia ?? undefined,
    nazione: k.nazione,
  };
  const base: Cliente = {
    sede,
    partitaIva: k.partita_iva ?? undefined,
    codiceFiscale: codiceFiscale ?? undefined,
    codiceDestinatario: k.codice_destinatario ?? undefined,
    pec: k.pec ?? undefined,
  };
  if (k.tipo === "persona") {
    const diviso = dividiNomeCognome(k.nome);
    if (diviso) return { ...base, nome: diviso.nome, cognome: diviso.cognome };
  }
  return { ...base, denominazione: k.nome };
}

/** Il modello della fattura per il generatore, dai dati del database e dei parametri. */
function modelloFatturaPA(f: SchedaFattura, societa: SocietaParametri, scelte: { numero: string; progressivo: string; codiceFiscale: string | null }): {
  fattura: FatturaAttiva;
  cedente: Cedente;
} {
  const cedente: Cedente = {
    denominazione: societa.denominazione,
    partitaIva: societa.partitaIva,
    codiceFiscale: societa.codiceFiscale,
    regimeFiscale: societa.regimeFiscale as RegimeFiscale,
    sede: societa.sede,
    rea: societa.rea,
    contatti: societa.contatti,
  };
  const fattura: FatturaAttiva = {
    tipoDocumento: f.tipo_documento as TipoDocumentoFatturaPA,
    numero: scelte.numero,
    data: f.data,
    progressivoInvio: scelte.progressivo,
    cliente: clienteFatturaPA(f.controparte, scelte.codiceFiscale),
    righe: f.righe.map((r) => ({
      descrizione: r.descrizione,
      quantita: r.quantita,
      unitaMisura: r.unita_misura ?? undefined,
      prezzoUnitario: r.prezzo_unitario,
      aliquotaIva: r.aliquota_iva,
      natura: (r.natura ?? undefined) as Natura | undefined,
      riferimentoNormativo: r.riferimento_normativo ?? undefined,
    })),
    causale: f.descrizione ?? undefined,
    pagamento: {
      condizioni: "TP02",
      modalita: "MP05",
      iban: societa.pagamento?.iban,
      istitutoFinanziario: societa.pagamento?.istitutoFinanziario,
      scadenze: [{ data: f.scadenza ?? undefined }],
    },
    bollo: "automatico",
    // I totali del gestionale: il generatore li ricalcola e si ferma se non tornano al centesimo.
    totaliAttesi: { imponibile: f.imponibile.toFixed(2), iva: f.iva.toFixed(2), totale: f.totale.toFixed(2) },
  };
  return { fattura, cedente };
}

export interface ControlloFatturaPA {
  /** Il numero nel file: quello vero, o per una bozza quello che prenderà se si emette ora. */
  numero: string;
  errori: Segnalazione[];
  avvisi: Segnalazione[];
  /** I dati dei parametri della società sono ancora quelli di esempio. */
  societaDiEsempio: boolean;
  /** Nel controllo c'è il codice fiscale segnaposto al posto di quello vero. */
  conSegnaposto: boolean;
  /** Il nome del cliente come va nel file. */
  cliente: { denominazione?: string | undefined; nome?: string | undefined; cognome?: string | undefined };
  /** Il controllo con lo schema ufficiale, se chiesto e se le regole sono a posto. */
  schema?: { valida: boolean; errori: string[]; ufficiale: boolean; versione?: string | undefined } | undefined;
}

/**
 * Il controllo della fattura come file FatturaPA, per la pagina: le regole del generatore sempre;
 * con `schema` anche il file intero contro lo schema ufficiale. Per un privato senza partita IVA usa
 * il codice fiscale segnaposto se tra i dati riservati c'è quello vero, e lo dice. null se la
 * fattura non c'è; per le ricevute non si fa (il file lo manda il fornitore).
 */
export async function controlloFatturaPA(
  utente: Utente,
  idFattura: string,
  opzioni: { orologio?: (() => Date) | undefined; schema?: boolean } = {},
): Promise<ControlloFatturaPA | null> {
  if (!eUuid(idFattura)) return null;
  const preparato = await comeUtente(utente, async (tx) => {
    const f = await leggiScheda(tx, idFattura);
    if (!f || f.direzione !== "attiva") return null;
    const { dati, esempio } = await datiSocieta(tx, f.societa, f.data);
    const numero = f.stato === "bozza" ? (await serie(tx, f.societa, Number(f.data.slice(0, 4)), dati.prefissoNumero, f.id)).numero : f.numero;
    const conSegnaposto = !f.controparte.partita_iva && f.controparte.ha_codice_fiscale;
    const modello = modelloFatturaPA(f, dati, {
      numero,
      progressivo: f.sdi_progressivo ?? "00000",
      codiceFiscale: conSegnaposto ? SEGNAPOSTO_CODICE_FISCALE : null,
    });
    return { modello, esempio, conSegnaposto, numero };
  });
  if (!preparato) return null;
  const { fattura, cedente } = preparato.modello;
  const generazione = { orologio: opzioni.orologio };
  const { errori, avvisi } = controllaFattura(fattura, cedente, generazione);
  const esito: ControlloFatturaPA = {
    numero: preparato.numero,
    errori,
    avvisi,
    societaDiEsempio: preparato.esempio,
    conSegnaposto: preparato.conSegnaposto,
    cliente: { denominazione: fattura.cliente.denominazione, nome: fattura.cliente.nome, cognome: fattura.cliente.cognome },
  };
  if (opzioni.schema && errori.length === 0) {
    const { xml } = generaFatturaPA(fattura, cedente, generazione);
    const validazione = await validaFatturaPA(xml);
    esito.schema = { valida: validazione.valida, errori: validazione.errori, ufficiale: validazione.schemaUfficiale, versione: validazione.versioneSchema };
  }
  return esito;
}

export type FileFatturaPA = { ok: true; xml: string; nomeFile: string; avvisi: Segnalazione[] } | { ok: false; errori: string[] };

/**
 * Il file FatturaPA vero di una fattura emessa, controllato con lo schema ufficiale: per scaricarlo
 * o inviarlo. Con il codice fiscale vero del cliente privato (solo l'amministratore lo legge, e la
 * lettura resta nel registro). Per una scartata il progressivo è già quello nuovo, preso allo
 * scarto: il file scaricato per correggerla non ha un nome già usato.
 */
export async function fileFatturaPA(
  utente: Utente,
  idFattura: string,
  opzioni: { orologio?: (() => Date) | undefined; codiceFiscale?: LettoreCodiceFiscale | undefined } = {},
): Promise<FileFatturaPA> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  const f = await schedaFattura(utente, idFattura);
  if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  if (f.direzione !== "attiva") throw new ErroreDati("regola", "Il file FatturaPA si prepara solo per le fatture che emettiamo noi.");
  if (f.stato === "bozza" || f.stato === "annullata") throw new ErroreDati("regola", "Il file si prepara quando la fattura è emessa.");
  if (!f.sdi_progressivo) throw new ErroreDati("regola", "Manca il progressivo d'invio: usa «Prepara il file» nella scheda.");
  const codiceFiscale = !f.controparte.partita_iva ? await (opzioni.codiceFiscale ?? codiceFiscaleDaRiservati)(utente, f.controparte.id) : null;
  const modello = await comeUtente(utente, async (tx) => {
    const { dati } = await datiSocieta(tx, f.societa, f.data);
    return modelloFatturaPA(f, dati, { numero: f.numero, progressivo: f.sdi_progressivo as string, codiceFiscale });
  });
  let generata;
  try {
    generata = generaFatturaPA(modello.fattura, modello.cedente, { orologio: opzioni.orologio });
  } catch (errore) {
    if (errore instanceof FatturaNonValida) return { ok: false, errori: errore.errori.map((e) => e.messaggio) };
    throw errore;
  }
  const validazione = await validaFatturaPA(generata.xml);
  if (!validazione.valida) return { ok: false, errori: validazione.errori };
  return { ok: true, xml: generata.xml, nomeFile: generata.nomeFile, avvisi: generata.avvisi };
}

/** Dà il progressivo d'invio a una fattura emessa che non l'ha (fatture registrate prima). */
export async function preparaProgressivo(utente: Utente, idFattura: string): Promise<string> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  return comeUtente(utente, async (tx) => {
    const progressivo = await nuovoProgressivo(tx);
    const fatto = await tx.una<{ sdi_progressivo: string }>(sql`
      update public.fatture set sdi_progressivo = coalesce(sdi_progressivo, ${progressivo})
      where id = ${idFattura} and direzione = 'attiva' and stato not in ('bozza', 'annullata')
      returning sdi_progressivo
    `);
    if (!fatto) throw new ErroreDati("regola", "Il file si prepara solo per le fatture emesse.");
    return fatto.sdi_progressivo;
  });
}

// ─── SDI ──────────────────────────────────────────────────────────────────────────────────

/** Il servizio di invio in uso: per la pagina (simulato o no, o perché non c'è). */
export function servizioSdi(): { disponibile: true; nome: string; simulato: boolean } | { disponibile: false; messaggio: string } {
  try {
    const sdi = scegliInvioSdi();
    return { disponibile: true, nome: sdi.nome, simulato: sdi.simulato };
  } catch (errore) {
    if (errore instanceof ErroreSdi) return { disponibile: false, messaggio: errore.message };
    throw errore;
  }
}

/** Le ricevute dello SDI in parole, per la nota della fattura. */
export function testoRicevute(ricevute: readonly Ricevuta[]): string | null {
  if (ricevute.length === 0) return null;
  return ricevute
    .map((r) => {
      const errori = r.errori && r.errori.length > 0 ? ` ${r.errori.join(" ")}` : "";
      return `${TIPI_RICEVUTA[r.tipo]} (${r.data.slice(0, 10).split("-").reverse().join("/")}): ${r.messaggio}${errori}`;
    })
    .join("\n")
    .slice(0, 4000);
}

function scegliSdi(sdi: InvioSdi | undefined): InvioSdi {
  if (sdi) return sdi;
  try {
    return scegliInvioSdi();
  } catch (errore) {
    if (errore instanceof ErroreSdi) throw new ErroreDati("non_disponibile", errore.message);
    throw errore;
  }
}

export interface EsitoInvioFattura {
  stato: Stato;
  sdiStato: StatoInvio;
  identificativo: string;
  messaggio: string | null;
  /** Le ricevute lette subito dopo l'invio; false se l'intermediario non ha risposto: si chiedono dopo. */
  ricevuteLette: boolean;
  simulato: boolean;
  /** Il file inviato è nell'archivio dei documenti (o perché no). */
  archiviato: boolean;
  avvisoArchivio?: string | undefined;
  avvisi: Segnalazione[];
}

type FilePronto = Extract<FileFatturaPA, { ok: true }>;

/** Lo stato della fattura dopo un esito dello SDI; con uno stato dell'invio che non conosciamo, `ripiego`. */
function statoDopoEsito(invio: StatoInvio, attuale: Stato, ripiego: Stato): Stato {
  try {
    return statoFatturaDopoInvio(invio, attuale);
  } catch (errore) {
    if (!(errore instanceof ErroreSdi)) throw errore;
    return attuale === "pagata" || attuale === "annullata" ? attuale : ripiego;
  }
}

/** Lo stato di un invio, chiesto all'intermediario: i suoi errori diventano «non disponibile». */
async function chiediStato(sdi: InvioSdi, identificativo: string): Promise<StatoSdi> {
  try {
    return await sdi.stato(identificativo);
  } catch (errore) {
    if (errore instanceof ErroreSdi) throw new ErroreDati("non_disponibile", errore.message);
    throw errore;
  }
}

/**
 * Prende la fattura per un invio: controlla che si possa inviare, le dà il progressivo se non l'ha
 * (fatture registrate prima) e mette il segno dell'invio in corso con un solo update condizionato,
 * così due invii insieme (due persone, un doppio tocco) non partono entrambi. Dice anche se il
 * cliente è un privato: nel suo file c'è il codice fiscale. Il segno torna come testo esatto, al
 * microsecondo: chi salva l'esito lo ritrova uguale.
 */
async function prendiPerInvio(utente: Utente, idFattura: string, simulato: boolean): Promise<{ segno: string; privato: boolean }> {
  return comeUtente(utente, async (tx) => {
    const f = await tx.una<{
      direzione: Direzione;
      stato: Stato;
      societa: Societa;
      data: string;
      sdi_identificativo: string | null;
      sdi_progressivo: string | null;
      in_invio: boolean;
      privato: boolean;
    }>(sql`
      select f.direzione, f.stato, f.societa, f.data::text as data, f.sdi_identificativo, f.sdi_progressivo,
        not ${SENZA_INVIO_IN_CORSO} as in_invio, coalesce(k.partita_iva, '') = '' as privato
      from public.fatture f left join public.contatti k on k.id = f.controparte_id
      where f.id = ${idFattura}
    `);
    if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    const daInviare = f.direzione === "attiva" && ((f.stato === "emessa" && !f.sdi_identificativo) || f.stato === "scartata");
    if (!daInviare) {
      throw new ErroreDati(
        "regola",
        f.stato === "bozza" ? "Prima emetti la fattura: le dà il numero." : "Questa fattura non va inviata: è già partita, oppure è ricevuta, pagata o annullata.",
      );
    }
    if (f.in_invio) throw new ErroreDati("regola", INVIO_IN_CORSO);
    const { esempio } = await datiSocieta(tx, f.societa, f.data);
    if (esempio && !simulato) {
      throw new ErroreDati("regola", "I dati della società sono ancora quelli di esempio: sostituiscili in Impostazioni > Parametri prima di inviare fatture vere.");
    }
    // Il progressivo c'è già: dall'emissione, o nuovo dallo scarto. Manca solo alle fatture di prima.
    const progressivo = f.sdi_progressivo ? null : await nuovoProgressivo(tx);
    const presa = await tx.una<{ segno: string }>(sql`
      update public.fatture set sdi_invio_dal = now(), sdi_progressivo = coalesce(sdi_progressivo, ${progressivo})
      where id = ${idFattura} and direzione = 'attiva' and ((stato = 'emessa' and sdi_identificativo is null) or stato = 'scartata')
        and ${SENZA_INVIO_IN_CORSO}
      returning sdi_invio_dal::text as segno
    `);
    if (!presa) throw new ErroreDati("regola", INVIO_IN_CORSO);
    return { segno: presa.segno, privato: f.privato };
  });
}

/** Toglie il segno quando l'invio non è partito. Se non ci riesce, il segno scade da solo. */
async function liberaDaInvio(utente: Utente, idFattura: string, segno: string): Promise<void> {
  try {
    await comeUtente(utente, (tx) =>
      tx.esegui(sql`update public.fatture set sdi_invio_dal = null where id = ${idFattura} and sdi_invio_dal = ${segno}::timestamptz`),
    );
  } catch {
    // L'errore da mostrare è quello dell'invio: questo si rimedia da solo in dieci minuti.
  }
}

/**
 * Appena l'intermediario ha preso il file: identificativo, stato dell'invio e stato della fattura,
 * in una transazione sua e prima di ogni altra domanda, così un invio partito non si perde. Uno
 * scarto brucia il nome del file: la fattura prende subito un progressivo nuovo, per il prossimo
 * invio e per il file da scaricare. Le ricevute dell'invio di prima non valgono più.
 */
async function salvaInvio(utente: Utente, idFattura: string, segno: string, esito: EsitoInvio): Promise<Stato> {
  return comeUtente(utente, async (tx) => {
    const f = await tx.una<{ stato: Stato }>(sql`
      select stato from public.fatture where id = ${idFattura} and sdi_invio_dal = ${segno}::timestamptz for update
    `);
    if (!f) throw new ErroreDati("regola", "La fattura è cambiata mentre partiva.");
    const stato = statoDopoEsito(esito.stato, f.stato, "inviata");
    const progressivo = esito.stato === "scartata" ? await nuovoProgressivo(tx) : null;
    await tx.esegui(sql`
      update public.fatture set sdi_identificativo = ${esito.identificativo}, sdi_stato = ${String(esito.stato).slice(0, 40)},
        sdi_aggiornato_il = now(), stato = ${stato}, sdi_invio_dal = null, sdi_progressivo = coalesce(${progressivo}, sdi_progressivo)
      where id = ${idFattura}
    `);
    await tx.esegui(sql`update public.fatture_interne set sdi_messaggio = null where id = ${idFattura}`);
    return stato;
  });
}

/**
 * Quello che l'intermediario dice di un invio: stato dell'invio, stato della fattura e ricevute in
 * parole. Solo se la fattura ha ancora quell'identificativo: un invio più nuovo vince. Quando lo SDI
 * scarta, il progressivo usato è bruciato e la fattura ne prende subito uno nuovo (anche se intanto
 * è segnata pagata). `cambiato` se è cambiato lo stato dell'invio o sono arrivate ricevute nuove
 * (per una scartata, i motivi). null se la fattura non c'è più o è ripartita.
 */
async function salvaEsito(
  tx: Transazione,
  idFattura: string,
  identificativo: string,
  letto: StatoSdi,
): Promise<{ stato: Stato; messaggio: string | null; cambiato: boolean } | null> {
  const f = await tx.una<{ stato: Stato; sdi_stato: string | null; messaggio_prima: string | null }>(sql`
    select f.stato, f.sdi_stato, n.sdi_messaggio as messaggio_prima
    from public.fatture f left join public.fatture_interne n on n.id = f.id
    where f.id = ${idFattura} and f.sdi_identificativo = ${identificativo}
    for update of f
  `);
  if (!f) return null;
  const stato = statoDopoEsito(letto.stato, f.stato, f.stato);
  const messaggio = testoRicevute(letto.ricevute);
  const progressivo = letto.stato === "scartata" && f.sdi_stato !== "scartata" ? await nuovoProgressivo(tx) : null;
  await tx.esegui(sql`
    update public.fatture set sdi_stato = ${String(letto.stato).slice(0, 40)}, sdi_aggiornato_il = now(), stato = ${stato},
      sdi_progressivo = coalesce(${progressivo}, sdi_progressivo)
    where id = ${idFattura}
  `);
  await tx.esegui(sql`
    insert into public.fatture_interne (id, sdi_messaggio) values (${idFattura}, ${messaggio})
    on conflict (id) do update set sdi_messaggio = excluded.sdi_messaggio
  `);
  return { stato, messaggio, cambiato: letto.stato !== f.sdi_stato || messaggio !== f.messaggio_prima };
}

/**
 * Invia allo SDI una fattura emessa e mai partita, o una scartata e corretta (con il progressivo
 * nuovo preso allo scarto: lo SDI non riceve due volte lo stesso nome di file). In ordine: la
 * fattura si prende per l'invio, uno alla volta; il file si genera, si controlla con lo schema
 * ufficiale e parte (se non parte, la fattura torna libera); identificativo e stato si salvano
 * subito, da soli; poi si chiedono le ricevute, ma se l'intermediario non risponde l'invio resta e
 * le ricevute si chiedono dopo («Controlla l'esito»); infine la copia del file va nell'archivio dei
 * documenti, solo per gli interni (non quella di un privato: dentro c'è il suo codice fiscale).
 */
export async function inviaFatturaSdi(
  utente: Utente,
  idFattura: string,
  opzioni: {
    sdi?: InvioSdi | undefined;
    orologio?: (() => Date) | undefined;
    codiceFiscale?: LettoreCodiceFiscale | undefined;
    deposito?: Pick<Archivio, "salva"> | undefined;
  } = {},
): Promise<EsitoInvioFattura> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  const sdi = scegliSdi(opzioni.sdi);
  const { segno, privato } = await prendiPerInvio(utente, idFattura, sdi.simulato);

  let partito: { file: FilePronto; esito: EsitoInvio };
  try {
    const file = await fileFatturaPA(utente, idFattura, { orologio: opzioni.orologio, codiceFiscale: opzioni.codiceFiscale });
    if (!file.ok) {
      throw new ErroreDati("regola", `Il file non supera il controllo, la fattura non parte: ${file.errori.slice(0, 5).join(" ")}`);
    }
    partito = { file, esito: await sdi.invia({ xml: file.xml, nomeFile: file.nomeFile }) };
  } catch (errore) {
    await liberaDaInvio(utente, idFattura, segno);
    if (errore instanceof ErroreSdi) throw new ErroreDati("non_disponibile", errore.message);
    throw errore;
  }
  const { file, esito } = partito;

  // Partita: prima di tutto si segna. Se proprio ora il database non risponde, il segno dell'invio
  // resta (niente secondo invio per dieci minuti) e il messaggio dice l'identificativo.
  let stato: Stato;
  try {
    stato = await salvaInvio(utente, idFattura, segno, esito);
  } catch (errore) {
    console.error("[fatture] invio allo SDI partito ma non salvato", errore instanceof Error ? errore.name : typeof errore);
    throw new ErroreDati(
      "non_disponibile",
      `La fattura è partita (identificativo SDI ${esito.identificativo}), ma il gestionale non è riuscito a segnarlo. Non inviarla di nuovo: avvisa l'amministratore.`,
    );
  }

  // Le ricevute (con uno scarto arrivano i motivi): se non arrivano adesso, si chiedono dopo.
  let sdiStato = esito.stato;
  let messaggio: string | null = null;
  let ricevuteLette = false;
  try {
    const letto = await chiediStato(sdi, esito.identificativo);
    const salvato = await comeUtente(utente, (tx) => salvaEsito(tx, idFattura, esito.identificativo, letto));
    if (salvato) {
      stato = salvato.stato;
      messaggio = salvato.messaggio;
      sdiStato = letto.stato;
    }
    ricevuteLette = true;
  } catch (errore) {
    if (!(errore instanceof ErroreDati)) throw errore;
  }

  // La copia di quello che è partito, tra i documenti: se l'archivio non risponde, l'invio resta.
  let archiviato = false;
  let avvisoArchivio: string | undefined;
  if (privato) {
    avvisoArchivio = "il file di un privato contiene il suo codice fiscale, e i documenti li leggono anche i soci. L'amministratore lo riscarica dalla scheda della fattura.";
  } else {
    try {
      await archiviaFile(utente, idFattura, file.xml, file.nomeFile, opzioni.deposito ?? archivio());
      archiviato = true;
    } catch (errore) {
      avvisoArchivio = errore instanceof ErroreDati ? errore.message : "L'archivio dei documenti non ha risposto.";
    }
  }
  return { stato, sdiStato, identificativo: esito.identificativo, messaggio, ricevuteLette, simulato: sdi.simulato, archiviato, avvisoArchivio, avvisi: file.avvisi };
}

/** Il file inviato nell'archivio dei documenti: solo per gli interni, legato a cantiere, operazione e cliente. */
async function archiviaFile(utente: Utente, idFattura: string, xml: string, nomeFile: string, deposito: Pick<Archivio, "salva">): Promise<string> {
  const contenuto = new TextEncoder().encode(xml);
  const impronta = createHash("sha256").update(contenuto).digest("hex");
  const documento = randomUUID();
  const percorso = percorsoDocumento("fatture", idFattura, documento, nomeFile);
  await comeUtente(utente, async (tx) => {
    const f = await tx.una<{ numero: string; data: string; operazione_id: string | null; cantiere_id: string | null; controparte_id: string }>(sql`
      select numero, data::text as data, operazione_id, cantiere_id, controparte_id from public.fatture where id = ${idFattura}
    `);
    if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
    await tx.esegui(sql`
      insert into public.documenti (id, titolo, tipo, percorso, nome_file, mime, dimensione, impronta, data_documento,
        operazione_id, cantiere_id, contatto_id, visibile_cliente, visibile_investitori, visibile_collaboratori)
      values (${documento}, ${`Fattura ${f.numero} (file FatturaPA inviato)`}, 'fattura', ${percorso}, ${nomeFile}, 'application/xml',
        ${contenuto.length}, ${impronta}, ${f.data}, ${f.operazione_id}, ${f.cantiere_id}, ${f.controparte_id}, false, false, false)
    `);
    await tx.esegui(sql`update public.fatture set xml_documento_id = ${documento} where id = ${idFattura}`);
    // Il file dentro la transazione: se l'archivio non risponde, la scheda del documento non resta.
    await deposito.salva(percorso, contenuto, "application/xml");
  });
  return documento;
}

/**
 * Chiede allo SDI (all'intermediario) com'è andato l'invio: aggiorna lo stato dell'invio, quello
 * della fattura e il messaggio con le ricevute; con uno scarto la fattura prende subito un
 * progressivo nuovo. Serve anche per una scartata di cui non erano arrivati i motivi.
 */
export async function aggiornaEsitoSdi(
  utente: Utente,
  idFattura: string,
  opzioni: { sdi?: InvioSdi | undefined } = {},
): Promise<{ stato: Stato; sdiStato: StatoInvio; messaggio: string | null; cambiato: boolean }> {
  if (!eUuid(idFattura)) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  const sdi = scegliSdi(opzioni.sdi);
  const f = await comeUtente(utente, (tx) =>
    tx.una<{ sdi_identificativo: string | null }>(sql`select sdi_identificativo from public.fatture where id = ${idFattura} and direzione = 'attiva'`),
  );
  if (!f) throw new ErroreDati("non_trovato", "Fattura non trovata.");
  const identificativo = f.sdi_identificativo;
  if (!identificativo) throw new ErroreDati("regola", "Questa fattura non è ancora stata inviata allo SDI.");
  const letto = await chiediStato(sdi, identificativo);
  const salvato = await comeUtente(utente, (tx) => salvaEsito(tx, idFattura, identificativo, letto));
  if (!salvato) throw new ErroreDati("regola", "Nel frattempo la fattura è ripartita: ricarica la pagina.");
  return { stato: salvato.stato, sdiStato: letto.stato, messaggio: salvato.messaggio, cambiato: salvato.cambiato };
}

// ─── Scadenzario ──────────────────────────────────────────────────────────────────────────

const COLONNE_SCADENZARIO = sql`s.data::text as data, to_char(s.ora at time zone 'Europe/Rome', 'HH24:MI') as ora, s.tipo, s.titolo,
  s.importo::float8 as importo, s.codice, coalesce(o.nome, c.nome, b.nome) as nome, s.riferimento, s.riferimento_id, s.fonte, s.fonte_id`;

/** La vista con il nome della cosa a cui la voce è legata: il codice da solo non si riconosce. */
const DA_SCADENZARIO = sql`public.scadenzario s
  left join public.operazioni o on s.riferimento = 'operazione' and o.id = s.riferimento_id
  left join public.cantieri c on s.riferimento = 'cantiere' and c.id = s.riferimento_id
  left join public.beni b on s.riferimento = 'bene' and b.id = s.riferimento_id`;

/**
 * Le voci dello scadenzario: quelle ancora aperte prima di oggi (le scadute, dalla più vecchia, al
 * massimo 200) e quelle da oggi fino alla domenica di `settimane` settimane dopo questa. Il numero
 * delle scadute e le somme da pagare (fisco compreso) e da incassare le fa il database su tutte le
 * voci fino a quella domenica, anche oltre le 200 scadute mostrate; le voci senza importo restano
 * fuori dalle somme e si contano a parte. La vista gira con i permessi di chi guarda
 * (security_invoker).
 */
export async function scadenzario(
  utente: Utente,
  opzioni: { settimane: number; gruppo?: GruppoScadenzario | undefined; oggi?: string | undefined },
): Promise<{ voci: VoceScadenzario[]; scadute: number; fine: string; somme: SommeScadenzario }> {
  const oggi = oggiDi(opzioni);
  const settimane = Math.min(Math.max(Math.trunc(opzioni.settimane), 1), 53);
  const fine = piuGiorni(lunediDi(oggi), settimane * 7 - 1);
  const tipi = opzioni.gruppo ? sql`and s.tipo = any(${[...GRUPPI_SCADENZARIO[opzioni.gruppo]]}::text[])` : sql.vuoto;
  const pagare = [...TIPI_DA_PAGARE];
  const incassare = [...TIPI_DA_INCASSARE];
  return comeUtente(utente, async (tx) => {
    const conti = await tx.una<{
      scadute: number;
      pagare: number;
      pagare_con: number;
      pagare_senza: number;
      incassare: number;
      incassare_con: number;
      incassare_senza: number;
    }>(sql`
      select count(*) filter (where s.data < ${oggi}::date)::int as scadute,
        coalesce(sum(s.importo) filter (where s.tipo = any(${pagare}::text[])), 0)::float8 as pagare,
        count(s.importo) filter (where s.tipo = any(${pagare}::text[]))::int as pagare_con,
        count(*) filter (where s.tipo = any(${pagare}::text[]) and s.importo is null)::int as pagare_senza,
        coalesce(sum(s.importo) filter (where s.tipo = any(${incassare}::text[])), 0)::float8 as incassare,
        count(s.importo) filter (where s.tipo = any(${incassare}::text[]))::int as incassare_con,
        count(*) filter (where s.tipo = any(${incassare}::text[]) and s.importo is null)::int as incassare_senza
      from public.scadenzario s
      where s.data <= ${fine}::date ${tipi}`);
    if (!conti) throw new ErroreDati("sconosciuto");
    const scadute = await tx.righe<VoceScadenzario>(sql`
      select ${COLONNE_SCADENZARIO} from ${DA_SCADENZARIO}
      where s.data < ${oggi}::date ${tipi}
      order by s.data, s.ora nulls first, s.titolo limit 200`);
    const prossime = await tx.righe<VoceScadenzario>(sql`
      select ${COLONNE_SCADENZARIO} from ${DA_SCADENZARIO}
      where s.data between ${oggi}::date and ${fine}::date ${tipi}
      order by s.data, s.ora nulls first, s.titolo limit 1000`);
    return {
      voci: [...scadute, ...prossime],
      scadute: conti.scadute,
      fine,
      somme: {
        daPagare: { importo: conti.pagare, conImporto: conti.pagare_con, senzaImporto: conti.pagare_senza },
        daIncassare: { importo: conti.incassare, conImporto: conti.incassare_con, senzaImporto: conti.incassare_senza },
      },
    };
  });
}

// ─── Scadenze scritte a mano ──────────────────────────────────────────────────────────────

export type SchedaScadenza = {
  id: string;
  titolo: string;
  data: string;
  tipo: TipoScadenza;
  importo: number | null;
  stato: StatoScadenza;
  note: string | null;
  bene_id: string | null;
  bene_codice: string | null;
  bene_nome: string | null;
  operazione_id: string | null;
  operazione_codice: string | null;
  operazione_nome: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  cantiere_nome: string | null;
  creato_il: string;
};

export interface DatiScadenza {
  titolo: string;
  data: string;
  tipo: TipoScadenza;
  importo?: number | undefined;
  beneId?: string | undefined;
  operazioneId?: string | undefined;
  cantiereId?: string | undefined;
  note?: string | undefined;
}

function controllaScadenza(d: DatiScadenza): void {
  if (!d.titolo.trim() || d.titolo.length > 200) throw new ErroreDati("vincolo", "Scrivi che cosa scade (al massimo 200 caratteri).");
  if (!DATA.test(d.data)) throw new ErroreDati("vincolo", "Scrivi la data.");
  if (!TIPI_SCADENZA.includes(d.tipo)) throw new ErroreDati("vincolo", "Scegli il tipo.");
  if (d.importo !== undefined && !(d.importo >= 0)) throw new ErroreDati("vincolo", "L'importo non può essere negativo.");
  if (d.note !== undefined && d.note.length > 1000) throw new ErroreDati("vincolo", "Le note possono avere al massimo 1.000 caratteri.");
  for (const legame of [d.beneId, d.operazioneId, d.cantiereId]) {
    if (legame !== undefined && !eUuid(legame)) throw new ErroreDati("vincolo", "Collegamento non valido.");
  }
}

export async function schedaScadenza(utente: Utente, idScadenza: string): Promise<SchedaScadenza | null> {
  if (!eUuid(idScadenza)) return null;
  return comeUtente(utente, (tx) =>
    tx.una<SchedaScadenza>(sql`
      select s.id, s.titolo, s.data::text as data, s.tipo, s.importo::float8 as importo, s.stato, s.note,
        s.bene_id, b.codice as bene_codice, b.nome as bene_nome,
        s.operazione_id, o.codice as operazione_codice, o.nome as operazione_nome,
        s.cantiere_id, c.codice as cantiere_codice, c.nome as cantiere_nome,
        ${istante("s.creato_il")} as creato_il
      from public.scadenze s
      left join public.beni b on b.id = s.bene_id
      left join public.operazioni o on o.id = s.operazione_id
      left join public.cantieri c on c.id = s.cantiere_id
      where s.id = ${idScadenza}
    `),
  );
}

export async function creaScadenza(utente: Utente, d: DatiScadenza): Promise<{ id: string }> {
  controllaScadenza(d);
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`
      insert into public.scadenze (titolo, data, tipo, importo, bene_id, operazione_id, cantiere_id, note)
      values (${d.titolo.trim()}, ${d.data}, ${d.tipo}, ${d.importo ?? null}, ${d.beneId ?? null}, ${d.operazioneId ?? null},
        ${d.cantiereId ?? null}, ${d.note?.trim() || null})
      returning id
    `),
  );
  if (!riga) throw new ErroreDati("permesso");
  return riga;
}

export async function salvaScadenza(utente: Utente, idScadenza: string, d: DatiScadenza): Promise<void> {
  if (!eUuid(idScadenza)) throw new ErroreDati("non_trovato", "Scadenza non trovata.");
  controllaScadenza(d);
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ id: string }>(sql`
      update public.scadenze set titolo = ${d.titolo.trim()}, data = ${d.data}, tipo = ${d.tipo}, importo = ${d.importo ?? null},
        bene_id = ${d.beneId ?? null}, operazione_id = ${d.operazioneId ?? null}, cantiere_id = ${d.cantiereId ?? null},
        note = ${d.note?.trim() || null}
      where id = ${idScadenza}
      returning id
    `),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Scadenza non trovata.");
}

export async function statoScadenza(utente: Utente, idScadenza: string, stato: StatoScadenza): Promise<{ titolo: string }> {
  if (!eUuid(idScadenza)) throw new ErroreDati("non_trovato", "Scadenza non trovata.");
  if (!STATI_SCADENZA.includes(stato)) throw new ErroreDati("vincolo", "Stato non valido.");
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ titolo: string }>(sql`update public.scadenze set stato = ${stato} where id = ${idScadenza} returning titolo`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Scadenza non trovata.");
  return riga;
}

export async function eliminaScadenza(utente: Utente, idScadenza: string): Promise<{ titolo: string }> {
  if (!eUuid(idScadenza)) throw new ErroreDati("non_trovato", "Scadenza non trovata.");
  const riga = await comeUtente(utente, (tx) => tx.una<{ titolo: string }>(sql`delete from public.scadenze where id = ${idScadenza} returning titolo`));
  if (!riga) throw new ErroreDati("non_trovato", "Scadenza non trovata.");
  return riga;
}

export type ScadenzaChiusa = {
  id: string;
  titolo: string;
  data: string;
  tipo: TipoScadenza;
  stato: StatoScadenza;
  importo: number | null;
  aggiornato_il: string;
};

/**
 * Le ultime scadenze scritte a mano segnate fatte o annullate: dallo scadenzario spariscono, e da
 * qui si ritrovano (la scheda ha «Riapri») se si è toccato «Fatta» per sbaglio.
 */
export async function scadenzeChiuse(utente: Utente, limite = 10): Promise<ScadenzaChiusa[]> {
  const quante = Math.min(Math.max(Math.trunc(limite), 1), 50);
  return comeUtente(utente, (tx) =>
    tx.righe<ScadenzaChiusa>(sql`
      select s.id, s.titolo, s.data::text as data, s.tipo, s.stato, s.importo::float8 as importo, ${istante("s.aggiornato_il")} as aggiornato_il
      from public.scadenze s
      where s.stato <> 'aperta'
      order by s.aggiornato_il desc, s.id
      limit ${quante}
    `),
  );
}

/** Le cose a cui legare una scadenza: operazioni, cantieri e immobili (solo interni). */
export async function scelteScadenza(utente: Utente): Promise<{
  operazioni: { id: string; codice: string; nome: string }[];
  cantieri: { id: string; codice: string; nome: string }[];
  beni: { id: string; codice: string; nome: string }[];
}> {
  return comeUtente(utente, async (tx) => ({
    operazioni: await tx.righe<{ id: string; codice: string; nome: string }>(sql`select id, codice, nome from public.operazioni order by codice desc limit 1000`),
    cantieri: await tx.righe<{ id: string; codice: string; nome: string }>(sql`select id, codice, nome from public.cantieri order by codice desc limit 1000`),
    beni: await tx.righe<{ id: string; codice: string; nome: string }>(sql`select id, codice, nome from public.beni order by codice desc limit 2000`),
  }));
}

/** Gli stati possibili, per le prove contro il vincolo del database. */
export const STATI_FATTURE = STATI;
