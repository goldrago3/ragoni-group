// Aiuti per le prove del database: un PGlite con tutte le migrazioni, le persone di prova
// (una per ruolo, due dove serve per provare che nessuno vede i dati di un altro) e dati
// inventati che toccano ogni tabella. Nomi palesemente finti, nessun dato vero.
import type { PGlite } from "@electric-sql/pglite";
import { preparaPglite } from "@/server/db/pglite";

/** Le persone di prova. Ogni chiave è anche il nome usato nei messaggi delle prove. */
export const UTENTI = {
  admin: "00000000-0000-4000-8000-000000000001",
  socio: "00000000-0000-4000-8000-000000000002",
  tecnico: "00000000-0000-4000-8000-000000000003",
  direttore: "00000000-0000-4000-8000-000000000004",
  impresa: "00000000-0000-4000-8000-000000000005",
  tecnico_b: "00000000-0000-4000-8000-000000000006",
  investitore: "00000000-0000-4000-8000-000000000007",
  investitore2: "00000000-0000-4000-8000-000000000008",
  cliente: "00000000-0000-4000-8000-000000000009",
  cliente2: "00000000-0000-4000-8000-000000000010",
  disattivato: "00000000-0000-4000-8000-000000000011",
  estraneo: "00000000-0000-4000-8000-000000000012",
} as const;

export const CONTATTI = {
  socio: "10000000-0000-4000-8000-000000000002",
  tecnico: "10000000-0000-4000-8000-000000000003",
  direttore: "10000000-0000-4000-8000-000000000004",
  impresa: "10000000-0000-4000-8000-000000000005",
  impresa2: "10000000-0000-4000-8000-000000000006",
  investitore: "10000000-0000-4000-8000-000000000007",
  investitore2: "10000000-0000-4000-8000-000000000008",
  cliente: "10000000-0000-4000-8000-000000000009",
  cliente2: "10000000-0000-4000-8000-000000000010",
  agente: "10000000-0000-4000-8000-000000000011",
  partner: "10000000-0000-4000-8000-000000000012",
  delegato: "10000000-0000-4000-8000-000000000013",
} as const;

export const BENI = {
  mercato: "20000000-0000-4000-8000-000000000001",
  asta: "20000000-0000-4000-8000-000000000002",
  operazione: "20000000-0000-4000-8000-000000000003",
  clienteA: "20000000-0000-4000-8000-000000000004",
  clienteB: "20000000-0000-4000-8000-000000000005",
  operazione2: "20000000-0000-4000-8000-000000000006",
} as const;

export const OPERAZIONI = {
  o1: "30000000-0000-4000-8000-000000000001",
  o2: "30000000-0000-4000-8000-000000000002",
} as const;

export const CANTIERI = {
  a: "40000000-0000-4000-8000-000000000001",
  b: "40000000-0000-4000-8000-000000000002",
  c: "40000000-0000-4000-8000-000000000003",
} as const;

export const POSIZIONI = {
  socioO1: "50000000-0000-4000-8000-000000000001",
  investitoreO1: "50000000-0000-4000-8000-000000000002",
  investitore2O2: "50000000-0000-4000-8000-000000000003",
  investitoreBozzaO2: "50000000-0000-4000-8000-000000000004",
} as const;

export const SAL = {
  aImpresa: "60000000-0000-4000-8000-000000000001",
  aImpresa2: "60000000-0000-4000-8000-000000000002",
  bImpresa2: "60000000-0000-4000-8000-000000000003",
} as const;

export const SALVADANAI = {
  socio: "70000000-0000-4000-8000-000000000001",
  investitore: "70000000-0000-4000-8000-000000000002",
  o1: "70000000-0000-4000-8000-000000000003",
  o2: "70000000-0000-4000-8000-000000000004",
} as const;

export type Chi = keyof typeof UTENTI | "anon" | "servizio";

export interface OpzioniCome {
  /** aal2 = seconda verifica fatta. Di default sì. */
  aal?: "aal1" | "aal2";
  canale?: "web" | "mcp";
  /**
   * Che cosa dice il server della seconda verifica della persona (migrazione 0048): «attiva» = ha
   * un'app di autenticazione confermata, «assente» = non ce l'ha, «taciuta» = non lo dice (il
   * claim manca, come con un server di prima della 0048). Di default come il server vero: con
   * aal2 «attiva» (il codice è stato scritto), con aal1 «assente» (la persona non ha un'app).
   */
  secondaVerifica?: "attiva" | "assente" | "taciuta";
  /**
   * true = la persona arriva con il token che Supabase Auth le ha dato, come lo riceverebbero la
   * Data API o GraphQL da un browser: stessi claims (livello aal compreso), ma senza «canale» e
   * «seconda_verifica», che mette solo il server (migrazioni 0031 e 0048). Per anon e servizio non
   * cambia nulla.
   */
  tokenSupabase?: boolean;
}

