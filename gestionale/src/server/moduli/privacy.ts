// Privacy: i dati di una persona (che cosa c'è, esportazione, cancellazione), i dati arrivati dal
// sito, i tempi di conservazione. Il lavoro vero lo fanno le funzioni del database della 0010
// (esporta_dati_contatto, cancella_dati_contatto, cancella_dati_sito, applica_conservazione),
// che controllano da sole che chi chiama sia l'amministratore e scrivono l'evento nel registro;
// qui si legge il riepilogo che serve a decidere e si decifrano i dati riservati da consegnare.
import "server-only";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { contestoContatto } from "@/server/cifratura";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql } from "@/server/db";
import { cifratore } from "@/server/riservati";
import { eInterno, eRuolo, type Ruolo } from "@/server/ruoli";

type Oggetto = Record<string, unknown>;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function eOggetto(valore: unknown): valore is Oggetto {
  return typeof valore === "object" && valore !== null && !Array.isArray(valore);
}

function soloAmministratore(utente: Utente, messaggio: string): void {
  if (!utente.eAdmin) throw new ErroreDati("permesso", messaggio);
}

// ── Trovare una persona ──────────────────────────────────────────────────────────────────────

export type ContattoTrovato = {
  id: string;
  nome: string;
  azienda: string | null;
  comune: string | null;
  categorie: string[];
  anonimizzato: boolean;
};

/** Le schede della rubrica che corrispondono alle parole cercate (nome, email, telefono, azienda). */
export async function cercaContatti(utente: Utente, testo: string, limite = 20): Promise<ContattoTrovato[]> {
  if (!eInterno(utente.ruolo)) return [];
  const { termini } = preparaRicerca(testo);
  if (termini.length === 0) return [];
  const condizione = sql.unisci(
    termini.map((termine) => sql`k.testo_ricerca like ${modelloLike(termine)}`),
    " and ",
  );
  return comeUtente(utente, (tx) =>
    tx.righe<ContattoTrovato>(sql`
      select k.id, k.nome, k.azienda, k.comune, k.categorie, k.anonimizzato_il is not null as anonimizzato
      from public.contatti k
      where ${condizione}
      order by k.anonimizzato_il is not null, lower(k.nome)
      limit ${Math.min(Math.max(Math.trunc(limite), 1), 50)}
    `),
  );
}

// ── Che cosa sappiamo di una persona ─────────────────────────────────────────────────────────

export interface AccessoCollegato {
  id: string;
  nome: string;
  ruolo: Ruolo;
  attivo: boolean;
}

export interface PersonaPrivacy {
  id: string;
  nome: string;
  tipo: "persona" | "societa";
  categorie: string[];
  azienda: string | null;
  email: string | null;
  telefono: string | null;
  archiviato: boolean;
  /** Dati personali già cancellati (cancellazione completa). */
  anonimizzatoIl: string | null;
  accessi: AccessoCollegato[];
  posizioni: number;
  posizioniAperte: number;
  /** Incarichi Renovation non chiusi: in bozza, attivi, o conclusi con tranche da incassare. */
  incarichiAperti: number;
  /** Cantieri non chiusi di cui la persona è committente. */
  cantieriAperti: number;
  fatture: number;
  fattureDaConservare: number;
  ultimaFattura: string | null;
  movimenti: number;
  documenti: number;
  collegamenti: number;
  storico: number;
  clienteRenovation: boolean;
  /** Ci sono codice fiscale, IBAN o documento cifrati (lo sa solo l'amministratore). */
  riservati: boolean;
  /** Per quanti anni si tengono le fatture (parametro conservazione, 10 se manca). */
  anniFatture: number;
  /** Perché la cancellazione sarebbe parziale; vuoto = completa. */
  obblighi: string[];
}

type RigaPersona = {
  id: string;
  nome: string;
  tipo: "persona" | "societa";
  categorie: string[];
  azienda: string | null;
  email: string | null;
  telefono: string | null;
  archiviato: boolean;
  anonimizzato_il: string | null;
  anni: number;
  posizioni: number;
  posizioni_aperte: number;
  incarichi_aperti: number;
  cantieri_aperti: number;
  fatture: number;
  fatture_da_conservare: number;
  ultima_fattura: string | null;
  movimenti: number;
  documenti: number;
  collegamenti: number;
  storico: number;
  cliente_renovation: boolean;
  riservati: boolean;
};

