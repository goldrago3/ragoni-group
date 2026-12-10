import { describe, expect, it } from "vitest";
import { avanzamentoNelTempo, calcolaMargine, giorniFra, type DatiMargine } from "./margine";

// Il cantiere A dei dati di prova: budget 120.000, computo 1.000 + 9.000, preventivo scelto da
// 95.000 (contro uno da 105.000 non scelto), SAL 1 approvato da 20.000, variante proposta da 3.500.
const CANTIERE_A: DatiMargine = {
  budget: 120_000,
  computo: [
    { id: "v1", importo: 1_000, prezzoRiferimento: 25 },
    { id: "v2", importo: 9_000, prezzoRiferimento: 9_000 },
  ],
  preventivi: [
    { id: "p1", stato: "scelto", importo: 95_000 },
    { id: "p2", stato: "ricevuto", importo: 105_000 },
  ],
  vociPreventivi: [
    { preventivoId: "p1", computoVoceId: "v1", importo: 1_000 },
    { preventivoId: "p2", computoVoceId: "v1", importo: 1_200 },
  ],
  varianti: [{ stato: "proposta", importo: 3_500 }],
  sal: [
    { id: "s1", stato: "approvato", importo: 20_000, ritenuta: 0 },
    { id: "s2", stato: "bozza", importo: 5_000, ritenuta: 0 },
  ],
  vociSal: [{ salId: "s1", computoVoceId: null, importo: 20_000, percentuale: null }],
  pagamenti: [
    { salId: "s1", stato: "previsto", importo: 20_000 },
    { salId: null, stato: "previsto", importo: 2_000 },
  ],
  inizio: null,
  fine: null,
  oggi: "2026-12-09",
};

