// Dati INVENTATI per il prototipo. Nessun nome, indirizzo o cifra è vero.
// Gli indirizzi usano Comuni veri con vie palesemente finte («Via dell'Esempio», «Via Fittizia»).
// Oggi, nel prototipo, è il 7 dicembre 2026.

export const OGGI = "2026-12-07";
export const AGGIORNATO = "2026-12-07T08:30";

export const investitore = {
  nome: "Giulia",
  cognome: "Esempio",
  email: "giulia.esempio@example.com",
  telefono: "+39 070 000 0000",
  codiceFiscale: "ESMGLI00A00B354Z",
  indirizzo: { it: "Via del Prototipo 1, 09100 Cagliari", en: "Via del Prototipo 1, 09100 Cagliari, Italy" },
  iban: { mascherato: "IT•• •••• •••• •••• •••• •••• 421", intestatario: "Giulia Esempio", banca: "Banca di Prova" },
  verifica: { attiva: true, dal: "2025-03-01", codiciValidi: 8, codiciTotali: 10 },
  passwordCambiata: "2025-03-01",
  dispositivi: [
    { nome: { it: "iPhone, Safari", en: "iPhone, Safari" }, luogo: "Cagliari", ultimo: "2026-12-07T09:12", questo: true },
    { nome: { it: "Mac, Safari", en: "Mac, Safari" }, luogo: "Cagliari", ultimo: "2026-12-05T21:40" },
    { nome: { it: "iPad, Safari", en: "iPad, Safari" }, luogo: "Milano", ultimo: "2026-11-18T07:55" },
  ],
};

// Le tappe di ogni operazione, sempre le stesse cinque, in quest'ordine.
export const TAPPE = ["acquisto", "lavori", "inVendita", "venduta", "chiusa"];

