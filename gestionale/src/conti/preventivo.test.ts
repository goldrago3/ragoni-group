import { describe, expect, it } from "vitest";
import type { ParametriCalcoloRoi } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { calcolaPreventivo, NOMI_VOCI_PREVENTIVO, VOCI_PREVENTIVO, type InputPreventivo, type RisultatoPreventivo } from "./preventivo";
import { ETICHETTA_STIMA_FISCALE, SCENARI_ROI } from "./tipi";

const PARAMETRI: ParametriCalcoloRoi = PARAMETRI_ESEMPIO;

// Caso inventato. Parametri di esempio: provvigioni 3% e 2%, soglie 22% e 18%.
const BASE: InputPreventivo = {
  immobile: "Bilocale di prova, Via Finta 12",
  prezzoAcquisto: 60000,
  regime: "privato_seconda_casa",
  renditaCatastale: null,
  canale: "mercato_libero",
  durataMesi: 8,
  vendita: { target: 120000, migliore: 126000 },
  voci: {
    opere: 20000,
    bagnoImpianti: 6000,
    imprevisti: { target: 3000, migliore: 2000 },
    puliziaApePratiche: 1200,
    arretratiCondominio: 800,
    notaioFormalita: 2000,
    altro: 0,
  },
};

const codici = (risultato: RisultatoPreventivo): string[] => risultato.controlli.map((controllo) => controllo.codice);

function presente(valore: number | null | undefined, cosa = "il valore"): number {
  if (valore === null || valore === undefined) throw new Error(`${cosa} è null: doveva essere calcolato`);
  return valore;
}

describe("Calcolo ROI preventivo: le righe del foglio", () => {
  const risultato = calcolaPreventivo(BASE, PARAMETRI);
  const target = risultato.scenari.target;
  // Imposte stimate sul prezzo: 60.000 × 9% + 100. Agenzia 3%. Voci del TARGET: 33.000.
  const IMPOSTE = 60000 * 0.09 + 100;
  const SPESE = 60000 + IMPOSTE + 1800 + 33000 + 2400;

  it("sette voci scritte a mano, nell'ordine del foglio", () => {
    expect(VOCI_PREVENTIVO.map((voce) => NOMI_VOCI_PREVENTIVO[voce])).toEqual([
      "Opere / rinfrescata",
      "Bagno, impianti, scaldabagno",
      "Imprevisti",
      "Pulizia, APE, pratiche",
      "Arretrati condominio",
      "Compenso delegato / notaio e formalità",
      "Altro",
    ]);
  });

  it("imposte e provvigioni", () => {
    expect(target.prezzoAcquisto).toBe(60000);
    expect(target.imposte).toBeCloseTo(IMPOSTE, 9);
    expect(target.provvigioneAcquisto).toBeCloseTo(1800, 9);
    expect(target.provvigioneVendita).toBeCloseTo(2400, 9);
    expect(risultato.scenari.migliore.provvigioneVendita).toBeCloseTo(126000 * 0.02, 9);
  });

  it("spese totali, utile lordo e ROI", () => {
    expect(target.speseTotali).toBeCloseTo(SPESE, 9);
    expect(target.utile).toBeCloseTo(120000 - SPESE, 9);
    expect(target.roi).toBeCloseTo((120000 - SPESE) / SPESE, 12);
  });

  it("capitale impiegato = spese senza la provvigione di vendita; ROE annuo su quello", () => {
    expect(target.capitaleImpiegato).toBeCloseTo(SPESE - 2400, 9);
    expect(target.roeAnnuo).toBeCloseTo((1 + (120000 - SPESE) / (SPESE - 2400)) ** (12 / 8) - 1, 12);
    expect(target.durataMesi).toBe(8);
  });

  it("niente oneri finanziari, acconto opere o imposta sull'utile: il tasso e l'acconto non contano", () => {
    const altri: ParametriCalcoloRoi = {
      ...PARAMETRI,
      calcolo: { ...PARAMETRI.calcolo, tassoDenaroAnnuo: 0.2, accontoOpere: { tipo: "percentuale", valore: 0.1 }, impostaUtile: 0.5 },
    };
    expect(calcolaPreventivo(BASE, altri).scenari).toEqual(risultato.scenari);
  });

  it("le due colonne usano la loro vendita e i loro imprevisti; l'esito è quello del TARGET", () => {
    const migliore = risultato.scenari.migliore;
    expect(migliore.voci.imprevisti).toBe(2000);
    expect(migliore.speseTotali).toBeCloseTo(60000 + IMPOSTE + 1800 + 32000 + 2520, 9);
    // TARGET al 17,0%: sotto il 18%. BEST al 23,7%: sopra il 22%.
    expect(target.esito).toBe("sotto_target");
    expect(migliore.esito).toBe("in_target");
    expect(risultato.esito).toBe("sotto_target");
    expect(risultato.controlli.filter((controllo) => controllo.livello === "errore")).toEqual([]);
    expect(codici(risultato)).toEqual(["senza_rendita"]);
  });

  it("porta l'etichetta fiscale e i parametri usati", () => {
    expect(risultato.etichettaFiscale).toBe(ETICHETTA_STIMA_FISCALE);
    expect(risultato.parametriValidiDal).toEqual({ calcolo: "2026-01-01", imposte: "2026-01-01" });
    expect(risultato.parametri).toMatchObject({ provvigioneAcquisto: 0.03, provvigioneVendita: 0.02, roiOffertaMax: 0.22, roiPrezzoLimite: 0.18 });
  });
});

