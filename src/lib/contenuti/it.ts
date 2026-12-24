// Tutti i testi italiani del sito stanno qui, così si correggono senza toccare la grafica.
// La versione inglese è in en.ts e ha la stessa forma (la controlla il compilatore).
//
// Regole (brief di Luca, dicembre 2026):
// - il cuore del sito sono le case in vendita; i servizi vengono dopo;
// - niente numeri, recensioni o clienti inventati;
// - nessun rendimento promesso, nessuna tariffa e nessuna percentuale pubblicata;
// - si dice la verità anche quando è scomoda («Oggi non abbiamo case in vendita»).
//
// DA VALIDARE CON L'AVVOCATO prima della pubblicazione: cercare immobili per conto di un cliente
// dietro compenso («Aste», «Investimenti») può rientrare nella mediazione (L. 39/1989).

import { CONTATTI, SOCIETA } from "../config";

// Nelle pagine legali i dati arrivano da config.ts; finché mancano resta il segnaposto.
const legale = {
  societa: SOCIETA.ragioneSociale || "[RAGIONE SOCIALE]",
  sede: `${SOCIETA.indirizzo || "[INDIRIZZO SEDE]"}, ${SOCIETA.citta}`,
  partitaIva: SOCIETA.partitaIva || "[P.IVA]",
  email: CONTATTI.email || "[EMAIL]",
};

