// La scadenza delle sessioni ricontrollata dal server (utenteCorrente in src/server/contesto.ts):
// anche nelle richieste che il proxy lascia passare senza guardarle (il prefetch dei collegamenti)
// una sessione ferma da un'ora o aperta da 12 non legge il profilo né altro. E chi chiede una pagina
// del ruolo sbagliato resta nel registro (richiediUtente). Finti la sessione di Supabase, i cookie e
// le intestazioni della richiesta; profili, policy e registro sono quelli veri del database di prova.
//
// Poi la seconda verifica (migrazione 0048; SICUREZZA.md, lacuna C23): la persona che il
// server costruisce dalla sessione dice al database anche se ha un'app di autenticazione. Con la
// sola password, chi ce l'ha non legge niente di suo finché non scrive il codice.
//
// In fondo, le sessioni nate da un link dell'email (SICUREZZA.md, lacuna C38): nel gestionale si
// entra con la password. La sessione di un invito, di un recupero o di un link magico non dà una
// persona, quindi né pagine né dati, e il tentativo resta nel registro.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adesso, COOKIE_ATTIVITA, valoreCookieAttivita } from "@/server/auth/scadenza";
import { comeUtente, percorsoPerRegistro, richiediAdmin, richiediInterno, richiediUtente, utenteCorrente } from "@/server/contesto";
import { sql } from "@/server/db";
import { POSIZIONI, UTENTI } from "./aiuto";
import { chiudiModuli, preparaModuli } from "./moduli/aiuto-moduli";

const { SEGRETO, finto } = vi.hoisted(() => {
  // Prima di qualunque lettura dell'ambiente (ambiente() la fa una volta sola).
  process.env.GESTIONALE_SEGRETO = "segreto-di-prova-inventato-lungo-almeno-32";
  return {
    SEGRETO: "segreto-di-prova-inventato-lungo-almeno-32",
    finto: {
      sessione: null as null | Record<string, unknown>,
      cookie: new Map<string, string>(),
      /** Il percorso che il proxy scrive in x-percorso. */
      percorso: null as string | null,
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => (finto.cookie.has(nome) ? { name: nome, value: finto.cookie.get(nome) } : undefined),
  }),
  headers: async () => new Headers(finto.percorso ? { "x-percorso": finto.percorso } : {}),
}));
vi.mock("@/server/auth/index", () => ({ servizioAccesso: () => ({ leggiSessione: async () => finto.sessione }) }));

const SESSIONE = "5b0e8f3e-1111-4222-8333-444444444444";
const ALTRA = "5b0e8f3e-9999-4222-8333-444444444444";
const MINUTO = 60;

/** La sessione di una persona di prova (il socio), entrata `accessoMinutiFa` minuti fa (null = non si sa). */
function sessione(accessoMinutiFa: number | null, chi: "socio" | "admin" | "investitore" = "socio"): void {
  finto.sessione = {
    utenteId: UTENTI[chi],
    email: `${chi}@esempio.test`,
    aal: "aal2",
    sessioneId: SESSIONE,
    mfaAttiva: true,
    accessoIl: accessoMinutiFa === null ? null : adesso() - accessoMinutiFa * MINUTO,
    conPassword: true,
  };
}

async function attivita(minutiFa: number, sessioneId = SESSIONE): Promise<void> {
  finto.cookie.set(COOKIE_ATTIVITA, await valoreCookieAttivita(SEGRETO, sessioneId, adesso() - minutiFa * MINUTO));
}

let pg: PGlite;

beforeAll(async () => {
  ({ pg } = await preparaModuli());
});
afterAll(chiudiModuli);

beforeEach(() => {
  finto.sessione = null;
  finto.cookie.clear();
  finto.percorso = null;
});

async function permessiNegati(): Promise<{ utente_id: string; dopo: unknown }[]> {
  const { rows } = await pg.query<{ utente_id: string; dopo: unknown }>(
    "select utente_id, dopo from public.registro where evento = 'permesso_negato' order by id",
  );
  return rows;
}

/** Il rimando di next/navigation: un errore con il digest «NEXT_REDIRECT;tipo;destinazione;...». */
async function rimandoDi(promessa: Promise<unknown>): Promise<string> {
  const errore: unknown = await promessa.then(
    () => null,
    (e: unknown) => e,
  );
  const digest = String((errore as { digest?: unknown } | null)?.digest ?? "");
  expect(digest).toMatch(/^NEXT_REDIRECT;/);
  return digest.split(";")[2] ?? "";
}

