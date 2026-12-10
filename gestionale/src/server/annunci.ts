// Gli annunci del mercato libero che entrano in Pipeline: il controllo dei doppioni e il contatto
// da trovare o creare in rubrica. Arrivano da due canali, il gestionale (src/server/moduli/
// mercato.ts: «Aggiungi alla Pipeline» e la scheda dell'annuncio) e lo strumento MCP
// aggiungi_annuncio (mcp/strumenti.ts), e devono decidere allo stesso modo: se no lo stesso
// annuncio passato da Claude e poi dal telefono diventerebbe due immobili, o due contatti per la
// stessa agenzia. Per questo le regole stanno qui, una volta sola.
//
// Le funzioni lavorano dentro una transazione già aperta con l'identità di chi chiama (comeUtente
// nel gestionale, db.come con il token nell'MCP): valgono le policy RLS di quella persona e il
// registro attività segna il canale giusto. Mai servizio(): sono dati che scrive una persona.
// Il database arriva da fuori (niente db() globale), così il server MCP resta provabile con un
// database qualsiasi.
import "server-only";
import type { Tipologia } from "@/app/(interno)/immobili/valori";
import type { Categoria, EsitoContatto, Occupazione, Recapito, StatoAnnuncio, StatoVivo, Struttura } from "@/app/(interno)/mercato/valori";
import { normalizzaLink } from "@/lib/link";
import { scriviNoteMie } from "./beni-riservati";
import { ErroreDati } from "./db/errori";
import { sql } from "./db/sql";
import type { Transazione } from "./db/tipi";

// ---------------------------------------------------------------------------------------------
// Tipi

/** Una persona scritta a mano come contatto dell'annuncio, invece di sceglierla dalla rubrica. */
export interface NuovoContatto {
  nome: string;
  telefono?: string;
  email?: string;
  /** true = è il proprietario (categoria «venditore»), false = un'agenzia (categoria «agente»). */
  privato: boolean;
}

/** Il contatto finito sull'annuncio, per dirlo a chi l'ha scritto (notaContatto, risposta MCP). */
export interface ContattoUsato extends EsitoContatto {
  id: string;
}

/** L'immobile che c'è già. */
export interface Doppione {
  beneId: string;
  codice: string;
  nome: string;
  /** Trovato per link dell'annuncio o per indirizzo (lo stesso nome leggibile). */
  per: "link" | "indirizzo";
  /** Lo stato dell'annuncio del doppione, se ce l'ha: «archiviato» vuol dire che è in Archivio. */
  stato: StatoAnnuncio | null;
}

/** Un annuncio nuovo: l'immobile (indirizzo, dati, link) e i campi della Pipeline. */
export interface NuovoAnnuncio {
  link?: string;
  comune: string;
  via?: string;
  civico?: string;
  interno?: string;
  zona?: string;
  tipologia?: Tipologia;
  mq?: number;
  occupazione?: Occupazione;
  prezzoRichiesto?: number;
  struttura: Struttura;
  stato: StatoVivo;
  categoria?: Categoria;
  prossimaMossa?: string;
  quando?: string;
  fonte?: string;
  /** Un contatto della rubrica, oppure nuovoContatto: mai tutti e due. */
  contattoId?: string;
  nuovoContatto?: NuovoContatto;
  /** Solo l'amministratore dal gestionale: lo controlla chi chiama, e comunque il database (trigger). */
  noteMie?: string;
}

export type EsitoNuovoAnnuncio =
  | { creato: true; beneId: string; codice: string; nome: string; contatto: ContattoUsato | null }
  | { creato: false; doppione: Doppione };

// ---------------------------------------------------------------------------------------------
// Regole

/**
 * Il link dell'annuncio pulito (https, senza www, parametri di tracciamento e frammenti), così lo
 * stesso annuncio copiato da due posti è lo stesso link; null se non c'è. Un testo che non è un
 * indirizzo web è un errore, non un link vuoto.
 */
export function linkAnnuncio(link: string | undefined): string | null {
  if (!link) return null;
  const pulito = normalizzaLink(link);
  if (!pulito) throw new ErroreDati("vincolo", "Il link dell'annuncio non è un indirizzo web valido.");
  return pulito;
}

/** Un contatto scelto dalla rubrica oppure uno scritto a mano, mai tutti e due: quale varrebbe? */
export function unSoloContatto(d: { contattoId?: string | undefined; nuovoContatto?: NuovoContatto | undefined }): void {
  if (d.contattoId && d.nuovoContatto) {
    throw new ErroreDati("regola", "Scegli un contatto della rubrica oppure scrivine uno nuovo, non tutti e due.");
  }
}

