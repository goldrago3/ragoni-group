// Il blocco dopo i tentativi falliti (src/server/auth/accesso.ts, ASVS V6.3.1) sul database di
// prova: per email, per indirizzo IP, con le richieste in parallelo (e il lucchetto che le mette in
// fila su Postgres vero), e le regole delle password nuove con il nome scritto nel profilo o
// nell'invito. Finti solo Supabase Auth e le intestazioni della richiesta: conti, lucchetti,
// registro e policy sono quelli veri.
//
// Poi: senza la password attuale la password si sceglie solo nella sessione aperta da un link
// dell'email, finché vale il permesso scritto in quel momento (SICUREZZA.md, lacuna C24). Il
// barattolo dei cookie è finto come le intestazioni: quello che il server scrive, la richiesta dopo
// lo rilegge.
//
// Poi: una sessione nata da un link dell'email serve solo a scegliere la password, a scrivere il
// codice prima di sceglierla e a uscire (SICUREZZA.md, lacuna C38): i passi di chi è entrato con la
// password la rifiutano.
//
// In fondo: chi ha già un'app di autenticazione non ne aggiunge un'altra con la sola password
// (SICUREZZA.md, lacuna C23), e uscire riesce anche quando Supabase non risponde.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accediConPassword,
  accettaInvito,
  apriDaLink,
  cambiaPasswordDaDentro,
  chiediRecupero,
  confermaAttivazione,
  esci,
  esciOvunque,
  improntaDi,
  iniziaAttivazione,
  MESSAGGI,
  permessoDaLink,
  scegliPassword,
  sessioneDiRecupero,
  verificaSecondoPasso,
} from "@/server/auth/accesso";
import { COOKIE_PERMESSO_PASSWORD, valorePermessoPassword, type TipoLink } from "@/server/auth/permesso-password";
import { adesso } from "@/server/auth/scadenza";
import { GuastoSupabase } from "@/server/auth/supabase";
import type { SessioneAccesso } from "@/server/auth/tipi";
import { compila, type Frammento } from "@/server/db/sql";
import type { Database, Riga } from "@/server/db/tipi";
import { UTENTI } from "./aiuto";
import { chiudiModuli, preparaModuli } from "./moduli/aiuto-moduli";

// Le costanti e lo stato della richiesta finta (indirizzo IP, sessione aperta dopo la password,
// persona che entra con la password giusta, cookie) stanno in vi.hoisted: i finti qui sotto li usano.
const { PASSWORD_GIUSTA, CODICE_GIUSTO, finto } = vi.hoisted(() => ({
  PASSWORD_GIUSTA: "una frase giusta, lunga e inventata",
  CODICE_GIUSTO: "123456",
  finto: {
    ip: "",
    utenteAccesso: "",
    sessione: null as null | {
      utenteId: string;
      email: string;
      aal: "aal1" | "aal2";
      sessioneId: string;
      mfaAttiva: boolean;
      /** Nata dal modulo d'accesso (true) o da un link dell'email (false). */
      conPassword: boolean;
    },
    /** I cookie che il browser rimanda, e ogni scrittura fatta dal server (anche quelle che tolgono). */
    cookie: new Map<string, string>(),
    scritture: [] as { nome: string; valore: string; opzioni: Record<string, unknown> }[],
  },
}));

// Supabase Auth finto: risponde dopo qualche millisecondo, come la rete, così le richieste in
// parallelo si accavallano davvero.
const accesso = vi.hoisted(() => {
  const rete = () => new Promise((risolvi) => setTimeout(risolvi, 10));
  return {
    implementazioni: {
      accedi: async (_email: string, password: string) => {
        await rete();
        return password === PASSWORD_GIUSTA
          ? { ok: true as const, utenteId: finto.utenteAccesso, serveMfa: false }
          : { ok: false as const };
      },
    },
    leggiSessione: vi.fn(async () => finto.sessione),
    accedi: vi.fn(),
    verificaMfa: vi.fn(async (codice: string) => (await rete(), codice === CODICE_GIUSTO)),
    iniziaAttivazioneMfa: vi.fn(async () => (await rete(), { fattoreId: "fattore-nuovo", segreto: "SEGRETOFINTO", indirizzo: "otpauth://totp/Prova?secret=SEGRETOFINTO" })),
    confermaAttivazioneMfa: vi.fn(async (_fattore: string, codice: string) => (await rete(), codice === CODICE_GIUSTO)),
    verificaPassword: vi.fn(async (_email: string, password: string) => (await rete(), password === PASSWORD_GIUSTA)),
    cambiaPassword: vi.fn(async (_nuova: string, _attuale?: string) => true),
    confermaLink: vi.fn(async (_token: string, _tipo: string): Promise<{ utenteId: string; sessioneId: string } | null> => null),
    recuperaPassword: vi.fn(async () => (await rete(), {})),
    esci: vi.fn(async () => {}),
    esciOvunque: vi.fn(async () => {}),
    esciAltrove: vi.fn(async () => {}),
  };
});

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": finto.ip }),
  cookies: async () => ({
    get: (nome: string) => (finto.cookie.has(nome) ? { name: nome, value: finto.cookie.get(nome) } : undefined),
    set: (nome: string, valore: string, opzioni: Record<string, unknown> = {}) => {
      finto.scritture.push({ nome, valore, opzioni });
      // Come il browser: un cookie vuoto o con durata zero è tolto.
      if (valore === "" || opzioni.maxAge === 0) finto.cookie.delete(nome);
      else finto.cookie.set(nome, valore);
    },
  }),
}));
vi.mock("@/server/auth/index", () => ({ servizioAccesso: () => accesso }));

let pg: PGlite;
let numero = 0;
/** Ogni prova con la sua email e il suo indirizzo: i conti di una non toccano le altre. */
const nuovaEmail = () => `persona${++numero}@esempio.test`;
const nuovoIp = () => `198.51.100.${++numero}`;

async function eventi(nome: string, email: string): Promise<number> {
  const { rows } = await pg.query<{ quanti: number }>(
    "select count(*)::integer as quanti from public.registro where evento = $1 and dopo ->> 'email' = $2",
    [nome, improntaDi("email", email).slice(0, 12)],
  );
  return rows[0]?.quanti ?? 0;
}

const negato = (messaggio: string) => ({ ok: false, messaggio });

interface QueryEseguita {
  testo: string;
  valori: unknown[];
}

const CHIAVE_DATABASE = Symbol.for("ragoni.gestionale.database");
type ConDatabase = typeof globalThis & { [CHIAVE_DATABASE]?: Promise<Database> };

/**
 * Le query di ogni transazione aperta mentre gira `lavoro`, in ordine: il database di prova vero,
 * con un registratore in mezzo (lo stesso posto di preparaModuli, che db() legge).
 */
