// L'adattatore di Supabase Auth (src/server/auth/supabase.ts) con un client finto che risponde come
// supabase-js: i guasti (rete, 5xx, limite di frequenza, risposta illeggibile) arrivano come
// { error }, non come eccezioni, proprio come una password sbagliata. L'adattatore li deve lanciare:
// prova() in src/server/auth/accesso.ts toglie allora il tentativo prenotato (test/db/accesso.test.ts),
// e un disservizio non blocca nessuno. Password e codici sbagliati restano un «no» senza eccezioni.
//
// In fondo, la seconda verifica (SICUREZZA.md, lacuna C23): se la persona ha un'app di
// autenticazione lo dice Supabase (il token firmato, oppure GET /user), mai i dati dell'utente che
// il cookie porta accanto al token, che il browser può riscrivere. Poi i link dell'email e il
// cambio della password (lacuna C24): il link dice quale sessione ha aperto, e la password attuale,
// quando c'è, arriva anche a Supabase. E com'è nata la sessione (lacuna C38): dalla password solo se
// lo dice il metodo «password» nel claim «amr» del token firmato. Con la password all'accesso, la
// sessione che il browser aveva prima si chiude dopo un accesso riuscito (lacuna C39).
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, AuthUnknownError, type AuthError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessoSupabase, eGuasto, GuastoSupabase } from "./supabase";

