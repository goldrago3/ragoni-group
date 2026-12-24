// Il proxy (src/proxy.ts) chiamato come lo chiama Next, senza server acceso: controllo dell'origine,
// CSP con il nonce, eccezione del prefetch solo in lettura, scadenza delle sessioni (modalità
// dimostrativa e Supabase finto) anche per le Server Actions, le pagine dei link delle email
// che con una sessione vecchia si aprono lo stesso, con il token, e «Esci» con la sessione già
// scaduta o chiusa, che toglie lo stesso anche la memoria del sito.
import { NextRequest, type NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { COOKIE_PERMESSO_PASSWORD } from "@/server/auth/permesso-password";
import {
  adesso,
  COOKIE_ATTIVITA,
  COOKIE_DEMO,
  DURATA_MASSIMA_SECONDI,
  leggiCookieAttivita,
  valoreCookieAttivita,
  valoreCookieDemo,
} from "@/server/auth/scadenza";
import { config, proxy } from "./proxy";

// Supabase Auth finto: i claims del token li decide la prova; l'uscita locale toglie il cookie
// della sessione come fa @supabase/ssr (setAll con valore vuoto e maxAge 0).
const supabase = vi.hoisted(() => ({ claims: null as Record<string, unknown> | null, uscite: [] as string[] }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _chiave: string,
    opzioni: { cookies: { setAll: (c: { name: string; value: string; options: object }[], h: Record<string, string>) => void } },
  ) => ({
    auth: {
      getClaims: async () => ({ data: supabase.claims ? { claims: supabase.claims } : null, error: null }),
      signOut: async ({ scope }: { scope: string }) => {
        supabase.uscite.push(scope);
        opzioni.cookies.setAll([{ name: "sb-prova-auth-token", value: "", options: { maxAge: 0 } }], { "Cache-Control": "private, no-store" });
        return { error: null };
      },
    },
  }),
}));

const SEGRETO = "segreto-di-prova-inventato-lungo-almeno-32";
const SESSIONE = "5b0e8f3e-1111-4222-8333-444444444444";
const ALTRA = "5b0e8f3e-9999-4222-8333-444444444444";
const SITO = "http://localhost:3000";
const MINUTO = 60;

function richiesta(
  percorso: string,
  opzioni: { metodo?: string; intestazioni?: Record<string, string>; cookie?: Record<string, string>; modulo?: Record<string, string> } = {},
): NextRequest {
  const intestazioni = new Headers(opzioni.intestazioni);
  const cookie = Object.entries(opzioni.cookie ?? {}).map(([nome, valore]) => `${nome}=${valore}`);
  if (cookie.length > 0) intestazioni.set("cookie", cookie.join("; "));
  // Un modulo HTML mandato con POST, come lo manda il browser (per esempio «Esci»).
  if (opzioni.modulo) intestazioni.set("content-type", "application/x-www-form-urlencoded");
  const corpo = opzioni.modulo ? new URLSearchParams(opzioni.modulo).toString() : undefined;
  return new NextRequest(`${SITO}${percorso}`, { method: opzioni.metodo ?? "GET", headers: intestazioni, body: corpo });
}

/** I cookie della sessione dimostrativa: accesso e ultima attività, in minuti fa. */
async function cookieDemo(accessoMinutiFa: number, attivitaMinutiFa?: number, sessioneAttivita = SESSIONE): Promise<Record<string, string>> {
  const ora = adesso();
  const cookie: Record<string, string> = { [COOKIE_DEMO]: await valoreCookieDemo(SEGRETO, SESSIONE, ora - accessoMinutiFa * MINUTO) };
  if (attivitaMinutiFa !== undefined) {
    cookie[COOKIE_ATTIVITA] = await valoreCookieAttivita(SEGRETO, sessioneAttivita, ora - attivitaMinutiFa * MINUTO);
  }
  return cookie;
}

/** La richiesta che la pagina riceve dal proxy (NextResponse.next con le intestazioni cambiate). */
const inoltrata = (risposta: NextResponse, nome: string) => risposta.headers.get(`x-middleware-request-${nome}`);
const tolto = (risposta: NextResponse, nome: string) => risposta.cookies.get(nome)?.value === "" && risposta.cookies.get(nome)?.maxAge === 0;

let avvisi: MockInstance<typeof console.warn>;

beforeEach(() => {
  avvisi = vi.spyOn(console, "warn").mockImplementation(() => {});
  supabase.claims = null;
  supabase.uscite = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
  avvisi.mockRestore();
});

