import { describe, expect, it } from "vitest";
import { analizzaEsitoAsta, euroMqAllaMinima, mediana, statisticheEsitiAste, triageAsta, type EsitoAsta } from "./aste";

describe("triage delle aste", () => {
  it("verde: l'offerta minima è già entro il prezzo limite", () => {
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 120000 })).toEqual({
      colore: "verde",
      ribassiNecessari: 0,
      oltreIlMassimo: false,
      cifraRientro: 120000,
      offertaMinimaDopoUnRibasso: 75000,
      controlli: [],
    });
    expect(triageAsta({ offertaMinima: 120000, prezzoLimite: 120000 }).colore).toBe("verde");
  });

  it("giallo: rientra con un ribasso del 25% (anche esattamente)", () => {
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 75000 })).toMatchObject({ colore: "giallo", ribassiNecessari: 1 });
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 80000 }).colore).toBe("giallo");
  });

  it("grigio: servono almeno due ribassi", () => {
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 74999 })).toMatchObject({ colore: "grigio", ribassiNecessari: 2 });
    // 100.000 × 0,75³ = 42.187,5
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 42187.5 }).ribassiNecessari).toBe(3);
  });

  it("oltre dieci ribassi non si conta: grigio, ribassi null", () => {
    // 0,75^10 = 0,0563: con un limite al 5% dell'offerta minima non basta.
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 5000 })).toMatchObject({
      colore: "grigio",
      ribassiNecessari: null,
      oltreIlMassimo: true,
    });
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 5700 }).ribassiNecessari).toBe(10);
  });

  it("nd con un errore se manca un dato", () => {
    expect(triageAsta({ offertaMinima: null, prezzoLimite: 100000 })).toMatchObject({
      colore: "nd",
      cifraRientro: 100000,
      controlli: [{ codice: "dati_mancanti", livello: "errore" }],
    });
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: undefined })).toMatchObject({
      colore: "nd",
      cifraRientro: null,
      controlli: [{ codice: "dati_mancanti" }],
    });
  });

  it("nd con un errore se un dato non è valido: prezzo limite zero o negativo, ribasso fuori misura", () => {
    // Un prezzo limite negativo non è «grigio»: è un dato sbagliato, e la cifra di rientro non c'è.
    for (const prezzoLimite of [-1, 0, Number.NaN]) {
      const risultato = triageAsta({ offertaMinima: 100000, prezzoLimite });
      expect(risultato).toMatchObject({ colore: "nd", oltreIlMassimo: false, cifraRientro: null, controlli: [{ codice: "dati_non_validi" }] });
      expect(risultato.controlli[0]?.messaggio).toContain("prezzo limite");
    }
    expect(triageAsta({ offertaMinima: Number.NaN, prezzoLimite: 1 })).toMatchObject({ colore: "nd", controlli: [{ codice: "dati_non_validi" }] });
    expect(triageAsta({ offertaMinima: -5, prezzoLimite: 1 })).toMatchObject({ colore: "nd", controlli: [{ codice: "dati_non_validi" }] });
    for (const ribasso of [0, 1, 25, -0.25, Number.NaN]) {
      const risultato = triageAsta({ offertaMinima: 100000, prezzoLimite: 90000, ribasso });
      expect(risultato).toMatchObject({ colore: "nd", controlli: [{ codice: "dati_non_validi" }] });
      expect(risultato.controlli[0]?.messaggio).toContain("ribasso");
    }
    // Vuoto vale il ribasso di legge, un quarto.
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 75000, ribasso: null })).toMatchObject({ colore: "giallo", controlli: [] });
  });

  it("il ribasso si può cambiare", () => {
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 80000, ribasso: 0.2 }).colore).toBe("giallo");
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 79000, ribasso: 0.2 }).colore).toBe("grigio");
  });
});

