// I numeri dell'area riservata sui dati del prototipo della specifica (design/area-investitori,
// SPEC.md §3.2): tre partecipazioni, una chiusa (quota dell'utile), un prestito in cantiere e una
// quota in vendita. Le cifre attese sono quelle scritte nella tabella della specifica: se una
// formula cambia, la prova lo dice. Nomi, indirizzi e importi sono inventati.
import { describe, expect, it } from "vitest";
import {
  rendicontoPosizione,
  stimeAllAvvio,
  stimeInVigore,
  type Flusso,
  type Formula,
  type PeriodicitaInteressi,
  type Posizione,
  type PosizioneConConti,
  type StatoPosizione,
  type Stima,
  type TipoFlusso,
  type VoceStima,
} from "@/app/(interno)/investitori/valori";
import {
  chiaveData,
  esitoRispettoAvvio,
  faseFoto,
  filtraMovimenti,
  guadagnoRealizzato,
  meseDopo,
  movimentiDi,
  noteStime,
  numeriPanoramica,
  operazioniPerFiltro,
  ordinaPartecipazioni,
  percorsoScalini,
  previstoAperte,
  prossimoIncasso,
  righeRealizzato,
  righeStima,
  scalaGrafico,
  scenariUguali,
  serieGrafico,
  somma,
  statoArea,
  statoUnita,
  tacche,
  tappeOperazione,
  totaliMovimenti,
  ultimoAggiornamento,
  type OperazioneArea,
  type UnitaArea,
} from "./calcoli";

// ─── Dati del prototipo ─────────────────────────────────────────────────────────────────────

/** Un flusso: tipo, data prevista, importo; con la data effettiva è registrato (stesso importo). */
type DatiFlusso = [tipo: TipoFlusso, dataPrevista: string, importo: number, fatto?: string];
/** Una stima: voce, peggiore, target, all'avvio, nota. */
type DatiStima = [voce: VoceStima, peggiore: string, target: string, avvio?: boolean, nota?: string];

let progressivo = 0;
function prossimoId(prefisso: string): string {
  progressivo += 1;
  return `${prefisso}-${String(progressivo).padStart(3, "0")}`;
}

interface DatiPartecipazione {
  operazione: string;
  codice: string;
  nome: string;
  formula: Formula;
  capitale: number;
  stato?: StatoPosizione;
  tassoAnnuo?: number;
  quotaUtile?: number;
  periodicita?: PeriodicitaInteressi;
  inizio?: string;
  scadenza?: string;
  flussi?: DatiFlusso[];
  stime?: DatiStima[];
}

/** Una partecipazione completa, con rendiconto e stime calcolati come fa il modulo investitori. */
function partecipazione(d: DatiPartecipazione): PosizioneConConti {
  const id = `posizione-${d.codice}`;
  const posizione: Posizione = {
    id,
    operazioneId: d.operazione,
    operazioneCodice: d.codice,
    operazioneNome: d.nome,
    operazioneStato: null,
    contattoId: "contatto-esempio",
    contattoNome: "Investitrice Esempio",
    formula: d.formula,
    capitale: d.capitale,
    tassoAnnuo: d.tassoAnnuo ?? null,
    quotaUtile: d.quotaUtile ?? null,
    compensoPercentuale: null,
    compensoFisso: null,
    periodicitaInteressi: d.periodicita ?? null,
    dataInizio: d.inizio ?? null,
    scadenza: d.scadenza ?? null,
    stato: d.stato ?? "attiva",
    note: null,
    contrattoId: null,
    aggiornatoIl: "2026-01-02T09:00:00+00",
  };
  const flussi: Flusso[] = (d.flussi ?? []).map(([tipo, dataPrevista, importo, fatto]) => ({
    id: prossimoId("flusso"),
    posizioneId: id,
    tipo,
    dataPrevista,
    importoPrevisto: importo,
    dataEffettiva: fatto ?? null,
    importoEffettivo: fatto ? importo : null,
    note: null,
  }));
  const stime: Stima[] = (d.stime ?? []).map(([voce, peggiore, target, avvio = false, nota]) => {
    const idStima = prossimoId("stima");
    return {
      id: idStima,
      posizioneId: id,
      voce,
      peggiore,
      target,
      avvio,
      validaDal: avvio ? "2025-03-01" : "2026-06-30",
      nota: nota ?? null,
      scrittaDa: null,
      creatoIl: `${avvio ? "2025-03-01" : "2026-06-30"}T09:00:00.${idStima.slice(-3)}+00`,
    };
  });
  return {
    posizione,
    flussi,
    stime,
    stimeInVigore: stimeInVigore(stime),
    stimeAvvio: stimeAllAvvio(stime),
    rendiconto: rendicontoPosizione(posizione, flussi),
    previsione: null,
  };
}

