import { describe, expect, it } from "vitest";
import {
  aggiungiGiorni,
  capitaleImpegnato,
  conteggiInOrdine,
  dataDellOfferta,
  dateAndamento,
  giorniOrizzonte,
  inizioPeriodoEsiti,
  mesiEffettivi,
  nomeDiBattesimo,
  nomeTipoScadenza,
  oraDiRoma,
  ordinaOfferte,
  quandoDellOfferta,
  saluto,
  somma,
  totaliScadenze,
  versoScostamento,
} from "./valori";

describe("il saluto", () => {
  it("segue l'ora di Roma, non quella del server: d'inverno un'ora avanti rispetto a UTC, d'estate due", () => {
    expect(oraDiRoma(new Date("2026-12-23T07:30:00Z"))).toBe(8);
    expect(oraDiRoma(new Date("2026-07-01T22:30:00Z"))).toBe(0);
    expect(saluto(new Date("2026-12-23T07:30:00Z"))).toBe("Buongiorno");
    expect(saluto(new Date("2026-12-23T11:59:00Z"))).toBe("Buongiorno");
    expect(saluto(new Date("2026-12-23T12:00:00Z"))).toBe("Buon pomeriggio");
    expect(saluto(new Date("2026-12-23T16:59:00Z"))).toBe("Buon pomeriggio");
    expect(saluto(new Date("2026-12-23T17:00:00Z"))).toBe("Buonasera");
    // Le 2 di notte a Roma: ancora «Buonasera». Dalle 5 è «Buongiorno».
    expect(saluto(new Date("2026-12-23T01:00:00Z"))).toBe("Buonasera");
    expect(saluto(new Date("2026-12-23T04:00:00Z"))).toBe("Buongiorno");
    expect(saluto(new Date("2026-07-01T03:00:00Z"))).toBe("Buongiorno");
  });

  it("si saluta con il primo nome", () => {
    expect(nomeDiBattesimo("Aldo Esempio")).toBe("Aldo");
    expect(nomeDiBattesimo("  Nico Nuovo Esempio ")).toBe("Nico");
    expect(nomeDiBattesimo("Sara")).toBe("Sara");
    expect(nomeDiBattesimo("")).toBe("");
  });
});

describe("periodi nell'indirizzo", () => {
  it("le scadenze guardano 7 o 30 giorni", () => {
    expect(giorniOrizzonte("7")).toBe(7);
    expect(giorniOrizzonte("30")).toBe(30);
  });
  it("gli esiti degli ultimi 12 mesi partono dallo stesso giorno di un anno fa; tutti non hanno inizio", () => {
    expect(inizioPeriodoEsiti("12mesi", "2026-12-10")).toBe("2025-12-10");
    expect(inizioPeriodoEsiti("12mesi", "2028-02-29")).toBe("2027-02-28");
    expect(inizioPeriodoEsiti("tutti", "2026-12-10")).toBeNull();
  });
});

describe("date", () => {
  it("aggiunge e toglie giorni attraverso mesi e anni", () => {
    expect(aggiungiGiorni("2026-12-30", 7)).toBe("2027-01-06");
    expect(aggiungiGiorni("2028-03-01", -1)).toBe("2028-02-29");
    expect(aggiungiGiorni("2026-12-10", 0)).toBe("2026-12-10");
    expect(() => aggiungiGiorni("10/12/2026", 1)).toThrow(RangeError);
    expect(() => aggiungiGiorni("2026-12-10", 1.5)).toThrow(RangeError);
  });

  it("l'andamento della cassa è la fine di ogni mese dell'ultimo anno, poi oggi", () => {
    const date = dateAndamento("2026-12-10");
    expect(date).toHaveLength(12);
    expect(date[0]).toBe("2026-01-31");
    expect(date[1]).toBe("2026-02-28");
    expect(date[10]).toBe("2026-11-30");
    expect(date[11]).toBe("2026-12-10");
    expect(dateAndamento("2026-03-15", 3)).toEqual(["2026-01-31", "2026-02-28", "2026-03-15"]);
    expect(dateAndamento("2026-03-15", 1)).toEqual(["2026-03-15"]);
  });

  it("i mesi effettivi sono al decimo e mancano senza inizio o con l'inizio dopo la fine", () => {
    expect(mesiEffettivi("2026-01-10", "2026-07-10")).toBe(6);
    expect(mesiEffettivi("2026-01-01", "2026-01-16")).toBe(0.5);
    expect(mesiEffettivi(null, "2026-07-10")).toBeNull();
    expect(mesiEffettivi("2026-08-01", "2026-07-10")).toBeNull();
    expect(mesiEffettivi("non una data", "2026-07-10")).toBeNull();
  });
});

describe("importi", () => {
  it("somma al centesimo e lascia fuori i mancanti", () => {
    expect(somma([0.1, 0.2])).toBe(0.3);
    expect(somma([100, null, 50.5])).toBe(150.5);
    expect(somma([])).toBe(0);
  });

  it("il capitale impegnato conta solo i netti positivi dei salvadanai di operazione", () => {
    const operazioni = new Set(["op1", "op2"]);
    const impegnato = capitaleImpegnato(
      [
        { salvadanaio: "op1", netto: 80000 },
        { salvadanaio: "op1", netto: 60000.55 },
        // Ha già riavuto capitale e utile: non toglie niente al capitale degli altri.
        { salvadanaio: "op2", netto: -5000 },
        { salvadanaio: "op2", netto: 40000 },
        // Un salvadanaio di persona non è un'operazione.
        { salvadanaio: "persona", netto: 999 },
        { salvadanaio: "op1", netto: Number.NaN },
      ],
      operazioni,
    );
    expect(impegnato.get("op1")).toBe(140000.55);
    expect(impegnato.get("op2")).toBe(40000);
    expect(impegnato.has("persona")).toBe(false);
  });
});