async function queryDelleTransazioni(lavoro: () => Promise<unknown>): Promise<QueryEseguita[][]> {
  const globale = globalThis as ConDatabase;
  const vero = await globale[CHIAVE_DATABASE];
  if (!vero) throw new Error("Manca il database di prova.");
  const transazioni: QueryEseguita[][] = [];
  globale[CHIAVE_DATABASE] = Promise.resolve<Database>({
    chiudi: () => vero.chiudi(),
    come: (identita, lavoroTx) =>
      vero.come(identita, (tx) => {
        const eseguite: QueryEseguita[] = [];
        transazioni.push(eseguite);
        const registra = (query: Frammento) => {
          const { testo, valori } = compila(query);
          eseguite.push({ testo: testo.replace(/\s+/g, " ").trim(), valori });
        };
        return lavoroTx({
          righe: <T extends Riga>(query: Frammento) => (registra(query), tx.righe<T>(query)),
          una: <T extends Riga>(query: Frammento) => (registra(query), tx.una<T>(query)),
          esegui: (query: Frammento) => (registra(query), tx.esegui(query)),
        });
      }),
  });
  try {
    await lavoro();
  } finally {
    globale[CHIAVE_DATABASE] = Promise.resolve(vero);
  }
  return transazioni;
}

const SEGRETO = "segreto-delle-prove-del-blocco-dopo-i-tentativi";
/** La sessione aperta da un link nelle prove, e un'altra sessione della stessa persona. */
const SESSIONE_DEL_LINK = "5b0e8f3e-1111-4222-8333-444444444444";
const ALTRA_SESSIONE = "5b0e8f3e-9999-4222-8333-444444444444";

/**
 * Mette tra i cookie il permesso che il server scrive aprendo un link (apriDaLink), per la persona
 * e la sessione date; `tra` = fra quanti secondi scade.
 */
async function conPermesso(tipo: TipoLink, utenteId: string, sessioneId = SESSIONE_DEL_LINK, tra = 600): Promise<string> {
  const valore = await valorePermessoPassword(SEGRETO, { tipo, utenteId, sessioneId }, adesso() + tra);
  finto.cookie.set(COOKIE_PERMESSO_PASSWORD, valore);
  return valore;
}

/** Gli eventi del registro di una persona con quel nome, dal più vecchio, con i loro dettagli. */
async function eventiDellaPersona(utenteId: string, evento: string): Promise<(Record<string, unknown> | null)[]> {
  const { rows } = await pg.query<{ dopo: Record<string, unknown> | null }>(
    "select dopo from public.registro where utente_id = $1 and evento = $2 order by id",
    [utenteId, evento],
  );
  return rows.map((riga) => riga.dopo);
}

beforeAll(async () => {
  vi.stubEnv("GESTIONALE_SEGRETO", SEGRETO);
  // Con la password giusta entra il geometra di prova (collaboratore: niente seconda verifica).
  finto.utenteAccesso = UTENTI.tecnico;
  ({ pg } = await preparaModuli());
});
afterAll(async () => {
  await chiudiModuli();
  vi.unstubAllEnvs();
});
beforeEach(() => {
  vi.clearAllMocks();
  accesso.accedi.mockImplementation(accesso.implementazioni.accedi);
  finto.ip = nuovoIp();
  finto.sessione = null;
  finto.cookie.clear();
  finto.scritture.length = 0;
});

describe("blocco per email", () => {
  it("alla quinta password sbagliata il blocco; dopo, nemmeno la giusta arriva a Supabase", async () => {
    const email = nuovaEmail();
    for (let i = 1; i <= 4; i++) expect(await accediConPassword(email, `sbagliata ${i}`)).toEqual(negato(MESSAGGI.credenziali));
    expect(await accediConPassword(email, "sbagliata 5")).toEqual(negato(MESSAGGI.troppi));
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual(negato(MESSAGGI.troppi));
    // Il blocco è dell'email: cambiare indirizzo o scriverla in maiuscolo non serve.
    finto.ip = nuovoIp();
    expect(await accediConPassword(` ${email.toUpperCase()} `, PASSWORD_GIUSTA)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.accedi).toHaveBeenCalledTimes(5);
    expect(await eventi("accesso_negato", email)).toBe(5);
    expect(await eventi("blocco_accesso", email)).toBe(1);
  });

  it("dodici tentativi in parallelo per la stessa email: solo cinque password arrivano a Supabase", async () => {
    const email = nuovaEmail();
    const esiti = await Promise.all(Array.from({ length: 12 }, (_, i) => accediConPassword(email, `sbagliata ${i}`)));
    expect(accesso.accedi).toHaveBeenCalledTimes(5);
    expect(esiti.filter((esito) => !esito.ok && esito.messaggio === MESSAGGI.credenziali)).toHaveLength(4);
    expect(esiti.filter((esito) => !esito.ok && esito.messaggio === MESSAGGI.troppi)).toHaveLength(8);
    expect(await eventi("blocco_accesso", email)).toBe(1);
  });

  it("un accesso riuscito azzera il conto dei falliti", async () => {
    const email = nuovaEmail();
    for (let i = 0; i < 4; i++) await accediConPassword(email, "sbagliata");
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual({ ok: true, destinazione: "/cantieri" });
    for (let i = 0; i < 4; i++) expect(await accediConPassword(email, "sbagliata")).toEqual(negato(MESSAGGI.credenziali));
    expect(await accediConPassword(email, "sbagliata")).toEqual(negato(MESSAGGI.troppi));
  });

  it("i falliti più vecchi di 15 minuti non contano più", async () => {
    const email = nuovaEmail();
    for (let i = 0; i < 5; i++) await accediConPassword(email, "sbagliata");
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual(negato(MESSAGGI.troppi));
    await pg.query("update public.tentativi_accesso set quando = quando - interval '16 minutes' where email_impronta = $1", [
      improntaDi("email", email),
    ]);
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual({ ok: true, destinazione: "/cantieri" });
  });

  it("se Supabase non risponde il tentativo non conta", async () => {
    const email = nuovaEmail();
    // L'errore che lancia l'adattatore vero quando Supabase restituisce un guasto (src/server/auth/supabase.test.ts).
    accesso.accedi.mockRejectedValue(new GuastoSupabase("accesso con la password", 503));
    for (let i = 0; i < 6; i++) await expect(accediConPassword(email, "qualunque")).rejects.toBeInstanceOf(GuastoSupabase);
    accesso.accedi.mockImplementation(accesso.implementazioni.accedi);
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual({ ok: true, destinazione: "/cantieri" });
  });
});

