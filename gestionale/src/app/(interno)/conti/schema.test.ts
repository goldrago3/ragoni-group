// Gli schemi delle azioni del modulo conti: dai campi piatti del modulo agli oggetti (senza
// lasciar passare nomi pericolosi), i messaggi per campo e i controlli tra più campi, che
// segnalano tutti gli errori in una volta. Il server legge il modulo come lo legge il browser
// mentre si scrive: lo dice la prova sul caso d'esempio.
import { describe, expect, it } from "vitest";
import { campiInviati, CESSIONE, INPUT } from "./caso-esempio";
import { datiDaValori, inputDaDati, valoriDaDatiSalvati } from "./modulo";
import { daPiatto, schemaCalcolo, schemaIdCalcolo, schemaMaxVeloce } from "./schema";

const BENE_ID = "20000000-0000-4000-8000-000000000099";

/** Il minimo che il modulo manda sempre. */
const BASE = { beneId: BENE_ID, tipo: "preventivo", regime: "privato_seconda_casa", canale: "mercato_libero" };

function campiConErrore(risultato: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }): string[] {
  return (risultato.error?.issues ?? []).map((problema) => problema.path.map(String).join("."));
}

describe("daPiatto", () => {
  it("ricompone oggetti ed elenchi dai nomi con i punti", () => {
    expect(
      daPiatto({
        "voci.opere.target": "90.000",
        "voci.imprevisti.migliore": "6.000",
        "unitaFinali.1.prezzo": "150.000",
        "unitaFinali.0.nome": "Unità A",
        "cessione.prezzo.target": "110.000",
        titolo: "Prima offerta",
      }),
    ).toEqual({
      voci: { opere: { target: "90.000" }, imprevisti: { migliore: "6.000" } },
      unitaFinali: [{ nome: "Unità A" }, { prezzo: "150.000" }],
      cessione: { prezzo: { target: "110.000" } },
      titolo: "Prima offerta",
    });
  });

  it("scarta i nomi pericolosi, vuoti o troppo profondi", () => {
    const piatto = daPiatto({
      "__proto__.inquinato": "sì",
      "voci.constructor.prototype": "sì",
      "a..b": "sì",
      "a.b.c.d.e": "sì",
      "prototype": "sì",
      buono: "sì",
    });
    expect(piatto).toEqual({ buono: "sì" });
    expect(({} as Record<string, unknown>).inquinato).toBeUndefined();
  });

  it("un campo e un gruppo con lo stesso nome: vince il gruppo", () => {
    expect(daPiatto({ voci: "testo", "voci.opere.target": "1" })).toEqual({ voci: { opere: { target: "1" } } });
    expect(daPiatto({ "voci.opere.target": "1", voci: "testo" })).toEqual({ voci: { opere: { target: "1" } } });
  });
});

