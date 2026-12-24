// Le parti della pagina «Oggi» disegnate sul server (renderToStaticMarkup), senza database: con la
// pagina vuota (chi comincia) e con dati inventati. Controlla quello che le regole del
// gestionale chiedono a ogni pagina: vuoti utili con il comando per cominciare, valori mancanti
// come «—» e non zero, un collegamento per riga verso le pagine dei moduli, periodi nell'indirizzo,
// l'etichetta di stima sui numeri fiscali, l'avviso sui parametri di esempio, niente stili in linea.
import { createElement, Fragment, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { statisticheEsitiAste } from "@/conti";
import { STATI_APERTI } from "@/app/(interno)/aste/_parti/regole";
import { calcolaMargine } from "@/app/(interno)/cantieri/_lib/margine";
import { STATI_VIVI } from "@/app/(interno)/mercato/valori";
import { cruscottoVuoto, type DatiCruscotto, type RigaScadenza } from "@/server/moduli/cruscotto";
import { TESTO_STIMA, type Parametri } from "@/ui";
import {
  DaFareOggi,
  NumeriInAlto,
  RiquadroAste,
  RiquadroCantieri,
  RiquadroCapitale,
  RiquadroCassa,
  RiquadroEsiti,
  RiquadroMercato,
  RiquadroOfferte,
  RiquadroRendimenti,
  RiquadroScadenze,
} from "./sezioni";
import type { Orizzonte, PeriodoEsiti } from "./valori";

const OGGI = "2026-12-10";
const vuoto = cruscottoVuoto({ oggi: OGGI, giorniScadenze: 7, esitiDal: null });

function riga(r: Partial<RigaScadenza>): RigaScadenza {
  return {
    data: OGGI,
    ora: null,
    tipo: "pagamento",
    titolo: "Scadenza di prova",
    importo: null,
    codice: null,
    riferimento: "cantiere",
    riferimentoId: "c1",
    fonte: "pagamento",
    fonteId: "f1",
    href: null,
    ...r,
  };
}

const statistiche = statisticheEsitiAste([
  { base: 180000, offertaMinima: 135000, nostroMax: 160000, aggiudicazione: 150000, mq: 100, deserta: false },
  { base: 100000, offertaMinima: 75000, nostroMax: 80000, aggiudicazione: null, mq: null, deserta: true },
]);
const analisi = statistiche.esiti[0];
if (!analisi) throw new Error("Analisi dell'esito mancante");

const pieno: DatiCruscotto = {
  oggi: OGGI,
  pipeline: {
    mercato: STATI_VIVI.map((stato, indice) => ({ stato, numero: indice })),
    aste: STATI_APERTI.map((stato) => ({ stato, numero: stato === "offerta_depositata" ? 2 : 0 })),
    watchlist: 1,
  },
  offerte: [
    {
      tipo: "mercato",
      id: "a1",
      beneId: "b1",
      codice: "ML-001",
      nome: "Paese Finto - Via della Prova 1",
      stato: "trattativa",
      prezzo: 300000,
      base: null,
      offertaMax: 280000,
      prezzoLimite: 310000,
      prossimaMossa: "Richiamare l'agente",
      quando: "2026-12-11",
      dataAsta: null,
    },
    {
      tipo: "asta",
      id: "l1",
      beneId: "b2",
      codice: "AS-001",
      nome: "Paese Finto - Via delle Gare 2",
      stato: "offerta_depositata",
      prezzo: 150000,
      base: 200000,
      offertaMax: 170000,
      prezzoLimite: null,
      prossimaMossa: null,
      quando: null,
      dataAsta: "2026-12-15T10:00:00Z",
    },
  ],
  scadenze: {
    oggi: OGGI,
    fino: "2026-12-17",
    giorni: 7,
    scadute: [
      riga({ data: "2026-12-05", tipo: "documento", titolo: "Visura di prova", fonte: "scadenze", fonteId: "s1", riferimento: "scadenza", href: "/scadenze/s1" }),
      riga({ data: "2026-12-06", tipo: "incasso", titolo: "Tranche di prova", fonte: "incarichi_tranche", fonteId: "t1", riferimento: "incarico", riferimentoId: "i1", href: "/renovation/incarichi/i1" }),
      riga({ data: "2026-12-06", tipo: "altro", titolo: "Voce senza pagina di prova", fonte: "altro", fonteId: "x1", riferimento: "altro", href: null }),
    ],
    totaleScadute: 3,
    prossime: [
      riga({ data: "2026-12-12", importo: 20000, codice: "RR-001", titolo: "SAL 1 · Città Esempio - Viale dei Clienti 4", href: "/cantieri/c1" }),
      riga({
        data: "2026-12-15",
        ora: "2026-12-15T10:00:00Z",
        tipo: "asta_gara",
        codice: "AS-001",
        titolo: "Asta · Paese Finto - Via delle Gare 2",
        riferimento: "bene",
        riferimentoId: "b2",
        fonte: "lotto",
        fonteId: "l1",
        href: "/immobili/b2",
      }),
    ],
    totaleProssime: 2,
    daPagare: 20000,
    daIncassare: null,
    pagamenti: { numero: 1, senzaImporto: 0 },
    incassi: { numero: 0, senzaImporto: 0 },
  },
  cassa: {
    salvadanai: 3,
    sommaSalvadanai: 100000,
    movimentiScartati: 2,
    ultimaQuadratura: { data: "2026-12-01", saldoBanca: 100025, sommaSalvadanai: 100000, differenza: 25 },
    libero: 10000,
    fondiGenerali: 0,
    cassaOperazioni: 90000,
    bloccato: 5000,
    impegnato: 50000,
    operazioni: [{ operazioneId: "op1", codice: "OP-001", nome: "Città Finta - Via Prova 1", impegnato: 50000, saldo: 90000 }],
    andamento: ["2026-10-31", "2026-11-30", OGGI].map((data, indice) => ({ data, somma: 80000 + indice * 10000 })),
  },
  cantieri: [
    {
      id: "c1",
      codice: "RR-001",
      nome: "Città Esempio - Viale dei Clienti 4",
      stato: "in_corso",
      operazioneId: null,
      operazioneCodice: null,
      clienteId: "k1",
      clienteNome: "Cliente Esempio",
      inizio: "2026-09-01",
      finePrevista: "2026-12-01",
      inRitardo: true,
      margine: calcolaMargine({
        budget: 120000,
        computo: [{ id: "v1", importo: 50000, prezzoRiferimento: 500 }],
        preventivi: [{ id: "p1", stato: "scelto", importo: 55000 }],
        vociPreventivi: [{ preventivoId: "p1", computoVoceId: "v1", importo: 55000 }],
        varianti: [],
        sal: [{ id: "s1", stato: "approvato", importo: 20000, ritenuta: 1000 }],
        vociSal: [],
        pagamenti: [],
        inizio: "2026-09-01",
        fine: "2026-12-01",
        oggi: OGGI,
      }),
    },
  ],
  rendimenti: [
    {
      id: "op1",
      codice: "OP-001",
      nome: "Città Finta - Via Prova 1",
      stato: "in_vendita",
      beneId: "b3",
      calcolo: { tipo: "definitivo", versione: 2, parametriEsempio: true },
      previsto: { utile: 45000, roi: 0.22, roeAnnuo: 0.28 },
      realizzato: { roi: 0.3, roeAnnuo: 0.5, utile: 60000, speso: 200000, incassato: 260000, mesi: 7.5, avvisi: [] },
      senzaCassa: false,
    },
  ],
  esiti: {
    dal: null,
    statistiche,
    conNostroMax: 1,
    aggiudicateANoi: 1,
    recenti: [
      {
        id: "e1",
        lottoId: "l9",
        beneId: "b9",
        codice: "AS-009",
        nome: "Paese Finto - Via delle Gare 9",
        esperimento: 1,
        data: "2026-10-11",
        esito: "aggiudicato_noi",
        base: 180000,
        aggiudicazione: 150000,
        nostroMax: 160000,
        analisi,
      },
    ],
  },
  parametriEsempio: ["calcolo"],
};

/** Tutta la pagina come la mette in fila src/app/(interno)/page.tsx. */
function cruscotto(dati: DatiCruscotto, entro: Orizzonte = "7", periodo: PeriodoEsiti = "tutti", parametri: Parametri = {}): string {
  const parti: ReactElement[] = [
    createElement(DaFareOggi, { key: "da-fare", scadenze: dati.scadenze }),
    createElement(NumeriInAlto, { key: "kpi", dati }),
    createElement(RiquadroOfferte, { key: "offerte", offerte: dati.offerte, oggi: dati.oggi }),
    createElement(RiquadroScadenze, { key: "scadenze", scadenze: dati.scadenze, entro, parametri }),
    createElement(RiquadroRendimenti, { key: "rendimenti", rendimenti: dati.rendimenti, parametriEsempio: dati.parametriEsempio }),
    createElement(RiquadroMercato, { key: "mercato", pipeline: dati.pipeline }),
    createElement(RiquadroAste, { key: "aste", pipeline: dati.pipeline }),
    createElement(RiquadroCassa, { key: "cassa", cassa: dati.cassa }),
    createElement(RiquadroCapitale, { key: "capitale", cassa: dati.cassa }),
    createElement(RiquadroCantieri, { key: "cantieri", cantieri: dati.cantieri }),
    createElement(RiquadroEsiti, { key: "esiti", esiti: dati.esiti, periodo, parametri }),
  ];
  return renderToStaticMarkup(createElement(Fragment, null, ...parti));
}

/** Quanti collegamenti uno dentro l'altro, al massimo: deve essere 1 (un link dentro un link non si può). */
function profonditaCollegamenti(html: string): number {
  let profondita = 0;
  let massimo = 0;
  for (const [tag] of html.matchAll(/<\/?a\b[^>]*>/g)) {
    profondita += tag.startsWith("</") ? -1 : 1;
    massimo = Math.max(massimo, profondita);
  }
  return massimo;
}

/** Il tag <a> che porta a un indirizzo (gli attributi sono già scritti come nell'HTML). */
function collegamento(html: string, href: string): string | undefined {
  return [...html.matchAll(/<a\b[^>]*>/g)].map(([tag]) => tag).find((tag) => tag.includes(`href="${href}"`));
}

describe("il cruscotto di chi comincia", () => {
  it("ogni riquadro dice che cosa manca e porta a dove si comincia", () => {
    const html = cruscotto(vuoto);
    for (const testo of [
      "Niente in scadenza oggi",
      "Nessuna scadenza nei prossimi 7 giorni",
      "Nessuna offerta in attesa di risposta",
      "Nessun immobile in pipeline",
      "Nessun lotto vivo",
      "La cassa non è ancora cominciata",
      "Nessun capitale registrato",
      "Nessun cantiere aperto",
      "Nessuna operazione in corso",
      "Nessun esito registrato",
    ]) {
      expect(html).toContain(testo);
    }
    for (const href of ["/mercato/nuovo", "/cassa/salvadanai/nuovo", "/cantieri/nuovo", "/operazioni/nuova", "/aste/censimento", "/aste/esiti", "/?entro=30#scadenze"]) {
      expect(collegamento(html, href)).toBeDefined();
    }
    // Senza parametri di esempio né calcoli, nessun avviso nel riquadro dei rendimenti.
    expect(html).not.toContain("Parametri di esempio");
    expect(html).not.toMatch(/\sstyle=/);
  });

  it("i titoli seguono la gerarchia: un h2 per riquadro, i vuoti dentro sono h3", () => {
    for (const html of [cruscotto(vuoto), cruscotto(pieno)]) {
      expect(html.match(/<h2\b/g)).toHaveLength(10);
      expect(html).not.toMatch(/<h[14]\b/);
    }
    expect(cruscotto(vuoto)).toMatch(/<h3[^>]*>Nessun cantiere aperto<\/h3>/);
  });

  it("i numeri che mancano sono «—» (non disponibile), non zero; i conteggi veri sono zero", () => {
    const html = renderToStaticMarkup(createElement(NumeriInAlto, { dati: vuoto }));
    // Somma dei salvadanai e capitale libero: senza salvadanai non ci sono, non valgono 0 €.
    expect(html.match(/data-assente/g)).toHaveLength(2);
    expect(html).toContain("non disponibile");
    expect(html).toContain("Scadenze entro 7 giorni");
    expect(html).toContain("Nessun pagamento in scadenza");
  });
});

describe("il cruscotto con i dati", () => {
  it("ogni riga porta alla pagina del suo modulo, con un solo collegamento, e niente stili in linea", () => {
    const html = cruscotto(pieno);
    for (const href of [
      "#scadenze",
      "#offerte",
      "/cassa",
      "/cassa/salvadanai",
      "/scadenze",
      "/scadenze/s1",
      "/renovation/incarichi/i1",
      "/cantieri/c1",
      "/rubrica/k1",
      "/immobili/b2",
      "/immobili/b1",
      "/aste/l1",
      "/mercato?stato=da_chiamare",
      "/mercato?stato=trattativa",
      "/aste?stato=offerta_depositata",
      "/aste#watchlist",
      "/operazioni/op1",
      "/cantieri",
      "/operazioni",
      "/aste/esiti",
      "/cassa/quadratura",
      "/cassa/salvadanai#chi-ha-messo-cosa",
    ]) {
      expect(collegamento(html, href), href).toBeDefined();
    }
    expect(profonditaCollegamenti(html)).toBe(1);
    expect(html).not.toMatch(/\sstyle=/);
    // Una voce senza pagina (un tipo che il cruscotto non conosce) c'è, ma non è un collegamento.
    expect(html).toContain("Voce senza pagina di prova");
  });

  it("i periodi stanno nell'indirizzo: il valore di norma toglie il parametro, il messaggio flash non si porta dietro", () => {
    // Come arriva dall'indirizzo «/?entro=30&esiti=12mesi&esito=salvato».
    const parametri = { entro: "30", esiti: "12mesi", esito: "salvato" };
    const html = cruscotto(pieno, "30", "12mesi", parametri);
    const sette = collegamento(html, "/?esiti=12mesi#scadenze");
    const trenta = collegamento(html, "/?esiti=12mesi&amp;entro=30#scadenze");
    expect(sette).toBeDefined();
    expect(sette).not.toContain("aria-current");
    expect(trenta).toContain('aria-current="true"');
    expect(collegamento(html, "/?entro=30#esiti")).toBeDefined();
    expect(collegamento(html, "/?entro=30&amp;esiti=12mesi#esiti")).toContain('aria-current="true"');
    expect(html).not.toContain("esito=salvato");
  });

  it("le scadenze dicono il tipo, il codice come testo, l'ora delle aste e quanto c'è da pagare", () => {
    const html = renderToStaticMarkup(createElement(RiquadroScadenze, { scadenze: pieno.scadenze, entro: "7", parametri: {} }));
    expect(html).toContain("Prossime scadenze");
    expect(html).toContain("Da domani al 17/12/2026: 2");
    // Il tipo e il codice: due parole staccate (uno spazio vero in mezzo), il codice in una tessera e non in un collegamento.
    expect(html).toMatch(/Da pagare <span class="[^"]*">RR-001<\/span>/);
    expect(html).not.toContain(" · RR-001");
    expect(html).toMatch(/ore 11:00/);
    expect(html).toContain("Da pagare");
    // Le arretrate non stanno più qui: sono le prime cose da fare oggi.
    expect(html).not.toContain("Scadute e ancora aperte");
  });

  it("da fare oggi: le arretrate e quelle di oggi, ognuna con il suo comando; le prossime restano fuori", () => {
    const diOggi = riga({ tipo: "incasso", titolo: "Caparra di prova", importo: 5000, fonte: "scadenze", fonteId: "s9", riferimento: "scadenza", href: "/scadenze/s9" });
    const scadenze = { ...pieno.scadenze, prossime: [diOggi, ...pieno.scadenze.prossime], totaleProssime: 3 };
    const html = renderToStaticMarkup(createElement(DaFareOggi, { scadenze }));
    expect(html).toContain("Scadute e ancora aperte: 3");
    expect(html).toContain("Per oggi: 1");
    // Tre arretrate e una di oggi: quattro cose, dette anche a chi non vede il tondo.
    expect(html).toMatch(/>4<span class="solo-lettori"> cose<\/span>/);
    // Ogni riga che ha una pagina ha il comando col suo nome; quella senza pagina resta senza comando.
    expect(collegamento(html, "/scadenze/s1")).toContain('aria-label="Apri: Visura di prova"');
    expect(collegamento(html, "/scadenze/s9")).toContain('aria-label="Apri: Caparra di prova"');
    expect(html.match(/aria-label="Apri: /g)).toHaveLength(3);
    expect(html).toContain("Voce senza pagina di prova");
    expect(html).not.toContain("SAL 1");
    expect(profonditaCollegamenti(html)).toBe(1);

    // Nell'altro pannello quella di oggi non si ripete, e il conto parte da domani.
    const prossime = renderToStaticMarkup(createElement(RiquadroScadenze, { scadenze, entro: "7", parametri: {} }));
    expect(prossime).not.toContain("Caparra di prova");
    expect(prossime).toContain("Da domani al 17/12/2026: 2");

    // Con le sole scadenze di oggi, dopo non c'è niente: lo dice senza contraddire il primo pannello.
    const soloOggi = renderToStaticMarkup(
      createElement(RiquadroScadenze, { scadenze: { ...scadenze, prossime: [diOggi], totaleProssime: 1 }, entro: "7", parametri: {} }),
    );
    expect(soloOggi).toContain("Dopo oggi, nessuna scadenza nei prossimi 7 giorni");

    // Più arretrate di quelle in elenco: si dice quante se ne vedono e dove stanno le altre.
    const tante = renderToStaticMarkup(createElement(DaFareOggi, { scadenze: { ...pieno.scadenze, totaleScadute: 9 } }));
    expect(tante).toContain("Qui le 3 più vecchie");
    expect(tante).toMatch(/>9<span class="solo-lettori"> cose<\/span>/);
  });

  it("ROI e ROE: etichetta di stima sui previsti e avviso sui parametri di esempio", () => {
    const html = renderToStaticMarkup(createElement(RiquadroRendimenti, { rendimenti: pieno.rendimenti, parametriEsempio: pieno.parametriEsempio }));
    expect(html).toContain(TESTO_STIMA);
    expect(html).toContain("Parametri di esempio");
    expect(html).toContain("Il previsto di OP-001 viene da un calcolo fatto con parametri di esempio");
    expect(html).toContain("Definitivo v2, con parametri di esempio");
    expect(html).toContain("Realizzato in 7,5 mesi");

    const primo = pieno.rendimenti[0];
    if (!primo) throw new Error("Rendimento di prova mancante");
    const due = renderToStaticMarkup(
      createElement(RiquadroRendimenti, { rendimenti: [primo, { ...primo, id: "op2", codice: "OP-002" }], parametriEsempio: [] }),
    );
    expect(due).toContain("I previsti di OP-001, OP-002 vengono da calcoli fatti con parametri di esempio: non sono numeri veri.");
    expect(due).not.toContain("Finché in vigore ci sono valori di esempio");
  });

  it("gli esiti delle aste parlano al singolare quando c'è un'asta sola", () => {
    const html = renderToStaticMarkup(createElement(RiquadroEsiti, { esiti: pieno.esiti, periodo: "tutti", parametri: {} }));
    expect(html).toContain("1 aggiudicata, 1 deserta; rinvii e sospensioni non contano");
    expect(html).toContain("ultima asta aggiudicata con il prezzo base.");
    expect(html).toContain("1 su 1");
    expect(html).toContain("Mediana del periodo");
  });

  it("la cassa che non quadra lo dice a parole, e conta i movimenti con errori", () => {
    const html = renderToStaticMarkup(createElement(RiquadroCassa, { cassa: pieno.cassa }));
    expect(html).toContain("Non quadra");
    expect(html).toContain("2 movimenti hanno degli errori");
    const kpi = renderToStaticMarkup(createElement(NumeriInAlto, { dati: pieno }));
    expect(kpi).toContain("non quadra");
    expect(kpi).toContain("3 scadute");
    expect(kpi).toContain("1 sul mercato, 1 alle aste");
  });

  it("il cantiere oltre la fine prevista è «In ritardo», con l'avanzamento dei lavori contro il tempo", () => {
    const html = renderToStaticMarkup(createElement(RiquadroCantieri, { cantieri: pieno.cantieri }));
    expect(html).toContain("In ritardo");
    expect(html).toContain("Lavori maturati (SAL approvati)");
    expect(html).toContain("tempo trascorso: 100");
    expect(html).toContain("Scostamento dal computo");
    expect(html).toContain("Cliente: Cliente Esempio");
  });
});

describe("impaginazione e parole, dopo la revisione", () => {
  it("le offerte sono un elenco a righe e non una tabella; la data dice se è della mossa o dell'asta", () => {
    const [mercato, asta] = pieno.offerte;
    if (!mercato || !asta) throw new Error("Offerte di prova mancanti");
    const html = renderToStaticMarkup(
      createElement(RiquadroOfferte, { offerte: [mercato, { ...asta, prossimaMossa: "Chiamare il delegato" }], oggi: OGGI }),
    );
    expect(html).not.toContain("<table");
    // La mossa con la data: la data è sua. La mossa senza data non prende il giorno dell'asta.
    expect(html).toContain("Prossima mossa</span>");
    expect(html).toContain("Asta, ore 11:00");
    expect(html).toContain("Prossima mossa, senza data: Chiamare il delegato");
    // Prezzi col loro nome; per i lotti anche il prezzo base.
    for (const nome of ["Prezzo richiesto", "Offerta minima", "Base", "Offerta max"]) expect(html).toContain(nome);
    expect(collegamento(html, "/immobili/b1")).toBeDefined();
    expect(collegamento(html, "/aste/l1")).toBeDefined();
    expect(profonditaCollegamenti(html)).toBe(1);
  });

  it("le scadenze non dicono «nessun pagamento» quando ci sono pagamenti senza importo", () => {
    const soloSenza: DatiCruscotto = { ...pieno, scadenze: { ...pieno.scadenze, daPagare: null, pagamenti: { numero: 2, senzaImporto: 2 } } };
    const kpi = renderToStaticMarkup(createElement(NumeriInAlto, { dati: soloSenza }));
    expect(kpi).toContain("2 pagamenti senza importo");
    expect(kpi).not.toContain("Nessun pagamento");

    const misti: DatiCruscotto = { ...pieno, scadenze: { ...pieno.scadenze, pagamenti: { numero: 2, senzaImporto: 1 } } };
    expect(renderToStaticMarkup(createElement(NumeriInAlto, { dati: misti }))).toContain(", più 1 pagamento senza importo");
    const piede = renderToStaticMarkup(createElement(RiquadroScadenze, { scadenze: misti.scadenze, entro: "7", parametri: {} }));
    expect(piede).toContain(", più 1 pagamento senza importo");

    const incassi = { ...pieno.scadenze, incassi: { numero: 1, senzaImporto: 1 } };
    expect(renderToStaticMarkup(createElement(RiquadroScadenze, { scadenze: incassi, entro: "7", parametri: {} }))).toContain(
      "Da incassare: 1 incasso senza importo",
    );
  });

  it("nelle mezze colonne e nelle schede i dati stanno su una colonna; la tabella dei rendimenti scorre nel riquadro", () => {
    expect(cruscotto(pieno)).not.toContain('data-colonne="2"');
    const html = renderToStaticMarkup(createElement(RiquadroRendimenti, { rendimenti: pieno.rendimenti, parametriEsempio: [] }));
    expect(html).toContain("data-larga");
  });

  it("il realizzato incompleto dice perché a parole, non solo con il bordo della riga", () => {
    const primo = pieno.rendimenti[0];
    if (!primo?.realizzato) throw new Error("Rendimento di prova mancante");
    const incompleto = { ...primo, realizzato: { ...primo.realizzato, roeAnnuo: null, mesi: null, avvisi: ["Mancano i mesi effettivi."] } };
    const html = renderToStaticMarkup(createElement(RiquadroRendimenti, { rendimenti: [incompleto], parametriEsempio: [] }));
    expect(html).toContain("Realizzato incompleto. Mancano i mesi effettivi.");
    expect(html).toContain("data-evidenziata");
    const senzaMesi = { ...primo, realizzato: { ...primo.realizzato, mesi: null } };
    expect(renderToStaticMarkup(createElement(RiquadroRendimenti, { rendimenti: [senzaMesi], parametriEsempio: [] }))).toContain(
      "Realizzato senza la durata",
    );
  });

  it("il cantiere porta alla sua operazione e al suo cliente, fuori dal collegamento del titolo", () => {
    const [cantiere] = pieno.cantieri;
    if (!cantiere) throw new Error("Cantiere di prova mancante");
    const html = renderToStaticMarkup(createElement(RiquadroCantieri, { cantieri: [{ ...cantiere, operazioneId: "op9", operazioneCodice: "OP-009" }] }));
    expect(collegamento(html, "/operazioni/op9")).toBeDefined();
    expect(collegamento(html, "/rubrica/k1")).toBeDefined();
    expect(html).toContain("Operazione OP-009");
    expect(html).toContain("Fine prevista 01/12/2026");
    expect(profonditaCollegamenti(html)).toBe(1);
  });

  it("il capitale vuoto ha il comando che lo risolve", () => {
    const html = renderToStaticMarkup(createElement(RiquadroCapitale, { cassa: vuoto.cassa }));
    expect(collegamento(html, "/cassa/salvadanai/nuovo")).toBeDefined();
  });
});