// PGlite esegue una transazione alla volta: le prove «in parallelo» qui sopra passerebbero anche
// senza lucchetto. Su Postgres vero (il pooler di Supabase) le transazioni si accavallano, e le
// richieste per la stessa email le mette in fila solo pg_advisory_xact_lock, preso nella stessa
// transazione e prima del conto. Qui si guarda che ci sia, al posto giusto, con la chiave giusta.
describe("il lucchetto contro le richieste in parallelo", () => {
  const eLucchetto = (query: QueryEseguita | undefined) => /^select pg_advisory_xact_lock\(/.test(query?.testo ?? "");
  const eConto = (query: QueryEseguita | undefined) => /count\(\*\).* from public\.tentativi_accesso/.test(query?.testo ?? "");

  /** La transazione che conta i tentativi: la prima query è il lucchetto per fase ed email, la seconda il conto. */
  function controllaLucchetto(transazioni: QueryEseguita[][], fase: "password" | "mfa" | "recupero", email: string): void {
    const conLoConto = transazioni.filter((query) => query.some(eConto));
    expect(conLoConto, `transazioni con il conto (${fase})`).toHaveLength(1);
    const [lucchetto, conto] = conLoConto[0] ?? [];
    expect(eLucchetto(lucchetto), `${fase}: prima query ${lucchetto?.testo ?? ""}`).toBe(true);
    // Stessa email e stessa fase, stessa chiave: due richieste così si aspettano.
    expect(lucchetto?.valori).toEqual([`tentativi:${fase}:${improntaDi("email", email)}`]);
    expect(eConto(conto), `${fase}: seconda query ${conto?.testo ?? ""}`).toBe(true);
  }

  it("password: prima il lucchetto dell'email, poi il conto dei falliti", async () => {
    const email = nuovaEmail();
    controllaLucchetto(await queryDelleTransazioni(() => accediConPassword(email, "sbagliata")), "password", email);
  });

  it("codice della seconda verifica e dell'attivazione: il lucchetto della fase mfa", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.socio, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true, conPassword: true };
    controllaLucchetto(await queryDelleTransazioni(() => verificaSecondoPasso("000000")), "mfa", email);
    // L'attivazione è di chi un'app non ce l'ha ancora (con l'app attiva il codice non si prova: più sotto).
    finto.sessione = { ...finto.sessione, mfaAttiva: false };
    controllaLucchetto(await queryDelleTransazioni(() => confermaAttivazione("fattore-prova", "000000")), "mfa", email);
  });

  it("link di recupero: il lucchetto della fase recupero", async () => {
    const email = nuovaEmail();
    controllaLucchetto(await queryDelleTransazioni(() => chiediRecupero(email)), "recupero", email);
  });
});

describe("blocco per indirizzo IP", () => {
  it("trenta tentativi dallo stesso indirizzo, anche con email diverse: il trentunesimo si ferma, da un altro si entra", async () => {
    for (let i = 0; i < 30; i++) expect(await accediConPassword(nuovaEmail(), "sbagliata")).toEqual(negato(MESSAGGI.credenziali));
    expect(await accediConPassword(nuovaEmail(), PASSWORD_GIUSTA)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.accedi).toHaveBeenCalledTimes(30);
    finto.ip = nuovoIp();
    expect(await accediConPassword(nuovaEmail(), PASSWORD_GIUSTA)).toEqual({ ok: true, destinazione: "/cantieri" });
  });

  it("vale anche per il codice della seconda verifica", async () => {
    // L'indirizzo ha già fatto 30 tentativi di password (ne basta uno riuscito alla fine).
    for (let i = 0; i < 30; i++) await accediConPassword(nuovaEmail(), "sbagliata");
    finto.sessione = { utenteId: UTENTI.socio, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true, conPassword: true };
    expect(await verificaSecondoPasso(CODICE_GIUSTO)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.verificaMfa).not.toHaveBeenCalled();
    expect(accesso.esci).toHaveBeenCalledTimes(1);
  });
});

describe("blocco del codice a tempo", () => {
  it("il codice ha il suo conto, separato da quello della password", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.socio, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true, conPassword: true };
    for (let i = 0; i < 4; i++) expect(await verificaSecondoPasso("000000")).toEqual(negato(MESSAGGI.codice));
    expect(await verificaSecondoPasso("000 000")).toEqual(negato(MESSAGGI.troppi));
    expect(await verificaSecondoPasso(CODICE_GIUSTO)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.verificaMfa).toHaveBeenCalledTimes(5);
    expect(accesso.esci).toHaveBeenCalledTimes(2);
    expect(await eventi("blocco_accesso", email)).toBe(1);
    // Ogni codice sbagliato è nel registro, con la persona; quelli fermati dal blocco no.
    expect(await eventi("mfa_negata", email)).toBe(5);
    const { rows } = await pg.query<{ utente_id: string; fase: string }>(
      "select distinct utente_id, dopo ->> 'fase' as fase from public.registro where evento = 'mfa_negata' and dopo ->> 'email' = $1",
      [improntaDi("email", email).slice(0, 12)],
    );
    expect(rows).toEqual([{ utente_id: UTENTI.socio, fase: "verifica" }]);
    // La password della stessa email non è bloccata.
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual({ ok: true, destinazione: "/cantieri" });
  });

  it("anche l'attivazione dell'app di autenticazione si blocca al quinto codice sbagliato", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.socio, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false, conPassword: true };
    const esiti = await Promise.all(Array.from({ length: 8 }, () => confermaAttivazione("fattore-prova", "999999")));
    expect(accesso.confermaAttivazioneMfa).toHaveBeenCalledTimes(5);
    expect(esiti.filter((esito) => !esito.ok && esito.messaggio === MESSAGGI.troppi)).toHaveLength(4);
    expect(await confermaAttivazione("fattore-prova", CODICE_GIUSTO)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.confermaAttivazioneMfa).toHaveBeenCalledTimes(5);
    expect(await eventi("blocco_accesso", email)).toBe(1);
    expect(await eventi("mfa_negata", email)).toBe(5);
  });
});

describe("password attuale e link di recupero", () => {
  it("la password attuale sbagliata nel cambio da Sicurezza conta per il blocco", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.tecnico, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false, conPassword: true };
    const nuova = "una frase nuova e abbastanza lunga";
    for (let i = 0; i < 4; i++) {
      expect(await cambiaPasswordDaDentro("sbagliata", nuova)).toEqual(negato("La password attuale non è corretta."));
    }
    expect(await cambiaPasswordDaDentro("sbagliata", nuova)).toEqual(negato(MESSAGGI.troppi));
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, nuova)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.verificaPassword).toHaveBeenCalledTimes(5);
    expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    // Il blocco della password vale anche per l'accesso.
    expect(await accediConPassword(email, PASSWORD_GIUSTA)).toEqual(negato(MESSAGGI.troppi));
  });

  it("al massimo tre link di recupero in 15 minuti per email, anche chiesti tutti insieme", async () => {
    const email = nuovaEmail();
    const esiti = await Promise.all(Array.from({ length: 6 }, () => chiediRecupero(email)));
    expect(accesso.recuperaPassword).toHaveBeenCalledTimes(3);
    // La risposta è sempre la stessa: non dice se l'email esiste né se il limite è scattato.
    expect(new Set(esiti.map((esito) => esito.messaggio)).size).toBe(1);
    await chiediRecupero(email);
    expect(accesso.recuperaPassword).toHaveBeenCalledTimes(3);
  });
});

