// Prove dell'area del cliente di Ragoni Renovation (src/server/moduli/area-cliente.ts) sul
// database di prova: il cliente legge solo i cantieri dove è il committente (un id d'altri
// riporta al suo), mai i SAL in bozza né il diario non reso visibile a lui; chi non è cliente non
// legge niente da qui.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cantieriDelCliente, datiCantiereCliente, documentiCantiereCliente } from "@/server/moduli/area-cliente";
import { CANTIERI } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

beforeAll(async () => {
  await preparaModuli();
});
afterAll(chiudiModuli);

describe("area del cliente", () => {
  it("il cliente vede il suo cantiere e niente di quello che non è per lui", async () => {
    const cliente = utenteDiProva("cliente");
    const suoi = await cantieriDelCliente(cliente);
    expect(suoi.map((c) => c.id)).toContain(CANTIERI.a);
    const dati = await datiCantiereCliente(cliente, CANTIERI.a);
    expect(dati?.cantiere.id).toBe(CANTIERI.a);
    expect(dati?.sal.every((s) => s.stato !== "bozza")).toBe(true);
    expect(dati?.pagamenti.every((p) => p.stato !== "annullato")).toBe(true);
    // Le chiavi che arrivano alla pagina: niente note, nota del direttore o ritenuta.
    for (const s of dati?.sal ?? []) expect(Object.keys(s).sort()).toEqual(["al", "dal", "data", "id", "importo", "impresa", "numero", "stato"]);
    for (const d of await documentiCantiereCliente(cliente, CANTIERI.a)) expect(d.tipo).not.toBe("foto");
  });

  it("un altro cliente non arriva al cantiere: l'id chiesto non è suo", async () => {
    const altro = utenteDiProva("cliente2");
    expect((await cantieriDelCliente(altro)).map((c) => c.id)).not.toContain(CANTIERI.a);
    const dati = await datiCantiereCliente(altro, CANTIERI.a);
    expect(dati?.cantiere.id ?? null).not.toBe(CANTIERI.a);
    expect(await documentiCantiereCliente(altro, CANTIERI.a)).toEqual([]);
  });

  it("chi non è cliente non legge da qui", async () => {
    for (const chi of ["socio", "investitore", "tecnico"] as const) {
      expect(await cantieriDelCliente(utenteDiProva(chi)), chi).toEqual([]);
      expect(await datiCantiereCliente(utenteDiProva(chi)), chi).toBeNull();
    }
  });
});