/**
 * Un doppione per link o per indirizzo. Il link si confronta già pulito (linkAnnuncio);
 * l'indirizzo come nome leggibile, composto da public.nome_bene, quindi «Via Roma 1» a Cagliari è
 * lo stesso immobile comunque lo si scriva negli spazi. Se un immobile ha lo stesso link e un altro
 * lo stesso indirizzo, vince il link: è la prova più forte.
 */
export async function cercaDoppione(
  tx: Transazione,
  d: { link: string | null; comune: string; via?: string | undefined; civico?: string | undefined; interno?: string | undefined; zona?: string | undefined },
): Promise<Doppione | null> {
  const riga = await tx.una<{ id: string; codice: string; nome: string; per: "link" | "indirizzo"; stato: StatoAnnuncio | null }>(sql`
    select id, codice, nome, case when link = ${d.link} then 'link' else 'indirizzo' end as per,
      (select a.stato from public.annunci a where a.bene_id = beni.id) as stato
    from public.beni
    where link = ${d.link}
      or nome = public.nome_bene(${d.comune}, ${d.via ?? null}, ${d.civico ?? null}, ${d.interno ?? null}, ${d.zona ?? null})
    order by (link = ${d.link}) desc nulls last
    limit 1
  `);
  return riga ? { beneId: riga.id, codice: riga.codice, nome: riga.nome, per: riga.per, stato: riga.stato } : null;
}

const RANGHI = { 1: "email", 2: "telefono", 3: "nome" } as const;

/** Le sole cifre (e il +) di un telefono, per confrontare «+39 000 111» e «+39000111». */
const cifreTelefono = sql`regexp_replace(coalesce(telefono, ''), '[^0-9+]', '', 'g')`;

/** Una persona già in rubrica trovata con la regola dei doppioni, e per che cosa. */
export interface ContattoEsistente {
  id: string;
  nome: string;
  telefono: string | null;
  email: string | null;
  trovatoPer: (typeof RANGHI)[keyof typeof RANGHI];
}

/**
 * La persona già in rubrica per questi recapiti, senza scrivere niente; null se non c'è. Si cerca
 * per rango: 1 la stessa email, 2 lo stesso telefono (contano le sole cifre), 3 lo stesso nome, ma
 * solo se telefono ed email scritti non contraddicono quelli in rubrica: lo stesso nome con un
 * altro telefono o un'altra email è un'altra persona (due filiali della stessa agenzia), non la
 * stessa. A pari rango vince chi non è archiviato, poi il contatto più vecchio. È la regola di
 * trovaOCreaContatto, che la usa; la rubrica la usa da sola per avvisare dei doppioni.
 */
export async function cercaContattoEsistente(
  tx: Transazione,
  dati: { nome: string; telefono?: string | null; email?: string | null },
): Promise<ContattoEsistente | null> {
  const telefono = dati.telefono?.trim().replace(/[^\d+]/g, "") || null;
  const email = dati.email?.trim().toLowerCase() || null;
  const trovato = await tx.una<{ id: string; nome: string; telefono: string | null; email: string | null; rango: 1 | 2 | 3 }>(sql`
    select id, nome, telefono, email, rango from (
      select id, nome, telefono, email, archiviato, creato_il,
        case
          when ${email}::text is not null and email = ${email} then 1
          when ${telefono}::text is not null and ${cifreTelefono} = ${telefono} then 2
          when public.normalizza(nome) = public.normalizza(${dati.nome})
            and (${telefono}::text is null or ${cifreTelefono} = '')
            and (${email}::text is null or email is null) then 3
        end as rango
      from public.contatti
      where anonimizzato_il is null
    ) c
    where rango is not null
    order by rango, archiviato, creato_il, id
    limit 1
  `);
  if (!trovato) return null;
  const { rango, ...contatto } = trovato;
  return { ...contatto, trovatoPer: RANGHI[rango] };
}

/**
 * Il contatto scritto a mano: una persona già in rubrica (cercaContattoEsistente, la regola dei
 * doppioni) oppure una nuova. Al contatto trovato si aggiungono i recapiti scritti che gli
 * mancavano; quelli che non coincidono non si toccano e l'esito lo dice (nonSalvati), così chi ha
 * scritto può controllare.
 */