/**
 * Gli obblighi che fermano la cancellazione completa: la stessa regola di cancella_dati_contatto
 * (ultima versione 0041), detta prima. Fatture recenti; contratti non chiusi (posizioni in bozza o
 * attive, incarichi Renovation in bozza o attivi o conclusi con tranche da incassare); cantieri
 * non chiusi di cui è committente.
 */
export function obblighiDa(dati: {
  fattureDaConservare: number;
  anniFatture: number;
  posizioniAperte: number;
  incarichiAperti: number;
  cantieriAperti: number;
}): string[] {
  const obblighi: string[] = [];
  if (dati.fattureDaConservare > 0) {
    const quante = dati.fattureDaConservare === 1 ? "C'è una fattura" : `Ci sono ${dati.fattureDaConservare} fatture`;
    obblighi.push(`${quante} degli ultimi ${dati.anniFatture} anni: le scritture contabili si conservano per legge.`);
  }
  if (dati.posizioniAperte > 0) {
    obblighi.push(
      dati.posizioniAperte === 1
        ? "C'è una posizione d'investimento in bozza o attiva: il contratto è in corso."
        : `Ci sono ${dati.posizioniAperte} posizioni d'investimento in bozza o attive: i contratti sono in corso.`,
    );
  }
  // 0041: senza questi la cancellazione era completa con un incarico attivo, e la tranche dopo si
  // sarebbe fatturata a «Persona cancellata …».
  if (dati.incarichiAperti > 0) {
    obblighi.push(
      dati.incarichiAperti === 1
        ? "C'è un incarico Renovation in corso o con tranche ancora da incassare: il contratto non è chiuso."
        : `Ci sono ${dati.incarichiAperti} incarichi Renovation in corso o con tranche ancora da incassare: i contratti non sono chiusi.`,
    );
  }
  if (dati.cantieriAperti > 0) {
    obblighi.push(
      dati.cantieriAperti === 1
        ? "C'è un cantiere non chiuso di cui è committente: i lavori sono in corso."
        : `Ci sono ${dati.cantieriAperti} cantieri non chiusi di cui è committente: i lavori sono in corso.`,
    );
  }
  return obblighi;
}

/** Il riepilogo dei dati di una persona, per decidere che cosa fare. Interni; null se non c'è. */
export async function personaPrivacy(utente: Utente, id: string): Promise<PersonaPrivacy | null> {
  if (!eInterno(utente.ruolo) || !ID.test(id)) return null;
  return comeUtente(utente, async (tx) => {
    const r = await tx.una<RigaPersona>(sql`
      with regole as (select coalesce((public.parametro('conservazione') ->> 'fattureAnni')::integer, 10) as anni)
      select k.id, k.nome, k.tipo, k.categorie, k.azienda, k.email, k.telefono, k.archiviato,
        k.anonimizzato_il::text as anonimizzato_il, regole.anni,
        (select count(*)::integer from public.posizioni p where p.contatto_id = k.id) as posizioni,
        (select count(*)::integer from public.posizioni p where p.contatto_id = k.id and p.stato in ('bozza', 'attiva')) as posizioni_aperte,
        (select count(*)::integer from public.incarichi i join public.clienti_renovation cr on cr.id = i.cliente_id
          where cr.contatto_id = k.id
            and (i.stato in ('bozza', 'attivo')
              or (i.stato = 'concluso' and exists (
                select 1 from public.incarichi_tranche t where t.incarico_id = i.id and t.stato <> 'incassata')))) as incarichi_aperti,
        (select count(*)::integer from public.cantieri c where c.cliente_id = k.id and c.stato <> 'chiuso') as cantieri_aperti,
        (select count(*)::integer from public.fatture f where f.controparte_id = k.id) as fatture,
        (select count(*)::integer from public.fatture f
          where f.controparte_id = k.id and f.data > current_date - make_interval(years => regole.anni)) as fatture_da_conservare,
        (select max(f.data)::text from public.fatture f where f.controparte_id = k.id) as ultima_fattura,
        (select count(*)::integer from public.movimenti m where m.contatto_id = k.id) as movimenti,
        (select count(*)::integer from public.documenti d where d.contatto_id = k.id) as documenti,
        (select count(*)::integer from public.collegamenti c where c.contatto_id = k.id) as collegamenti,
        (select count(*)::integer from public.contatti_storico s where s.contatto_id = k.id) as storico,
        exists (select 1 from public.clienti_renovation c where c.contatto_id = k.id) as cliente_renovation,
        exists (select 1 from public.contatti_riservati c where c.contatto_id = k.id) as riservati
      from public.contatti k, regole
      where k.id = ${id}
    `);
    if (!r) return null;
    const accessi = await tx.righe<{ id: string; nome: string; ruolo: string; attivo: boolean }>(sql`
      select p.id, p.nome, p.ruolo, p.attivo from public.profili p where p.contatto_id = ${id} order by p.nome
    `);
    return {
      id: r.id,
      nome: r.nome,
      tipo: r.tipo,
      categorie: r.categorie,
      azienda: r.azienda,
      email: r.email,
      telefono: r.telefono,
      archiviato: r.archiviato,
      anonimizzatoIl: r.anonimizzato_il,
      accessi: accessi.flatMap((a) => (eRuolo(a.ruolo) ? [{ id: a.id, nome: a.nome, ruolo: a.ruolo, attivo: a.attivo }] : [])),
      posizioni: r.posizioni,
      posizioniAperte: r.posizioni_aperte,
      incarichiAperti: r.incarichi_aperti,
      cantieriAperti: r.cantieri_aperti,
      fatture: r.fatture,
      fattureDaConservare: r.fatture_da_conservare,
      ultimaFattura: r.ultima_fattura,
      movimenti: r.movimenti,
      documenti: r.documenti,
      collegamenti: r.collegamenti,
      storico: r.storico,
      clienteRenovation: r.cliente_renovation,
      riservati: r.riservati,
      anniFatture: r.anni,
      obblighi: obblighiDa({
        fattureDaConservare: r.fatture_da_conservare,
        anniFatture: r.anni,
        posizioniAperte: r.posizioni_aperte,
        incarichiAperti: r.incarichi_aperti,
        cantieriAperti: r.cantieri_aperti,
      }),
    };
  });
}