describe("schemaCalcolo", () => {
  it("il minimo indispensabile basta: tutto il resto è mancante, non zero", () => {
    const letto = schemaCalcolo.safeParse(BASE);
    expect(letto.success).toBe(true);
    expect(letto.data).toMatchObject({ beneId: BENE_ID, tipo: "preventivo", regime: "privato_seconda_casa", canale: "mercato_libero", unitaFinali: [], unitaIniziali: [] });
    expect(letto.data?.prezzoAcquisto).toEqual({});
    expect(letto.data?.voci.opere).toEqual({});
    expect(letto.data?.altriCosti.condominio).toBeUndefined();
    expect(letto.data?.parametri.roiOffertaMax).toBeUndefined();
    expect(letto.data?.cessione).toEqual({ prezzo: {} });
    // Senza niente di scritto il motore riceve voci mancanti e nessuna cessione.
    if (!letto.data) throw new Error("Modulo non letto");
    const { input, cessione } = inputDaDati(letto.data);
    expect(input).toMatchObject({ prezzoAcquisto: null, durataMesi: null, opere: null, unitaFinali: [], parametri: null });
    expect(cessione).toBeNull();
  });

  it("legge le cifre all'italiana dei campi annidati, i parametri in punti percentuali", () => {
    const letto = schemaCalcolo.safeParse({
      ...BASE,
      "prezzoAcquisto.target": "120.000",
      "voci.notaioOneriAsta.target": "2.500,50",
      "voci.imprevisti.target": "9.000",
      "voci.imprevisti.migliore": "6.000",
      "unitaFinali.0.nome": "Unità A",
      "unitaFinali.0.mq": "70",
      "unitaFinali.0.prezzo": "204.000",
      "unitaFinali.0.prezzoMigliore": "210.000",
      "durataMesi.target": "12",
      "altriCosti.condominio": "1.200",
      "altriCosti.costiMutuo": "0",
      "parametri.provvigioneVendita": "3,66",
      "parametri.accontoOpereEuro": "20.000",
      "parametri.sogliaLavoriEuroMq": "750",
      "cessione.prezzo.target": "110.000",
      "cessione.caparra": "15.000",
    });
    expect(letto.success).toBe(true);
    expect(letto.data).toMatchObject({
      prezzoAcquisto: { target: 120000 },
      voci: { notaioOneriAsta: { target: 2500.5 }, imprevisti: { target: 9000, migliore: 6000 } },
      unitaFinali: [{ nome: "Unità A", mq: 70, prezzo: 204000, prezzoMigliore: 210000 }],
      durataMesi: { target: 12 },
      altriCosti: { condominio: 1200, costiMutuo: 0 },
      parametri: { provvigioneVendita: 0.0366, accontoOpereEuro: 20000, sogliaLavoriEuroMq: 750 },
      cessione: { prezzo: { target: 110000 }, caparra: 15000 },
    });
    expect(letto.data?.prezzoAcquisto.migliore).toBeUndefined();
  });

  it("legge il modulo come lo legge il browser mentre si scrive: stessi dati, stesso conto", () => {
    const parametri = { provvigioneVendita: 0.0366, tassoDenaroAnnuo: 0.035, accontoOpereEuro: 20000, roiOffertaMax: 0.24, roiPrezzoLimite: 0.19 };
    const valori = valoriDaDatiSalvati({ ...INPUT, parametri, cessione: CESSIONE }, { beneId: BENE_ID, tipo: "definitivo", titolo: "Seconda offerta" });
    const browser = datiDaValori(valori);
    expect(browser.nonValidi).toEqual([]);
    const server = schemaCalcolo.safeParse(campiInviati(valori));
    expect(campiConErrore(server)).toEqual([]);
    expect(server.data).toEqual(browser.dati);
    if (!server.data) throw new Error("Modulo non letto");
    const convertito = inputDaDati(server.data);
    expect(convertito.input).toEqual({ ...INPUT, parametri });
    expect(convertito.cessione).toEqual(CESSIONE);
  });

  it("ogni errore torna col nome del suo campo", () => {
    const letto = schemaCalcolo.safeParse({
      tipo: "bozza",
      regime: "",
      canale: "mercato_libero",
      "prezzoAcquisto.target": "-1",
      "durataMesi.migliore": "0",
      "voci.opere.migliore": "tanti",
      "unitaFinali.0.mq": "-5",
      "unitaFinali.0.prezzoMigliore": "caro",
      "altriCosti.avvocato": "boh",
      "parametri.provvigioneAcquisto": "150",
      "cessione.caparra": "-3",
      "cessione.prezzo.migliore": "x",
      link: "javascript:alert(1)",
    });
    expect(letto.success).toBe(false);
    expect(campiConErrore(letto).sort()).toEqual(
      [
        "altriCosti.avvocato",
        "beneId",
        "cessione.caparra",
        "cessione.prezzo.migliore",
        "durataMesi.migliore",
        "link",
        "parametri.provvigioneAcquisto",
        "prezzoAcquisto.target",
        "regime",
        "tipo",
        "unitaFinali.0.mq",
        "unitaFinali.0.prezzoMigliore",
        "voci.opere.migliore",
      ].sort(),
    );
  });

  it("i numeri del risultato mandati dal browser non passano: si tengono solo i dati", () => {
    const letto = schemaCalcolo.safeParse({ ...BASE, offertaMax: "999.999", esito: "in_target", "risultato.utile": "1", "cessione.utile": "1" });
    expect(letto.success).toBe(true);
    expect(letto.data).not.toHaveProperty("offertaMax");
    expect(letto.data).not.toHaveProperty("esito");
    expect(letto.data).not.toHaveProperty("risultato");
    expect(letto.data?.cessione).not.toHaveProperty("utile");
  });

  it("i campi di un modulo vecchio a tre scenari non passano: contano solo TARGET e BEST", () => {
    const letto = schemaCalcolo.safeParse({
      ...BASE,
      prezzoAcquisto: "120.000",
      "voci.opere.tutti": "90.000",
      "voci.opere.peggiore": "100.000",
      "voci.opere.diverse": "1",
      "durataMesi.peggiore": "14",
      vendutoDaPrivatoSenzaAgenzia: "1",
    });
    expect(letto.success).toBe(true);
    expect(letto.data?.voci.opere).toEqual({});
    expect(letto.data?.durataMesi).toEqual({});
    // Un prezzo scritto col nome vecchio non è il prezzo del target: resta mancante, non si indovina.
    expect(letto.data?.prezzoAcquisto).toEqual({});
    expect(letto.data).not.toHaveProperty("vendutoDaPrivatoSenzaAgenzia");
  });

  it("al massimo 50 unità finali", () => {
    const campi: Record<string, string> = { ...BASE };
    for (let indice = 0; indice < 51; indice += 1) campi[`unitaFinali.${indice}.mq`] = "10";
    // Gli indici oltre il 99 non sono nomi validi: 51 righe bastano a superare il limite.
    expect(campiConErrore(schemaCalcolo.safeParse(campi))).toEqual(["unitaFinali"]);
  });

  it("la durata va da 1 a 240 mesi", () => {
    expect(campiConErrore(schemaCalcolo.safeParse({ ...BASE, "durataMesi.target": "0", "durataMesi.migliore": "241" })).sort()).toEqual([
      "durataMesi.migliore",
      "durataMesi.target",
    ]);
    expect(schemaCalcolo.safeParse({ ...BASE, "durataMesi.target": "1", "durataMesi.migliore": "240" }).success).toBe(true);
  });

  it("le soglie del ROI possono superare il 100%, le altre percentuali no", () => {
    expect(schemaCalcolo.safeParse({ ...BASE, "parametri.roiOffertaMax": "150", "parametri.roiPrezzoLimite": "120" }).data?.parametri).toMatchObject({
      roiOffertaMax: 1.5,
      roiPrezzoLimite: 1.2,
    });
    expect(campiConErrore(schemaCalcolo.safeParse({ ...BASE, "parametri.impostaUtile": "101", "parametri.accontoOperePercentuale": "100,5" })).sort()).toEqual([
      "parametri.accontoOperePercentuale",
      "parametri.impostaUtile",
    ]);
  });

  it("la soglia del prezzo limite non può superare quella dell'offerta max, e si dice anche con un altro errore", () => {
    const soglie = { "parametri.roiOffertaMax": "20", "parametri.roiPrezzoLimite": "25" };
    expect(campiConErrore(schemaCalcolo.safeParse({ ...BASE, ...soglie }))).toEqual(["parametri.roiPrezzoLimite"]);
    expect(campiConErrore(schemaCalcolo.safeParse({ ...BASE, ...soglie, "prezzoAcquisto.target": "tanti" })).sort()).toEqual([
      "parametri.roiPrezzoLimite",
      "prezzoAcquisto.target",
    ]);
    // Uguali vanno bene; una sola scritta si confronta con il predefinito nel motore, non qui.
    expect(schemaCalcolo.safeParse({ ...BASE, "parametri.roiOffertaMax": "20", "parametri.roiPrezzoLimite": "20" }).success).toBe(true);
    expect(schemaCalcolo.safeParse({ ...BASE, "parametri.roiPrezzoLimite": "25" }).success).toBe(true);
  });
});