const client = vi.hoisted(() => {
  // Prima di qualunque lettura dell'ambiente (ambiente() la fa una volta sola).
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://progetto-finto.supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "chiave-pubblica-finta";
  return {
    auth: {
      getClaims: vi.fn(),
      getUser: vi.fn(),
      getSession: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(async () => ({ error: null })),
      verifyOtp: vi.fn(),
      updateUser: vi.fn(),
      mfa: {
        // Risponde come farebbe con un cookie a cui sono stati tolti i fattori: «nessuna app». Chi
        // la chiamasse ancora crederebbe al browser; le prove in fondo controllano che non succeda.
        getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null })),
        listFactors: vi.fn(),
        challengeAndVerify: vi.fn(),
      },
      // POST /logout con il token di una sessione: chiude quella, non quella del client.
      admin: { signOut: vi.fn() },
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
const FATTORE_A_META = { id: "fattore-a-meta", status: "unverified", factor_type: "totp" };

beforeEach(() => {
  vi.clearAllMocks();
  client.auth.mfa.listFactors.mockResolvedValue({ data: { all: [FATTORE], totp: [FATTORE], phone: [] }, error: null });
  // Di solito chi apre il modulo d'accesso non ha nessuna sessione nei cookie.
  client.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  client.auth.admin.signOut.mockResolvedValue({ data: null, error: null });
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

  it("chi ha un'app confermata deve scrivere il codice: lo dicono i fattori della risposta di Supabase", async () => {
    const risposta = (factors: unknown[]) => ({ data: { user: { id: "utente-finto", factors }, session: {} }, error: null });
    client.auth.signInWithPassword.mockResolvedValue(risposta([FATTORE]));
    expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual({ ok: true, utenteId: "utente-finto", serveMfa: true });
    // Un'attivazione lasciata a metà non è un'app: il codice non si chiede.
    client.auth.signInWithPassword.mockResolvedValue(risposta([FATTORE_A_META]));
    expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual({ ok: true, utenteId: "utente-finto", serveMfa: false });
    expect(client.auth.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });

  // SICUREZZA.md, lacuna C39 (ASVS V7.2.4). Chi rientra dal modulo d'accesso ha a volte ancora una
  // sessione nei cookie: lasciata tra la password e il codice, o aperta dal link di un recupero non
  // finito. L'accesso nuovo la sostituisce nel browser, ma per Supabase resterebbe aperta.
  describe("la sessione che il browser aveva prima", () => {
    const ENTRATO = { ok: true, utenteId: "utente-finto", serveMfa: false };
    /** Quello che getSession legge dal cookie: i dati dell'utente accanto al token non sono firmati, e chi li tocca qui fallisce. */
    const diPrima = (token: unknown) => ({
      data: {
        session: {
          access_token: token,
          get user(): never {
            throw new Error("I dati dell'utente del cookie non si leggono.");
          },
        },
      },
      error: null,
    });
    const nuova = (token = "token-nuovo") => ({ data: { user: { id: "utente-finto" }, session: { access_token: token } }, error: null });

    it("dopo un accesso riuscito si chiude, e solo quella: con il suo token e scope «local»", async () => {
      client.auth.getSession.mockResolvedValue(diPrima("token-di-prima"));
      client.auth.signInWithPassword.mockResolvedValue(nuova());
      expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual(ENTRATO);
      expect(client.auth.admin.signOut).toHaveBeenCalledTimes(1);
      expect(client.auth.admin.signOut).toHaveBeenCalledWith("token-di-prima", "local");
      // Il token si legge prima dell'accesso (che lo sostituisce nei cookie) e la chiusura viene dopo.
      const ordine = (finta: { mock: { invocationCallOrder: number[] } }) => finta.mock.invocationCallOrder[0] ?? 0;
      expect(ordine(client.auth.getSession)).toBeLessThan(ordine(client.auth.signInWithPassword));
      expect(ordine(client.auth.signInWithPassword)).toBeLessThan(ordine(client.auth.admin.signOut));
      // La sessione appena aperta resta: signOut del client, che chiude quella dei cookie, non si chiama.
      expect(client.auth.signOut).not.toHaveBeenCalled();
    });

    it("con una password sbagliata resta com'è: chi sbaglia a metà di un recupero non lo perde", async () => {
      client.auth.getSession.mockResolvedValue(diPrima("token-di-prima"));
      client.auth.signInWithPassword.mockResolvedValue(senzaUtente(PASSWORD_SBAGLIATA()));
      expect(await accessoSupabase().accedi("persona@esempio.test", "sbagliata")).toEqual({ ok: false });
      expect(client.auth.admin.signOut).not.toHaveBeenCalled();
      expect(client.auth.signOut).not.toHaveBeenCalled();
    });

    it.each(GUASTI)("%s all'accesso: resta com'è, e il guasto si lancia", async (_nome, errore) => {
      client.auth.getSession.mockResolvedValue(diPrima("token-di-prima"));
      client.auth.signInWithPassword.mockResolvedValue(senzaUtente(errore()));
      await expect(accessoSupabase().accedi("persona@esempio.test", "qualunque")).rejects.toBeInstanceOf(GuastoSupabase);
      expect(client.auth.admin.signOut).not.toHaveBeenCalled();
    });

    it("senza una sessione di prima, o con un cookie che non porta un token, non c'è niente da chiudere", async () => {
      client.auth.signInWithPassword.mockResolvedValue(nuova());
      const casi: [string, unknown][] = [
        ["nessuna sessione", { data: { session: null }, error: null }],
        ["sessione che Supabase non trova", { data: { session: null }, error: new AuthSessionMissingError() }],
        ["token vuoto", diPrima("")],
        ["token assente", diPrima(undefined)],
        ["token che non è un testo", diPrima(12345)],
        // Lo stesso token dell'accesso appena fatto non è «quella di prima».
        ["il token nuovo", diPrima("token-nuovo")],
      ];
      for (const [nome, caso] of casi) {
        client.auth.getSession.mockResolvedValue(caso);
        expect(await accessoSupabase().accedi("persona@esempio.test", "giusta"), nome).toEqual(ENTRATO);
      }
      // Anche se leggere il cookie fallisce, si entra.
      client.auth.getSession.mockRejectedValue(new Error("cookie illeggibile"));
      expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual(ENTRATO);
      expect(client.auth.admin.signOut).not.toHaveBeenCalled();
    });

    it("se la chiusura non riesce l'accesso vale lo stesso, e nei log resta solo lo stato", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      client.auth.getSession.mockResolvedValue(diPrima("token-di-prima"));
      client.auth.signInWithPassword.mockResolvedValue(nuova());

      // Già chiusa o scaduta: per Supabase il token non vale più. Non è un errore, e non si scrive niente.
      for (const stato of [401, 403, 404]) {
        client.auth.admin.signOut.mockResolvedValue({ data: null, error: new AuthApiError("Sessione non trovata", stato, "session_not_found") });
        expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual(ENTRATO);
      }
      expect(log).not.toHaveBeenCalled();

      // Supabase non risponde, o la libreria lancia: si entra, e resta una riga senza token né email.
      client.auth.admin.signOut.mockResolvedValue({ data: null, error: new AuthRetryableFetchError("Service Unavailable", 503) });
      expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual(ENTRATO);
      client.auth.admin.signOut.mockRejectedValue(new TypeError("fetch failed"));
      expect(await accessoSupabase().accedi("persona@esempio.test", "giusta")).toEqual(ENTRATO);
      expect(log).toHaveBeenCalledTimes(2);
      const scritto = JSON.stringify(log.mock.calls);
      expect(scritto).toContain("sessione precedente non chiusa");
      expect(scritto).not.toContain("token-di-prima");
      expect(scritto).not.toContain("persona@esempio.test");
      log.mockRestore();
    });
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

describe("la sessione: chi ha un'app di autenticazione lo dice Supabase, non il cookie", () => {
  const ACCESSO_IL = 1_790_000_000;
  /**
   * I claims di un token valido, come li restituisce getClaims dopo aver controllato la firma.
   * `nascita` è il metodo con cui la sessione è nata: «password» dal modulo d'accesso, «otp» dal
   * link di un'email (invito, recupero, link magico).
   */
  const claims = (aal: "aal1" | "aal2", nascita = "password") => ({
    data: {
      claims: {
        sub: "utente-finto",
        email: "persona@esempio.test",
        aal,
        session_id: "sessione-finta",
        amr: [{ method: nascita, timestamp: ACCESSO_IL }, ...(aal === "aal2" ? [{ method: "totp", timestamp: ACCESSO_IL + 30 }] : [])],
      },
    },
    error: null,
  });
  /** Gli stessi claims con un «amr» qualunque, anche assente o di un'altra forma. */
  const claimsConAmr = (amr: unknown) => {
    const tutti: Record<string, unknown> = { ...claims("aal1").data.claims };
    if (amr === undefined) delete tutti.amr;
    else tutti.amr = amr;
    return { data: { claims: tutti }, error: null };
  };
  /** La risposta di GET /user: l'utente del token, con i suoi fattori. */
  const utente = (factors: unknown[] | undefined, id = "utente-finto") => ({ data: { user: { id, ...(factors ? { factors } : {}) } }, error: null });
  const SESSIONE = { utenteId: "utente-finto", email: "persona@esempio.test", sessioneId: "sessione-finta", accessoIl: ACCESSO_IL, conPassword: true };

  it("con aal2 l'app c'è: sta nel token firmato, e a Supabase non si chiede altro", async () => {
    client.auth.getClaims.mockResolvedValue(claims("aal2"));
    expect(await accessoSupabase().leggiSessione()).toEqual({ ...SESSIONE, aal: "aal2", mfaAttiva: true });
    expect(client.auth.getUser).not.toHaveBeenCalled();
  });

  it("con aal1 si chiede a Supabase: app confermata sì; nessuna app o attivazione a metà no", async () => {
    client.auth.getClaims.mockResolvedValue(claims("aal1"));
    const casi: [unknown[] | undefined, boolean][] = [
      [[FATTORE], true],
      [[FATTORE_A_META, FATTORE], true],
      [[FATTORE_A_META], false],
      [[], false],
      [undefined, false],
    ];
    for (const [fattori, attiva] of casi) {
      client.auth.getUser.mockResolvedValue(utente(fattori));
      expect(await accessoSupabase().leggiSessione(), JSON.stringify(fattori)).toEqual({ ...SESSIONE, aal: "aal1", mfaAttiva: attiva });
    }
    // Senza argomenti: l'utente del token della sessione, chiesto a Supabase (GET /user).
    expect(client.auth.getUser).toHaveBeenCalledTimes(casi.length);
    expect(client.auth.getUser).toHaveBeenLastCalledWith();
  });

  it("un cookie senza fattori non toglie la seconda verifica: i fattori del cookie non si leggono mai", async () => {
    // Il cookie riscritto direbbe «nessuna app» (è la risposta finta di getAuthenticatorAssuranceLevel).
    client.auth.getClaims.mockResolvedValue(claims("aal1"));
    client.auth.getUser.mockResolvedValue(utente([FATTORE]));
    expect((await accessoSupabase().leggiSessione())?.mfaAttiva).toBe(true);
    expect(client.auth.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });

  it.each(GUASTI)("%s mentre si chiede a Supabase: si lancia, senza risposta non si decide", async (_nome, errore) => {
    client.auth.getClaims.mockResolvedValue(claims("aal1"));
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: errore() });
    await expect(accessoSupabase().leggiSessione()).rejects.toBeInstanceOf(GuastoSupabase);
  });

  it("Supabase non riconosce più la sessione, o risponde con un'altra persona: nessuna sessione", async () => {
    client.auth.getClaims.mockResolvedValue(claims("aal1"));
    // Chiusa da un altro dispositivo («Esci ovunque») o dall'amministratore: il token è ancora firmato bene.
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
    expect(await accessoSupabase().leggiSessione()).toBeNull();
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError("User from sub claim in JWT does not exist", 403, "user_not_found") });
    expect(await accessoSupabase().leggiSessione()).toBeNull();
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await accessoSupabase().leggiSessione()).toBeNull();
    client.auth.getUser.mockResolvedValue(utente([], "un-altro-utente"));
    expect(await accessoSupabase().leggiSessione()).toBeNull();
  });

  it("senza un token valido non c'è sessione, e a Supabase non si chiede chi è", async () => {
    client.auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await accessoSupabase().leggiSessione()).toBeNull();
    client.auth.getClaims.mockResolvedValue({ data: null, error: new AuthApiError("invalid JWT: signature is invalid", 403, "bad_jwt") });
    expect(await accessoSupabase().leggiSessione()).toBeNull();
    expect(client.auth.getUser).not.toHaveBeenCalled();
  });

  // SICUREZZA.md, lacuna C38. Per Supabase la sessione che il link di un'email apre vale come le
  // altre; il gestionale la distingue da come è nata, che sta nel token firmato e non nel cookie.
  describe("com'è nata la sessione lo dice «amr» nel token firmato", () => {
    it("dal link di un'email (invito, recupero, link magico): non dalla password, nemmeno dopo il codice", async () => {
      client.auth.getUser.mockResolvedValue(utente([FATTORE]));
      client.auth.getClaims.mockResolvedValue(claims("aal1", "otp"));
      expect(await accessoSupabase().leggiSessione()).toEqual({ ...SESSIONE, aal: "aal1", mfaAttiva: true, conPassword: false });
      // Il codice dell'app alza la sessione ad aal2 e aggiunge «totp»: la nascita resta il link.
      client.auth.getClaims.mockResolvedValue(claims("aal2", "otp"));
      expect(await accessoSupabase().leggiSessione()).toEqual({ ...SESSIONE, aal: "aal2", mfaAttiva: true, conPassword: false });
    });

    it("vale solo il metodo «password»: gli altri nomi, un claim che manca o di un'altra forma, no", async () => {
      client.auth.getUser.mockResolvedValue(utente([]));
      const T = ACCESSO_IL;
      const casi: [string, unknown, boolean][] = [
        ["password", [{ method: "password", timestamp: T }], true],
        ["password e poi il codice", [{ method: "totp", timestamp: T + 30 }, { method: "password", timestamp: T }], true],
        ["link di un'email", [{ method: "otp", timestamp: T }], false],
        ["link di recupero, nei nomi di una volta", [{ method: "recovery", timestamp: T }], false],
        ["invito", [{ method: "invite", timestamp: T }], false],
        ["link magico", [{ method: "magiclink", timestamp: T }], false],
        ["accesso con un altro servizio", [{ method: "oauth", timestamp: T }], false],
        ["accesso anonimo", [{ method: "anonymous", timestamp: T }], false],
        ["solo il codice", [{ method: "totp", timestamp: T }], false],
        ["maiuscole", [{ method: "Password", timestamp: T }], false],
        ["nomi senza oggetto", ["password"], false],
        ["un oggetto e non un elenco", { method: "password", timestamp: T }, false],
        ["una parola", "password", false],
        ["elenco vuoto", [], false],
        ["null", null, false],
        ["claim assente", undefined, false],
      ];
      for (const [nome, amr, attesa] of casi) {
        client.auth.getClaims.mockResolvedValue(claimsConAmr(amr));
        expect((await accessoSupabase().leggiSessione())?.conPassword, nome).toBe(attesa);
      }
    });
  });
});

