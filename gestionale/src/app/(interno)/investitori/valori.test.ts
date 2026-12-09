// Prove di unità dei conti puri di Soci e investitori: rendiconto dai flussi registrati, piano del
// prestito, stime (lettura, ordine, in vigore e all'avvio), previsione e ripartizione coerenti col
// motore dei conti (@/conti), totali di una persona come somma delle sue posizioni, e i piccoli
// aiuti delle pagine (campi dei moduli, ritorni, gruppi per mese). Dati inventati, importi tondi.
import { describe, expect, it } from "vitest";
import { pianoPrestito, rendimentoDaImporti, rendimentoPosizione, ripartisciOperazione, type PartecipanteRipartizione } from "@/conti";
import {
  anniDelRiepilogo,
  annualizzatoDaMostrare,
  BENEFICIARIO_COMPENSO,
  categorieDaMostrare,
  comandoFatto,
  controllaOrdineStima,
  controllaTipoFlusso,
  destinazioneRitorno,
  dettaglioFormula,
  eUuid,
  flussiDalPiano,
  giorniTraDate,
  leggiStimeDalModulo,
  leggiValoreStima,
  MESI_MINIMI_ANNUALIZZATO,
  mesiInteriTra,
  mesiTra,
  nomeStatoFlusso,
  partecipantiRipartizione,
  perMese,
  pianoDellaPosizione,
  piuGiorni,
  previsionePosizione,
  prossimiFlussi,
  prossimoFlusso,
  rendicontoPosizione,
  rendimentoDaMostrare,
  risultatoPrevisto,
  simulaRipartizione,
  statoFlusso,
  stimeAllAvvio,
  stimeInVigore,
  stimeSuggerite,
  storicoStime,
  testoImporto,
  testoPercentuale,
  testoValoreStima,
  TIPI_PER_FORMULA,
  totaliPersona,
  valoreStima,
  valoriModuloPosizione,
  valoriModuloStime,
  vociMancanti,
  VOCI_PER_FORMULA,
  type Flusso,
  type Posizione,
  type PosizioneConConti,
  type Stima,
  type TipoFlusso,
  type VoceStima,
} from "./valori";

// ─── Dati di prova ──────────────────────────────────────────────────────────────────────────────

/** Un prestito di 100.000 € all'8%, interessi ogni sei mesi, 18 mesi dal 15 gennaio 2025. */
function posizione(campi: Partial<Posizione> = {}): Posizione {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    operazioneId: "00000000-0000-4000-8000-0000000000a1",
    operazioneCodice: "OP-901",
    operazioneNome: "Comune Esempio - Via Finta 1 (centro)",
    operazioneStato: "in_lavori",
    contattoId: "00000000-0000-4000-8000-0000000000c1",
    contattoNome: "Anna Esempio",
    formula: "prestito",
    capitale: 100000,
    tassoAnnuo: 0.08,
    quotaUtile: null,
    compensoPercentuale: null,
    compensoFisso: null,
    periodicitaInteressi: "semestrale",
    dataInizio: "2025-01-15",
    scadenza: "2026-07-15",
    stato: "attiva",
    note: null,
    contrattoId: null,
    aggiornatoIl: "2025-01-15 10:00:00+00",
    ...campi,
  };
}

/** Una quota dell'utile: niente tasso, niente periodicità. */
function quota(campi: Partial<Posizione> = {}): Posizione {
  return posizione({ formula: "quota_utile", capitale: 60000, tassoAnnuo: null, periodicitaInteressi: null, quotaUtile: 0.5, scadenza: null, ...campi });
}

let contatore = 0;
function nuovoId(prefisso: string): string {
  contatore += 1;
  return `${prefisso}-${String(contatore).padStart(4, "0")}`;
}

/** Un flusso ancora da fare. */
function previsto(tipo: TipoFlusso, data: string, importo: number, campi: Partial<Flusso> = {}): Flusso {
  return {
    id: nuovoId("flusso"),
    posizioneId: "p",
    tipo,
    dataPrevista: data,
    importoPrevisto: importo,
    dataEffettiva: null,
    importoEffettivo: null,
    note: null,
    ...campi,
  };
}

/** Un flusso fatto nel giorno previsto (l'importo effettivo può essere diverso dal previsto). */
function fatto(tipo: TipoFlusso, data: string, importo: number, effettivo = importo): Flusso {
  return previsto(tipo, data, importo, { dataEffettiva: data, importoEffettivo: effettivo });
}

function stima(voce: VoceStima, peggiore: string, target: string, campi: Partial<Stima> = {}): Stima {
  return {
    id: nuovoId("stima"),
    posizioneId: "p",
    voce,
    peggiore,
    target,
    avvio: false,
    validaDal: "2025-01-15",
    nota: null,
    scrittaDa: null,
    creatoIl: "2025-01-15 10:00:00+00",
    ...campi,
  };
}

/** Una posizione con i conti fatti come li fa il server (rendiconto, stime, previsione). */
function conConti(p: Posizione, flussi: Flusso[], stime: Stima[] = []): PosizioneConConti {
  const rendiconto = rendicontoPosizione(p, flussi);
  const inVigore = stimeInVigore(stime);
  return {
    posizione: p,
    flussi,
    stime,
    stimeInVigore: inVigore,
    stimeAvvio: stimeAllAvvio(stime),
    rendiconto,
    previsione: previsionePosizione(p, rendiconto, inVigore),
  };
}

/** Il prestito di prova a metà strada: versato, due rate di interessi pagate, l'ultima e il capitale da pagare. */
function flussiPrestitoAMeta(): Flusso[] {
  return [
    fatto("versamento", "2025-01-15", 100000),
    fatto("interessi", "2025-07-15", 4000),
    fatto("interessi", "2026-01-15", 4000),
    previsto("interessi", "2026-07-15", 4000),
    previsto("rimborso_capitale", "2026-07-15", 100000),
  ];
}

