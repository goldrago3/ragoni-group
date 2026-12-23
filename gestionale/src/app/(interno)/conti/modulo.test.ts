// Il modello del modulo del Calcolo ROI: valori iniziali dall'immobile, lettura tollerante per il
// ricalcolo mentre si scrive, conversione nei dati del motore (vuoto = mancante, mai zero; BEST
// vuoto = TARGET) e ritorno dai dati salvati per una nuova versione. Il caso è quello inventato
// delle prove del modulo (caso-esempio.ts).
import { describe, expect, it } from "vitest";
import { NOMI_ALTRI_COSTI, NOMI_VOCI_SPESA } from "@/conti";
import { CESSIONE, INPUT } from "./caso-esempio";
import {
  conCampo,
  datiDaValori,
  etichettaCampo,
  frazione,
  inputDaDati,
  nomeCampo,
  ordinaNumero,
  testoCampo,
  testoParametro,
  valoreCoppia,
  valoriCoppia,
  valoriDaDatiSalvati,
  valoriIniziali,
  type BeneModulo,
  type ValoriModulo,
} from "./modulo";

const BENE_ID = "20000000-0000-4000-8000-000000000099";

const BENE: BeneModulo = {
  id: BENE_ID,
  nome: "Comune Prova - Via Finta 1 (Centro)",
  canale: "asta",
  link: "https://esempio.test/annuncio/1",
  mqCommerciali: 85.5,
  mqNetti: 70,
  mqBalconi: null,
  mqLordi: null,
  mqGiardino: null,
  unitaIniziali: null,
  rendita: 0,
};

const BASE = { beneId: BENE_ID, tipo: "preventivo", titolo: null } as const;

function modulo(modifica: (valori: ValoriModulo) => void = () => {}): ValoriModulo {
  const valori = valoriIniziali(BENE);
  modifica(valori);
  return valori;
}

/** I dati del motore da un modulo, passando dalla lettura tollerante del browser. */
function convertito(modifica: (valori: ValoriModulo) => void = () => {}) {
  return inputDaDati(datiDaValori(modulo(modifica)).dati);
}

describe("valori iniziali dall'immobile", () => {
  it("prende superfici, link e canale; prezzi, durate e spese restano vuoti", () => {
    const valori = valoriIniziali(BENE);
    expect(valori).toMatchObject({
      beneId: BENE_ID,
      tipo: "preventivo",
      immobile: BENE.nome,
      link: BENE.link,
      canale: "asta",
      regime: "privato_seconda_casa",
      prezzoAcquisto: { target: "", migliore: "" },
      durataMesi: { target: "", migliore: "" },
    });
    expect(valori.superfici).toEqual({ commerciali: "85,5", netti: "70", balconi: "", lordi: "", giardino: "" });
    expect(valori.unitaIniziali).toEqual([{ nome: "Unità 1", mq: "85,5" }]);
    expect(valori.unitaFinali).toEqual([{ nome: "Unità 1", mq: "85,5", prezzo: "", prezzoMigliore: "" }]);
    expect(Object.values(valori.voci).every((voce) => voce.target === "" && voce.migliore === "")).toBe(true);
    expect(Object.values(valori.altriCosti).every((testo) => testo === "")).toBe(true);
    expect(Object.values(valori.parametri).every((testo) => testo === "")).toBe(true);
    expect(valori.cessione).toEqual({ prezzo: { target: "", migliore: "" }, caparra: "", notaioRegistrazione: "", utileMinimo: "" });
  });

  it("una rendita zero vuol dire che non la sappiamo; più unità iniziali partono vuote", () => {
    expect(valoriIniziali(BENE).renditaCatastale).toBe("");
    expect(valoriIniziali({ ...BENE, rendita: 1000 }).renditaCatastale).toBe("1.000");
    const tre = valoriIniziali({ ...BENE, unitaIniziali: 3, canale: "mercato" });
    expect(tre.canale).toBe("mercato_libero");
    expect(tre.unitaIniziali.map((riga) => riga.mq)).toEqual(["", "", ""]);
    expect(tre.unitaFinali[0]?.mq).toBe("");
  });

  it("due moduli nuovi non condividono le celle: scrivere in uno non cambia l'altro", () => {
    const primo = valoriIniziali(BENE);
    const secondo = valoriIniziali(BENE);
    primo.voci.opere.target = "90.000";
    primo.cessione.prezzo.target = "100.000";
    expect(secondo.voci.opere.target).toBe("");
    expect(secondo.cessione.prezzo.target).toBe("");
  });
});

