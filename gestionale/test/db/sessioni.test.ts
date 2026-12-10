// La scadenza delle sessioni ricontrollata dal server (utenteCorrente in src/server/contesto.ts):
// anche nelle richieste che il proxy lascia passare senza guardarle (il prefetch dei collegamenti)
// una sessione ferma da un'ora o aperta da 12 non legge il profilo né altro. E chi chiede una pagina
// del ruolo sbagliato resta nel registro (richiediUtente). Finti la sessione di Supabase, i cookie e
// le intestazioni della richiesta; profili, policy e registro sono quelli veri del database di prova.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adesso, COOKIE_ATTIVITA, valoreCookieAttivita } from "@/server/auth/scadenza";
import { percorsoPerRegistro, richiediAdmin, richiediInterno, utenteCorrente } from "@/server/contesto";
import { UTENTI } from "./aiuto";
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