function pianoDi(p: Posizione) {
  const piano = pianoDellaPosizione(p).piano;
  if (!piano) throw new Error("piano mancante");
  return piano;
}

/** Gli spazi dei numeri formattati (anche quelli non divisibili) come spazi normali. */
function spazi(testo: string): string {
  return testo.replace(/\s/g, " ");
}

// ─── Rendiconto ────────────────────────────────────────────────────────────────────────────────

describe("rendiconto di una posizione dai flussi registrati", () => {
  it("un prestito a metà: conta solo quello che è fatto; il resto è da ricevere", () => {
    expect(rendicontoPosizione(posizione(), flussiPrestitoAMeta())).toEqual({
      versato: 100000,
      daVersare: 0,
      restituito: 0,
      interessi: 8000,
      utile: 0,
      compensoTrattenuto: 0,
      ricevuto: 8000,
      capitaleInCorso: 100000,
      daRicevere: 104000,
      interessiDaPagare: 4000,
      guadagnoRealizzato: 8000,
      conclusa: false,
      primoVersamento: "2025-01-15",
      ultimoIncasso: "2026-01-15",
      mesi: null,
      rendimento: null,
      tassoContrattuale: 0.08,
    });
  });

  it("un prestito concluso: rendimento realizzato dal motore dei conti, sui mesi veri", () => {
    const flussi = [
      fatto("versamento", "2025-01-15", 100000),
      fatto("interessi", "2025-07-15", 4000),
      fatto("interessi", "2026-01-15", 4000),
      fatto("interessi", "2026-07-15", 4000),
      fatto("rimborso_capitale", "2026-07-15", 100000),
    ];
    const r = rendicontoPosizione(posizione(), flussi);
    expect(r).toMatchObject({ versato: 100000, restituito: 100000, interessi: 12000, ricevuto: 112000, capitaleInCorso: 0, daRicevere: 0 });
    // Tutto rimborsato e niente più da ricevere: conclusa anche se lo stato è ancora «attiva».
    expect(r.conclusa).toBe(true);
    expect(r.mesi).toBe(18);
    expect(r.rendimento).toEqual(rendimentoDaImporti(100000, 112000, 18));
    expect(r.rendimento?.rendimento).toBeCloseTo(0.12, 10);
    expect(r.rendimento?.tassoAnnuoSemplice).toBeCloseTo(0.08, 10);
  });

  it("compenso trattenuto e versamenti previsti non sono incassi; le somme sono al centesimo", () => {
    const p = posizione({ formula: "conto_investitore", capitale: 40000, tassoAnnuo: null, periodicitaInteressi: null, compensoPercentuale: 0.2 });
    const r = rendicontoPosizione(p, [
      fatto("versamento", "2025-02-01", 40000),
      previsto("versamento", "2025-03-01", 10000),
      fatto("distribuzione_utile", "2026-02-01", 1000.1),
      fatto("distribuzione_utile", "2026-03-01", 2000.2),
      fatto("compenso_gestione", "2026-03-01", 500),
    ]);
    expect(r.versato).toBe(40000);
    expect(r.daVersare).toBe(10000);
    expect(r.utile).toBe(3000.3);
    expect(r.compensoTrattenuto).toBe(500);
    expect(r.ricevuto).toBe(3000.3);
    expect(r.tassoContrattuale).toBeNull();
  });

  it("l'importo effettivo conta, non il previsto", () => {
    const r = rendicontoPosizione(quota(), [fatto("versamento", "2025-01-10", 60000), fatto("distribuzione_utile", "2026-01-10", 4000, 4500)]);
    expect(r.utile).toBe(4500);
  });

  it("una posizione chiusa in perdita: conclusa per stato, rendimento negativo", () => {
    const r = rendicontoPosizione(quota({ stato: "chiusa", capitale: 50000 }), [
      fatto("versamento", "2025-01-10", 50000),
      fatto("rimborso_capitale", "2026-01-10", 40000),
    ]);
    expect(r.conclusa).toBe(true);
    expect(r.capitaleInCorso).toBe(10000);
    expect(r.mesi).toBe(12);
    expect(r.rendimento).toEqual(rendimentoDaImporti(50000, 40000, 12));
    expect(r.rendimento?.guadagno).toBe(-10000);
  });

  it("senza flussi: tutto a zero, nessun rendimento", () => {
    const r = rendicontoPosizione(posizione({ stato: "bozza" }), []);
    expect(r).toMatchObject({ versato: 0, ricevuto: 0, capitaleInCorso: 0, conclusa: false, rendimento: null, primoVersamento: null });
  });
});

// ─── Piano del prestito ───────────────────────────────────────────────────────────────────────