describe("regole della password nuova con i dati della persona", () => {
  it("nel cambio da Sicurezza e dopo il recupero: niente nome del profilo, niente password comuni", async () => {
    const nome = negato("La password non può contenere il tuo nome o il tuo cognome.");
    // Dopo il recupero, nella sessione aperta dal link. Il profilo di prova si chiama «Geometra Finto».
    finto.sessione = { utenteId: UTENTI.tecnico, email: nuovaEmail(), aal: "aal1", sessioneId: SESSIONE_DEL_LINK, mfaAttiva: false, conPassword: false };
    await conPermesso("recupero", UTENTI.tecnico);
    expect(await scegliPassword("il GEOMETRA va in montagna")).toEqual(nome);
    expect(await scegliPassword("gestionale di casa nostra")).toEqual(
      negato("La password non può contenere il nome dell'azienda o del gestionale (ragoni, renovation, gestionale)."),
    );
    // Da Sicurezza, per chi è entrato con la password.
    finto.sessione = { ...finto.sessione, sessioneId: "sessione-prova", conPassword: true };
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "il geometra va in montagna")).toEqual(nome);
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "Qwerty123456")).toEqual(
      negato("Questa password è tra le più usate al mondo e si indovina in pochi tentativi: scegline un'altra."),
    );
    expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "una frase nuova e abbastanza lunga")).toEqual({
      ok: true,
      destinazione: "/sicurezza?esito=password",
    });
    // La password attuale va anche a Supabase, che la ricontrolla se il progetto lo chiede.
    expect(accesso.cambiaPassword.mock.calls).toEqual([["una frase nuova e abbastanza lunga", PASSWORD_GIUSTA]]);
    // Da Sicurezza si resta dentro: fuori solo gli altri dispositivi.
    expect(accesso.esciAltrove).toHaveBeenCalledTimes(1);
    expect(accesso.esciOvunque).not.toHaveBeenCalled();
  });

  it("accettando l'invito: niente nome scritto dall'amministratore nell'invito", async () => {
    // L'invito di prova è per nuovo@esempio.test, a nome «Persona Invitata Esempio»; il profilo non c'è ancora.
    finto.sessione = {
      utenteId: "00000000-0000-4000-8000-0000000000aa",
      email: "nuovo@esempio.test",
      aal: "aal1",
      sessioneId: SESSIONE_DEL_LINK,
      mfaAttiva: false,
      conPassword: false,
    };
    await conPermesso("invito", "00000000-0000-4000-8000-0000000000aa");
    expect(await accettaInvito("ospite invitata alla festa del mare")).toEqual(
      negato("La password non può contenere il tuo nome o il tuo cognome."),
    );
    expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    expect(accesso.esci).not.toHaveBeenCalled();
  });
});