// Ogni importo è in euro, intero. Le date sono ISO. `stima` = cifre future: sempre peggiore e target.
export const operazioni = [
  {
    id: "cagliari",
    comune: "Cagliari",
    via: "Via dell’Esempio 12",
    tipo: "frazionamento",
    descrizione: {
      it: "Un appartamento di 140 m² al secondo piano, diviso in due unità.",
      en: "A 140 m² second-floor flat, split into two units.",
    },
    formula: "quota",
    dettaglioFormula: { it: "Il 30% dell’utile dell’operazione", en: "30% of the deal’s profit" },
    capitale: 60000,
    stato: "chiusa",
    tappe: {
      acquisto: { data: "2025-03-14" },
      lavori: { data: "2025-05-05", fine: "2025-11-28" },
      inVendita: { data: "2025-12-01" },
      venduta: { data: "2026-03-20" },
      chiusa: { data: "2026-04-15" },
    },
    lavori: { realizzato: 100, previsto: 100 },
    realizzato: [
      { voce: "versato", importo: 60000, data: "2025-03-10" },
      { voce: "rientrato", importo: 60000, data: "2026-04-15" },
      { voce: "utile", importo: 9840, data: "2026-04-15" },
      { voce: "durata", mesi: 13 },
    ],
    // Per un'operazione chiusa la stima è quella fatta all'avvio, messa accanto al realizzato.
    stimaAvvio: [
      { voce: "utile", peggiore: 3000, target: 10500 },
      { voce: "durata", peggiore: 18, target: 12 },
    ],
    esito: {
      it: "Realizzato 9.840 €: tra lo scenario peggiore e il target, con un mese in più del previsto.",
      en: "Actual €9,840: between the worst case and the target, one month longer than planned.",
    },
    unita: [
      { nome: { it: "Unità A, lato strada", en: "Unit A, street side" }, mq: 68, prezzo: 189000, data: "2026-02-26", stato: "venduta" },
      { nome: { it: "Unità B, lato cortile", en: "Unit B, courtyard side" }, mq: 72, prezzo: 198000, data: "2026-03-20", stato: "venduta" },
    ],
    foto: { prima: "cagliari-prima", durante: "cagliari-durante", dopo: "cagliari-dopo" },
    aggiornamenti: [
      { data: "2026-04-15", testo: { it: "Operazione chiusa. Ti abbiamo pagato capitale e utile: 69.840 €.", en: "Deal closed. We paid you capital and profit: €69,840." } },
      { data: "2026-03-20", testo: { it: "Rogito dell’unità B a 198.000 €. Restano le pratiche di chiusura.", en: "Unit B completed at €198,000. Closing paperwork remains." } },
      { data: "2025-11-28", testo: { it: "Lavori finiti, con due settimane di ritardo sugli infissi.", en: "Works finished, two weeks late on the windows." } },
    ],
  },
  {
    id: "quartu",
    comune: "Quartu Sant’Elena",
    via: "Via Fittizia 4",
    tipo: "cambioUso",
    descrizione: {
      it: "Un ufficio di 95 m² al piano terra, che diventa un’abitazione.",
      en: "A 95 m² ground-floor office, becoming a home.",
    },
    formula: "prestito",
    dettaglioFormula: { it: "7% annuo, interessi ogni sei mesi, 18 mesi", en: "7% a year, interest every six months, 18 months" },
    capitale: 40000,
    stato: "lavori",
    tappe: {
      acquisto: { data: "2026-04-28" },
      lavori: { data: "2026-06-15" },
      inVendita: { stima: { peggiore: "2027-07", target: "2027-04" } },
      venduta: { stima: { peggiore: "2028-01", target: "2027-08" } },
      chiusa: { stima: { peggiore: "2028-04", target: "2027-10" } },
    },
    lavori: {
      realizzato: 55,
      previsto: 62,
      prossima: { it: "Massetti e impianti chiusi", en: "Screeds laid and systems closed" },
      prossimaData: "2027-01-31",
    },
    realizzato: [
      { voce: "versato", importo: 40000, data: "2026-05-01" },
      { voce: "interessi", importo: 1400, data: "2026-10-31" },
      { voce: "rientrato", importo: 0 },
    ],
    stima: [
      { voce: "interessiDaRicevere", peggiore: 2800, target: 2800 },
      { voce: "rimborso", peggiore: "2028-04-30", target: "2027-10-31" },
    ],
    notaStima: {
      it: "Gli interessi sono fissati dal contratto: nello scenario peggiore cambia la data del rimborso, perché il capitale torna quando le unità sono vendute.",
      en: "Interest is fixed by the contract: in the worst case the repayment date moves, because capital comes back when the units are sold.",
    },
    unita: [
      { nome: { it: "Abitazione al piano terra", en: "Ground-floor home" }, mq: 95, stato: "daVendere" },
    ],
    foto: { prima: "quartu-prima", durante: "quartu-durante" },
    aggiornamenti: [
      { data: "2026-12-02", testo: { it: "Impianti elettrici chiusi. Gli infissi arrivano il 18 dicembre, con due settimane di ritardo: per questo l’avanzamento è sotto il previsto.", en: "Electrics closed. The windows arrive on 18 December, two weeks late: that is why progress is behind plan." } },
      { data: "2026-11-04", testo: { it: "Demolizioni finite, tramezzi nuovi in posa.", en: "Demolition finished, new partitions going up." } },
      { data: "2026-09-20", testo: { it: "Il Comune ha approvato il cambio d’uso.", en: "The council approved the change of use." } },
    ],
  },
  {
    id: "sassari",
    comune: "Sassari",
    via: "Viale di Prova 8",
    tipo: "asta",
    descrizione: {
      it: "Un lotto all’asta con due appartamenti, comprato e ristrutturato.",
      en: "A court-auction lot with two flats, bought and renovated.",
    },
    formula: "quota",
    dettaglioFormula: { it: "Il 25% dell’utile dell’operazione", en: "25% of the deal’s profit" },
    capitale: 35000,
    stato: "inVendita",
    tappe: {
      acquisto: { data: "2026-02-12" },
      lavori: { data: "2026-04-06", fine: "2026-09-30" },
      inVendita: { data: "2026-10-05" },
      venduta: { stima: { peggiore: "2027-08", target: "2027-03" } },
      chiusa: { stima: { peggiore: "2027-12", target: "2027-06" } },
    },
    lavori: { realizzato: 100, previsto: 100 },
    realizzato: [
      { voce: "versato", importo: 35000, data: "2026-02-05" },
      { voce: "incassato", importo: 0 },
      { voce: "unitaVendute", vendute: 1, totali: 2 },
    ],
    stima: [
      { voce: "utile", peggiore: 1200, target: 6300 },
      { voce: "rientro", peggiore: 36200, target: 41300 },
      { voce: "chiusura", peggiore: "2027-12", target: "2027-06" },
    ],
    notaStima: {
      it: "Lo scenario peggiore tiene conto di un prezzo più basso del 10% e di sei mesi in più per vendere l’appartamento rimasto.",
      en: "The worst case assumes a 10% lower price and six more months to sell the remaining flat.",
    },
    unita: [
      { nome: { it: "Primo piano", en: "First floor" }, mq: 74, prezzo: 142000, data: "2026-11-14", stato: "venduta" },
      { nome: { it: "Secondo piano", en: "Second floor" }, mq: 78, prezzo: 155000, stato: "inVendita" },
    ],
    foto: { prima: "sassari-prima", durante: "sassari-durante", dopo: "sassari-dopo" },
    aggiornamenti: [
      { data: "2026-11-14", testo: { it: "Venduto il primo piano a 142.000 €, sopra il prezzo del target.", en: "First floor sold at €142,000, above the target price." } },
      { data: "2026-10-05", testo: { it: "Lavori finiti nei tempi. I due appartamenti sono in vendita.", en: "Works finished on time. Both flats are on sale." } },
      { data: "2026-03-28", testo: { it: "Firmato il decreto di trasferimento: l’immobile è dell’operazione.", en: "Transfer decree signed: the property belongs to the deal." } },
    ],
  },
];

