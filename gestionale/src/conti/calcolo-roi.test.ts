import { describe, expect, it } from "vitest";
import { calcolaRoi, type InputCalcoloRoi, type RisultatoCalcoloRoi } from "./calcolo-roi";
import { REGIMI_ACQUISTO, type AccontoOpere, type ParametriCalcoloRoi } from "./parametri";
import { PARAMETRI_ESEMPIO } from "./parametri-esempio";
import { SCENARI, ETICHETTA_STIMA_FISCALE } from "./tipi";
import type { UnitaFinale } from "./vendite";

const PARAMETRI: ParametriCalcoloRoi = PARAMETRI_ESEMPIO;

// Un caso inventato, diverso dalle prove di accettazione.
const BASE: InputCalcoloRoi = {
  immobile: "Quadrilocale di prova, Via Finta 3",
  superfici: { commerciali: 100 },
  regime: "privato_seconda_casa",
  renditaCatastale: 800,
  canale: "mercato_libero",
  prezzoAcquisto: 100000,
  durataMesi: { peggiore: 15, target: 12, migliore: 10 },
  notaioOneriAsta: 2000,
  opere: 80000,
  imprevisti: { peggiore: 8000, target: 6000, migliore: 4000 },
  tecnicoPratiche: 6000,
  altriCosti: {
    condominio: 500,
    comuneCatasto: 300,
    costiMutuo: 0,
    utenzeVolture: 200,
    assicurazione: 200,
    avvocato: 0,
    stagingRenderPulizie: 800,
    altroForfait: 1000,
  },
  unitaFinali: [{ nome: "Unità unica", mq: 100, prezzo: 260000 }],
};

const codici = (risultato: RisultatoCalcoloRoi): string[] => risultato.controlli.map((controllo) => controllo.codice);

