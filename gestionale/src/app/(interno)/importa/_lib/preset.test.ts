import { describe, expect, it } from "vitest";
import { leggiCategoria, leggiData, leggiDataOra, leggiFoglio, leggiImmobile, leggiMotivo, leggiNoi, leggiProcedura, leggiStato, leggiZona, testoCella, tipologiaDa, trovaIntestazione } from "./preset";

// Le prime righe vere della scheda Pipeline di Mercato_Libero_Scouting (dicembre 2026), accorciate.
const TESTA_PIPELINE = [
  ["PIPELINE — MERCATO LIBERO"],
  ["assemini", "", "", "8 risultati: …"],
  ["Semaforo (solo sul tipo di operazione, non sul prezzo): verde = è il nostro tipo …"],
  ["Immobile", "Link annuncio", "Agenzia", "MQ", "Prezzo richiesto", "Semaforo", "Perché", "Struttura", "Stato", "Motivo (se archivi)", "Prossima mossa", "Quando", "Note mie", "Note AI", "Occupazione", "Categoria", "Comune"],
];
const OLBIA = [
  "Cagliari - Via Olbia 25 (Sonnino)", "https://www.immobiliare.it/annunci/126450601/", "2M Immobiliare", "170", "390.000 €", "Verde",
  "173 mq netti con 2 bagni: fino a 4 bilocali", "Acquisto", "Da vedere", "", "Sopralluogo 16/12 ore 12:00 con Maddi", "16/12/2026",
  "173 mq netti", "Appartamento al 1° piano di 5 con ascensore", "Da chiedere", "FRAZ", "Cagliari",
];
const TESTA_ARCHIVIO = [
  ["ARCHIVIO — MERCATO LIBERO"],
  ["Gli immobili scartati o in pausa, con il motivo; il più recente in alto."],
  ["Note mie = tue · Note AI = di Claude"],
  ["Data", "Immobile", "Link annuncio", "Agenzia", "MQ", "Prezzo richiesto", "Semaforo", "Perché", "Motivo", "Arrivato a", "Note mie", "Note AI", "ID", "Rimetti in Pipeline", "Categoria"],
];
const GIOTTO = [
  "15/12/2026", "Quartu Sant'Elena - Via Giotto 40 (affaccio su Via Cimabue)", "https://www.immobiliare.it/annunci/115634509/#foto2", "DREAM Immobiliare",
  "180", "239.000 €", "Verde", "Terratetto da ristrutturare", "Prezzo / numeri", "Da chiamare", "sentito raffaele", "Terratetto del 1967", "87", "FALSE", "FRAZ",
];

describe("intestazioni", () => {
  it("salta titolo e istruzioni e trova la riga delle colonne", () => {
    const t = trovaIntestazione(TESTA_PIPELINE, "pipeline");
    expect(t.indice).toBe(3);
    expect(t.mappatura).toMatchObject({ immobile: 0, link: 1, agenzia: 2, mq: 3, prezzo: 4, stato: 8, quando: 11, noteMie: 12, noteAi: 13, comune: 16 });
    // Nel preset Pipeline il motivo non c'è: la colonna si ignora e si dice.
    expect(t.ignorate).toEqual(["Motivo (se archivi)"]);
  });
  it("nell'Archivio riconosce data, motivo e «Arrivato a»; ID e «Rimetti in Pipeline» si ignorano", () => {
    const t = trovaIntestazione(TESTA_ARCHIVIO, "archivio");
    expect(t.mappatura).toMatchObject({ data: 0, immobile: 1, motivo: 8, arrivatoA: 9, categoria: 14 });
    expect(t.ignorate).toEqual(["ID", "Rimetti in Pipeline"]);
  });
  it("senza Immobile né Comune non c'è intestazione", () => {
    expect(trovaIntestazione([["MQ", "Prezzo", "Stato", "Quando"]], "pipeline").indice).toBe(-1);
  });
});