// Senza la password attuale la password si sceglie in due soli posti: dopo il link di recupero e
// accettando un invito. Prima bastava una sessione qualunque: chi ne aveva in mano una (rubata, o
// trovata su un computer aperto) cambiava la password e lasciava fuori la persona. Adesso serve il
// permesso che il server scrive aprendo il link, legato a quella sessione; le pagine mandano già
// altrove chi non ce l'ha, e qui si prova che rifiutano i passi stessi, per chi chiama le azioni
// senza passare dalle pagine.
describe("la password senza quella attuale si sceglie solo dopo il link (C24)", () => {
  const NUOVA = "una frase nuova e abbastanza lunga";
  /** La sessione che il link ha aperto: non è nata dalla password (per una normale, conPassword: true). */
  const sessioneDi = (utenteId: string, altro: Partial<NonNullable<typeof finto.sessione>> = {}) => ({
    utenteId,
    email: nuovaEmail(),
    aal: "aal1" as const,
    sessioneId: SESSIONE_DEL_LINK,
    mfaAttiva: false,
    conPassword: false,
    ...altro,
  });
  const comeSessione = () => ({ ...finto.sessione, accessoIl: adesso() }) as SessioneAccesso;
  const nessunaUscita = () => {
    expect(accesso.esci).not.toHaveBeenCalled();
    expect(accesso.esciOvunque).not.toHaveBeenCalled();
    expect(accesso.esciAltrove).not.toHaveBeenCalled();
  };

  describe("il link apre la sessione e scrive il permesso", () => {
    it("recupero: permesso di un quarto d'ora, legato alla sessione appena aperta; l'accesso resta nel registro", async () => {
      accesso.confermaLink.mockResolvedValueOnce({ utenteId: UTENTI.direttore, sessioneId: SESSIONE_DEL_LINK });
      const prima = (await eventiDellaPersona(UTENTI.direttore, "accesso")).length;
      expect(await apriDaLink("codice-del-link", "recupero")).toBe(true);
      expect(accesso.confermaLink.mock.calls).toEqual([["codice-del-link", "recupero"]]);

      // Un cookie solo, che JavaScript non legge e che dura quanto il permesso.
      expect(finto.scritture).toHaveLength(1);
      expect(finto.scritture[0]).toMatchObject({
        nome: COOKIE_PERMESSO_PASSWORD,
        opzioni: { httpOnly: true, sameSite: "lax", path: "/", maxAge: 15 * 60 },
      });
      expect(finto.scritture[0]?.valore).toMatch(/^recupero\.\d+\.[A-Za-z0-9_-]{43}$/);

      // Vale per quella sessione e per il recupero; non per l'invito né per un'altra sessione della stessa persona.
      finto.sessione = sessioneDi(UTENTI.direttore);
      expect(await permessoDaLink(comeSessione(), "recupero")).toBe(true);
      expect(await permessoDaLink(comeSessione(), "invito")).toBe(false);
      expect(await permessoDaLink({ ...comeSessione(), sessioneId: ALTRA_SESSIONE }, "recupero")).toBe(false);
      expect(await permessoDaLink({ ...comeSessione(), utenteId: UTENTI.impresa }, "recupero")).toBe(false);

      const eventi = await eventiDellaPersona(UTENTI.direttore, "accesso");
      expect(eventi).toHaveLength(prima + 1);
      expect(eventi.at(-1)).toEqual({ metodo: "recupero" });
      nessunaUscita();
    });

    it("invito: permesso di un'ora per chi non ha ancora un profilo", async () => {
      accesso.confermaLink.mockResolvedValueOnce({ utenteId: UTENTI.estraneo, sessioneId: SESSIONE_DEL_LINK });
      expect(await apriDaLink("codice-dell-invito", "invito")).toBe(true);
      expect(finto.scritture).toHaveLength(1);
      expect(finto.scritture[0]).toMatchObject({ nome: COOKIE_PERMESSO_PASSWORD, opzioni: { httpOnly: true, maxAge: 60 * 60 } });
      finto.sessione = sessioneDi(UTENTI.estraneo);
      expect(await permessoDaLink(comeSessione(), "invito")).toBe(true);
      expect(await permessoDaLink(comeSessione(), "recupero")).toBe(false);
      expect((await eventiDellaPersona(UTENTI.estraneo, "accesso")).at(-1)).toEqual({ metodo: "invito" });
    });

    it("link non valido, vuoto o troppo lungo: nessun permesso", async () => {
      expect(await apriDaLink("codice-scaduto", "recupero")).toBe(false);
      expect(accesso.confermaLink).toHaveBeenCalledTimes(1);
      // Vuoto o più lungo di un codice vero: a Supabase non si chiede nemmeno.
      expect(await apriDaLink("", "invito")).toBe(false);
      expect(await apriDaLink("x".repeat(2001), "recupero")).toBe(false);
      expect(accesso.confermaLink).toHaveBeenCalledTimes(1);
      expect(finto.scritture).toEqual([]);
    });

    it("il recupero è per chi ha un profilo attivo, l'invito per chi non ne ha: agli altri la sessione si chiude", async () => {
      const casi: [TipoLink, string, string][] = [
        ["recupero", UTENTI.disattivato, "profilo sospeso"],
        ["recupero", UTENTI.estraneo, "nessun profilo"],
        ["invito", UTENTI.investitore2, "profilo già esistente"],
      ];
      for (const [numero, [tipo, persona, caso]] of casi.entries()) {
        accesso.confermaLink.mockResolvedValueOnce({ utenteId: persona, sessioneId: SESSIONE_DEL_LINK });
        const prima = (await eventiDellaPersona(persona, "accesso_negato")).length;
        expect(await apriDaLink("codice-del-link", tipo), caso).toBe(false);
        expect(accesso.esci, caso).toHaveBeenCalledTimes(numero + 1);
        const negati = await eventiDellaPersona(persona, "accesso_negato");
        expect(negati, caso).toHaveLength(prima + 1);
        expect(negati.at(-1), caso).toEqual({ metodo: tipo });
      }
      // La stessa risposta di un link scaduto, e nessun permesso scritto.
      expect(finto.scritture).toEqual([]);
    });
  });

  describe("senza il permesso del link", () => {
    it("una sessione normale non sceglie la password, né dal recupero né dall'invito; il rifiuto resta nel registro una volta", async () => {
      finto.sessione = sessioneDi(UTENTI.impresa, { conPassword: true });
      const prima = (await eventiDellaPersona(UTENTI.impresa, "permesso_negato")).length;
      expect(await scegliPassword(NUOVA)).toEqual(negato(MESSAGGI.link));
      expect(await accettaInvito(NUOVA)).toEqual(negato(MESSAGGI.invito));
      expect(await scegliPassword(NUOVA)).toEqual(negato(MESSAGGI.link));
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      // La sessione resta com'era: è quella di una persona che lavora.
      nessunaUscita();
      // Una riga sola in dieci minuti, per il primo rifiuto: il registro non si cancella.
      const eventi = await eventiDellaPersona(UTENTI.impresa, "permesso_negato");
      expect(eventi).toHaveLength(prima + 1);
      expect(eventi.at(-1)).toEqual({ percorso: "/accesso/nuova-password/scegli", motivo: "senza il permesso del link" });
    });

    it("un permesso di un'altra sessione, di un'altra persona, dell'altro tipo, scaduto o ritoccato non apre niente", async () => {
      finto.sessione = sessioneDi(UTENTI.cliente);
      const buono = await conPermesso("recupero", UTENTI.cliente);
      const [, scadenza = "", firma = ""] = buono.split(".");
      const finti: [string, string][] = [
        ["di un'altra sessione della stessa persona", await conPermesso("recupero", UTENTI.cliente, ALTRA_SESSIONE)],
        ["di un'altra persona", await conPermesso("recupero", UTENTI.cliente2)],
        ["dell'invito", await conPermesso("invito", UTENTI.cliente)],
        ["dell'invito, con la parola cambiata", (await conPermesso("invito", UTENTI.cliente)).replace(/^invito/, "recupero")],
        ["scaduto da un secondo", await conPermesso("recupero", UTENTI.cliente, SESSIONE_DEL_LINK, -1)],
        ["con la scadenza allungata a mano", `recupero.${Number(scadenza) + 3600}.${firma}`],
        ["con la firma ritoccata", `recupero.${scadenza}.${firma.slice(0, -1)}${firma.endsWith("A") ? "B" : "A"}`],
        ["senza firma", `recupero.${scadenza}.`],
      ];
      for (const [caso, valore] of finti) {
        finto.cookie.set(COOKIE_PERMESSO_PASSWORD, valore);
        expect(await scegliPassword(NUOVA), caso).toEqual(negato(MESSAGGI.link));
      }
      // Per l'invito vale lo stesso: il permesso del recupero, anche buono, non lo apre.
      finto.cookie.set(COOKIE_PERMESSO_PASSWORD, buono);
      expect(await accettaInvito(NUOVA)).toEqual(negato(MESSAGGI.invito));
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      // La sessione di un link senza il suo permesso non serve più a niente: ogni rifiuto la chiude
      // (solo qui, non sugli altri dispositivi) e toglie il cookie.
      expect(accesso.esci).toHaveBeenCalledTimes(finti.length + 1);
      expect(accesso.esciOvunque).not.toHaveBeenCalled();
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
    });

    it("la sessione del link con il permesso scaduto, o senza: rifiuto, registro e sessione chiusa", async () => {
      finto.sessione = sessioneDi(UTENTI.direttore);
      const prima = (await eventiDellaPersona(UTENTI.direttore, "permesso_negato")).length;
      await conPermesso("recupero", UTENTI.direttore, SESSIONE_DEL_LINK, -60);
      expect(await scegliPassword(NUOVA)).toEqual(negato(MESSAGGI.link));
      expect(accesso.esci).toHaveBeenCalledTimes(1);
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
      // Senza nessun cookie, dall'invito: lo stesso.
      expect(await accettaInvito(NUOVA)).toEqual(negato(MESSAGGI.invito));
      expect(accesso.esci).toHaveBeenCalledTimes(2);
      expect(accesso.esciOvunque).not.toHaveBeenCalled();
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      const eventi = await eventiDellaPersona(UTENTI.direttore, "permesso_negato");
      expect(eventi).toHaveLength(prima + 1);
      expect(eventi.at(-1)).toEqual({ percorso: "/accesso/nuova-password/scegli", motivo: "senza il permesso del link" });
    });
  });

  describe("dopo il link di recupero", () => {
    it("password cambiata, permesso consumato, fuori da tutti i dispositivi: poi si entra con quella nuova", async () => {
      finto.sessione = sessioneDi(UTENTI.tecnico_b);
      const permesso = await conPermesso("recupero", UTENTI.tecnico_b);
      const prima = (await eventiDellaPersona(UTENTI.tecnico_b, "password_cambiata")).length;
      // Chiusa la sessione, Supabase non la riconosce più.
      accesso.esciOvunque.mockImplementationOnce(async () => void (finto.sessione = null));

      expect(await scegliPassword(NUOVA)).toEqual({ ok: true, destinazione: "/accesso?esito=password-cambiata" });
      // Solo la password nuova: quella attuale la persona non la sa, e Supabase qui non la chiede.
      expect(accesso.cambiaPassword.mock.calls).toEqual([[NUOVA]]);
      expect(accesso.esciOvunque).toHaveBeenCalledTimes(1);
      expect(accesso.cambiaPassword.mock.invocationCallOrder[0]).toBeLessThan(accesso.esciOvunque.mock.invocationCallOrder[0] ?? 0);
      expect(await eventiDellaPersona(UTENTI.tecnico_b, "password_cambiata")).toHaveLength(prima + 1);
      // Il cookie è tolto, con le stesse opzioni con cui era stato scritto.
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
      expect(finto.scritture).toEqual([
        { nome: COOKIE_PERMESSO_PASSWORD, valore: "", opzioni: { httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 0 } },
      ]);

      // Chi avesse copiato il permesso prima non ha più la sessione a cui era legato.
      finto.cookie.set(COOKIE_PERMESSO_PASSWORD, permesso);
      expect(await scegliPassword("un'altra frase lunga e inventata")).toEqual(negato(MESSAGGI.sessione));
      expect(accesso.cambiaPassword).toHaveBeenCalledTimes(1);
    });

    it("se la password non cambia il permesso resta, per riprovare", async () => {
      finto.sessione = sessioneDi(UTENTI.direttore);
      await conPermesso("recupero", UTENTI.direttore);
      accesso.cambiaPassword.mockResolvedValueOnce(false);
      expect(await scegliPassword(NUOVA)).toEqual(negato(MESSAGGI.password));
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(true);
      nessunaUscita();
      expect(await scegliPassword(NUOVA)).toEqual({ ok: true, destinazione: "/accesso?esito=password-cambiata" });
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
    });

    it("chi ha l'app di autenticazione scrive prima il codice; il permesso vale ancora dopo, nella stessa sessione", async () => {
      finto.sessione = sessioneDi(UTENTI.investitore, { mfaAttiva: true });
      await conPermesso("recupero", UTENTI.investitore);
      expect(await scegliPassword(NUOVA)).toEqual({
        ok: true,
        destinazione: "/accesso/verifica?da=%2Faccesso%2Fnuova-password%2Fscegli",
      });
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(true);
      nessunaUscita();
      // Il codice porta la stessa sessione ad aal2: l'id non cambia, e il permesso è legato a quello.
      finto.sessione = { ...finto.sessione, aal: "aal2" };
      expect(await scegliPassword(NUOVA)).toEqual({ ok: true, destinazione: "/accesso?esito=password-cambiata" });
      expect(accesso.cambiaPassword.mock.calls).toEqual([[NUOVA]]);
    });

    it("chi è sospeso o non ha un profilo non sceglie la password nemmeno con il permesso: la sessione si chiude", async () => {
      for (const [numero, persona] of [UTENTI.disattivato, UTENTI.estraneo].entries()) {
        finto.sessione = sessioneDi(persona);
        await conPermesso("recupero", persona);
        expect(await scegliPassword(NUOVA)).toEqual(negato(MESSAGGI.sessione));
        expect(accesso.esci).toHaveBeenCalledTimes(numero + 1);
        expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
      }
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    });
  });

  describe("accettando l'invito", () => {
    const INVITATA = "00000000-0000-4000-8000-0000000000ab";
    const stato = async (email: string) =>
      (
        await pg.query<{ accettato: boolean; utente_id: string | null }>(
          "select accettato_il is not null as accettato, utente_id from public.inviti where email = $1 order by creato_il desc limit 1",
          [email],
        )
      ).rows[0];

    it("il profilo nasce dall'invito, il permesso si consuma, e si entra con email e password", async () => {
      await pg.query("insert into auth.users (id, email) values ($1, 'invitata@esempio.test')", [INVITATA]);
      await pg.query(
        "insert into public.inviti (email, nome, ruolo, lingua, invitato_da) values ('invitata@esempio.test', 'Collaboratrice Inventata', 'collaboratore', 'it', $1)",
        [UTENTI.admin],
      );
      finto.sessione = sessioneDi(INVITATA, { email: "invitata@esempio.test" });
      await conPermesso("invito", INVITATA);

      expect(await accettaInvito(NUOVA)).toEqual({ ok: true, destinazione: "/accesso?esito=invito-accettato" });
      expect(accesso.cambiaPassword.mock.calls).toEqual([[NUOVA]]);
      const { rows } = await pg.query("select nome, ruolo, attivo, invitato_da from public.profili where id = $1", [INVITATA]);
      expect(rows).toEqual([{ nome: "Collaboratrice Inventata", ruolo: "collaboratore", attivo: true, invitato_da: UTENTI.admin }]);
      expect(await stato("invitata@esempio.test")).toEqual({ accettato: true, utente_id: INVITATA });
      expect(await eventiDellaPersona(INVITATA, "invito_accettato")).toHaveLength(1);
      expect(await eventiDellaPersona(INVITATA, "password_cambiata")).toHaveLength(1);
      // Fuori da tutte le sessioni, anche da quella del link: la prima vera nasce dalla password.
      expect(accesso.esciOvunque).toHaveBeenCalledTimes(1);
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
    });

    it("chi ha già un profilo da qui non cambia la password, nemmeno con il permesso dell'invito", async () => {
      // La persona di prima, con un permesso buono riscritto: il profilo ormai c'è.
      finto.sessione = sessioneDi(INVITATA, { email: "invitata@esempio.test" });
      await conPermesso("invito", INVITATA);
      expect(await accettaInvito("un'altra frase lunga e inventata")).toEqual(negato(MESSAGGI.invito));
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);
      // La sessione del link, che qui non ha più niente da fare, si chiude.
      expect(accesso.esci).toHaveBeenCalledTimes(1);
      expect(accesso.esciOvunque).not.toHaveBeenCalled();
      expect((await eventiDellaPersona(INVITATA, "permesso_negato")).at(-1)).toEqual({
        percorso: "/accesso/invito/password",
        motivo: "profilo già esistente",
      });
    });

    it("nemmeno se per la sua email c'è un invito in attesa: l'invito resta dov'è", async () => {
      // Il gestionale non manda inviti a chi ha già un profilo (invitaPersona): qui la riga è messa a mano.
      await pg.query(
        "insert into public.inviti (email, nome, ruolo, lingua, invitato_da) values ('cliente2@esempio.test', 'Cliente Due Esempio', 'amministratore', 'it', $1)",
        [UTENTI.admin],
      );
      finto.sessione = sessioneDi(UTENTI.cliente2, { email: "cliente2@esempio.test" });
      await conPermesso("invito", UTENTI.cliente2);
      expect(await accettaInvito(NUOVA)).toEqual(negato(MESSAGGI.invito));
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      expect(await stato("cliente2@esempio.test")).toEqual({ accettato: false, utente_id: null });
      const { rows } = await pg.query("select ruolo from public.profili where id = $1", [UTENTI.cliente2]);
      expect(rows).toEqual([{ ruolo: "cliente" }]);
    });

    it("senza un invito valido per la sua email la sessione si chiude; se la password non cambia si riprova", async () => {
      finto.sessione = sessioneDi(UTENTI.estraneo, { email: "estraneo@esempio.test" });
      await conPermesso("invito", UTENTI.estraneo);
      expect(await accettaInvito(NUOVA)).toEqual(negato(MESSAGGI.invito));
      expect(accesso.esci).toHaveBeenCalledTimes(1);
      expect(accesso.cambiaPassword).not.toHaveBeenCalled();
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(false);

      // L'invito di prova (nuovo@esempio.test): Supabase rifiuta la password, il permesso resta.
      finto.sessione = sessioneDi("00000000-0000-4000-8000-0000000000aa", { email: "nuovo@esempio.test" });
      await conPermesso("invito", "00000000-0000-4000-8000-0000000000aa");
      accesso.cambiaPassword.mockResolvedValueOnce(false);
      expect(await accettaInvito(NUOVA)).toEqual(negato(MESSAGGI.password));
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(true);
      expect(await stato("nuovo@esempio.test")).toEqual({ accettato: false, utente_id: null });
    });
  });
});