// Numeri a caso ma ripetibili (sempre gli stessi a ogni giro): se una prova fallisce, si rifà uguale.
function generatore(seme: number): () => number {
  let stato = seme >>> 0;
  return () => {
    stato = (stato + 0x6d2b79f5) >>> 0;
    let t = stato;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Un valore che nella prova deve esserci: se è null la prova fallisce dicendo quale. */
function presente(valore: number | null | undefined, cosa = "il valore"): number {
  if (valore === null || valore === undefined) throw new Error(`${cosa} è null: doveva essere calcolato`);
  return valore;
}

describe("Calcolo ROI: le voci e le formule", () => {
  const risultato = calcolaRoi(BASE, PARAMETRI);
  const peggiore = risultato.scenari.peggiore;

  it("vendite: 260.000 × 0,93 per difetto a 2.500 = 240.000; listino 267.800 per eccesso = 270.000", () => {
    expect(risultato.vendite.totali).toEqual({ peggiore: 240000, target: 260000, migliore: 270000 });
  });

  it("le voci dello scenario peggiore", () => {
    expect(peggiore.voci.prezzoAcquisto).toBe(100000);
    expect(peggiore.voci.imposte).toBeCloseTo(800 * 126 * 0.09 + 100, 9); // 9.172
    expect(peggiore.voci.provvigioneAcquisto).toBeCloseTo(100000 * 0.03, 9);
    expect(peggiore.voci.notaioOneriAsta).toBe(2000);
    expect(peggiore.voci.opere).toBe(80000);
    expect(peggiore.voci.imprevisti).toBe(8000);
    expect(peggiore.voci.tecnicoPratiche).toBe(6000);
    expect(peggiore.voci.altriCosti).toBe(3000);
    expect(peggiore.voci.provvigioneVendita).toBeCloseTo(240000 * 0.02, 9);
    // Base degli oneri: 100.000 + 9.172 + 3.000 + 2.000 + 80.000 + 8.000 + 6.000 + 3.000 = 211.172.
    expect(peggiore.voci.oneriFinanziari).toBeCloseTo((0.035 * 211172 * 15) / 12, 9);
  });

  it("spese totali = tutte le voci; utile = vendita - spese; ROI = utile / spese", () => {
    const somma = Object.entries(peggiore.voci).reduce((totale, [nome, voce]) => totale + presente(voce, nome), 0);
    const spese = presente(peggiore.speseTotali, "spese totali");
    expect(spese).toBeCloseTo(somma, 9);
    expect(spese).toBeCloseTo(211172 + (0.035 * 211172 * 15) / 12 + 4800, 9);
    expect(peggiore.utile).toBeCloseTo(240000 - spese, 9);
    expect(peggiore.roi).toBeCloseTo((240000 - spese) / spese, 12);
  });

  it("cash out = spese - provvigione di vendita - lavori non anticipati (acconto 80%)", () => {
    expect(peggiore.lavori).toBe(88000);
    expect(peggiore.lavoriNonAnticipati).toBeCloseTo(88000 * 0.2, 9);
    expect(peggiore.cashOut).toBeCloseTo(presente(peggiore.speseTotali) - 4800 - 17600, 9);
  });

  it("ROE annuo e ROE netto con l'imposta sull'utile", () => {
    const utile = presente(peggiore.utile, "utile");
    const cashOut = presente(peggiore.cashOut, "cash out");
    expect(peggiore.roeAnnuo).toBeCloseTo((1 + utile / cashOut) ** (12 / 15) - 1, 12);
    expect(peggiore.utileNetto).toBeCloseTo(utile * (1 - 0.24), 9);
    expect(peggiore.roeNettoAnnuo).toBeCloseTo((1 + (utile * 0.76) / cashOut) ** (12 / 15) - 1, 12);
  });

  it("le tre colonne usano i loro imprevisti, durate e vendite", () => {
    expect(risultato.scenari.target.voci.imprevisti).toBe(6000);
    expect(risultato.scenari.migliore.voci.imprevisti).toBe(4000);
    expect(risultato.scenari.target.voci.oneriFinanziari).toBeCloseTo(0.035 * 209172, 9);
    expect(risultato.scenari.migliore.voci.provvigioneVendita).toBeCloseTo(270000 * 0.02, 9);
    expect(risultato.scenari.migliore.durataMesi).toBe(10);
  });

  it("porta l'etichetta fiscale, le date dei parametri e gli indicatori al mq", () => {
    expect(risultato.etichettaFiscale).toBe(ETICHETTA_STIMA_FISCALE);
    expect(risultato.scenari.peggiore.dettaglioImposte?.etichetta).toBe(ETICHETTA_STIMA_FISCALE);
    expect(risultato.parametriValidiDal).toEqual({ calcolo: "2026-01-01", vendite: "2026-01-01", imposte: "2026-01-01" });
    expect(risultato.indicatori.prezzoAcquistoEuroMq).toBe(1000);
    expect(risultato.indicatori.lavoriEuroMq.peggiore).toBe(880);
    expect(risultato.indicatori.venditaEuroMq.migliore).toBe(2700);
  });

  it("dati completi: nessun errore, esito dal ROI del peggiore", () => {
    expect(risultato.controlli.filter((controllo) => controllo.livello === "errore")).toEqual([]);
    expect(risultato.esito).toBe("sotto_target");
  });
});

describe("Calcolo ROI: provvigione d'acquisto e regimi", () => {
  it("all'asta e quando vende un privato senza agenzia la provvigione d'acquisto è zero", () => {
    expect(calcolaRoi({ ...BASE, canale: "asta" }, PARAMETRI).scenari.target.voci.provvigioneAcquisto).toBe(0);
    expect(
      calcolaRoi({ ...BASE, vendutoDaPrivatoSenzaAgenzia: true }, PARAMETRI).scenari.target.voci.provvigioneAcquisto,
    ).toBe(0);
  });

  it("senza regime vale privato seconda casa; un regime sconosciuto è un errore", () => {
    const { regime: _regime, ...senzaRegime } = BASE;
    expect(calcolaRoi(senzaRegime, PARAMETRI).regime).toBe("privato_seconda_casa");
    const sbagliato = calcolaRoi({ ...BASE, regime: "castello" as never }, PARAMETRI);
    expect(codici(sbagliato)).toContain("dati_non_validi");
    expect(sbagliato.esito).toBe("incompleto");
  });

  it("senza rendita le imposte sono stimate sul prezzo, con avviso", () => {
    const risultato = calcolaRoi({ ...BASE, renditaCatastale: null }, PARAMETRI);
    expect(risultato.scenari.target.voci.imposte).toBeCloseTo(100000 * 0.09 + 100, 9);
    expect(codici(risultato)).toContain("senza_rendita");
  });

  it("le imposte scritte a mano sostituiscono il calcolo e tolgono l'avviso della rendita", () => {
    const risultato = calcolaRoi({ ...BASE, renditaCatastale: null, sovrascritture: { imposte: 7000 } }, PARAMETRI);
    expect(risultato.scenari.peggiore.voci.imposte).toBe(7000);
    expect(risultato.scenari.peggiore.sovrascritte).toEqual(["imposte"]);
    expect(codici(risultato)).toContain("valori_manuali");
    expect(codici(risultato)).not.toContain("senza_rendita");
  });

  it("sovrascritture per scenario", () => {
    const risultato = calcolaRoi(
      { ...BASE, sovrascritture: { oneriFinanziari: { peggiore: 12000, target: null, migliore: null } } },
      PARAMETRI,
    );
    expect(risultato.scenari.peggiore.voci.oneriFinanziari).toBe(12000);
    expect(risultato.scenari.target.voci.oneriFinanziari).toBeCloseTo(0.035 * 209172, 9);
  });
});

describe("Calcolo ROI: offerta max e prezzo limite", () => {
  const risultato = calcolaRoi(BASE, PARAMETRI);

  it("il ROI del peggiore all'offerta max vale la soglia (entro 1e-6)", () => {
    expect(risultato.offertaMax).not.toBeNull();
    const al = calcolaRoi({ ...BASE, prezzoAcquisto: risultato.offertaMax }, PARAMETRI);
    expect(Math.abs((al.scenari.peggiore.roi ?? 0) - 0.22)).toBeLessThan(1e-6);
  });

  it("il ROI del peggiore al prezzo limite vale la soglia del limite (entro 1e-6)", () => {
    const al = calcolaRoi({ ...BASE, prezzoAcquisto: risultato.prezzoLimite }, PARAMETRI);
    expect(Math.abs((al.scenari.peggiore.roi ?? 0) - 0.18)).toBeLessThan(1e-6);
    expect(risultato.prezzoLimite ?? 0).toBeGreaterThan(risultato.offertaMax ?? 0);
  });

  it("vale anche quando le imposte dipendono dal prezzo (società, 9% con minimo) e all'asta", () => {
    const input: InputCalcoloRoi = { ...BASE, regime: "societa", canale: "asta", renditaCatastale: null };
    const conti = calcolaRoi(input, PARAMETRI);
    for (const [prezzo, soglia] of [
      [conti.offertaMax, 0.22],
      [conti.prezzoLimite, 0.18],
    ] as const) {
      const al = calcolaRoi({ ...input, prezzoAcquisto: prezzo }, PARAMETRI);
      expect(Math.abs((al.scenari.peggiore.roi ?? 0) - soglia)).toBeLessThan(1e-6);
    }
  });

  it("l'offerta max non dipende dal prezzo inserito, e si calcola anche se il prezzo manca", () => {
    const senzaPrezzo = calcolaRoi({ ...BASE, prezzoAcquisto: null }, PARAMETRI);
    expect(senzaPrezzo.offertaMax).toBeCloseTo(risultato.offertaMax ?? 0, 6);
    expect(senzaPrezzo.esito).toBe("incompleto");
    expect(codici(senzaPrezzo)).toContain("dati_mancanti");
  });

  it("il ROI scende al crescere del prezzo (proprietà)", () => {
    let precedente = Number.POSITIVE_INFINITY;
    for (let prezzo = 0; prezzo <= 400000; prezzo += 12345) {
      const roi = calcolaRoi({ ...BASE, prezzoAcquisto: prezzo }, PARAMETRI).scenari.peggiore.roi ?? Number.NaN;
      expect(roi).toBeLessThan(precedente);
      precedente = roi;
    }
  });

  it("null se nemmeno a prezzo zero il peggiore arriva alla soglia", () => {
    const caro = calcolaRoi({ ...BASE, opere: 400000 }, PARAMETRI);
    expect(caro.offertaMax).toBeNull();
    expect(caro.prezzoLimite).toBeNull();
    expect(codici(caro)).toContain("soglia_non_raggiungibile");
  });

  it("con il tasso e senza la durata del peggiore non si cerca (gli oneri non si sanno)", () => {
    const senzaDurata = calcolaRoi({ ...BASE, durataMesi: { peggiore: null, target: 12, migliore: 10 } }, PARAMETRI);
    expect(senzaDurata.offertaMax).toBeNull();
    const tassoZero: ParametriCalcoloRoi = { ...PARAMETRI, calcolo: { ...PARAMETRI.calcolo, tassoDenaroAnnuo: 0 } };
    const senzaDurataTassoZero = calcolaRoi({ ...BASE, durataMesi: { peggiore: null, target: 12, migliore: 10 } }, tassoZero);
    expect(senzaDurataTassoZero.offertaMax).not.toBeNull();
  });

  it("niente unità con prezzo: niente offerta max", () => {
    expect(calcolaRoi({ ...BASE, unitaFinali: [] }, PARAMETRI).offertaMax).toBeNull();
  });
});

describe("Calcolo ROI: esito", () => {
  const { offertaMax, prezzoLimite } = calcolaRoi(BASE, PARAMETRI);
  const esitoA = (prezzo: number): string => calcolaRoi({ ...BASE, prezzoAcquisto: prezzo }, PARAMETRI).esito;

  it("in_target fino all'offerta max, borderline fino al prezzo limite, poi sotto_target", () => {
    expect(esitoA(offertaMax ?? 0)).toBe("in_target");
    expect(esitoA((offertaMax ?? 0) - 1000)).toBe("in_target");
    expect(esitoA((offertaMax ?? 0) + 1)).toBe("borderline");
    expect(esitoA(prezzoLimite ?? 0)).toBe("borderline");
    expect(esitoA((prezzoLimite ?? 0) + 1)).toBe("sotto_target");
  });

  it("dati obbligatori mancanti: incompleto", () => {
    expect(calcolaRoi({ ...BASE, prezzoAcquisto: null }, PARAMETRI).esito).toBe("incompleto");
    expect(calcolaRoi({ ...BASE, unitaFinali: [{ nome: "X", prezzo: null }] }, PARAMETRI).esito).toBe("incompleto");
    expect(calcolaRoi({ ...BASE, durataMesi: null }, PARAMETRI).esito).toBe("incompleto");
  });

  it("parametri non validi: incompleto, con l'errore dei parametri", () => {
    const sbagliati: ParametriCalcoloRoi = {
      ...PARAMETRI,
      calcolo: { ...PARAMETRI.calcolo, roiPrezzoLimite: 0.3, provvigioneVendita: 2 },
    };
    const risultato = calcolaRoi(BASE, sbagliati);
    expect(risultato.esito).toBe("incompleto");
    expect(codici(risultato).filter((codice) => codice === "parametri_non_validi").length).toBe(2);
    expect(risultato.offertaMax).toBeNull();
  });
});

describe("Calcolo ROI: valori vuoti, zero e casi limite", () => {
  it("una voce vuota vale mancante: conta zero nel totale ma genera il controllo", () => {
    const risultato = calcolaRoi(
      { ...BASE, altriCosti: { ...BASE.altriCosti, condominio: null, avvocato: undefined } },
      PARAMETRI,
    );
    expect(risultato.scenari.peggiore.voci.altriCosti).toBe(2500);
    expect(risultato.scenari.peggiore.dettaglioAltriCosti.condominio).toBeNull();
    const controllo = risultato.controlli.find((voce) => voce.codice === "altri_costi_non_compilati");
    expect(controllo?.livello).toBe("avviso");
    expect(controllo?.messaggio).toContain("Condominio e Avvocato");
  });

  it("uno zero scritto è un valore: nessun controllo", () => {
    const tuttiZero = calcolaRoi(
      {
        ...BASE,
        altriCosti: {
          condominio: 0,
          comuneCatasto: 0,
          costiMutuo: 0,
          utenzeVolture: 0,
          assicurazione: 0,
          avvocato: 0,
          stagingRenderPulizie: 0,
          altroForfait: 0,
        },
      },
      PARAMETRI,
    );
    expect(codici(tuttiZero)).not.toContain("altri_costi_non_compilati");
    expect(tuttiZero.scenari.target.voci.altriCosti).toBe(0);
  });

  it("senza altri costi né voci principali: avvisi, non errori", () => {
    const vuoto = calcolaRoi(
      { ...BASE, altriCosti: undefined, opere: null, imprevisti: undefined, notaioOneriAsta: null, tecnicoPratiche: null },
      PARAMETRI,
    );
    expect(codici(vuoto)).toEqual(expect.arrayContaining(["altri_costi_non_compilati", "voci_non_compilate", "computo_da_verificare"]));
    expect(vuoto.esito).not.toBe("incompleto");
  });

  it("valore per scenario incompleto: lo scenario che manca vale mancante (null nella voce, zero nel totale)", () => {
    const risultato = calcolaRoi({ ...BASE, imprevisti: { peggiore: 8000, target: 6000 } as never }, PARAMETRI);
    const migliore = risultato.scenari.migliore;
    expect(migliore.voci.imprevisti).toBeNull();
    expect(migliore.lavori).toBe(80000);
    expect(migliore.speseTotali).not.toBeNull();
    expect(codici(risultato)).toContain("voci_non_compilate");
  });

  it("durata zero o negativa: errore; con il tasso gli oneri non si sanno, quindi niente totali; esito incompleto", () => {
    const risultato = calcolaRoi({ ...BASE, durataMesi: { peggiore: 0, target: -2, migliore: 10 } }, PARAMETRI);
    expect(codici(risultato)).toContain("durata_non_positiva");
    expect(risultato.scenari.peggiore.roeAnnuo).toBeNull();
    expect(risultato.scenari.target.roeNettoAnnuo).toBeNull();
    // Oneri = tasso × capitale × mesi / 12: senza mesi validi non valgono zero, non si sanno.
    expect(risultato.scenari.peggiore.voci.oneriFinanziari).toBeNull();
    expect(risultato.scenari.peggiore.speseTotali).toBeNull();
    expect(risultato.scenari.peggiore.roi).toBeNull();
    expect(risultato.scenari.migliore.roeAnnuo).not.toBeNull();
    expect(risultato.offertaMax).toBeNull();
    expect(risultato.esito).toBe("incompleto");
    // Con il tasso a zero gli oneri valgono zero anche senza durata: i totali si calcolano.
    const tassoZero: ParametriCalcoloRoi = { ...PARAMETRI, calcolo: { ...PARAMETRI.calcolo, tassoDenaroAnnuo: 0 } };
    const senzaTasso = calcolaRoi({ ...BASE, durataMesi: { peggiore: 0, target: -2, migliore: 10 } }, tassoZero);
    expect(senzaTasso.scenari.peggiore.voci.oneriFinanziari).toBe(0);
    expect(senzaTasso.scenari.peggiore.roi).not.toBeNull();
    expect(senzaTasso.scenari.peggiore.roeAnnuo).toBeNull();
  });

  it("durate mancanti: un solo errore che elenca gli scenari", () => {
    const risultato = calcolaRoi({ ...BASE, durataMesi: { peggiore: null, target: null, migliore: 9 } }, PARAMETRI);
    const errori = risultato.controlli.filter((controllo) => controllo.codice === "dati_mancanti");
    expect(errori).toHaveLength(1);
    expect(errori[0]?.messaggio).toContain("peggiore e target");
  });

  it("una durata uguale nei tre scenari si scrive una volta", () => {
    const risultato = calcolaRoi({ ...BASE, durataMesi: 12 }, PARAMETRI);
    for (const scenario of SCENARI) expect(risultato.scenari[scenario].durataMesi).toBe(12);
  });

  it("spese a zero: ROI e ROE non calcolabili (null), esito incompleto", () => {
    const zero = calcolaRoi(
      {
        unitaFinali: [{ nome: "A", prezzo: 0 }],
        prezzoAcquisto: 0,
        durataMesi: 12,
        sovrascritture: { imposte: 0 },
        notaioOneriAsta: 0,
        opere: 0,
        imprevisti: 0,
        tecnicoPratiche: 0,
      },
      PARAMETRI,
    );
    expect(zero.scenari.target.speseTotali).toBe(0);
    expect(zero.scenari.target.roi).toBeNull();
    expect(zero.scenari.target.roeAnnuo).toBeNull();
    expect(zero.esito).toBe("incompleto");
  });

  it("perdita: utile netto uguale all'utile, ROE negativo; perdita oltre il capitale: ROE null", () => {
    const perdita = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 200000 }] }, PARAMETRI);
    const peggiore = perdita.scenari.peggiore;
    expect(peggiore.utile ?? 0).toBeLessThan(0);
    expect(peggiore.utileNetto).toBe(peggiore.utile);
    expect(peggiore.roeAnnuo ?? 0).toBeLessThan(0);
    const disastro = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 1000 }] }, PARAMETRI);
    expect(disastro.scenari.peggiore.roeAnnuo).toBeNull();
    expect(disastro.esito).toBe("sotto_target");
  });

  it("prezzo negativo e unità con prezzo negativo: errori", () => {
    expect(codici(calcolaRoi({ ...BASE, prezzoAcquisto: -1 }, PARAMETRI))).toContain("dati_non_validi");
    const unita = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 250000 }, { nome: "B", prezzo: -10 }] }, PARAMETRI);
    expect(codici(unita)).toContain("dati_non_validi");
    expect(unita.vendite.totali.target).toBe(250000);
  });

  it("unità senza prezzo: avviso, la vendita conta le altre", () => {
    const risultato = calcolaRoi({ ...BASE, unitaFinali: [{ nome: "A", prezzo: 260000 }, { nome: "Box", prezzo: null }] }, PARAMETRI);
    expect(codici(risultato)).toContain("unita_senza_prezzo");
    expect(risultato.vendite.totali.target).toBe(260000);
  });

  it("importi negativi nelle voci: avviso", () => {
    expect(codici(calcolaRoi({ ...BASE, tecnicoPratiche: -500 }, PARAMETRI))).toContain("importo_negativo");
  });

  it("testo e NaN non sono numeri: errore (non «manca»), e i totali non si calcolano", () => {
    const risultato = calcolaRoi({ ...BASE, opere: "80000" as never, prezzoAcquisto: Number.NaN }, PARAMETRI);
    expect(risultato.scenari.target.voci.opere).toBeNull();
    expect(risultato.scenari.target.speseTotali).toBeNull();
    expect(risultato.scenari.target.utile).toBeNull();
    expect(codici(risultato)).not.toContain("voci_non_compilate");
    expect(codici(risultato)).not.toContain("dati_mancanti");
    const messaggi = risultato.controlli.filter((controllo) => controllo.codice === "dati_non_validi").map((controllo) => controllo.messaggio);
    expect(messaggi).toEqual(
      expect.arrayContaining([
        "Il prezzo d'acquisto non è un numero valido.",
        expect.stringContaining("Valori che non sono numeri in: Opere."),
      ]),
    );
    expect(risultato.esito).toBe("incompleto");
  });
});

