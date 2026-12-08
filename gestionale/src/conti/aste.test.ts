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
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: -1 }).oltreIlMassimo).toBe(true);
  });

  it("nd se manca un dato o il ribasso non ha senso", () => {
    expect(triageAsta({ offertaMinima: null, prezzoLimite: 100000 }).colore).toBe("nd");
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: undefined })).toMatchObject({ colore: "nd", cifraRientro: null });
    expect(triageAsta({ offertaMinima: Number.NaN, prezzoLimite: 1 }).colore).toBe("nd");
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 90000, ribasso: 0 }).colore).toBe("nd");
    expect(triageAsta({ offertaMinima: 100000, prezzoLimite: 90000, ribasso: 1 }).colore).toBe("nd");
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
  });

  it("mediana ed €/mq alla minima", () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
    expect(mediana([])).toBeNull();
    expect(euroMqAllaMinima(90000, 60)).toBe(1500);
    expect(euroMqAllaMinima(90000, null)).toBeNull();
    expect(euroMqAllaMinima(null, 60)).toBeNull();
  });
});
