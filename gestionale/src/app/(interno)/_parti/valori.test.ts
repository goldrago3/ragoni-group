// Prove delle regole pure condivise dai moduli (_parti/valori.ts): l'id dei campi a cui porta il
// riepilogo degli errori e il collegamento tel: dei telefoni.
import { describe, expect, it } from "vitest";
import { collegamentoTelefono, idCampo } from "./valori";

describe("idCampo", () => {
  it("dà l'id a cui porta il collegamento del riepilogo degli errori", () => {
    expect(idCampo("prezzoRichiesto")).toBe("campo-prezzoRichiesto");
    expect(idCampo("voci.opere.peggiore")).toBe("campo-voci.opere.peggiore");
  });
});

describe("collegamentoTelefono", () => {
  it("tel: con le sole cifre e il + iniziale", () => {
    expect(collegamentoTelefono("+39 000 0000003")).toBe("tel:+390000000003");
    expect(collegamentoTelefono("000-123.456")).toBe("tel:000123456");
  });

  it("niente collegamento se non sembra un numero: troppo corto, troppo lungo o vuoto", () => {
    expect(collegamentoTelefono("12345")).toBeNull();
    expect(collegamentoTelefono("1234567890123456")).toBeNull();
    expect(collegamentoTelefono(null)).toBeNull();
    expect(collegamentoTelefono(undefined)).toBeNull();
    expect(collegamentoTelefono("")).toBeNull();
  });
});