describe("Calcolo ROI: controlli su lavori e obiettivi", () => {
  it("lavori sotto la soglia €/mq: computo da verificare, nello scenario con meno lavori", () => {
    const risultato = calcolaRoi({ ...BASE, superfici: { commerciali: 130 } }, PARAMETRI);
    // Migliore: (80.000 + 4.000) / 130 = 646 €/mq < 750.
    const controllo = risultato.controlli.find((voce) => voce.codice === "computo_da_verificare");
    expect(controllo?.scenario).toBe("migliore");
    expect(controllo?.messaggio).toContain("646 €/mq");
  });

  it("senza mq commerciali non si controlla il computo, ma lo si dice", () => {
    const risultato = calcolaRoi({ ...BASE, superfici: {} }, PARAMETRI);
    expect(codici(risultato)).toContain("mq_commerciali_mancanti");
    expect(codici(risultato)).not.toContain("computo_da_verificare");
    expect(risultato.indicatori.lavoriEuroMq.peggiore).toBeNull();
  });

  it("ROI e ROE del target sotto gli obiettivi: avvisi", () => {
    const risultato = calcolaRoi(BASE, PARAMETRI);
    expect(risultato.obiettivi.target.roi).toBe(false);
    expect(codici(risultato)).toEqual(expect.arrayContaining(["roi_sotto_obiettivo", "roe_sotto_obiettivo"]));
    const buono = calcolaRoi({ ...BASE, prezzoAcquisto: 60000 }, PARAMETRI);
    expect(buono.obiettivi.target).toEqual({ roi: true, roeAnnuo: true });
    expect(codici(buono)).not.toContain("roi_sotto_obiettivo");
  });

  it("acconto opere a importo fisso", () => {
    const parametri: ParametriCalcoloRoi = {
      ...PARAMETRI,
      calcolo: { ...PARAMETRI.calcolo, accontoOpere: { tipo: "importo", valore: 50000 } },
    };
    const peggiore = calcolaRoi(BASE, parametri).scenari.peggiore;
    expect(peggiore.lavoriNonAnticipati).toBe(88000 - 50000);
    expect(peggiore.cashOut).toBeCloseTo(presente(peggiore.speseTotali) - presente(peggiore.voci.provvigioneVendita) - 38000, 9);
  });
});

