// L'adattatore di Supabase Auth (src/server/auth/supabase.ts) con un client finto che risponde come
// supabase-js: i guasti (rete, 5xx, limite di frequenza, risposta illeggibile) arrivano come
// { error }, non come eccezioni, proprio come una password sbagliata. L'adattatore li deve lanciare:
// prova() in src/server/auth/accesso.ts toglie allora il tentativo prenotato (test/db/accesso.test.ts),
// e un disservizio non blocca nessuno. Password e codici sbagliati restano un «no» senza eccezioni.
import { AuthApiError, AuthRetryableFetchError, AuthUnknownError, type AuthError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessoSupabase, eGuasto, GuastoSupabase } from "./supabase";

const client = vi.hoisted(() => {
  // Prima di qualunque lettura dell'ambiente (ambiente() la fa una volta sola).
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://progetto-finto.supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "chiave-pubblica-finta";
  return {
    auth: {
      signInWithPassword: vi.fn(),
      signOut: vi.fn(async () => ({ error: null })),
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { nextLevel: "aal1" }, error: null })),
        listFactors: vi.fn(),
        challengeAndVerify: vi.fn(),
      },
    },
  };
});

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => client }));
// Le classi d'errore sono quelle vere di supabase-js: solo il client è finto.
vi.mock("@supabase/supabase-js", async (originale) => ({
  ...(await originale<typeof import("@supabase/supabase-js")>()),
  createClient: () => client,
}));

const GUASTI: [string, () => AuthError][] = [
  ["rete (fetch fallita)", () => new AuthRetryableFetchError("fetch failed", 0)],
  ["Supabase fermo (503)", () => new AuthRetryableFetchError("Service Unavailable", 503)],
  ["errore interno (500)", () => new AuthApiError("Internal Server Error", 500, "unexpected_failure")],
  ["risposta illeggibile", () => new AuthUnknownError("Unexpected token <", null)],
  ["limite di frequenza di Supabase (429)", () => new AuthApiError("Request rate limit reached", 429, "over_request_rate_limit")],
];
const PASSWORD_SBAGLIATA = () => new AuthApiError("Invalid login credentials", 400, "invalid_credentials");
const CODICE_SBAGLIATO = () => new AuthApiError("Invalid TOTP code entered", 422, "mfa_verification_failed");
const senzaUtente = (error: AuthError) => ({ data: { user: null, session: null }, error });
const FATTORE = { id: "fattore-finto", status: "verified", factor_type: "totp" };

beforeEach(() => {
  vi.clearAllMocks();
  client.auth.mfa.listFactors.mockResolvedValue({ data: { all: [FATTORE], totp: [FATTORE], phone: [] }, error: null });
});

describe("che cosa è un guasto", () => {
  it("rete, 5xx, 429 e risposte illeggibili sì; credenziali e codice sbagliati no", () => {
    for (const [nome, errore] of GUASTI) expect(eGuasto(errore()), nome).toBe(true);
    expect(eGuasto(PASSWORD_SBAGLIATA())).toBe(false);
    expect(eGuasto(CODICE_SBAGLIATO())).toBe(false);
  });
});

describe("password all'accesso", () => {
  it.each(GUASTI)("%s: si lancia, non è una password sbagliata", async (_nome, errore) => {
    client.auth.signInWithPassword.mockResolvedValue(senzaUtente(errore()));
    await expect(accessoSupabase().accedi("persona@esempio.test", "qualunque")).rejects.toBeInstanceOf(GuastoSupabase);
  });

  it("password sbagliata: un no, senza eccezioni; giusta: la persona", async () => {
    client.auth.signInWithPassword.mockResolvedValue(senzaUtente(PASSWORD_SBAGLIATA()));
    expect(await accessoSupabase().accedi("persona@esempio.test", "sbagliata")).toEqual({ ok: false });
    client.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "utente-finto" }, session: {} }, error: null });
    expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual({ ok: true, utenteId: "utente-finto", serveMfa: false });
  });
});

describe("codice della seconda verifica", () => {
  it.each(GUASTI)("%s mentre si prova il codice: si lancia", async (_nome, errore) => {
    client.auth.mfa.challengeAndVerify.mockResolvedValue({ data: null, error: errore() });
    await expect(accessoSupabase().verificaMfa("123456")).rejects.toBeInstanceOf(GuastoSupabase);
    await expect(accessoSupabase().confermaAttivazioneMfa("fattore-finto", "123456")).rejects.toBeInstanceOf(GuastoSupabase);
  });

  it("senza l'elenco dei fattori il codice non si è provato: un guasto, non un codice sbagliato", async () => {
    client.auth.mfa.listFactors.mockResolvedValue({ data: null, error: new AuthRetryableFetchError("fetch failed", 0) });
    await expect(accessoSupabase().verificaMfa("123456")).rejects.toBeInstanceOf(GuastoSupabase);
    expect(client.auth.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("codice sbagliato: false; giusto: true", async () => {
    client.auth.mfa.challengeAndVerify.mockResolvedValue({ data: null, error: CODICE_SBAGLIATO() });
    expect(await accessoSupabase().verificaMfa("000000")).toBe(false);
    expect(await accessoSupabase().confermaAttivazioneMfa("fattore-finto", "000000")).toBe(false);
    client.auth.mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
    expect(await accessoSupabase().verificaMfa("123456")).toBe(true);
  });
});

describe("password attuale (cambio da Sicurezza)", () => {
  it("un guasto si lancia; la password sbagliata è un false; la giusta chiude subito la sessione di prova", async () => {
    client.auth.signInWithPassword.mockResolvedValue(senzaUtente(new AuthRetryableFetchError("Bad Gateway", 502)));
    await expect(accessoSupabase().verificaPassword("persona@esempio.test", "qualunque")).rejects.toBeInstanceOf(GuastoSupabase);
    client.auth.signInWithPassword.mockResolvedValue(senzaUtente(PASSWORD_SBAGLIATA()));
    expect(await accessoSupabase().verificaPassword("persona@esempio.test", "sbagliata")).toBe(false);
    client.auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "utente-finto" }, session: {} }, error: null });
    expect(await accessoSupabase().verificaPassword("persona@esempio.test", "giusta")).toBe(true);
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});
