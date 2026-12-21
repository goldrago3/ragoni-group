import { describe, expect, it } from "vitest";
import { avanzamento, fasi, spesa, statoSalCliente, type AttivitaPerAvanzamento } from "./calcoli";

const a = (titolo: string, inizio: string | null, fine: string | null, completamento: number, stato: AttivitaPerAvanzamento["stato"] = "in_corso", fase: string | null = null): AttivitaPerAvanzamento => ({ titolo, fase, inizio, fine, completamento, stato });

describe("avanzamento", () => {
  it("senza attività non c'è", () => {
    expect(avanzamento([], "2026-12-21")).toBeNull();
  });

  it("pesato sui giorni quando tutte hanno le date, con il previsto a oggi", () => {
    // Demolizioni 10 giorni (fatte), impianti 20 giorni a metà tempo e al 25%.
    const r = avanzamento([a("Demolizioni", "2026-12-01", "2026-12-10", 100, "fatta"), a("Impianti", "2026-12-11", "2026-12-30", 25)], "2026-12-20");
    // Fatto: (100*10 + 25*20) / 30 = 50; previsto: (100*10 + 100*10) / 30 = 66,7 → 67.
    expect(r).toEqual({ realizzato: 50, previsto: 67, prossima: { titolo: "Impianti", data: "2026-12-30" } });
  });

  it("senza tutte le date: media alla pari e niente previsto; «fatta» vale 100", () => {
    expect(avanzamento([a("Demolizioni", null, null, 40, "fatta"), a("Massetti", null, null, 0, "da_fare")], "2026-12-20")).toEqual({
      realizzato: 50,
      previsto: null,
      prossima: { titolo: "Massetti", data: null },
    });
  });

  it("tutto finito: nessuna prossima tappa", () => {
    expect(avanzamento([a("Tutto", "2026-01-01", "2026-01-10", 100, "fatta")], "2026-12-20")?.prossima).toBeNull();
  });
});

describe("fasi", () => {
  it("raggruppa per fase nell'ordine del cronoprogramma", () => {
    expect(
      fasi([a("Smontaggi", null, null, 100, "fatta", "Demolizioni"), a("Tracce", null, null, 30, "in_corso", "Impianti"), a("Pavimenti", null, null, 0, "da_fare", "Finiture"), a("Rimozioni", null, null, 100, "fatta", "Demolizioni")]),
    ).toEqual([
      { nome: "Demolizioni", stato: "fatta" },
      { nome: "Impianti", stato: "inCorso" },
      { nome: "Finiture", stato: "daFare" },
    ]);
  });
});

describe("spesa", () => {
  it("preventivo più varianti approvate, meno il pagato", () => {
    expect(
      spesa(
        126400,
        [
          { importo: 4800, stato: "approvata" },
          { importo: -1900, stato: "proposta" },
        ],
        [
          { importo: 30000, stato: "pagato" },
          { importo: 12000, stato: "previsto" },
        ],
      ),
    ).toEqual({ preventivo: 126400, varianti: 4800, totale: 131200, pagato: 30000, resta: 101200 });
  });

  it("senza budget non si inventa un totale", () => {
    expect(spesa(null, [], [{ importo: 5000, stato: "pagato" }])).toEqual({ preventivo: null, varianti: 0, totale: null, pagato: 5000, resta: null });
  });
});

describe("statoSalCliente", () => {
  it("la bozza non arriva al cliente", () => {
    expect(statoSalCliente("bozza")).toBeNull();
    expect(statoSalCliente("presentato")).toBe("inControllo");
    expect(statoSalCliente("pagato")).toBe("pagato");
  });
});