describe("Calcolo ROI: prezzo mancante o non valido", () => {
  it("prezzo mancante: gli scenari non si calcolano a prezzo zero; vendite, offerta max e limite sì", () => {
    const risultato = calcolaRoi({ ...BASE, prezzoAcquisto: null }, PARAMETRI);
    for (const scenario of SCENARI) {
      const conti = risultato.scenari[scenario];
      expect(conti.voci.prezzoAcquisto).toBeNull();
      expect(conti.voci.imposte).toBeNull();
      expect(conti.voci.provvigioneAcquisto).toBeNull();
      expect(conti.dettaglioImposte).toBeNull();
      for (const valore of [conti.speseTotali, conti.utile, conti.roi, conti.cashOut, conti.roeAnnuo, conti.utileNetto, conti.roeNettoAnnuo]) {
        expect(valore).toBeNull();
      }
      // Quello che non dipende dal prezzo resta.
      expect(conti.vendita).not.toBeNull();
      expect(conti.voci.opere).toBe(80000);
    }
    expect(risultato.offertaMax).not.toBeNull();
    expect(risultato.prezzoLimite).not.toBeNull();
    expect(risultato.indicatori.prezzoAcquistoEuroMq).toBeNull();
    expect(risultato.controlli.find((controllo) => controllo.codice === "dati_mancanti")?.messaggio).toBe("Manca il prezzo d'acquisto.");
  });

  it("prezzo infinito, testo o negativo: «non valido», non «manca»; niente conti a prezzo zero", () => {
    const casi: [unknown, string][] = [
      [Number.POSITIVE_INFINITY, "Il prezzo d'acquisto non è un numero valido."],
      ["centomila", "Il prezzo d'acquisto non è un numero valido."],
      [-1, "Il prezzo d'acquisto non può essere negativo."],
    ];
    for (const [prezzoAcquisto, messaggio] of casi) {
      const risultato = calcolaRoi({ ...BASE, prezzoAcquisto: prezzoAcquisto as number }, PARAMETRI);
      expect(codici(risultato)).not.toContain("dati_mancanti");
      expect(risultato.controlli).toEqual(expect.arrayContaining([expect.objectContaining({ codice: "dati_non_validi", messaggio })]));
      expect(risultato.scenari.peggiore.roi).toBeNull();
      expect(risultato.scenari.target.utile).toBeNull();
      expect(risultato.esito).toBe("incompleto");
      expect(risultato.offertaMax).not.toBeNull();
    }
  });
});