describe("piano del prestito: è quello del motore dei conti", () => {
  it("con tutti i dati il piano è pianoPrestito, sui mesi interi del contratto", () => {
    const esito = pianoDellaPosizione(posizione());
    expect(esito.mesi).toBe(18);
    expect(esito.motivo).toBeNull();
    expect(esito.piano).toEqual(pianoPrestito({ capitale: 100000, tassoAnnuo: 0.08, dataInizio: "2025-01-15", mesi: 18, interessi: "semestrale" }));
    expect(esito.piano?.totaleInteressi).toBe(12000);
  });

  it("se manca un dato il piano non c'è e si dice perché", () => {
    expect(pianoDellaPosizione(quota())).toEqual({ piano: null, mesi: null, motivo: null });
    expect(pianoDellaPosizione(posizione({ tassoAnnuo: null })).motivo).toContain("tasso");
    expect(pianoDellaPosizione(posizione({ dataInizio: null })).motivo).toContain("data di inizio");
    expect(pianoDellaPosizione(posizione({ scadenza: "2026-07-20" })).motivo).toContain("mesi interi");
    const senzaPeriodicita = pianoDellaPosizione(posizione({ periodicitaInteressi: null }));
    expect(senzaPeriodicita).toMatchObject({ piano: null, mesi: 18 });
    expect(senzaPeriodicita.motivo).toContain("interessi");
  });

  it("dati fuori misura: il motore lo dice e il piano non c'è", () => {
    const esito = pianoDellaPosizione(posizione({ tassoAnnuo: 1.5 }));
    expect(esito.piano).toBeNull();
    expect(esito.motivo).toBeTruthy();
  });

  it("i flussi dal piano: versamento all'inizio, interessi del piano, capitale alla scadenza", () => {
    const p = posizione();
    const piano = pianoDi(p);
    const flussi = flussiDalPiano(p, piano, true);
    expect(flussi[0]).toEqual({ tipo: "versamento", dataPrevista: "2025-01-15", importoPrevisto: 100000 });
    const interessi = flussi.filter((f) => f.tipo === "interessi");
    expect(interessi.map((f) => f.dataPrevista)).toEqual(["2025-07-15", "2026-01-15", "2026-07-15"]);
    expect(interessi.reduce((s, f) => s + f.importoPrevisto, 0)).toBe(piano.totaleInteressi);
    expect(interessi[0]?.note).toBe("Rata 1 del piano");
    const capitale = flussi.filter((f) => f.tipo === "rimborso_capitale");
    expect(capitale).toEqual([{ tipo: "rimborso_capitale", dataPrevista: "2026-07-15", importoPrevisto: 100000 }]);
    expect(flussiDalPiano(p, piano, false).some((f) => f.tipo === "versamento")).toBe(false);
  });

  it("interessi alla scadenza: una sola rata, alla fine", () => {
    const p = posizione({ periodicitaInteressi: "scadenza" });
    const interessi = flussiDalPiano(p, pianoDi(p), false).filter((f) => f.tipo === "interessi");
    expect(interessi).toEqual([{ tipo: "interessi", dataPrevista: "2026-07-15", importoPrevisto: 12000, note: "Rata 1 del piano" }]);
  });
});

// ─── Flussi: stato e parole ───────────────────────────────────────────────────────────────────

describe("stato dei flussi e parole secondo il verso del denaro", () => {
  const oggi = "2026-12-09";

  it("fatto, scaduto, in scadenza entro il preavviso, previsto", () => {
    expect(statoFlusso({ dataEffettiva: "2026-12-01", dataPrevista: "2026-11-30" }, oggi)).toBe("fatto");
    expect(statoFlusso({ dataEffettiva: null, dataPrevista: "2026-12-08" }, oggi)).toBe("scaduto");
    expect(statoFlusso({ dataEffettiva: null, dataPrevista: "2026-12-09" }, oggi)).toBe("in_scadenza");
    expect(statoFlusso({ dataEffettiva: null, dataPrevista: "2026-12-16" }, oggi)).toBe("in_scadenza");
    expect(statoFlusso({ dataEffettiva: null, dataPrevista: "2026-12-17" }, oggi)).toBe("previsto");
    expect(statoFlusso({ dataEffettiva: null, dataPrevista: "2027-01-05" }, oggi, 30)).toBe("in_scadenza");
  });

  it("visto da Ragoni Group: il versamento si riceve, interessi e rimborsi si pagano, il compenso si trattiene", () => {
    expect(nomeStatoFlusso("versamento", "fatto")).toBe("Ricevuto");
    expect(nomeStatoFlusso("interessi", "fatto")).toBe("Pagato");
    expect(nomeStatoFlusso("compenso_gestione", "fatto")).toBe("Trattenuto");
    expect(nomeStatoFlusso("versamento", "scaduto")).toBe("Non ancora arrivato");
    expect(nomeStatoFlusso("rimborso_capitale", "scaduto")).toBe("Da pagare, scaduto");
    expect(nomeStatoFlusso("distribuzione_utile", "previsto")).toBe("Da pagare");
    expect(nomeStatoFlusso("versamento", "in_scadenza")).toBe("Da ricevere");
    expect(nomeStatoFlusso("compenso_gestione", "previsto")).toBe("Da trattenere");
    expect(comandoFatto("versamento")).toBe("Ricevuto");
    expect(comandoFatto("rimborso_capitale")).toBe("Pagato");
    expect(comandoFatto("compenso_gestione")).toBe("Trattenuto");
  });

  it("i tipi di flusso hanno senso per la formula", () => {
    for (const tipi of Object.values(TIPI_PER_FORMULA)) {
      expect(tipi).toContain("versamento");
      expect(tipi).toContain("rimborso_capitale");
    }
    expect(controllaTipoFlusso("prestito", "interessi")).toBeNull();
    expect(controllaTipoFlusso("prestito", "distribuzione_utile")).toContain("non previsto");
    expect(controllaTipoFlusso("quota_utile", "interessi")).toContain("non previsto");
    expect(controllaTipoFlusso("quota_utile", "compenso_gestione")).toContain("non previsto");
    expect(controllaTipoFlusso("conto_investitore", "compenso_gestione")).toBeNull();
  });
});

// ─── Stime ─────────────────────────────────────────────────────────────────────────────────────