describe("controllo dell'origine", () => {
  it("una richiesta che scrive da un'altra origine, o senza origine, riceve 403 e lascia una riga nei log", async () => {
    const risposta = await proxy(richiesta("/impostazioni/token", { metodo: "POST", intestazioni: { origin: "https://altro.esempio.test" } }));
    expect(risposta.status).toBe(403);
    expect(risposta.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(avvisi).toHaveBeenCalledTimes(1);
    const riga = String(avvisi.mock.calls[0]?.[0]);
    expect(riga).toContain("POST /impostazioni/token");
    // Niente di quello che manda il browser: né l'origine né altro.
    expect(riga).not.toContain("altro.esempio");

    expect((await proxy(richiesta("/impostazioni/token", { metodo: "POST" }))).status).toBe(403);
    expect((await proxy(richiesta("/impostazioni/token", { metodo: "DELETE", intestazioni: { origin: "null" } }))).status).toBe(403);
  });

  it("dalla stessa origine passa (e senza sessione va all'accesso)", async () => {
    const risposta = await proxy(richiesta("/impostazioni/token", { metodo: "POST", intestazioni: { origin: SITO } }));
    expect(risposta.status).toBe(303);
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?da=%2Fimpostazioni%2Ftoken`);
  });

  it("il server MCP, che usa un token e non i cookie, non ha il controllo; un percorso che gli somiglia sì", async () => {
    expect((await proxy(richiesta("/api/mcp", { metodo: "POST", intestazioni: { origin: "https://altro.esempio.test" } }))).status).not.toBe(403);
    expect((await proxy(richiesta("/api/mcpx", { metodo: "POST", intestazioni: { origin: "https://altro.esempio.test" } }))).status).toBe(403);
  });
});

describe("percorsi aperti senza sessione", () => {
  it("gli ingressi (/founder e /accedi) arrivano alla loro rotta; un percorso che gli somiglia va all'accesso", async () => {
    for (const ingresso of ["/founder", "/accedi"]) {
      const risposta = await proxy(richiesta(ingresso));
      expect(risposta.headers.get("x-middleware-next"), ingresso).toBe("1");
      expect(risposta.headers.get("location"), ingresso).toBeNull();
    }
    const simile = await proxy(richiesta("/founders"));
    expect(simile.headers.get("location")).toBe(`${SITO}/accesso?da=%2Ffounders`);
  });
});

describe("eccezione del prefetch", () => {
  it("una POST con l'intestazione di prefetch passa dai controlli", async () => {
    const prefetch: Record<string, string>[] = [{ "next-router-prefetch": "1" }, { purpose: "prefetch" }];
    for (const intestazioni of prefetch) {
      const risposta = await proxy(richiesta("/impostazioni/token", { metodo: "POST", intestazioni: { ...intestazioni, origin: "https://altro.esempio.test" } }));
      expect(risposta.status).toBe(403);
    }
  });

  it("il matcher non esclude più il prefetch: il metodo lo guarda il proxy (il matcher non lo conosce)", () => {
    expect(JSON.stringify(config.matcher)).not.toContain("missing");
    const sorgente = new RegExp(`^${config.matcher[0]?.source ?? ""}$`);
    expect(sorgente.test("/impostazioni/token")).toBe(true);
    expect(sorgente.test("/_next/static/chunks/app.js")).toBe(false);
  });

  it("il prefetch in lettura salta CSP e sessione, ma le intestazioni interne mandate dal browser non passano", async () => {
    const risposta = await proxy(
      richiesta("/impostazioni", { intestazioni: { "next-router-prefetch": "1", "x-nonce": "finto", "x-percorso": "//altrove" } }),
    );
    expect(risposta.headers.get("x-middleware-next")).toBe("1");
    expect(risposta.headers.get("location")).toBeNull();
    // Niente CSP con il nonce (non è una pagina), ma frame-ancestors sì: next.config.ts non la scrive più qui.
    expect(risposta.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(inoltrata(risposta, "x-nonce")).toBeNull();
    expect(inoltrata(risposta, "x-percorso")).toBeNull();
  });
});

describe("Content Security Policy", () => {
  it("in produzione: script solo con il nonce, niente unsafe-inline né unsafe-eval", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const risposta = await proxy(richiesta("/accesso"));
    const csp = risposta.headers.get("content-security-policy") ?? "";
    const direttiva = (nome: string) => csp.split("; ").find((d) => d.startsWith(`${nome} `)) ?? "";
    const nonce = inoltrata(risposta, "x-nonce") ?? "";
    expect(direttiva("script-src")).toBe(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`);
    expect(direttiva("style-src")).toBe(`style-src 'self' 'nonce-${nonce}'`);
    expect(csp).not.toContain("unsafe-");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    // La pagina riceve la stessa CSP, da cui Next prende il nonce per i suoi script.
    expect(inoltrata(risposta, "content-security-policy")).toBe(csp);
  });

  it("il nonce: 16 byte casuali in base64, nuovo a ogni richiesta", async () => {
    const nonce = async () => inoltrata(await proxy(richiesta("/accesso")), "x-nonce") ?? "";
    const primo = await nonce();
    expect(primo).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(Buffer.from(primo, "base64")).toHaveLength(16);
    expect(await nonce()).not.toBe(primo);
  });

  it("x-nonce e x-percorso li scrive solo il proxy", async () => {
    const risposta = await proxy(richiesta("/accesso?da=%2Fimmobili", { intestazioni: { "x-nonce": "finto", "x-percorso": "//altrove" } }));
    expect(inoltrata(risposta, "x-nonce")).not.toBe("finto");
    expect(inoltrata(risposta, "x-percorso")).toBe("/accesso?da=%2Fimmobili");
  });
});

