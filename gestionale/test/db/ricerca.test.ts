// La ricerca globale sul database vero: parole in qualsiasi ordine, codici brevi, e ognuno
// trova solo ciò che le policy gli mostrano.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compila } from "@/server/db/sql";
import { queryRicerca } from "@/server/ricerca";
import { BENI, CANTIERI, come, creaDatabaseDiProva, type Chi } from "./aiuto";

let pg: PGlite;

beforeAll(async () => {
  pg = await creaDatabaseDiProva();
}, 60_000);

afterAll(async () => {
  await pg.close();
});

async function cerca(chi: Chi, testo: string) {
  const query = queryRicerca(testo);
  if (!query) return [];
  const { testo: sqlTesto, valori } = compila(query);
  const esito = await come<{ tipo: string; id: string; codice: string | null; titolo: string; dettaglio: string | null }>(pg, chi, sqlTesto, valori);
  expect(esito.errore).toBeNull();
  return esito.righe;
}

describe("ricerca globale sul database", () => {
  it("trova un immobile con le parole in qualsiasi ordine, ignorando via e di", async () => {
    const righe = await cerca("socio", "inventata borgo via 3");
    expect(righe.some((r) => r.tipo === "bene" && r.id === BENI.operazione)).toBe(true);
    // Lo stesso nome lo portano anche l'operazione e il cantiere nati da quell'immobile.
    expect(righe.map((r) => r.tipo)).toEqual(expect.arrayContaining(["bene", "operazione", "cantiere"]));
  });

  it("trova per codice breve, scritto in vari modi", async () => {
    const codici = await come<{ codice: string }>(pg, "socio", "select codice from public.beni where id = $1", [BENI.asta]);
    const codice = codici.righe[0]?.codice ?? "";
    const [prefisso, numero] = codice.split("-");
    for (const scritto of [codice, `${prefisso?.toLowerCase()}${Number(numero)}`, `${prefisso} ${numero}`]) {
      const righe = await cerca("socio", scritto);
      expect(righe[0]?.codice, scritto).toBe(codice);
    }
  });

  it("niente da cercare, niente query", () => {
    expect(queryRicerca("via di del")).toBeNull();
    expect(queryRicerca("   ")).toBeNull();
  });

  it("un tecnico trova solo i cantieri assegnati, un investitore non trova immobili", async () => {
    const tecnico = await cerca("tecnico_b", "esempio");
    expect(tecnico.filter((r) => r.tipo === "cantiere").every((r) => r.id !== CANTIERI.a)).toBe(true);
    const investitore = await cerca("investitore", "esempio");
    expect(investitore.filter((r) => r.tipo === "bene")).toEqual([]);
    const estraneo = await cerca("estraneo", "esempio");
    expect(estraneo).toEqual([]);
  });
});

// Gli id dei dati di prova (test/db/aiuto.ts): l'offerta 2026-001 accettata di Cliente Uno, con il
// suo incarico sul cantiere A; la 2026-002 in bozza di Cliente Due.
const OFFERTA_UNO = "91000000-0000-4000-8000-000000000001";
const OFFERTA_DUE = "91000000-0000-4000-8000-000000000002";
const INCARICO_UNO = "92000000-0000-4000-8000-000000000001";

function diTipo<R extends { tipo: string }>(righe: R[], ...tipi: string[]): R[] {
  return righe.filter((r) => tipi.includes(r.tipo));
}

