// Il blocco dopo i tentativi falliti (src/server/auth/accesso.ts, ASVS V6.3.1) sul database di
// prova: per email, per indirizzo IP, con le richieste in parallelo (e il lucchetto che le mette in
// fila su Postgres vero), e le regole delle password nuove con il nome scritto nel profilo o
// nell'invito. Finti solo Supabase Auth e le intestazioni della richiesta: conti, lucchetti,
// registro e policy sono quelli veri.
//
// In fondo: chi ha già un'app di autenticazione non ne aggiunge un'altra con la sola password
// (SICUREZZA.md, lacuna C23), e uscire riesce anche quando Supabase non risponde.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accediConPassword,
  accettaInvito,
  cambiaPasswordDaDentro,
  chiediRecupero,
  confermaAttivazione,
  esci,
  esciOvunque,
  improntaDi,
  iniziaAttivazione,
  MESSAGGI,
  scegliPassword,
  verificaSecondoPasso,
} from "@/server/auth/accesso";
import { GuastoSupabase } from "@/server/auth/supabase";
import { compila, type Frammento } from "@/server/db/sql";
import type { Database, Riga } from "@/server/db/tipi";
import { UTENTI } from "./aiuto";
import { chiudiModuli, preparaModuli } from "./moduli/aiuto-moduli";

// Le costanti e lo stato della richiesta finta (indirizzo IP, sessione aperta dopo la password,
// persona che entra con la password giusta) stanno in vi.hoisted: i finti qui sotto li usano.
const { PASSWORD_GIUSTA, CODICE_GIUSTO, finto } = vi.hoisted(() => ({
  PASSWORD_GIUSTA: "una frase giusta, lunga e inventata",
  CODICE_GIUSTO: "123456",
  finto: {
    ip: "",
    utenteAccesso: "",
    sessione: null as null | { utenteId: string; email: string; aal: "aal1" | "aal2"; sessioneId: string; mfaAttiva: boolean },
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
    cambiaPassword: vi.fn(async () => true),
    recuperaPassword: vi.fn(async () => (await rete(), {})),
    esci: vi.fn(async () => {}),
    esciOvunque: vi.fn(async () => {}),
    esciAltrove: vi.fn(async () => {}),
  };
});

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": finto.ip }) }));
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

beforeAll(async () => {
  vi.stubEnv("GESTIONALE_SEGRETO", "segreto-delle-prove-del-blocco-dopo-i-tentativi");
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
    finto.sessione = { utenteId: UTENTI.socio, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true };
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
    finto.sessione = { utenteId: UTENTI.socio, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true };
    expect(await verificaSecondoPasso(CODICE_GIUSTO)).toEqual(negato(MESSAGGI.troppi));
    expect(accesso.verificaMfa).not.toHaveBeenCalled();
    expect(accesso.esci).toHaveBeenCalledTimes(1);
  });
});

describe("blocco del codice a tempo", () => {
  it("il codice ha il suo conto, separato da quello della password", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.socio, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true };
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
    finto.sessione = { utenteId: UTENTI.socio, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false };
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
    finto.sessione = { utenteId: UTENTI.tecnico, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false };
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
    finto.sessione = { utenteId: UTENTI.tecnico, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false };
    const nome = negato("La password non può contenere il tuo nome o il tuo cognome.");
    // Il profilo di prova si chiama «Geometra Finto».
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "il geometra va in montagna")).toEqual(nome);
    expect(await scegliPassword("il GEOMETRA va in montagna")).toEqual(nome);
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "Qwerty123456")).toEqual(
      negato("Questa password è tra le più usate al mondo e si indovina in pochi tentativi: scegline un'altra."),
    );
    expect(await scegliPassword("gestionale di casa nostra")).toEqual(
      negato("La password non può contenere il nome dell'azienda o del gestionale (ragoni, renovation, gestionale)."),
    );
    expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    expect(await cambiaPasswordDaDentro(PASSWORD_GIUSTA, "una frase nuova e abbastanza lunga")).toEqual({
      ok: true,
      destinazione: "/sicurezza?esito=password",
    });
    expect(accesso.cambiaPassword).toHaveBeenCalledTimes(1);
  });

  it("accettando l'invito: niente nome scritto dall'amministratore nell'invito", async () => {
    // L'invito di prova è per nuovo@esempio.test, a nome «Persona Invitata Esempio»; il profilo non c'è ancora.
    finto.sessione = {
      utenteId: "00000000-0000-4000-8000-0000000000aa",
      email: "nuovo@esempio.test",
      aal: "aal1",
      sessioneId: "sessione-invito",
      mfaAttiva: false,
    };
    expect(await accettaInvito("ospite invitata alla festa del mare")).toEqual(
      negato("La password non può contenere il tuo nome o il tuo cognome."),
    );
    expect(accesso.cambiaPassword).not.toHaveBeenCalled();
    expect(accesso.esci).not.toHaveBeenCalled();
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
    finto.sessione = { utenteId: UTENTI.investitore, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true };
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "attiva" });
    // Nemmeno dopo il codice: l'app si cambia facendola azzerare dall'amministratore (D-025).
    finto.sessione = { ...finto.sessione, aal: "aal2" };
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "attiva" });
    expect(accesso.iniziaAttivazioneMfa).not.toHaveBeenCalled();
  });

  it("senza sessione non parte; chi non ha ancora un'app riceve il segreto da mettere nel telefono", async () => {
    expect(await iniziaAttivazione()).toEqual({ ok: false, motivo: "sessione" });
    expect(accesso.iniziaAttivazioneMfa).not.toHaveBeenCalled();
    finto.sessione = { utenteId: UTENTI.investitore2, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false };
    expect(await iniziaAttivazione()).toEqual({
      ok: true,
      attivazione: { fattoreId: "fattore-nuovo", segreto: "SEGRETOFINTO", indirizzo: "otpauth://totp/Prova?secret=SEGRETOFINTO" },
    });
    expect(accesso.iniziaAttivazioneMfa).toHaveBeenCalledTimes(1);
  });

  it("la conferma non prova il codice e non scrive niente: manda alla pagina, che porta alla seconda verifica", async () => {
    const email = nuovaEmail();
    finto.sessione = { utenteId: UTENTI.investitore, email, aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: true };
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
    finto.sessione = { utenteId: UTENTI.cliente2, email: nuovaEmail(), aal: "aal1", sessioneId: "sessione-prova", mfaAttiva: false };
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
