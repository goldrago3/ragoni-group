import { describe, expect, it } from "vitest";
import { base32, codicePerPasso, daBase32, nuovoSegreto, verificaCodice } from "./totp";

// Vettori di prova dell'RFC 6238 (SHA1, segreto «12345678901234567890»), troncati a 6 cifre.
const SEGRETO_RFC = base32(Buffer.from("12345678901234567890"));

describe("TOTP", () => {
  it("riproduce i vettori dell'RFC 6238", () => {
    expect(codicePerPasso(SEGRETO_RFC, Math.floor(59 / 30))).toBe("287082");
    expect(codicePerPasso(SEGRETO_RFC, Math.floor(1111111109 / 30))).toBe("081804");
    expect(codicePerPasso(SEGRETO_RFC, Math.floor(1234567890 / 30))).toBe("005924");
    expect(codicePerPasso(SEGRETO_RFC, Math.floor(2000000000 / 30))).toBe("279037");
  });

  it("base32 va e torna", () => {
    const segreto = nuovoSegreto();
    expect(base32(daBase32(segreto))).toBe(segreto);
  });

  it("accetta il codice del passo attuale e di quelli vicini, non di quelli lontani", () => {
    const adesso = 1_800_000_000_000;
    const passo = Math.floor(adesso / 30_000);
    expect(verificaCodice(SEGRETO_RFC, codicePerPasso(SEGRETO_RFC, passo), adesso)).toBe(passo);
    expect(verificaCodice(SEGRETO_RFC, codicePerPasso(SEGRETO_RFC, passo - 1), adesso)).toBe(passo - 1);
    expect(verificaCodice(SEGRETO_RFC, codicePerPasso(SEGRETO_RFC, passo + 3), adesso)).toBeNull();
    expect(verificaCodice(SEGRETO_RFC, "12345", adesso)).toBeNull();
    expect(verificaCodice(SEGRETO_RFC, "abcdef", adesso)).toBeNull();
  });
});