describe("stime: valori, ordine, in vigore e all'avvio", () => {
  it("i valori si scrivono come li scrive una persona e si salvano nella forma del database", () => {
    expect(leggiValoreStima("rimborso", "12.500")).toEqual({ ok: true, valore: "12500.00" });
    expect(leggiValoreStima("interessi_da_ricevere", "1.500,50")).toEqual({ ok: true, valore: "1500.50" });
    expect(leggiValoreStima("utile", "-2.000")).toEqual({ ok: true, valore: "-2000.00" });
    expect(leggiValoreStima("rientro", "06/2027")).toEqual({ ok: true, valore: "2027-06" });
    expect(leggiValoreStima("rientro", "6/2027")).toEqual({ ok: true, valore: "2027-06" });
    expect(leggiValoreStima("chiusura", "2027-06")).toEqual({ ok: true, valore: "2027-06" });
    expect(leggiValoreStima("durata", "18")).toEqual({ ok: true, valore: "18" });
  });

  it("i valori sbagliati si dicono, senza indovinare", () => {
    expect(leggiValoreStima("rimborso", "   ")).toEqual({ ok: false, messaggio: "Scrivi il valore." });
    for (const [voce, testo] of [
      ["rimborso", "-2.000"],
      ["rimborso", "dodicimila"],
      ["rimborso", "1.000.000.000.000"],
      ["rientro", "13/2027"],
      ["rientro", "06/1999"],
      ["rientro", "giugno 2027"],
      ["durata", "0"],
      ["durata", "1,5"],
      ["durata", "601"],
    ] as const) {
      expect(leggiValoreStima(voce, testo).ok, `${voce}: ${testo}`).toBe(false);
    }
  });

  it("riproposti nel modulo, si rileggono uguali", () => {
    expect(testoValoreStima("rientro", "2027-06")).toBe("06/2027");
    expect(spazi(testoValoreStima("rimborso", "12500.00"))).toBe("12.500");
    expect(spazi(testoValoreStima("interessi_da_ricevere", "1500.50"))).toBe("1.500,50");
    expect(testoValoreStima("durata", "18")).toBe("18");
    for (const [voce, valore] of [
      ["utile", "-2000.00"],
      ["rimborso", "12500.00"],
      ["interessi_da_ricevere", "1500.50"],
      ["rientro", "2027-06"],
      ["durata", "18"],
    ] as const) {
      expect(leggiValoreStima(voce, testoValoreStima(voce, valore))).toEqual({ ok: true, valore });
    }
    expect(valoreStima("rimborso", "12500.00")).toBe(12500);
    expect(valoreStima("durata", "18")).toBe(18);
    expect(valoreStima("rientro", "2027-06")).toBe("2027-06");
  });

  it("il peggiore non è migliore del target: importi più bassi, mesi dopo, durate più lunghe", () => {
    expect(controllaOrdineStima("utile", "-1000.00", "5000.00")).toBeNull();
    expect(controllaOrdineStima("rimborso", "5000.00", "5000.00")).toBeNull();
    expect(controllaOrdineStima("utile", "6000.00", "5000.00")).toContain("peggiore");
    expect(controllaOrdineStima("rientro", "2027-08", "2027-06")).toBeNull();
    expect(controllaOrdineStima("rientro", "2027-05", "2027-06")).toContain("peggiore");
    expect(controllaOrdineStima("durata", "20", "18")).toBeNull();
    expect(controllaOrdineStima("durata", "16", "18")).toContain("peggiore");
    // Le durate si confrontano come numeri, non come testo.
    expect(controllaOrdineStima("durata", "9", "10")).toContain("peggiore");
    expect(controllaOrdineStima("durata", "10", "9")).toBeNull();
  });

  it("in vigore l'ultima scritta per voce; all'avvio quella della firma, che resta", () => {
    const avvioRimborso = stima("rimborso", "20000.00", "20000.00", { avvio: true, creatoIl: "2025-01-15 10:00:00+00" });
    const avvioDurata = stima("durata", "24", "18", { avvio: true, creatoIl: "2025-01-15 10:00:00+00" });
    const aggiornata = stima("rimborso", "15000.00", "20000.00", { creatoIl: "2025-06-01 09:00:00+00" });
    const stime = [aggiornata, avvioDurata, avvioRimborso];
    expect(stimeInVigore(stime)).toEqual({ rimborso: aggiornata, durata: avvioDurata });
    expect(stimeAllAvvio(stime)).toEqual({ rimborso: avvioRimborso, durata: avvioDurata });
    // Scritte nello stesso istante: vale l'ordine degli id, sempre lo stesso.
    const prima = stima("utile", "1000.00", "2000.00", { creatoIl: "2025-07-01 08:00:00+00" });
    const dopo = stima("utile", "1500.00", "2500.00", { creatoIl: "2025-07-01 08:00:00+00" });
    expect(stimeInVigore([dopo, prima]).utile).toBe(dopo);
    expect(stimeInVigore([prima, dopo]).utile).toBe(dopo);
  });

  it("lo storico: dalla più recente, poi nell'ordine delle voci", () => {
    const vecchia = stima("rimborso", "20000.00", "20000.00", { creatoIl: "2025-01-15 10:00:00+00" });
    const durata = stima("durata", "24", "18", { creatoIl: "2025-06-01 09:00:00+00" });
    const rimborso = stima("rimborso", "15000.00", "20000.00", { creatoIl: "2025-06-01 09:00:00+00" });
    expect(storicoStime([vecchia, durata, rimborso])).toEqual([rimborso, durata, vecchia]);
  });

  it("il risultato previsto: interessi ancora da ricevere più utile, nei due scenari", () => {
    expect(risultatoPrevisto({})).toBeNull();
    expect(risultatoPrevisto({ interessi_da_ricevere: stima("interessi_da_ricevere", "3000.00", "4000.00") })).toEqual({
      peggiore: 3000,
      target: 4000,
    });
    expect(
      risultatoPrevisto({
        interessi_da_ricevere: stima("interessi_da_ricevere", "3000.00", "4000.00"),
        utile: stima("utile", "-1000.00", "5000.00"),
      }),
    ).toEqual({ peggiore: 2000, target: 9000 });
  });

  it("le stime proposte alla firma: il prestito dal suo contratto, le quote solo il capitale", () => {
    const p = posizione();
    const proposte = stimeSuggerite(p, pianoDellaPosizione(p));
    expect(proposte).toEqual({
      rimborso: { peggiore: "100000.00", target: "100000.00" },
      interessi_da_ricevere: { peggiore: "12000.00", target: "12000.00" },
      rientro: { peggiore: "2026-07", target: "2026-07" },
      durata: { peggiore: "18", target: "18" },
    });
    // Un prestito completo ha già tutte le voci che servono alla firma.
    expect(vociMancanti("prestito", Object.keys(proposte).map((voce) => ({ voce: voce as VoceStima })))).toEqual([]);
    expect(stimeSuggerite(quota(), pianoDellaPosizione(quota()))).toEqual({ rimborso: { peggiore: "60000.00", target: "60000.00" } });
    const senzaTasso = posizione({ tassoAnnuo: null });
    expect(stimeSuggerite(senzaTasso, pianoDellaPosizione(senzaTasso))).toEqual({ rimborso: { peggiore: "100000.00", target: "100000.00" } });
  });

  it("alla firma servono tutte le voci della formula", () => {
    expect(vociMancanti("prestito", [{ voce: "rimborso" }])).toEqual(["interessi_da_ricevere", "rientro", "durata"]);
    expect(vociMancanti("quota_utile", [])).toEqual(VOCI_PER_FORMULA.quota_utile);
  });

  it("dal modulo: due valori per voce, nel tipo giusto e nell'ordine giusto; errori per campo", () => {
    const { stime, errori } = leggiStimeDalModulo(VOCI_PER_FORMULA.prestito, {
      peggiore_interessi_da_ricevere: "2.000",
      peggiore_rimborso: "20.000",
      target_rimborso: "20.000",
      peggiore_rientro: "09/2027",
      target_rientro: "06/2027",
      peggiore_durata: "",
      target_durata: "",
      // Una voce che la formula non ha non si legge.
      peggiore_utile: "1.000",
      target_utile: "2.000",
    });
    expect(stime).toEqual([
      { voce: "rimborso", peggiore: "20000.00", target: "20000.00" },
      { voce: "rientro", peggiore: "2027-09", target: "2027-06" },
    ]);
    expect(Object.keys(errori)).toEqual(["target_interessi_da_ricevere"]);

    const sbagliate = leggiStimeDalModulo(VOCI_PER_FORMULA.quota_utile, {
      target_utile: "5.000",
      peggiore_rimborso: "molti",
      target_rimborso: "60.000",
      peggiore_durata: "12",
      target_durata: "18",
    });
    expect(sbagliate.stime).toEqual([]);
    expect(sbagliate.errori).toEqual({
      peggiore_utile: expect.stringContaining("peggiore"),
      peggiore_rimborso: expect.stringContaining("importo"),
      peggiore_durata: expect.stringContaining("durata"),
    });
  });

  it("i campi riproposti nel modulo si rileggono nelle stesse stime", () => {
    const voci = VOCI_PER_FORMULA.prestito;
    const sorgente = {
      rimborso: { peggiore: "20000.00", target: "20000.00" },
      rientro: { peggiore: "2027-09", target: "2027-06" },
      utile: { peggiore: "1000.00", target: "2000.00" },
    };
    const valori = valoriModuloStime(voci, sorgente);
    expect(Object.fromEntries(Object.entries(valori).map(([k, v]) => [k, spazi(v)]))).toEqual({
      peggiore_rimborso: "20.000",
      target_rimborso: "20.000",
      peggiore_rientro: "09/2027",
      target_rientro: "06/2027",
    });
    expect(leggiStimeDalModulo(voci, valori)).toEqual({
      stime: [
        { voce: "rimborso", peggiore: "20000.00", target: "20000.00" },
        { voce: "rientro", peggiore: "2027-09", target: "2027-06" },
      ],
      errori: {},
    });
  });
});