describe("dal modulo ai dati del motore", () => {
  it("una voce vuota resta mancante (null), uno zero scritto resta zero", () => {
    const { input, cessione } = convertito((v) => {
      v.altriCosti.condominio = "0";
    });
    expect(input.opere).toBeNull();
    expect(input.prezzoAcquisto).toBeNull();
    expect(input.durataMesi).toBeNull();
    expect(input.altriCosti?.condominio).toBe(0);
    expect(input.altriCosti?.avvocato).toBeNull();
    expect(input.parametri).toBeNull();
    expect(cessione).toBeNull();
  });

  it("legge le cifre all'italiana; il BEST scritto diverso dà un valore per scenario", () => {
    const { dati, nonValidi } = datiDaValori(
      modulo((v) => {
        v.prezzoAcquisto.target = "120.000";
        v.voci.notaioOneriAsta.target = "2.500,50";
        v.voci.imprevisti = { target: "9.000", migliore: "6.000" };
        v.durataMesi = { target: "12", migliore: "10" };
      }),
    );
    expect(nonValidi).toEqual([]);
    const { input } = inputDaDati(dati);
    expect(input.prezzoAcquisto).toBe(120000);
    expect(input.notaioOneriAsta).toBe(2500.5);
    expect(input.imprevisti).toEqual({ target: 9000, migliore: 6000 });
    expect(input.durataMesi).toEqual({ target: 12, migliore: 10 });
  });

  it("il BEST vuoto, o uguale al TARGET, vale come il TARGET: al motore va un numero solo", () => {
    expect(valoreCoppia({ target: 9000 })).toBe(9000);
    expect(valoreCoppia({ target: 9000, migliore: 9000 })).toBe(9000);
    expect(valoreCoppia({ target: 9000, migliore: 6000 })).toEqual({ target: 9000, migliore: 6000 });
    expect(valoreCoppia({})).toBeNull();
    // Solo il BEST scritto: il TARGET resta mancante, e il motore lo dice.
    expect(valoreCoppia({ migliore: 6000 })).toEqual({ target: null, migliore: 6000 });
    // Quello che il motore userà davvero, per dirlo nella schermata.
    expect(valoriCoppia({ target: 9000 })).toEqual({ target: 9000, migliore: 9000 });
    expect(valoriCoppia({ target: 9000, migliore: 6000 })).toEqual({ target: 9000, migliore: 6000 });
    expect(valoriCoppia({})).toEqual({ target: null, migliore: null });
  });

  it("nel ricalcolo un campo scritto male vale vuoto e si segnala", () => {
    const { dati, nonValidi } = datiDaValori(
      modulo((v) => {
        v.prezzoAcquisto.target = "tanti";
        v.voci.opere.migliore = "-100";
        v.unitaFinali = [{ nome: "Unità A", mq: "70", prezzo: "duecentomila", prezzoMigliore: "" }];
        v.cessione.caparra = "boh";
      }),
    );
    expect(nonValidi).toEqual(["unitaFinali.0.prezzo", "prezzoAcquisto.target", "voci.opere.migliore", "cessione.caparra"]);
    expect(dati.prezzoAcquisto.target).toBeUndefined();
    expect(dati.voci.opere.migliore).toBeUndefined();
    expect(dati.cessione.caparra).toBeUndefined();
  });

  it("le righe vuote delle unità si saltano, e si sa da quale riga viene ogni unità", () => {
    const { input, righeUnitaFinali } = convertito((v) => {
      v.unitaFinali = [
        { nome: "", mq: "", prezzo: "", prezzoMigliore: "" },
        { nome: "Unità B", mq: "50", prezzo: "150.000", prezzoMigliore: "157.500" },
        { nome: "", mq: "30", prezzo: "", prezzoMigliore: "" },
      ];
      v.unitaIniziali = [
        { nome: "", mq: "" },
        { nome: "", mq: "80" },
      ];
    });
    expect(input.unitaFinali).toEqual([
      { nome: "Unità B", mq: 50, prezzo: 150000, prezzoMigliore: 157500 },
      { nome: "Unità 2", mq: 30, prezzo: null, prezzoMigliore: null },
    ]);
    expect(righeUnitaFinali).toEqual([1, 2]);
    expect(input.unitaIniziali).toEqual([{ nome: "Unità 1", mq: 80 }]);
  });

  it("dei parametri passano solo quelli scritti: le percentuali in frazione, gli importi in euro", () => {
    const { dati, nonValidi } = datiDaValori(
      modulo((v) => {
        v.parametri.provvigioneVendita = "3,66";
        v.parametri.roiOffertaMax = "24";
        v.parametri.accontoOpereEuro = "20.000";
        v.parametri.sogliaLavoriEuroMq = "800";
      }),
    );
    expect(nonValidi).toEqual([]);
    expect(inputDaDati(dati).input.parametri).toEqual({ provvigioneVendita: 0.0366, roiOffertaMax: 0.24, accontoOpereEuro: 20000, sogliaLavoriEuroMq: 800 });
  });

  it("una percentuale fuori misura o scritta male si segnala e non passa", () => {
    const { dati, nonValidi } = datiDaValori(
      modulo((v) => {
        v.parametri.provvigioneAcquisto = "150";
        v.parametri.tassoDenaroAnnuo = "-1";
        v.parametri.impostaUtile = "un quarto";
        // Le soglie del ROI possono superare il 100%.
        v.parametri.roiPrezzoLimite = "120";
      }),
    );
    expect(nonValidi).toEqual(["parametri.provvigioneAcquisto", "parametri.tassoDenaroAnnuo", "parametri.impostaUtile"]);
    expect(inputDaDati(dati).input.parametri).toEqual({ roiPrezzoLimite: 1.2 });
  });

  it("la cessione c'è appena una sua cella è scritta; il prezzo vuoto è quello dell'acquisto", () => {
    const soloCaparra = convertito((v) => {
      v.cessione.caparra = "15.000";
    });
    expect(soloCaparra.cessione).toEqual({ prezzoAcquisto: null, caparra: 15000, notaioRegistrazione: null, utileMinimo: null });

    const conPrezzo = convertito((v) => {
      v.cessione = { prezzo: { target: "110.000", migliore: "" }, caparra: "15.000", notaioRegistrazione: "1.500", utileMinimo: "40.000" };
    });
    expect(conPrezzo.cessione).toEqual({ prezzoAcquisto: 110000, caparra: 15000, notaioRegistrazione: 1500, utileMinimo: 40000 });

    const duePrezzi = convertito((v) => {
      v.cessione.prezzo = { target: "110.000", migliore: "120.000" };
    });
    expect(duePrezzi.cessione).toEqual({ prezzoAcquisto: { target: 110000, migliore: 120000 }, caparra: null, notaioRegistrazione: null, utileMinimo: null });

    // Uno zero scritto è una cella scritta: la cessione c'è, e il motore dirà che manca la caparra.
    const zero = convertito((v) => {
      v.cessione.utileMinimo = "0";
    });
    expect(zero.cessione).toEqual({ prezzoAcquisto: null, caparra: null, notaioRegistrazione: null, utileMinimo: 0 });
  });
});