describe("scadenzario", () => {
  it("dà un nome a ogni tipo, anche a quelli che non conosce", () => {
    expect(nomeTipoScadenza("asta_gara")).toBe("Asta");
    expect(nomeTipoScadenza("prossima_mossa")).toBe("Prossima mossa");
    expect(nomeTipoScadenza("sconosciuto")).toBe("Scadenza");
  });

  it("somma quanto c'è da pagare e da incassare; senza importi è mancante, non zero", () => {
    expect(
      totaliScadenze([
        { tipo: "pagamento", importo: 15000 },
        { tipo: "pagamento", importo: 16500.5 },
        { tipo: "pagamento", importo: null },
        { tipo: "incasso", importo: 3510 },
        { tipo: "attivita", importo: null },
      ]),
    ).toEqual({
      daPagare: 31500.5,
      daIncassare: 3510,
      pagamenti: { numero: 3, senzaImporto: 1 },
      incassi: { numero: 1, senzaImporto: 0 },
    });
    expect(totaliScadenze([{ tipo: "prossima_mossa", importo: null }])).toEqual({
      daPagare: null,
      daIncassare: null,
      pagamenti: { numero: 0, senzaImporto: 0 },
      incassi: { numero: 0, senzaImporto: 0 },
    });
  });

  it("i pagamenti senza importo si contano anche quando la somma manca: non sono «nessun pagamento»", () => {
    expect(
      totaliScadenze([
        { tipo: "pagamento", importo: null },
        { tipo: "pagamento", importo: null },
        { tipo: "incasso", importo: null },
      ]),
    ).toEqual({
      daPagare: null,
      daIncassare: null,
      pagamenti: { numero: 2, senzaImporto: 2 },
      incassi: { numero: 1, senzaImporto: 1 },
    });
  });
});

describe("offerte aperte", () => {
  it("la data che conta è la prossima mossa, altrimenti il giorno dell'asta a Roma", () => {
    expect(dataDellOfferta({ quando: "2026-12-12", dataAsta: null })).toBe("2026-12-12");
    // Le 23:30 UTC del 14 sono già il 15 a Roma.
    expect(dataDellOfferta({ quando: null, dataAsta: "2026-12-14T23:30:00Z" })).toBe("2026-12-15");
    expect(dataDellOfferta({ quando: null, dataAsta: null })).toBeNull();
  });

  it("dice se la data è della prossima mossa o del giorno dell'asta", () => {
    expect(quandoDellOfferta({ quando: "2026-12-12", dataAsta: "2026-12-20T09:00:00Z" })).toEqual({ data: "2026-12-12", di: "mossa" });
    // Una mossa senza data (o con una data non valida) non prende il giorno dell'asta come suo.
    expect(quandoDellOfferta({ quando: null, dataAsta: "2026-12-20T09:00:00Z" })).toEqual({ data: "2026-12-20", di: "asta" });
    expect(quandoDellOfferta({ quando: "domani", dataAsta: "2026-12-20T09:00:00Z" })).toEqual({ data: "2026-12-20", di: "asta" });
    expect(quandoDellOfferta({ quando: null, dataAsta: null })).toBeNull();
  });

  it("mette prima le date vicine, in fondo quelle senza data, a parità per codice", () => {
    const offerte = [
      { codice: "ML-003", quando: null, dataAsta: null },
      { codice: "AS-002", quando: null, dataAsta: "2026-12-20T09:00:00Z" },
      { codice: "ML-002", quando: "2026-12-12", dataAsta: null },
      { codice: "ML-001", quando: "2026-12-12", dataAsta: null },
      { codice: "ML-004", quando: null, dataAsta: null },
    ];
    expect(ordinaOfferte(offerte).map((o) => o.codice)).toEqual(["ML-001", "ML-002", "AS-002", "ML-003", "ML-004"]);
  });
});

describe("pipeline e cantieri", () => {
  it("conta per stato nell'ordine dato, con gli zeri", () => {
    expect(
      conteggiInOrdine(["da_chiamare", "da_vedere", "trattativa"] as const, [
        { stato: "trattativa", numero: 2 },
        { stato: "da_chiamare", numero: 5 },
        { stato: "archiviato", numero: 9 },
      ]),
    ).toEqual([
      { stato: "da_chiamare", numero: 5 },
      { stato: "da_vedere", numero: 0 },
      { stato: "trattativa", numero: 2 },
    ]);
  });

  it("lo scostamento dal computo ha un verso, al centesimo; mancante resta mancante", () => {
    expect(versoScostamento(4500)).toBe("sopra");
    expect(versoScostamento(-0.01)).toBe("sotto");
    expect(versoScostamento(0.004)).toBe("in_linea");
    expect(versoScostamento(null)).toBeNull();
  });
});
