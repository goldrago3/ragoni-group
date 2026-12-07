// English copy. Same shape as it.ts: the compiler checks that nothing is missing.
// Same rules as the Italian file: no invented numbers, reviews or clients; anything
// missing stays in [SQUARE BRACKETS]; no promised returns.

import type { Contenuti } from "./it";

export const en: Contenuti = {
  meta: {
    descrizione:
      "Ragoni Group, Cagliari: home search, checks, renovation and paperwork handled by one team. Support for court auctions and property investment in Sardinia.",
  },

  menu: {
    servizi: "Services",
    immobili: "Properties",
    progetti: "Projects",
    chiSiamo: "About",
    journal: "Journal",
    contatti: "Contact",
    inVendita: "For sale",
    inAffitto: "To rent",
    vendiANoi: "Sell to us",
    parlaConNoi: "Talk to us",
    apri: "Menu",
    chiudi: "Close",
    principale: "Main sections",
    lingua: "Language",
    altraLingua: "Italiano",
    saltaAlContenuto: "Skip to content",
  },

  servizi: {
    casa: {
      nome: "Turnkey home",
      riga: "We find the property, check it, renovate it and hand it over.",
    },
    ristrutturazioni: {
      nome: "Renovations",
      riga: "You have already bought and we manage the works on your behalf.",
    },
    aste: {
      nome: "Court auctions",
      riga: "We follow you from choosing the lot to the transfer decree.",
    },
    investimenti: {
      nome: "Investments",
      riga: "We work alongside you from finding the property to the exit.",
    },
  },

  home: {
    titoloPagina: "Ragoni Group, real estate in Cagliari",
    titolo: ["From finding the home", "to handing over the keys,", "one team."],
    testo:
      "Ragoni Group finds the property, checks the paperwork and the numbers, manages the building works and the permits, and stays with you after handover. In Cagliari and across Sardinia.",
    azione: "Request a call back",
    vediServizi: "See the services",
    richiamata: "We call you back",
    metodo: {
      titolo: "You decide. We handle the search, the paperwork, the building works and the permits.",
      testo:
        "You have one point of contact, from the first call to handover. You see the costs before we start and you approve every expense.",
      passi: [
        { nome: "Search", testo: "We bring you only the properties where the numbers hold." },
        { nome: "Checks", testo: "Documents, compliance and systems, before you sign." },
        { nome: "Purchase", testo: "Offer, preliminary contract and deed, with the notary you choose." },
        { nome: "Building works", testo: "Design, quotes and contractors: we follow time and cost." },
        { nome: "Handover", testo: "Keys, documents in order and support afterwards." },
      ],
    },
    galleria: {
      etichetta: "Images",
      precedente: "Previous image",
      successiva: "Next image",
      segnaposto: "[Render or photograph, no caption]",
      render: "Render",
      conteggio: "Image {n} of {totale}",
    },
    immobili: {
      nessuno: "We have no properties on the market today.",
      lista: "Join the list",
      listaTitolo: "The next ones reach the list first.",
      alcuni: "Properties on the market",
      tutti: "See all properties",
    },
    vendi: {
      titolo: "Do you have a property to sell?",
      testo:
        "We buy properties to renovate or to split, in Cagliari and across Sardinia. We always reply, even when the answer is no.",
      link: "Sell to us",
    },
    chiusura: {
      titolo: "A home to find, to renovate or to sell?",
    },
  },

  paginaServizio: {
    passi: "How it works",
    ruoli: "Who does what",
    facciamo: "What we do",
    nonFacciamo: "What stays with you",
    prezzi: "Prices",
    richiamata: "Want to talk it through? We call you back.",
  },

  casa: {
    titoloPagina: "Turnkey home",
    descrizione:
      "We search for the home, check documents and numbers, and follow purchase, design and building works through to handover. In Cagliari and across Sardinia.",
    titolo: "Turnkey home",
    intro:
      "You are looking for a home and would rather not handle the search, the checks, the building works and the paperwork. Our team does it from start to finish, and you receive the finished home.",
    passi: [
      { nome: "Brief", testo: "Area, size, overall budget and timing. We tell you straight away whether the brief is realistic." },
      { nome: "Search", testo: "We shortlist properties and bring you only those where the numbers hold." },
      { nome: "Checks", testo: "Documents, planning and land-registry compliance, state of the systems, estimate of the works and of the final cost." },
      { nome: "Purchase", testo: "We follow you through offer, preliminary contract and deed, with the notary you choose." },
      { nome: "Design and works", testo: "We define the project with you, collect quotes and follow contractors, timing and costs." },
      { nome: "Handover", testo: "Keys, documents in order and support afterwards." },
    ],
    facciamo: [
      "Property search and shortlist",
      "Technical and document checks before you buy",
      "Coordination of design, contractors and site",
      "Permits and paperwork through to handover",
    ],
    nonFacciamo: [
      "You buy the home, in your own name",
      "You choose the notary and approve every cost",
      "Contractors and site manager answer to you",
    ],
    prezzi: [{ voce: "Turnkey home", prezzo: "[PRICE]", nota: "" }],
    nota: "",
  },

  ristrutturazioni: {
    titoloPagina: "Renovation management",
    descrizione:
      "You have bought a home in Cagliari or Sardinia and need to renovate it: we manage the works on your behalf, from quotes to handover. Clear price list.",
    titolo: "Renovations",
    intro:
      "You have bought a home and need to renovate it. We manage the works on your behalf, from quotes to handover: you decide, we coordinate.",
    passi: [
      { nome: "Free call", testo: "Twenty minutes to understand the property, your goals and your budget." },
      { nome: "Preliminary advisory", testo: "A first opinion on what is worth doing, in which order and with what rough budget." },
      { nome: "Quotes and bill of quantities", testo: "A bill of quantities and comparable quotes from several contractors. If you continue with us, the fee is deducted." },
      { nome: "Project management", testo: "We coordinate contractors and site manager, and track progress, costs and variations through to handover." },
    ],
    facciamo: [
      "Selection and comparison of contractors",
      "Control of timing, costs and variations",
      "One point of contact for the whole site",
    ],
    nonFacciamo: [
      "You appoint the contractors and they work for you",
      "The site manager is your own professional too",
      "You approve every cost, in advance",
    ],
    prezzi: [
      { voce: "20-minute call", prezzo: "Free", nota: "" },
      { voce: "Preliminary advisory", prezzo: "€350 + VAT", nota: "" },
      { voce: "Quotes and bill of quantities", prezzo: "€750 + VAT", nota: "Deducted if you continue" },
      { voce: "Project management", prezzo: "10% of the works", nota: "Minimum €9,000 + VAT" },
    ],
    nota: "We work as consultants: we are not the contractor carrying out the works.",
  },

  aste: {
    titoloPagina: "Support for court auctions",
    descrizione:
      "Support for buying a home at a court auction in Sardinia: choosing the lot, the appraisal, the viewing, the maximum price, the online bid and what comes after the award.",
    titolo: "Court auctions",
    intro:
      "Buying at auction can be worth it, if you know what you are buying. We follow you from choosing the lot until after the award.",
    passi: [
      { nome: "Finding the lot", testo: "We search current sales for lots that match your area, property type and budget." },
      { nome: "Appraisal and notice of sale", testo: "We read them with you: occupancy, irregularities, restrictions, costs left to the buyer." },
      { nome: "Viewing", testo: "Where possible we visit the property, to compare the appraisal with its real condition." },
      { nome: "Estimate of works and final value", testo: "What it costs to put right and what it may be worth afterwards." },
      { nome: "Maximum bid", testo: "The price above which the purchase stops making sense. Decided beforehand, not during the bidding." },
      { nome: "Online bid", testo: "We work alongside you in preparing and submitting the bid, which stays in your name." },
      { nome: "After the award", testo: "Balance of the price, transfer decree, vacating the property and starting the works." },
    ],
    facciamo: [
      "Technical and financial analysis of the lot",
      "Support at every step of the procedure",
      "Management of the works after purchase, if you want it",
    ],
    nonFacciamo: [
      "You submit the bid, in your own name",
      "You decide the maximum price",
      "On legal matters we work with your lawyer",
    ],
    prezzi: [
      { voce: "Analysis of one lot", prezzo: "[PRICE]", nota: "" },
      { voce: "Support through to the award", prezzo: "[PRICE]", nota: "" },
      { voce: "After the award", prezzo: "[PRICE]", nota: "" },
    ],
    nota: "We are not a law firm and we do not guarantee the award.",
  },

  investimenti: {
    titoloPagina: "Support for property investment",
    descrizione:
      "We work alongside people investing in property in Cagliari and Sardinia, from the search to the exit. The numbers come first. No promised returns.",
    titolo: "Investments",
    intro:
      "We work alongside people who invest in property, from finding the deal to the exit. The numbers are done first, including the scenarios where things go worse than planned.",
    passi: [
      { nome: "Goal", testo: "Available capital, timing and the risk you are prepared to take. If the goal is not realistic, we say so." },
      { nome: "Search", testo: "We look for deals on the open market and at court auctions." },
      { nome: "Analysis", testo: "Purchase costs, works, taxes, timing and exit price, across several scenarios." },
      { nome: "Purchase", testo: "We follow you through negotiation, checks and deed." },
      { nome: "Works", testo: "We follow the site as we do on our own properties." },
      { nome: "Exit", testo: "Sale or rental, according to the plan agreed at the start." },
    ],
    facciamo: [
      "Search and analysis of deals",
      "Management of works and paperwork",
      "Support with the sale or the rental",
    ],
    nonFacciamo: [
      "Decisions stay with you, at every step",
      "The risk of the deal stays with the investor",
    ],
    prezzi: [{ voce: "Support on one deal", prezzo: "[PRICE]", nota: "" }],
    nota: "We do not promise returns and we do not publish return figures. Every property deal carries risk: longer timing, higher costs, lower sale prices than expected.",
  },

  immobili: {
    titoloPagina: "Properties for sale and to rent",
    descrizione:
      "Properties owned by Ragoni Group, for sale and to rent in Cagliari and Sardinia. Join the list to hear first.",
    titolo: "Properties",
    intro: "The properties we own, for sale and to rent.",
    vuoto: {
      titolo: "We have no properties on the market today.",
      testo: "When we put one up for sale or to rent, people on the list hear first.",
      vendi: "Do you have a property to sell? We consider buying directly.",
    },
    lista: { titolo: "Join the list" },
    filtri: {
      titolo: "Filter properties",
      contratto: "Contract",
      tutti: "All",
      vendita: "For sale",
      affitto: "To rent",
      citta: "City",
      tutteLeCitta: "All",
      tipo: "Type",
      tuttiITipi: "All",
      mqMin: "Square metres, from",
      prezzoMax: "Price, up to",
      azzera: "Clear filters",
      risultati: "{n} properties",
      unRisultato: "1 property",
      nessunRisultato: "No properties match these filters.",
    },
    tipi: {
      appartamento: "Apartment",
      casa: "Detached house",
      villa: "Villa",
      locale_commerciale: "Commercial unit",
      ufficio: "Office",
      terreno: "Land",
      box: "Garage",
    },
    stati: {
      disponibile: "Available",
      in_trattativa: "Under offer",
      venduto: "Sold",
      affittato: "Let",
    },
    scheda: {
      vendita: "For sale",
      affitto: "To rent",
      alMese: "per month",
      suRichiesta: "Price on request",
      mq: "Floor area",
      locali: "Rooms",
      bagni: "Bathrooms",
      piano: "Floor",
      classe: "Energy class",
      zona: "Area",
      stato: "Status",
      tipo: "Type",
      informazioni: "Ask about this property",
      tornaAllElenco: "All properties",
      soloItaliano: "This description is available in Italian only.",
      fotoSegnaposto: "[Photograph of the property]",
    },
    esempio: "Example, visible locally only",
  },

  progetti: {
    titoloPagina: "Projects",
    descrizione: "Sites completed by Ragoni Group: before and after, square metres, timing and type of work.",
    titolo: "Projects",
    intro: "Completed sites: before and after, square metres, timing and type of work.",
    vuoto: {
      titolo: "The first projects will appear here once the sites are closed.",
      testo: "We publish finished work only, with before and after photographs.",
    },
    interventi: {
      frazionamento: "Subdivision into units",
      cambio_destinazione_uso: "Change of use",
      ristrutturazione_completa: "Full renovation",
      ristrutturazione_parziale: "Partial renovation",
    },
    scheda: {
      prima: "Before",
      dopo: "After",
      intervento: "Type of work",
      mq: "Floor area",
      durata: "Time on site",
      mesi: "{n} months",
      unMese: "1 month",
      anno: "Year",
      unita: "Units",
      unitaDaA: "from {prima} to {dopo}",
      tornaAllElenco: "All projects",
      fotoPrima: "[Photo before the works]",
      fotoDopo: "[Photo after the works]",
    },
  },

  vendi: {
    titoloPagina: "Sell your property to us",
    descrizione:
      "Ragoni Group considers buying properties directly in Cagliari and Sardinia. Send us the address, condition and square metres.",
    titolo: "Sell to us",
    intro:
      "We buy properties to renovate or to divide into units, in Cagliari and across Sardinia. Send us the details: we consider buying directly and we reply, even when the answer is no.",
    passi: [
      { nome: "You send the details", testo: "Address, condition of the property and square metres. That is enough." },
      { nome: "We call you back", testo: "To understand the situation and arrange a viewing." },
      { nome: "Viewing", testo: "We look at the property and the documents you have." },
      { nome: "Answer", testo: "A written offer, or a no with the reason." },
    ],
    modulo: "Property details",
  },

  chiSiamo: {
    titoloPagina: "About",
    descrizione:
      "Ragoni Group is a real estate company based in Cagliari: it buys, renovates, divides, sells and lets its own properties, and supports people who want to do the same.",
    titolo: "About",
    paragrafi: [
      "Ragoni Group is a real estate company based in Cagliari. We buy, renovate, divide into units, sell and let properties we own.",
      "We offer the same method to people looking for a home, renovating, buying at auction or investing.",
      "[TEXT ABOUT THE FOUNDER: who they are, how long they have worked in real estate, what they have done so far]",
    ],
    metodo: {
      titolo: "How we work",
      punti: [
        { nome: "The numbers come first", testo: "Costs, timing and risks on the table before anything is signed." },
        { nome: "We also say no", testo: "If a property or a deal does not hold up, we say so." },
        { nome: "Paperwork matters as much as walls", testo: "Documents, compliance and permits followed with the same care as the site." },
      ],
    },
  },

  journal: {
    titoloPagina: "Journal",
    descrizione: "Notes from Ragoni Group on auctions, renovations and the property market in Sardinia.",
    titolo: "Journal",
    intro: "Notes on auctions, renovations and the property market in Sardinia.",
    vuoto: { titolo: "The first articles are being written.", testo: "" },
    bozza: "Draft, visible locally only",
    tornaAllElenco: "All articles",
    pubblicatoIl: "Published on",
  },

  contatti: {
    titoloPagina: "Contact",
    descrizione: "Contact Ragoni Group in Cagliari: write to us or leave your number and we call you back.",
    titolo: "Contact",
    intro: "Write to us or leave your number: we call you back.",
    recapiti: "Details",
    email: "Email",
    telefono: "Phone",
    sede: "Office",
    modulo: "Write to us",
  },

  moduli: {
    nome: "Name",
    telefono: "Phone",
    email: "Email",
    messaggio: "Message",
    facoltativo: "optional",
    interesse: "I am interested in",
    interessi: {
      casa: "Turnkey home",
      ristrutturazioni: "Renovation",
      aste: "Court auction",
      investimenti: "Investment",
      immobili: "A property for sale or to rent",
      vendi: "Selling a property",
      altro: "Something else",
    },
    scegli: "Choose",
    indirizzo: "Property address",
    statoImmobile: "Condition of the property",
    statiImmobile: {
      da_ristrutturare: "To renovate",
      abitabile: "Habitable",
      ristrutturato: "Renovated",
      altro: "Other",
    },
    mq: "Square metres",
    listaInteresse: "Looking for",
    listaInteressi: { entrambi: "Sale and rental", vendita: "Sale only", affitto: "Rental only" },
    consensoLista: "I want to receive Ragoni Group properties by email when they come on the market.",
    informativa: "We use these details only to reply to you.",
    informativaLink: "Privacy notice",
    invia: {
      richiamata: "Call me back",
      contatto: "Send message",
      vendita: "Send details",
      lista: "Add me to the list",
    },
    invio: "Sending",
    ok: {
      richiamata: "Request received. We will call you back.",
      contatto: "Message received. We will reply.",
      vendita: "Details received. We will call you to arrange a viewing.",
      lista: "You are on the list. We will write when a property arrives.",
    },
    errori: {
      generico: "We could not send your request. Please try again shortly.",
      troppe: "Too many requests in a short time. Please try again in a few minutes.",
      nome: "Enter your name.",
      telefono: "Enter a valid phone number.",
      email: "Enter a valid email address.",
      recapito: "Leave an email or a phone number.",
      indirizzo: "Enter the property address.",
      mq: "Enter the square metres, even roughly.",
      messaggio: "Enter your message.",
      consenso: "We need your consent to add you to the list.",
    },
  },

  grazie: {
    titoloPagina: "Request received",
    titolo: "Request received.",
    testo: "We will get back to you.",
    home: "Back to the home page",
  },

  nonTrovata: {
    titoloPagina: "Page not found",
    titolo: "This page does not exist.",
    testo: "The address is wrong or the page has been moved.",
    home: "Back to the home page",
  },

  piede: {
    navigazione: "Other pages",
    privacy: "Privacy",
    cookie: "Cookies",
    partitaIva: "VAT no.",
  },

  legali: {
    bozza: "Draft under legal review",
    aggiornata: "Version",
    privacy: {
      titoloPagina: "Privacy notice",
      titolo: "Privacy notice",
      sezioni: [
        {
          titolo: "Who processes the data",
          testo: [
            "The data controller is [COMPANY NAME], registered office at [REGISTERED ADDRESS], Cagliari, VAT no. [VAT NUMBER]. For any request about your data: [EMAIL].",
          ],
        },
        {
          titolo: "What data we collect",
          testo: [
            "Only what you write in the forms on this site: name, phone, email, message and, in the “Sell to us” form, the address, condition and square metres of the property.",
            "With each request we store the page it came from, the language, the date and a non-reversible fingerprint of the IP address, used only to block automated submissions.",
          ],
        },
        {
          titolo: "Why we use it",
          testo: [
            "To reply to you and follow up your request (pre-contractual measures, Art. 6(1)(b) GDPR).",
            "To write to you when a property comes on the market, only if you joined the list and gave consent (Art. 6(1)(a)). You can withdraw it at any time by writing to [EMAIL].",
          ],
        },
        {
          titolo: "For how long",
          testo: ["Requests: [RETENTION PERIOD]. List subscription: until you withdraw it."],
        },
        {
          titolo: "Who receives it",
          testo: [
            "The suppliers we need to run the site and the archive of requests: [LIST OF SUPPLIERS AND COUNTRIES, for example hosting and database]. We do not sell data and we do not use it for third-party advertising.",
          ],
        },
        {
          titolo: "Your rights",
          testo: [
            "You can ask to see, correct or delete your data, to restrict its use or to receive a copy, by writing to [EMAIL]. You can also contact the Italian Data Protection Authority (Garante per la protezione dei dati personali).",
          ],
        },
      ],
    },
    cookie: {
      titoloPagina: "Cookies",
      titolo: "Cookies",
      sezioni: [
        {
          titolo: "What this site uses",
          testo: [
            "The site uses no profiling cookies and no analytics tools, and it stores nothing in your browser. That is why there is no banner.",
            "Typefaces are served by the site itself, with no calls to external services.",
          ],
        },
        {
          titolo: "If something changes",
          testo: ["If we add tools that use cookies in the future, this page will be updated and we will ask for your consent first."],
        },
      ],
    },
  },

  /**
   * The "Sign in" menu item and the "Private area" page. The sign-in itself lives in the
   * back office: its address is AREA_RISERVATA_URL in config.ts.
   */
  areaRiservata: {
    voceMenu: "Sign in",
    titoloPagina: "Private area",
    descrizione:
      "The Ragoni Group private area: works progress, documents and statements for Ragoni Renovation clients and for people who already have a deal with us. Access by invitation.",
    titolo: "Private area",
    intro: "Follow the works and the deals you have with us: where they stand, the documents, the accounts.",
    accedi: "Sign in",
    senzaAccesso: "Don’t have access?",
    scrivici: "Write to us",
    perChi: {
      titolo: "Who it is for",
      voci: [
        "Ragoni Renovation clients, to follow the works on their home",
        "People who already have a deal with us, to follow it through to closing",
      ],
    },
    cosaTrovi: {
      titolo: "What you find",
      voci: [
        { nome: "Works progress", testo: "Where the site stands, with photographs and the next milestone." },
        { nome: "Documents", testo: "Contracts, quotes and paperwork, in one place." },
        { nome: "Statements", testo: "The accounts of your deals: what you paid in and what has come back." },
      ],
    },
    invito: {
      titolo: "How to get in",
      testo: "Access is by invitation only: we open it when we start working together. You cannot register from this page.",
    },
  },
};