describe("dai dati salvati a una nuova versione", () => {
  it("il caso d'esempio fa il giro completo senza perdere niente, cessione compresa", () => {
    const valori = valoriDaDatiSalvati({ ...INPUT, cessione: CESSIONE }, { beneId: BENE_ID, tipo: "definitivo", titolo: "Seconda offerta" });
    expect(valori).toMatchObject({ beneId: BENE_ID, tipo: "definitivo", titolo: "Seconda offerta", prezzoAcquisto: { target: "148.000", migliore: "" } });
    // Due valori diversi restano per scenario; uno solo si scrive nel TARGET e il BEST resta vuoto.
    expect(valori.voci.imprevisti).toEqual({ target: "9.000", migliore: "6.000" });
    expect(valori.voci.opere).toEqual({ target: "88.000", migliore: "" });
    expect(valori.altriCosti.costiMutuo).toBe("0");
    expect(valori.cessione).toEqual({ prezzo: { target: "", migliore: "" }, caparra: "15.000", notaioRegistrazione: "1.500", utileMinimo: "40.000" });
    const { dati, nonValidi } = datiDaValori(valori);
    expect(nonValidi).toEqual([]);
    const { input, cessione } = inputDaDati(dati);
    expect(input).toEqual(INPUT);
    expect(cessione).toEqual(CESSIONE);
  });

  it("il BEST salvato uguale al TARGET si lascia vuoto: chi cambia il TARGET cambia anche lui", () => {
    const valori = valoriDaDatiSalvati({ ...INPUT, opere: { target: 1000, migliore: 1000 }, prezzoAcquisto: { target: 148000, migliore: 150000 } }, BASE);
    expect(valori.voci.opere).toEqual({ target: "1.000", migliore: "" });
    expect(valori.prezzoAcquisto).toEqual({ target: "148.000", migliore: "150.000" });
  });

  it("i parametri salvati tornano come si scrivono: percentuali in punti, importi in euro", () => {
    const parametri = { provvigioneVendita: 0.0366, tassoDenaroAnnuo: 0.035, accontoOpereEuro: 20000, sogliaLavoriEuroMq: 750, roiOffertaMax: null };
    const valori = valoriDaDatiSalvati({ ...INPUT, parametri }, BASE);
    expect(valori.parametri).toMatchObject({
      provvigioneVendita: "3,66",
      tassoDenaroAnnuo: "3,5",
      accontoOpereEuro: "20.000",
      sogliaLavoriEuroMq: "750",
      roiOffertaMax: "",
      provvigioneAcquisto: "",
    });
    expect(inputDaDati(datiDaValori(valori).dati).input.parametri).toEqual({
      provvigioneVendita: 0.0366,
      tassoDenaroAnnuo: 0.035,
      accontoOpereEuro: 20000,
      sogliaLavoriEuroMq: 750,
    });
    expect(testoParametro("roiPrezzoLimite", 0.19)).toBe("19");
    expect(testoParametro("accontoOpereEuro", 1500.5)).toBe("1.500,5");
    expect(testoParametro("impostaUtile", "ventiquattro")).toBe("");
  });

  it("un calcolo vecchio a tre scenari si riapre: il peggiore non serve più, il resto resta", () => {
    const vecchio = {
      immobile: "Comune Prova - Via Finta 2",
      unitaFinali: [{ nome: "Unità A", mq: 70, prezzo: 204000 }],
      prezzoAcquisto: 120000,
      vendutoDaPrivatoSenzaAgenzia: true,
      durataMesi: { peggiore: 14, target: 12, migliore: 10 },
      opere: { peggiore: 100000, target: 90000, migliore: 90000 },
      altriCosti: { condominio: { peggiore: 1500, target: 1200, migliore: 1200 }, avvocato: 800 },
      cessione: { prezzoPreliminare: 120000, caparra: 20000, valoreCessione: 150000 },
    };
    const valori = valoriDaDatiSalvati(vecchio, BASE);
    expect(valori.unitaFinali).toEqual([{ nome: "Unità A", mq: "70", prezzo: "204.000", prezzoMigliore: "" }]);
    expect(valori.prezzoAcquisto).toEqual({ target: "120.000", migliore: "" });
    expect(valori.durataMesi).toEqual({ target: "12", migliore: "10" });
    expect(valori.voci.opere).toEqual({ target: "90.000", migliore: "" });
    // Il dettaglio degli altri costi ora è uno solo per voce: vale quello del target.
    expect(valori.altriCosti.condominio).toBe("1.200");
    expect(valori.altriCosti.avvocato).toBe("800");
    // Il prezzo del preliminare aveva un altro nome.
    expect(valori.cessione).toEqual({ prezzo: { target: "120.000", migliore: "" }, caparra: "20.000", notaioRegistrazione: "", utileMinimo: "" });
    expect(datiDaValori(valori).nonValidi).toEqual([]);
  });

  it("dati salvati strani o vuoti danno un modulo vuoto, mai un errore", () => {
    for (const dati of [null, undefined, 42, "testo", [], { prova: true }, { unitaFinali: "no", superfici: [1], durataMesi: "x", cessione: 3, parametri: "no" }]) {
      const valori = valoriDaDatiSalvati(dati, BASE);
      expect(valori.unitaFinali).toEqual([{ nome: "Unità 1", mq: "", prezzo: "", prezzoMigliore: "" }]);
      expect(valori.unitaIniziali).toEqual([{ nome: "Unità 1", mq: "" }]);
      expect(valori.prezzoAcquisto).toEqual({ target: "", migliore: "" });
      expect(valori.durataMesi).toEqual({ target: "", migliore: "" });
      expect(valori.cessione.caparra).toBe("");
      expect(valori.regime).toBe("privato_seconda_casa");
      expect(valori.canale).toBe("mercato_libero");
      expect(inputDaDati(datiDaValori(valori).dati).cessione).toBeNull();
    }
  });

  it("al massimo 50 righe di unità, anche se il JSON ne ha di più", () => {
    const tante = Array.from({ length: 60 }, (_, indice) => ({ nome: `Unità ${indice + 1}`, mq: 10, prezzo: 1000 }));
    const valori = valoriDaDatiSalvati({ unitaFinali: tante, unitaIniziali: tante }, BASE);
    expect(valori.unitaFinali).toHaveLength(50);
    expect(valori.unitaIniziali).toHaveLength(50);
  });
});

