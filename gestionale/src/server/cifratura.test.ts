import { describe, expect, it } from "vitest";
import { CHIAVE_DEMO, contestoContatto, creaCifratore, ErroreCifratura, leggiChiavi } from "./cifratura";

const CHIAVE_1 = Buffer.alloc(32, 1).toString("base64");
const CHIAVE_2 = Buffer.alloc(32, 2).toString("base64");

describe("cifratura AES-256-GCM", () => {
  const cifratore = creaCifratore(leggiChiavi(`1:${CHIAVE_1}`));
  const contesto = contestoContatto("iban", "00000000-0000-4000-8000-000000000001");

  it("cifra e decifra", () => {
    const cifrato = cifratore.cifra("IT00X0000000000000000000000", contesto);
    expect(cifrato).toMatch(/^v1:[\w-]+:[\w-]+:[\w-]+$/);
    expect(cifrato).not.toContain("IT00");
    expect(cifratore.decifra(cifrato, contesto)).toBe("IT00X0000000000000000000000");
  });

  it("lo stesso testo cifrato due volte dà risultati diversi (IV casuale)", () => {
    expect(cifratore.cifra("ABC", contesto)).not.toBe(cifratore.cifra("ABC", contesto));
  });

  it("un dato copiato su un'altra riga non si apre", () => {
    const cifrato = cifratore.cifra("RSSMRA00A00X000X", contesto);
    const altro = contestoContatto("iban", "00000000-0000-4000-8000-000000000002");
    expect(() => cifratore.decifra(cifrato, altro)).toThrow(ErroreCifratura);
  });

  it("un dato alterato non si apre", () => {
    const cifrato = cifratore.cifra("dato", contesto);
    const pezzi = cifrato.split(":");
    const dati = Buffer.from(pezzi[3] ?? "", "base64url");
    dati[0] = (dati[0] ?? 0) ^ 1;
    const alterato = [pezzi[0], pezzi[1], pezzi[2], dati.toString("base64url")].join(":");
    expect(() => cifratore.decifra(alterato, contesto)).toThrow(ErroreCifratura);
  });

  it("rotazione: si cifra con la chiave nuova e si leggono ancora i dati vecchi", () => {
    const vecchio = cifratore.cifra("dato vecchio", contesto);
    const ruotato = creaCifratore(leggiChiavi(`1:${CHIAVE_1},2:${CHIAVE_2}`));
    expect(ruotato.versioneAttuale).toBe(2);
    expect(ruotato.versioni).toEqual([2, 1]);
    expect(ruotato.decifra(vecchio, contesto)).toBe("dato vecchio");
    const ricifrato = ruotato.ricifra(vecchio, contesto);
    expect(ruotato.versione(ricifrato)).toBe(2);
    expect(ruotato.decifra(ricifrato, contesto)).toBe("dato vecchio");
    // Tolta la chiave 1, il dato ricifrato si legge ancora.
    const soloNuova = creaCifratore(leggiChiavi(`2:${CHIAVE_2}`));
    expect(soloNuova.decifra(ricifrato, contesto)).toBe("dato vecchio");
    expect(() => soloNuova.decifra(vecchio, contesto)).toThrow(/versione 1/);
  });

  it("rifiuta chiavi della lunghezza sbagliata o scritte male", () => {
    expect(() => leggiChiavi("1:" + Buffer.alloc(16).toString("base64"))).toThrow(/32 byte/);
    expect(() => leggiChiavi("chiave")).toThrow(ErroreCifratura);
    expect(() => leggiChiavi("")).toThrow(ErroreCifratura);
  });

  it("la chiave dimostrativa è valida", () => {
    expect(() => creaCifratore(leggiChiavi(CHIAVE_DEMO))).not.toThrow();
  });
});