describe("schemaMaxVeloce", () => {
  it("vuole l'immobile, i mq e la zona: tutti gli errori in una volta", () => {
    expect(campiConErrore(schemaMaxVeloce.safeParse({ mq: "", zona: "" })).sort()).toEqual(["bene", "mq", "zona"]);
  });

  it("con l'uscita scritta a mano vale quella, e la zona non serve", () => {
    expect(campiConErrore(schemaMaxVeloce.safeParse({ bene: BENE_ID, mq: "80", aMano: "1", uscita: "" }))).toEqual(["uscita"]);
    const letto = schemaMaxVeloce.safeParse({ bene: BENE_ID, mq: "80,5", aMano: "1", uscita: "2.100", pratiche: "4.000", senza: "1" });
    expect(letto.data).toEqual({ bene: BENE_ID, mq: 80.5, aMano: true, uscita: 2100, pratiche: 4000, senza: true, zona: undefined });
  });

  it("i mq devono essere almeno 1, e l'immobile un identificativo valido", () => {
    expect(campiConErrore(schemaMaxVeloce.safeParse({ bene: "ML-031", mq: "0", zona: "Centro" })).sort()).toEqual(["bene", "mq"]);
  });
});

describe("schemaIdCalcolo", () => {
  it("vuole un identificativo valido", () => {
    expect(schemaIdCalcolo.safeParse({ id: BENE_ID }).success).toBe(true);
    expect(campiConErrore(schemaIdCalcolo.safeParse({ id: "1; drop table calcoli" }))).toEqual(["id"]);
  });
});