describe("celle", () => {
  it("l'indirizzo dalla colonna Immobile", () => {
    expect(leggiImmobile("Cagliari - Via Olbia 25 (Sonnino)")).toEqual({ comune: "Cagliari", via: "Via Olbia", civico: "25", zona: "Sonnino" });
    expect(leggiImmobile("Assemini - Via Po, ufficio 55 mq (centro) - civico da chiedere")).toEqual({ comune: "Assemini", via: "Via Po", civico: null, zona: "centro" });
    expect(leggiImmobile("Selargius - Via Ettore Pais - civico da chiedere (Borgata Santa Lucia)")).toEqual({ comune: "Selargius", via: "Via Ettore Pais", civico: null, zona: "Borgata Santa Lucia" });
    expect(leggiImmobile("Quartu Sant'Elena - Via Cavour 24/a")).toMatchObject({ via: "Via Cavour", civico: "24/A" });
    expect(leggiImmobile("Via Roma 1")).toEqual({ comune: null, via: "Via Roma", civico: "1", zona: null });
    expect(leggiImmobile("Cagliari - Benedetto XV 20")).toMatchObject({ via: "Benedetto XV", civico: "20" });
  });
  it("i casi veri della Pipeline di dicembre", () => {
    expect(leggiImmobile("Selargius - Via G. Rossini snc")).toMatchObject({ via: "Via G. Rossini", civico: "SNC" });
    expect(leggiImmobile("Quartu Sant'Elena - zona Piazza IV Novembre (indirizzo da chiedere)")).toMatchObject({ via: "zona Piazza IV Novembre", zona: null });
    expect(leggiImmobile("Selargius - Via Crimea (vicino Via San Martino) - civico da chiedere")).toEqual({ comune: "Selargius", via: "Via Crimea", civico: null, zona: null });
    expect(leggiImmobile("Quartu Sant'Elena - Via Genova 13 (palazzina 5 unità)")).toMatchObject({ via: "Via Genova", civico: "13", zona: null });
    expect(leggiImmobile("Quartu Sant'Elena - Via Giuseppe Verdi 82 angolo Via Leoncavallo, locale 190 mq (Musicisti)")).toMatchObject({ via: "Via Giuseppe Verdi", civico: "82", zona: "Musicisti" });
    expect(leggiImmobile("Cagliari - San Benedetto, quadrilocale al 4° piano - via e civico da chiedere")).toMatchObject({ via: "San Benedetto", civico: null });
    expect(leggiImmobile("Quartu Sant'Elena - Via Amendola 54-56")).toMatchObject({ via: "Via Amendola", civico: "54-56" });
    expect(leggiImmobile("Cagliari - Corso Vittorio Emanuele II (Stampace) - civico da chiedere")).toEqual({ comune: "Cagliari", via: "Corso Vittorio Emanuele II", civico: null, zona: "Stampace" });
  });
  it("le date", () => {
    expect(leggiData("16/12/2026")).toBe("2026-12-16");
    expect(leggiData("1/2/26")).toBe("2026-02-01");
    expect(leggiData("2026-12-16")).toBe("2026-12-16");
    expect(leggiData("31/02/2026")).toBeNull();
    expect(leggiData("domani")).toBeNull();
  });
  it("i nomi del foglio diventano i valori del database", () => {
    expect(leggiStato("Da vedere")).toBe("da_vedere");
    expect(leggiStato("OFFERTA FATTA")).toBe("offerta_fatta");
    expect(leggiStato("Archiviato")).toBeNull();
    expect(leggiCategoria("CAMBIO D'USO")).toBe("cambio_uso");
    expect(leggiCategoria("FRAZ")).toBe("fraz");
    expect(leggiMotivo("Prezzo / numeri")).toBe("prezzo_numeri");
    expect(leggiMotivo("Urbanistica / abitabilità")).toBe("urbanistica");
    expect(leggiMotivo("Venduto")).toBe("venduto_ritirato");
    expect(leggiMotivo("boh")).toBeNull();
  });
  it("la tipologia solo se l'immobile la dice", () => {
    expect(tipologiaDa("Assemini - Via Benedetto XV 20, negozio 80 mq")).toBe("locale_commerciale");
    expect(tipologiaDa("Cagliari - Via Olbia 25 (Sonnino)")).toBeUndefined();
  });
  it("le celle di Excel come testo", () => {
    expect(testoCella(new Date(Date.UTC(2026, 11, 16)))).toBe("16/12/2026");
    expect(testoCella(390000)).toBe("390000");
    expect(testoCella(null)).toBe("");
  });
});