describe("scadenza delle sessioni, modalità dimostrativa", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("GESTIONALE_DEMO", "1");
    vi.stubEnv("GESTIONALE_SEGRETO", SEGRETO);
  });

  it("sessione attiva: si entra, e il cookie dell'attività si riscrive solo se ha più di un minuto", async () => {
    const recente = await proxy(richiesta("/immobili", { cookie: await cookieDemo(120, 0.5) }));
    expect(recente.headers.get("x-middleware-next")).toBe("1");
    expect(recente.cookies.get(COOKIE_ATTIVITA)).toBeUndefined();

    const vecchio = await proxy(richiesta("/immobili", { cookie: await cookieDemo(120, 2) }));
    expect(vecchio.headers.get("x-middleware-next")).toBe("1");
    const scritto = vecchio.cookies.get(COOKIE_ATTIVITA);
    expect(scritto).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: DURATA_MASSIMA_SECONDI });
    const istante = await leggiCookieAttivita(SEGRETO, SESSIONE, scritto?.value);
    expect(Math.abs((istante ?? 0) - adesso())).toBeLessThanOrEqual(2);
    // La risposta che scrive il cookie non si conserva in nessuna cache.
    expect(vecchio.headers.get("cache-control")).toContain("no-store");
    // La pagina vede già il cookie nuovo.
    expect(inoltrata(vecchio, "cookie")).toContain(`${COOKIE_ATTIVITA}=${scritto?.value}`);
  });

  it("dopo 60 minuti senza attività: cookie tolti, browser pulito, accesso con il motivo e la pagina di prima", async () => {
    const risposta = await proxy(richiesta("/impostazioni/token", { cookie: await cookieDemo(120, 61) }));
    expect(risposta.status).toBe(303);
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta&da=%2Fimpostazioni%2Ftoken`);
    expect(tolto(risposta, COOKIE_DEMO)).toBe(true);
    expect(tolto(risposta, COOKIE_ATTIVITA)).toBe(true);
    // Cache e cookie sì, la memoria del sito no: lì restano le foto e le bozze del sopralluogo
    // fatte senza rete, che la persona ritrova dopo essere rientrata (le toglie solo «Esci»).
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies"');
    expect(risposta.headers.get("clear-site-data")).not.toContain("storage");
  });

  it("dopo 12 ore dall'accesso, anche con attività di un attimo fa", async () => {
    const risposta = await proxy(richiesta("/immobili", { cookie: await cookieDemo(12 * 60 + 1, 0) }));
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta&da=%2Fimmobili`);
  });

  it("il cookie dell'attività di un'altra sessione non tiene aperta questa", async () => {
    const risposta = await proxy(richiesta("/immobili", { cookie: await cookieDemo(90, 0, ALTRA) }));
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta&da=%2Fimmobili`);
  });

  it("una Server Action con la sessione scaduta riceve il rimando come lo aspetta Next", async () => {
    const risposta = await proxy(
      richiesta("/impostazioni/token", { metodo: "POST", intestazioni: { origin: SITO, "next-action": "abc123" }, cookie: await cookieDemo(120, 61) }),
    );
    expect(risposta.status).toBe(200);
    expect(risposta.headers.get("location")).toBeNull();
    expect(risposta.headers.get("x-action-redirect")).toBe("/accesso?motivo=scaduta&da=%2Fimpostazioni%2Ftoken;replace");
    expect(tolto(risposta, COOKIE_DEMO)).toBe(true);
  });

  it("un modulo mandato senza JavaScript (POST senza next-action) riceve un 303", async () => {
    const risposta = await proxy(richiesta("/impostazioni/token", { metodo: "POST", intestazioni: { origin: SITO }, cookie: await cookieDemo(120, 61) }));
    expect(risposta.status).toBe(303);
  });

  it("le rotte con un token loro restano fuori", async () => {
    for (const percorso of ["/api/mcp", "/api/conservazione", "/api/salute"]) {
      const risposta = await proxy(richiesta(percorso, { cookie: await cookieDemo(120, 61) }));
      expect(risposta.headers.get("location")).toBeNull();
      expect(risposta.cookies.get(COOKIE_DEMO)).toBeUndefined();
    }
  });

  it("sulla pagina dell'accesso con il motivo non si rimanda di nuovo: la pagina si apre senza la sessione", async () => {
    const risposta = await proxy(richiesta("/accesso?motivo=scaduta", { cookie: await cookieDemo(120, 61) }));
    expect(risposta.headers.get("x-middleware-next")).toBe("1");
    expect(tolto(risposta, COOKIE_DEMO)).toBe(true);
    expect(inoltrata(risposta, "cookie") ?? "").not.toContain(COOKIE_DEMO);
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies"');
  });

  it("il link della password nuova con una sessione di 13 ore: sessione chiusa, pagina aperta con il token", async () => {
    const indirizzo = "/accesso/nuova-password?token_hash=abc123&type=recovery";
    const risposta = await proxy(richiesta(indirizzo, { cookie: await cookieDemo(13 * 60) }));
    // Prima di questa correzione: 303 verso /accesso?motivo=scaduta, e token_hash e type persi.
    expect(risposta.headers.get("location")).toBeNull();
    expect(risposta.headers.get("x-middleware-next")).toBe("1");
    expect(risposta.headers.get("x-middleware-rewrite")).toBeNull();
    // La pagina riceve l'indirizzo intero (searchParams) e la richiesta senza la sessione vecchia.
    expect(inoltrata(risposta, "x-percorso")).toBe(indirizzo);
    expect(inoltrata(risposta, "cookie") ?? "").not.toContain(COOKIE_DEMO);
    expect(tolto(risposta, COOKIE_DEMO)).toBe(true);
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies"');
  });

  it("anche l'invito e la richiesta di un link nuovo; le altre pagine di /accesso rimandano come prima", async () => {
    for (const indirizzo of ["/accesso/invito?token_hash=abc123&type=invite", "/accesso/invito/password", "/accesso/recupero"]) {
      const risposta = await proxy(richiesta(indirizzo, { cookie: await cookieDemo(120, 61) }));
      expect(risposta.headers.get("location"), indirizzo).toBeNull();
      expect(tolto(risposta, COOKIE_DEMO), indirizzo).toBe(true);
    }
    const verifica = await proxy(richiesta("/accesso/verifica?da=%2Fimmobili", { cookie: await cookieDemo(120, 61) }));
    expect(verifica.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta&da=%2Fimmobili`);
    // Un percorso che somiglia a una pagina dei link non lo è.
    const simile = await proxy(richiesta("/accesso/invitoxyz", { cookie: await cookieDemo(120, 61) }));
    expect(simile.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta`);
  });

  it("il pulsante di una pagina dei link con la sessione scaduta torna alla pagina, con la query intera", async () => {
    const indirizzo = "/accesso/invito?token_hash=abc123&type=invite";
    const azione = await proxy(
      richiesta(indirizzo, { metodo: "POST", intestazioni: { origin: SITO, "next-action": "abc123" }, cookie: await cookieDemo(13 * 60) }),
    );
    expect(azione.headers.get("x-action-redirect")).toBe(`${indirizzo};replace`);
    expect(tolto(azione, COOKIE_DEMO)).toBe(true);
    expect(azione.headers.get("clear-site-data")).toBe('"cache", "cookies"');
    // Senza JavaScript: 303 verso la stessa pagina, che poi si apre (GET).
    const modulo = await proxy(richiesta(indirizzo, { metodo: "POST", intestazioni: { origin: SITO }, cookie: await cookieDemo(13 * 60) }));
    expect(modulo.status).toBe(303);
    expect(modulo.headers.get("location")).toBe(`${SITO}${indirizzo}`);
  });

  describe("«Esci» quando la sessione non c'è più", () => {
    const uscita = async (cookie: Record<string, string> = {}, modulo?: Record<string, string>) =>
      proxy(richiesta("/esci", { metodo: "POST", intestazioni: { origin: SITO }, cookie, modulo }));

    it("POST /esci con la sessione scaduta: clear-site-data contiene storage, e l'esito dell'uscita", async () => {
      const risposta = await uscita(await cookieDemo(120, 61));
      expect(risposta.status).toBe(303);
      // Prima della correzione: /accesso?motivo=scaduta con '"cache", "cookies"', e le bozze e le
      // foto non inviate restavano sul telefono dopo «Esci lo stesso».
      expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?esito=uscito`);
      expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
      expect(tolto(risposta, COOKIE_DEMO)).toBe(true);
      expect(tolto(risposta, COOKIE_ATTIVITA)).toBe(true);
      // Anche dopo 12 ore, e con un modulo che non chiede «tutti i dispositivi» (come nella route).
      const moduli: Record<string, string>[] = [{}, { ovunque: "0" }, { ovunque: "si" }];
      for (const modulo of moduli) {
        const altra = await uscita(await cookieDemo(12 * 60 + 1, 0), modulo);
        expect(altra.headers.get("location"), JSON.stringify(modulo)).toBe(`${SITO}/accesso?esito=uscito`);
        expect(altra.headers.get("clear-site-data"), JSON.stringify(modulo)).toBe('"cache", "cookies", "storage"');
      }
    });

    it("«Esci da tutti i dispositivi» con la sessione scaduta: memoria del sito tolta, e dopo l'accesso di nuovo Sicurezza", async () => {
      const risposta = await uscita(await cookieDemo(120, 61), { ovunque: "1" });
      expect(risposta.status).toBe(303);
      expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta&da=%2Fsicurezza`);
      expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
    });

    it("senza sessione (chiusa prima da un'altra scheda) la memoria del sito si toglie lo stesso", async () => {
      const risposta = await uscita();
      expect(risposta.status).toBe(303);
      expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?esito=uscito`);
      expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
      const ovunque = await uscita({}, { ovunque: "1" });
      expect(ovunque.headers.get("location")).toBe(`${SITO}/accesso?da=%2Fsicurezza`);
      expect(ovunque.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
    });

    it("GET a sessione scaduta: niente storage, anche su /esci; con la sessione attiva «Esci» arriva alla route", async () => {
      const lettura = await proxy(richiesta("/esci", { cookie: await cookieDemo(120, 61) }));
      expect(lettura.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta`);
      expect(lettura.headers.get("clear-site-data")).toBe('"cache", "cookies"');
      const pagina = await proxy(richiesta("/sopralluogo", { cookie: await cookieDemo(120, 61) }));
      expect(pagina.headers.get("clear-site-data")).toBe('"cache", "cookies"');

      // La route esce e pulisce da sé (src/app/esci/route.ts): il proxy non scrive niente.
      const attiva = await uscita(await cookieDemo(30, 0.5));
      expect(attiva.headers.get("x-middleware-next")).toBe("1");
      expect(attiva.headers.get("clear-site-data")).toBeNull();
    });

    it("da un'altra origine resta un 403, senza pulire niente", async () => {
      const risposta = await proxy(richiesta("/esci", { metodo: "POST", intestazioni: { origin: "https://altro.esempio.test" } }));
      expect(risposta.status).toBe(403);
      expect(risposta.headers.get("clear-site-data")).toBeNull();
    });
  });

  it("un cookie di sessione con la firma sbagliata non è una sessione", async () => {
    const cookie = await cookieDemo(5, 1);
    const falso = { ...cookie, [COOKIE_DEMO]: (cookie[COOKIE_DEMO] ?? "").replace(/.$/, (c) => (c === "A" ? "B" : "A")) };
    const risposta = await proxy(richiesta("/immobili", { cookie: falso }));
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?da=%2Fimmobili`);
  });
});