/** «Cagliari» del prototipo: chiusa, quota dell'utile, 60.000 versati e rientrati, 9.840 di utile. */
const CHIUSA = partecipazione({
  operazione: "op-chiusa",
  codice: "ML-001",
  nome: "Città Esempio - Via delle Prove 1 (Centro)",
  formula: "quota_utile",
  capitale: 60000,
  quotaUtile: 0.5,
  stato: "chiusa",
  flussi: [
    ["versamento", "2025-03-10", 60000, "2025-03-10"],
    ["rimborso_capitale", "2026-04-15", 60000, "2026-04-15"],
    ["distribuzione_utile", "2026-04-15", 9840, "2026-04-15"],
  ],
  stime: [
    ["utile", "3000", "10500", true],
    ["durata", "18", "12", true],
  ],
});

/** «Quartu»: prestito al 7%, interessi ogni sei mesi, 18 mesi; la prima rata è pagata. */
const PRESTITO = partecipazione({
  operazione: "op-prestito",
  codice: "ML-002",
  nome: "Paese Finto - Via Esempio 2",
  formula: "prestito",
  capitale: 40000,
  tassoAnnuo: 0.07,
  periodicita: "semestrale",
  inizio: "2026-05-01",
  scadenza: "2027-11-01",
  flussi: [
    ["versamento", "2026-05-01", 40000, "2026-05-01"],
    ["interessi", "2026-10-31", 1400, "2026-10-31"],
    ["interessi", "2027-04-30", 1400],
    ["interessi", "2027-10-31", 1400],
    ["rimborso_capitale", "2027-10-31", 40000],
  ],
  stime: [
    ["interessi_da_ricevere", "2800", "2800"],
    ["rimborso", "40000", "40000"],
    ["rientro", "2028-04", "2027-10"],
    ["durata", "24", "18"],
  ],
});

/** «Sassari»: quota dell'utile in vendita, nessun incasso ancora. */
const QUOTA = partecipazione({
  operazione: "op-quota",
  codice: "AS-003",
  nome: "Borgo Prova - Corso Finto 3",
  formula: "quota_utile",
  capitale: 35000,
  quotaUtile: 0.4,
  flussi: [["versamento", "2026-02-05", 35000, "2026-02-05"]],
  stime: [
    ["utile", "1200", "6300", false, "Nel peggiore le unità si vendono al prezzo più basso."],
    ["rimborso", "35000", "35000"],
    ["rientro", "2027-12", "2027-06"],
    ["chiusura", "2027-12", "2027-06"],
    ["durata", "24", "18"],
  ],
});

const TUTTE = [CHIUSA, PRESTITO, QUOTA];
const OGGI = "2026-12-11";

function operazione(o: Partial<OperazioneArea> & Pick<OperazioneArea, "id" | "stato">): OperazioneArea {
  return {
    codice: "ML-001",
    nome: "Città Esempio - Via delle Prove 1 (Centro)",
    tipo: "frazionamento",
    canale: "mercato",
    comune: "Città Esempio",
    dataAcquisto: null,
    dataChiusura: null,
    durataPrevistaMesi: null,
    inizioLavori: null,
    fineLavori: null,
    lavoriRealizzato: null,
    lavoriPrevisto: null,
    prossimaTappa: null,
    prossimaData: null,
    unita: [],
    aggiornamenti: [],
    ...o,
  };
}

function unita(nome: string, stato: string, prezzo: number | null = null, data: string | null = null): UnitaArea {
  return { nome, mq: 60, stato, prezzo, data };
}

// ─── Panoramica ─────────────────────────────────────────────────────────────────────────────