// ── Esportazione ─────────────────────────────────────────────────────────────────────────────

const CAMPI_RISERVATI = [
  ["codice_fiscale", "codice_fiscale_cifrato"],
  ["iban", "iban_cifrato"],
  ["documento", "documento_cifrato"],
] as const;

/**
 * I dati riservati in chiaro, per la persona che li chiede. Il testo cifrato non esce mai: se la
 * chiave non c'è o il dato non si decifra, il file lo dice al posto del valore.
 */
export function riservatiInChiaro(
  riservati: unknown,
  contattoId: string,
  decifra: (cifrato: string, contesto: string) => string,
): Oggetto | null {
  if (!eOggetto(riservati)) return null;
  const chiaro: Oggetto = {};
  const nonDecifrati: string[] = [];
  for (const [nome, colonna] of CAMPI_RISERVATI) {
    const cifrato = riservati[colonna];
    if (typeof cifrato !== "string" || cifrato === "") {
      chiaro[nome] = null;
      continue;
    }
    try {
      chiaro[nome] = decifra(cifrato, contestoContatto(nome, contattoId));
    } catch {
      chiaro[nome] = null;
      nonDecifrati.push(nome);
    }
  }
  if (nonDecifrati.length > 0) {
    chiaro.nota = `Presenti ma non leggibili in questa esportazione: ${nonDecifrati.join(", ")}. Controlla la chiave di cifratura del gestionale e ripeti l'esportazione.`;
  }
  return chiaro;
}

function decifratore(): (cifrato: string, contesto: string) => string {
  try {
    const c = cifratore();
    return (cifrato, contesto) => c.decifra(cifrato, contesto);
  } catch {
    // Senza chiave (ambiente non configurato) i dati riservati non si aprono: lo dice il file.
    return () => {
      throw new Error("Chiave di cifratura mancante.");
    };
  }
}

/** Il nome del file dell'esportazione: «dati-personali-mario-finto-2026-12-10.json». */
export function nomeFileEsportazione(nome: string, data: string): string {
  const parole = nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return `dati-personali-${parole || "persona"}-${data}.json`;
}

export interface Esportazione {
  nome: string;
  nomeFile: string;
  /** Il JSON da scaricare, già impaginato. */
  contenuto: string;
}

/**
 * Tutti i dati di una persona in un file JSON (diritto di accesso e portabilità). Solo
 * l'amministratore: la funzione del database lo controlla e scrive l'evento esportazione_dati.
 */
