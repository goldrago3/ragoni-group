import { describe, expect, it } from "vitest";
import {
  ASSENTE,
  aData,
  dataIso,
  formatoData,
  formatoDataBreve,
  formatoDataEstesa,
  formatoDataOra,
  formatoEuro,
  formatoEuroMq,
  formatoGiorno,
  formatoMese,
  formatoMeseBreve,
  formatoNumero,
  formatoOra,
  formatoPercentuale,
  formatoRelativo,
  formatoSuperficie,
  giorniTra,
  leggiNumero,
  maiuscolaIniziale,
} from "./formato";

// Intl separa cifra ed euro con uno spazio che non va a capo (U+00A0).
const S = " ";
const MENO = "−";

describe("formatoEuro", () => {
  it("scrive gli euro all'italiana, con il punto delle migliaia anche sotto le diecimila", () => {
    expect(formatoEuro(1234.56)).toBe(`1.234,56${S}€`);
    expect(formatoEuro(185000, { decimali: 0 })).toBe(`185.000${S}€`);
    expect(formatoEuro(0)).toBe(`0,00${S}€`);
    expect(formatoEuro(12)).toBe(`12,00${S}€`);
  });

  it("usa il meno tipografico e il più solo se richiesto", () => {
    expect(formatoEuro(-1250.5)).toBe(`${MENO}1.250,50${S}€`);
    expect(formatoEuro(1200, { segno: true })).toBe(`+1.200,00${S}€`);
    expect(formatoEuro(0, { segno: true })).toBe(`0,00${S}€`);
  });

  it("non scrive mai «−0,00 €»", () => {
    expect(formatoEuro(-0.001)).toBe(`0,00${S}€`);
    expect(formatoEuro(-0)).toBe(`0,00${S}€`);
  });

  it("arrotonda ai decimali chiesti", () => {
    expect(formatoEuro(1234.567)).toBe(`1.234,57${S}€`);
    expect(formatoEuro(99.5, { decimali: 0 })).toBe(`100${S}€`);
  });

  it("scrive in inglese per l'area riservata", () => {
    expect(formatoEuro(1234.56, { lingua: "en" })).toBe("€1,234.56");
    expect(formatoEuro(-1234.56, { lingua: "en" })).toBe(`${MENO}€1,234.56`);
  });

  it("mette «—» al posto dei valori mancanti", () => {
    expect(formatoEuro(null)).toBe(ASSENTE);
    expect(formatoEuro(undefined)).toBe(ASSENTE);
    expect(formatoEuro(Number.NaN)).toBe(ASSENTE);
    expect(formatoEuro(Number.POSITIVE_INFINITY)).toBe(ASSENTE);
  });
});

describe("formatoNumero, formatoPercentuale, formatoSuperficie", () => {
  it("scrive i numeri con le migliaia e i decimali chiesti", () => {
    expect(formatoNumero(1234.5, { decimali: 1 })).toBe("1.234,5");
    expect(formatoNumero(1234)).toBe("1.234");
    expect(formatoNumero(1234.5, { decimali: 2, minimiDecimali: 0 })).toBe("1.234,5");
    expect(formatoNumero(-3)).toBe(`${MENO}3`);
    expect(formatoNumero(1234, { lingua: "en" })).toBe("1,234");
  });

  it("scrive le percentuali partendo da una frazione", () => {
    expect(formatoPercentuale(0.1141)).toBe("11,41%");
    expect(formatoPercentuale(0.2)).toBe("20,00%");
    expect(formatoPercentuale(0.2, { decimali: 0 })).toBe("20%");
    expect(formatoPercentuale(-0.035, { decimali: 1 })).toBe(`${MENO}3,5%`);
    expect(formatoPercentuale(0.012, { segno: true })).toBe("+1,20%");
    expect(formatoPercentuale(-0.00001)).toBe("0,00%");
    expect(formatoPercentuale(0.1141, { lingua: "en" })).toBe("11.41%");
    expect(formatoPercentuale(null)).toBe(ASSENTE);
  });

  it("scrive i metri quadri", () => {
    expect(formatoSuperficie(85)).toBe(`85${S}m²`);
    expect(formatoSuperficie(1250)).toBe(`1.250${S}m²`);
    expect(formatoSuperficie(85.5, { decimali: 1 })).toBe(`85,5${S}m²`);
    expect(formatoSuperficie(85, { decimali: 1 })).toBe(`85${S}m²`);
    expect(formatoSuperficie(null)).toBe(ASSENTE);
  });

  it("scrive gli euro al metro quadro", () => {
    expect(formatoEuroMq(2150)).toBe(`2.150${S}€/m²`);
  });
});

describe("leggiNumero", () => {
  it("legge i numeri scritti all'italiana", () => {
    expect(leggiNumero("185.000")).toBe(185000);
    expect(leggiNumero("185000,50")).toBe(185000.5);
    expect(leggiNumero("1.234,5 €")).toBe(1234.5);
    expect(leggiNumero(" 12,5% ")).toBe(12.5);
    expect(leggiNumero(`${MENO}1.250,50`)).toBe(-1250.5);
  });

  it("legge il punto come decimale quando non separa gruppi di tre cifre", () => {
    expect(leggiNumero("12.5")).toBe(12.5);
    expect(leggiNumero("1234.56")).toBe(1234.56);
    expect(leggiNumero("85")).toBe(85);
  });

  it("restituisce null per ciò che non è un numero", () => {
    expect(leggiNumero("")).toBeNull();
    expect(leggiNumero("-")).toBeNull();
    expect(leggiNumero("abc")).toBeNull();
    expect(leggiNumero("1,2,3")).toBeNull();
    expect(leggiNumero(null)).toBeNull();
  });
});