describe("righe", () => {
  it("una riga della Pipeline", () => {
    const f = leggiFoglio([...TESTA_PIPELINE, OLBIA, ["", "", ""]], "pipeline");
    expect(f.scartate).toEqual([]);
    expect(f.vuote).toBe(1);
    const [r] = f.pronte;
    expect(r).toMatchObject({
      numero: 5,
      etichetta: "Cagliari - Via Olbia 25 (Sonnino)",
      annuncio: {
        comune: "Cagliari", via: "Via Olbia", civico: "25", zona: "Sonnino", mq: 170, prezzoRichiesto: 390000, struttura: "acquisto",
        stato: "da_vedere", quando: "2026-12-16", occupazione: "da_chiedere", categoria: "fraz", agenzia: "2M Immobiliare",
        link: "https://www.immobiliare.it/annunci/126450601/", prossimaMossa: "Sopralluogo 16/12 ore 12:00 con Maddi",
      },
      noteMie: "173 mq netti",
      avvisi: [],
    });
    expect(r?.nota).toContain("Pipeline, riga 5");
    expect(r?.nota).toContain("Semaforo: Verde.");
    expect(r?.nota).toContain("Appartamento al 1° piano");
    expect(r?.archivio).toBeUndefined();
  });
  it("una riga dell'Archivio entra con motivo, data e «Arrivato a»", () => {
    const [r] = leggiFoglio([...TESTA_ARCHIVIO, GIOTTO], "archivio").pronte;
    expect(r?.annuncio).toMatchObject({ comune: "Quartu Sant'Elena", via: "Via Giotto", civico: "40", stato: "da_chiamare", prezzoRichiesto: 239000 });
    expect(r?.archivio).toEqual({ motivo: "prezzo_numeri", data: "2026-12-15" });
  });
  it("valori che non si capiscono: avviso, mai un valore inventato", () => {
    const riga = [...OLBIA];
    riga[4] = "da trattare";
    riga[7] = "Boh";
    riga[11] = "dopo Natale";
    const [r] = leggiFoglio([...TESTA_PIPELINE, riga], "pipeline").pronte;
    expect(r?.annuncio.prezzoRichiesto).toBeUndefined();
    expect(r?.annuncio.struttura).toBe("da_decidere");
    expect(r?.annuncio.quando).toBeUndefined();
    expect(r?.avvisi).toHaveLength(3);
  });
  it("«Da capire» e «Privato» non diventano contatti; «off market» non è un link", () => {
    const riga = [...OLBIA];
    riga[1] = "off market";
    riga[2] = "Da capire";
    const [r] = leggiFoglio([...TESTA_PIPELINE, riga], "pipeline").pronte;
    expect(r?.annuncio.link).toBeUndefined();
    expect(r?.annuncio.fonte).toBe("Off market");
    expect(r?.annuncio.agenzia).toBeUndefined();
    expect(r?.avvisi).toEqual([]);
    riga[2] = "Privato";
    expect(leggiFoglio([...TESTA_PIPELINE, riga], "pipeline").pronte[0]?.avvisi).toHaveLength(1);
  });
  it("senza comune la riga si scarta; un archiviato nella Pipeline va nell'Archivio", () => {
    const senza = Array(17).fill("");
    senza[3] = "80";
    senza[4] = "100.000 €";
    const archiviato = [...OLBIA];
    archiviato[8] = "Archiviato";
    const f = leggiFoglio([...TESTA_PIPELINE, senza, archiviato], "pipeline");
    expect(f.pronte).toEqual([]);
    expect(f.scartate.map((s) => s.numero)).toEqual([5, 6]);
    expect(f.scartate[1]?.errore).toContain("preset Archivio");
  });
});