describe("panoramica: le cifre della tabella §3.2", () => {
  it("capitale investito oggi, rientrato, interessi e utili, operazioni attive e chiuse", () => {
    expect(numeriPanoramica(TUTTE)).toEqual({
      versato: 135000,
      rientrato: 60000,
      incassati: 11240,
      investitoOggi: 75000,
      aperte: 2,
      chiuse: 1,
      verifica: { daMovimenti: 75000, daContratti: 75000, torna: true },
    });
  });

  it("la verifica incrociata non torna se manca un versamento registrato", () => {
    const senzaVersamento = partecipazione({
      operazione: "op-quota",
      codice: "AS-003",
      nome: "Borgo Prova - Corso Finto 3",
      formula: "quota_utile",
      capitale: 35000,
      quotaUtile: 0.4,
      flussi: [["versamento", "2026-02-05", 35000]],
    });
    const numeri = numeriPanoramica([CHIUSA, PRESTITO, senzaVersamento]);
    // Le cifre restano quelle dei movimenti: il capitale del contratto non le sostituisce.
    expect(numeri.investitoOggi).toBe(40000);
    expect(numeri.verifica).toEqual({ daMovimenti: 40000, daContratti: 75000, torna: false });
  });

  it("risultato previsto delle operazioni aperte: 4.000 nel peggiore, 9.100 nel target", () => {
    expect(previstoAperte(TUTTE)).toEqual({ scenari: { peggiore: 4000, target: 9100 }, senzaStima: [], daContratto: false });
  });

  it("un prestito senza stima conta gli interessi del contratto ancora da pagare; una quota senza stima resta fuori", () => {
    const prestitoSenzaStima = { ...PRESTITO, stime: [], stimeInVigore: {}, stimeAvvio: {} };
    const quotaSenzaStima = { ...QUOTA, stime: [], stimeInVigore: {}, stimeAvvio: {} };
    expect(previstoAperte([CHIUSA, prestitoSenzaStima, QUOTA])).toEqual({
      scenari: { peggiore: 4000, target: 9100 },
      senzaStima: [],
      daContratto: true,
    });
    const soloQuota = previstoAperte([quotaSenzaStima]);
    expect(soloQuota.scenari).toBeNull();
    expect(soloQuota.senzaStima.map((p) => p.posizione.operazioneCodice)).toEqual(["AS-003"]);
  });

  it("prossimo incasso: la seconda rata del prestito, 30 aprile 2027, 1.400 € nei due scenari", () => {
    const prossimo = prossimoIncasso(TUTTE, OGGI);
    expect(prossimo?.partecipazione.posizione.operazioneCodice).toBe("ML-002");
    expect(prossimo?.cosa).toEqual({ tipo: "rata", n: 2, di: 3 });
    expect(prossimo?.certo).toBe(true);
    expect(prossimo?.peggiore).toEqual({ data: "2027-04-30", mese: false, importo: 1400 });
    expect(prossimo?.target).toEqual(prossimo?.peggiore);
    expect(prossimo?.scaduto).toBe(false);
  });

  it("senza rate del contratto vale il rientro stimato: capitale più utile, mese per scenario", () => {
    const prossimo = prossimoIncasso([CHIUSA, QUOTA], OGGI);
    expect(prossimo?.cosa).toEqual({ tipo: "rientro", prestito: false });
    expect(prossimo?.certo).toBe(false);
    expect(prossimo?.peggiore).toEqual({ data: "2027-12", mese: true, importo: 36200 });
    expect(prossimo?.target).toEqual({ data: "2027-06", mese: true, importo: 41300 });
  });

  it("una rata passata e non registrata resta la prossima, segnata come scaduta", () => {
    expect(prossimoIncasso(TUTTE, "2027-05-10")?.scaduto).toBe(true);
  });

  it("con le sole operazioni chiuse non c'è un prossimo incasso", () => {
    expect(prossimoIncasso([CHIUSA], OGGI)).toBeNull();
  });
});