describe("Calcolo ROI: dati scritti male", () => {
  it("rendita negativa o non numerica: errore che lo dice (non «manca la rendita»), imposte non calcolate", () => {
    for (const renditaCatastale of [-100, Number.NaN, "ottocento" as unknown as number]) {
      const risultato = calcolaRoi({ ...BASE, renditaCatastale }, PARAMETRI);
      const errori = risultato.controlli.filter((controllo) => controllo.livello === "errore");
      expect(errori).toEqual([
        expect.objectContaining({ codice: "dati_non_validi", messaggio: expect.stringContaining("La rendita catastale non è valida") }),
      ]);
      expect(codici(risultato)).not.toContain("senza_rendita");
      expect(risultato.scenari.target.voci.imposte).toBeNull();
      expect(risultato.scenari.target.roi).toBeNull();
      expect(risultato.esito).toBe("incompleto");
    }
    // Zero e vuoto vogliono dire che la rendita non c'è: stima sul prezzo, con avviso.
    for (const renditaCatastale of [0, null]) {
      expect(codici(calcolaRoi({ ...BASE, renditaCatastale }, PARAMETRI))).toContain("senza_rendita");
    }
  });

  it("mq commerciali negativi o non numerici: avviso che dice «non validi», non «mancano»", () => {
    for (const commerciali of [-100, Number.NaN, 0]) {
      const risultato = calcolaRoi({ ...BASE, superfici: { commerciali } }, PARAMETRI);
      expect(codici(risultato)).toContain("mq_commerciali_non_validi");
      expect(codici(risultato)).not.toContain("mq_commerciali_mancanti");
      expect(risultato.indicatori.lavoriEuroMq.target).toBeNull();
      expect(risultato.indicatori.prezzoAcquistoEuroMq).toBeNull();
    }
  });

  it("unità finali scritte male (null, non un elenco): niente eccezioni, errore che lo dice", () => {
    const unitaFinali = [{ nome: "Unità unica", mq: 100, prezzo: 260000 }, null] as unknown as UnitaFinale[];
    const risultato = calcolaRoi({ ...BASE, unitaFinali }, PARAMETRI);
    expect(risultato.vendite.totali.target).toBe(260000);
    expect(risultato.controlli).toEqual(
      expect.arrayContaining([expect.objectContaining({ codice: "dati_non_validi", messaggio: expect.stringContaining("unità 2") })]),
    );
    expect(risultato.esito).toBe("incompleto");
    const senzaElenco = calcolaRoi({ ...BASE, unitaFinali: undefined as unknown as UnitaFinale[] }, PARAMETRI);
    expect(senzaElenco.vendite.totali.target).toBeNull();
    expect(codici(senzaElenco)).toContain("dati_mancanti");
  });

  it("parametri troncati o di forma sbagliata: «parametri non validi», niente eccezioni, niente conti", () => {
    const { regimi } = PARAMETRI.imposte;
    const rotti: unknown[] = [
      null,
      {},
      { ...PARAMETRI, calcolo: null },
      { ...PARAMETRI, calcolo: { ...PARAMETRI.calcolo, accontoOpere: null } },
      { ...PARAMETRI, calcolo: { ...PARAMETRI.calcolo, accontoOpere: { tipo: "rate", valore: 3 } } },
      { ...PARAMETRI, vendite: undefined },
      { ...PARAMETRI, imposte: { validiDal: "2026-01-01" } },
      { ...PARAMETRI, imposte: { validiDal: "2026-01-01", regimi: {} } },
      { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: { ...regimi, privato_seconda_casa: { base: "prezzo", aliquota: 0.09 } } } },
      { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: { ...regimi, societa: { ...regimi.societa, fisse: [null] } } } },
      { ...PARAMETRI, imposte: { ...PARAMETRI.imposte, regimi: { ...regimi, impresa_iva: { ...regimi.impresa_iva, fisse: "200" } } } },
    ];
    for (const parametri of rotti) {
      const risultato = calcolaRoi(BASE, parametri as ParametriCalcoloRoi);
      expect(codici(risultato)).toContain("parametri_non_validi");
      expect(risultato.esito).toBe("incompleto");
      expect(risultato.offertaMax).toBeNull();
      expect(risultato.prezzoLimite).toBeNull();
      for (const scenario of SCENARI) expect(risultato.scenari[scenario].speseTotali).toBeNull();
      // I dati si leggono lo stesso: il target (prezzi attesi) non dipende dai parametri.
      expect(risultato.vendite.totali.target).toBe(260000);
    }
    expect(calcolaRoi(BASE, null as unknown as ParametriCalcoloRoi).parametriValidiDal).toEqual({ calcolo: null, vendite: null, imposte: null });
  });
});

