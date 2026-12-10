import { describe, expect, it } from "vitest";
import { diagramma, periodo, SCALA } from "./cronoprogramma";

describe("periodo del cronoprogramma", () => {
  it("va dalla prima all'ultima data, anche degli estremi del cantiere", () => {
    const attivita = [
      { id: "a", inizio: "2026-03-10", fine: "2026-03-20", completamento: 0 },
      { id: "b", inizio: null, fine: "2026-04-05", completamento: 0 },
    ];
    expect(periodo(attivita)).toEqual({ inizio: "2026-03-10", fine: "2026-04-05" });
    expect(periodo(attivita, ["2026-03-01", null])).toEqual({ inizio: "2026-03-01", fine: "2026-04-05" });
  });
  it("senza date non c'è periodo, e le barre restano senza misura (mancante, non zero)", () => {
    const d = diagramma([{ id: "a", inizio: null, fine: null, completamento: 30 }], "2026-03-01");
    expect(d.inizio).toBeNull();
    expect(d.barre[0]).toEqual({ id: "a", x: null, larghezza: null, fatta: null, inRitardo: false });
  });
});

describe("barre", () => {
  const attivita = [
    { id: "prima", inizio: "2026-01-01", fine: "2026-01-10", completamento: 50 },
    { id: "seconda", inizio: "2026-01-11", fine: "2026-01-20", completamento: 0 },
  ];
  it("le barre si dividono la scala in proporzione ai giorni", () => {
    const d = diagramma(attivita, "2026-01-05");
    const [prima, seconda] = d.barre;
    expect(prima?.x).toBe(0);
    expect(prima?.larghezza).toBeCloseTo(SCALA / 2);
    expect(prima?.fatta).toBeCloseTo(SCALA / 4);
    expect(seconda?.x).toBeCloseTo(SCALA / 2);
    expect((seconda?.x ?? 0) + (seconda?.larghezza ?? 0)).toBeCloseTo(SCALA);
  });
  it("oggi sta sulla scala solo dentro il periodo", () => {
    expect(diagramma(attivita, "2026-01-05").oggi).toBeCloseTo(SCALA * (4.5 / 20));
    expect(diagramma(attivita, "2026-02-05").oggi).toBeNull();
  });
  it("un'attività non finita con la fine passata è in ritardo; una fatta no", () => {
    const d = diagramma([...attivita, { id: "fatta", inizio: "2026-01-01", fine: "2026-01-03", completamento: 100 }], "2026-01-15");
    expect(d.barre.map((b) => [b.id, b.inRitardo])).toEqual([
      ["prima", true],
      ["seconda", false],
      ["fatta", false],
    ]);
  });
  it("un'attività con una data sola è lunga un giorno", () => {
    const d = diagramma([{ id: "x", inizio: "2026-01-01", fine: "2026-01-10", completamento: 0 }, { id: "y", inizio: null, fine: "2026-01-05", completamento: 0 }], "2026-01-01");
    expect(d.barre[1]?.larghezza).toBeCloseTo(SCALA / 10);
  });
  it("le tacche dei mesi cadono sui primi del mese", () => {
    const d = diagramma([{ id: "x", inizio: "2026-01-15", fine: "2026-04-10", completamento: 0 }], "2026-01-01");
    expect(d.mesi.map((m) => m.data)).toEqual(["2026-02-01", "2026-03-01", "2026-04-01"]);
  });
});