// ─── Previsione e rendimento da mostrare ──────────────────────────────────────────────────────

describe("previsione di una posizione: numeri del motore dei conti", () => {
  it("prestito senza stime: il rendimento del contratto (rendimentoPosizione)", () => {
    const p = posizione();
    const previsione = previsionePosizione(p, rendicontoPosizione(p, [fatto("versamento", "2025-01-15", 100000)]), {});
    const contratto = rendimentoPosizione({ formula: "prestito_fisso", capitale: 100000, tassoAnnuo: 0.08, mesi: 18 });
    expect(previsione).toEqual({
      peggiore: { guadagno: contratto.guadagno, rendimento: contratto, mesi: 18 },
      target: { guadagno: contratto.guadagno, rendimento: contratto, mesi: 18 },
      fonte: "contratto",
    });
    expect(contratto.guadagno).toBe(12000);
  });

  it("prestito con stime: interessi già ricevuti più quelli stimati, sulla durata di ogni scenario", () => {
    const p = posizione();
    const rendiconto = rendicontoPosizione(p, flussiPrestitoAMeta());
    const stime = stimeInVigore([stima("interessi_da_ricevere", "4000.00", "4000.00"), stima("durata", "20", "18")]);
    expect(previsionePosizione(p, rendiconto, stime)).toEqual({
      peggiore: { guadagno: 12000, rendimento: rendimentoDaImporti(100000, 112000, 20), mesi: 20 },
      target: { guadagno: 12000, rendimento: rendimentoDaImporti(100000, 112000, 18), mesi: 18 },
      fonte: "stime",
    });
  });

  it("quota dell'utile: l'utile della stima, anche negativo nel peggiore", () => {
    const p = quota();
    const rendiconto = rendicontoPosizione(p, [fatto("versamento", "2025-01-10", 60000)]);
    const stime = stimeInVigore([stima("utile", "-5000.00", "20000.00"), stima("durata", "30", "24")]);
    expect(previsionePosizione(p, rendiconto, stime)).toEqual({
      peggiore: { guadagno: -5000, rendimento: rendimentoDaImporti(60000, 55000, 30), mesi: 30 },
      target: { guadagno: 20000, rendimento: rendimentoDaImporti(60000, 80000, 24), mesi: 24 },
      fonte: "stime",
    });
    // Senza durata (né stimata né del contratto) il motore non annualizza.
    const senzaDurata = previsionePosizione(p, rendiconto, stimeInVigore([stima("utile", "-5000.00", "20000.00")]));
    expect(senzaDurata?.target?.rendimento).toEqual(rendimentoDaImporti(60000, 80000, null));
    expect(senzaDurata?.target?.mesi).toBeNull();
    // Niente ancora versato: la base è il capitale del contratto.
    expect(previsionePosizione(p, rendicontoPosizione(p, []), stime)?.target?.rendimento).toEqual(rendimentoDaImporti(60000, 80000, 24));
  });

  it("senza dati non si inventa niente", () => {
    expect(previsionePosizione(quota(), rendicontoPosizione(quota(), []), {})).toBeNull();
    const senzaTasso = posizione({ tassoAnnuo: null });
    expect(previsionePosizione(senzaTasso, rendicontoPosizione(senzaTasso, []), {})).toBeNull();
  });

  it("il rendimento da mostrare: realizzato, del contratto o stimato; mai su più posizioni", () => {
    const chiusa = conConti(quota({ stato: "chiusa" }), [fatto("versamento", "2025-01-10", 60000), fatto("rimborso_capitale", "2026-01-10", 60000), fatto("distribuzione_utile", "2026-01-10", 6000)]);
    expect(rendimentoDaMostrare(chiusa)).toEqual({ tipo: "realizzato", valore: rendimentoDaImporti(60000, 66000, 12) });
    const contratto = conConti(posizione(), flussiPrestitoAMeta());
    expect(rendimentoDaMostrare(contratto)).toEqual({ tipo: "contratto", valore: contratto.previsione?.target?.rendimento });
    const stimata = conConti(quota(), [fatto("versamento", "2025-01-10", 60000)], [stima("utile", "0.00", "6000.00"), stima("durata", "18", "12")]);
    expect(rendimentoDaMostrare(stimata)).toEqual({
      tipo: "stima",
      peggiore: rendimentoDaImporti(60000, 60000, 18),
      target: rendimentoDaImporti(60000, 66000, 12),
    });
    expect(rendimentoDaMostrare(conConti(quota(), [fatto("versamento", "2025-01-10", 60000)]))).toBeNull();
  });

  it("l'annualizzato si mostra solo da tre mesi in su, con il valore del motore", () => {
    // Un 5% in un mese: il motore lo porta a quasi l'80% all'anno, ma un numero così non si mostra.
    const unMese = rendimentoDaImporti(100000, 105000, 1);
    expect(unMese.rendimentoAnnuo).toBeGreaterThan(0.79);
    expect(annualizzatoDaMostrare(unMese, 1)).toBeNull();
    const dueMesi = rendimentoDaImporti(100000, 102000, 2);
    expect(annualizzatoDaMostrare(dueMesi, 2)).toBeNull();
    const treMesi = rendimentoDaImporti(100000, 102000, MESI_MINIMI_ANNUALIZZATO);
    expect(annualizzatoDaMostrare(treMesi, MESI_MINIMI_ANNUALIZZATO)).toBe(treMesi.rendimentoAnnuo);
    const unAnno = rendimentoDaImporti(100000, 108000, 12);
    expect(annualizzatoDaMostrare(unAnno, 12)).toBeCloseTo(0.08, 10);
    // Senza durata o senza rendimento non c'è niente da portare all'anno.
    expect(annualizzatoDaMostrare(unAnno, null)).toBeNull();
    expect(annualizzatoDaMostrare(null, 12)).toBeNull();
    // Lo stesso valore negli scenari della previsione, sulla loro durata.
    const stimata = conConti(quota(), [fatto("versamento", "2025-01-10", 60000)], [stima("utile", "0.00", "6000.00"), stima("durata", "18", "1")]);
    const target = stimata.previsione?.target;
    expect(target?.mesi).toBe(1);
    expect(annualizzatoDaMostrare(target?.rendimento, target?.mesi)).toBeNull();
    const peggiore = stimata.previsione?.peggiore;
    expect(peggiore?.mesi).toBe(18);
    expect(annualizzatoDaMostrare(peggiore?.rendimento, peggiore?.mesi)).toBe(peggiore?.rendimento.rendimentoAnnuo);
  });
});

