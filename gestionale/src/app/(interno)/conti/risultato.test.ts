// Rileggere un calcolo salvato: numeri per le colonne del database, separazione dei dati,
// ricalcolo con i parametri salvati, differenze con i numeri salvati e righe della tabella
// voci × scenari. Il caso è quello inventato del LEGGIMI dei conti, con i parametri di esempio.
import { describe, expect, it } from "vitest";
import {
  calcolaCessionePreliminare,
  calcolaMaxVeloce,
  calcolaRoi,
  PARAMETRI_ESEMPIO,
  SCENARI,
  VOCI_ALTRI_COSTI,
  VOCI_SPESA,
  type InputCalcoloRoi,
  type InputCessionePreliminare,
  type ParametriCalcoloRoi,
} from "@/conti";
import esempio from "@/conti/prove/accettazione.esempio.json";
import {
  contaControlli,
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
  vociCessioneVuote,
  type NumeriSalvati,
} from "./risultato";

const INPUT = esempio.input as unknown as InputCalcoloRoi;
const PARAMETRI_ROI: ParametriCalcoloRoi = {
  calcolo: PARAMETRI_ESEMPIO.calcolo,
  vendite: PARAMETRI_ESEMPIO.vendite,
  imposte: PARAMETRI_ESEMPIO.imposte,
};
const RISULTATO = calcolaRoi(INPUT, PARAMETRI_ROI);

/** I numeri come li salva il server nelle colonne del calcolo. */
function salvati(): NumeriSalvati {
  return {
    offertaMax: prezzoColonna(RISULTATO.offertaMax),
    prezzoLimite: prezzoColonna(RISULTATO.prezzoLimite),
    esito: RISULTATO.esito === "incompleto" ? null : RISULTATO.esito,
    roiPeggiore: Number(RISULTATO.scenari.peggiore.roi?.toFixed(6)),
    roiTarget: Number(RISULTATO.scenari.target.roi?.toFixed(6)),
    roeTarget: Number(RISULTATO.scenari.target.roeAnnuo?.toFixed(6)),
  };
}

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
    const cessione = { prezzoPreliminare: 120000, caparra: 20000, valoreCessione: 150000 };
    const separati = separaDati({ ...INPUT, cessione });
    expect(separati.input).toEqual(INPUT);
    expect(separati.cessione).toEqual(cessione);
    expect(separaDati(INPUT).cessione).toBeNull();
    // Dati strani: un input vuoto che il motore sa giudicare, mai un'eccezione.
    expect(separaDati(null).input).toMatchObject({ unitaFinali: [], prezzoAcquisto: null, durataMesi: null });
    expect(separaDati({ cessione: "no" }).cessione).toBeNull();
  });

  it("con i parametri salvati rifà esattamente il conto", () => {
    const riletto = rileggiRoi(INPUT, PARAMETRI_ROI);
    expect(riletto.risultato).toEqual(RISULTATO);
    expect(riletto.cessione).toBeNull();
    // Lo strumento MCP salva tutti i parametri dei conti: servono solo i tre gruppi del calcolo.
    expect(parametriRoiDa(PARAMETRI_ESEMPIO)).toEqual(PARAMETRI_ROI);
    expect(rileggiRoi(INPUT, PARAMETRI_ESEMPIO).risultato).toEqual(RISULTATO);
  });

  it("dati o parametri rovinati danno un calcolo incompleto, non un errore", () => {
    for (const [dati, parametri] of [
      [{ prova: true }, { esempio: true }],
      [null, null],
      [INPUT, {}],
      ["testo", []],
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

describe("la tabella voci × scenari", () => {
  const gruppi = contoPerScenari(RISULTATO);
  const righe = gruppi.flatMap((gruppo) => gruppo.righe);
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
  });

  it("i valori vengono dagli scenari del risultato, e le stime fiscali sono segnate", () => {
    for (const scenario of SCENARI) {
      expect(riga("vendita")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].vendita);
      expect(riga("speseTotali")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].speseTotali);
      expect(riga("roi")?.valori[scenario]).toBe(RISULTATO.scenari[scenario].roi);
    }
    expect(riga("imposte")?.stima).toBe(true);
    expect(riga("utileNetto")?.stima).toBe(true);
    expect(riga("roeNettoAnnuo")?.stima).toBe(true);
    expect(riga("utile")?.stima).toBe(false);
    expect(riga("roi")?.roi).toBe(true);
    expect(riga("altriCosti.condominio")?.tipo).toBe("dettaglio");
  });

  it("le voci scritte a mano sono segnate solo negli scenari dove lo sono", () => {
    const conMano = calcolaRoi({ ...INPUT, sovrascritture: { imposte: { peggiore: 9000, target: null, migliore: null } } }, PARAMETRI_ROI);
    const imposte = contoPerScenari(conMano)
      .flatMap((gruppo) => gruppo.righe)
      .find((r) => r.chiave === "imposte");
    expect(imposte?.aMano).toEqual(["peggiore"]);
    expect(imposte?.valori.peggiore).toBe(9000);
    expect(riga("imposte")?.aMano).toEqual([]);
  });

  it("un valore che manca resta null (la tabella scrive «—»), mai zero", () => {
    const vuoto = contoPerScenari(calcolaRoi({ ...INPUT, opere: null, prezzoAcquisto: null }, PARAMETRI_ROI));
    const opere = vuoto.flatMap((gruppo) => gruppo.righe).find((r) => r.chiave === "opere");
    expect(opere?.valori).toEqual({ peggiore: null, target: null, migliore: null });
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

describe("voci vuote della cessione", () => {
  // Gli obbligatori, con importi tondi inventati: le voci facoltative si aggiungono una prova alla volta.
  const base: InputCessionePreliminare = { prezzoPreliminare: 200000, caparra: 20000, valoreCessione: 260000 };
  const piena: InputCessionePreliminare = {
    ...base,
    notaioRegistrazione: 1000,
    agenziaPreliminare: { tipo: "importo", valore: 0 },
    lavori: 0,
    provvigioneCessione: { tipo: "percentuale", valore: 0.03 },
    costoDenaro: { tipo: "importo", valore: 0 },
  };
  const avvisoVuote = (input: InputCessionePreliminare) =>
    calcolaCessionePreliminare(input).controlli.find((controllo) => controllo.codice === "voci_non_compilate");

  it("una voce scritta, anche a zero, non è vuota: il motore non la segnala", () => {
    expect(vociCessioneVuote(piena).size).toBe(0);
    expect(avvisoVuote(piena)).toBeUndefined();
  });

  it("sono vuote le stesse voci che il motore conta zero e segnala come non compilate", () => {
    expect([...vociCessioneVuote(base)].sort()).toEqual(
      ["agenziaPreliminare", "costoDenaro", "lavori", "notaioRegistrazione", "provvigioneCessione"],
    );
    expect(avvisoVuote(base)).toBeDefined();
    const conto = calcolaCessionePreliminare(base).conto;
    expect(conto?.notaioRegistrazione).toBe(0);
    expect(conto?.costoDenaro).toBe(0);

    const dueVuote: InputCessionePreliminare = { ...piena, lavori: null, costoDenaro: null };
    expect([...vociCessioneVuote(dueVuote)].sort()).toEqual(["costoDenaro", "lavori"]);
    expect(avvisoVuote(dueVuote)?.messaggio).toContain("lavori");
    expect(avvisoVuote(dueVuote)?.messaggio).toContain("costo del denaro");
  });
});