describe("date", () => {
  it("scrive le date nel fuso di Roma", () => {
    expect(formatoData("2026-12-07")).toBe("07/12/2026");
    // Le 23:30 UTC del 6 dicembre sono già il 7 a Roma.
    expect(formatoData("2026-12-06T23:30:00Z")).toBe("07/12/2026");
    // D'estate Roma è a UTC+2: le 22:30 UTC del 30 giugno sono il primo luglio.
    expect(formatoData("2026-06-30T22:30:00Z")).toBe("01/07/2026");
    expect(formatoData(new Date(Date.UTC(2026, 0, 5, 9)))).toBe("05/01/2026");
  });

  it("lascia le date senza ora nel loro giorno", () => {
    expect(dataIso("2026-03-29")).toBe("2026-03-29");
    expect(dataIso(aData("2026-10-25"))).toBe("2026-10-25");
    expect(dataIso("2026-12-06T23:30:00Z")).toBe("2026-12-07");
  });

  it("scrive mesi, giorni e ore", () => {
    expect(formatoDataEstesa("2026-12-07")).toBe("7 dicembre 2026");
    expect(formatoDataBreve("2026-12-07")).toBe("7 dic");
    expect(formatoGiorno("2026-12-07")).toBe("lunedì 7 dicembre");
    expect(formatoMese("2026-12-07")).toBe("dicembre 2026");
    expect(maiuscolaIniziale(formatoMese("2026-12-07"))).toBe("Dicembre 2026");
    expect(formatoMeseBreve("2026-12-07")).toBe("dic 2026");
    expect(formatoOra("2026-12-07T17:30:00Z")).toBe("18:30");
    expect(formatoDataOra("2026-12-07T17:30:00Z")).toBe("07/12/2026, 18:30");
  });

  it("scrive le date in inglese", () => {
    expect(formatoData("2026-12-07", { lingua: "en" })).toBe("07/12/2026");
    expect(formatoDataEstesa("2026-12-07", { lingua: "en" })).toBe("7 December 2026");
    expect(formatoMese("2026-12-07", { lingua: "en" })).toBe("December 2026");
  });

  it("mette «—» al posto delle date mancanti o sbagliate", () => {
    expect(formatoData(null)).toBe(ASSENTE);
    expect(formatoData("")).toBe(ASSENTE);
    expect(formatoData("non è una data")).toBe(ASSENTE);
    expect(formatoDataOra(undefined)).toBe(ASSENTE);
  });

  it("conta i giorni di calendario, non le ventiquattr'ore", () => {
    expect(giorniTra("2026-12-07", "2026-12-10")).toBe(3);
    expect(giorniTra("2026-12-07", "2026-12-05")).toBe(-2);
    // Le 23:50 e le 00:10 (ora di Roma) sono due giorni diversi.
    expect(giorniTra("2026-12-07T22:50:00Z", "2026-12-07T23:10:00Z")).toBe(1);
    // Il cambio dell'ora (29 marzo 2026) non sposta il conto.
    expect(giorniTra("2026-03-28", "2026-03-30")).toBe(2);
  });
});

describe("formatoRelativo", () => {
  const oggi = "2026-12-07";

  it("dice quando succede un evento", () => {
    expect(formatoRelativo("2026-12-07", { oggi })).toBe("oggi");
    expect(formatoRelativo("2026-12-08", { oggi })).toBe("domani");
    expect(formatoRelativo("2026-12-06", { oggi })).toBe("ieri");
    expect(formatoRelativo("2026-12-10", { oggi })).toBe("tra 3 giorni");
    expect(formatoRelativo("2026-12-04", { oggi })).toBe("3 giorni fa");
    expect(formatoRelativo("2027-03-07", { oggi })).toBe("tra 3 mesi");
    expect(formatoRelativo("2024-12-07", { oggi })).toBe("2 anni fa");
  });

  it("dice quanto manca a una scadenza, o da quanto è scaduta", () => {
    expect(formatoRelativo("2026-12-10", { oggi, tipo: "scadenza" })).toBe("tra 3 giorni");
    expect(formatoRelativo("2026-12-07", { oggi, tipo: "scadenza" })).toBe("scade oggi");
    expect(formatoRelativo("2026-12-08", { oggi, tipo: "scadenza" })).toBe("scade domani");
    expect(formatoRelativo("2026-12-06", { oggi, tipo: "scadenza" })).toBe("scaduto ieri");
    expect(formatoRelativo("2026-12-05", { oggi, tipo: "scadenza" })).toBe("scaduto da 2 giorni");
  });

  it("parla inglese nell'area riservata", () => {
    expect(formatoRelativo("2026-12-10", { oggi, lingua: "en" })).toBe("in 3 days");
    expect(formatoRelativo("2026-12-08", { oggi, lingua: "en" })).toBe("tomorrow");
    expect(formatoRelativo("2026-12-05", { oggi, lingua: "en", tipo: "scadenza" })).toBe("overdue by 2 days");
    expect(formatoRelativo("2026-12-07", { oggi, lingua: "en", tipo: "scadenza" })).toBe("due today");
  });

  it("mette «—» se la data manca", () => {
    expect(formatoRelativo(null, { oggi })).toBe(ASSENTE);
  });
});