// ─── Ripartizione e totali ─────────────────────────────────────────────────────────────────────

describe("ripartizione alla chiusura: i partecipanti per il motore dei conti", () => {
  const prestito = conConti(posizione({ id: "pos-a", contattoNome: "Anna Esempio" }), flussiPrestitoAMeta());
  const quotaUtile = conConti(quota({ id: "pos-b", contattoNome: "Bruno Finto" }), [fatto("versamento", "2025-01-10", 60000)]);
  const perSuoConto = conConti(
    quota({ id: "pos-c", contattoNome: "Carla Prova", formula: "conto_investitore", capitale: 40000, compensoPercentuale: 0.2 }),
    [fatto("versamento", "2025-01-10", 40000)],
  );
  const bozza = conConti(quota({ id: "pos-d", contattoNome: "Dario Esempio", capitale: 10000, quotaUtile: 0.1, stato: "bozza" }), []);
  const posizioni = [prestito, quotaUtile, perSuoConto, bozza];
  const attesi: PartecipanteRipartizione[] = [
    // Restano 4.000 € di interessi in calendario: 6 mesi all'8% su 100.000.
    { id: "pos-a", nome: "Anna Esempio · Prestito a rendimento fisso", capitaleVersato: 100000, formula: "prestito_fisso", tassoAnnuo: 0.08, mesi: 6 },
    { id: "pos-b", nome: "Bruno Finto · Quota dell'utile", capitaleVersato: 60000, formula: "quota_utile", quota: 0.5 },
    {
      id: "pos-c",
      nome: "Carla Prova · Operazione per suo conto",
      capitaleVersato: 40000,
      formula: "conto_investitore",
      quota: 0.5,
      compensoGestione: { tipo: "percentuale", valore: 0.2, beneficiario: BENEFICIARIO_COMPENSO },
    },
  ];

  it("solo le posizioni firmate, con capitale in corso, interessi da pagare e compenso", () => {
    expect(partecipantiRipartizione(posizioni)).toEqual(attesi);
  });

  it("la simulazione è ripartisciOperazione, e la cassa torna al centesimo", () => {
    const simulazione = simulaRipartizione(posizioni, 304000);
    expect(simulazione).toEqual(ripartisciOperazione({ cassaFinale: 304000, partecipanti: attesi }));
    const riga = (id: string) => simulazione.righe.find((r) => r.id === id);
    expect(riga("pos-a")).toMatchObject({ capitaleRestituito: 100000, interessi: 4000, totale: 104000 });
    expect(riga("pos-d")).toBeUndefined();
    expect(simulazione.beneficiariEsterni).toEqual([{ beneficiario: BENEFICIARIO_COMPENSO, importo: 10000 }]);
    const distribuito =
      simulazione.righe.reduce((s, r) => s + r.totale * 100, 0) +
      simulazione.beneficiariEsterni.reduce((s, b) => s + b.importo * 100, 0) +
      simulazione.utileNonRipartito * 100;
    expect(Math.round(distribuito)).toBe(304000 * 100);
    expect(simulazione.controlli.filter((c) => c.livello === "errore")).toEqual([]);
  });

  it("un prestito senza rate in calendario: gli interessi del piano meno quelli già ricevuti", () => {
    const soloVersato = conConti(posizione({ id: "pos-e" }), [fatto("versamento", "2025-01-15", 100000)]);
    expect(partecipantiRipartizione([soloVersato])[0]).toMatchObject({ formula: "prestito_fisso", capitaleVersato: 100000, mesi: 18 });
  });

  it("i totali di una persona: la somma delle sue posizioni firmate, una per una", () => {
    const chiusa = conConti(
      quota({ id: "pos-f", capitale: 50000, stato: "chiusa" }),
      [fatto("versamento", "2025-01-10", 50000), fatto("rimborso_capitale", "2026-01-10", 50000), fatto("distribuzione_utile", "2026-01-10", 10000)],
      // Stime di una posizione conclusa: non entrano nel risultato previsto.
      [stima("utile", "8000.00", "12000.00")],
    );
    const aperta = conConti(posizione({ id: "pos-g" }), flussiPrestitoAMeta(), [stima("interessi_da_ricevere", "4000.00", "4000.00")]);
    const daFirmare = conConti(quota({ id: "pos-h", stato: "bozza" }), [previsto("versamento", "2027-01-10", 60000)]);
    expect(totaliPersona([chiusa, aperta, daFirmare])).toEqual({
      versato: 150000,
      restituito: 50000,
      interessi: 8000,
      utile: 10000,
      ricevuto: 68000,
      capitaleInCorso: 100000,
      daRicevere: 104000,
      risultatoPrevisto: { peggiore: 4000, target: 4000 },
      aperte: 1,
      concluse: 1,
    });
    expect(totaliPersona([daFirmare])).toMatchObject({ versato: 0, risultatoPrevisto: null, aperte: 0, concluse: 0 });
  });
});