// Le prime righe vere della scheda «Aste sardegna» di Aste Giudiziarie Scouting (dicembre 2026), accorciate.
const TESTA_ASTE = [
  ["ASTE GIUDIZIARIE · ZONA SARDEGNA - LOTTI VIVI"],
  ["Solo i lotti vivi. Semaforo …"],
  ["Watchlist = in fondo, sotto il banner …"],
  ["Immobile", "Link annuncio", "Procedura", "Contatto", "MQ", "Occupazione", "Esp.", "Offerta minima", "Semaforo", "Perché", "Termine offerte", "Data asta", "Visita entro", "Visita", "Stato", "Prossima mossa", "Quando", "Nota"],
];
const TUVERI = [
  "Cagliari - Via G.B. Tuveri 94", "https://www.astegiudiziarie.it/vendita-asta-appartamento-cagliari-via-g-b-tuveri-n-94-l2344419-p1321209", "RGE 220/2025 · lotto unico",
  "Agnese Cau 070 493149 · IVG 070 2299036", "200", "Libero", "", "314.175 €", "Giallo", "171 mq al 5° piano", "11/01/27 13:00", "12/01/2027", "", "46377", "Visitato", "", "", "Visita del 21/12",
];
const ROSALIA = [
  "Cagliari (Pirri) - Via Santa Rosalia 54-58 · L1", "", "F 143/1995 (fallimento) · lotto 1", "Curatore Dott. Edoardo Sanna 070 490790", "1.020", "Occupato senza titolo", "8", "97.920 €",
  "Giallo", "Ex carrozzeria", "21/12/26 13:00", "22/12/2026", "", "", "Watchlist", "Tecnico → Ufficio Condono", "30/10/2026", "",
];

describe("lotti delle aste", () => {
  it("la procedura", () => {
    expect(leggiProcedura("RGE 257/2023 · lotto unico")).toEqual({ rge: "257/2023", numeroLotto: "unico", tribunale: null });
    expect(leggiProcedura("F 143/1995 (fallimento) · lotto 1")).toEqual({ rge: "F 143/1995", numeroLotto: "1", tribunale: null });
    expect(leggiProcedura("Ruolo 586/2019 (contenzioso civile, Trib. Novara) · lotto 3")).toEqual({ rge: "Ruolo 586/2019", numeroLotto: "3", tribunale: "Novara" });
    expect(leggiProcedura("RGE 123/2024 · lotto 2 (lotto 4 in perizia)")).toMatchObject({ rge: "123/2024", numeroLotto: "2" });
  });
  it("data e ora", () => {
    expect(leggiDataOra("14/12/26 13:00")).toEqual({ data: "2026-12-14", ora: "13:00" });
    expect(leggiDataOra("15/12/2026")).toEqual({ data: "2026-12-15", ora: null });
    expect(leggiDataOra("richiesta 16/12")).toBeNull();
    expect(leggiData("46377")).toBe("2026-12-21");
  });
  it("una riga viva e una in Watchlist sotto il banner", () => {
    const f = leggiFoglio([...TESTA_ASTE, TUVERI, [], ["WATCHLIST · oggi non reggono"], ROSALIA], "lotti");
    expect(f.scartate).toEqual([]);
    expect(f.vuote).toBe(2);
    const [tuveri, rosalia] = f.lotti;
    expect(tuveri?.lotto).toMatchObject({
      comune: "Cagliari", via: "Via G.B. Tuveri", civico: "94", rge: "220/2025", numeroLotto: "unico", mq: 200, occupazione: "libero", offertaMinima: 314175,
      termineOfferte: "2027-01-11T13:00", dataAsta: "2027-01-12T00:00", visita: "2026-12-21T00:00", censimento: "promosso", stato: "visitato", esperimento: 1,
    });
    expect(tuveri?.avvisi).toEqual(["Esperimento mancante: messo 1."]);
    expect(tuveri?.nota).toContain("Contatti: Agnese Cau");
    expect(rosalia?.lotto).toMatchObject({ comune: "Cagliari", zona: "Pirri", via: "Via Santa Rosalia", civico: "54-58", rge: "F 143/1995", mq: 1020, occupazione: "occupato", esperimento: 8, censimento: "watchlist", quando: "2026-10-30" });
  });
});

