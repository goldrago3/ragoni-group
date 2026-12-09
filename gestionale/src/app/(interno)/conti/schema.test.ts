// Gli schemi delle azioni del modulo conti: dai campi piatti del modulo agli oggetti (senza
// lasciar passare nomi pericolosi), i messaggi per campo e i controlli tra più campi, che
// segnalano tutti gli errori in una volta.
import { describe, expect, it } from "vitest";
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
        "voci.opere.tutti": "90.000",
        "voci.imprevisti.peggiore": "12.000",
        "unitaFinali.1.prezzo": "150.000",
        "unitaFinali.0.nome": "Unità A",
        prezzoAcquisto: "120.000",
      }),
    ).toEqual({
      voci: { opere: { tutti: "90.000" }, imprevisti: { peggiore: "12.000" } },
      unitaFinali: [{ nome: "Unità A" }, { prezzo: "150.000" }],
      prezzoAcquisto: "120.000",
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
    expect(daPiatto({ voci: "testo", "voci.opere.tutti": "1" })).toEqual({ voci: { opere: { tutti: "1" } } });
    expect(daPiatto({ "voci.opere.tutti": "1", voci: "testo" })).toEqual({ voci: { opere: { tutti: "1" } } });
  });
});

describe("schemaCalcolo", () => {
  it("il minimo indispensabile basta: tutto il resto è mancante, non zero", () => {
    const letto = schemaCalcolo.safeParse(BASE);
    expect(letto.success).toBe(true);
    expect(letto.data).toMatchObject({
      beneId: BENE_ID,
      tipo: "preventivo",
      vendutoDaPrivatoSenzaAgenzia: false,
      unitaFinali: [],
      superfici: {},
      voci: { opere: { diverse: false } },
      cessione: { attiva: false, agenziaTipo: "importo", denaroTipo: "nessuno" },
    });
    expect(letto.data?.prezzoAcquisto).toBeUndefined();
    expect(letto.data?.voci.opere.tutti).toBeUndefined();
  });

  it("legge le cifre all'italiana dei campi annidati", () => {
    const letto = schemaCalcolo.safeParse({
      ...BASE,
      prezzoAcquisto: "120.000",
      "voci.notaioOneriAsta.tutti": "2.500,50",
      "voci.imprevisti.diverse": "1",
      "voci.imprevisti.peggiore": "12.000",
      "unitaFinali.0.nome": "Unità A",
      "unitaFinali.0.mq": "70",
      "unitaFinali.0.prezzo": "204.000",
      "durataMesi.target": "12",
    });
    expect(letto.success).toBe(true);
    expect(letto.data).toMatchObject({
      prezzoAcquisto: 120000,
      voci: { notaioOneriAsta: { tutti: 2500.5 }, imprevisti: { diverse: true, peggiore: 12000 } },
      unitaFinali: [{ nome: "Unità A", mq: 70, prezzo: 204000 }],
      durataMesi: { target: 12 },
    });
  });

  it("ogni errore torna col nome del suo campo", () => {
    const letto = schemaCalcolo.safeParse({
      tipo: "bozza",
      regime: "",
      canale: "mercato_libero",
      prezzoAcquisto: "-1",
      "durataMesi.peggiore": "0",
      "voci.opere.migliore": "tanti",
      "unitaFinali.0.mq": "-5",
      link: "javascript:alert(1)",
    });
    expect(letto.success).toBe(false);
    expect(campiConErrore(letto)).toEqual(
      expect.arrayContaining(["beneId", "tipo", "regime", "prezzoAcquisto", "durataMesi.peggiore", "voci.opere.migliore", "unitaFinali.0.mq", "link"]),
    );
  });

  it("i numeri del risultato mandati dal browser non passano: si tengono solo i dati", () => {
    const letto = schemaCalcolo.safeParse({ ...BASE, offertaMax: "999.999", esito: "in_target", "risultato.utile": "1" });
    expect(letto.success).toBe(true);
    expect(letto.data).not.toHaveProperty("offertaMax");
    expect(letto.data).not.toHaveProperty("esito");
    expect(letto.data).not.toHaveProperty("risultato");
  });

  it("al massimo 50 unità finali", () => {
    const campi: Record<string, string> = { ...BASE };
    for (let indice = 0; indice < 51; indice += 1) campi[`unitaFinali.${indice}.mq`] = "10";
    // Gli indici oltre il 99 non sono nomi validi: 51 righe bastano a superare il limite.
    expect(campiConErrore(schemaCalcolo.safeParse(campi))).toEqual(["unitaFinali"]);
  });

  it("una percentuale oltre 100 si segnala anche quando c'è un altro errore", () => {
    const letto = schemaCalcolo.safeParse({
      ...BASE,
      prezzoAcquisto: "tanti",
      "cessione.attiva": "1",
      "cessione.agenziaTipo": "percentuale",
      "cessione.agenziaValore": "150",
      "cessione.provvigioneTipo": "importo",
      "cessione.provvigioneValore": "150",
    });
    expect(campiConErrore(letto).sort()).toEqual(["cessione.agenziaValore", "prezzoAcquisto"]);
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