describe("leggere e scrivere un campo dal suo nome", () => {
  const valori = modulo((v) => {
    v.voci.opere.target = "88.000";
    v.unitaFinali = [
      { nome: "Bilocale A", mq: "64", prezzo: "203.000", prezzoMigliore: "" },
      { nome: "Bilocale B", mq: "54", prezzo: "151.000", prezzoMigliore: "" },
    ];
  });

  it("il testo di un campo viene dal suo percorso; un nome che non porta a un testo dà vuoto", () => {
    expect(testoCampo(valori, "voci.opere.target")).toBe("88.000");
    expect(testoCampo(valori, "unitaFinali.1.nome")).toBe("Bilocale B");
    expect(testoCampo(valori, "superfici.commerciali")).toBe("85,5");
    expect(testoCampo(valori, "regime")).toBe("privato_seconda_casa");
    for (const nome of ["voci", "voci.opere", "unitaFinali.9.nome", "non.esiste", "voci.toString", "constructor", "__proto__.x", ""]) {
      expect(testoCampo(valori, nome)).toBe("");
    }
  });

  it("scrivere un campo dà valori nuovi e lascia intatti quelli di prima", () => {
    const dopo = conCampo(valori, "unitaFinali.1.prezzo", "155.000");
    expect(dopo.unitaFinali[1]?.prezzo).toBe("155.000");
    expect(valori.unitaFinali[1]?.prezzo).toBe("151.000");
    // Le parti non toccate restano le stesse: React non ridisegna quello che non cambia.
    expect(dopo.unitaFinali[0]).toBe(valori.unitaFinali[0]);
    expect(dopo.voci).toBe(valori.voci);
    expect(testoCampo(conCampo(valori, "cessione.prezzo.migliore", "120.000"), "cessione.prezzo.migliore")).toBe("120.000");
  });

  it("un nome che non porta a un testo non cambia niente, e non aggiunge campi", () => {
    for (const nome of ["voci.opere", "unitaFinali.9.prezzo", "non.esiste", "voci.opere.peggiore", "__proto__.inquinato", "constructor.prototype"]) {
      expect(conCampo(valori, nome, "1")).toEqual(valori);
    }
    expect(({} as Record<string, unknown>).inquinato).toBeUndefined();
  });

  it("un numero appena scritto si rimette in ordine; un testo resta com'è, da correggere", () => {
    expect(ordinaNumero("150000")).toBe("150.000");
    expect(ordinaNumero(" 2500,5 ")).toBe("2.500,5");
    expect(ordinaNumero("12,346", 2)).toBe("12,35");
    expect(ordinaNumero("3,6666", 4)).toBe("3,6666");
    expect(ordinaNumero("")).toBe("");
    expect(ordinaNumero("   ")).toBe("");
    expect(ordinaNumero("tanti")).toBe("tanti");
  });
});