export const it = {
  meta: {
    descrizione:
      "Case ristrutturate in vendita e in affitto a Cagliari e nell’hinterland. Aste giudiziarie, analisi e investimenti immobiliari in Sardegna.",
    /** Testo alternativo dell'immagine che compare quando si manda il link del sito. */
    immagine: "Ragoni Group: case ristrutturate in vendita e in affitto a Cagliari",
    /** Il primo passo del percorso che Google mostra al posto dell'indirizzo. */
    home: "Home",
  },

  menu: {
    vendita: "In vendita",
    affitto: "In affitto",
    servizi: "Servizi",
    chiSiamo: "Chi siamo",
    contatti: "Contatti",
    apri: "Menu",
    chiudi: "Chiudi",
    principale: "Sezioni principali",
    lingua: "Lingua",
    altraLingua: "English",
    saltaAlContenuto: "Vai al contenuto",
  },

  home: {
    titoloPagina: "Ragoni Group, case ristrutturate in vendita a Cagliari",
    luogo: "Cagliari e hinterland",
    titolo: ["Compriamo case da rifare.", "Le vendiamo rifatte."],
    testo: "Bilocali e trilocali ristrutturati da noi, in vendita e in affitto.",
    vedi: "Vedi le case in vendita",
    vendiCasa: "Vendi a noi la tua casa",
    nota: "Le case sono nostre: risponde chi ha seguito il cantiere.",
    /** I due riquadri piccoli accanto alla fotografia di apertura. */
    frammenti: {
      pianta: "Da una casa grande, due case giuste",
      piantaVai: "Guarda la pianta",
      lista: "La prossima casa la sai per primo",
      listaVai: "Iscriviti alla lista",
    },
    vendita: "In vendita",
    affitto: "In affitto",
    tutteVendita: "Tutte le case in vendita",
    tutteAffitto: "Tutte le case in affitto",
    servizi: {
      titolo: "Quello che facciamo per le nostre case, lo facciamo anche per te.",
      testo: "Aste, conti e acquisto. In italiano o in inglese, anche se vivi all’estero.",
      tutti: "Tutti i servizi",
    },
    vendi: {
      titolo: "Hai una casa da rifare?",
      testo: "La compriamo noi, da ristrutturare o da dividere. Rispondiamo sempre, anche quando la risposta è no.",
      link: "Vendila a noi",
    },
    /** Le risposte ripetono solo quello che il sito dice già nelle altre pagine. */
    domande: {
      titolo: "Domande frequenti.",
      voci: [
        {
          domanda: "Le case sono vostre?",
          risposta:
            "Sì. Le compriamo, le ristrutturiamo e le rimettiamo in vendita o in affitto noi. Chi risponde alle domande è chi ha seguito il cantiere.",
        },
        {
          domanda: "Dove sono le case?",
          risposta:
            "A Cagliari e nell’hinterland. Se oggi non c’è quella giusta, entra in lista: quando mettiamo sul mercato una casa scriviamo prima a chi è in lista.",
        },
        {
          domanda: "Comprate anche la mia casa?",
          risposta:
            "Sì, se è da ristrutturare o da dividere. Mandaci indirizzo, stato e metri quadri: valutiamo l’acquisto diretto e rispondiamo sempre, anche quando la risposta è no.",
        },
        {
          domanda: "Mi seguite se compro all’asta?",
          risposta:
            "Sì. Scegliamo il lotto con te, leggiamo perizia e avviso, visitiamo l’immobile e fissiamo prima della gara la cifra da non superare. L’offerta la presenti tu, a tuo nome.",
        },
        {
          domanda: "Vivo all’estero: posso comprare in Sardegna con voi?",
          risposta:
            "Sì. Lavoriamo con clienti internazionali, in italiano e in inglese, e l’immobile resta intestato a te. Non promettiamo rendimenti.",
        },
      ],
    },
  },

  /** La pianta in home: un appartamento che diventa due, con i colori delle tavole di progetto. */
  pianta: {
    titolo: "Una casa troppo grande diventa due case giuste.",
    testo:
      "Nelle tavole di cantiere il giallo si demolisce e il rosso si costruisce. Così un appartamento difficile da vendere diventa un bilocale e un trilocale.",
    scelta: "Fase dei lavori",
    prima: "Prima",
    cantiere: "Cantiere",
    dopo: "Dopo",
    descrizione:
      "Pianta di un appartamento di 123 metri quadri diviso in un bilocale di 56 e un trilocale di 67, ognuno con il suo ingresso e il suo bagno.",
    intero: "Appartamento, 123 m²",
    unitaA: "Bilocale, 56 m²",
    unitaB: "Trilocale, 67 m²",
    demolito: "Si demolisce",
    costruito: "Si costruisce",
    nota: "Pianta illustrativa.",
  },

  richiamata: {
    titolo: "Lascia i tuoi dati, ti richiamiamo noi.",
    testo: "Per vedere una casa, per un’asta o per un investimento.",
  },

  servizi: {
    titoloPagina: "Aste giudiziarie, analisi e investimenti immobiliari",
    descrizione:
      "Assistenza alle aste giudiziarie, analisi di investimento e affiancamento negli acquisti immobiliari in Sardegna, anche per clienti internazionali.",
    titolo: "Servizi",
    intro: "Compriamo e ristrutturiamo case per noi. Con lo stesso metodo seguiamo chi compra all’asta e chi investe.",
    scopri: "Come funziona",
    voci: {
      aste: {
        nome: "Aste giudiziarie",
        riga: "Siamo specializzati nelle aste: scegliamo il lotto, leggiamo la perizia e ti seguiamo nella partecipazione.",
      },
      analisi: {
        nome: "Analisi di investimento",
        riga: "I conti su un immobile prima che tu lo compri: costi, lavori, tempi e prezzo di uscita.",
      },
      investimenti: {
        nome: "Investimenti",
        riga: "Ti seguiamo dalla ricerca dell’immobile alla vendita o all’affitto.",
      },
    },
  },

  /** Clienti internazionali e i tre obiettivi: in «Servizi» e in «Investimenti». */
  internazionali: {
    titolo: "Compri dall’estero?",
    testo:
      "Lavoriamo con clienti internazionali che investono in Sardegna. Parliamo italiano e inglese, e l’immobile resta intestato a te.",
    obiettivi: [
      { nome: "Per affittare", testo: "Una casa da mettere a reddito, con i conti fatti sui canoni reali della zona." },
      { nome: "Per viverci", testo: "La prima casa, verificata nelle carte e negli impianti prima della firma." },
      { nome: "Per rivendere", testo: "Una casa da ristrutturare, con il prezzo di uscita stimato prima di comprarla." },
    ],
  },

  paginaServizio: {
    passi: "Come funziona",
    facciamo: "Cosa facciamo noi",
    nonFacciamo: "Cosa resta a te",
    altri: "Gli altri servizi",
  },

  aste: {
    titoloPagina: "Assistenza alle aste giudiziarie",
    descrizione:
      "Compri casa all’asta giudiziaria in Sardegna? Ti seguiamo noi: scelta del lotto, perizia, sopralluogo, prezzo massimo, offerta e dopo l’aggiudicazione.",
    titolo: "Aste giudiziarie",
    intro: "All’asta si compra bene se si sa che cosa si compra. Ti seguiamo dalla scelta del lotto alle chiavi.",
    passi: [
      { nome: "Scelta del lotto", testo: "Tra le vendite in corso cerchiamo quelle giuste per zona, tipo di casa e budget." },
      { nome: "Perizia e avviso", testo: "Li leggiamo per te: occupazione, difformità, vincoli, spese che restano a chi compra." },
      { nome: "Sopralluogo", testo: "Visitiamo l’immobile con il custode e confrontiamo la perizia con lo stato reale." },
      { nome: "Prezzo massimo", testo: "Stimiamo lavori e valore finale, e fissiamo prima della gara la cifra da non superare." },
      { nome: "Partecipazione", testo: "Prepariamo con te l’offerta telematica, che resta a tuo nome, e seguiamo la gara." },
      { nome: "Dopo l’aggiudicazione", testo: "Saldo, decreto di trasferimento, liberazione e, se vuoi, i lavori." },
    ],
    facciamo: [
      "Analisi tecnica ed economica del lotto",
      "Affiancamento in ogni passaggio della procedura",
      "Coordinamento dei lavori dopo l’acquisto, se lo vuoi",
    ],
    nonFacciamo: [
      "L’offerta la presenti tu, a tuo nome",
      "Il prezzo massimo lo decidi tu",
      "Per le questioni legali c’è il tuo avvocato",
    ],
    nota: "Non siamo uno studio legale e non garantiamo l’aggiudicazione.",
  },

  analisi: {
    titoloPagina: "Analisi di investimento immobiliare",
    descrizione:
      "Hai trovato un immobile a Cagliari o in Sardegna? Facciamo i conti prima che tu firmi: mercato, lavori, rischi, tempi e prezzo massimo di acquisto.",
    titolo: "Analisi di investimento",
    intro: "Hai trovato un immobile e vuoi sapere se regge. Facciamo i conti prima che tu firmi, anche quelli scomodi.",
    passi: [
      { nome: "L’immobile", testo: "Ci mandi l’annuncio, la perizia o l’indirizzo. Se si può, lo andiamo a vedere." },
      { nome: "Il mercato", testo: "A quanto si vendono e si affittano davvero case simili nella stessa zona." },
      { nome: "I lavori", testo: "Quanto costa sistemarlo, sui prezzi delle imprese locali." },
      { nome: "I rischi", testo: "Occupazione, difformità, vincoli, spese di condominio: quello che può far saltare i conti." },
      { nome: "Il conto finale", testo: "Costo totale, tempi, prezzo di uscita o canone, e la cifra massima a cui ha senso comprare." },
    ],
    facciamo: [
      "Un’analisi scritta, con i numeri in chiaro",
      "Il prezzo massimo a cui conviene comprare",
      "Un parere netto: comprare, trattare o lasciare perdere",
    ],
    nonFacciamo: [
      "La decisione è tua",
      "Le verifiche urbanistiche le firma un tecnico abilitato",
      "Per imposte e contratti ci sono commercialista e notaio",
    ],
    nota: "Un’analisi riduce gli errori, non li elimina. Non promettiamo rendimenti.",
  },

  investimenti: {
    titoloPagina: "Investimenti immobiliari in Sardegna",
    descrizione:
      "Affianchiamo chi investe in immobili in Sardegna, anche dall’estero: ricerca, analisi, acquisto, lavori, vendita o affitto. Nessun rendimento promesso.",
    titolo: "Investimenti",
    intro: "Investi in un immobile in Sardegna e noi seguiamo l’operazione, dalla ricerca alla vendita o all’affitto.",
    passi: [
      { nome: "Obiettivo", testo: "Capitale, tempi e rischio che sei disposto a correre. Se non è realistico, lo diciamo." },
      { nome: "Ricerca", testo: "Guardiamo sia il mercato libero sia le aste giudiziarie." },
      { nome: "Analisi", testo: "Acquisto, lavori, imposte, tempi e prezzo di uscita, anche nel caso in cui va peggio." },
      { nome: "Acquisto", testo: "Ti seguiamo in trattativa, verifiche e atto." },
      { nome: "Lavori", testo: "Seguiamo il cantiere come facciamo sulle case nostre." },
      { nome: "Uscita", testo: "Vendita o affitto, secondo il piano deciso all’inizio." },
    ],
    facciamo: [
      "Ricerca e analisi delle operazioni",
      "Coordinamento di lavori e pratiche",
      "Affiancamento nella vendita o nell’affitto",
    ],
    nonFacciamo: [
      "L’immobile è intestato a te",
      "Le decisioni restano tue, a ogni passaggio",
      "Il rischio dell’operazione è di chi investe",
    ],
    nota: "Non promettiamo rendimenti. Ogni operazione immobiliare comporta rischi: tempi più lunghi, costi più alti, prezzi di vendita più bassi del previsto.",
  },

  immobili: {
    vendita: {
      titoloPagina: "Case ristrutturate in vendita a Cagliari",
      descrizione: "Le case ristrutturate da Ragoni Group in vendita a Cagliari e nell’hinterland: bilocali e trilocali, con foto, planimetrie e prezzi.",
      titolo: "In vendita",
      intro: "Le nostre case ristrutturate, a Cagliari e nell’hinterland.",
      vuoto: "Oggi non abbiamo case in vendita.",
    },
    affitto: {
      titoloPagina: "Case in affitto a Cagliari",
      descrizione: "Le case ristrutturate da Ragoni Group in affitto a Cagliari e nell’hinterland, con foto, planimetrie e canone mensile.",
      titolo: "In affitto",
      intro: "Case ristrutturate da noi, da affittare.",
      vuoto: "Oggi non abbiamo case in affitto.",
    },
    concluse: { vendita: "Già vendute", affitto: "Già affittate" },
    lista: {
      titolo: "La prossima la sai per primo.",
      testo: "Quando mettiamo sul mercato una casa scriviamo prima a chi è in lista.",
    },
    tipi: {
      appartamento: "Appartamento",
      casa: "Casa indipendente",
      villa: "Villa",
      locale_commerciale: "Locale commerciale",
      ufficio: "Ufficio",
      terreno: "Terreno",
      box: "Box",
    },
    stati: {
      disponibile: "Disponibile",
      in_trattativa: "In trattativa",
      venduto: "Venduto",
      affittato: "Affittato",
    },
    scheda: {
      vendita: "In vendita",
      affitto: "In affitto",
      da: "da {prezzo}",
      alMese: "al mese",
      suRichiesta: "Prezzo su richiesta",
      /** Titolo e descrizione per i motori di ricerca e per le anteprime dei link. {a} diventa «a» o «ad». */
      titoloPagina: {
        vendita: "{titolo} in vendita {a} {citta}",
        affitto: "{titolo} in affitto {a} {citta}",
        concluso: "{titolo}, {citta}",
      },
      descrizionePagina: "{luogo}: {prezzo}, {mq} m². {sintesi}",
      soluzioni: "Scegli la soluzione",
      caratteristiche: "Caratteristiche",
      mq: "Superficie",
      locali: "Locali",
      unLocale: "1 locale",
      nLocali: "{n} locali",
      bagni: "Bagni",
      piano: "Piano",
      classe: "Classe energetica",
      consegna: "Consegna",
      stato: "Stato",
      tipo: "Tipo",
      compreso: "Compreso nel prezzo",
      planimetria: "Planimetria",
      descrizione: "La casa",
      foto: "Fotografie della casa",
      ingrandisci: "Apri a tutto schermo: {foto}",
      fotoGrandi: "Fotografie a tutto schermo",
      precedente: "Fotografia precedente",
      successiva: "Fotografia successiva",
      chiudi: "Chiudi le fotografie",
      chiedi: "Chiedi informazioni",
      chiama: "Chiama",
      informazioni: "Vuoi vederla?",
      informazioniTesto: "Lascia un recapito: ti rispondiamo con la planimetria, i dettagli e i giorni per la visita.",
      messaggio: "Vorrei informazioni su «{titolo}».",
      messaggioSoluzione: "Vorrei informazioni su «{titolo}», soluzione «{soluzione}».",
      soloItaliano: "",
      render: "Render",
    },
    esempio: "Esempio",
  },

  progetti: {
    titoloPagina: "Progetti",
    descrizione:
      "I cantieri conclusi da Ragoni Group: prima e dopo, metri quadri, tempi e tipo di intervento.",
    titolo: "Progetti",
    intro: "I cantieri conclusi: prima e dopo, metri quadri, tempi e tipo di intervento.",
    vuoto: {
      titolo: "I primi progetti arrivano qui a cantiere chiuso.",
      testo: "Pubblichiamo solo lavori finiti, con le foto di prima e di dopo.",
    },
    interventi: {
      frazionamento: "Frazionamento",
      cambio_destinazione_uso: "Cambio di destinazione d’uso",
      ristrutturazione_completa: "Ristrutturazione completa",
      ristrutturazione_parziale: "Ristrutturazione parziale",
    },
    scheda: {
      prima: "Prima",
      dopo: "Dopo",
      intervento: "Intervento",
      mq: "Superficie",
      durata: "Durata del cantiere",
      mesi: "{n} mesi",
      unMese: "1 mese",
      anno: "Anno",
      unita: "Unità",
      unitaDaA: "da {prima} a {dopo}",
      tornaAllElenco: "Tutti i progetti",
      fotoPrima: "[Foto prima dei lavori]",
      fotoDopo: "[Foto dopo i lavori]",
    },
  },

  vendi: {
    titoloPagina: "Vendi a noi il tuo immobile",
    descrizione:
      "Ragoni Group valuta l’acquisto diretto di immobili a Cagliari e in Sardegna. Mandaci indirizzo, stato e metri quadri.",
    titolo: "Vendi a noi",
    intro:
      "Compriamo immobili da ristrutturare o da frazionare, a Cagliari e in Sardegna. Mandaci i dati: valutiamo l’acquisto diretto e ti rispondiamo, anche quando la risposta è no.",
    passi: [
      { nome: "Ci mandi i dati", testo: "Indirizzo, stato dell’immobile e metri quadri. Bastano questi." },
      { nome: "Ti richiamiamo", testo: "Per capire la situazione e fissare un sopralluogo." },
      { nome: "Sopralluogo", testo: "Vediamo l’immobile e i documenti che hai." },
      { nome: "Risposta", testo: "Una proposta scritta, oppure un no con il motivo." },
    ],
    modulo: "I dati dell’immobile",
  },

  chiSiamo: {
    titoloPagina: "Chi siamo",
    descrizione:
      "Ragoni Group compra case da rifare a Cagliari e nell’hinterland, le ristruttura e le rimette in vendita o in affitto.",
    titolo: "Chi siamo",
    paragrafi: [
      "Compriamo case da rifare a Cagliari e nell’hinterland. Le ristrutturiamo, quando serve le dividiamo, e le rimettiamo in vendita o in affitto.",
      "Le case che trovi su questo sito sono nostre: chi risponde alle domande è chi ha seguito il cantiere. Con lo stesso metodo seguiamo chi compra all’asta e chi investe in Sardegna.",
    ],
    /** Due righe su chi c’è dietro: chi è, da quanto lavora nell’immobiliare, che cosa ha fatto. Vuoto = non compare. */
    fondatore: "",
    metodo: {
      titolo: "Come lavoriamo",
      punti: [
        { nome: "I conti si fanno prima", testo: "Costi, tempi e rischi sul tavolo prima di firmare qualsiasi cosa." },
        { nome: "Le carte contano quanto i muri", testo: "Documenti, conformità e pratiche seguiti con la stessa cura del cantiere." },
        { nome: "Diciamo anche di no", testo: "Se una casa o un’operazione non regge, lo diciamo." },
      ],
    },
  },

  journal: {
    titoloPagina: "Journal",
    descrizione: "Appunti di Ragoni Group su aste, ristrutturazioni e mercato immobiliare in Sardegna.",
    titolo: "Journal",
    intro: "Appunti su aste, ristrutturazioni e mercato immobiliare in Sardegna.",
    vuoto: { titolo: "I primi articoli sono in scrittura.", testo: "" },
    bozza: "Bozza",
    bozzaNota: "Bozza da rivedere prima della pubblicazione.",
    tornaAllElenco: "Tutti gli articoli",
    pubblicatoIl: "Pubblicato il",
  },

  contatti: {
    titoloPagina: "Contatti",
    descrizione: "Contatta Ragoni Group a Cagliari: scrivici o lascia il numero, ti richiamiamo noi.",
    titolo: "Contatti",
    intro: "Scrivici o lascia il numero: ti richiamiamo noi.",
    recapiti: "Recapiti",
    email: "Email",
    telefono: "Telefono",
    sede: "Sede",
    modulo: "Scrivici",
  },

  moduli: {
    nome: "Nome",
    telefono: "Telefono",
    email: "Email",
    messaggio: "Messaggio",
    facoltativo: "facoltativo",
    interesse: "Mi interessa",
    interessi: {
      immobili: "Una casa in vendita o in affitto",
      aste: "Un’asta giudiziaria",
      analisi: "Un’analisi di investimento",
      investimenti: "Un investimento",
      vendi: "Vendere un immobile",
      altro: "Altro",
    },
    scegli: "Scegli",
    indirizzo: "Indirizzo e comune dell’immobile",
    statoImmobile: "Stato dell’immobile",
    statiImmobile: {
      da_ristrutturare: "Da ristrutturare",
      abitabile: "Abitabile",
      ristrutturato: "Ristrutturato",
      altro: "Altro",
    },
    mq: "Metri quadri",
    listaInteresse: "Cerco",
    listaInteressi: { entrambi: "Vendita e affitto", vendita: "Solo vendita", affitto: "Solo affitto" },
    consensoLista: "Voglio ricevere per email gli immobili di Ragoni Group quando arrivano sul mercato.",
    informativa: "Usiamo questi dati solo per risponderti.",
    informativaLista: "Usiamo la tua email solo per scriverti quando arriva una casa.",
    informativaLink: "Informativa privacy",
    invia: {
      richiamata: "Richiamami",
      contatto: "Invia il messaggio",
      vendita: "Manda i dati",
      lista: "Iscrivimi alla lista",
    },
    invio: "Invio in corso",
    ok: {
      richiamata: "Richiesta ricevuta. Ti richiamiamo noi.",
      contatto: "Messaggio ricevuto. Ti rispondiamo noi.",
      vendita: "Dati ricevuti. Ti richiamiamo per fissare un sopralluogo.",
      lista: "Sei in lista. Ti scriviamo quando arriva un immobile.",
    },
    errori: {
      generico: "Non siamo riusciti a inviare la richiesta. Riprova tra poco.",
      troppe: "Troppe richieste in poco tempo. Riprova tra qualche minuto.",
      nome: "Scrivi il tuo nome.",
      telefono: "Scrivi un numero di telefono valido.",
      email: "Scrivi un indirizzo email valido.",
      recapito: "Lascia un’email o un numero di telefono.",
      indirizzo: "Scrivi l’indirizzo dell’immobile.",
      mq: "Scrivi i metri quadri, anche indicativi.",
      messaggio: "Scrivi il messaggio.",
      consenso: "Per iscriverti serve il consenso.",
    },
  },

  grazie: {
    titoloPagina: "Richiesta ricevuta",
    titolo: "Richiesta ricevuta.",
    testo: "Ti ricontattiamo noi.",
    home: "Torna alla home",
  },

  nonTrovata: {
    titoloPagina: "Pagina non trovata",
    titolo: "Questa pagina non esiste.",
    testo: "L’indirizzo è sbagliato oppure la pagina è stata spostata.",
    home: "Torna alla home",
  },

  piede: {
    riga: "Case ristrutturate in vendita e in affitto, a Cagliari e nell’hinterland.",
    case: "Case",
    luogo: "Cagliari, Sardegna",
    navigazione: "Pagine del sito",
    vendi: "Vendi a noi",
    progetti: "Progetti",
    journal: "Journal",
    privacy: "Privacy",
    cookie: "Cookie",
    partitaIva: "P.IVA",
  },

  /** L’accesso di servizio, fuori dal menu: /founder. */
  founder: {
    titoloPagina: "Accesso",
    titolo: "Accesso riservato",
    testo: "Il gestionale non è ancora online. Quando lo sarà, da qui si entra direttamente.",
    entra: "Entra nel gestionale",
    home: "Torna al sito",
  },

  legali: {
    bozza: "Bozza in revisione legale",
    aggiornata: "Versione",
    privacy: {
      titoloPagina: "Informativa privacy",
      titolo: "Informativa privacy",
      sezioni: [
        {
          titolo: "Chi tratta i dati",
          testo: [
            `Il titolare del trattamento è ${legale.societa}, con sede in ${legale.sede}, P.IVA ${legale.partitaIva}. Per ogni richiesta sui tuoi dati: ${legale.email}.`,
          ],
        },
        {
          titolo: "Quali dati raccogliamo",
          testo: [
            "Solo quelli che scrivi nei moduli del sito: nome, telefono, email, messaggio e, nel modulo «Vendi a noi», indirizzo, stato e metri quadri dell’immobile.",
            "Insieme alla richiesta salviamo la pagina da cui è partita, la lingua, la data e un’impronta non reversibile dell’indirizzo IP, che serve solo a bloccare gli invii automatici.",
          ],
        },
        {
          titolo: "Perché li usiamo",
          testo: [
            "Per risponderti e dare seguito alla tua richiesta (misure precontrattuali, art. 6.1.b del GDPR).",
            `Per scriverti quando un immobile arriva sul mercato, solo se ti sei iscritto alla lista e hai dato il consenso (art. 6.1.a). Puoi revocarlo in ogni momento scrivendo a ${legale.email}.`,
          ],
        },
        {
          titolo: "Per quanto tempo",
          testo: ["Le richieste: 24 mesi dall’ultimo contatto, salvo che ne nasca un incarico. L’iscrizione alla lista: finché non la revochi."],
        },
        {
          titolo: "Chi li riceve",
          testo: [
            "I fornitori che ci servono per far funzionare il sito e l’archivio delle richieste: Vercel (pubblicazione del sito, server a Francoforte) e Supabase (archivio delle richieste, server nell’Unione Europea). Non vendiamo i dati e non li usiamo per pubblicità di terzi.",
          ],
        },
        {
          titolo: "I tuoi diritti",
          testo: [
            `Puoi chiedere di vedere, correggere o cancellare i tuoi dati, di limitarne l’uso o di riceverne una copia, scrivendo a ${legale.email}. Puoi anche rivolgerti al Garante per la protezione dei dati personali.`,
          ],
        },
      ],
    },
    cookie: {
      titoloPagina: "Cookie",
      titolo: "Cookie",
      sezioni: [
        {
          titolo: "Che cosa usa questo sito",
          testo: [
            "Il sito non usa cookie di profilazione né strumenti di analisi, e non salva nulla nel tuo browser. Per questo non compare nessun banner.",
            "I caratteri tipografici sono serviti dal sito stesso, senza chiamate a servizi esterni.",
          ],
        },
        {
          titolo: "Se cambia qualcosa",
          testo: ["Se in futuro aggiungeremo strumenti che usano cookie, questa pagina verrà aggiornata e ti chiederemo il consenso prima."],
        },
      ],
    },
  },
};

export type Contenuti = typeof it;