describe("panoramica: il grafico versato e rientrato", () => {
  it("cumulati mese per mese, dal primo versamento a oggi", () => {
    const serie = serieGrafico(TUTTE, OGGI);
    expect(serie[0]?.mese).toBe("2025-03");
    expect(serie.at(-1)).toEqual({ mese: "2026-12", versato: 135000, rientrato: 71240, cambiato: false });
    expect(serie).toHaveLength(22);
    expect(serie.filter((p) => p.cambiato).map(({ mese, versato, rientrato }) => [mese, versato, rientrato])).toEqual([
      ["2025-03", 60000, 0],
      ["2026-02", 95000, 0],
      ["2026-04", 95000, 69840],
      ["2026-05", 135000, 69840],
      ["2026-10", 135000, 71240],
    ]);
  });

  it("il compenso di gestione trattenuto non è un incasso", () => {
    const perConto = partecipazione({
      operazione: "op-conto",
      codice: "ML-004",
      nome: "Città Esempio - Via Inventata 4",
      formula: "conto_investitore",
      capitale: 10000,
      flussi: [
        ["versamento", "2026-01-10", 10000, "2026-01-10"],
        ["compenso_gestione", "2026-06-10", 500, "2026-06-10"],
      ],
    });
    expect(serieGrafico([perConto], "2026-07-01").at(-1)).toMatchObject({ versato: 10000, rientrato: 0 });
    expect(movimentiDi([perConto]).map((m) => m.tipo)).toEqual(["versamento"]);
  });

  it("senza versamenti non c'è grafico", () => {
    expect(serieGrafico([], OGGI)).toEqual([]);
  });

  it("l'asse verticale a multipli tondi sopra il massimo", () => {
    expect(scalaGrafico(135000)).toEqual([0, 50000, 100000, 150000]);
    expect(scalaGrafico(71240)).toEqual([0, 20000, 40000, 60000, 80000]);
    expect(scalaGrafico(0)).toEqual([0]);
  });

  it("le linee a scalini e le tacche di marzo e settembre", () => {
    expect(percorsoScalini([0, 50, 100], 100)).toBe("M0 100 H33.33 V50 H66.67 V0 H100");
    expect(percorsoScalini([], 100)).toBe("");
    expect(tacche([{ mese: "2026-01" }, { mese: "2026-02" }, { mese: "2026-03" }, { mese: "2026-09" }])).toEqual([50, 75]);
  });
});

// ─── Movimenti ──────────────────────────────────────────────────────────────────────────────

describe("movimenti", () => {
  it("totale versato 135.000 e ricevuto 71.240, come la specifica", () => {
    expect(totaliMovimenti(movimentiDi(TUTTE))).toEqual({ versato: 135000, ricevuto: 71240 });
  });

  it("solo i movimenti registrati, dal più recente, ognuno da una parte sola", () => {
    const movimenti = movimentiDi(TUTTE);
    expect(movimenti.map((m) => [m.data, m.tipo, m.verso])).toEqual([
      ["2026-10-31", "interessi", "ricevuto"],
      ["2026-05-01", "versamento", "versato"],
      ["2026-04-15", "rimborso", "ricevuto"],
      ["2026-04-15", "utile", "ricevuto"],
      ["2026-02-05", "versamento", "versato"],
      ["2025-03-10", "versamento", "versato"],
    ]);
  });

  it("i filtri per tipo e per operazione si combinano", () => {
    const movimenti = movimentiDi(TUTTE);
    expect(filtraMovimenti(movimenti, { tipo: "interessi" })).toHaveLength(1);
    expect(filtraMovimenti(movimenti, { operazione: "ML-001" })).toHaveLength(3);
    expect(filtraMovimenti(movimenti, { tipo: "versamento", operazione: "ML-001" }).map((m) => m.importo)).toEqual([60000]);
    expect(filtraMovimenti(movimenti, { tipo: "utile", operazione: "ML-002" })).toEqual([]);
  });

  it("nel filtro le operazioni si chiamano col Comune, col codice se il Comune si ripete", () => {
    const operazioni = {
      "op-chiusa": { comune: "Città Esempio" },
      "op-prestito": { comune: "Paese Finto" },
      "op-quota": { comune: "Città Esempio" },
    };
    expect(operazioniPerFiltro(TUTTE, operazioni)).toEqual([
      { codice: "AS-003", etichetta: "Città Esempio (AS-003)" },
      { codice: "ML-001", etichetta: "Città Esempio (ML-001)" },
      { codice: "ML-002", etichetta: "Paese Finto" },
    ]);
  });
});

