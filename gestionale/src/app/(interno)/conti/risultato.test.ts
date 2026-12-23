// Rileggere un calcolo salvato: numeri per le colonne del database, separazione dei dati,
// ricalcolo con i parametri salvati, differenze con i numeri salvati e righe delle tabelle
// voci × scenari (acquisto e cessione del preliminare). Il caso è quello inventato delle prove del
// modulo (caso-esempio.ts), con i parametri di esempio.
import { describe, expect, it } from "vitest";
import {
  calcolaCessionePreliminare,
  calcolaMaxVeloce,
  calcolaRoi,
  ETICHETTE_ESITO,
  PARAMETRI_ESEMPIO,
  SCENARI_ROI,
  VOCI_ALTRI_COSTI,
  VOCI_SPESA,
} from "@/conti";
import { ATTESI, CESSIONE, INPUT, PARAMETRI_ROI, TOLLERANZE } from "./caso-esempio";
import {
  contaControlli,
  contoCessione,
  contoPerScenari,
  differenzeRoi,
  differenzeVeloce,
  elencoParole,
  inputVeloceDa,
  limita,
  parametriRoiDa,
  prezzoColonna,
  rileggiRoi,
  rileggiVeloce,
  separaDati,
  testoControlli,
  type GruppoConto,
  type NumeriSalvati,
} from "./risultato";

const RISULTATO = calcolaRoi(INPUT, PARAMETRI_ROI);
const CON_CESSIONE = { ...INPUT, cessione: CESSIONE };

/** I numeri come li salva il server nelle colonne del calcolo. */
function salvati(): NumeriSalvati {
  return {
    offertaMax: prezzoColonna(RISULTATO.offertaMax),
    prezzoLimite: prezzoColonna(RISULTATO.prezzoLimite),
    esito: RISULTATO.esito === "incompleto" ? null : RISULTATO.esito,
    roiTarget: Number(RISULTATO.scenari.target.roi?.toFixed(6)),
    roeTarget: Number(RISULTATO.scenari.target.roeAnnuo?.toFixed(6)),
  };
}

/** Un numero calcolato contro quello atteso del foglio, con lo scarto ammesso. */
function circa(valore: number | null, atteso: number, tolleranza: number) {
  expect(valore).not.toBeNull();
  expect(Math.abs((valore ?? Number.NaN) - atteso)).toBeLessThanOrEqual(tolleranza);
}

const righeDi = (gruppi: GruppoConto[]) => gruppi.flatMap((gruppo) => gruppo.righe);

describe("il caso d'esempio", () => {
  it("nella forma in cui lo salva il gestionale dà i numeri del foglio", () => {
    circa(RISULTATO.offertaMax, ATTESI.offertaMax, TOLLERANZE.importi);
    circa(RISULTATO.prezzoLimite, ATTESI.prezzoLimite, TOLLERANZE.importi);
    for (const [scenario, attesi] of [
      ["target", ATTESI.target],
      ["migliore", ATTESI.best],
    ] as const) {
      const s = RISULTATO.scenari[scenario];
      circa(s.vendita, attesi.vendita, TOLLERANZE.importi);
      circa(s.speseTotali, attesi.speseTotali, TOLLERANZE.importi);
      circa(s.utile, attesi.utileLordo, TOLLERANZE.importi);
      circa(s.cashOut, attesi.servono, TOLLERANZE.importi);
      circa(s.roi, attesi.roi, TOLLERANZE.rapporti);
      circa(s.roeAnnuo, attesi.roeAnnuo, TOLLERANZE.rapporti);
      expect(s.esito === null ? null : ETICHETTE_ESITO[s.esito]).toBe(attesi.esito);
    }
    // L'esito del calcolo lo decide il ROI del target.
    expect(RISULTATO.esito).toBe("borderline");
  });
});

describe("numeri per le colonne", () => {
  it("i rendimenti fuori misura non si salvano", () => {
    expect(limita(0.25)).toBe(0.25);
    expect(limita(-0.5)).toBe(-0.5);
    expect(limita(1000)).toBeNull();
    expect(limita(Number.NaN)).toBeNull();
    expect(limita(Number.POSITIVE_INFINITY)).toBeNull();
    expect(limita(null)).toBeNull();
  });

  it("i prezzi al centesimo per difetto, mai negativi", () => {
    expect(prezzoColonna(116397.1899)).toBe(116397.18);
    expect(prezzoColonna(100.1)).toBe(100.1);
    expect(prezzoColonna(0)).toBe(0);
    expect(prezzoColonna(-1)).toBeNull();
    expect(prezzoColonna(1e11)).toBeNull();
    expect(prezzoColonna(null)).toBeNull();
  });
});