describe("Calcolo ROI: proprietà dell'offerta max e del prezzo limite, su casi a caso ripetibili", () => {
  it("al prezzo trovato il ROI del peggiore vale la soglia (entro 1e-6); un euro più su è sotto la soglia", () => {
    const casuale = generatore(2026);
    const tra = (minimo: number, massimo: number): number => minimo + casuale() * (massimo - minimo);
    const intero = (minimo: number, massimo: number): number => Math.floor(tra(minimo, massimo + 1));
    let verificati = 0;
    let conMinimoImposte = 0;
    for (let prova = 0; prova < 120; prova += 1) {
      const opere = Math.round(tra(0, 160000));
      // Lavori pagati prima tutti, in parte o per nulla: percentuale 0-100% o importo fisso anche oltre i lavori.
      const sceltaAcconto = casuale();
      const accontoOpere: AccontoOpere =
        sceltaAcconto < 0.15
          ? { tipo: "percentuale", valore: 1 }
          : sceltaAcconto < 0.3
            ? { tipo: "percentuale", valore: 0 }
            : sceltaAcconto < 0.65
              ? { tipo: "percentuale", valore: Math.round(tra(0, 100)) / 100 }
              : { tipo: "importo", valore: Math.round(tra(0, opere * 1.3)) };
      const roiOffertaMax = Math.round(tra(5, 40)) / 100;
      const roiPrezzoLimite = roiOffertaMax - Math.round(tra(0, 10)) / 100;
      const parametri: ParametriCalcoloRoi = {
        ...PARAMETRI,
        calcolo: {
          ...PARAMETRI.calcolo,
          provvigioneAcquisto: Math.round(tra(0, 50)) / 1000,
          provvigioneVendita: Math.round(tra(0, 50)) / 1000,
          tassoDenaroAnnuo: casuale() < 0.2 ? 0 : Math.round(tra(0, 1200)) / 10000,
          accontoOpere,
          roiOffertaMax,
          roiPrezzoLimite,
        },
      };
      const regime = REGIMI_ACQUISTO[intero(0, REGIMI_ACQUISTO.length - 1)] ?? "privato_seconda_casa";
      // Rendite piccole (registro sotto il minimo), normali o assenti (stima sul prezzo).
      const sceltaRendita = casuale();
      const renditaCatastale = sceltaRendita < 0.25 ? null : sceltaRendita < 0.45 ? Math.round(tra(20, 80)) : Math.round(tra(200, 2000));
      const unitaFinali = Array.from({ length: intero(1, 3) }, (_, indice) => ({
        nome: `Unità ${indice + 1}`,
        prezzo: Math.round(tra(20000, 400000)),
      }));
      const input: InputCalcoloRoi = {
        ...BASE,
        regime,
        renditaCatastale,
        canale: casuale() < 0.4 ? "asta" : "mercato_libero",
        vendutoDaPrivatoSenzaAgenzia: casuale() < 0.2,
        durataMesi: { peggiore: intero(6, 36), target: intero(4, 24), migliore: intero(3, 18) },
        notaioOneriAsta: Math.round(tra(0, 6000)),
        opere,
        imprevisti: { peggiore: Math.round(opere * 0.15), target: Math.round(opere * 0.1), migliore: Math.round(opere * 0.05) },
        tecnicoPratiche: Math.round(tra(0, 12000)),
        unitaFinali,
      };
      const risultato = calcolaRoi(input, parametri);
      expect(risultato.controlli.filter((controllo) => controllo.livello === "errore")).toEqual([]);
      const roiAl = (prezzo: number): number =>
        presente(calcolaRoi({ ...input, prezzoAcquisto: prezzo }, parametri).scenari.peggiore.roi, `ROI al prezzo ${prezzo}`);

      for (const [trovato, soglia] of [
        [risultato.offertaMax, roiOffertaMax],
        [risultato.prezzoLimite, roiPrezzoLimite],
      ] as const) {
        if (trovato === null) {
          // Null solo se nemmeno a prezzo zero il peggiore arriva alla soglia.
          expect(roiAl(0)).toBeLessThan(soglia);
          expect(codici(risultato)).toContain("soglia_non_raggiungibile");
          continue;
        }
        expect(Math.abs(roiAl(trovato) - soglia)).toBeLessThan(1e-6);
        expect(roiAl(trovato + 1)).toBeLessThan(soglia);
        verificati += 1;
        const imposte = calcolaRoi({ ...input, prezzoAcquisto: trovato }, parametri).scenari.peggiore.dettaglioImposte;
        if (imposte?.minimoApplicato === true) conMinimoImposte += 1;
      }
      if (risultato.offertaMax !== null && risultato.prezzoLimite !== null) {
        expect(risultato.prezzoLimite).toBeGreaterThanOrEqual(risultato.offertaMax);
        expect(calcolaRoi({ ...input, prezzoAcquisto: risultato.offertaMax }, parametri).esito).toBe("in_target");
      }
    }
    // I casi a caso coprono davvero quello che si vuole provare.
    expect(verificati).toBeGreaterThan(120);
    expect(conMinimoImposte).toBeGreaterThan(0);
  });
});