describe("scadenza delle sessioni, Supabase", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://progetto-finto.supabase.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "chiave-pubblica-finta");
    vi.stubEnv("GESTIONALE_SEGRETO", SEGRETO);
    vi.stubEnv("GESTIONALE_DEMO", "0");
  });

  const claims = (accessoMinutiFa: number) => ({
    sub: "00000000-0000-4000-8000-000000000002",
    session_id: SESSIONE,
    amr: [
      { method: "totp", timestamp: adesso() - (accessoMinutiFa - 1) * MINUTO },
      { method: "password", timestamp: adesso() - accessoMinutiFa * MINUTO },
    ],
  });

  it("l'ora dell'accesso viene da amr: dopo 12 ore uscita locale da Supabase e cookie tolti", async () => {
    supabase.claims = claims(12 * 60 + 5);
    const attivita = await valoreCookieAttivita(SEGRETO, SESSIONE, adesso() - 10);
    // Il permesso di scegliere la password vale solo per la sessione che si chiude: via anche lui.
    const cookie = { "sb-prova-auth-token": "a", "sb-prova-auth-token.1": "b", [COOKIE_ATTIVITA]: attivita, [COOKIE_PERMESSO_PASSWORD]: "recupero.1.x" };
    const risposta = await proxy(richiesta("/immobili", { cookie }));
    expect(supabase.uscite).toEqual(["local"]);
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?motivo=scaduta&da=%2Fimmobili`);
    for (const nome of Object.keys(cookie)) expect(tolto(risposta, nome)).toBe(true);
    expect(risposta.cookies.get("sb-prova-auth-token")).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("il link dell'invito con una sessione di mesi fa: uscita da Supabase, pagina dell'invito con il token", async () => {
    supabase.claims = claims(90 * 24 * 60);
    const indirizzo = "/accesso/invito?token_hash=abc123&type=invite";
    const risposta = await proxy(richiesta(indirizzo, { cookie: { "sb-prova-auth-token": "a", "sb-prova-auth-token.1": "b" } }));
    expect(supabase.uscite).toEqual(["local"]);
    expect(risposta.headers.get("location")).toBeNull();
    expect(risposta.headers.get("x-middleware-next")).toBe("1");
    expect(inoltrata(risposta, "x-percorso")).toBe(indirizzo);
    expect(inoltrata(risposta, "cookie") ?? "").not.toContain("sb-prova-auth-token");
    for (const nome of ["sb-prova-auth-token", "sb-prova-auth-token.1"]) expect(tolto(risposta, nome)).toBe(true);
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies"');
  });

  it("«Esci» con la sessione scaduta: uscita locale da Supabase, cookie e memoria del sito tolti", async () => {
    supabase.claims = claims(12 * 60 + 5);
    const risposta = await proxy(
      richiesta("/esci", { metodo: "POST", intestazioni: { origin: SITO }, cookie: { "sb-prova-auth-token": "a" }, modulo: {} }),
    );
    expect(supabase.uscite).toEqual(["local"]);
    expect(risposta.headers.get("location")).toBe(`${SITO}/accesso?esito=uscito`);
    expect(tolto(risposta, "sb-prova-auth-token")).toBe(true);
    expect(risposta.headers.get("clear-site-data")).toBe('"cache", "cookies", "storage"');
  });

  it("sessione attiva: nessuna uscita, cookie dell'attività scritto", async () => {
    supabase.claims = claims(30);
    const risposta = await proxy(richiesta("/immobili", { cookie: { "sb-prova-auth-token": "a" } }));
    expect(supabase.uscite).toEqual([]);
    expect(risposta.headers.get("x-middleware-next")).toBe("1");
    expect(await leggiCookieAttivita(SEGRETO, SESSIONE, risposta.cookies.get(COOKIE_ATTIVITA)?.value)).not.toBeNull();
  });

  it("un token senza amr o senza session_id chiude la sessione", async () => {
    supabase.claims = { sub: "00000000-0000-4000-8000-000000000002", session_id: SESSIONE };
    expect((await proxy(richiesta("/immobili", { cookie: { "sb-prova-auth-token": "a" } }))).headers.get("location")).toContain("motivo=scaduta");
    supabase.claims = { ...claims(5), session_id: undefined };
    expect((await proxy(richiesta("/immobili", { cookie: { "sb-prova-auth-token": "a" } }))).headers.get("location")).toContain("motivo=scaduta");
  });

  it("senza GESTIONALE_SEGRETO il cookie dell'attività non si verifica e la sessione si chiude", async () => {
    vi.stubEnv("GESTIONALE_SEGRETO", "");
    supabase.claims = claims(5);
    const risposta = await proxy(richiesta("/immobili", { cookie: { "sb-prova-auth-token": "a" } }));
    expect(risposta.headers.get("location")).toContain("motivo=scaduta");
  });
});