describe("rileggere un Calcolo ROI", () => {
  it("separa la cessione dai dati del motore", () => {
    const separati = separaDati(CON_CESSIONE);
    expect(separati.input).toEqual(INPUT);
    expect(separati.cessione).toEqual(CESSIONE);
    expect(separaDati(INPUT).cessione).toBeNull();
    // Dati strani: un input vuoto che il motore sa giudicare, mai un'eccezione.
    expect(separaDati(null).input).toMatchObject({ unitaFinali: [], prezzoAcquisto: null, durataMesi: null });
    expect(separaDati({ cessione: "no" }).cessione).toBeNull();
  });

  it("con i parametri salvati rifà esattamente il conto", () => {
    const riletto = rileggiRoi(INPUT, PARAMETRI_ROI);
    expect(riletto.risultato).toEqual(RISULTATO);
    expect(riletto.cessione).toBeNull();
    expect(riletto.cessioneInput).toBeNull();
    // Lo strumento MCP salva tutti i parametri dei conti: servono solo i tre gruppi del calcolo.
    expect(parametriRoiDa(PARAMETRI_ESEMPIO)).toEqual(PARAMETRI_ROI);
    expect(rileggiRoi(INPUT, PARAMETRI_ESEMPIO).risultato).toEqual(RISULTATO);
  });

  it("con la cessione salvata rifà anche il foglio della cessione, senza toccare il conto d'acquisto", () => {
    const riletto = rileggiRoi(CON_CESSIONE, PARAMETRI_ROI);
    expect(riletto.cessioneInput).toEqual(CESSIONE);
    expect(riletto.risultato).toEqual(RISULTATO);
    expect(riletto.cessione).toEqual(calcolaCessionePreliminare(INPUT, CESSIONE, PARAMETRI_ROI));
    expect(riletto.cessione?.attiva).toBe(true);
    expect(riletto.cessione?.scenari.target.utile).not.toBeNull();
  });

  it("dati o parametri rovinati danno un calcolo incompleto, non un errore", () => {
    for (const [dati, parametri] of [
      [{ prova: true }, { esempio: true }],
      [null, null],
      [INPUT, {}],
      ["testo", []],
      [{ ...INPUT, cessione: { caparra: "tanta" } }, {}],
    ] as const) {
      const riletto = rileggiRoi(dati, parametri);
      expect(riletto.risultato.esito).toBe("incompleto");
      expect(riletto.risultato.controlli.length).toBeGreaterThan(0);
    }
  });

  it("dice quali numeri salvati non tornano con il conto rifatto", () => {
    expect(differenzeRoi(salvati(), RISULTATO)).toEqual([]);
    const offertaMax = (salvati().offertaMax ?? 0) + 100;
    expect(differenzeRoi({ ...salvati(), offertaMax }, RISULTATO)).toEqual(["offerta max"]);
    expect(differenzeRoi({ ...salvati(), esito: "in_target", roiTarget: 0.5 }, RISULTATO)).toEqual(["esito", "ROI del target"]);
    expect(differenzeRoi({ ...salvati(), prezzoLimite: null, roeTarget: null }, RISULTATO)).toEqual(["prezzo limite", "ROE annuo del target"]);
    // Un centesimo di scarto (lo strumento MCP arrotonda, il gestionale tronca) non è una differenza.
    expect(differenzeRoi({ ...salvati(), prezzoLimite: (salvati().prezzoLimite ?? 0) + 0.01 }, RISULTATO)).toEqual([]);
  });
});

describe("rileggere un max veloce", () => {
  const PARAMETRI = PARAMETRI_ESEMPIO.maxVeloce;

  it("legge i dati salvati con prudenza e rifà il conto", () => {
    const input = { mq: 80, zona: "Centro", pratiche: 4000, senzaProvvigioneAcquisto: true };
    const riletto = rileggiVeloce(input, PARAMETRI);
    expect(riletto.input).toEqual({ ...input, uscitaEuroMq: null });
    expect(riletto.risultato).toEqual(calcolaMaxVeloce(input, PARAMETRI));
    const prudente = riletto.risultato.conLavoriMassimi;
    const numeri = { offertaMax: prezzoColonna(prudente?.prezzoMax ?? null), prezzoLimite: prezzoColonna(prudente?.prezzoLimite ?? null) };
    expect(differenzeVeloce(numeri, riletto.risultato)).toEqual([]);
    expect(differenzeVeloce({ ...numeri, prezzoLimite: null }, riletto.risultato)).toEqual(["prezzo limite"]);
  });

  it("senza l'indicazione «senza provvigione» (strumento MCP) vale con provvigione", () => {
    expect(inputVeloceDa({ mq: 80, zona: 3 })).toEqual({ mq: 80, zona: null, uscitaEuroMq: null, pratiche: null, senzaProvvigioneAcquisto: false });
    expect(inputVeloceDa(null).mq).toBeNull();
    expect(rileggiVeloce({}, {}).risultato.controlli.some((controllo) => controllo.livello === "errore")).toBe(true);
  });
});

