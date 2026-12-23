import { describe, expect, it } from "vitest";
import { dividiTitolo, indirizzoRiferimento, indirizzoVoce, leggiLegame, righeVoce } from "./tipi";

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

  it("il titolo si divide in che cosa e dove: la seconda parte va sotto, in piccolo", () => {
    expect(dividiTitolo("Fattura 45/2026 · Impianti Finti Srl")).toEqual({ cosa: "Fattura 45/2026", dove: "Impianti Finti Srl" });
    expect(dividiTitolo("Rata IMU")).toEqual({ cosa: "Rata IMU", dove: null });
    expect(dividiTitolo("Visita · Città Esempio - Via Finta 1 · ore 10")).toEqual({ cosa: "Visita", dove: "Città Esempio - Via Finta 1, ore 10" });
    expect(dividiTitolo("Chiamare il notaio · ")).toEqual({ cosa: "Chiamare il notaio", dove: null });
    expect(dividiTitolo(" · Solo il dove")).toEqual({ cosa: "· Solo il dove", dove: null });
  });

  it("le righe di una voce: niente scritto due volte", () => {
    const VIA = "Città Esempio - Via Finta 1 (Centro)";
    // La mossa su un immobile: il «dove» del titolo è il nome che sta già accanto al codice.
    expect(righeVoce({ tipo: "prossima_mossa", titolo: `Chiamare l'agente · ${VIA}`, codice: "ML-001", nome: VIA })).toEqual({
      principale: "Chiamare l'agente",
      dove: null,
      nome: VIA,
    });
    // La fattura senza immobile: sotto resta di chi è.
    expect(righeVoce({ tipo: "pagamento", titolo: "Fattura 45/2026 · Impianti Finti Srl", codice: null, nome: null })).toEqual({
      principale: "Fattura 45/2026",
      dove: "Impianti Finti Srl",
      nome: null,
    });
    // La fattura di un cantiere: di chi è, e il cantiere accanto al codice.
    expect(righeVoce({ tipo: "pagamento", titolo: "Fattura 45/2026 · Impianti Finti Srl", codice: "CA-001", nome: VIA })).toEqual({
      principale: "Fattura 45/2026",
      dove: "Impianti Finti Srl",
      nome: VIA,
    });
    // Asta, visita e termine: il titolo è solo il tipo, che è già nell'etichetta; in primo piano va l'immobile.
    expect(righeVoce({ tipo: "visita", titolo: "Visita", codice: "AS-001", nome: VIA })).toEqual({ principale: VIA, dove: null, nome: null });
    expect(righeVoce({ tipo: "asta_gara", titolo: `Asta · ${VIA}`, codice: "AS-001", nome: VIA })).toEqual({ principale: VIA, dove: null, nome: null });
    expect(righeVoce({ tipo: "asta_termine", titolo: "TERMINE OFFERTE", codice: "AS-001", nome: VIA })).toEqual({ principale: VIA, dove: null, nome: null });
    // Senza immobile da mettere al suo posto, il titolo resta com'è.
    expect(righeVoce({ tipo: "visita", titolo: "Visita", codice: null, nome: null })).toEqual({ principale: "Visita", dove: null, nome: null });
    // Il nome già nel titolo non si ripete; senza codice il nome non si scrive.
    expect(righeVoce({ tipo: "documento", titolo: `Rogito di ${VIA}`, codice: "OP-001", nome: VIA })).toEqual({
      principale: `Rogito di ${VIA}`,
      dove: null,
      nome: null,
    });
    expect(righeVoce({ tipo: "altro", titolo: "Rinnovo polizza", codice: null, nome: VIA })).toEqual({ principale: "Rinnovo polizza", dove: null, nome: null });
  });

  it("il legame scelto nel modulo: vuoto, valido o sbagliato", () => {
    expect(leggiLegame(undefined)).toEqual({});
    expect(leggiLegame(`cantiere:${ID}`)).toEqual({ cantiereId: ID });
    expect(leggiLegame(`bene:${ID}`)).toEqual({ beneId: ID });
    expect(leggiLegame(`operazione:${ID}`)).toEqual({ operazioneId: ID });
    expect(leggiLegame("persona:123")).toBeNull();
  });
});