describe("censimento delle aste", () => {
  const TESTA = [
    ["ASTE GIUDIZIARIE · CENSIMENTO"],
    ["Tutti i lotti in vendita nel perimetro …"],
    ["La colonna €/mq è automatica: non scriverci. …"],
    ["Immobile", "Link annuncio", "Procedura", "Tipologia", "MQ", "Esp.", "Offerta minima", "€/mq alla minima", "Data asta", "Termine offerte", "Semaforo", "Perché", "Stato", "Visto il", "Nota"],
  ];
  const riga = (stato: string) => [
    "Cagliari - Via Giulio Dolcetta 23 · L2", "https://www.astegiudiziarie.it/vendita-asta-negozio-cagliari-l2344489-p1321259", "LG 14/2025 (liquidazione giudiziale) · lotto 2",
    "Negozio", "176", "2", "180.000", "1.023", "02/12/2026", "01/12/2026 13:00", "", "", stato, "23/11/2026", "Occupato.",
  ];
  it("lo stato del foglio diventa il censimento; chiusi e scartati restano fuori", () => {
    const f = leggiFoglio([...TESTA, riga("Nuovo"), riga("Promosso"), riga("Chiuso"), riga("Scartato"), riga("")], "censimento");
    expect(f.lotti.map((l) => l.lotto.censimento)).toEqual(["nuovo", "promosso", "nuovo"]);
    expect(f.scartate.map((s) => s.numero)).toEqual([7, 8]);
    const [l] = f.lotti;
    expect(l?.lotto).toMatchObject({ rge: "LG 14/2025", numeroLotto: "2", mq: 176, esperimento: 2, offertaMinima: 180000, termineOfferte: "2026-12-01T13:00", dataAsta: "2026-12-02T00:00", stato: "da_studiare" });
    expect(l?.nota).toContain("Tipologia: Negozio.");
    expect(l?.nota).toContain("Visto il 23/11/2026.");
  });
});