describe("esiti delle aste", () => {
  const esiti: EsitoAsta[] = [
    { base: 100000, offertaMinima: 75000, nostroMax: 90000, aggiudicazione: 94000, mq: 50, deserta: false },
    { base: 160000, offertaMinima: 120000, nostroMax: 140000, aggiudicazione: 130000, mq: 80, deserta: false },
    { base: 80000, offertaMinima: 60000, nostroMax: 70000, aggiudicazione: null, mq: 40, deserta: true },
    { base: 120000, offertaMinima: 90000, nostroMax: 100000, aggiudicazione: 100000, mq: 60, deserta: false },
  ];

  it("analisi del singolo esito", () => {
    expect(analizzaEsitoAsta(esiti[0] as EsitoAsta)).toEqual({
      percentualeSullaBase: 0.94,
      euroMq: 1880,
      euroMqAllaMinima: 1500,
      mancavaAlNostroMax: 4000,
      nostroMaxAvrebbeVinto: false,
    });
    expect(analizzaEsitoAsta(esiti[1] as EsitoAsta)).toMatchObject({ mancavaAlNostroMax: -10000, nostroMaxAvrebbeVinto: true });
    // A parità il nostro max non avrebbe vinto.
    expect(analizzaEsitoAsta(esiti[3] as EsitoAsta).nostroMaxAvrebbeVinto).toBe(false);
  });

  it("un'asta deserta non ha aggiudicazione, anche se il campo è compilato per errore", () => {
    const deserta = analizzaEsitoAsta({ ...(esiti[2] as EsitoAsta), aggiudicazione: 50000 });
    expect(deserta).toMatchObject({ percentualeSullaBase: null, euroMq: null, nostroMaxAvrebbeVinto: null });
    expect(deserta.euroMqAllaMinima).toBe(1500);
  });

  it("statistiche: mediana su base delle sole aggiudicate, deserte in numero e percentuale", () => {
    const statistiche = statisticheEsitiAste(esiti);
    expect(statistiche.totale).toBe(4);
    expect(statistiche.aggiudicate).toBe(3);
    expect(statistiche.deserte).toBe(1);
    expect(statistiche.percentualeDeserte).toBe(0.25);
    // Rapporti 0,94; 0,8125; 0,8333…: la mediana è 0,8333…
    expect(statistiche.medianaAggiudicazioneSuBase).toBeCloseTo(100000 / 120000, 12);
    expect(statistiche.vinteColNostroMax).toBe(1);
  });

  it("elenco vuoto e dati mancanti", () => {
    expect(statisticheEsitiAste([])).toMatchObject({ totale: 0, percentualeDeserte: null, medianaAggiudicazioneSuBase: null });
    const vuoto = analizzaEsitoAsta({ base: null, offertaMinima: null, nostroMax: null, aggiudicazione: 1000, mq: 0, deserta: false });
    expect(vuoto).toEqual({
      percentualeSullaBase: null,
      euroMq: null,
      euroMqAllaMinima: null,
      mancavaAlNostroMax: null,
      nostroMaxAvrebbeVinto: null,
    });
    // Importi negativi o non numerici non si contano (darebbero percentuali ed €/mq negativi).
    const sbagliato = analizzaEsitoAsta({ base: 100000, offertaMinima: -1, nostroMax: Number.NaN, aggiudicazione: -94000, mq: 50, deserta: false });
    expect(sbagliato).toEqual({
      percentualeSullaBase: null,
      euroMq: null,
      euroMqAllaMinima: null,
      mancavaAlNostroMax: null,
      nostroMaxAvrebbeVinto: null,
    });
    expect(statisticheEsitiAste([{ base: 100000, offertaMinima: 75000, nostroMax: 90000, aggiudicazione: -1, mq: 50, deserta: false }]).aggiudicate).toBe(0);
  });

  it("esiti letti male dal database: niente eccezioni, una voce rotta vale un esito senza dati", () => {
    expect(statisticheEsitiAste(null as unknown as EsitoAsta[])).toEqual({
      esiti: [],
      totale: 0,
      aggiudicate: 0,
      deserte: 0,
      percentualeDeserte: null,
      medianaAggiudicazioneSuBase: null,
      vinteColNostroMax: 0,
    });
    const vuoto = {
      percentualeSullaBase: null,
      euroMq: null,
      euroMqAllaMinima: null,
      mancavaAlNostroMax: null,
      nostroMaxAvrebbeVinto: null,
    };
    expect(analizzaEsitoAsta(null as unknown as EsitoAsta)).toEqual(vuoto);
    const conVoceRotta = statisticheEsitiAste([null, ...esiti] as unknown as EsitoAsta[]);
    expect(conVoceRotta.esiti[0]).toEqual(vuoto);
    expect(conVoceRotta).toMatchObject({ totale: 5, aggiudicate: 3, deserte: 1, percentualeDeserte: 0.2, vinteColNostroMax: 1 });
    // Solo `deserta: true` vuol dire deserta: un testo non basta a togliere l'aggiudicazione.
    const desertaScrittaMale = { ...(esiti[0] as EsitoAsta), deserta: "si" } as unknown as EsitoAsta;
    expect(analizzaEsitoAsta(desertaScrittaMale).percentualeSullaBase).toBe(0.94);
    expect(statisticheEsitiAste([desertaScrittaMale])).toMatchObject({ aggiudicate: 1, deserte: 0 });
  });

  it("mediana ed €/mq alla minima", () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
    expect(mediana([])).toBeNull();
    // Le voci che non sono numeri finiti non contano (un NaN rovinerebbe l'ordinamento).
    expect(mediana([3, Number.NaN, 1, Number.POSITIVE_INFINITY, 2])).toBe(2);
    expect(mediana([Number.NaN])).toBeNull();
    expect(mediana(null as unknown as number[])).toBeNull();
    expect(euroMqAllaMinima(90000, 60)).toBe(1500);
    expect(euroMqAllaMinima(90000, null)).toBeNull();
    expect(euroMqAllaMinima(null, 60)).toBeNull();
  });
});
