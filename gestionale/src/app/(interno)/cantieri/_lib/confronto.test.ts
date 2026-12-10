import { describe, expect, it } from "vitest";
import { confrontaPreventivi } from "./confronto";

const COMPUTO = [
  { id: "v1", quantita: 40, importo: 1_000 },
  { id: "v2", quantita: 1, importo: 9_000 },
];

describe("preventivi a confronto", () => {
  it("per ogni voce i prezzi affiancati e il migliore evidenziato", () => {
    const c = confrontaPreventivi(
      COMPUTO,
      [
        { id: "a", stato: "scelto", importo: 95_000 },
        { id: "b", stato: "ricevuto", importo: 105_000 },
      ],
      [
        { preventivoId: "a", computoVoceId: "v1", quantita: null, prezzoUnitario: null, importo: 1_000 },
        { preventivoId: "b", computoVoceId: "v1", quantita: 40, prezzoUnitario: 30, importo: 1_200 },
        { preventivoId: "b", computoVoceId: "v2", quantita: 1, prezzoUnitario: 8_500, importo: 8_500 },
      ],
    );
    expect(c.colonne).toEqual(["a", "b"]);
    const [prima, seconda] = c.righe;
    expect(prima?.migliore).toBe(1_000);
    expect(prima?.celle).toEqual([
      { importo: 1_000, prezzoUnitario: 25, differenzaComputo: 0, migliore: true },
      { importo: 1_200, prezzoUnitario: 30, differenzaComputo: 200, migliore: false },
    ]);
    // Una sola impresa ha prezzato la voce: niente «migliore», non c'è confronto.
    expect(seconda?.celle).toEqual([null, { importo: 8_500, prezzoUnitario: 8_500, differenzaComputo: -500, migliore: false }]);
  });

  it("totali per impresa, con le voci prezzate e la differenza dal computo", () => {
    const c = confrontaPreventivi(
      COMPUTO,
      [
        { id: "a", stato: "ricevuto", importo: 9_800 },
        { id: "b", stato: "ricevuto", importo: 10_400 },
      ],
      [
        { preventivoId: "a", computoVoceId: "v1", quantita: null, prezzoUnitario: null, importo: 900 },
        { preventivoId: "a", computoVoceId: null, quantita: null, prezzoUnitario: null, importo: 300 },
        { preventivoId: "b", computoVoceId: "v2", quantita: null, prezzoUnitario: null, importo: 10_400 },
      ],
    );
    expect(c.computo).toBe(10_000);
    expect(c.totali).toEqual([
      { preventivoId: "a", dichiarato: 9_800, sommaVoci: 1_200, fuoriComputo: 300, vociPrezzate: 1, differenzaComputo: -200, migliore: true },
      { preventivoId: "b", dichiarato: 10_400, sommaVoci: 10_400, fuoriComputo: 0, vociPrezzate: 1, differenzaComputo: 400, migliore: false },
    ]);
  });

  it("richiesti e scartati non si confrontano; a pari prezzo sono migliori tutti e due", () => {
    const c = confrontaPreventivi(
      COMPUTO,
      [
        { id: "a", stato: "ricevuto", importo: 9_000 },
        { id: "b", stato: "scelto", importo: 9_000 },
        { id: "c", stato: "richiesto", importo: 0 },
        { id: "d", stato: "scartato", importo: 1 },
      ],
      [
        { preventivoId: "a", computoVoceId: "v1", quantita: null, prezzoUnitario: null, importo: 800 },
        { preventivoId: "b", computoVoceId: "v1", quantita: null, prezzoUnitario: null, importo: 800 },
        { preventivoId: "d", computoVoceId: "v1", quantita: null, prezzoUnitario: null, importo: 1 },
      ],
    );
    expect(c.colonne).toEqual(["a", "b"]);
    expect(c.righe[0]?.celle.map((cella) => cella?.migliore)).toEqual([true, true]);
    expect(c.totali.map((t) => t.migliore)).toEqual([true, true]);
  });

  it("più voci dell'impresa sulla stessa voce del computo si sommano", () => {
    const c = confrontaPreventivi(
      COMPUTO,
      [{ id: "a", stato: "ricevuto", importo: 1_500 }],
      [
        { preventivoId: "a", computoVoceId: "v1", quantita: 20, prezzoUnitario: 25, importo: 500 },
        { preventivoId: "a", computoVoceId: "v1", quantita: 20, prezzoUnitario: 50, importo: 1_000 },
      ],
    );
    expect(c.righe[0]?.celle[0]).toEqual({ importo: 1_500, prezzoUnitario: 37.5, differenzaComputo: 500, migliore: false });
  });

  it("una voce del computo senza prezzo: le imprese si confrontano, la differenza dal computo è mancante", () => {
    const c = confrontaPreventivi(
      [
        { id: "v1", quantita: 40, importo: 1_000 },
        { id: "v2", quantita: 1, importo: null },
      ],
      [
        { id: "a", stato: "scelto", importo: 3_000 },
        { id: "b", stato: "ricevuto", importo: 3_500 },
      ],
      [
        { preventivoId: "a", computoVoceId: "v1", quantita: null, prezzoUnitario: null, importo: 1_000 },
        { preventivoId: "a", computoVoceId: "v2", quantita: null, prezzoUnitario: null, importo: 2_000 },
        { preventivoId: "b", computoVoceId: "v2", quantita: null, prezzoUnitario: null, importo: 2_500 },
      ],
    );
    expect(c.computo).toBe(1_000);
    expect(c.vociSenzaPrezzo).toBe(1);
    expect(c.righe[0]?.celle[0]?.differenzaComputo).toBe(0);
    expect(c.righe[1]?.celle).toEqual([
      { importo: 2_000, prezzoUnitario: 2_000, differenzaComputo: null, migliore: true },
      { importo: 2_500, prezzoUnitario: 2_500, differenzaComputo: null, migliore: false },
    ]);
    // Sul totale niente «+2.000 rispetto al computo»: il computo è parziale.
    expect(c.totali.map((t) => t.differenzaComputo)).toEqual([null, null]);
    // Computo vuoto: niente totale né differenza, non «tutto il preventivo in più».
    const vuoto = confrontaPreventivi([], [{ id: "a", stato: "ricevuto", importo: 3_000 }], []);
    expect(vuoto.computo).toBeNull();
    expect(vuoto.totali[0]?.differenzaComputo).toBeNull();
  });
});
