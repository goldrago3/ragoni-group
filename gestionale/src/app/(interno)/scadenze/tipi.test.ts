import { describe, expect, it } from "vitest";
import { indirizzoRiferimento, indirizzoVoce, leggiLegame } from "./tipi";

const ID = "00000000-0000-4000-8000-0000000000aa";
const ALTRO = "00000000-0000-4000-8000-0000000000bb";

describe("collegamenti dello scadenzario", () => {
  it("ogni voce porta alla sua scheda; la scadenza scritta a mano alla propria", () => {
    const voce = (riferimento: string, fonte = "altro") => ({ riferimento, riferimento_id: ID, fonte, fonte_id: ALTRO });
    expect(indirizzoVoce(voce("operazione", "scadenze"))).toBe(`/scadenze/${ALTRO}`);
    expect(indirizzoVoce(voce("fattura", "fatture"))).toBe(`/fatture/${ID}`);
    expect(indirizzoVoce(voce("operazione", "flussi"))).toBe(`/operazioni/${ID}`);
    expect(indirizzoVoce(voce("cantiere", "pagamenti"))).toBe(`/cantieri/${ID}`);
    expect(indirizzoVoce(voce("bene", "lotti"))).toBe(`/immobili/${ID}`);
    expect(indirizzoVoce(voce("incarico", "incarichi_tranche"))).toBe(`/renovation/incarichi/${ID}`);
    expect(indirizzoVoce(voce("cliente", "clienti_renovation"))).toBe(`/renovation/clienti/${ID}`);
    expect(indirizzoVoce(voce("sconosciuto"))).toBeNull();
  });

  it("il codice in piccolo porta solo a operazioni, cantieri e immobili", () => {
    expect(indirizzoRiferimento({ riferimento: "bene", riferimento_id: ID })).toBe(`/immobili/${ID}`);
    expect(indirizzoRiferimento({ riferimento: "fattura", riferimento_id: ID })).toBeNull();
  });

  it("il legame scelto nel modulo: vuoto, valido o sbagliato", () => {
    expect(leggiLegame(undefined)).toEqual({});
    expect(leggiLegame(`cantiere:${ID}`)).toEqual({ cantiereId: ID });
    expect(leggiLegame(`bene:${ID}`)).toEqual({ beneId: ID });
    expect(leggiLegame(`operazione:${ID}`)).toEqual({ operazioneId: ID });
    expect(leggiLegame("persona:123")).toBeNull();
  });
});
