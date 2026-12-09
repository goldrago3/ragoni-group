// Il modello del modulo del Calcolo ROI: valori iniziali dall'immobile, lettura tollerante per
// l'anteprima, conversione nei dati del motore (vuoto = mancante, mai zero) e ritorno dai dati
// salvati per una nuova versione. Il caso è quello inventato del LEGGIMI dei conti.
import { describe, expect, it } from "vitest";
import { NOMI_VOCI_SPESA, PARAMETRI_ESEMPIO, type InputCalcoloRoi } from "@/conti";
import esempio from "@/conti/prove/accettazione.esempio.json";
import {
  attivaCessione,
  datiDaValori,
  etichettaCampo,
  frazione,
  inputDaDati,
  nomeCampo,
  testoNumero,
  valoriDaDatiSalvati,
  valoriIniziali,
  type BeneModulo,
  type ValoriModulo,
} from "./modulo";

const INPUT = esempio.input as unknown as InputCalcoloRoi;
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

function modulo(modifica: (valori: ValoriModulo) => void = () => {}): ValoriModulo {
  const valori = valoriIniziali(BENE);
  modifica(valori);
  return valori;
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
      prezzoAcquisto: "",
      durataMesi: { peggiore: "", target: "", migliore: "" },
    });
    expect(valori.superfici).toEqual({ commerciali: "85,5", netti: "70", balconi: "", lordi: "", giardino: "" });
    expect(valori.unitaIniziali).toEqual([{ nome: "Unità 1", mq: "85,5" }]);
    expect(valori.unitaFinali).toEqual([{ nome: "Unità 1", mq: "85,5", prezzo: "" }]);
    expect(Object.values(valori.voci).every((voce) => voce.tutti === "" && !voce.diverse)).toBe(true);
    expect(valori.cessione.attiva).toBe(false);
  });

  it("una rendita zero vuol dire che non la sappiamo; più unità iniziali partono vuote", () => {
    expect(valoriIniziali(BENE).renditaCatastale).toBe("");
    expect(valoriIniziali({ ...BENE, rendita: 1000 }).renditaCatastale).toBe("1.000");
    const tre = valoriIniziali({ ...BENE, unitaIniziali: 3, canale: "mercato" });
    expect(tre.canale).toBe("mercato_libero");
    expect(tre.unitaIniziali.map((riga) => riga.mq)).toEqual(["", "", ""]);
    expect(tre.unitaFinali[0]?.mq).toBe("");
  });
});