describe("rubrica contatti", () => {
  // La forma vera delle schede della Rubrica contatti, con persone inventate.
  const IMPRESE = [
    ["IMPRESE EDILI"],
    ["Una riga per persona o ditta. \"Ultimo contatto\" si aggiorna da solo dal foglio Storico: non scriverci."],
    [],
    ["Nome", "Impresa", "Lavori che fa", "Zona", "Telefono", "Email", "Come l'ho conosciuto", "Voto (1-5)", "Ultimo contatto", "Note"],
    ["Prove Edilizia", "Prove Srls", "Opere edili", "Monserrato, Via delle Prove 17", "", "", "Via Prova 1", "3", "", "Impresa di fiducia."],
    ["Mario Collaudo", "", "Opere edili", "", "", "", "", "", "", "Disposto a finanziare i lavori."],
  ];
  const PROFESSIONISTI = [
    ["PROFESSIONISTI"],
    ["Nome", "Studio", "Ruolo", "Zona", "Telefono", "Email", "Come l'ho conosciuto", "Voto (1-5)", "Ultimo contatto", "Note"],
    ["Anna Notarile", "", "Notaio", "", "", "", "Rogito di prova", "", "04/08/2026", "Rogito il 04/08/2026."],
    ["Solo Nome"],
  ];

  it("legge più schede di fila, con la categoria dal titolo", () => {
    const f = leggiFoglio([["Imprese"], ...IMPRESE, [], ["Professionisti"], ...PROFESSIONISTI], "rubrica");
    expect(f.scartate).toEqual([]);
    expect(f.contatti.map((c) => [c.contatto.nome, c.categorie])).toEqual([
      ["Prove Edilizia", ["impresa"]],
      ["Mario Collaudo", ["impresa"]],
      ["Anna Notarile", ["professionista", "notaio"]],
      ["Solo Nome", ["professionista"]],
    ]);
    const [ditta, persona] = f.contatti;
    expect(ditta?.contatto).toMatchObject({ tipo: "societa", azienda: "Prove Srls", comune: "Monserrato", indirizzo: "Via delle Prove 17" });
    expect(ditta?.contatto.note).toBe("Che cosa fa: Opere edili\nCome l'ho conosciuto: Via Prova 1\nVoto: 3/5\n\nImpresa di fiducia.");
    expect(persona?.contatto.tipo).toBe("persona");
    expect(f.contatti[2]?.contatto.note).toContain("Ultimo contatto (dal foglio): 04/08/2026");
  });

  it("senza titolo la categoria viene dalla colonna dell'azienda", () => {
    const f = leggiFoglio(
      [
        ["Nome", "Agenzia", "Cosa tratta", "Zona", "Telefono", "Email"],
        ["Luigi Agentino", "Agenzia da verificare", "Vendita", "Quartu S.E.", "070 000 0000", "Info@Esempio-Agenzia.it"],
        ["Senza Mail", "Case di Prova", "", "", "chiedere", "non so"],
      ],
      "rubrica",
    );
    const [a, b] = f.contatti;
    expect(a?.categorie).toEqual(["agente"]);
    expect(a?.contatto).toMatchObject({ comune: "Quartu S.E.", telefono: "070 000 0000", email: "info@esempio-agenzia.it" });
    expect(a?.contatto.azienda).toBeUndefined();
    expect(b?.avvisi).toHaveLength(2);
    expect(b?.contatto.note).toContain("Email: non so");
  });

  it("senza titolo né colonna che dica la scheda, la riga si scarta e lo dice", () => {
    const f = leggiFoglio([["Nome", "Zona", "Telefono", "Email"], ["Chi Sono", "Cagliari", "", ""]], "rubrica");
    expect(f.scartate[0]?.errore).toMatch(/titolo/);
  });

  it("legge la zona", () => {
    expect(leggiZona("Selargius, Via Istria 86")).toEqual({ comune: "Selargius", indirizzo: "Via Istria 86" });
    expect(leggiZona("Via Roma 1")).toEqual({ indirizzo: "Via Roma 1" });
    expect(leggiZona("Milano")).toEqual({ comune: "Milano" });
  });
});