describe("Calcolo ROI preventivo: parametri, regimi e canale", () => {
  it("provvigioni e soglie si possono cambiare per il singolo preventivo", () => {
    const risultato = calcolaPreventivo({ ...BASE, parametri: { provvigioneAcquisto: 0, provvigioneVendita: 0.01, roiOffertaMax: 0.15, roiPrezzoLimite: 0.1 } }, PARAMETRI);
    expect(risultato.scenari.target.provvigioneAcquisto).toBe(0);
    expect(risultato.scenari.target.provvigioneVendita).toBeCloseTo(1200, 9);
    expect(risultato.esito).toBe("in_target");
  });

  it("all'asta la provvigione d'acquisto predefinita è zero", () => {
    expect(calcolaPreventivo({ ...BASE, canale: "asta" }, PARAMETRI).scenari.target.provvigioneAcquisto).toBe(0);
  });

  it("le imposte seguono il regime, come nel Definitivo", () => {
    const imposte = (dati: Partial<InputPreventivo>): number | null => calcolaPreventivo({ ...BASE, ...dati }, PARAMETRI).scenari.target.imposte;
    expect(imposte({ renditaCatastale: 500 })).toBeCloseTo(500 * 126 * 0.09 + 100, 9);
    expect(imposte({ regime: "privato_prima_casa", renditaCatastale: 300 })).toBeCloseTo(1000 + 100, 9);
    expect(imposte({ regime: "impresa_iva" })).toBeCloseTo(60000 * 0.1 + 600, 9);
    expect(imposte({ regime: "impresa_iva_4" })).toBeCloseTo(60000 * 0.04 + 600, 9);
  });
});

describe("Calcolo ROI preventivo: vuoti e dati sbagliati", () => {
  it("una voce vuota conta zero nel totale, con l'avviso", () => {
    const risultato = calcolaPreventivo({ ...BASE, voci: { opere: 20000 } }, PARAMETRI);
    expect(risultato.scenari.target.voci.bagnoImpianti).toBeNull();
    expect(risultato.scenari.target.speseTotali).toBeCloseTo(60000 + 5500 + 1800 + 20000 + 2400, 9);
    expect(codici(risultato)).toContain("voci_non_compilate");
    expect(risultato.esito).not.toBe("incompleto");
  });

  it("senza prezzo, vendita o durata: errori, esito incompleto, niente conti a zero", () => {
    const senzaPrezzo = calcolaPreventivo({ ...BASE, prezzoAcquisto: null }, PARAMETRI);
    expect(senzaPrezzo.esito).toBe("incompleto");
    for (const scenario of SCENARI_ROI) {
      expect(senzaPrezzo.scenari[scenario].speseTotali).toBeNull();
      expect(senzaPrezzo.scenari[scenario].roi).toBeNull();
    }
    const senzaVendita = calcolaPreventivo({ ...BASE, vendita: { target: null, migliore: 126000 } }, PARAMETRI);
    expect(senzaVendita.scenari.target.esito).toBeNull();
    expect(senzaVendita.scenari.target.utile).toBeNull();
    expect(senzaVendita.scenari.migliore.esito).toBe("in_target");
    expect(senzaVendita.esito).toBe("incompleto");
    const senzaDurata = calcolaPreventivo({ ...BASE, durataMesi: null }, PARAMETRI);
    expect(senzaDurata.scenari.target.roi).not.toBeNull();
    expect(senzaDurata.scenari.target.roeAnnuo).toBeNull();
    expect(senzaDurata.esito).toBe("incompleto");
    expect(codici(calcolaPreventivo({ ...BASE, durataMesi: 0 }, PARAMETRI))).toContain("durata_non_positiva");
  });

  it("testo al posto dei numeri: errore, e i totali non si calcolano", () => {
    const risultato = calcolaPreventivo({ ...BASE, voci: { ...BASE.voci, opere: "ventimila" as never } }, PARAMETRI);
    expect(risultato.scenari.target.speseTotali).toBeNull();
    expect(risultato.controlli).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ codice: "dati_non_validi", messaggio: expect.stringContaining("Opere / rinfrescata") }),
      ]),
    );
    expect(risultato.esito).toBe("incompleto");
  });

  it("parametri non validi o regime sconosciuto: niente eccezioni", () => {
    const rotti = calcolaPreventivo(BASE, null as unknown as ParametriCalcoloRoi);
    expect(codici(rotti)).toContain("parametri_non_validi");
    expect(rotti.parametri).toBeNull();
    expect(rotti.scenari.target.speseTotali).toBeNull();
    expect(rotti.esito).toBe("incompleto");
    const regime = calcolaPreventivo({ ...BASE, regime: "castello" as never }, PARAMETRI);
    expect(codici(regime)).toContain("dati_non_validi");
    expect(regime.scenari.target.imposte).toBeNull();
  });

  it("si perde tutto il capitale: ROE annuo −100%, come nel foglio", () => {
    // Tutta la vendita va in provvigione: l'utile è il capitale impiegato col segno meno.
    const disastro = calcolaPreventivo({ ...BASE, vendita: 1000, parametri: { provvigioneVendita: 1 } }, PARAMETRI);
    expect(disastro.scenari.target.utile).toBeCloseTo(-presente(disastro.scenari.target.capitaleImpiegato), 9);
    expect(disastro.scenari.target.roeAnnuo).toBe(-1);
    expect(disastro.scenari.target.esito).toBe("sotto_target");
  });
});
