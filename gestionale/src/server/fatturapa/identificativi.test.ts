import { describe, expect, it } from "vitest";
import { IBAN_DI_PROVA } from "./dati-di-prova";
import {
  carattereControlloCodiceFiscale,
  cifraControlloPartitaIva,
  codiceFiscaleValido,
  ibanValido,
  normalizzaIban,
  normalizzaPartitaIva,
  partitaIvaValida,
} from "./identificativi";

// Tutti codici inventati (vedi dati-di-prova.ts): giusti nella forma, inesistenti nella realtà.

describe("partita IVA", () => {
  it("calcola la cifra di controllo", () => {
    expect(cifraControlloPartitaIva("1234567890")).toBe(3);
    expect(cifraControlloPartitaIva("0123456789")).toBe(7);
  });

  it("riconosce le partite IVA giuste e quelle sbagliate", () => {
    expect(partitaIvaValida("12345678903")).toBe(true);
    expect(partitaIvaValida("98765432103")).toBe(true);
    expect(partitaIvaValida("12345678904")).toBe(false);
    expect(partitaIvaValida("98765432104")).toBe(false);
    expect(partitaIvaValida("00000000000")).toBe(false);
    expect(partitaIvaValida("1234567890")).toBe(false);
    expect(partitaIvaValida("1234567890A")).toBe(false);
  });

  it("toglie spazi e prefisso IT", () => {
    expect(normalizzaPartitaIva("it 123 456 789 03")).toBe("12345678903");
    expect(normalizzaPartitaIva("IT12345678903")).toBe("12345678903");
  });
});

describe("codice fiscale", () => {
  it("riconosce i codici di persona con il carattere di controllo giusto", () => {
    expect(codiceFiscaleValido("SMPMRA80A01A000R")).toBe(true);
    expect(codiceFiscaleValido("PRVLRA85M41A000T")).toBe(true);
    expect(codiceFiscaleValido("SMPMRA80A01A000X")).toBe(false);
    expect(codiceFiscaleValido("smpmra80a01a000r")).toBe(false);
    expect(codiceFiscaleValido("SMPMRA80A01A000")).toBe(false);
  });

  it("ammette le lettere al posto delle cifre (omocodia)", () => {
    const primiQuindici = "SMPMRA80A01A00L";
    expect(carattereControlloCodiceFiscale(primiQuindici)).toBe("U");
    expect(codiceFiscaleValido(`${primiQuindici}U`)).toBe(true);
  });

  it("per società ed enti è numerico, con il controllo della partita IVA", () => {
    expect(codiceFiscaleValido("91234567898")).toBe(true);
    expect(codiceFiscaleValido("91234567890")).toBe(false);
  });
});

describe("IBAN", () => {
  it("controlla le cifre di controllo, anche con gli spazi", () => {
    expect(ibanValido(IBAN_DI_PROVA)).toBe(true);
    expect(ibanValido("it60 x054 2811 1010 0000 0123 456")).toBe(true);
    expect(ibanValido("IT60X0542811101000000123457")).toBe(false);
    expect(ibanValido("GB82WEST12345698765432")).toBe(true);
  });

  it("gli IBAN italiani hanno 27 caratteri", () => {
    expect(ibanValido("IT60X054281110100000012345")).toBe(false);
    expect(normalizzaIban(" it60 x054 ")).toBe("IT60X054");
  });
});