describe("movimenti di cassa", () => {
  const TESTA = [["MOVIMENTI"], ["N.", "Data", "Salvadanaio", "Tipo", "Verso salvadanaio\n(solo spostamenti)", "Voce\n(solo spese e incassi)", "Descrizione", "Importo", "Documento", "Note", "Effetto\nin banca", "Controllo riga"]];
  it("legge le voci del foglio e salta le righe cancellate", () => {
    const f = leggiFoglio(
      [
        ...TESTA,
        ["1", "29/09/2026", "Luca", "Versamento", "", "", "Spettanza lasciata sul conto", "86.364,75", "Ripartizione, sezione L", "Riserva compresa", "86.364,75", "OK"],
        ["2", "30/09/2026", "Selargius", "Spesa", "", "IMU e tasse sull'immobile", "IMU", "120", "", "", "-120", "OK"],
        ["3", "", "", "", "", "", "", "", "", "", "-", "OK"],
        ["4", "30/09/2026", "Luca", "Spostamento", "", "", "Senza arrivo", "10", "", "", "-", "OK"],
        ["5", "31/02/2026", "Luca", "Spesa", "", "Utenze", "Data sbagliata", "10", "", "", "-", "OK"],
      ],
      "movimenti",
    );
    expect(f.vuote).toBe(1);
    expect(f.movimenti.map((m) => [m.tipo, m.voce, m.importo, m.note])).toEqual([
      ["versamento", undefined, 86364.75, "Documento: Ripartizione, sezione L\nRiserva compresa"],
      ["spesa", "comune_catasto", 120, undefined],
    ]);
    expect(f.scartate.map((s) => s.numero)).toEqual([6, 7]);
  });
});

describe("archivio esiti delle aste", () => {
  const TESTA = [
    ["ARCHIVIO ASTE · ESITI E LOTTI CHIUSI"],
    ["Aste aggiudicate con prezzo noto: 22"],
    ["Immobile", "Procedura", "Link annuncio", "Tipologia", "MQ", "Esp.", "Data asta", "Base d'asta", "Offerta minima", "Nostro max", "Noi", "Esito", "Aggiudicata a", "% su base", "€/mq aggiudicazione", "Mancavano al nostro max", "Il nostro max avrebbe vinto", "Nota"],
  ];
  const riga = (esito: string, aggiudicata = "", noi = "Non partecipato", data = "15/12/2026") => [
    "Monserrato - Via dei Fabi 1", "RG 3442/2025 (divisione) · lotto unico", "", "Casa campidanese PT+P1", "290", "2", data, "176.000 €", "132.000 €", "60.000 €", noi, esito, aggiudicata, "", "", "", "", "Archiviata dopo sopralluogo.",
  ];
  it("deserta, aggiudicata, senza esito e da verificare", () => {
    const f = leggiFoglio([...TESTA, riga("Deserta"), riga("Aggiudicata", "116.501 €", "Offerta depositata"), riga(""), riga("Estinta"), riga("Aggiudicata")], "esiti");
    expect(f.scartate).toEqual([]);
    const [deserta, aggiudicata, vuota, estinta, senzaPrezzo] = f.lotti;
    expect(deserta?.chiusura).toMatchObject({ censimento: "chiuso", stato: "abbandonato", esito: { esito: "deserta", dataAsta: "2026-12-15", esperimento: 2, prezzoBase: 176000, offertaMinima: 132000, nostroMax: 60000, cosaAbbiamoFatto: "niente", mq: 290 } });
    expect(deserta?.lotto.dataAsta).toBeUndefined();
    expect(aggiudicata?.chiusura).toMatchObject({ stato: "non_aggiudicato", esito: { esito: "aggiudicato_altri", prezzoAggiudicazione: 116501, cosaAbbiamoFatto: "offerta" } });
    expect(vuota?.chiusura).toEqual({ censimento: "scartato", stato: "abbandonato", motivoScarto: "Archiviata dopo sopralluogo." });
    expect(estinta?.chiusura).toEqual({ censimento: "chiuso", stato: "abbandonato" });
    expect(estinta?.nota).toContain("Esito nel foglio: Estinta.");
    expect(senzaPrezzo?.chiusura?.esito).toBeUndefined();
    expect(senzaPrezzo?.avvisi.join(" ")).toMatch(/senza prezzo/);
  });
  it("legge che cosa abbiamo fatto", () => {
    expect(leggiNoi("Vinta (Gianmarco)")).toEqual({ cosa: "gara", vinta: true });
    expect(leggiNoi("Non aggiudicata, gara persa")).toEqual({ cosa: "gara", vinta: false });
    expect(leggiNoi("Visitato")).toEqual({ cosa: "visitato", vinta: false });
  });
});
