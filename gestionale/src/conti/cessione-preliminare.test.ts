import { describe, expect, it } from "vitest";
import { calcolaRoi, type InputCalcoloRoi } from "./calcolo-roi";
import { calcolaCessionePreliminare, type InputCessionePreliminare } from "./cessione-preliminare";
import type { ParametriCalcoloRoi } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { SCENARI_ROI } from "./tipi";

const PARAMETRI: ParametriCalcoloRoi = PARAMETRI_ESEMPIO;

// Caso inventato. Parametri di esempio: agenzia d'acquisto 3%, di vendita 2%, tasso 3,5%, acconto 80%.
const ACQUISTO: InputCalcoloRoi = {
  immobile: "Bifamiliare di prova, Via Inventata 9",
  superfici: { commerciali: 150 },
  regime: "impresa_iva",
  canale: "mercato_libero",
  prezzoAcquisto: 200000,
  durataMesi: { target: 12, migliore: 9 },
  notaioOneriAsta: 3000,
  opere: 60000,
  imprevisti: 6000,
  tecnicoPratiche: 4000,
  altriCosti: { altroForfait: 5000 },
  unitaFinali: [
    { nome: "A", mq: 80, prezzo: 190000 },
    { nome: "B", mq: 70, prezzo: 170000 },
  ],
};
const CESSIONE: InputCessionePreliminare = { caparra: 20000, notaioRegistrazione: 2000, utileMinimo: 30000 };

function presente(valore: number | null | undefined, cosa = "il valore"): number {
  if (valore === null || valore === undefined) throw new Error(`${cosa} è null: doveva essere calcolato`);
  return valore;
}

describe("cessione del preliminare: il blocco del foglio", () => {
  const risultato = calcolaCessionePreliminare(ACQUISTO, CESSIONE, PARAMETRI);
  const target = risultato.scenari.target;
  // Vendita 360.000; cantiere 70.000 (anticipato all'80%); altri costi 5.000; denaro 3,5% × 12 / 12.
  const AGENZIA = 200000 * 0.03;
  const PROVVIGIONE_VENDITA = 360000 * 0.02;
  const DENARO = (0.035 * 12) / 12;

  it("senza errori, con i dati letti", () => {
    expect(risultato.controlli).toEqual([]);
    expect(risultato.attiva).toBe(true);
    expect(risultato).toMatchObject({ caparra: 20000, notaioRegistrazione: 2000, utileMinimo: 30000 });
  });

  it("prezzo d'acquisto, di vendita e della cessione (vendita − acquisto)", () => {
    expect(target.prezzoAcquisto).toBe(200000);
    expect(target.prezzoVendita).toBe(360000);
    expect(target.prezzoCessione).toBe(160000);
    expect(risultato.scenari.migliore.prezzoVendita).toBe(375000); // 197.500 + 177.500 (+3% per eccesso ai 2.500)
  });

  it("lavori e cantiere = opere + imprevisti + tecnico + altri costi", () => {
    expect(target.lavoriCantiere).toBe(75000);
  });

  it("agenzie, notaio e costo del denaro", () => {
    const esposto = 20000 + AGENZIA + 2000 + 70000 * 0.8 + 5000;
    expect(target.agenzieNotaioDenaro).toBeCloseTo(AGENZIA + PROVVIGIONE_VENDITA + 2000 + esposto * DENARO, 9);
  });

  it("utile della cessione = prezzo della cessione − lavori e cantiere − agenzie, notaio e denaro", () => {
    expect(target.utile).toBeCloseTo(160000 - 75000 - presente(target.agenzieNotaioDenaro), 9);
  });

  it("cassa alla firma (caparra + agenzia + notaio) e cassa totale con i lavori", () => {
    expect(target.cassaAllaFirma).toBeCloseTo(20000 + AGENZIA + 2000, 9);
    expect(target.cassaTotale).toBeCloseTo(20000 + AGENZIA + 2000 + 75000, 9);
  });

  it("prezzo max del preliminare: a quel prezzo l'utile della cessione vale l'utile minimo", () => {
    const prezzoMax = presente(target.prezzoMaxPreliminare, "prezzo max");
    const numeratore = 360000 - 2000 - 75000 - PROVVIGIONE_VENDITA - DENARO * (20000 + 2000 + 70000 * 0.8 + 5000) - 30000;
    expect(prezzoMax).toBeCloseTo(numeratore / (1 + 0.03 * (1 + DENARO)), 9);
    const al = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, prezzoAcquisto: prezzoMax }, PARAMETRI);
    expect(Math.abs(presente(al.scenari.target.utile) - 30000)).toBeLessThan(1e-6);
    // Sopra il prezzo max l'utile scende sotto il minimo, e lo si dice.
    const sopra = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, prezzoAcquisto: prezzoMax + 5000 }, PARAMETRI);
    expect(sopra.controlli.map((controllo) => controllo.codice)).toEqual(["utile_sotto_minimo"]);
  });

  it("il BEST usa la sua vendita, i suoi mesi e lo stesso preliminare", () => {
    const migliore = risultato.scenari.migliore;
    const denaro = (0.035 * 9) / 12;
    const esposto = 20000 + AGENZIA + 2000 + 70000 * 0.8 + 5000;
    expect(migliore.agenzieNotaioDenaro).toBeCloseTo(AGENZIA + 375000 * 0.02 + 2000 + esposto * denaro, 9);
    expect(presente(migliore.utile)).toBeGreaterThan(presente(target.utile));
    expect(presente(migliore.prezzoMaxPreliminare)).toBeGreaterThan(presente(target.prezzoMaxPreliminare));
  });
});