// ─── Operazioni ─────────────────────────────────────────────────────────────────────────────

describe("operazioni: stato, tappe, unità, foto, ordine", () => {
  it("lo stato con le parole dell'area", () => {
    expect(statoArea(operazione({ id: "o", stato: "accettata" }))).toBe("acquisto");
    expect(statoArea(operazione({ id: "o", stato: "acquistata" }))).toBe("acquistata");
    expect(statoArea(operazione({ id: "o", stato: "in_lavori" }))).toBe("lavori");
    expect(statoArea(operazione({ id: "o", stato: "in_vendita", unita: [unita("A", "venduta"), unita("B", "in_vendita")] }))).toBe("inVendita");
    expect(statoArea(operazione({ id: "o", stato: "in_vendita", unita: [unita("A", "venduta"), unita("B", "venduta")] }))).toBe("venduta");
    expect(statoArea(operazione({ id: "o", stato: "chiusa" }))).toBe("chiusa");
    expect(statoArea(operazione({ id: "o", stato: "abbandonata" }))).toBe("interrotta");
  });

  it("le cinque tappe: fatte con la data, in corso da quando, la chiusura con la stima nei due scenari", () => {
    const inLavori = operazione({ id: "o", stato: "in_lavori", dataAcquisto: "2026-04-20", inizioLavori: "2026-06-01" });
    const tappe = tappeOperazione(inLavori, QUOTA.stimeInVigore.chiusura);
    expect(tappe?.map((t) => [t.chiave, t.stato, t.data])).toEqual([
      ["acquisto", "fatto", "2026-04-20"],
      ["lavori", "inCorso", "2026-06-01"],
      ["inVendita", "daFare", null],
      ["venduta", "daFare", null],
      ["chiusa", "daFare", null],
    ]);
    expect(tappe?.at(-1)?.stima).toEqual({ peggiore: "2027-12", target: "2027-06" });
    expect(tappeOperazione(operazione({ id: "o", stato: "abbandonata" }))).toBeNull();
  });

  it("un'operazione chiusa ha tutte le tappe fatte, la vendita con l'ultimo rogito", () => {
    const chiusa = operazione({
      id: "o",
      stato: "chiusa",
      dataAcquisto: "2025-03-10",
      fineLavori: "2025-11-28",
      dataChiusura: "2026-04-15",
      unita: [unita("A", "venduta", 150000, "2026-02-10"), unita("B", "venduta", 160000, "2026-03-20")],
    });
    expect(tappeOperazione(chiusa)?.map((t) => [t.stato, t.data])).toEqual([
      ["fatto", "2025-03-10"],
      ["fatto", "2025-11-28"],
      ["fatto", null],
      ["fatto", "2026-03-20"],
      ["fatto", "2026-04-15"],
    ]);
  });

  it("lo stato delle unità e la fase delle foto", () => {
    expect(["progetto", "in_vendita", "proposta", "preliminare", "venduta"].map(statoUnita)).toEqual([
      "daVendere",
      "inVendita",
      "inVendita",
      "inVendita",
      "venduta",
    ]);
    expect(faseFoto("2026-01-10", "2026-02-01", "2026-08-01")).toBe("prima");
    expect(faseFoto("2026-03-01", "2026-02-01", "2026-08-01")).toBe("durante");
    expect(faseFoto("2026-09-01", "2026-02-01", "2026-08-01")).toBe("dopo");
    expect(faseFoto("2026-09-01", "2026-02-01", null)).toBe("durante");
    expect(faseFoto("2026-09-01", null, null)).toBe("prima");
  });

  it("prima le aperte, dall'acquisto più recente, poi le chiuse", () => {
    const operazioni = {
      "op-chiusa": { dataAcquisto: "2025-03-10", dataChiusura: "2026-04-15" },
      "op-prestito": { dataAcquisto: "2026-04-20", dataChiusura: null },
      "op-quota": { dataAcquisto: "2026-01-30", dataChiusura: null },
    };
    expect(ordinaPartecipazioni(TUTTE, operazioni).map((p) => p.posizione.operazioneCodice)).toEqual(["ML-002", "AS-003", "ML-001"]);
  });
});