// Il link di un'email apre una sessione che per Supabase vale come le altre. Per il gestionale no:
// si entra con la password, e quella sessione serve a scegliere la password (qui sopra), a scrivere
// il codice prima di sceglierla e a uscire. Prima, a chi non ha un'app di autenticazione, bastava
// la casella di posta per entrare senza cambiare niente, e per attivare un'app propria. Che non dia
// una persona né dati lo prova test/db/sessioni.test.ts; qui i passi dell'accesso.
describe("una sessione nata da un link serve solo a scegliere la password (C38)", () => {
  const daLink = (utenteId: string, altro: Partial<NonNullable<typeof finto.sessione>> = {}) => ({
    utenteId,
    email: nuovaEmail(),
    aal: "aal1" as const,
    sessioneId: SESSIONE_DEL_LINK,
    mfaAttiva: false,
    conPassword: false,
    ...altro,
  });
  const comeSessione = () => ({ ...finto.sessione, accessoIl: adesso() }) as SessioneAccesso;
  const DA_LINK = { motivo: "sessione nata da un link" };

  async function tentativi(email: string): Promise<number> {
    const { rows } = await pg.query<{ quanti: number }>(
      "select count(*)::integer as quanti from public.tentativi_accesso where email_impronta = $1",
      [improntaDi("email", email)],
    );
    return rows[0]?.quanti ?? 0;
  }

  it("non attiva un'app di autenticazione, nemmeno a metà del recupero: a Supabase non si chiede niente", async () => {
    finto.sessione = daLink(UTENTI.investitore2);
    const email = finto.sessione.email;
    const prima = (await eventiDellaPersona(UTENTI.investitore2, "permesso_negato")).length;

    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "sessione" });
    expect(await confermaAttivazione("fattore-di-chi-ha-la-casella-di-posta", CODICE_GIUSTO, "/area")).toEqual(negato(MESSAGGI.sessione));
    // Con il permesso del recupero ancora buono: serve a scegliere la password, non ad altro.
    await conPermesso("recupero", UTENTI.investitore2);
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "sessione" });
    expect(await confermaAttivazione("fattore-di-chi-ha-la-casella-di-posta", CODICE_GIUSTO)).toEqual(negato(MESSAGGI.sessione));

    expect(accesso.iniziaAttivazioneMfa).not.toHaveBeenCalled();
    expect(accesso.confermaAttivazioneMfa).not.toHaveBeenCalled();
    // Nessun codice provato, nessun tentativo contato, e la sessione resta: il recupero può finire.
    expect(await tentativi(email)).toBe(0);
    expect(accesso.esci).not.toHaveBeenCalled();
    expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(true);
    // Nel registro una riga sola in dieci minuti, per il primo rifiuto.
    const eventi = await eventiDellaPersona(UTENTI.investitore2, "permesso_negato");
    expect(eventi).toHaveLength(prima + 1);
    expect(eventi.at(-1)).toEqual({ percorso: "/accesso/mfa", ...DA_LINK });
  });

  it("non cambia la password da Sicurezza, nemmeno con quella attuale giusta", async () => {
    finto.sessione = daLink(UTENTI.tecnico_b);
    const email = finto.sessione.email;
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "una frase nuova e abbastanza lunga")).toEqual(negato(MESSAGGI.sessione));
    expect(accesso.verificaPassword).not.toHaveBeenCalled();
    expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    expect(accesso.esciAltrove).not.toHaveBeenCalled();
    expect(await tentativi(email)).toBe(0);
    expect((await eventiDellaPersona(UTENTI.tecnico_b, "permesso_negato")).at(-1)).toEqual({ percorso: "/sicurezza", ...DA_LINK });
  });

  it("il permesso è della sessione nata dal link: una nata dalla password non lo ha, nemmeno con lo stesso id", async () => {
    finto.sessione = daLink(UTENTI.direttore);
    await conPermesso("recupero", UTENTI.direttore);
    expect(await permessoDaLink(comeSessione(), "recupero")).toBe(true);
    expect((await sessioneDiRecupero())?.utenteId).toBe(UTENTI.direttore);
    finto.sessione = { ...finto.sessione, conPassword: true };
    expect(await permessoDaLink(comeSessione(), "recupero")).toBe(false);
    expect(await sessioneDiRecupero()).toBeNull();
    // Con il permesso dell'invito, o senza sessione, non c'è nessun recupero in corso.
    finto.sessione = daLink(UTENTI.direttore);
    await conPermesso("invito", UTENTI.direttore);
    expect(await sessioneDiRecupero()).toBeNull();
    finto.sessione = null;
    expect(await sessioneDiRecupero()).toBeNull();
  });

  describe("il codice dell'app durante il recupero", () => {
    it("con il permesso: il codice si prova, conta per il blocco, e dopo si torna a scegliere la password", async () => {
      finto.sessione = daLink(UTENTI.investitore, { mfaAttiva: true });
      const email = finto.sessione.email;
      await conPermesso("recupero", UTENTI.investitore);

      expect(await verificaSecondoPasso("000000", "/area")).toEqual(negato(MESSAGGI.codice));
      expect(await eventi("mfa_negata", email)).toBe(1);
      // Qualunque cosa dica «da»: altrove questa sessione non entrerebbe.
      expect(await verificaSecondoPasso(CODICE_GIUSTO, "/area/documenti")).toEqual({ ok: true, destinazione: "/accesso/nuova-password/scegli" });
      expect(await verificaSecondoPasso(CODICE_GIUSTO)).toEqual({ ok: true, destinazione: "/accesso/nuova-password/scegli" });
      expect(accesso.verificaMfa).toHaveBeenCalledTimes(3);
      expect(accesso.esci).not.toHaveBeenCalled();
      expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD)).toBe(true);
    });

    it("chi è entrato con la password, dopo il codice, va dove stava andando", async () => {
      finto.sessione = daLink(UTENTI.investitore, { mfaAttiva: true, conPassword: true, sessioneId: "sessione-prova" });
      expect(await verificaSecondoPasso(CODICE_GIUSTO, "/area/documenti")).toEqual({ ok: true, destinazione: "/area/documenti" });
      expect(await verificaSecondoPasso(CODICE_GIUSTO)).toEqual({ ok: true, destinazione: "/area" });
    });

    it("senza permesso, scaduto o dell'invito: il codice non si prova nemmeno, e la sessione si chiude", async () => {
      const casi: [string, () => Promise<unknown>][] = [
        ["senza nessun cookie", async () => {}],
        ["scaduto da un minuto", () => conPermesso("recupero", UTENTI.socio, SESSIONE_DEL_LINK, -60)],
        ["dell'invito", () => conPermesso("invito", UTENTI.socio)],
        ["di un'altra sessione", () => conPermesso("recupero", UTENTI.socio, ALTRA_SESSIONE)],
      ];
      finto.sessione = daLink(UTENTI.socio, { mfaAttiva: true });
      const email = finto.sessione.email;
      const prima = (await eventiDellaPersona(UTENTI.socio, "permesso_negato")).length;
      for (const [numero, [caso, prepara]] of casi.entries()) {
        await prepara();
        expect(await verificaSecondoPasso(CODICE_GIUSTO, "/operazioni"), caso).toEqual(negato(MESSAGGI.link));
        expect(accesso.esci, caso).toHaveBeenCalledTimes(numero + 1);
        expect(finto.cookie.has(COOKIE_PERMESSO_PASSWORD), caso).toBe(false);
      }
      expect(accesso.verificaMfa).not.toHaveBeenCalled();
      expect(await tentativi(email)).toBe(0);
      const negati = await eventiDellaPersona(UTENTI.socio, "permesso_negato");
      expect(negati).toHaveLength(prima + 1);
      expect(negati.at(-1)).toEqual({ percorso: "/accesso/verifica", ...DA_LINK });
    });
  });

  it("uscire sì: da questo dispositivo e da tutti, con la riga nel registro", async () => {
    finto.sessione = daLink(UTENTI.cliente);
    const prima = (await eventiDellaPersona(UTENTI.cliente, "uscita")).length + (await eventiDellaPersona(UTENTI.cliente, "uscita_ovunque")).length;
    await esci();
    await esciOvunque();
    expect(accesso.esci).toHaveBeenCalledTimes(1);
    expect(accesso.esciOvunque).toHaveBeenCalledTimes(1);
    expect((await eventiDellaPersona(UTENTI.cliente, "uscita")).length + (await eventiDellaPersona(UTENTI.cliente, "uscita_ovunque")).length).toBe(prima + 2);
  });
});

