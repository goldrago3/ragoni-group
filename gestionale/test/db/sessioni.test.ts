// La scadenza delle sessioni ricontrollata dal server (utenteCorrente in src/server/contesto.ts):
// anche nelle richieste che il proxy lascia passare senza guardarle (il prefetch dei collegamenti)
// una sessione ferma da un'ora o aperta da 12 non legge il profilo né altro. Finti la sessione di
// Supabase e i cookie della richiesta; profili e policy sono quelli veri del database di prova.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { adesso, COOKIE_ATTIVITA, valoreCookieAttivita } from "@/server/auth/scadenza";
import { utenteCorrente } from "@/server/contesto";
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
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => (finto.cookie.has(nome) ? { name: nome, value: finto.cookie.get(nome) } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/server/auth/index", () => ({ servizioAccesso: () => ({ leggiSessione: async () => finto.sessione }) }));

const SESSIONE = "5b0e8f3e-1111-4222-8333-444444444444";
const ALTRA = "5b0e8f3e-9999-4222-8333-444444444444";
const MINUTO = 60;

/** La sessione del socio di prova, entrato `accessoMinutiFa` minuti fa (null = non si sa). */
function sessione(accessoMinutiFa: number | null): void {
  finto.sessione = {
    utenteId: UTENTI.socio,
    email: "socio@esempio.test",
    aal: "aal2",
    sessioneId: SESSIONE,
    mfaAttiva: true,
    accessoIl: accessoMinutiFa === null ? null : adesso() - accessoMinutiFa * MINUTO,
  };
}

async function attivita(minutiFa: number, sessioneId = SESSIONE): Promise<void> {
  finto.cookie.set(COOKIE_ATTIVITA, await valoreCookieAttivita(SEGRETO, sessioneId, adesso() - minutiFa * MINUTO));
}

beforeAll(async () => {
  await preparaModuli();
});
afterAll(chiudiModuli);

beforeEach(() => {
  finto.sessione = null;
  finto.cookie.clear();
});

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
