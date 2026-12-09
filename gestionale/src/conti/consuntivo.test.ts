import { describe, expect, it } from "vitest";
import { calcolaConsuntivo } from "./consuntivo";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { ETICHETTA_STIMA_FISCALE } from "./tipi";

// Imposta sull'utile di ESEMPIO: 24%.
const PARAMETRI = PARAMETRI_ESEMPIO.calcolo;

describe("consuntivo", () => {
  it("utile, ROI, ROE annuo e ROE netto realizzati", () => {
    const risultato = calcolaConsuntivo({ speseTotali: 250000, incassi: 300000, cashOut: 200000, mesi: 12 }, PARAMETRI);
    expect(risultato.etichettaFiscale).toBe(ETICHETTA_STIMA_FISCALE);
    expect(risultato.utile).toBe(50000);
    expect(risultato.roi).toBeCloseTo(0.2, 12);
    expect(risultato.roeAnnuo).toBeCloseTo(0.25, 12);
    expect(risultato.utileNetto).toBeCloseTo(38000, 9);
    expect(risultato.roeNettoAnnuo).toBeCloseTo(0.19, 12);
    expect(risultato.scostamenti).toBeNull();
    expect(risultato.controlli).toEqual([]);
  });

  it("il ROE annuo è composto sui mesi effettivi", () => {
    const risultato = calcolaConsuntivo({ speseTotali: 250000, incassi: 300000, cashOut: 200000, mesi: 18 }, PARAMETRI);
    expect(risultato.roeAnnuo).toBeCloseTo(1.25 ** (12 / 18) - 1, 12);
  });

  it("scostamenti dal previsto", () => {
    const risultato = calcolaConsuntivo(
      { speseTotali: 250000, incassi: 300000, cashOut: 200000, mesi: 12 },
      PARAMETRI,
      { utile: 60000, roi: 0.25, roeAnnuo: null },
    );
    expect(risultato.scostamenti?.utile).toBe(-10000);
    expect(risultato.scostamenti?.roi).toBeCloseTo(-0.05, 12);
    expect(risultato.scostamenti?.roeAnnuo).toBeNull();
  });

  it("una perdita non paga imposte", () => {
    const risultato = calcolaConsuntivo({ speseTotali: 250000, incassi: 200000, cashOut: 200000, mesi: 12 }, PARAMETRI);
    expect(risultato.utile).toBe(-50000);
    expect(risultato.utileNetto).toBe(-50000);
    expect(risultato.roi).toBeCloseTo(-0.2, 12);
  });

  it("dati mancanti: null, non zero", () => {
    const risultato = calcolaConsuntivo({ speseTotali: null, incassi: 300000, cashOut: null, mesi: 12 }, PARAMETRI);
    expect(risultato).toMatchObject({ utile: null, roi: null, roeAnnuo: null, utileNetto: null });
    expect(risultato.controlli).toEqual([
      expect.objectContaining({ codice: "dati_mancanti", livello: "errore", messaggio: "Mancano: spese totali e cash out." }),
    ]);
  });

  it("dati scritti male (testo, NaN, infinito, negativi): errore e null, mai un numero falso", () => {
    const risultato = calcolaConsuntivo(
      { speseTotali: Number.NaN, incassi: -5, cashOut: "molto" as unknown as number, mesi: Number.POSITIVE_INFINITY },
      PARAMETRI,
    );
    expect(risultato).toMatchObject({ utile: null, roi: null, roeAnnuo: null, utileNetto: null, roeNettoAnnuo: null });
    expect(risultato.controlli).toEqual([
      expect.objectContaining({
        codice: "dati_non_validi",
        livello: "errore",
        messaggio: "Non sono numeri validi: spese totali, cash out e mesi effettivi.",
      }),
      expect.objectContaining({ codice: "dati_non_validi", livello: "errore", messaggio: "Non possono essere negativi: incassi." }),
    ]);
  });

  it("imposta sull'utile dei parametri non valida: errore, utile netto e ROE netto null (il lordo resta)", () => {
    const dati = { speseTotali: 250000, incassi: 300000, cashOut: 200000, mesi: 12 };
    const rotti: unknown[] = [{ impostaUtile: Number.NaN }, { impostaUtile: 1.5 }, { impostaUtile: -0.1 }, { impostaUtile: "24%" }, {}, null];
    for (const parametri of rotti) {
      const risultato = calcolaConsuntivo(dati, parametri as typeof PARAMETRI);
      expect(risultato).toMatchObject({ utile: 50000, utileNetto: null, roeNettoAnnuo: null });
      expect(risultato.roeAnnuo).toBeCloseTo(0.25, 12);
      expect(risultato.controlli).toEqual([expect.objectContaining({ codice: "parametri_non_validi", livello: "errore" })]);
    }
    // Gli estremi 0% e 100% sono percentuali vere.
    expect(calcolaConsuntivo(dati, { impostaUtile: 0 }).utileNetto).toBe(50000);
    expect(calcolaConsuntivo(dati, { impostaUtile: 1 }).utileNetto).toBe(0);
  });

  it("previsione letta male: niente scostamenti; voci previste non valide: scostamento null", () => {
    const dati = { speseTotali: 250000, incassi: 300000, cashOut: 200000, mesi: 12 };
    expect(calcolaConsuntivo(dati, PARAMETRI, null as unknown as undefined).scostamenti).toBeNull();
    expect(calcolaConsuntivo(dati, PARAMETRI, "previsione" as unknown as undefined).scostamenti).toBeNull();
    const scostamenti = calcolaConsuntivo(dati, PARAMETRI, { utile: Number.NaN, roi: "0,2" as unknown as number }).scostamenti;
    expect(scostamenti).toEqual({ utile: null, roi: null, roeAnnuo: null });
  });

  it("durata zero e cash out non positivo: niente ROE annuo", () => {
    const zero = calcolaConsuntivo({ speseTotali: 250000, incassi: 300000, cashOut: 200000, mesi: 0 }, PARAMETRI);
    expect(zero.roeAnnuo).toBeNull();
    expect(zero.roi).toBeCloseTo(0.2, 12);
    expect(zero.controlli.map((controllo) => controllo.codice)).toEqual(["durata_non_positiva"]);
    const cassa = calcolaConsuntivo({ speseTotali: 250000, incassi: 300000, cashOut: 0, mesi: 12 }, PARAMETRI);
    expect(cassa.roeAnnuo).toBeNull();
    expect(cassa.controlli.map((controllo) => controllo.codice)).toEqual(["cash_out_non_positivo"]);
  });
});