describe("utenteCorrente e la scadenza delle sessioni", () => {
  it("sessione attiva: la persona c'è", async () => {
    sessione(3 * 60);
    await attivita(2);
    expect((await utenteCorrente())?.id).toBe(UTENTI.socio);
  });

  it("appena entrati, senza ancora il cookie dell'attività: la persona c'è", async () => {
    sessione(1);
    expect((await utenteCorrente())?.id).toBe(UTENTI.socio);
  });

  it("dopo 60 minuti senza attività: nessuno", async () => {
    sessione(3 * 60);
    await attivita(61);
    expect(await utenteCorrente()).toBeNull();
  });

  it("12 ore dopo l'accesso: nessuno, anche con attività di un attimo fa", async () => {
    sessione(12 * 60 + 1);
    await attivita(0);
    expect(await utenteCorrente()).toBeNull();
  });

  it("il cookie dell'attività di un'altra sessione non conta", async () => {
    sessione(90);
    await attivita(1, ALTRA);
    expect(await utenteCorrente()).toBeNull();
  });

  it("una sessione che non dice quando è cominciata: nessuno", async () => {
    sessione(null);
    await attivita(1);
    expect(await utenteCorrente()).toBeNull();
  });
});

describe("pagina del ruolo sbagliato", () => {
  it("si torna alla propria pagina e resta nel registro con il percorso, una volta ogni 10 minuti per persona", async () => {
    sessione(5);
    await attivita(1);
    finto.percorso = "/impostazioni/chiavi";
    const prima = (await permessiNegati()).length;

    expect(await rimandoDi(richiediAdmin())).toBe("/");
    expect((await permessiNegati()).slice(prima)).toEqual([
      { utente_id: UTENTI.socio, dopo: { percorso: "/impostazioni/chiavi", ruolo: "socio" } },
    ]);
    // Ricaricata la pagina: di nuovo fuori, ma il registro non si riempie.
    expect(await rimandoDi(richiediAdmin())).toBe("/");
    expect(await permessiNegati()).toHaveLength(prima + 1);
  });

  it("nel registro il percorso senza la query: ricerche e filtri possono contenere nomi", async () => {
    sessione(5, "investitore");
    await attivita(1);
    finto.percorso = "/rubrica?cerca=Mario%20Inventato&ruolo=investitore#scheda";
    const prima = (await permessiNegati()).length;
    await rimandoDi(richiediInterno());
    expect((await permessiNegati()).slice(prima)).toEqual([
      { utente_id: UTENTI.investitore, dopo: { percorso: "/rubrica", ruolo: "investitore" } },
    ]);
  });

  it("percorsoPerRegistro: via query e frammento, al massimo 200 caratteri, null se vuoto", () => {
    expect(percorsoPerRegistro("/impostazioni/chiavi?da=%2Fimmobili")).toBe("/impostazioni/chiavi");
    expect(percorsoPerRegistro("/fatture#elenco")).toBe("/fatture");
    expect(percorsoPerRegistro(`/${"a".repeat(300)}?x=1`)).toHaveLength(200);
    expect(percorsoPerRegistro("?solo=query")).toBeNull();
    expect(percorsoPerRegistro(undefined)).toBeNull();
  });

  it("l'amministratore con la seconda verifica passa, e niente nel registro", async () => {
    sessione(5, "admin");
    await attivita(1);
    finto.percorso = "/impostazioni/chiavi";
    const prima = (await permessiNegati()).length;
    expect((await richiediAdmin()).id).toBe(UTENTI.admin);
    expect(await permessiNegati()).toHaveLength(prima);
  });
});

describe("con la sola password, chi ha un'app di autenticazione non legge niente di suo", () => {
  /** La sessione di una persona di prova, entrata un minuto fa: prima o dopo il codice, con o senza app. */
  function entrata(chi: "investitore" | "investitore2", aal: "aal1" | "aal2", mfaAttiva: boolean): void {
    finto.sessione = {
      utenteId: UTENTI[chi],
      email: `${chi}@esempio.test`,
      aal,
      sessioneId: SESSIONE,
      mfaAttiva,
      accessoIl: adesso() - MINUTO,
      conPassword: true,
    };
  }

  async function letture(): Promise<{ posizioni: string[]; operazioni: number }> {
    const utente = await utenteCorrente();
    if (!utente) throw new Error("Manca la persona della sessione.");
    const posizioni = await comeUtente(utente, (tx) => tx.righe<{ id: string }>(sql`select id from public.posizioni order by id`));
    const operazioni = await comeUtente(utente, (tx) => tx.righe(sql`select * from public.area_mie_operazioni()`));
    return { posizioni: posizioni.map((riga) => riga.id), operazioni: operazioni.length };
  }

  it("prima del codice: il profilo sì (serve a mandarlo a scriverlo), posizioni e operazioni no", async () => {
    entrata("investitore", "aal1", true);
    const utente = await utenteCorrente();
    expect(utente).toMatchObject({ id: UTENTI.investitore, ruolo: "investitore", aal: "aal1", mfaAttiva: true });
    expect(utente?.identita).toMatchObject({ aal: "aal1", mfaAttiva: true, canale: "web" });
    expect(await letture()).toEqual({ posizioni: [], operazioni: 0 });
    // Le pagine e le azioni non arrivano nemmeno a chiedere: prima il codice, poi si torna qui.
    finto.percorso = "/area";
    expect(await rimandoDi(richiediUtente())).toBe("/accesso/verifica?da=%2Farea");
  });

  it("dopo il codice legge le sue", async () => {
    entrata("investitore", "aal2", true);
    expect(await letture()).toEqual({ posizioni: [POSIZIONI.investitoreO1], operazioni: 1 });
    expect((await richiediUtente()).id).toBe(UTENTI.investitore);
  });

  it("chi non ha un'app lavora con la sola password, come prima", async () => {
    entrata("investitore2", "aal1", false);
    expect((await utenteCorrente())?.identita).toMatchObject({ aal: "aal1", mfaAttiva: false });
    const viste = await letture();
    expect(viste.posizioni).toEqual([POSIZIONI.investitore2O2]);
    expect(viste.operazioni).toBeGreaterThan(0);
    expect((await richiediUtente()).id).toBe(UTENTI.investitore2);
  });
});

