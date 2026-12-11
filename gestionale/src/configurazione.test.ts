// Le intestazioni fisse di next.config.ts. La CSP con il solo frame-ancestors vale solo per i
// percorsi che il proxy non vede (file statici, icone, robots.txt, manifesto): sulle pagine la
// scrive il proxy, con il nonce, e una seconda intestazione con lo stesso nome dipenderebbe
// dall'ordine in cui la piattaforma le applica. I percorsi si confrontano con il matcher di Next
// (getPathMatch, come per le regole di next.config) e con config.matcher di src/proxy.ts.
// Lo schema FatturaPA nel pacchetto: le chiavi di outputFileTracingIncludes si confrontano con le
// voci vere dell'app, come fa il build.
import { readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { modifyRouteRegex } from "next/dist/lib/redirect-status";
import { normalizeAppPath } from "next/dist/shared/lib/router/utils/app-paths";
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

/**
 * Il picomatch compilato dentro Next, lo stesso che usa il build (senza tipi, per questo con
 * require): niente librerie in più, e il confronto è quello vero.
 */
const picomatch = createRequire(__filename)("next/dist/compiled/picomatch") as (
  glob: string,
  opzioni: { dot: boolean; contains: boolean },
) => (percorso: string) => boolean;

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
  const inclusi = () => configurazione(PHASE_DEVELOPMENT_SERVER).outputFileTracingIncludes ?? {};

  /** Le pagine e le rotte dell'app con il nome che dà loro il build: «app/(interno)/fatture/[id]/page». */
  async function vociDellApp(): Promise<string[]> {
    const file = await readdir(path.join(__dirname, "app"), { recursive: true });
    return file
      .map((nome) => nome.split(path.sep).join("/"))
      .filter((nome) => /(^|\/)(page|route)\.tsx?$/.test(nome))
      .map((nome) => `app/${nome.replace(/\.tsx?$/, "")}`)
      .sort();
  }

  // Le voci che validano un file FatturaPA (validaFatturaPA, anche dallo SDI simulato): la scheda della
  // fattura, con le azioni Emetti e Invia allo SDI, e il download. Tutte le altre sotto /fatture
  // importano le stesse azioni. Nessun'altra rotta valida (lo controlla chi aggiunge una rotta che lo fa).
  const VALIDANO = ["app/(interno)/fatture/[id]/page", "app/(interno)/fatture/[id]/xml/route"];

  it("build con webpack: gli schemi vanno a tutte e sole le voci sotto /fatture (picomatch «contains», come collect-build-traces.js)", async () => {
    const voci = await vociDellApp();
    expect(voci).toEqual(expect.arrayContaining(VALIDANO));
    const conSchemi: string[] = [];
    for (const voce of voci) {
      // Il build confronta normalizeAppPath del nome della voce, che tiene il prefisso: «/app/fatture/[id]».
      const rotta = normalizeAppPath(voce);
      const chiavi = Object.keys(inclusi()).filter((chiave) => picomatch(chiave, { dot: true, contains: true })(rotta));
      for (const chiave of chiavi) expect(inclusi()[chiave], voce).toEqual(SCHEMA_FATTURAPA);
      if (chiavi.length > 0) conSchemi.push(voce);
    }
    // Con «contains» la chiave «/fatture» prenderebbe anche una rotta futura che contiene /fatture
    // altrove: nessun danno (qualche file in più nel pacchetto), ma questa prova lo fa notare.
    expect(conSchemi).toEqual(voci.filter((voce) => voce.startsWith("app/(interno)/fatture/")));
  });

  // La regola dei documenti di Next (next/dist/docs/app/api-reference/config/next-config-js/output.md):
  // picomatch sul percorso della rotta («/products/[id]»), tutto intero; è quella che dovrebbe seguire
  // Turbopack, il build di next build in Next 16, che però si verifica solo dopo un build, nei file
  // .nft.json. In più un glob dove «/fatture/**» vuole almeno un segmento dopo (node:path): con
  // picomatch prende anche «/fatture», con altri motori no, e per questo c'è anche la chiave «/fatture».
  it("anche su tutto il percorso della rotta: con picomatch, come dicono i documenti di Next, e con un glob più severo", async () => {
    for (const voce of await vociDellApp()) {
      const rotta = normalizeAppPath(voce.slice("app".length));
      const confronti: [string, (chiave: string) => boolean][] = [
        ["picomatch", (chiave) => picomatch(chiave, { dot: true, contains: false })(rotta)],
        ["severo", (chiave) => path.posix.matchesGlob(rotta, chiave)],
      ];
      for (const [nome, vale] of confronti) {
        const chiavi = Object.keys(inclusi()).filter(vale);
        if (voce.startsWith("app/(interno)/fatture/")) {
          expect(chiavi, `${nome} ${rotta}`).not.toEqual([]);
          for (const chiave of chiavi) expect(inclusi()[chiave], `${nome} ${rotta}`).toEqual(SCHEMA_FATTURAPA);
        } else {
          expect(chiavi, `${nome} ${rotta}`).toEqual([]);
        }
      }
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
