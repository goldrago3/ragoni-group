// Le intestazioni fisse di next.config.ts. La CSP con il solo frame-ancestors vale solo per i
// percorsi che il proxy non vede (file statici, icone, robots.txt, manifesto): sulle pagine la
// scrive il proxy, con il nonce, e una seconda intestazione con lo stesso nome dipenderebbe
// dall'ordine in cui la piattaforma le applica. I percorsi si confrontano con il matcher di Next
// (getPathMatch, come per le regole di next.config) e con config.matcher di src/proxy.ts.
import { readdir } from "node:fs/promises";
import path from "node:path";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { modifyRouteRegex } from "next/dist/lib/redirect-status";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { describe, expect, it } from "vitest";
import configurazione, { SCHEMA_FATTURAPA } from "../next.config";
import { config } from "./proxy";

/** Le regole di next.config con il loro matcher, come le compila Next (filesystem.js, buildCustomRoute). */
async function regole() {
  const elenco = (await configurazione(PHASE_DEVELOPMENT_SERVER).headers?.()) ?? [];
  return elenco.map((regola) => ({
    ...regola,
    intestazioni: new Map(regola.headers.map((h) => [h.key.toLowerCase(), h.value])),
    vale: getPathMatch(regola.source, { strict: true, removeUnnamedParams: true, regexModifier: (r) => modifyRouteRegex(r) }),
  }));
}

/** Il proxy vede il percorso? (stessa lettura di config.matcher che fa src/proxy.test.ts) */
const vistoDalProxy = (percorso: string) => new RegExp(`^${config.matcher[0]?.source ?? ""}$`).test(percorso);

const PAGINE = ["/", "/accesso", "/accesso/invito", "/immobili/abc", "/api/mcp", "/api/salute", "/esci", "/_next/data/x.json", "/iconografia-non-esiste"];
const STATICI = ["/_next/static/chunks/app.js", "/_next/static/media/font.woff2", "/_next/image", "/favicon.ico", "/icona.png", "/robots.txt", "/manifest.webmanifest"];

describe("intestazioni fisse", () => {
  it("su ogni percorso: X-Frame-Options DENY e le altre, senza CSP", async () => {
    const [tutte] = await regole();
    expect(tutte?.source).toBe("/:path*");
    expect(tutte?.intestazioni.get("x-frame-options")).toBe("DENY");
    expect(tutte?.intestazioni.get("x-content-type-options")).toBe("nosniff");
    expect(tutte?.intestazioni.has("content-security-policy")).toBe(false);
    for (const percorso of [...PAGINE, ...STATICI]) expect(tutte?.vale(percorso), percorso).not.toBe(false);
  });

  it("la CSP con il solo frame-ancestors: esattamente sui percorsi che il proxy non vede", async () => {
    const conCsp = (await regole()).filter((r) => r.intestazioni.has("content-security-policy"));
    expect(conCsp).toHaveLength(1);
    const [statici] = conCsp;
    expect(statici?.intestazioni.get("content-security-policy")).toBe("frame-ancestors 'none'");
    for (const percorso of STATICI) {
      expect(vistoDalProxy(percorso), percorso).toBe(false);
      expect(statici?.vale(percorso), percorso).not.toBe(false);
    }
    // Sulle pagine e sulle API niente: la CSP (con il nonce, o solo frame-ancestors nel prefetch) la scrive il proxy.
    for (const percorso of PAGINE) {
      expect(vistoDalProxy(percorso), percorso).toBe(true);
      expect(statici?.vale(percorso), percorso).toBe(false);
    }
  });
});

describe("schema FatturaPA nel pacchetto di produzione", () => {
  // Le rotte che validano un file FatturaPA (validaFatturaPA, anche dallo SDI simulato) e quelle che
  // importano le stesse azioni. Una rotta nuova del modulo che valida va aggiunta qui.
  const ROTTE = ["/fatture", "/fatture/nuova", "/fatture/[id]", "/fatture/[id]/modifica", "/fatture/[id]/xml"];

  it("ogni rotta che valida ha una chiave che la prende per intero, con gli schemi", () => {
    const inclusi = configurazione(PHASE_DEVELOPMENT_SERVER).outputFileTracingIncludes ?? {};
    for (const rotta of ROTTE) {
      // Confronto su tutto il percorso (il più severo): se vale qui, vale anche con «contiene».
      const chiavi = Object.keys(inclusi).filter((chiave) => path.posix.matchesGlob(rotta, chiave));
      expect(chiavi, rotta).not.toEqual([]);
      for (const chiave of chiavi) expect(inclusi[chiave], rotta).toEqual(SCHEMA_FATTURAPA);
    }
    // Le altre rotte non si portano dietro gli schemi.
    for (const rotta of ["/", "/scadenze", "/documenti/[id]"]) {
      expect(Object.keys(inclusi).filter((chiave) => path.posix.matchesGlob(rotta, chiave)), rotta).toEqual([]);
    }
  });

  it("il glob degli schemi prende i file XSD che ci sono davvero", async () => {
    const cartella = path.join(__dirname, "server", "fatturapa", "schema");
    const xsd = (await readdir(cartella)).filter((nome) => nome.endsWith(".xsd"));
    expect(xsd).toEqual(expect.arrayContaining(["xmldsig-core-schema.xsd"]));
    expect(xsd.some((nome) => /^Schema_VFPR12.*\.xsd$/.test(nome))).toBe(true);
    for (const nome of xsd) {
      expect(SCHEMA_FATTURAPA.some((glob) => path.posix.matchesGlob(`./src/server/fatturapa/schema/${nome}`, glob)), nome).toBe(true);
    }
  });
});
