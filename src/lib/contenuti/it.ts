// Tutti i testi italiani del sito stanno qui, così si correggono senza toccare la grafica.
// La versione inglese è in en.ts e ha la stessa forma (la controlla il compilatore).
//
// Regole (brief di Luca, dicembre 2026):
// - niente numeri, recensioni o clienti inventati: ciò che manca resta tra [PARENTESI QUADRE];
// - nessun rendimento promesso e nessuna cifra di ritorno negli investimenti;
// - nelle ristrutturazioni il ruolo è di consulente: imprese e direttore dei lavori
//   lavorano per il cliente;
// - gli immobili in vendita sono secondari: prima la struttura e i servizi;
// - si dice la verità anche quando è scomoda («Oggi non abbiamo immobili sul mercato»).
//
// DA VALIDARE CON L'AVVOCATO prima della pubblicazione:
// - «Casa chiavi in mano»: cercare immobili per conto di un cliente dietro compenso può
//   rientrare nella mediazione (L. 39/1989), che richiede l'iscrizione;
// - «chiavi in mano» fa pensare a un risultato garantito: va allineato al contratto vero.

export const it = {
  meta: {
    descrizione:
      "Ragoni Group, a Cagliari: ricerca della casa, verifiche, ristrutturazione e pratiche con una sola struttura. Assistenza alle aste giudiziarie e agli investimenti immobiliari in Sardegna.",
  },

  menu: {
    servizi: "Servizi",
    immobili: "Immobili",
    progetti: "Progetti",
    chiSiamo: "Chi siamo",
    journal: "Journal",
    contatti: "Contatti",
    inVendita: "In vendita",
    inAffitto: "In affitto",
    vendiANoi: "Vendi a noi",
    parlaConNoi: "Parla con noi",
    apri: "Menu",
    chiudi: "Chiudi",
    principale: "Sezioni principali",
    lingua: "Lingua",
    altraLingua: "English",
    saltaAlContenuto: "Vai al contenuto",
  },

  /** I quattro servizi: menu, home e pagine. L'ordine è quello di SERVIZI in percorsi.ts. */
  servizi: {
    casa: {
      nome: "Casa chiavi in mano",
      riga: "Cerchiamo l’immobile, lo verifichiamo, lo ristrutturiamo e lo consegniamo.",
    },
    ristrutturazioni: {
      nome: "Ristrutturazioni",
      riga: "Hai già comprato casa e gestiamo i lavori per tuo conto.",
    },
    aste: {
      nome: "Aste giudiziarie",
      riga: "Ti seguiamo dalla scelta del lotto al decreto di trasferimento.",
    },
    investimenti: {
      nome: "Investimenti",
      riga: "Ti affianchiamo dalla ricerca dell’immobile all’uscita.",
    },
  },

  home: {
    titoloPagina: "Ragoni Group, immobiliare a Cagliari",
    titolo: ["Dalla ricerca della casa", "alla consegna delle chiavi,", "una sola struttura."],
    testo:
      "Ragoni Group trova l’immobile, verifica carte e numeri, gestisce cantiere e pratiche, e ti segue anche dopo la consegna. A Cagliari e in Sardegna.",
    azione: "Fatti richiamare",
    vediServizi: "Vedi i servizi",
    richiamata: "Ti richiamiamo noi",
    metodo: {
      titolo: "Tu decidi. Di ricerca, carte, cantiere e pratiche ci occupiamo noi.",
      testo:
        "Hai un riferimento solo, dalla prima telefonata alla consegna. I costi li vedi prima di partire e ogni spesa la approvi tu.",
      passi: [
        { nome: "Ricerca", testo: "Ti portiamo solo gli immobili che reggono ai numeri." },
        { nome: "Verifiche", testo: "Documenti, conformità e impianti, prima di firmare." },
        { nome: "Acquisto", testo: "Proposta, preliminare e rogito, con il notaio che scegli." },
        { nome: "Cantiere", testo: "Progetto, preventivi e imprese: seguiamo tempi e costi." },
        { nome: "Consegna", testo: "Chiavi, documenti in ordine e assistenza anche dopo." },
      ],
    },
    galleria: {
      etichetta: "Immagini",
      precedente: "Immagine precedente",
      successiva: "Immagine successiva",
      segnaposto: "[Render o fotografia, senza didascalia]",
      render: "Render",
      conteggio: "Immagine {n} di {totale}",
    },
    immobili: {
      nessuno: "Oggi non abbiamo immobili sul mercato.",
      lista: "Iscriviti alla lista",
      listaTitolo: "I prossimi arrivano prima in lista.",
      alcuni: "Immobili sul mercato",
      tutti: "Vedi tutti gli immobili",
    },
    vendi: {
      titolo: "Hai un immobile da vendere?",
      testo:
        "Compriamo immobili da ristrutturare o da frazionare, a Cagliari e in Sardegna. Ti rispondiamo sempre, anche quando la risposta è no.",
      link: "Vendi a noi",
    },
    chiusura: {
      titolo: "Una casa da cercare, da ristrutturare o da vendere?",
    },
  },

  paginaServizio: {
    passi: "Come funziona",
    ruoli: "Chi fa cosa",
    facciamo: "Cosa facciamo noi",
    nonFacciamo: "Cosa resta a te",
    prezzi: "Prezzi",
    richiamata: "Vuoi parlarne? Ti richiamiamo noi.",
  },

  casa: {
    titoloPagina: "Casa chiavi in mano",
    descrizione:
      "Cerchiamo la casa, verifichiamo documenti e numeri, seguiamo acquisto, progetto e cantiere fino alla consegna. A Cagliari e in Sardegna.",
    titolo: "Casa chiavi in mano",
    intro:
      "Cerchi casa e non vuoi occuparti di ricerca, verifiche, cantiere e pratiche. Lo fa la nostra struttura, dall’inizio alla fine, e tu ricevi la casa finita.",
    passi: [
      { nome: "Richiesta", testo: "Zona, metratura, budget complessivo e tempi. Ti diciamo subito se la richiesta sta in piedi." },
      { nome: "Ricerca", testo: "Selezioniamo gli immobili e ti portiamo solo quelli che reggono ai numeri." },
      { nome: "Verifiche", testo: "Documenti, conformità urbanistica e catastale, stato degli impianti, stima dei lavori e del costo finale." },
      { nome: "Acquisto", testo: "Ti seguiamo su proposta, preliminare e rogito, insieme al notaio che scegli." },
      { nome: "Progetto e cantiere", testo: "Definiamo il progetto con te, raccogliamo i preventivi e seguiamo imprese, tempi e costi." },
      { nome: "Consegna", testo: "Chiavi, documenti in ordine e assistenza anche dopo." },
    ],
    facciamo: [
      "Ricerca e selezione degli immobili",
      "Verifiche tecniche e documentali prima dell’acquisto",
      "Coordinamento di progetto, imprese e cantiere",
      "Pratiche e documenti fino alla consegna",
    ],
    nonFacciamo: [
      "La casa la compri tu, a tuo nome",
      "Scegli tu il notaio e approvi ogni spesa",
      "Imprese e direttore dei lavori rispondono a te",
    ],
    prezzi: [{ voce: "Casa chiavi in mano", prezzo: "[PREZZO]", nota: "" }],
    nota: "",
  },

  ristrutturazioni: {
    titoloPagina: "Gestione delle ristrutturazioni",
    descrizione:
      "Hai comprato casa a Cagliari o in Sardegna e devi ristrutturarla: gestiamo i lavori per tuo conto, dai preventivi alla consegna. Listino chiaro.",
    titolo: "Ristrutturazioni",
    intro:
      "Hai comprato casa e devi ristrutturarla. Gestiamo i lavori per tuo conto, dai preventivi alla consegna: tu decidi, noi coordiniamo.",
    passi: [
      { nome: "Call gratuita", testo: "Venti minuti per capire immobile, obiettivi e budget." },
      { nome: "Advisory preliminare", testo: "Un primo parere su cosa conviene fare, in che ordine e con quale budget di massima." },
      { nome: "Preventivi e computo", testo: "Computo metrico e preventivi confrontabili tra più imprese. Se prosegui con noi, il costo viene scalato." },
      { nome: "Project management", testo: "Coordiniamo imprese e direttore dei lavori, controlliamo avanzamento, costi e varianti fino alla consegna." },
    ],
    facciamo: [
      "Selezione e confronto delle imprese",
      "Controllo di tempi, costi e varianti",
      "Un riferimento unico per tutto il cantiere",
    ],
    nonFacciamo: [
      "Le imprese le incarichi tu e lavorano per te",
      "Anche il direttore dei lavori è un tuo professionista",
      "Ogni spesa la approvi tu, prima",
    ],
    prezzi: [
      { voce: "Call di 20 minuti", prezzo: "Gratuita", nota: "" },
      { voce: "Advisory preliminare", prezzo: "350 € + IVA", nota: "" },
      { voce: "Preventivi e computo", prezzo: "750 € + IVA", nota: "Scalati se si prosegue" },
      { voce: "Project management", prezzo: "10% dei lavori", nota: "Minimo 9.000 € + IVA" },
    ],
    nota: "Lavoriamo come consulenti: non siamo l’impresa che esegue i lavori.",
  },

  aste: {
    titoloPagina: "Assistenza alle aste giudiziarie",
    descrizione:
      "Assistenza a chi vuole comprare casa all’asta giudiziaria in Sardegna: scelta del lotto, perizia, sopralluogo, prezzo massimo, offerta telematica e dopo l’aggiudicazione.",
    titolo: "Aste giudiziarie",
    intro:
      "Comprare all’asta può convenire, se sai che cosa stai comprando. Ti seguiamo dalla scelta del lotto fino a dopo l’aggiudicazione.",
    passi: [
      { nome: "Ricerca del lotto", testo: "Cerchiamo tra le vendite in corso i lotti che corrispondono a zona, tipo di immobile e budget." },
      { nome: "Perizia e avviso di vendita", testo: "Li leggiamo con te: stato di occupazione, difformità, vincoli, spese che restano a chi compra." },
      { nome: "Sopralluogo", testo: "Quando è possibile visitiamo l’immobile, per confrontare la perizia con lo stato reale." },
      { nome: "Stima dei lavori e del valore finale", testo: "Quanto costa sistemarlo e quanto può valere dopo." },
      { nome: "Prezzo massimo da offrire", testo: "Il prezzo oltre il quale l’acquisto non conviene più. Si decide prima, non durante la gara." },
      { nome: "Offerta telematica", testo: "Ti affianchiamo nella preparazione e nell’invio dell’offerta, che resta a tuo nome." },
      { nome: "Dopo l’aggiudicazione", testo: "Saldo del prezzo, decreto di trasferimento, liberazione dell’immobile e avvio dei lavori." },
    ],
    facciamo: [
      "Analisi tecnica ed economica del lotto",
      "Affiancamento in ogni passaggio della procedura",
      "Gestione dei lavori dopo l’acquisto, se la vuoi",
    ],
    nonFacciamo: [
      "L’offerta la presenti tu, a tuo nome",
      "Il prezzo massimo lo decidi tu",
      "Per le questioni legali lavoriamo con il tuo avvocato",
    ],
    prezzi: [
      { voce: "Analisi di un lotto", prezzo: "[PREZZO]", nota: "" },
      { voce: "Affiancamento fino all’aggiudicazione", prezzo: "[PREZZO]", nota: "" },
      { voce: "Dopo l’aggiudicazione", prezzo: "[PREZZO]", nota: "" },
    ],
    nota: "Non siamo uno studio legale e non garantiamo l’aggiudicazione.",
  },

  investimenti: {
    titoloPagina: "Affiancamento negli investimenti immobiliari",
    descrizione:
      "Affianchiamo chi investe in immobili a Cagliari e in Sardegna, dalla ricerca all’uscita. I conti si fanno prima. Nessun rendimento promesso.",
    titolo: "Investimenti",
    intro:
      "Affianchiamo chi investe in immobili, dalla ricerca dell’operazione fino all’uscita. I conti si fanno prima, compresi gli scenari in cui va peggio del previsto.",
    passi: [
      { nome: "Obiettivo", testo: "Capitale disponibile, tempi e rischio che sei disposto a correre. Se l’obiettivo non è realistico, lo diciamo." },
      { nome: "Ricerca", testo: "Cerchiamo le operazioni sul mercato libero e alle aste giudiziarie." },
      { nome: "Analisi", testo: "Costi di acquisto, lavori, imposte, tempi e prezzo di uscita, in più scenari." },
      { nome: "Acquisto", testo: "Ti seguiamo su trattativa, verifiche e atto." },
      { nome: "Lavori", testo: "Seguiamo il cantiere come facciamo sugli immobili nostri." },
      { nome: "Uscita", testo: "Vendita o affitto, secondo il piano deciso all’inizio." },
    ],
    facciamo: [
      "Ricerca e analisi delle operazioni",
      "Gestione di lavori e pratiche",
      "Affiancamento nella vendita o nell’affitto",
    ],
    nonFacciamo: [
      "Le decisioni restano tue, a ogni passaggio",
      "Il rischio dell’operazione resta di chi investe",
    ],
    prezzi: [{ voce: "Affiancamento su un’operazione", prezzo: "[PREZZO]", nota: "" }],
    nota: "Non promettiamo rendimenti e non pubblichiamo cifre di ritorno. Ogni operazione immobiliare comporta rischi: tempi più lunghi, costi più alti, prezzi di vendita più bassi del previsto.",
  },

  immobili: {
    titoloPagina: "Immobili in vendita e in affitto",
    descrizione:
      "Gli immobili di proprietà di Ragoni Group in vendita e in affitto a Cagliari e in Sardegna. Iscriviti alla lista per saperlo per primo.",
    titolo: "Immobili",
    intro: "Gli immobili di nostra proprietà, in vendita e in affitto.",
    vuoto: {
      titolo: "Oggi non abbiamo immobili sul mercato.",
      testo: "Quando ne mettiamo uno in vendita o in affitto, chi è in lista lo sa per primo.",
      vendi: "Hai un immobile da vendere? Valutiamo l’acquisto diretto.",
    },
    lista: { titolo: "Iscriviti alla lista" },
    filtri: {
      titolo: "Filtra gli immobili",
      contratto: "Contratto",
      tutti: "Tutti",
      vendita: "In vendita",
      affitto: "In affitto",
      citta: "Città",
      tutteLeCitta: "Tutte",
      tipo: "Tipo",
      tuttiITipi: "Tutti",
      mqMin: "Metri quadri, da",
      prezzoMax: "Prezzo, fino a",
      azzera: "Azzera i filtri",
      risultati: "{n} immobili",
      unRisultato: "1 immobile",
      nessunRisultato: "Nessun immobile con questi filtri.",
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
      alMese: "al mese",
      suRichiesta: "Prezzo su richiesta",
      mq: "Superficie",
      locali: "Locali",
      bagni: "Bagni",
      piano: "Piano",
      classe: "Classe energetica",
      zona: "Zona",
      stato: "Stato",
      tipo: "Tipo",
      informazioni: "Chiedi informazioni su questo immobile",
      tornaAllElenco: "Tutti gli immobili",
      soloItaliano: "",
      fotoSegnaposto: "[Fotografia dell’immobile]",
    },
    esempio: "Esempio, visibile solo in locale",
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
      "Ragoni Group è una società immobiliare con base a Cagliari: compra, ristruttura, fraziona, vende e affitta immobili propri e segue chi vuole fare lo stesso.",
    titolo: "Chi siamo",
    paragrafi: [
      "Ragoni Group è una società immobiliare con base a Cagliari. Compriamo, ristrutturiamo, frazioniamo, vendiamo e affittiamo immobili di nostra proprietà.",
      "Lo stesso metodo lo mettiamo a disposizione di chi cerca casa, di chi deve ristrutturare, di chi vuole comprare all’asta e di chi investe.",
      "[TESTO SUL FONDATORE: chi è, da quanto lavora nell’immobiliare, che cosa ha fatto finora]",
    ],
    metodo: {
      titolo: "Come lavoriamo",
      punti: [
        { nome: "I conti si fanno prima", testo: "Costi, tempi e rischi sul tavolo prima di firmare qualsiasi cosa." },
        { nome: "Diciamo anche di no", testo: "Se un immobile o un’operazione non regge, lo diciamo." },
        { nome: "Le carte contano quanto i muri", testo: "Documenti, conformità e pratiche seguiti con la stessa cura del cantiere." },
      ],
    },
  },

  journal: {
    titoloPagina: "Journal",
    descrizione: "Appunti di Ragoni Group su aste, ristrutturazioni e mercato immobiliare in Sardegna.",
    titolo: "Journal",
    intro: "Appunti su aste, ristrutturazioni e mercato immobiliare in Sardegna.",
    vuoto: { titolo: "I primi articoli sono in scrittura.", testo: "" },
    bozza: "Bozza, visibile solo in locale",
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
      casa: "Casa chiavi in mano",
      ristrutturazioni: "Ristrutturazione",
      aste: "Asta giudiziaria",
      investimenti: "Investimento",
      immobili: "Un immobile in vendita o in affitto",
      vendi: "Vendere un immobile",
      altro: "Altro",
    },
    scegli: "Scegli",
    indirizzo: "Indirizzo dell’immobile",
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
    navigazione: "Altre pagine",
    privacy: "Privacy",
    cookie: "Cookie",
    partitaIva: "P.IVA",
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
            "Il titolare del trattamento è [RAGIONE SOCIALE], con sede in [INDIRIZZO SEDE], Cagliari, P.IVA [P.IVA]. Per ogni richiesta sui tuoi dati: [EMAIL].",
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
            "Per scriverti quando un immobile arriva sul mercato, solo se ti sei iscritto alla lista e hai dato il consenso (art. 6.1.a). Puoi revocarlo in ogni momento scrivendo a [EMAIL].",
          ],
        },
        {
          titolo: "Per quanto tempo",
          testo: ["Le richieste: [PERIODO DI CONSERVAZIONE]. L’iscrizione alla lista: finché non la revochi."],
        },
        {
          titolo: "Chi li riceve",
          testo: [
            "I fornitori che ci servono per far funzionare il sito e l’archivio delle richieste: [ELENCO FORNITORI E PAESI, ad esempio hosting e database]. Non vendiamo i dati e non li usiamo per pubblicità di terzi.",
          ],
        },
        {
          titolo: "I tuoi diritti",
          testo: [
            "Puoi chiedere di vedere, correggere o cancellare i tuoi dati, di limitarne l’uso o di riceverne una copia, scrivendo a [EMAIL]. Puoi anche rivolgerti al Garante per la protezione dei dati personali.",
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

  /**
   * Voce «Accedi» del menu e pagina «Area riservata». L'accesso vero sta nel gestionale:
   * l'indirizzo è AREA_RISERVATA_URL in config.ts. Qui nessun invito a investire e nessuna cifra.
   */
  areaRiservata: {
    voceMenu: "Accedi",
    titoloPagina: "Area riservata",
    descrizione:
      "L’area riservata di Ragoni Group: avanzamento dei lavori, documenti e rendiconti per i clienti di Ragoni Renovation e per chi ha già un’operazione con noi. Accesso su invito.",
    titolo: "Area riservata",
    intro: "Qui segui i lavori e le operazioni che hai con noi: a che punto sono, i documenti, i conti.",
    accedi: "Accedi",
    senzaAccesso: "Non hai un accesso?",
    scrivici: "Scrivici",
    perChi: {
      titolo: "Per chi è",
      voci: [
        "Clienti di Ragoni Renovation, per seguire il cantiere di casa",
        "Chi ha già un’operazione con noi, per seguirla fino alla chiusura",
      ],
    },
    cosaTrovi: {
      titolo: "Cosa trovi",
      voci: [
        { nome: "Avanzamento dei lavori", testo: "A che punto è il cantiere, con le fotografie e la prossima tappa." },
        { nome: "Documenti", testo: "Contratti, preventivi e pratiche, in un posto solo." },
        { nome: "Rendiconti", testo: "I conti delle tue operazioni: quanto hai versato e quanto è rientrato." },
      ],
    },
    invito: {
      titolo: "Come si entra",
      testo: "L’accesso è solo su invito: lo apriamo noi quando inizia il lavoro insieme. Da questa pagina non ci si può registrare.",
    },
  },
};

export type Contenuti = typeof it;