describe("i link dell'email (invito e recupero)", () => {
  const PERSONA = "0a1b2c3d-1111-4222-8333-444444444444";
  const SESSIONE_DEL_LINK = "5b0e8f3e-1111-4222-8333-444444444444";
  /** Un token con la forma di quelli di Supabase: intestazione, corpo in base64url, firma (qui finta). */
  const token = (corpo: Record<string, unknown>) => `intestazione.${Buffer.from(JSON.stringify(corpo)).toString("base64url")}.firma`;
  const aperta = (accessToken: string) => ({ data: { user: { id: PERSONA }, session: { access_token: accessToken } }, error: null });

  it("il link giusto apre una sessione e dice quale: la persona e l'id della sessione, dal token della risposta", async () => {
    client.auth.verifyOtp.mockResolvedValue(aperta(token({ sub: PERSONA, session_id: SESSIONE_DEL_LINK, aal: "aal1" })));
    expect(await accessoSupabase().confermaLink("codice-del-recupero", "recupero")).toEqual({ utenteId: PERSONA, sessioneId: SESSIONE_DEL_LINK });
    expect(client.auth.verifyOtp).toHaveBeenLastCalledWith({ token_hash: "codice-del-recupero", type: "recovery" });
    expect(await accessoSupabase().confermaLink("codice-dell-invito", "invito")).toEqual({ utenteId: PERSONA, sessioneId: SESSIONE_DEL_LINK });
    expect(client.auth.verifyOtp).toHaveBeenLastCalledWith({ token_hash: "codice-dell-invito", type: "invite" });
    // Nessun'altra chiamata dopo un link già consumato: il token è quello appena arrivato da Supabase.
    expect(client.auth.getClaims).not.toHaveBeenCalled();
    expect(client.auth.getUser).not.toHaveBeenCalled();
    expect(client.auth.signOut).not.toHaveBeenCalled();
  });

  it("link scaduto o già usato, o Supabase che non risponde: nessuna sessione", async () => {
    const errori = [new AuthApiError("Email link is invalid or has expired", 403, "otp_expired"), new AuthRetryableFetchError("fetch failed", 0)];
    for (const errore of errori) {
      client.auth.verifyOtp.mockResolvedValue(senzaUtente(errore));
      expect(await accessoSupabase().confermaLink("codice", "recupero")).toBeNull();
    }
    client.auth.verifyOtp.mockResolvedValue({ data: { user: { id: PERSONA }, session: null }, error: null });
    expect(await accessoSupabase().confermaLink("codice", "invito")).toBeNull();
    expect(client.auth.signOut).not.toHaveBeenCalled();
  });

  it("una sessione che non dice il suo id, o di un'altra persona, non riceve il permesso: si chiude subito", async () => {
    const strani = [
      token({ sub: PERSONA }),
      token({ sub: PERSONA, session_id: "non-un-id" }),
      token({ sub: PERSONA, session_id: 42 }),
      token({ sub: "0a1b2c3d-9999-4222-8333-444444444444", session_id: SESSIONE_DEL_LINK }),
      `intestazione.${Buffer.from("null").toString("base64url")}.firma`,
      "non-un-token",
      "",
    ];
    for (const [numero, accessToken] of strani.entries()) {
      client.auth.verifyOtp.mockResolvedValue(aperta(accessToken));
      expect(await accessoSupabase().confermaLink("codice", "recupero"), accessToken).toBeNull();
      expect(client.auth.signOut).toHaveBeenCalledTimes(numero + 1);
    }
    expect(client.auth.signOut).toHaveBeenLastCalledWith({ scope: "local" });
  });
});