describe("cessione del preliminare: se la cessione salta e compriamo noi", () => {
  const risultato = calcolaCessionePreliminare(ACQUISTO, CESSIONE, PARAMETRI);
  const conto = calcolaRoi(ACQUISTO, PARAMETRI);

  it("il conto economico è quello dell'acquisto allo stesso prezzo", () => {
    expect(risultato.conto).toEqual(conto);
  });

  it("utile, cassa e ROI: il notaio del preliminare è una spesa in più", () => {
    for (const scenario of SCENARI_ROI) {
      const acquisto = conto.scenari[scenario];
      const salta = risultato.scenari[scenario].seSalta;
      expect(salta.utile).toBeCloseTo(presente(acquisto.utile) - 2000, 9);
      expect(salta.cassaTotale).toBeCloseTo(presente(acquisto.cashOut) + 2000, 9);
      expect(salta.cassaInPiu).toBeCloseTo(presente(salta.cassaTotale) - presente(risultato.scenari[scenario].cassaTotale), 9);
      expect(salta.roi).toBeCloseTo((presente(acquisto.utile) - 2000) / (presente(acquisto.speseTotali) + 2000), 12);
    }
  });
});

describe("cessione del preliminare: il prezzo del preliminare", () => {
  it("predefinito quello dell'acquisto; se la cessione ne scrive uno, il conto si rifà a quello", () => {
    const suo = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, prezzoAcquisto: { target: 210000, migliore: 205000 } }, PARAMETRI);
    expect(suo.scenari.target.prezzoAcquisto).toBe(210000);
    expect(suo.scenari.migliore.prezzoAcquisto).toBe(205000);
    expect(suo.conto.scenari.target.voci.prezzoAcquisto).toBe(210000);
    expect(suo.conto.scenari.target.voci.imposte).toBeCloseTo(210000 * 0.1 + 600, 9);
    expect(suo.conto).toEqual(calcolaRoi({ ...ACQUISTO, prezzoAcquisto: { target: 210000, migliore: 205000 } }, PARAMETRI));
    // Scritto solo per uno scenario: l'altro resta quello dell'acquisto.
    const soloTarget = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, prezzoAcquisto: { target: 210000, migliore: null } }, PARAMETRI);
    expect(soloTarget.scenari.migliore.prezzoAcquisto).toBe(200000);
  });

  it("il prezzo max del preliminare non dipende dal prezzo scritto", () => {
    const a = calcolaCessionePreliminare(ACQUISTO, CESSIONE, PARAMETRI).scenari.target.prezzoMaxPreliminare;
    const b = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, prezzoAcquisto: 150000 }, PARAMETRI).scenari.target.prezzoMaxPreliminare;
    expect(b).toBe(a);
  });
});

