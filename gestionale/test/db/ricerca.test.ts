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
  const esito = await come<{ tipo: string; id: string; codice: string | null; titolo: string }>(pg, chi, sqlTesto, valori);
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