// ─── Date ──────────────────────────────────────────────────────────────────────────────────────

describe("date e mesi", () => {
  it("mesi di calendario, come li conta il contratto", () => {
    expect(mesiTra("2025-01-15", "2025-07-15")).toBe(6);
    expect(mesiTra("2025-07-15", "2025-01-15")).toBe(-6);
    expect(mesiTra("2025-01-01", "2025-01-16")).toBeCloseTo(15 / 31, 10);
    expect(mesiTra("2025-01-31", "2025-02-28")).toBe(1);
    expect(mesiInteriTra("2025-01-15", "2026-07-15")).toBe(18);
    expect(mesiInteriTra("2025-01-15", "2026-07-20")).toBeNull();
    expect(mesiInteriTra("2025-01-15", "2025-01-15")).toBeNull();
    expect(mesiInteriTra("2025-13-01", "2026-01-01")).toBeNull();
  });

  it("giorni e date spostate, anche negli anni bisestili", () => {
    expect(giorniTraDate("2024-02-28", "2024-03-01")).toBe(2);
    expect(giorniTraDate("2026-12-09", "2026-12-08")).toBe(-1);
    expect(piuGiorni("2026-12-09", -1)).toBe("2026-12-08");
    expect(piuGiorni("2026-12-31", 1)).toBe("2027-01-01");
    expect(piuGiorni("2024-02-28", 1)).toBe("2024-02-29");
    expect(() => piuGiorni("ieri", 1)).toThrow(RangeError);
  });

  it("gli anni del riepilogo: dal primo movimento all'anno in corso, dal più recente", () => {
    expect(anniDelRiepilogo([{ dataEffettiva: "2025-05-05" }, { dataEffettiva: null }, { dataEffettiva: "2024-03-01" }], "2026-12-09")).toEqual([2026, 2025, 2024]);
    expect(anniDelRiepilogo([], "2026-12-09")).toEqual([2026]);
    const lontani = anniDelRiepilogo([{ dataEffettiva: "1990-01-01" }], "2026-12-09");
    expect(lontani.at(-1)).toBe(2000);
  });
});