export async function esportaDatiContatto(utente: Utente, id: string): Promise<Esportazione> {
  soloAmministratore(utente, "Solo l'amministratore esporta i dati di una persona.");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Persona non trovata.");
  const letto = await comeUtente(utente, async (tx) => {
    const persona = await tx.una<{ nome: string; oggi: string }>(sql`
      select k.nome, to_char(now() at time zone 'Europe/Rome', 'YYYY-MM-DD') as oggi from public.contatti k where k.id = ${id}
    `);
    if (!persona) throw new ErroreDati("non_trovato", "Persona non trovata.");
    const riga = await tx.una<{ dati: Oggetto }>(sql`select public.esporta_dati_contatto(${id}::uuid) as dati`);
    if (!riga) throw new ErroreDati("non_trovato", "Persona non trovata.");
    return { ...persona, dati: riga.dati };
  });
  const { riservati, esportato_il: esportatoIl, ...resto } = letto.dati;
  const file = {
    descrizione: "Dati personali conservati nel gestionale di Ragoni Group: accesso e portabilità (artt. 15 e 20 del GDPR).",
    esportato_il: esportatoIl ?? null,
    ...resto,
    riservati: riservatiInChiaro(riservati, id, decifratore()),
  };
  return { nome: letto.nome, nomeFile: nomeFileEsportazione(letto.nome, letto.oggi), contenuto: `${JSON.stringify(file, null, 2)}\n` };
}

// ── Cancellazione ────────────────────────────────────────────────────────────────────────────

export type EsitoCancellazione = "completa" | "parziale";

export interface Cancellazione {
  esito: EsitoCancellazione;
  /** Il nome di prima: dopo una cancellazione completa la scheda si chiama «Persona cancellata …». */
  nome: string;
  accessiSospesi: number;
  /** Documenti ancora collegati alla scheda: i file non li cancella la funzione del database. */
  documenti: number;
}

/**
 * Cancella i dati di una persona (diritto all'oblio). Completa se non ci sono obblighi di
 * conservazione; parziale (restano nome, indirizzo, dati fiscali) se ci sono fatture recenti,
 * posizioni o incarichi Renovation non chiusi, o cantieri aperti di cui è committente (obblighiDa).
 * Solo l'amministratore; l'evento cancellazione_dati lo scrive il database.
 */
export async function cancellaDatiContatto(utente: Utente, id: string): Promise<Cancellazione> {
  soloAmministratore(utente, "Solo l'amministratore cancella i dati di una persona.");
  if (!ID.test(id)) throw new ErroreDati("non_trovato", "Persona non trovata.");
  return comeUtente(utente, async (tx) => {
    const prima = await tx.una<{ nome: string; anonimizzato: boolean; accessi: number; tua: boolean }>(sql`
      select k.nome, k.anonimizzato_il is not null as anonimizzato,
        (select count(*)::integer from public.profili p where p.contatto_id = k.id and p.attivo) as accessi,
        exists (select 1 from public.profili p where p.contatto_id = k.id and p.id = ${utente.id}) as tua
      from public.contatti k where k.id = ${id}
    `);
    if (!prima) throw new ErroreDati("non_trovato", "Persona non trovata.");
    if (prima.anonimizzato) throw new ErroreDati("regola", "I dati di questa persona sono già stati cancellati.");
    // La funzione del database sospende gli accessi collegati alla scheda: anche il proprio.
    if (prima.tua) {
      throw new ErroreDati("regola", "È la scheda collegata al tuo accesso: cancellandola resteresti chiuso fuori. Lo fa un altro amministratore.");
    }
    const riga = await tx.una<{ esito: string }>(sql`select public.cancella_dati_contatto(${id}::uuid) as esito`);
    const documenti = await tx.una<{ quanti: number }>(sql`select count(*)::integer as quanti from public.documenti where contatto_id = ${id}`);
    return {
      esito: riga?.esito === "completa" ? "completa" : "parziale",
      nome: prima.nome,
      accessiSospesi: prima.accessi,
      documenti: documenti?.quanti ?? 0,
    };
  });
}

/** Cancella richieste e iscrizioni arrivate dal sito con un'email (diritto all'oblio). */
export async function cancellaDatiSito(utente: Utente, email: string): Promise<{ richieste: number; iscritti: number }> {
  soloAmministratore(utente, "Solo l'amministratore cancella i dati arrivati dal sito.");
  const pulita = email.trim().toLowerCase();
  if (pulita.length < 3 || pulita.length > 254 || !pulita.includes("@")) throw new ErroreDati("vincolo", "Scrivi un'email valida.");
  return comeUtente(utente, async (tx) => {
    const conti = await tx.una<{ richieste: number; iscritti: number }>(sql`
      select (select count(*)::integer from public.richieste where lower(email) = ${pulita}) as richieste,
        (select count(*)::integer from public.iscritti where email = ${pulita}) as iscritti
    `);
    await tx.una(sql`select public.cancella_dati_sito(${pulita}) as cancellate`);
    return { richieste: conti?.richieste ?? 0, iscritti: conti?.iscritti ?? 0 };
  });
}