describe("dal modulo ai dati del motore", () => {
  it("una voce vuota resta mancante (null), uno zero scritto resta zero", () => {
    const { input } = inputDaDati(
      datiDaValori(
        modulo((v) => {
          v.altriCosti.condominio.tutti = "0";
        }),
      ).dati,
    );
    expect(input.opere).toBeNull();
    expect(input.prezzoAcquisto).toBeNull();
    expect(input.altriCosti?.condominio).toBe(0);
    expect(input.altriCosti?.avvocato).toBeNull();
    expect(input.durataMesi).toEqual({ peggiore: null, target: null, migliore: null });
    expect(input).not.toHaveProperty("sovrascritture");
  });

  it("legge le cifre all'italiana e una voce diversa per scenario", () => {
    const { dati, nonValidi } = datiDaValori(
      modulo((v) => {
        v.prezzoAcquisto = "120.000";
        v.voci.notaioOneriAsta.tutti = "2.500,50";
        v.voci.imprevisti = { diverse: true, tutti: "", peggiore: "12.000", target: "9.000", migliore: "" };
      }),
    );
    expect(nonValidi).toEqual([]);
    const { input } = inputDaDati(dati);
    expect(input.prezzoAcquisto).toBe(120000);
    expect(input.notaioOneriAsta).toBe(2500.5);
    expect(input.imprevisti).toEqual({ peggiore: 12000, target: 9000, migliore: null });
  });

  it("nell'anteprima un campo scritto male vale vuoto e si segnala", () => {
    const { dati, nonValidi } = datiDaValori(
      modulo((v) => {
        v.prezzoAcquisto = "tanti";
        v.voci.opere.tutti = "-100";
        v.unitaFinali = [{ nome: "Unità A", mq: "70", prezzo: "duecentomila" }];
      }),
    );
    expect(nonValidi).toEqual(["unitaFinali.0.prezzo", "prezzoAcquisto", "voci.opere.tutti"]);
    expect(dati.prezzoAcquisto).toBeUndefined();
    expect(dati.voci.opere.tutti).toBeUndefined();
  });

  it("le righe vuote delle unità si saltano, e si sa da quale riga viene ogni unità", () => {
    const { input, righeUnitaFinali } = inputDaDati(
      datiDaValori(
        modulo((v) => {
          v.unitaFinali = [
            { nome: "", mq: "", prezzo: "" },
            { nome: "Unità B", mq: "50", prezzo: "150.000" },
            { nome: "", mq: "30", prezzo: "" },
          ];
        }),
      ).dati,
    );
    expect(input.unitaFinali).toEqual([
      { nome: "Unità B", mq: 50, prezzo: 150000 },
      { nome: "Unità 2", mq: 30, prezzo: null },
    ]);
    expect(righeUnitaFinali).toEqual([1, 2]);
  });

  it("le voci scritte a mano ci sono solo se compilate", () => {
    const { input } = inputDaDati(
      datiDaValori(
        modulo((v) => {
          v.sovrascritture.imposte.tutti = "9.000";
        }),
      ).dati,
    );
    expect(input.sovrascritture).toEqual({ imposte: 9000 });
  });

  it("la cessione: percentuali in frazione, costo del denaro solo se completo", () => {
    const conTasso = modulo((v) => {
      v.cessione = {
        ...v.cessione,
        attiva: true,
        prezzoPreliminare: "120.000",
        caparra: "20.000",
        valoreCessione: "150.000",
        agenziaTipo: "percentuale",
        agenziaValore: "3,5",
        provvigioneTipo: "importo",
        provvigioneValore: "2.000",
        denaroTipo: "tasso",
        denaroTasso: "6",
        denaroMesi: "",
      };
    });
    const { cessione } = inputDaDati(datiDaValori(conTasso).dati);
    expect(cessione).toMatchObject({
      prezzoPreliminare: 120000,
      caparra: 20000,
      valoreCessione: 150000,
      agenziaPreliminare: { tipo: "percentuale", valore: 0.035 },
      provvigioneCessione: { tipo: "importo", valore: 2000 },
      // Senza i mesi il costo del denaro non si sa: resta non compilato, il motore lo dice.
      costoDenaro: null,
    });
    conTasso.cessione.denaroMesi = "6";
    expect(inputDaDati(datiDaValori(conTasso).dati).cessione?.costoDenaro).toEqual({ tipo: "tasso", tassoAnnuo: 0.06, mesi: 6, esposizione: null });
    // Spenta, la cessione non c'è anche se i campi restano scritti.
    conTasso.cessione.attiva = false;
    expect(inputDaDati(datiDaValori(conTasso).dati).cessione).toBeNull();
  });

  it("accendere la cessione parte dal prezzo d'acquisto e dal tasso dei parametri, se non scritti", () => {
    const tasso = PARAMETRI_ESEMPIO.calcolo.tassoDenaroAnnuo;
    const acceso = attivaCessione(
      modulo((v) => {
        v.prezzoAcquisto = "120.000";
      }),
      tasso,
    );
    expect(acceso.cessione).toMatchObject({ attiva: true, prezzoPreliminare: "120.000", denaroTipo: "tasso", denaroTasso: testoNumero(tasso * 100, 4) });
    // Quello già scritto non si tocca.
    const scritto = attivaCessione({ ...acceso, cessione: { ...acceso.cessione, attiva: false, prezzoPreliminare: "110.000" } }, tasso);
    expect(scritto.cessione.prezzoPreliminare).toBe("110.000");
    expect(attivaCessione(modulo(), null).cessione.denaroTipo).toBe("nessuno");
  });
});

