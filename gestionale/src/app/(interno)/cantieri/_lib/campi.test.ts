import { describe, expect, it } from "vitest";
import type { BaseVoceSal, VoceSal } from "@/server/moduli/cantieri";
import { inCampo, righeSal } from "./campi";

describe("numeri nei campi dei moduli", () => {
  it("usa la virgola e lascia vuoto quello che manca", () => {
    expect(inCampo(1250.5)).toBe("1250,5");
    expect(inCampo(40)).toBe("40");
    expect(inCampo(-500)).toBe("-500");
    expect(inCampo(0)).toBe("0");
    expect(inCampo(null)).toBe("");
    expect(inCampo(undefined)).toBe("");
    expect(inCampo(Number.NaN)).toBe("");
  });
});

describe("righe del modulo del SAL", () => {
  const base: BaseVoceSal[] = [
    {
      computo_voce_id: "voce-1",
      categoria: "Demolizioni",
      descrizione: "Demolizione tramezzi di prova",
      unita_misura: "mq",
      quantita: 40,
      contratto: 10_000,
      precedente: 30,
      attuale: 50,
      importo_attuale: 2_000,
    },
    {
      computo_voce_id: "voce-2",
      categoria: "Impianti",
      descrizione: "Impianto finto",
      unita_misura: "a corpo",
      quantita: 1,
      contratto: null,
      precedente: null,
      attuale: null,
      importo_attuale: 1_500,
    },
  ];
  const voci: VoceSal[] = [
    { id: "s1", sal_id: "sal", computo_voce_id: "voce-1", descrizione: "Demolizione tramezzi di prova", percentuale: 50, importo: 2_000, posizione: 1 },
    { id: "s2", sal_id: "sal", computo_voce_id: null, descrizione: "Lavoro extra di prova", percentuale: null, importo: 300, posizione: 2 },
  ];

  it("una riga per lavorazione, con l'avanzamento già scritto e senza importo da scrivere se c'è il contratto", () => {
    const righe = righeSal(base, voci);
    expect(righe).toHaveLength(3);
    expect(righe[0]).toMatchObject({ computoVoceId: "voce-1", contratto: 10_000, precedente: 30, percentuale: "50", importoVoce: "" });
    expect(righe[1]).toMatchObject({ computoVoceId: "voce-2", contratto: null, percentuale: "", importoVoce: "1500" });
  });

  it("in fondo le voci fuori computo del SAL, con il loro importo", () => {
    const righe = righeSal(base, voci);
    expect(righe[2]).toEqual({ descrizione: "Lavoro extra di prova", contratto: null, precedente: null, percentuale: "", importoVoce: "300" });
  });

  it("per un SAL nuovo solo le lavorazioni del computo", () => {
    expect(righeSal([])).toEqual([]);
    expect(righeSal(base).map((r) => r.computoVoceId)).toEqual(["voce-1", "voce-2"]);
  });
});