// Con la sola password si è a metà dell'accesso. Se da lì si potesse attivare un'altra app di
// autenticazione, chi ha rubato una password aggiungerebbe la sua e avrebbe anche il codice: la
// seconda verifica non servirebbe più. La pagina manda già altrove chi ha l'app attiva; qui si
// prova che i passi rifiutano anche a chi chiama l'azione senza passare dalla pagina.
describe("chi ha già un'app di autenticazione non ne attiva un'altra", () => {
  /** Quante righe del registro parlano di questa persona per questi eventi. */
  async function eventiDi(utenteId: string, nomi: string[]): Promise<number> {
    const { rows } = await pg.query<{ quanti: number }>(
      "select count(*)::integer as quanti from public.registro where utente_id = $1 and evento = any($2::text[])",
      [utenteId, nomi],
    );
    return rows[0]?.quanti ?? 0;
  }

  it("con la sola password l'attivazione non parte: a Supabase non si chiede nessun segreto", async () => {
    finto.sessione = { utenteId: UTENTI.investitore, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true, conPassword: true };
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "attiva" });
    // Nemmeno dopo il codice: l'app si cambia facendola azzerare dall'amministratore (D-025).
    finto.sessione = { ...finto.sessione, aal: "aal2" };
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "attiva" });
    expect(accesso.iniziaAttivazioneMfa).not.toHaveBeenCalled();
  });

  it("senza sessione non parte; chi non ha ancora un'app riceve il segreto da mettere nel telefono", async () => {
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "sessione" });
    expect(accesso.iniziaAttivazioneMfa).not.toHaveBeenCalled();
    finto.sessione = { utenteId: UTENTI.investitore2, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false, conPassword: true };
    expect(await iniziaAttivazione()).toEqual({
      ok: true,
      attivazione: { fattoreId: "fattore-nuovo", segreto: "SEGRETOFINTO", indirizzo: "otpauth://totp/Prova?secret=SEGRETOFINTO" },
    });
    expect(accesso.iniziaAttivazioneMfa).toHaveBeenCalledTimes(1);
  });

  it("la conferma non prova il codice e non scrive niente: manda alla pagina, che porta alla seconda verifica", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.investitore, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true, conPassword: true };
    const prima = await eventiDi(UTENTI.investitore, ["mfa_attivata", "mfa_negata"]);
    // Anche con il codice giusto di un'app appena aggiunta per altre vie: qui non si conferma niente.
    expect(await confermaAttivazione("fattore-di-chi-ha-solo-la-password", CODICE_GIUSTO, "/area")).toEqual({
      ok: true,
      destinazione: "/accesso/mfa?da=%2Farea",
    });
    expect(await confermaAttivazione("fattore-di-chi-ha-solo-la-password", "000000")).toEqual({ ok: true, destinazione: "/accesso/mfa" });
    expect(accesso.confermaAttivazioneMfa).not.toHaveBeenCalled();
    expect(await eventiDi(UTENTI.investitore, ["mfa_attivata", "mfa_negata"])).toBe(prima);
    // Nessun tentativo contato: il conto dei codici resta per la seconda verifica vera.
    const { rows } = await pg.query<{ quanti: number }>(
      "select count(*)::integer as quanti from public.tentativi_accesso where email_impronta = $1",
      [improntaDi("email", email)],
    );
    expect(rows[0]?.quanti).toBe(0);
  });
});