// ─── Per le pagine ─────────────────────────────────────────────────────────────────────────────

describe("aiuti delle pagine", () => {
  it("le condizioni in una riga; un dato che manca si dice", () => {
    expect(spazi(dettaglioFormula(posizione()))).toBe("8% annuo, interessi ogni sei mesi, 18 mesi");
    expect(spazi(dettaglioFormula(posizione({ tassoAnnuo: 0.075, periodicitaInteressi: "scadenza", scadenza: null })))).toBe(
      "7,5% annuo, interessi alla scadenza",
    );
    expect(dettaglioFormula(posizione({ tassoAnnuo: null, periodicitaInteressi: null, dataInizio: null }))).toBe("tasso da completare");
    expect(spazi(dettaglioFormula(quota({ quotaUtile: 0.3, scadenza: "2027-01-15" })))).toBe("30% dell'utile, 24 mesi");
    expect(dettaglioFormula(quota({ quotaUtile: null }))).toBe("quota da completare");
    const perSuoConto = quota({ formula: "conto_investitore", quotaUtile: null });
    expect(spazi(dettaglioFormula({ ...perSuoConto, compensoPercentuale: 0.2, scadenza: "2025-02-15" }))).toBe(
      "tutto l'utile, compenso di gestione 20% dell'utile, 1 mese",
    );
    expect(spazi(dettaglioFormula({ ...perSuoConto, compensoFisso: 5000 }))).toBe("tutto l'utile, compenso di gestione 5.000 €");
    expect(dettaglioFormula(perSuoConto)).toBe("tutto l'utile, compenso da completare");
  });

  it("i campi del modulo di una posizione, scritti come li scrive una persona", () => {
    expect(valoriModuloPosizione(posizione())).toEqual({
      formula: "prestito",
      capitale: "100.000",
      tassoAnnuo: "8",
      periodicitaInteressi: "semestrale",
      quotaUtile: "",
      tipoCompenso: "percentuale",
      compensoPercentuale: "",
      compensoFisso: "",
      dataInizio: "2025-01-15",
      durataMesi: "18",
      contrattoId: "",
      note: "",
    });
    const fisso = valoriModuloPosizione(quota({ formula: "conto_investitore", compensoFisso: 5000, scadenza: "2026-07-20" }));
    expect(fisso).toMatchObject({ tipoCompenso: "fisso", compensoFisso: "5.000", quotaUtile: "50", durataMesi: "" });
  });

  it("percentuali e importi nei campi; vuoto se il dato manca, mai zero", () => {
    expect(testoPercentuale(0.08)).toBe("8");
    expect(testoPercentuale(0.075)).toBe("7,5");
    expect(testoPercentuale(0.07)).toBe("7");
    expect(testoPercentuale(null)).toBe("");
    expect(testoImporto(50000)).toBe("50.000");
    expect(testoImporto(1250.5)).toBe("1.250,50");
    expect(testoImporto(null)).toBe("");
  });

  it("si torna solo a pagine del modulo, mai fuori né su un altro sito", () => {
    expect(destinazioneRitorno("/investitori/calendario?stato=tutti", "/investitori")).toBe("/investitori/calendario?stato=tutti");
    expect(destinazioneRitorno("/investitori#storico", "/x")).toBe("/investitori#storico");
    expect(destinazioneRitorno(null, "/investitori/calendario")).toBe("/investitori/calendario");
    for (const fuori of ["/investitori-finti", "/rubrica/1", "https://esempio.it/investitori", "//esempio.it/investitori", "/\\esempio.it", "investitori"]) {
      expect(destinazioneRitorno(fuori, "/investitori"), fuori).toBe("/investitori");
    }
  });

  it("categorie, gruppi per mese, prossimi pagamenti", () => {
    expect(categorieDaMostrare(["socio", "investitore", "fornitore"])).toBe("Socio, investitore");
    expect(categorieDaMostrare(["investitore"])).toBe("Investitore");
    expect(categorieDaMostrare(["fornitore"])).toBeNull();

    const righe = [{ d: "2026-01-05" }, { d: "2026-01-20" }, { d: "2026-02-01" }];
    expect(perMese(righe, (r) => r.d)).toEqual([
      { mese: "2026-01", righe: [righe[0], righe[1]] },
      { mese: "2026-02", righe: [righe[2]] },
    ]);
    expect(perMese([], (r: { d: string }) => r.d)).toEqual([]);

    const pagato = fatto("interessi", "2026-01-01", 4000);
    const marzo = previsto("interessi", "2026-03-01", 4000);
    const febbraio = previsto("rimborso_capitale", "2026-02-01", 1000);
    expect(prossimoFlusso([pagato, marzo, febbraio])).toBe(febbraio);
    expect(prossimoFlusso([pagato])).toBeNull();

    const a = posizione({ id: "pos-a" });
    const b = quota({ id: "pos-b" });
    const gennaio = previsto("distribuzione_utile", "2026-01-15", 2000);
    const prossimi = prossimiFlussi(
      [
        { posizione: a, flussi: [pagato, marzo, febbraio] },
        { posizione: b, flussi: [gennaio] },
      ],
      2,
    );
    expect(prossimi).toEqual([
      { flusso: gennaio, posizione: b },
      { flusso: febbraio, posizione: a },
    ]);
  });

  it("gli id dall'indirizzo: solo uuid", () => {
    expect(eUuid("00000000-0000-4000-8000-000000000001")).toBe(true);
    expect(eUuid("non-un-id")).toBe(false);
    expect(eUuid(12)).toBe(false);
  });
});