export async function trovaOCreaContatto(tx: Transazione, dati: NuovoContatto): Promise<ContattoUsato> {
  const telefonoScritto = dati.telefono?.trim() || null;
  const telefono = telefonoScritto?.replace(/[^\d+]/g, "") || null;
  const email = dati.email?.trim().toLowerCase() || null;
  const trovato = await cercaContattoEsistente(tx, dati);

  if (!trovato) {
    const nuovo = await tx.una<{ id: string }>(sql`
      insert into public.contatti (tipo, nome, categorie, telefono, email)
      values ('persona', ${dati.nome}, array[${dati.privato ? "venditore" : "agente"}]::text[], ${telefonoScritto}, ${email})
      returning id
    `);
    if (!nuovo) throw new ErroreDati("sconosciuto");
    return { id: nuovo.id, nome: dati.nome, trovatoPer: null, aggiunti: [], nonSalvati: [] };
  }

  const { trovatoPer } = trovato;
  const aggiunti: Recapito[] = [];
  const nonSalvati: Recapito[] = [];
  if (telefono && telefonoScritto) {
    if (!trovato.telefono?.trim()) {
      // Trovato per email: il numero scritto può essere già di un'altra persona della rubrica.
      // Negli altri casi no: avrebbe vinto quella persona, che si cerca prima del nome.
      const altrui =
        trovatoPer === "email" &&
        (await tx.una(sql`select 1 from public.contatti where anonimizzato_il is null and id <> ${trovato.id} and ${cifreTelefono} = ${telefono} limit 1`));
      (altrui ? nonSalvati : aggiunti).push("telefono");
    } else if (trovato.telefono.replace(/[^\d+]/g, "") !== telefono) {
      nonSalvati.push("telefono");
    }
  }
  if (email) {
    // Un'email scritta che fosse di un'altra persona avrebbe vinto: si cerca per prima.
    if (!trovato.email) aggiunti.push("email");
    else if (trovato.email !== email) nonSalvati.push("email");
  }
  if (aggiunti.length > 0) {
    await tx.esegui(sql`
      update public.contatti set
        telefono = case when ${aggiunti.includes("telefono")}::boolean then ${telefonoScritto}::text else telefono end,
        email = case when ${aggiunti.includes("email")}::boolean then ${email}::text else email end
      where id = ${trovato.id}
    `);
  }
  return { id: trovato.id, nome: trovato.nome, trovatoPer, aggiunti, nonSalvati };
}

// ---------------------------------------------------------------------------------------------
// Inserimento

/**
 * Mette in Pipeline un immobile del mercato libero: immobile (codice e nome li dà il database),
 * contatto e annuncio. Se esiste già (stesso link o stesso indirizzo) non crea niente e restituisce
 * il doppione, per mandare chi scrive alla sua scheda. È il passo comune ai due canali: le regole
 * proprie di un canale (le Note mie solo all'amministratore nel gestionale, la nota AI dello
 * strumento MCP) le applica chi chiama, prima o dopo.
 */
export async function inserisciAnnuncio(tx: Transazione, d: NuovoAnnuncio): Promise<EsitoNuovoAnnuncio> {
  unSoloContatto(d);
  const link = linkAnnuncio(d.link);
  const doppione = await cercaDoppione(tx, { ...d, link });
  if (doppione) return { creato: false, doppione };
  const bene = await tx.una<{ id: string; codice: string; nome: string }>(sql`
    insert into public.beni (canale, comune, via, civico, interno, zona, tipologia, mq_commerciali, occupazione, link)
    values ('mercato', ${d.comune}, ${d.via ?? null}, ${d.civico ?? null}, ${d.interno ?? null}, ${d.zona ?? null},
      ${d.tipologia ?? null}, ${d.mq ?? null}, ${d.occupazione ?? null}, ${link})
    returning id, codice, nome
  `);
  if (!bene) throw new ErroreDati("sconosciuto");
  // Le Note mie stanno nei dati riservati del bene (migrazione 0030); il database le accetta solo
  // dall'amministratore, dal gestionale.
  if (d.noteMie !== undefined && d.noteMie !== null) await scriviNoteMie(tx, bene.id, d.noteMie);
  const contatto = d.nuovoContatto ? await trovaOCreaContatto(tx, d.nuovoContatto) : null;
  const contattoId = d.contattoId ?? contatto?.id ?? null;
  await tx.esegui(sql`
    insert into public.annunci (bene_id, contatto_id, prezzo_richiesto, struttura, stato, prossima_mossa, quando, categoria, fonte)
    values (${bene.id}, ${contattoId}, ${d.prezzoRichiesto ?? null}, ${d.struttura}, ${d.stato},
      ${d.prossimaMossa ?? null}, ${d.quando ?? null}, ${d.categoria ?? null}, ${d.fonte ?? null})
  `);
  return { creato: true, beneId: bene.id, codice: bene.codice, nome: bene.nome, contatto };
}
