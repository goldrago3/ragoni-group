import { describe, expect, it } from "vitest";
import { arrotonda, decimaliUsati, euro, formatta, formattaEuro, leggiImporto, percentualeAlCentesimo, prodottoAlCentesimo } from "./importi";

/** Un importo che nelle prove deve esserci per forza. */
function importo(valore: number | string): bigint {
  const letto = leggiImporto(valore);
  if (letto === null) throw new Error(`Importo non valido: ${valore}`);
  return letto;
}

describe("importi esatti", () => {
  it("legge numeri e testi con il punto", () => {
    expect(formatta(importo("1250.5"), 2, 2)).toBe("1250.50");
    expect(formatta(importo(1250.5), 2, 2)).toBe("1250.50");
    expect(formatta(importo("-2.5"), 2, 2)).toBe("-2.50");
    expect(formatta(importo(1e-7), 2, 8)).toBe("0.0000001");
  });

  it("rifiuta virgole, testi e valori non finiti", () => {
    expect(leggiImporto("1,5")).toBeNull();
    expect(leggiImporto("mille")).toBeNull();
    expect(leggiImporto(Number.NaN)).toBeNull();
    expect(leggiImporto(Number.POSITIVE_INFINITY)).toBeNull();
    expect(leggiImporto(undefined)).toBeNull();
  });

  it("0,1 più 0,2 fa 0,30", () => {
    expect(importo(0.1) + importo(0.2)).toBe(importo("0.3"));
  });

  it("oltre l'ottavo decimale arrotonda", () => {
    expect(formatta(importo("0.123456785"), 2, 8)).toBe("0.12345679");
    expect(decimaliUsati(importo("45.50"))).toBe(1);
    expect(decimaliUsati(importo("3"))).toBe(0);
  });

  it("arrotonda al centesimo lontano da zero dal mezzo centesimo in su", () => {
    expect(formatta(arrotonda(importo("2.345"), 2), 2, 2)).toBe("2.35");
    expect(formatta(arrotonda(importo("-2.345"), 2), 2, 2)).toBe("-2.35");
    expect(formatta(arrotonda(importo("2.3449"), 2), 2, 2)).toBe("2.34");
  });

  it("quantità per prezzo e percentuali al centesimo", () => {
    expect(formatta(prodottoAlCentesimo(importo(3), importo("0.333")), 2, 2)).toBe("1.00");
    expect(formatta(prodottoAlCentesimo(importo(2), importo(45.5)), 2, 2)).toBe("91.00");
    expect(formatta(percentualeAlCentesimo(importo(91), importo(22)), 2, 2)).toBe("20.02");
    expect(formatta(percentualeAlCentesimo(importo("0.05"), importo(10)), 2, 2)).toBe("0.01");
    expect(formatta(percentualeAlCentesimo(importo("-0.05"), importo(10)), 2, 2)).toBe("-0.01");
  });

  it("scrive gli importi per il file e per le persone", () => {
    expect(formatta(importo(1250), 2, 2)).toBe("1250.00");
    expect(formatta(importo("12.5"), 2, 8)).toBe("12.50");
    expect(formattaEuro(importo("1234.56"))).toBe("1.234,56 €");
    expect(formattaEuro(euro(7747, 2))).toBe("77,47 €");
  });
});