describe("nomi dei campi", () => {
  it("il nome è il percorso dei dati con i punti", () => {
    expect(nomeCampo("unitaFinali", 2, "prezzo")).toBe("unitaFinali.2.prezzo");
    expect(nomeCampo("voci", "opere", "migliore")).toBe("voci.opere.migliore");
    expect(frazione(4.75)).toBe(0.0475);
    expect(frazione(3.66)).toBe(0.0366);
  });

  it("nel riepilogo degli errori ogni campo ha un nome leggibile", () => {
    expect(etichettaCampo("beneId")).toBe("Immobile");
    expect(etichettaCampo("tipo")).toBe("Tipo di calcolo");
    expect(etichettaCampo("prezzoAcquisto.target")).toBe("Prezzo d'acquisto, target");
    expect(etichettaCampo("prezzoAcquisto.migliore")).toBe("Prezzo d'acquisto, best");
    expect(etichettaCampo("superfici.commerciali")).toBe("Mq commerciali");
    expect(etichettaCampo("durataMesi.target")).toBe("Durata in mesi, target");
    expect(etichettaCampo("unitaFinali.1.prezzo")).toBe("Unità finale 2, prezzo target");
    expect(etichettaCampo("unitaFinali.1.prezzoMigliore")).toBe("Unità finale 2, prezzo best");
    expect(etichettaCampo("unitaIniziali.0.mq")).toBe("Unità iniziale 1, mq");
    expect(etichettaCampo("unitaFinali")).toBe("Unità finali");
    expect(etichettaCampo("voci.opere.migliore")).toBe(`${NOMI_VOCI_SPESA.opere}, best`);
    expect(etichettaCampo("altriCosti.condominio")).toBe(NOMI_ALTRI_COSTI.condominio);
    expect(etichettaCampo("parametri.roiOffertaMax")).toBe("Soglia ROI dell'offerta max");
    expect(etichettaCampo("cessione.caparra")).toBe("Cessione: caparra");
    expect(etichettaCampo("cessione.prezzo.target")).toBe("Cessione: prezzo d'acquisto nel preliminare, target");
    // Nomi sconosciuti (o furbi) restano come sono.
    expect(etichettaCampo("voci.toString")).toBe("voci.toString");
    expect(etichettaCampo("voci.opere.peggiore")).toBe(NOMI_VOCI_SPESA.opere);
    expect(etichettaCampo("altriCosti.constructor")).toBe("altriCosti.constructor");
    expect(etichettaCampo("constructor")).toBe("constructor");
    expect(etichettaCampo("cessione.toString")).toBe("Cessione: toString");
  });
});