/**
 * I claims di un token emesso da Supabase Auth per una persona, con la forma di quelli veri.
 * Tra i dati che la persona può scrivere da sé (user_metadata, con supabase.auth.updateUser) ci
 * sono un «canale» e una «seconda_verifica» finti: non devono contare, contano solo quelli al primo
 * livello.
 */
export function claimsTokenSupabase(utenteId: string, aal: "aal1" | "aal2" = "aal2"): Record<string, unknown> {
  const adesso = Math.floor(Date.now() / 1000);
  const metodi = aal === "aal2" ? ["totp", "password"] : ["password"];
  return {
    iss: "https://progetto-di-prova.supabase.co/auth/v1",
    aud: "authenticated",
    sub: utenteId,
    role: "authenticated",
    aal,
    amr: metodi.map((method) => ({ method, timestamp: adesso })),
    session_id: "00000000-0000-4000-8000-0000000000ff",
    email: "persona@esempio.test",
    phone: "",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { canale: "web", seconda_verifica: "assente" },
    is_anonymous: false,
    iat: adesso,
    exp: adesso + 3600,
  };
}

/** I claims e il ruolo con cui gira una query di prova: gli stessi che metterebbe il server. */
function identitaDi(chi: Chi, opzioni: OpzioniCome): { claims: Record<string, unknown>; ruolo: string } {
  if (chi === "anon") return { claims: { role: "anon" }, ruolo: "anon" };
  if (chi === "servizio") return { claims: { role: "service_role" }, ruolo: "service_role" };
  const aal = opzioni.aal ?? "aal2";
  if (opzioni.tokenSupabase) return { claims: claimsTokenSupabase(UTENTI[chi], aal), ruolo: "authenticated" };
  // Come claimsDi() in src/server/db/tipi.ts: «seconda_verifica» e «canale» li scrive solo il server.
  const secondaVerifica = opzioni.secondaVerifica ?? (aal === "aal2" ? "attiva" : "assente");
  const claims = {
    sub: UTENTI[chi],
    role: "authenticated",
    aal,
    ...(secondaVerifica === "taciuta" ? {} : { seconda_verifica: secondaVerifica }),
    canale: opzioni.canale ?? "web",
  };
  return { claims, ruolo: "authenticated" };
}

export interface Esito<T = Record<string, unknown>> {
  righe: T[];
  toccate: number;
  errore: string | null;
  /** Codice SQLSTATE dell'errore (42501 = permesso negato o policy RLS). */
  codice: string | null;
}

/**
 * Esegue una query come una persona di prova, con le stesse impostazioni del server
 * (claims e ruolo locali alla transazione), poi annulla tutto: ogni prova parte dagli
 * stessi dati.
 */
export async function come<T = Record<string, unknown>>(
  pg: PGlite,
  chi: Chi,
  testo: string,
  parametri: unknown[] = [],
  opzioni: OpzioniCome = {},
): Promise<Esito<T>> {
  await pg.exec("begin");
  try {
    const { claims, ruolo } = identitaDi(chi, opzioni);
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await pg.exec(`set local role ${ruolo}`);
    const esito = await pg.query<T>(testo, parametri);
    return { righe: esito.rows, toccate: esito.affectedRows ?? 0, errore: null, codice: null };
  } catch (errore) {
    const e = errore as { message?: string; code?: string };
    return { righe: [], toccate: 0, errore: String(e.message ?? errore), codice: e.code ?? null };
  } finally {
    await pg.exec("rollback");
  }
}

/** Come `come`, ma i dati restano (serve per preparare scenari dentro una prova). */
export async function comeEConferma(pg: PGlite, chi: Exclude<Chi, "anon">, testo: string, parametri: unknown[] = [], opzioni: OpzioniCome = {}) {
  await pg.exec("begin");
  try {
    const { claims, ruolo } = identitaDi(chi, opzioni);
    await pg.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await pg.exec(`set local role ${ruolo}`);
    const esito = await pg.query(testo, parametri);
    await pg.exec("commit");
    return esito;
  } catch (errore) {
    await pg.exec("rollback");
    throw errore;
  }
}