// Ogni movimento tra l'investitore e le sue operazioni. `verso`: "versato" = da te, "ricevuto" = a te.
export const movimenti = [
  { data: "2025-03-10", op: "cagliari", tipo: "versamento", importo: 60000, verso: "versato" },
  { data: "2026-02-05", op: "sassari", tipo: "versamento", importo: 35000, verso: "versato" },
  { data: "2026-04-15", op: "cagliari", tipo: "rimborso", importo: 60000, verso: "ricevuto" },
  { data: "2026-04-15", op: "cagliari", tipo: "utile", importo: 9840, verso: "ricevuto" },
  { data: "2026-05-01", op: "quartu", tipo: "versamento", importo: 40000, verso: "versato" },
  { data: "2026-10-31", op: "quartu", tipo: "interessi", importo: 1400, verso: "ricevuto" },
].sort((a, b) => b.data.localeCompare(a.data));

export const documenti = [
  { gruppo: "contratti", op: "cagliari", nome: { it: "Contratto, quota dell’utile", en: "Contract, profit share" }, data: "2025-03-10", kb: 412 },
  { gruppo: "contratti", op: "sassari", nome: { it: "Contratto, quota dell’utile", en: "Contract, profit share" }, data: "2026-02-05", kb: 398 },
  { gruppo: "contratti", op: "quartu", nome: { it: "Contratto di prestito a tasso fisso", en: "Fixed-rate loan contract" }, data: "2026-05-01", kb: 356 },
  { gruppo: "rendiconti", op: "quartu", nome: { it: "Rendiconto del terzo trimestre 2026", en: "Statement, third quarter 2026" }, data: "2026-10-15", kb: 1240 },
  { gruppo: "rendiconti", op: "sassari", nome: { it: "Rendiconto del terzo trimestre 2026", en: "Statement, third quarter 2026" }, data: "2026-10-15", kb: 1180 },
  { gruppo: "rendiconti", op: "cagliari", nome: { it: "Rendiconto finale", en: "Final statement" }, data: "2026-04-15", kb: 1610 },
  { gruppo: "ricevute", op: "quartu", nome: { it: "Ricevuta interessi, prima rata", en: "Interest receipt, first instalment" }, data: "2026-10-31", kb: 96 },
  { gruppo: "ricevute", op: "cagliari", nome: { it: "Ricevuta di capitale e utile", en: "Capital and profit receipt" }, data: "2026-04-15", kb: 102 },
  { gruppo: "riepilogo", nome: { it: "Riepilogo annuale 2025", en: "Annual summary 2025" }, data: "2026-02-20", kb: 210, bozza: true },
  { gruppo: "riepilogo", nome: { it: "Riepilogo annuale 2026, provvisorio", en: "Annual summary 2026, provisional" }, data: "2026-12-07", kb: 188, bozza: true },
];

export const avvisi = [
  { tipo: "lavori", op: "quartu", data: "2026-12-02", nuovo: true, testo: { it: "Impianti elettrici chiusi. Avanzamento al 55%, previsto 62%.", en: "Electrics closed. Progress at 55%, 62% planned." } },
  { tipo: "venduta", op: "sassari", data: "2026-11-14", testo: { it: "Venduto il primo piano a 142.000 €.", en: "First floor sold at €142,000." } },
  { tipo: "pagamento", op: "quartu", data: "2026-10-31", testo: { it: "Ti abbiamo pagato 1.400 € di interessi.", en: "We paid you €1,400 in interest." } },
  { tipo: "pagamento", op: "cagliari", data: "2026-04-15", testo: { it: "Ti abbiamo pagato 69.840 €: capitale e utile.", en: "We paid you €69,840: capital and profit." } },
  { tipo: "venduta", op: "cagliari", data: "2026-03-20", testo: { it: "Venduta l’unità B a 198.000 €.", en: "Unit B sold at €198,000." } },
];

