import { describe, expect, it } from "vitest";
import { raggruppaPrezzi, type PrezzoStorico } from "./prezzi";

function prezzo(parziale: Partial<PrezzoStorico> & Pick<PrezzoStorico, "id" | "prezzoUnitario" | "data">): PrezzoStorico {
  return {
    chiave: "demolizione tramezzi|mq",
    lavorazione: "Demolizione tramezzi",
    categoria: "Demolizioni",
    unitaMisura: "mq",
    impresaId: "imp-a",
    impresaNome: "Impresa Esempio",
    fonte: "preventivo",
    codiceRegionale: null,
    creatoIl: `${parziale.data}T10:00:00Z`,
    ...parziale,
  };
}

describe("prezziario con storico", () => {
  it("una serie per impresa, dal prezzo più vecchio al più recente, con l'andamento", () => {
    const [gruppo] = raggruppaPrezzi([
      prezzo({ id: "3", prezzoUnitario: 27.5, data: "2026-09-01" }),
      prezzo({ id: "1", prezzoUnitario: 25, data: "2026-01-10" }),
      prezzo({ id: "2", prezzoUnitario: 30, data: "2026-03-01", impresaId: "imp-b", impresaNome: "Impresa Finta" }),
    ]);
    expect(gruppo?.imprese.map((s) => [s.impresaNome, s.ultimo.prezzoUnitario, s.prezzi.length])).toEqual([
      ["Impresa Esempio", 27.5, 2],
      ["Impresa Finta", 30, 1],
    ]);
    expect(gruppo?.imprese[0]?.variazione).toBeCloseTo(0.1, 10);
    expect(gruppo?.imprese[1]?.variazione).toBeNull();
    expect(gruppo?.minimo).toBe(27.5);
    expect(gruppo?.aggiornato).toBe("2026-09-01");
  });

  it("il Prezzario regionale fa da riferimento e non entra tra le imprese", () => {
    const [gruppo] = raggruppaPrezzi([
      prezzo({ id: "r1", prezzoUnitario: 20, data: "2025-01-01", impresaId: null, impresaNome: null, fonte: "prezzario_regionale", codiceRegionale: "PR-01" }),
      prezzo({ id: "r2", prezzoUnitario: 22, data: "2026-01-01", impresaId: null, impresaNome: null, fonte: "prezzario_regionale", codiceRegionale: "PR-01" }),
      prezzo({ id: "1", prezzoUnitario: 27.5, data: "2026-02-01" }),
    ]);
    expect(gruppo?.riferimento?.ultimo.prezzoUnitario).toBe(22);
    expect(gruppo?.imprese).toHaveLength(1);
    expect(gruppo?.imprese[0]?.scartoRiferimento).toBeCloseTo(0.25, 10);
  });

  it("a parità di data vale il prezzo inserito dopo; i gruppi restano nell'ordine di arrivo", () => {
    const gruppi = raggruppaPrezzi([
      prezzo({ id: "x", chiave: "massetto|mq", lavorazione: "Massetto", prezzoUnitario: 18, data: "2026-05-01" }),
      prezzo({ id: "1", prezzoUnitario: 25, data: "2026-05-01", creatoIl: "2026-05-01T09:00:00Z" }),
      prezzo({ id: "2", prezzoUnitario: 26, data: "2026-05-01", creatoIl: "2026-05-01T11:00:00Z" }),
    ]);
    expect(gruppi.map((g) => g.lavorazione)).toEqual(["Massetto", "Demolizione tramezzi"]);
    expect(gruppi[1]?.imprese[0]?.ultimo.id).toBe("2");
    expect(gruppi[1]?.riferimento).toBeNull();
  });
});