// ─── Scheda ─────────────────────────────────────────────────────────────────────────────────

describe("scheda: realizzato, stima, esito", () => {
  it("chiusa: versato, rientrato, utile e durata (13 mesi)", () => {
    expect(righeRealizzato(CHIUSA, []).map((r) => [r.voce, r.valore, r.data])).toEqual([
      ["versato", 60000, "2025-03-10"],
      ["rientrato", 60000, "2026-04-15"],
      ["utile", 9840, "2026-04-15"],
      ["durata", 13, null],
    ]);
  });

  it("prestito aperto: versato, interessi incassati, capitale rientrato (zero, senza data)", () => {
    expect(righeRealizzato(PRESTITO, []).map((r) => [r.voce, r.valore, r.data, r.movimenti])).toEqual([
      ["versato", 40000, "2026-05-01", 1],
      ["interessi", 1400, "2026-10-31", 1],
      ["rientrato", 0, null, 0],
    ]);
  });

  it("quota aperta: versato, incassato finora, unità vendute su quante", () => {
    const righe = righeRealizzato(QUOTA, [unita("A", "venduta", 150000, "2026-11-20"), unita("B", "in_vendita", 170000)]);
    expect(righe.map((r) => [r.voce, r.valore, r.su ?? null])).toEqual([
      ["versato", 35000, null],
      ["incassato", 0, null],
      ["unitaVendute", 1, 2],
    ]);
  });

  it("le voci di stima della formula, sempre con peggiore e target", () => {
    const righe = righeStima("prestito", PRESTITO.stimeInVigore);
    expect(righe.map((r) => [r.voce, r.tipo, r.peggiore, r.target])).toEqual([
      ["interessi_da_ricevere", "euro", "2800", "2800"],
      ["rimborso", "euro", "40000", "40000"],
      ["rientro", "mese", "2028-04", "2027-10"],
      ["durata", "mesi", "24", "18"],
    ]);
    for (const riga of righeStima("quota_utile", QUOTA.stimeInVigore)) {
      expect(riga.peggiore).not.toBe("");
      expect(riga.target).not.toBe("");
    }
    expect(righeStima("quota_utile", {})).toEqual([]);
  });

  it("scenari uguali solo se tutte le voci coincidono (prestito a tasso fisso)", () => {
    const righe = righeStima("prestito", PRESTITO.stimeInVigore);
    expect(scenariUguali(righe)).toBe(false);
    expect(scenariUguali(righe.filter((r) => r.tipo === "euro"))).toBe(true);
    expect(scenariUguali([])).toBe(false);
  });

  it("le note delle stime, senza doppioni", () => {
    expect(noteStime(QUOTA.stimeInVigore)).toEqual(["Nel peggiore le unità si vendono al prezzo più basso."]);
    expect(noteStime(PRESTITO.stimeInVigore)).toEqual([]);
  });

  it("dove è caduto il risultato rispetto alla stima all'avvio", () => {
    const avvio = { peggiore: 3000, target: 10500 };
    expect(guadagnoRealizzato(CHIUSA)).toBe(9840);
    expect(esitoRispettoAvvio(9840, avvio)).toBe("tra");
    expect(esitoRispettoAvvio(10500, avvio)).toBe("target");
    expect(esitoRispettoAvvio(12000, avvio)).toBe("sopra");
    expect(esitoRispettoAvvio(2000, avvio)).toBe("sotto");
  });

  it("i dati sono aggiornati all'ultimo movimento o all'ultima stima", () => {
    expect(ultimoAggiornamento(TUTTE)).toBe("2026-10-31");
    expect(ultimoAggiornamento([])).toBeNull();
  });
});

describe("aiuti", () => {
  it("somme al centesimo, mesi e date sulla stessa linea", () => {
    expect(somma([0.1, 0.2])).toBe(0.3);
    expect(somma([])).toBe(0);
    expect(meseDopo("2026-12")).toBe("2027-01");
    expect(meseDopo("2027-04")).toBe("2027-05");
    // Un mese stimato viene dopo ogni giorno certo dello stesso mese.
    expect(chiaveData("2027-04", true) > chiaveData("2027-04-30", false)).toBe(true);
  });
});