// Prima del codice la sessione si legge chiedendo a Supabase se la persona ha un'app (C23): se
// Supabase non risponde, la lettura lancia. Uscire deve riuscire lo stesso (telefono perso,
// computer condiviso): si esce senza l'evento nel registro, perché non si sa chi sta uscendo.
describe("uscire riesce anche se Supabase non risponde", () => {
  async function uscite(utenteId: string, evento: "uscita" | "uscita_ovunque"): Promise<number> {
    const { rows } = await pg.query<{ quanti: number }>(
      "select count(*)::integer as quanti from public.registro where utente_id = $1 and evento = $2",
      [utenteId, evento],
    );
    return rows[0]?.quanti ?? 0;
  }

  it("quando Supabase risponde, l'uscita resta nel registro con la persona", async () => {
    finto.sessione = { utenteId: UTENTI.cliente2, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false, conPassword: true };
    const prima = { una: await uscite(UTENTI.cliente2, "uscita"), ovunque: await uscite(UTENTI.cliente2, "uscita_ovunque") };
    await esci();
    await esciOvunque();
    expect(await uscite(UTENTI.cliente2, "uscita")).toBe(prima.una + 1);
    expect(await uscite(UTENTI.cliente2, "uscita_ovunque")).toBe(prima.ovunque + 1);
    expect(accesso.esci).toHaveBeenCalledTimes(1);
    expect(accesso.esciOvunque).toHaveBeenCalledTimes(1);
  });

  it("con un guasto di Supabase si esce lo stesso, da questo dispositivo e da tutti", async () => {
    accesso.leggiSessione.mockRejectedValueOnce(new GuastoSupabase("lettura della seconda verifica", 503));
    await expect(esci()).resolves.toBeUndefined();
    expect(accesso.esci).toHaveBeenCalledTimes(1);
    accesso.leggiSessione.mockRejectedValueOnce(new GuastoSupabase("lettura della seconda verifica", undefined));
    await expect(esciOvunque()).resolves.toBeUndefined();
    expect(accesso.esciOvunque).toHaveBeenCalledTimes(1);
  });

  it("un errore che non è un guasto di Supabase non si nasconde", async () => {
    accesso.leggiSessione.mockRejectedValueOnce(new Error("errore inventato"));
    await expect(esci()).rejects.toThrow("errore inventato");
    expect(accesso.esci).not.toHaveBeenCalled();
  });
});