export interface EsitoConservazione {
  richieste: number;
  iscritti: number;
  tentativi: number;
  contatori: number;
}

/** Applica adesso i tempi di conservazione (di solito lo fa il server una volta al giorno). */
export async function applicaConservazione(utente: Utente): Promise<EsitoConservazione> {
  soloAmministratore(utente, "Solo l'amministratore applica i tempi di conservazione.");
  const riga = await comeUtente(utente, (tx) => tx.una<{ esito: Oggetto }>(sql`select public.applica_conservazione() as esito`));
  const numero = (chiave: string) => {
    const valore = riga?.esito[chiave];
    return typeof valore === "number" ? valore : 0;
  };
  return { richieste: numero("richieste"), iscritti: numero("iscritti"), tentativi: numero("tentativi"), contatori: numero("contatori") };
}

// ── Regole e registro delle richieste ────────────────────────────────────────────────────────

export interface GruppoInVigore {
  valore: Oggetto;
  validoDal: string;
  esempio: boolean;
}

/** Un gruppo di parametri in vigore oggi (conservazione, società). Interni; null se manca. */
export async function gruppoInVigore(utente: Utente, chiave: "conservazione" | "societa"): Promise<GruppoInVigore | null> {
  if (!eInterno(utente.ruolo)) return null;
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ valore: Oggetto; valido_dal: string; esempio: boolean }>(sql`
      select valore, valido_dal::text as valido_dal, esempio from public.parametri
      where chiave = ${chiave} and valido_dal <= current_date
      order by valido_dal desc, creato_il desc limit 1
    `),
  );
  return riga ? { valore: riga.valore, validoDal: riga.valido_dal, esempio: riga.esempio } : null;
}

export interface RichiestaPrivacy {
  id: string;
  quando: string;
  evento: "esportazione_dati" | "cancellazione_dati";
  chi: string | null;
  contattoId: string | null;
  contattoNome: string | null;
  esito: string | null;
  fonte: string | null;
  motivo: string | null;
  richieste: number | null;
  iscritti: number | null;
}

/** Le ultime esportazioni e cancellazioni, dal registro: chi le ha fatte e per chi. */
export async function richiestePrivacy(utente: Utente, limite = 15): Promise<RichiestaPrivacy[]> {
  if (!eInterno(utente.ruolo)) return [];
  const righe = await comeUtente(utente, (tx) =>
    tx.righe<{
      id: string;
      quando: string;
      evento: RichiestaPrivacy["evento"];
      chi: string | null;
      contatto_id: string | null;
      contatto_nome: string | null;
      esito: string | null;
      fonte: string | null;
      motivo: string | null;
      richieste: number | null;
      iscritti: number | null;
    }>(sql`
      with eventi as (
        select r.*, coalesce(r.dopo ->> 'contatto_id', r.dopo ->> 'contatto') as contatto
        from public.registro r
        where r.tabella = 'eventi' and r.evento in ('esportazione_dati', 'cancellazione_dati')
        order by r.id desc limit ${Math.min(Math.max(Math.trunc(limite), 1), 100)}
      )
      select e.id::text as id, e.quando::text as quando, e.evento, p.nome as chi,
        k.id as contatto_id, k.nome as contatto_nome, e.dopo ->> 'esito' as esito, e.dopo ->> 'fonte' as fonte,
        e.dopo ->> 'motivo' as motivo, (e.dopo ->> 'richieste')::integer as richieste, (e.dopo ->> 'iscritti')::integer as iscritti
      from eventi e
      left join public.profili p on p.id = e.utente_id
      left join public.contatti k on k.id = case
        when e.contatto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then e.contatto::uuid end
      order by e.id desc
    `),
  );
  return righe.map((r) => ({
    id: r.id,
    quando: r.quando,
    evento: r.evento,
    chi: r.chi,
    contattoId: r.contatto_id,
    contattoNome: r.contatto_nome,
    esito: r.esito,
    fonte: r.fonte,
    motivo: r.motivo,
    richieste: r.richieste,
    iscritti: r.iscritti,
  }));
}