describe("cessione del preliminare: vuoti e dati sbagliati", () => {
  it("senza caparra (vuota o zero) il blocco resta vuoto, come nel foglio; il conto c'è lo stesso", () => {
    for (const caparra of [null, 0]) {
      const spenta = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, caparra }, PARAMETRI);
      expect(spenta.attiva).toBe(false);
      expect(spenta.controlli).toEqual([]);
      for (const scenario of SCENARI_ROI) {
        const { scenario: _scenario, seSalta, ...blocco } = spenta.scenari[scenario];
        expect(Object.values(blocco).every((valore) => valore === null)).toBe(true);
        expect(Object.values(seSalta).every((valore) => valore === null)).toBe(true);
      }
      expect(spenta.conto.scenari.target.roi).not.toBeNull();
    }
  });

  it("senza utile minimo non c'è prezzo max; notaio vuoto conta zero", () => {
    const risultato = calcolaCessionePreliminare(ACQUISTO, { caparra: 20000 }, PARAMETRI);
    expect(risultato.scenari.target.prezzoMaxPreliminare).toBeNull();
    expect(risultato.scenari.target.cassaAllaFirma).toBeCloseTo(20000 + 6000, 9);
    expect(risultato.scenari.target.seSalta.utile).toBeCloseTo(presente(risultato.conto.scenari.target.utile), 9);
  });

  it("senza prezzo o senza vendita: niente prezzo della cessione né utile, ma il prezzo max sì", () => {
    const senzaPrezzo = calcolaCessionePreliminare({ ...ACQUISTO, prezzoAcquisto: null }, CESSIONE, PARAMETRI);
    expect(senzaPrezzo.scenari.target).toMatchObject({ prezzoAcquisto: null, prezzoCessione: null, utile: null, cassaAllaFirma: null });
    expect(senzaPrezzo.scenari.target.lavoriCantiere).toBe(75000);
    expect(senzaPrezzo.scenari.target.prezzoMaxPreliminare).not.toBeNull();
    const senzaVendita = calcolaCessionePreliminare({ ...ACQUISTO, unitaFinali: [] }, CESSIONE, PARAMETRI);
    expect(senzaVendita.scenari.target).toMatchObject({ prezzoVendita: null, prezzoCessione: null, utile: null, prezzoMaxPreliminare: null });
  });

  it("caparra, notaio o utile minimo scritti male: errore, e la cessione non si calcola", () => {
    const risultato = calcolaCessionePreliminare(
      ACQUISTO,
      { caparra: -5, notaioRegistrazione: "duemila" as unknown as number, utileMinimo: Number.NaN },
      PARAMETRI,
    );
    expect(risultato.attiva).toBe(false);
    expect(risultato.controlli).toEqual([
      expect.objectContaining({
        codice: "dati_non_validi",
        livello: "errore",
        messaggio: expect.stringContaining("caparra, notaio e registrazione del preliminare e utile minimo"),
      }),
    ]);
  });

  it("caparra oltre il prezzo e utile minimo irraggiungibile: avvisi", () => {
    const oltre = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, caparra: 250000 }, PARAMETRI);
    expect(oltre.controlli.map((controllo) => controllo.codice)).toContain("caparra_oltre_prezzo");
    const irraggiungibile = calcolaCessionePreliminare(ACQUISTO, { ...CESSIONE, utileMinimo: 900000 }, PARAMETRI);
    expect(presente(irraggiungibile.scenari.target.prezzoMaxPreliminare)).toBeLessThan(0);
    expect(irraggiungibile.controlli.map((controllo) => controllo.codice)).toContain("utile_minimo_non_raggiungibile");
  });

  it("parametri non validi: niente eccezioni, niente cessione", () => {
    const risultato = calcolaCessionePreliminare(ACQUISTO, CESSIONE, null as unknown as ParametriCalcoloRoi);
    expect(risultato.attiva).toBe(false);
    expect(risultato.conto.esito).toBe("incompleto");
    expect(risultato.scenari.target.utile).toBeNull();
  });
});