describe("margine del cantiere", () => {
  it("budget, contratto, margine e varianti come rischio", () => {
    const m = calcolaMargine(CANTIERE_A);
    expect(m.budget).toBe(120_000);
    expect(m.computo).toBe(10_000);
    expect(m.contratto).toBe(95_000);
    expect(m.baseSpesa).toBe("contratto");
    expect(m.spesaPrevista).toBe(95_000);
    expect(m.margine).toBe(25_000);
    expect(m.variantiProposte).toBe(3_500);
    expect(m.margineConProposte).toBe(21_500);
    expect(m.scostamentoContratto).toBe(85_000);
  });

  it("SAL approvati, pagato e residuo: le bozze non contano", () => {
    const m = calcolaMargine(CANTIERE_A);
    expect(m.salApprovati).toBe(20_000);
    expect(m.pagato).toBe(0);
    expect(m.previsto).toBe(22_000);
    expect(m.residuoSal).toBe(20_000);
    expect(m.avanzamentoEconomico).toBeCloseTo(20_000 / 95_000, 10);
  });

  it("scostamento per voce: contratto contro computo, solo i preventivi scelti", () => {
    const m = calcolaMargine(CANTIERE_A);
    expect(m.voci).toEqual([
      { computoVoceId: "v1", computo: 1_000, contratto: 1_000, scostamento: 0, maturato: 0, avanzamento: null },
      { computoVoceId: "v2", computo: 9_000, contratto: null, scostamento: null, maturato: 0, avanzamento: null },
    ]);
    expect(m.scostamentoVoci).toBe(0);
  });

  it("le varianti approvate entrano nella spesa e riducono il margine", () => {
    const m = calcolaMargine({ ...CANTIERE_A, varianti: [{ stato: "approvata", importo: 3_500 }, { stato: "approvata", importo: -500 }, { stato: "respinta", importo: 9_999 }] });
    expect(m.variantiApprovate).toBe(3_000);
    expect(m.spesaPrevista).toBe(98_000);
    expect(m.margine).toBe(22_000);
    expect(m.margineConProposte).toBe(22_000);
  });

  it("senza preventivo scelto la spesa si stima dal computo, e si dice", () => {
    const m = calcolaMargine({ ...CANTIERE_A, preventivi: [{ id: "p2", stato: "ricevuto", importo: 105_000 }] });
    expect(m.contratto).toBeNull();
    expect(m.baseSpesa).toBe("computo");
    expect(m.spesaPrevista).toBe(10_000);
    expect(m.margine).toBe(110_000);
    expect(m.scostamentoContratto).toBeNull();
  });

  it("senza budget il margine è mancante, non zero", () => {
    const m = calcolaMargine({ ...CANTIERE_A, budget: null });
    expect(m.margine).toBeNull();
    expect(m.margineConProposte).toBeNull();
  });

  it("senza computo né contratto non c'è spesa prevista", () => {
    const m = calcolaMargine({ ...CANTIERE_A, computo: [], preventivi: [], vociPreventivi: [] });
    expect(m.spesaPrevista).toBeNull();
    expect(m.baseSpesa).toBeNull();
    expect(m.avanzamentoEconomico).toBeNull();
  });

  it("pagamenti: gli annullati non contano, i pagati riducono il residuo dei SAL", () => {
    const m = calcolaMargine({
      ...CANTIERE_A,
      sal: [{ id: "s1", stato: "approvato", importo: 20_000, ritenuta: 1_000 }],
      pagamenti: [
        { salId: "s1", stato: "pagato", importo: 12_000 },
        { salId: "s1", stato: "annullato", importo: 7_000 },
        { salId: null, stato: "pagato", importo: 2_000 },
      ],
    });
    expect(m.pagato).toBe(14_000);
    expect(m.ritenute).toBe(1_000);
    expect(m.residuoSal).toBe(7_000);
  });

  it("voci fuori computo e avanzamento dai SAL approvati", () => {
    const m = calcolaMargine({
      ...CANTIERE_A,
      vociPreventivi: [
        { preventivoId: "p1", computoVoceId: "v1", importo: 1_100 },
        { preventivoId: "p1", computoVoceId: null, importo: 400 },
      ],
      vociSal: [
        { salId: "s1", computoVoceId: "v1", importo: 440, percentuale: 40 },
        { salId: "s2", computoVoceId: "v1", importo: 660, percentuale: 100 },
      ],
    });
    expect(m.fuoriComputo).toBe(400);
    expect(m.voci[0]).toMatchObject({ contratto: 1_100, scostamento: 100, maturato: 440, avanzamento: 0.4 });
  });

  it("avanzamento economico contro temporale", () => {
    const m = calcolaMargine({ ...CANTIERE_A, inizio: "2026-10-01", fine: "2027-01-29", oggi: "2026-12-10" });
    expect(m.giorniTotali).toBe(120);
    expect(m.giorniTrascorsi).toBe(70);
    expect(m.avanzamentoTemporale).toBeCloseTo(70 / 120, 10);
    expect(m.scarto).toBeCloseTo(20_000 / 95_000 - 70 / 120, 10);
  });

  it("una voce del computo senza prezzo è mancante: niente scostamenti falsi né spesa da un computo incompleto", () => {
    // Computo: una voce da 1.000 e una senza prezzo; preventivo scelto da 3.000 (1.000 + 2.000).
    const dati: DatiMargine = {
      ...CANTIERE_A,
      budget: 10_000,
      computo: [
        { id: "v1", importo: 1_000, prezzoRiferimento: 25 },
        { id: "v2", importo: 0, prezzoRiferimento: null },
      ],
      preventivi: [{ id: "p1", stato: "scelto", importo: 3_000 }],
      vociPreventivi: [
        { preventivoId: "p1", computoVoceId: "v1", importo: 1_000 },
        { preventivoId: "p1", computoVoceId: "v2", importo: 2_000 },
      ],
      varianti: [],
    };
    const m = calcolaMargine(dati);
    expect(m).toMatchObject({
      computo: 1_000,
      vociSenzaPrezzo: 1,
      computoCompleto: false,
      contratto: 3_000,
      spesaPrevista: 3_000,
      margine: 7_000,
      // Non +2.000 (+200%): sul totale il confronto col computo incompleto non si fa.
      scostamentoContratto: null,
      scostamentoPercentuale: null,
      // Sulle voci con il prezzo lo scostamento c'è, ed è zero.
      scostamentoVoci: 0,
    });
    expect(m.voci[1]).toEqual({ computoVoceId: "v2", computo: null, contratto: 2_000, scostamento: null, maturato: 0, avanzamento: null });

    // Senza preventivo scelto la spesa non si stima da un computo incompleto: margine mancante.
    const senzaScelta = calcolaMargine({ ...dati, preventivi: [{ id: "p1", stato: "ricevuto", importo: 3_000 }] });
    expect(senzaScelta).toMatchObject({ baseSpesa: "computo", spesaPrevista: null, margine: null, margineConProposte: null, avanzamentoEconomico: null });

    // Nessuna voce con il prezzo: il computo è mancante, non zero.
    const senzaPrezzi = calcolaMargine({ ...dati, computo: [{ id: "v2", importo: 0, prezzoRiferimento: null }] });
    expect(senzaPrezzi.computo).toBeNull();
    expect(senzaPrezzi.computoCompleto).toBe(false);
    expect(calcolaMargine({ ...dati, computo: [] }).computo).toBeNull();
  });
});

describe("tempo", () => {
  it("giorni tra due date, anche a cavallo di anni e mesi corti", () => {
    expect(giorniFra("2026-02-27", "2026-03-01")).toBe(2);
    expect(giorniFra("2026-12-31", "2027-01-01")).toBe(1);
    expect(giorniFra("2026-03-01", "2026-02-27")).toBe(-2);
    expect(giorniFra("2026-02-30", "2026-03-01")).toBeNull();
  });

  it("prima dell'inizio è 0, dopo la fine è 1, senza date è mancante", () => {
    expect(avanzamentoNelTempo("2026-10-01", "2026-10-31", "2026-09-15").frazione).toBe(0);
    expect(avanzamentoNelTempo("2026-10-01", "2026-10-31", "2026-11-15").frazione).toBe(1);
    expect(avanzamentoNelTempo(null, "2026-10-31", "2026-10-15").frazione).toBeNull();
    expect(avanzamentoNelTempo("2026-10-31", "2026-10-01", "2026-10-15").frazione).toBeNull();
    expect(avanzamentoNelTempo("2026-10-01", "2026-10-01", "2026-10-01").frazione).toBe(1);
  });
});