describe("la tabella voci × scenari dell'acquisto", () => {
  const gruppi = contoPerScenari(RISULTATO);
  const righe = righeDi(gruppi);
  const riga = (chiave: string) => righe.find((r) => r.chiave === chiave);

  it("ha le righe del foglio, nell'ordine del foglio", () => {
    expect(gruppi.map((gruppo) => gruppo.chiave)).toEqual(["ricavo", "spese", "risultato", "tempi"]);
    const spese = gruppi[1]?.righe.map((r) => r.chiave) ?? [];
    const voci = spese.filter((chiave) => !chiave.includes(".") && chiave !== "speseTotali");
    expect(voci).toEqual([...VOCI_SPESA]);
    // Il dettaglio degli altri costi subito sotto la loro voce, il totale in fondo.
    const altri = spese.indexOf("altriCosti");
    expect(spese.slice(altri + 1, altri + 1 + VOCI_ALTRI_COSTI.length)).toEqual(VOCI_ALTRI_COSTI.map((voce) => `altriCosti.${voce}`));
    expect(spese.at(-1)).toBe("speseTotali");
    expect(new Set(righe.map((r) => r.chiave)).size).toBe(righe.length);
  });

  it("ha due colonne sole, TARGET e BEST, con i valori degli scenari del risultato", () => {
    for (const r of righe) expect(Object.keys(r.valori)).toEqual([...SCENARI_ROI]);
    for (const scenario of SCENARI_ROI) {
      expect(riga("vendita")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].vendita);
      expect(riga("speseTotali")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].speseTotali);
      expect(riga("roi")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].roi);
      expect(riga("cashOut")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].cashOut);
    }
    expect(riga("durataMesi")?.valori).toEqual({ target: 12, migliore: 10 });
    expect(riga("imprevisti")?.valori).toEqual({ target: 9000, migliore: 6000 });
  });

  it("le stime fiscali sono segnate, il ROI si giudica con le soglie, ogni riga ha il suo formato", () => {
    expect(righe.filter((r) => r.stima).map((r) => r.chiave)).toEqual(["imposte", "impostaUtile", "utileNetto", "roeNettoAnnuo"]);
    expect(righe.filter((r) => r.roi).map((r) => r.chiave)).toEqual(["roi"]);
    expect(riga("utile")).toMatchObject({ formato: "euro", tipo: "risultato", stima: false });
    expect(riga("roi")).toMatchObject({ formato: "percentuale", tipo: "risultato" });
    expect(riga("speseTotali")?.tipo).toBe("totale");
    expect(riga("durataMesi")?.formato).toBe("mesi");
    // L'acconto sulle opere è una percentuale tonda: senza decimali.
    expect(riga("accontoApplicato")).toMatchObject({ formato: "quota", valori: { target: 0.8, migliore: 0.8 } });
    expect(riga("venditaEuroMq")).toMatchObject({ formato: "euroMq", valori: { target: 3000 } });
  });

  it("il dettaglio degli altri costi è uguale nei due scenari e somma alla voce", () => {
    expect(riga("altriCosti.condominio")).toMatchObject({ tipo: "dettaglio", valori: { target: 1200, migliore: 1200 } });
    const dettaglio = VOCI_ALTRI_COSTI.map((voce) => riga(`altriCosti.${voce}`)?.valori.target ?? 0);
    expect(dettaglio.reduce((somma, valore) => somma + valore, 0)).toBe(riga("altriCosti")?.valori.target);
    expect(riga("altriCosti")?.valori.target).toBe(ATTESI.target.altriCosti);
  });

  it("un valore che manca resta null (la tabella scrive «—»), mai zero", () => {
    const vuoto = righeDi(contoPerScenari(calcolaRoi({ ...INPUT, opere: null, prezzoAcquisto: null }, PARAMETRI_ROI)));
    expect(vuoto.find((r) => r.chiave === "opere")?.valori).toEqual({ target: null, migliore: null });
    expect(vuoto.find((r) => r.chiave === "roi")?.valori).toEqual({ target: null, migliore: null });
    expect(vuoto.find((r) => r.chiave === "prezzoEuroMq")?.valori).toEqual({ target: null, migliore: null });
  });
});