// Cliente di Ragoni Renovation: un cantiere di casa sua, seguito da noi come consulenti.
export const cliente = {
  nome: "Marco",
  cognome: "Prova",
  comune: "Selargius",
  via: "Via Immaginaria 21",
  descrizione: { it: "Ristrutturazione completa, 110 m²", en: "Full renovation, 110 m²" },
  lavori: { realizzato: 40, previsto: 45, prossima: { it: "Impianto idraulico e massetti", en: "Plumbing and screeds" }, prossimaData: "2027-01-22" },
  consegna: { peggiore: "2027-07-15", target: "2027-05-15" },
  fasi: [
    { nome: { it: "Progetto e preventivi", en: "Design and quotes" }, stato: "fatta", data: "2026-07-30" },
    { nome: { it: "Pratiche", en: "Permits" }, stato: "fatta", data: "2026-09-12" },
    { nome: { it: "Demolizioni", en: "Demolition" }, stato: "fatta", data: "2026-10-24" },
    { nome: { it: "Impianti", en: "Systems" }, stato: "inCorso" },
    { nome: { it: "Finiture", en: "Finishes" }, stato: "daFare" },
    { nome: { it: "Consegna", en: "Handover" }, stato: "daFare" },
  ],
  budget: { preventivo: 68000, varianti: 1800, pagato: 22200 },
  sal: [
    { n: 1, periodo: { it: "Settembre 2026", en: "September 2026" }, impresa: "Edilizia Esempio srl", importo: 12400, stato: "pagato", data: "2026-10-05" },
    { n: 2, periodo: { it: "Ottobre 2026", en: "October 2026" }, impresa: "Edilizia Esempio srl", importo: 9800, stato: "pagato", data: "2026-11-06" },
    { n: 3, periodo: { it: "Novembre 2026", en: "November 2026" }, impresa: "Edilizia Esempio srl", importo: 11200, stato: "daApprovare", data: "2026-12-04" },
  ],
  pagamenti: [
    { data: "2026-11-06", impresa: "Edilizia Esempio srl", causale: { it: "SAL 2", en: "Progress payment 2" }, importo: 9800, stato: "pagato" },
    { data: "2026-10-05", impresa: "Edilizia Esempio srl", causale: { it: "SAL 1", en: "Progress payment 1" }, importo: 12400, stato: "pagato" },
    { data: "2026-12-20", impresa: "Edilizia Esempio srl", causale: { it: "SAL 3, dopo la tua approvazione", en: "Progress payment 3, after your approval" }, importo: 11200, stato: "daPagare" },
    { data: "2027-01-15", impresa: "Impianti di Prova snc", causale: { it: "Acconto impianti", en: "Systems deposit" }, importo: 4500, stato: "daPagare" },
  ],
  documenti: [
    { nome: { it: "Contratto di consulenza con Ragoni Renovation", en: "Consulting contract with Ragoni Renovation" }, data: "2026-06-20", kb: 320 },
    { nome: { it: "Computo metrico", en: "Bill of quantities" }, data: "2026-07-18", kb: 880 },
    { nome: { it: "Preventivi a confronto", en: "Quotes compared" }, data: "2026-07-28", kb: 640 },
    { nome: { it: "Contratto con Edilizia Esempio srl", en: "Contract with Edilizia Esempio srl" }, data: "2026-08-02", kb: 410 },
    { nome: { it: "CILA presentata al Comune", en: "Building notice filed with the council" }, data: "2026-09-12", kb: 1520 },
    { nome: { it: "Verbale del SAL 3, da approvare", en: "Progress report 3, awaiting approval" }, data: "2026-12-04", kb: 230 },
  ],
  aggiornamenti: [
    { data: "2026-12-04", testo: { it: "Pronto il SAL 3: 11.200 €. Lo abbiamo controllato con il direttore dei lavori; ora serve la tua approvazione.", en: "Progress report 3 is ready: €11,200. We checked it with the works director; it now needs your approval." } },
    { data: "2026-11-27", testo: { it: "Tracce degli impianti finite. Il bagno è in ritardo di una settimana per una tubazione da spostare.", en: "Channels for the systems finished. The bathroom is a week late because a pipe has to be moved." } },
  ],
};

/** Codici di recupero mostrati una sola volta, al primo accesso. Finti. */
export const codiciRecupero = ["4F7K-92QX", "M3TR-8C1D", "Q9VB-27HL", "Z2NP-6W4E", "K8YD-31RJ", "B5HX-70SM", "T1GC-49UF", "W6LQ-85AN", "E4JZ-13PV", "R7DM-62KT"];