describe("dai dati salvati a una nuova versione", () => {
  it("il caso del LEGGIMI fa il giro completo senza perdere niente", () => {
    const valori = valoriDaDatiSalvati(INPUT, { beneId: BENE_ID, tipo: "definitivo", titolo: "Seconda offerta" });
    expect(valori).toMatchObject({ beneId: BENE_ID, tipo: "definitivo", titolo: "Seconda offerta", prezzoAcquisto: "120.000" });
    // Tre valori diversi restano per scenario; uno solo si scrive una volta.
    expect(valori.voci.imprevisti.diverse).toBe(true);
    expect(valori.voci.opere).toMatchObject({ diverse: false, tutti: "90.000" });
    const { dati, nonValidi } = datiDaValori(valori);
    expect(nonValidi).toEqual([]);
    expect(inputDaDati(dati).input).toEqual(INPUT);
  });

  it("tre valori uguali per scenario diventano uno solo", () => {
    const valori = valoriDaDatiSalvati({ ...INPUT, opere: { peggiore: 1000, target: 1000, migliore: 1000 } }, { beneId: BENE_ID, tipo: "preventivo", titolo: null });
    expect(valori.voci.opere).toEqual({ diverse: false, tutti: "1.000", peggiore: "", target: "", migliore: "" });
  });

  it("dati salvati strani o vuoti danno un modulo vuoto, mai un errore", () => {
    for (const dati of [null, undefined, 42, "testo", [], { prova: true }, { unitaFinali: "no", superfici: [1], durataMesi: "x", cessione: 3 }]) {
      const valori = valoriDaDatiSalvati(dati, { beneId: BENE_ID, tipo: "preventivo", titolo: null });
      expect(valori.unitaFinali).toEqual([{ nome: "Unità 1", mq: "", prezzo: "" }]);
      expect(valori.unitaIniziali).toEqual([{ nome: "Unità 1", mq: "" }]);
      expect(valori.prezzoAcquisto).toBe("");
      expect(valori.cessione.attiva).toBe(false);
      expect(valori.regime).toBe("privato_seconda_casa");
    }
  });

  it("al massimo 50 righe di unità, anche se il JSON ne ha di più", () => {
    const tante = Array.from({ length: 60 }, (_, indice) => ({ nome: `Unità ${indice + 1}`, mq: 10, prezzo: 1000 }));
    expect(valoriDaDatiSalvati({ unitaFinali: tante }, { beneId: BENE_ID, tipo: "preventivo", titolo: null }).unitaFinali).toHaveLength(50);
  });
});

describe("nomi dei campi", () => {
  it("il nome è il percorso dei dati con i punti", () => {
    expect(nomeCampo("unitaFinali", 2, "prezzo")).toBe("unitaFinali.2.prezzo");
    expect(frazione(4.75)).toBe(0.0475);
  });

  it("nel riepilogo degli errori ogni campo ha un nome leggibile", () => {
    expect(etichettaCampo("prezzoAcquisto")).toBe("Prezzo d'acquisto");
    expect(etichettaCampo("superfici.commerciali")).toBe("Mq commerciali");
    expect(etichettaCampo("durataMesi.target")).toBe("Durata in mesi, scenario target");
    expect(etichettaCampo("unitaFinali.1.prezzo")).toBe("Unità finale 2, prezzo atteso");
    expect(etichettaCampo("unitaIniziali.0.mq")).toBe("Unità iniziale 1, mq");
    expect(etichettaCampo("voci.opere.peggiore")).toBe(`${NOMI_VOCI_SPESA.opere}, scenario peggiore`);
    expect(etichettaCampo("sovrascritture.imposte.tutti")).toBe(`${NOMI_VOCI_SPESA.imposte} scritta a mano`);
    expect(etichettaCampo("cessione.caparra")).toBe("Cessione: caparra");
    // Nomi sconosciuti (o furbi) restano come sono.
    expect(etichettaCampo("voci.toString")).toBe("voci.toString");
    expect(etichettaCampo("constructor")).toBe("constructor");
    expect(etichettaCampo("cessione.toString")).toBe("Cessione: tostring");
  });
});
