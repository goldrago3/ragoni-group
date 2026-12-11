import { describe, expect, it } from "vitest";
import { dividiNomeCognome } from "./nome";
import { numeroBozza, postoNellaSerie, prossimoNumero } from "./numerazione";
import { calcolaTotali, decimali, importoRiga } from "./totali";

describe("totali della fattura", () => {
  it("una riga al 22%", () => {
    const t = calcolaTotali([{ quantita: 1, prezzoUnitario: 1000, aliquotaIva: 22 }]);
    expect(t).toMatchObject({ imponibile: 1000, iva: 220, totale: 1220, ritenuta: 0, nettoAPagare: 1220 });
    expect(t.riepiloghi).toEqual([{ aliquota: 22, natura: null, riferimentoNormativo: null, imponibile: 1000, imposta: 220 }]);
  });

  it("quantità con decimali: l'importo della riga si arrotonda al centesimo, a metà lontano da zero", () => {
    expect(importoRiga({ quantita: 2.5, prezzoUnitario: 10.01 })).toBe(25.03); // 25,025
    expect(importoRiga({ quantita: 3, prezzoUnitario: 0.1 })).toBe(0.3);
    expect(importoRiga({ quantita: 1, prezzoUnitario: -50 })).toBe(-50);
  });

  it("l'IVA si calcola sul totale di ogni aliquota, non riga per riga", () => {
    // Tre righe da 0,03 € al 22%: riga per riga 0,0066 → 0,01 ciascuna, 0,03 in tutto; sul totale
    // dell'aliquota 0,09 × 22% = 0,0198 → 0,02, come lo ricalcola lo SDI.
    const t = calcolaTotali([
      { quantita: 1, prezzoUnitario: 0.03, aliquotaIva: 22 },
      { quantita: 1, prezzoUnitario: 0.03, aliquotaIva: 22 },
      { quantita: 1, prezzoUnitario: 0.03, aliquotaIva: 22 },
    ]);
    expect(t.iva).toBe(0.02);
  });

  it("aliquote diverse e una riga senza IVA con la natura: un riepilogo ciascuna", () => {
    const t = calcolaTotali([
      { quantita: 2, prezzoUnitario: 500, aliquotaIva: 22 },
      { quantita: 1, prezzoUnitario: 300, aliquotaIva: 10 },
      { quantita: 1, prezzoUnitario: 200, aliquotaIva: 0, natura: "N4", riferimentoNormativo: "Esente art. 10 DPR 633/72" },
      { quantita: 1, prezzoUnitario: 100, aliquotaIva: 22 },
    ]);
    expect(t.imponibile).toBe(1600);
    expect(t.iva).toBe(242 + 30);
    expect(t.totale).toBe(1872);
    expect(t.riepiloghi.map((r) => [r.aliquota, r.natura, r.imponibile, r.imposta])).toEqual([
      [22, null, 1100, 242],
      [10, null, 300, 30],
      [0, "N4", 200, 0],
    ]);
  });

  it("la ritenuta toglie dal netto, non dal totale", () => {
    const t = calcolaTotali([{ quantita: 1, prezzoUnitario: 1000, aliquotaIva: 22 }], 200);
    expect(t).toMatchObject({ totale: 1220, ritenuta: 200, nettoAPagare: 1020 });
  });

  it("senza righe, tutto a zero", () => {
    expect(calcolaTotali([])).toMatchObject({ imponibile: 0, iva: 0, totale: 0, riepiloghi: [] });
  });
});

describe("numerazione delle fatture emesse", () => {
  it("il prossimo numero della serie della società e dell'anno", () => {
    expect(prossimoNumero("R", 2026, [])).toBe("R1/2026");
    expect(prossimoNumero("R", 2026, ["R1/2026", "R3/2026", "R2/2026"])).toBe("R4/2026");
    // Altre serie, altri anni e numeri scritti a mano non contano.
    expect(prossimoNumero("R", 2026, ["G7/2026", "R9/2025", "15", "BOZZA-AB12CD34"])).toBe("R1/2026");
    expect(postoNellaSerie("R12/2026", "R", 2026)).toBe(12);
    expect(postoNellaSerie("R012/2026", "R", 2026)).toBeNull();
  });

  it("il numero provvisorio della bozza", () => {
    expect(numeroBozza("1a2b3c4d-0000-4000-8000-000000000000")).toBe("BOZZA-1A2B3C4D");
  });
});

describe("nome e cognome per il file FatturaPA", () => {
  it("l'ultima parola è il cognome, con le particelle che la precedono", () => {
    expect(dividiNomeCognome("Mario Esempio")).toEqual({ nome: "Mario", cognome: "Esempio" });
    expect(dividiNomeCognome("Gian Marco Finto")).toEqual({ nome: "Gian Marco", cognome: "Finto" });
    expect(dividiNomeCognome("Maria De Prova")).toEqual({ nome: "Maria", cognome: "De Prova" });
    expect(dividiNomeCognome("Anna della Esempio")).toEqual({ nome: "Anna", cognome: "della Esempio" });
    expect(dividiNomeCognome("  Luisa   Van   Der   Finto ")).toEqual({ nome: "Luisa", cognome: "Van Der Finto" });
  });

  it("una parola sola non si divide", () => {
    expect(dividiNomeCognome("Esempio")).toBeNull();
    expect(dividiNomeCognome("   ")).toBeNull();
  });
});

describe("decimali scritti", () => {
  it("conta le cifre dopo la virgola come le ha scritte chi compila, anche con l'esponente", () => {
    expect(decimali(1.255)).toBe(3);
    expect(decimali(1.005)).toBe(3);
    expect(decimali(1.26)).toBe(2);
    expect(decimali(0.29)).toBe(2);
    expect(decimali(-0.5)).toBe(1);
    expect(decimali(1000)).toBe(0);
    expect(decimali(0.123456)).toBe(6);
    expect(decimali(123456789.12)).toBe(2);
    expect(decimali(1e-7)).toBe(7);
    expect(decimali(1.5e-7)).toBe(8);
    expect(decimali(Number.NaN)).toBe(0);
  });
});