describe("offerte, incarichi, fatture e documenti nella ricerca (0041)", () => {
  it("un'offerta si trova per numero, con il suo incarico; per cliente con le parole in qualsiasi ordine", async () => {
    const perNumero = await cerca("socio", "2026-001");
    expect(diTipo(perNumero, "offerta").map((r) => [r.id, r.codice, r.titolo])).toEqual([[OFFERTA_UNO, "2026-001", "Offerta 2026-001 · Cliente Uno Esempio"]]);
    expect(diTipo(perNumero, "incarico").map((r) => [r.id, r.titolo])).toEqual([[INCARICO_UNO, "Incarico di project management · Cliente Uno Esempio"]]);
    // Anche quella in bozza, per gli interni.
    expect(diTipo(await cerca("socio", "2026 002"), "offerta").map((r) => r.id)).toEqual([OFFERTA_DUE]);
    // «del» non conta; l'ordine delle parole nemmeno.
    expect(diTipo(await cerca("socio", "esempio offerta del cliente due"), "offerta").map((r) => r.id)).toEqual([OFFERTA_DUE]);
    const perServizio = await cerca("socio", "management uno incarico");
    expect(diTipo(perServizio, "incarico").map((r) => r.id)).toEqual([INCARICO_UNO]);
    // L'incarico si trova anche dal cantiere a cui è legato.
    const cantiere = await come<{ codice: string }>(pg, "socio", "select codice from public.cantieri where id = $1", [CANTIERI.a]);
    const codice = cantiere.righe[0]?.codice ?? "";
    expect(diTipo(await cerca("socio", `incarico ${codice}`), "incarico").map((r) => r.id)).toEqual([INCARICO_UNO]);
    expect(diTipo(perNumero, "incarico")[0]?.dettaglio).toContain(codice);
  });

  it("le fatture per numero e per controparte, con la controparte nel titolo", async () => {
    expect(diTipo(await cerca("socio", "A-15"), "fattura").map((r) => r.codice)).toEqual(["A-15"]);
    const perControparte = diTipo(await cerca("socio", "esempio impresa fattura"), "fattura");
    expect(perControparte.map((r) => [r.codice, r.titolo])).toEqual([["A-15", "Fattura A-15 · Impresa Esempio Srl"]]);
    expect(perControparte[0]?.dettaglio).toMatch(/^Ricevuta il \d{2}\/\d{2}\/\d{4}$/);
    const emessa = diTipo(await cerca("socio", "fattura cliente uno"), "fattura");
    expect(emessa.map((r) => r.titolo)).toEqual(["Fattura 1 · Cliente Uno Esempio"]);
    expect(emessa[0]?.dettaglio).toMatch(/^Emessa il /);
  });

  it("i documenti per titolo; quelli d'identità li trova solo l'amministratore", async () => {
    expect(diTipo(await cerca("socio", "cantiere planimetria"), "documento").map((r) => r.titolo)).toEqual(["Planimetria cantiere A"]);
    expect(diTipo(await cerca("socio", "documento identità investitore"), "documento")).toEqual([]);
    expect(diTipo(await cerca("admin", "documento identità investitore"), "documento").map((r) => r.titolo)).toEqual(["Documento identità investitore"]);
  });

  it("collaboratori, investitori, clienti ed estranei non trovano offerte, incarichi e fatture che non vedono", async () => {
    for (const chi of ["tecnico", "tecnico_b", "direttore", "impresa", "investitore", "cliente", "cliente2", "estraneo"] as const) {
      for (const testo of ["2026-001", "2026-002", "cliente uno esempio", "incarico management", "impresa esempio fattura"]) {
        const righe = await cerca(chi, testo);
        expect(diTipo(righe, "offerta", "incarico"), `${chi} cerca «${testo}»`).toEqual([]);
      }
    }
    // Il cliente trova la sua fattura emessa (la legge già, fatture_cliente), non la bozza
    // dell'altro cliente né quella ricevuta dall'impresa; gli altri nessuna.
    expect(diTipo(await cerca("cliente", "fattura"), "fattura").map((r) => r.codice)).toEqual(["1"]);
    expect(diTipo(await cerca("cliente2", "fattura"), "fattura")).toEqual([]);
    for (const chi of ["tecnico", "direttore", "impresa", "investitore", "estraneo"] as const) {
      expect(diTipo(await cerca(chi, "fattura"), "fattura"), chi).toEqual([]);
    }
    // Il tecnico del cantiere A trova la planimetria che può vedere, non il documento d'identità.
    expect(diTipo(await cerca("tecnico", "planimetria"), "documento").map((r) => r.titolo)).toEqual(["Planimetria cantiere A"]);
    expect(diTipo(await cerca("tecnico", "identità"), "documento")).toEqual([]);
  });
});