describe("cambio della password", () => {
  it("la password attuale, quando c'è, va anche a Supabase; dopo un link si manda solo quella nuova", async () => {
    client.auth.updateUser.mockResolvedValue({ data: { user: { id: "utente-finto" } }, error: null });
    expect(await accessoSupabase().cambiaPassword("una password nuova")).toBe(true);
    expect(client.auth.updateUser).toHaveBeenLastCalledWith({ password: "una password nuova" });
    expect(await accessoSupabase().cambiaPassword("una password nuova", "quella attuale")).toBe(true);
    expect(client.auth.updateUser).toHaveBeenLastCalledWith({ password: "una password nuova", current_password: "quella attuale" });
  });

  it("se Supabase la rifiuta (manca quella attuale, serve il codice, è uguale a prima) la password non è cambiata", async () => {
    const rifiuti = [
      new AuthApiError("Current password required when setting new password.", 400, "current_password_required"),
      new AuthApiError("AAL2 session is required to update email or password when MFA is enabled.", 401, "insufficient_aal"),
      new AuthApiError("New password should be different from the old password.", 422, "same_password"),
    ];
    for (const errore of rifiuti) {
      client.auth.updateUser.mockResolvedValue({ data: { user: null }, error: errore });
      expect(await accessoSupabase().cambiaPassword("una password nuova"), errore.code).toBe(false);
    }
  });
});