/** Un database nuovo con le migrazioni e i dati di prova. Circa due secondi. */
export async function creaDatabaseDiProva(): Promise<PGlite> {
  const pg = await preparaPglite();
  await pg.exec(SEME);
  return pg;
}

const U = UTENTI;
const K = CONTATTI;
const B = BENI;
const O = OPERAZIONI;
const C = CANTIERI;
const P = POSIZIONI;
const S = SALVADANAI;

/** I dati di prova: li scrive il proprietario del database (come una migrazione). */
const SEME = `
insert into auth.users (id, email) values
  ('${U.admin}', 'admin@esempio.test'), ('${U.socio}', 'socio@esempio.test'),
  ('${U.tecnico}', 'tecnico@esempio.test'), ('${U.direttore}', 'direttore@esempio.test'),
  ('${U.impresa}', 'impresa@esempio.test'), ('${U.tecnico_b}', 'tecnico.b@esempio.test'),
  ('${U.investitore}', 'investitore@esempio.test'), ('${U.investitore2}', 'investitore2@esempio.test'),
  ('${U.cliente}', 'cliente@esempio.test'), ('${U.cliente2}', 'cliente2@esempio.test'),
  ('${U.disattivato}', 'disattivato@esempio.test'), ('${U.estraneo}', 'estraneo@esempio.test');

insert into public.contatti (id, tipo, nome, categorie, email, telefono) values
  ('${K.socio}', 'persona', 'Socio Esempio', '{socio}', 'socio@esempio.test', '+39 000 0000001'),
  ('${K.tecnico}', 'persona', 'Geometra Finto', '{tecnico}', 'tecnico@esempio.test', null),
  ('${K.direttore}', 'persona', 'Architetta Inventata', '{tecnico}', 'direttore@esempio.test', null),
  ('${K.impresa}', 'societa', 'Impresa Esempio Srl', '{impresa}', 'impresa@esempio.test', null),
  ('${K.impresa2}', 'societa', 'Impresa Altra Esempio Srl', '{impresa}', null, '+39 000 0000002'),
  ('${K.investitore}', 'persona', 'Investitore Uno Esempio', '{investitore}', 'investitore@esempio.test', null),
  ('${K.investitore2}', 'persona', 'Investitrice Due Esempio', '{investitore}', 'investitore2@esempio.test', null),
  ('${K.cliente}', 'persona', 'Cliente Uno Esempio', '{cliente}', 'cliente@esempio.test', null),
  ('${K.cliente2}', 'persona', 'Cliente Due Esempio', '{cliente}', 'cliente2@esempio.test', null),
  ('${K.agente}', 'persona', 'Agente Immaginario', '{agente}', null, '+39 000 0000003'),
  ('${K.partner}', 'persona', 'Partner Fittizio', '{partner}', null, null),
  ('${K.delegato}', 'persona', 'Avvocato Delegato Esempio', '{delegato}', null, null);

insert into public.profili (id, nome, email, ruolo, lingua, attivo, contatto_id) values
  ('${U.admin}', 'Admin Esempio', 'admin@esempio.test', 'amministratore', 'it', true, null),
  ('${U.socio}', 'Socio Esempio', 'socio@esempio.test', 'socio', 'it', true, '${K.socio}'),
  ('${U.tecnico}', 'Geometra Finto', 'tecnico@esempio.test', 'collaboratore', 'it', true, '${K.tecnico}'),
  ('${U.direttore}', 'Architetta Inventata', 'direttore@esempio.test', 'collaboratore', 'it', true, '${K.direttore}'),
  ('${U.impresa}', 'Impresa Esempio Srl', 'impresa@esempio.test', 'collaboratore', 'it', true, '${K.impresa}'),
  ('${U.tecnico_b}', 'Tecnico B Esempio', 'tecnico.b@esempio.test', 'collaboratore', 'it', true, null),
  ('${U.investitore}', 'Investitore Uno Esempio', 'investitore@esempio.test', 'investitore', 'en', true, '${K.investitore}'),
  ('${U.investitore2}', 'Investitrice Due Esempio', 'investitore2@esempio.test', 'investitore', 'it', true, '${K.investitore2}'),
  ('${U.cliente}', 'Cliente Uno Esempio', 'cliente@esempio.test', 'cliente', 'en', true, '${K.cliente}'),
  ('${U.cliente2}', 'Cliente Due Esempio', 'cliente2@esempio.test', 'cliente', 'it', true, '${K.cliente2}'),
  ('${U.disattivato}', 'Socio Uscito Esempio', 'disattivato@esempio.test', 'socio', 'it', false, null);

insert into public.inviti (email, nome, ruolo, invitato_da) values
  ('nuovo@esempio.test', 'Persona Invitata Esempio', 'investitore', '${U.admin}');
insert into public.tentativi_accesso (email_impronta, fase, riuscito) values (repeat('a', 64), 'password', false);
insert into public.contatori_frequenza (chiave, finestra_inizio, conteggio) values ('accesso:prova', now(), 1);
insert into public.token_mcp (utente_id, nome, impronta, inizio, scade_il) values
  ('${U.admin}', 'Routine di prova', repeat('b', 64), 'rg_abcd', now() + interval '30 days'),
  ('${U.socio}', 'Claude del socio', repeat('c', 64), 'rg_efgh', now() + interval '30 days');
insert into public.parametri (chiave, valore, valido_dal, esempio) values
  ('prova', '{"valore": 1}', '2000-01-01', true);

insert into public.contatti_riservati (contatto_id, codice_fiscale_cifrato, iban_cifrato, iban_finale) values
  ('${K.investitore}', 'v1:finto:finto:finto', 'v1:finto:finto:finto', '0001'),
  ('${K.investitore2}', 'v1:finto:finto:finto', 'v1:finto:finto:finto', '0002');
insert into public.contatti_storico (contatto_id, tipo, testo) values
  ('${K.agente}', 'chiamata', 'Chiamato per la visita, richiamare lunedì.'),
  ('${K.investitore}', 'incontro', 'Caffè per presentare il rendiconto.');

insert into public.beni (id, canale, comune, via, civico, zona, mq_commerciali, rendita, link) values
  ('${B.mercato}', 'mercato', 'Città Esempio', 'Via delle Prove', '1', 'Centro', 90, 800, 'https://annunci.esempio.test/1'),
  ('${B.asta}', 'asta', 'Città Esempio', 'Via dei Lotti', '2', 'Periferia', 120, null, null),
  ('${B.operazione}', 'mercato', 'Borgo Finto', 'Piazza Inventata', '3', null, 150, 1200, null),
  ('${B.clienteA}', 'cliente', 'Città Esempio', 'Viale dei Clienti', '4', 'Semicentro', 80, null, null),
  ('${B.clienteB}', 'cliente', 'Borgo Finto', 'Via Seconda', '5', null, 70, null, null),
  ('${B.operazione2}', 'asta', 'Città Esempio', 'Via delle Aste', '6', 'Centro', 100, 900, null);

-- Dati riservati (0030) del bene del cantiere A: il bene lo leggono anche collaboratori e
-- cliente del cantiere, questi no.
insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max, max_aggiornato_il) values
  ('${B.clienteA}', 100000, 110000, 'manuale', now());

insert into public.operazioni (id, bene_id, stato, tipo, prezzo_acquisto, durata_prevista_mesi) values
  ('${O.o1}', '${B.operazione}', 'in_lavori', 'frazionamento', 200000, 18),
  ('${O.o2}', '${B.operazione2}', 'acquistata', 'ristrutturazione', 150000, 12);

insert into public.cantieri (id, bene_id, operazione_id, cliente_id, stato, budget_lavori) values
  ('${C.a}', '${B.clienteA}', null, '${K.cliente}', 'in_corso', 120000),
  ('${C.b}', '${B.clienteB}', null, '${K.cliente2}', 'in_corso', 60000),
  ('${C.c}', '${B.operazione}', '${O.o1}', null, 'in_corso', 90000);

insert into public.cantieri_assegnazioni (cantiere_id, utente_id, ruolo) values
  ('${C.a}', '${U.tecnico}', 'tecnico'),
  ('${C.a}', '${U.direttore}', 'direttore_lavori'),
  ('${C.a}', '${U.impresa}', 'impresa'),
  ('${C.b}', '${U.tecnico_b}', 'tecnico');

insert into public.collegamenti (contatto_id, bene_id, operazione_id, cantiere_id, ruolo) values
  ('${K.impresa}', null, null, '${C.a}', 'impresa'),
  ('${K.direttore}', null, null, '${C.a}', 'direttore_lavori'),
  ('${K.impresa2}', null, null, '${C.b}', 'impresa'),
  ('${K.agente}', '${B.mercato}', null, null, 'agente'),
  ('${K.investitore}', null, '${O.o1}', null, 'investitore');

insert into public.documenti (titolo, tipo, percorso, nome_file, mime, dimensione, impronta,
    bene_id, operazione_id, cantiere_id, contatto_id, visibile_cliente, visibile_investitori, visibile_collaboratori) values
  ('Visura bene di mercato', 'visura', 'beni/1/visura.pdf', 'visura.pdf', 'application/pdf', 1000, repeat('1', 64), '${B.mercato}', null, null, null, false, false, false),
  ('Rendiconto O1 per investitori', 'rendiconto', 'operazioni/1/rendiconto.pdf', 'rendiconto.pdf', 'application/pdf', 1000, repeat('2', 64), null, '${O.o1}', null, null, false, true, false),
  ('Rendiconto O2 per investitori', 'rendiconto', 'operazioni/2/rendiconto.pdf', 'rendiconto.pdf', 'application/pdf', 1000, repeat('3', 64), null, '${O.o2}', null, null, false, true, false),
  ('Preliminare O1 (interno)', 'preliminare', 'operazioni/1/preliminare.pdf', 'preliminare.pdf', 'application/pdf', 1000, repeat('4', 64), null, '${O.o1}', null, null, false, false, false),
  ('Planimetria cantiere A', 'planimetria', 'cantieri/a/planimetria.pdf', 'planimetria.pdf', 'application/pdf', 1000, repeat('5', 64), null, null, '${C.a}', null, true, false, true),
  ('Computo interno cantiere A', 'computo', 'cantieri/a/computo.pdf', 'computo.pdf', 'application/pdf', 1000, repeat('6', 64), null, null, '${C.a}', null, false, false, true),
  ('Foto cantiere B', 'foto', 'cantieri/b/foto.jpg', 'foto.jpg', 'image/jpeg', 1000, repeat('7', 64), null, null, '${C.b}', null, true, false, true),
  ('Documento identità investitore', 'identita', 'contatti/7/identita.pdf', 'identita.pdf', 'application/pdf', 1000, repeat('8', 64), null, null, null, '${K.investitore}', false, false, false);

insert into public.note_ai (bene_id, testo, autore) values ('${B.mercato}', 'Prezzo sopra il max del 12%: proporre una visita.', 'Routine di prova');

insert into public.attivita (operazione_id, cantiere_id, titolo, inizio, fine, visibile_cliente) values
  ('${O.o1}', null, 'Pratica di frazionamento', current_date, current_date + 30, false),
  (null, '${C.a}', 'Demolizioni', current_date, current_date + 10, true),
  (null, '${C.a}', 'Verifica interna dei costi', current_date, current_date + 5, false),
  (null, '${C.b}', 'Impianto elettrico', current_date, current_date + 20, true);

insert into public.annunci (bene_id, contatto_id, prezzo_richiesto, struttura, stato, prossima_mossa, quando, categoria) values
  ('${B.mercato}', '${K.agente}', 250000, 'acquisto', 'da_offrire', 'Mandare offerta', current_date + 2, 'fraz');
insert into public.lotti (bene_id, tribunale, rge, numero_lotto, delegato_id, prezzo_base, offerta_minima, censimento, stato, data_asta, termine_offerte) values
  ('${B.asta}', 'Tribunale Esempio', '1/2026', '1', '${K.delegato}', 100000, 75000, 'promosso', 'da_studiare', now() + interval '20 days', now() + interval '19 days'),
  ('${B.operazione2}', 'Tribunale Esempio', '2/2025', '1', '${K.delegato}', 180000, 135000, 'chiuso', 'aggiudicato', now() - interval '60 days', now() - interval '61 days');
insert into public.esiti_asta (lotto_id, esperimento, data_asta, prezzo_base, offerta_minima, nostro_max, cosa_abbiamo_fatto, nostra_offerta, esito, prezzo_aggiudicazione, offerenti, mq)
  select id, 1, current_date - 60, 180000, 135000, 160000, 'gara', 150000, 'aggiudicato_noi', 150000, 2, 100
  from public.lotti where bene_id = '${B.operazione2}';
insert into public.calcoli (bene_id, tipo, versione, dati, parametri, risultato, offerta_max, prezzo_limite, esito) values
  ('${B.mercato}', 'preventivo', 1, '{"prova": true}', '{"esempio": true}', '{"esito": "borderline"}', 210000, 230000, 'borderline');
insert into public.checklist_voci (bene_id, sezione, voce, stato) values
  ('${B.operazione}', 'catasto', 'Visura catastale', 'ricevuto'),
  ('${B.operazione}', 'urbanistica', 'Ultimo titolo edilizio', 'richiesto');
insert into public.sopralluoghi (bene_id, note, verifiche) values
  ('${B.mercato}', 'Luce buona, bagno da rifare.', '[{"voce": "Umidità", "esito": "ok"}]');

insert into public.unita (operazione_id, nome, mq, prezzo_atteso) values
  ('${O.o1}', 'Unità A', 70, 160000), ('${O.o1}', 'Unità B', 80, 180000);
insert into public.ripartizioni (operazione_id, versione, prospetto, ricavi, costi, utile) values
  ('${O.o1}', 1, '{"righe": []}', 340000, 280000, 60000);

insert into public.salvadanai (id, tipo, nome, contatto_id, operazione_id, budget) values
  ('${S.socio}', 'persona', 'Socio Esempio', '${K.socio}', null, null),
  ('${S.investitore}', 'persona', 'Investitore Uno Esempio', '${K.investitore}', null, null),
  ('${S.o1}', 'operazione', 'Operazione O1', null, '${O.o1}', 290000),
  ('${S.o2}', 'operazione', 'Operazione O2', null, '${O.o2}', 200000);
insert into public.movimenti (data, salvadanaio_id, tipo, verso_salvadanaio_id, voce, descrizione, importo, contatto_id, fuori_banca) values
  (current_date - 50, '${S.socio}', 'versamento', null, null, 'Versamento del socio', 100000, null, false),
  (current_date - 49, '${S.socio}', 'spostamento', '${S.o1}', null, 'Capitale in O1', 80000, null, false),
  (current_date - 48, '${S.o1}', 'versamento', null, null, 'Capitale dell''investitore', 60000, '${K.investitore}', false),
  (current_date - 47, '${S.o1}', 'spesa', null, 'acquisto', 'Prezzo d''acquisto', 50000, null, false),
  (current_date - 46, '${S.o1}', 'spesa', null, 'utenze', 'Allaccio luce pagato di tasca', 1000, '${K.socio}', true),
  (current_date - 45, '${S.o2}', 'versamento', null, null, 'Prestito dell''investitrice', 40000, '${K.investitore2}', false),
  (current_date - 44, '${S.o2}', 'spesa', null, 'oneri_asta', 'Saldo prezzo', 30000, null, false);
insert into public.quadrature (data, saldo_banca) values (current_date, 120000);
insert into public.estratti_conto (id, nome_file, banca) values ('80000000-0000-4000-8000-000000000001', 'estratto.csv', 'Banca Esempio');
insert into public.righe_estratto (estratto_id, data, descrizione, importo, impronta) values
  ('80000000-0000-4000-8000-000000000001', current_date - 50, 'BONIFICO SOCIO', 100000, repeat('d', 64)),
  ('80000000-0000-4000-8000-000000000001', current_date - 47, 'PAGAMENTO', -50000, repeat('e', 64));

insert into public.posizioni (id, operazione_id, contatto_id, formula, capitale, tasso_annuo, quota_utile, stato) values
  ('${P.socioO1}', '${O.o1}', '${K.socio}', 'quota_utile', 80000, null, 0.5, 'attiva'),
  ('${P.investitoreO1}', '${O.o1}', '${K.investitore}', 'quota_utile', 60000, null, 0.5, 'attiva'),
  ('${P.investitore2O2}', '${O.o2}', '${K.investitore2}', 'prestito', 40000, 0.08, null, 'attiva'),
  ('${P.investitoreBozzaO2}', '${O.o2}', '${K.investitore}', 'prestito', 10000, 0.08, null, 'bozza');
insert into public.flussi (posizione_id, tipo, data_prevista, importo_previsto, data_effettiva, importo_effettivo) values
  ('${P.investitoreO1}', 'versamento', current_date - 48, 60000, current_date - 48, 60000),
  ('${P.investitoreO1}', 'distribuzione_utile', current_date + 300, 30000, null, null),
  ('${P.investitore2O2}', 'versamento', current_date - 45, 40000, current_date - 45, 40000),
  ('${P.investitore2O2}', 'interessi', current_date + 200, 3200, null, null),
  ('${P.socioO1}', 'versamento', current_date - 49, 80000, current_date - 49, 80000);
-- Note interne (0019): le leggono solo gli interni, anche quelle delle posizioni degli investitori.
insert into public.posizioni_note (id, testo) values
  ('${P.investitoreO1}', 'Nota interna finta sulla posizione'),
  ('${P.investitore2O2}', 'Nota interna finta sul prestito');
insert into public.flussi_note (id, testo)
  select f.id, 'Sollecito finto' from public.flussi f where f.posizione_id = '${P.investitore2O2}';

insert into public.clienti_renovation (id, contatto_id, come_ci_ha_conosciuti, zona, budget, servizio, stato, partner_id) values
  ('90000000-0000-4000-8000-000000000001', '${K.cliente}', 'Passaparola', 'Città Esempio', 150000, 'project_management', 'in_cantiere', '${K.partner}'),
  ('90000000-0000-4000-8000-000000000002', '${K.cliente2}', 'Sito', 'Borgo Finto', 70000, 'project_management', 'in_cantiere', null);
insert into public.offerte_renovation (id, cliente_id, numero, stato, budget_lavori, imponibile) values
  ('91000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '2026-001', 'accettata', 120000, 12000),
  ('91000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000002', '2026-002', 'bozza', 60000, 8000);
insert into public.offerte_righe (offerta_id, servizio, descrizione, importo, scalabile) values
  ('91000000-0000-4000-8000-000000000001', 'advisory', 'Advisory preliminare', 300, true),
  ('91000000-0000-4000-8000-000000000001', 'project_management', 'Project management', 11700, false),
  ('91000000-0000-4000-8000-000000000002', 'project_management', 'Project management', 8000, false);
insert into public.incarichi (id, cliente_id, offerta_id, cantiere_id, servizio, budget_lavori, fee_calcolata, fee_concordata) values
  ('92000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '${C.a}', 'project_management', 120000, 12000, 11700);
insert into public.incarichi_tranche (incarico_id, numero, descrizione, percentuale, importo) values
  ('92000000-0000-4000-8000-000000000001', 1, 'Alla firma', 0.3, 3510),
  ('92000000-0000-4000-8000-000000000001', 2, 'A metà lavori', 0.4, 4680),
  ('92000000-0000-4000-8000-000000000001', 3, 'Alla fine', 0.3, 3510);

insert into public.computo_voci (id, cantiere_id, categoria, descrizione, unita_misura, quantita, prezzo_riferimento) values
  ('93000000-0000-4000-8000-000000000001', '${C.a}', 'Demolizioni', 'Demolizione tramezzi', 'mq', 40, 25),
  ('93000000-0000-4000-8000-000000000002', '${C.a}', 'Impianti', 'Impianto elettrico', 'a corpo', 1, 9000),
  ('93000000-0000-4000-8000-000000000003', '${C.b}', 'Impianti', 'Impianto elettrico', 'a corpo', 1, 7000);
insert into public.preventivi (id, cantiere_id, impresa_id, importo, stato, visibile_cliente) values
  ('94000000-0000-4000-8000-000000000001', '${C.a}', '${K.impresa}', 95000, 'scelto', true),
  ('94000000-0000-4000-8000-000000000002', '${C.a}', '${K.impresa2}', 105000, 'ricevuto', false),
  ('94000000-0000-4000-8000-000000000003', '${C.b}', '${K.impresa2}', 52000, 'ricevuto', false);
insert into public.preventivi_voci (preventivo_id, computo_voce_id, descrizione, importo) values
  ('94000000-0000-4000-8000-000000000001', '93000000-0000-4000-8000-000000000001', 'Demolizione tramezzi', 1000),
  ('94000000-0000-4000-8000-000000000002', '93000000-0000-4000-8000-000000000001', 'Demolizione tramezzi', 1200),
  ('94000000-0000-4000-8000-000000000003', '93000000-0000-4000-8000-000000000003', 'Impianto elettrico', 6800);
insert into public.prezziario (lavorazione, categoria, unita_misura, prezzo_unitario, impresa_id, fonte) values
  ('Demolizione tramezzi', 'Demolizioni', 'mq', 25, '${K.impresa}', 'preventivo'),
  ('Demolizione tramezzi', 'Demolizioni', 'mq', 30, '${K.impresa2}', 'preventivo');
insert into public.sal (id, cantiere_id, impresa_id, numero, importo, stato, presentato_il, approvato_da, approvato_il) values
  ('${SAL.aImpresa}', '${C.a}', '${K.impresa}', 1, 20000, 'approvato', now() - interval '3 days', '${U.direttore}', now() - interval '1 day'),
  ('${SAL.aImpresa2}', '${C.a}', '${K.impresa2}', 1, 5000, 'bozza', null, null, null),
  ('${SAL.bImpresa2}', '${C.b}', '${K.impresa2}', 1, 10000, 'presentato', now() - interval '2 days', null, null);
insert into public.sal_voci (sal_id, descrizione, importo) values
  ('${SAL.aImpresa}', 'Demolizioni', 20000), ('${SAL.aImpresa2}', 'Opere varie', 5000), ('${SAL.bImpresa2}', 'Impianto', 10000);
insert into public.varianti (cantiere_id, impresa_id, numero, descrizione, importo) values
  ('${C.a}', '${K.impresa}', 1, 'Spostamento cucina', 3500),
  ('${C.b}', '${K.impresa2}', 1, 'Punto luce in più', 400);
insert into public.pagamenti (cantiere_id, sal_id, beneficiario_id, pagatore, descrizione, importo, data_prevista) values
  ('${C.a}', '${SAL.aImpresa}', '${K.impresa}', 'cliente', 'SAL 1', 20000, current_date + 5),
  ('${C.a}', null, '${K.direttore}', 'cliente', 'Direzione lavori, acconto', 2000, current_date + 10),
  ('${C.b}', '${SAL.bImpresa2}', '${K.impresa2}', 'cliente', 'SAL 1', 10000, current_date + 7),
  ('${C.c}', null, '${K.impresa}', 'ragoni', 'Acconto lavori O1', 15000, current_date + 3);
insert into public.diario (cantiere_id, testo, visibile_cliente, autore_id) values
  ('${C.a}', 'Iniziate le demolizioni.', true, '${U.direttore}'),
  ('${C.a}', 'Nota interna: impresa in ritardo di un giorno.', false, '${U.tecnico}'),
  ('${C.b}', 'Tracce per l''impianto elettrico.', true, '${U.tecnico_b}'),
  ('${C.c}', 'Consegna materiali.', false, '${U.admin}');

insert into public.fatture (direzione, societa, numero, data, controparte_id, cantiere_id, imponibile, iva, scadenza, stato) values
  ('attiva', 'renovation', '1', current_date - 10, '${K.cliente}', '${C.a}', 3510, 772.20, current_date + 20, 'emessa'),
  ('attiva', 'renovation', '2', current_date - 5, '${K.cliente2}', '${C.b}', 2000, 440, current_date + 25, 'bozza'),
  ('passiva', 'group', 'A-15', current_date - 20, '${K.impresa}', '${C.c}', 15000, 1500, current_date + 3, 'ricevuta');
insert into public.fatture_righe (fattura_id, numero_linea, descrizione, prezzo_unitario, aliquota_iva)
  select id, 1, 'Servizio', imponibile, 22 from public.fatture;
insert into public.scadenze (titolo, data, tipo, operazione_id) values ('IMU O1', current_date + 15, 'fiscale', '${O.o1}');
insert into public.importazioni (preset, nome_file, mappatura, prova, righe_lette, creato_da) values
  ('pipeline', 'pipeline.xlsx', '{}', true, 10, '${U.admin}');

insert into public.richieste (tipo, nome, telefono) values ('richiamata', 'Persona Esempio', '+39 000 0000009');
insert into public.iscritti (email) values ('iscritto@esempio.test');
insert into public.immobili (slug, pubblicato, titolo, contratto, citta, tipo, mq, sintesi) values
  ('pubblicato', true, 'Pubblicato', 'vendita', 'Città Esempio', 'appartamento', 60, 'Prova'),
  ('bozza', false, 'Bozza', 'vendita', 'Città Esempio', 'appartamento', 60, 'Prova');
insert into public.immobili_foto (immobile_id, percorso) select id, slug || '/01.jpg' from public.immobili;
insert into public.progetti (slug, pubblicato, titolo, citta, intervento, mq, durata_mesi, anno, sintesi) values
  ('progetto-pubblicato', true, 'Progetto pubblicato', 'Città Esempio', 'frazionamento', 120, 8, 2025, 'Prova'),
  ('progetto-bozza', false, 'Progetto in bozza', 'Città Esempio', 'ristrutturazione_completa', 80, 5, 2026, 'Prova');
insert into public.progetti_foto (progetto_id, percorso) select id, slug || '/01.jpg' from public.progetti;
`;