describe("la tabella della cessione del preliminare", () => {
  const cessione = calcolaCessionePreliminare(INPUT, CESSIONE, PARAMETRI_ROI);
  const gruppi = contoCessione(cessione);
  const righe = righeDi(gruppi);
  const riga = (chiave: string) => righe.find((r) => r.chiave === chiave);

  it("ha il blocco della cessione e, sotto, «se la cessione salta», nell'ordine del foglio", () => {
    expect(gruppi.map((gruppo) => gruppo.chiave)).toEqual(["cessione", "seSalta"]);
    expect(gruppi[0]?.righe.map((r) => r.chiave)).toEqual([
      "prezzoAcquisto",
      "prezzoVendita",
      "prezzoCessione",
      "lavoriCantiere",
      "agenzieNotaioDenaro",
      "utile",
      "cassaAllaFirma",
      "cassaTotale",
      "prezzoMaxPreliminare",
    ]);
    expect(gruppi[1]?.righe.map((r) => r.chiave)).toEqual(["seSalta.utile", "seSalta.roi", "seSalta.cassaInPiu", "seSalta.cassaTotale"]);
    expect(righe.filter((r) => r.roi).map((r) => r.chiave)).toEqual(["seSalta.roi"]);
    expect(righe.some((r) => r.stima)).toBe(false);
  });

  it("i valori vengono dagli scenari della cessione", () => {
    for (const scenario of SCENARI_ROI) {
      const s = cessione.scenari[scenario];
      expect(riga("utile")?.valori[scenario]).toBe(s.utile);
      expect(riga("cassaAllaFirma")?.valori[scenario]).toBe(s.cassaAllaFirma);
      expect(riga("cassaTotale")?.valori[scenario]).toBe(s.cassaTotale);
      expect(riga("prezzoMaxPreliminare")?.valori[scenario]).toBe(s.prezzoMaxPreliminare);
      expect(riga("seSalta.utile")?.valori[scenario]).toBe(s.seSalta.utile);
      expect(riga("seSalta.roi")?.valori[scenario]).toBe(s.seSalta.roi);
      // Il prezzo della cessione è la vendita ai compratori meno l'acquisto dai venditori.
      expect(riga("prezzoCessione")?.valori[scenario]).toBe((s.prezzoVendita ?? Number.NaN) - (s.prezzoAcquisto ?? Number.NaN));
    }
    // Il prezzo del preliminare non è scritto: vale quello dell'acquisto.
    expect(riga("prezzoAcquisto")?.valori).toEqual({ target: 148000, migliore: 148000 });
    expect(riga("prezzoVendita")?.valori.target).toBe(ATTESI.target.vendita);
    expect(riga("utile")?.valori.target).not.toBeNull();
  });

  it("senza caparra il foglio resta vuoto: tutte le righe a null, mai zero", () => {
    const senza = calcolaCessionePreliminare(INPUT, { ...CESSIONE, caparra: null }, PARAMETRI_ROI);
    expect(senza.attiva).toBe(false);
    for (const r of righeDi(contoCessione(senza))) expect(r.valori).toEqual({ target: null, migliore: null });
  });
});

describe("parole dei controlli", () => {
  it("conta errori e avvisi e lo dice in italiano", () => {
    expect(testoControlli([])).toBe("nessun controllo da segnalare");
    expect(testoControlli([{ livello: "errore" }])).toBe("1 errore");
    expect(testoControlli([{ livello: "avviso" }, { livello: "errore" }, { livello: "avviso" }, { livello: "avviso" }])).toBe("1 errore e 3 avvisi");
    expect(contaControlli([{ livello: "errore" }, { livello: "errore" }])).toEqual({ errori: 2, avvisi: 0 });
  });

  it("un elenco di parole con la «e» prima dell'ultima, «ed» davanti a una e", () => {
    expect(elencoParole([])).toBe("");
    expect(elencoParole(["offerta max"])).toBe("offerta max");
    expect(elencoParole(["offerta max", "prezzo limite"])).toBe("offerta max e prezzo limite");
    expect(elencoParole(["offerta max", "prezzo limite", "esito"])).toBe("offerta max, prezzo limite ed esito");
    expect(elencoParole(["a", "b", "c"])).toBe("a, b e c");
  });
});