describe("una sessione nata da un link dell'email non entra nel gestionale (C38)", () => {
  /** La sessione che un link apre: per Supabase vale come le altre, ma nel token manca il metodo «password». */
  function daLink(chi: "investitore" | "investitore2" | "socio", aal: "aal1" | "aal2", mfaAttiva: boolean): void {
    finto.sessione = {
      utenteId: UTENTI[chi],
      email: `${chi}@esempio.test`,
      aal,
      sessioneId: SESSIONE,
      mfaAttiva,
      accessoIl: adesso() - MINUTO,
      conPassword: false,
    };
  }

  it("chi non ha un'app: con la password c'è, con il link no, nemmeno un attimo dopo l'apertura", async () => {
    daLink("investitore2", "aal1", false);
    await attivita(0);
    expect(await utenteCorrente()).toBeNull();
    // La stessa persona, la stessa sessione, ma nata dal modulo d'accesso.
    finto.sessione = { ...finto.sessione, conPassword: true };
    expect((await utenteCorrente())?.id).toBe(UTENTI.investitore2);
  });

  it("nemmeno dopo il codice: link e app di autenticazione non fanno una password", async () => {
    daLink("socio", "aal2", true);
    expect(await utenteCorrente()).toBeNull();
    daLink("investitore", "aal2", true);
    expect(await utenteCorrente()).toBeNull();
  });

  it("una sessione che non dice com'è nata vale come una nata da un link", async () => {
    daLink("investitore2", "aal1", false);
    const senza: Record<string, unknown> = { ...finto.sessione };
    delete senza.conPassword;
    finto.sessione = senza;
    expect(await utenteCorrente()).toBeNull();
  });

  it("pagine e azioni mandano all'accesso, e il tentativo resta nel registro una volta ogni 10 minuti per persona", async () => {
    daLink("investitore2", "aal1", false);
    finto.percorso = "/area/documenti?cerca=Mario%20Inventato";
    const prima = (await permessiNegati()).length;

    expect(await rimandoDi(richiediUtente())).toBe("/accesso?da=%2Farea%2Fdocumenti%3Fcerca%3DMario%2520Inventato");
    // Nel registro il percorso senza la query, la persona e il motivo.
    expect((await permessiNegati()).slice(prima)).toEqual([
      { utente_id: UTENTI.investitore2, dopo: { percorso: "/area/documenti", motivo: "sessione nata da un link" } },
    ]);
    // Le altre pagine della stessa persona, subito dopo: fuori lo stesso, ma il registro non si riempie.
    finto.percorso = "/area";
    expect(await rimandoDi(richiediUtente({ ruoli: ["investitore", "cliente"] }))).toBe("/accesso?da=%2Farea");
    expect(await rimandoDi(richiediInterno("/cantieri"))).toBe("/accesso?da=%2Fcantieri");
    expect(await permessiNegati()).toHaveLength(prima + 1);
  });

  it("un'altra persona ha il suo conto: anche il suo tentativo resta nel registro", async () => {
    daLink("socio", "aal2", true);
    finto.percorso = "/operazioni";
    const prima = (await permessiNegati()).length;
    expect(await rimandoDi(richiediInterno())).toBe("/accesso?da=%2Foperazioni");
    expect((await permessiNegati()).slice(prima)).toEqual([
      { utente_id: UTENTI.socio, dopo: { percorso: "/operazioni", motivo: "sessione nata da un link" } },
    ]);
  });

  it("senza sessione, o con una scaduta, si va all'accesso senza righe nel registro", async () => {
    const prima = (await permessiNegati()).length;
    finto.percorso = "/operazioni";
    expect(await rimandoDi(richiediInterno())).toBe("/accesso?da=%2Foperazioni");
    sessione(12 * 60 + 1);
    expect(await rimandoDi(richiediInterno())).toBe("/accesso?da=%2Foperazioni");
    expect(await permessiNegati()).toHaveLength(prima);
  });
});
