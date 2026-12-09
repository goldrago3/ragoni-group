import { describe, expect, it } from "vitest";
import { IBAN_DI_PROVA } from "./dati-di-prova";
import {
  carattereControlloCodiceFiscale,
  cifraControlloPartitaIva,
  codiceFiscaleValido,
  emailContattiValida,
  formatoEmailSchema,
  ibanValido,
  identificativoIvaEstero,
  normalizzaIban,
  normalizzaPartitaIva,
  partitaIvaValida,
  pecValida,
  strutturaCodiceFiscaleValida,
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

  it("distingue la forma sbagliata dal carattere di controllo sbagliato", () => {
    // Una O al posto dello zero nell'anno: forma sbagliata.
    expect(strutturaCodiceFiscaleValida("SMPMRA8OA01A000R")).toBe(false);
    // Forma giusta, controllo sbagliato.
    expect(strutturaCodiceFiscaleValida("SMPMRA80A01A000X")).toBe(true);
    expect(codiceFiscaleValido("SMPMRA80A01A000X")).toBe(false);
  });
});

describe("identificativo IVA dei clienti esteri", () => {
  it("toglie il prefisso del paese, anche quando è diverso dal codice ISO", () => {
    expect(identificativoIvaEstero("FR12345678901", "FR")).toEqual({ paese: "FR", codice: "12345678901" });
    expect(identificativoIvaEstero("DE123456789", "DE")).toEqual({ paese: "DE", codice: "123456789" });
    // Senza prefisso resta com'è.
    expect(identificativoIvaEstero("123456789", "DE")).toEqual({ paese: "DE", codice: "123456789" });
    // Grecia: prefisso EL, nel file il codice ISO GR.
    expect(identificativoIvaEstero("EL123456789", "GR")).toEqual({ paese: "GR", codice: "123456789" });
    expect(identificativoIvaEstero("GR123456789", "GR")).toEqual({ paese: "GR", codice: "123456789" });
    // Irlanda del Nord: prefisso XI, paese XI; il resto del Regno Unito GB.
    expect(identificativoIvaEstero("XI123456789", "GB")).toEqual({ paese: "XI", codice: "123456789" });
    expect(identificativoIvaEstero("GB123456789", "GB")).toEqual({ paese: "GB", codice: "123456789" });
    // EL vale solo per la Grecia, XI solo per il Regno Unito.
    expect(identificativoIvaEstero("EL123456789", "CY")).toEqual({ paese: "CY", codice: "EL123456789" });
    expect(identificativoIvaEstero("XI123456789", "IE")).toEqual({ paese: "IE", codice: "XI123456789" });
  });
});

describe("indirizzi email", () => {
  it("PEC: il formato EmailType dello schema, con un dominio vero", () => {
    expect(pecValida("fatture@pec.cliente-esempio.example")).toBe(true);
    expect(pecValida("mario.rossi+fatture@pec.example.it")).toBe(true);
    for (const sbagliata of ["mario..rossi@pec.example.it", ".mario@pec.example.it", "mario.@pec.example.it", "a,b@pec.example.it", "mario@pec..example.it", "mario@localhost", "mario@[192.0.2.1]", "mario rossi@pec.example.it", "màrio@pec.example.it", "mario@pec.example.it."]) {
      expect(pecValida(sbagliata), sbagliata).toBe(false);
    }
    // Lo schema ammette anche un indirizzo tra parentesi quadre dopo la @, una PEC no.
    expect(formatoEmailSchema("mario@[192.0.2.1]")).toBe(true);
  });

  it("al massimo 256 caratteri, controllati prima del formato", () => {
    const lunga = `${"a".repeat(243)}@pec.example.it`;
    expect(lunga).toHaveLength(258);
    expect(pecValida(lunga)).toBe(false);
    expect(formatoEmailSchema(lunga)).toBe(false);
    expect(pecValida(`${"a".repeat(241)}@pec.example.it`)).toBe(true);
  });

  it("email dei contatti: da 7 a 256 caratteri, una @ e un punto dopo, niente spazi né caratteri invisibili", () => {
    expect(emailContattiValida("amministrazione@societa-di-prova.example")).toBe(true);
    expect(emailContattiValida("contabilità@società-di-prova.example")).toBe(true);
    for (const sbagliata of ["a@b.it", "senza-chiocciola.example", "due@@societa.example", "con spazio@societa.example", "amministrazione@societa", "ammin\u0001@societa.example", "ammin\uD800@societa.example", "ammin￾@societa.example"]) {
      expect(emailContattiValida(sbagliata), sbagliata).toBe(false);
    }
    expect(emailContattiValida(`${"a".repeat(250)}@b.example`)).toBe(false);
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
