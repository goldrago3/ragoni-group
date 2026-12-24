// English copy. Same shape as it.ts: the compiler checks that nothing is missing.
// Same rules as the Italian file: no invented numbers, reviews or clients; anything
// missing stays in [SQUARE BRACKETS]; no promised returns.

import { CONTATTI, SOCIETA } from "../config";
import type { Contenuti } from "./it";

// Company data comes from config.ts; the placeholder stays until it is filled in.
const legale = {
  societa: SOCIETA.ragioneSociale || "[COMPANY NAME]",
  sede: `${SOCIETA.indirizzo || "[REGISTERED ADDRESS]"}, ${SOCIETA.citta}`,
  partitaIva: SOCIETA.partitaIva || "[VAT NUMBER]",
  email: CONTATTI.email || "[EMAIL]",
};

export const en: Contenuti = {
  meta: {
    descrizione:
      "Renovated homes for sale and to rent in and around Cagliari. Court auctions, investment analysis and property investment in Sardinia.",
    immagine: "Ragoni Group: renovated homes for sale and to rent in Cagliari",
    home: "Home",
  },

  menu: {
    vendita: "For sale",
    affitto: "To rent",
    servizi: "Services",
    chiSiamo: "About",
    contatti: "Contact",
    apri: "Menu",
    chiudi: "Close",
    principale: "Main sections",
    lingua: "Language",
    altraLingua: "Italiano",
    saltaAlContenuto: "Skip to content",
  },

  home: {
    titoloPagina: "Ragoni Group, renovated homes for sale in Cagliari",
    luogo: "Cagliari, Sardinia",
    titolo: ["We buy homes that need work.", "We sell them finished."],
    testo: "One- and two-bedroom flats we renovate ourselves, for sale and to rent.",
    vedi: "See the homes for sale",
    vendiCasa: "Sell us your home",
    nota: "The homes are ours: you talk to the people who ran the works.",
    frammenti: {
      pianta: "One big home, two the right size",
      piantaVai: "See the floor plan",
      lista: "Be the first to know about the next home",
      listaVai: "Join the list",
    },
    vendita: "For sale",
    affitto: "To rent",
    tutteVendita: "All homes for sale",
    tutteAffitto: "All homes to rent",
    servizi: {
      titolo: "What we do for our own homes, we do for you too.",
      testo: "Auctions, numbers and purchase. In English or Italian, wherever you live.",
      tutti: "All services",
    },
    vendi: {
      titolo: "Have a home that needs work?",
      testo: "We buy it ourselves, to renovate or to divide. We always reply, even when the answer is no.",
      link: "Sell it to us",
    },
    domande: {
      titolo: "Common questions.",
      voci: [
        {
          domanda: "Are the homes yours?",
          risposta:
            "Yes. We buy them, renovate them and put them back on the market ourselves, for sale or to rent. The people who answer your questions are the ones who ran the works.",
        },
        {
          domanda: "Where are the homes?",
          risposta:
            "In and around Cagliari. If the right one is not here today, join the list: when we put a home on the market, we write to the list first.",
        },
        {
          domanda: "Will you buy my home too?",
          risposta:
            "Yes, if it needs renovating or can be divided. Send us the address, its condition and the size: we consider buying it directly and always reply, even when the answer is no.",
        },
        {
          domanda: "Can you help me buy at auction?",
          risposta:
            "Yes. We choose the lot with you, read the court appraisal and the notice of sale, visit the property and work out your maximum bid before the auction starts. You submit the bid, in your own name.",
        },
        {
          domanda: "I live abroad: can I buy in Sardinia with you?",
          risposta:
            "Yes. We work with international clients, in English and Italian, and the property is always in your name. We do not promise returns.",
        },
      ],
    },
  },

  pianta: {
    titolo: "One home that is too big becomes two the right size.",
    testo:
      "On Italian site drawings, yellow comes down and red goes up. That is how a flat that is hard to sell becomes a one-bedroom and a two-bedroom home.",
    scelta: "Stage of the works",
    prima: "Before",
    cantiere: "On site",
    dopo: "After",
    descrizione:
      "Floor plan of a 123 square metre flat divided into a 56 square metre one-bedroom and a 67 square metre two-bedroom flat, each with its own entrance and bathroom.",
    intero: "One flat, 123 m²",
    unitaA: "One-bedroom, 56 m²",
    unitaB: "Two-bedroom, 67 m²",
    demolito: "Comes down",
    costruito: "Goes up",
    nota: "Illustrative plan.",
  },

  richiamata: {
    titolo: "Leave your details and we will call you back.",
    testo: "To view a home, to buy at auction or to invest.",
  },

  servizi: {
    titoloPagina: "Court auctions, investment analysis and property investment",
    descrizione:
      "Support at court auctions, investment analysis and help with buying property in Sardinia, for international clients too.",
    titolo: "Services",
    intro: "We buy and renovate homes of our own. We use the same method for people who buy at auction and people who invest.",
    scopri: "How it works",
    voci: {
      aste: {
        nome: "Court auctions",
        riga: "Auctions are our speciality: we choose the lot, read the court appraisal and guide you through the bidding.",
      },
      analisi: {
        nome: "Investment analysis",
        riga: "The numbers on a property before you buy it: costs, works, timing and exit price.",
      },
      investimenti: {
        nome: "Investments",
        riga: "We work with you from finding the property to selling or letting it.",
      },
    },
  },

  internazionali: {
    titolo: "Buying from abroad?",
    testo:
      "We work with international clients who invest in Sardinia. We speak English and Italian, and the property is always in your name.",
    obiettivi: [
      { nome: "To let", testo: "A home that earns an income, with numbers based on real rents in the area." },
      { nome: "To live in", testo: "Your own home, with the paperwork, wiring and plumbing checked before you sign." },
      { nome: "To resell", testo: "A home to renovate, with the exit price estimated before you buy." },
    ],
  },

  paginaServizio: {
    passi: "How it works",
    facciamo: "What we do",
    nonFacciamo: "What stays with you",
    altri: "Other services",
  },

  aste: {
    titoloPagina: "Support at court auctions",
    descrizione:
      "Support for anyone buying a home at a court auction in Sardinia: choice of lot, appraisal, viewing, maximum price, online bid and everything after the award.",
    titolo: "Court auctions",
    intro: "Auctions are a good way to buy if you know what you are buying. We guide you from choosing the lot to getting the keys.",
    passi: [
      { nome: "Choosing the lot", testo: "Among current sales we look for the ones that fit your area, type of home and budget." },
      { nome: "Appraisal and notice of sale", testo: "We read them for you: occupancy, planning irregularities, restrictions, costs that pass to the buyer." },
      { nome: "Viewing", testo: "We visit the property with the court-appointed custodian and compare the appraisal with its real condition." },
      { nome: "Maximum price", testo: "We estimate the works and the final value, and work out your maximum bid before the auction starts." },
      { nome: "Bidding", testo: "We prepare the online bid with you, in your name, and follow the auction." },
      { nome: "After the award", testo: "Paying the balance, the transfer decree, vacant possession and, if you want, the works." },
    ],
    facciamo: [
      "Technical and financial analysis of the lot",
      "Support at every step of the procedure",
      "Coordination of the works after purchase, if you want it",
    ],
    nonFacciamo: [
      "You submit the bid, in your own name",
      "You decide the maximum price",
      "Legal matters stay with your lawyer",
    ],
    nota: "We are not a law firm and we do not guarantee that you will win the auction.",
  },

  analisi: {
    titoloPagina: "Property investment analysis",
    descrizione:
      "Found a property in Cagliari or elsewhere in Sardinia? We run the numbers before you sign: market, works, risks, timing and maximum price.",
    titolo: "Investment analysis",
    intro: "You have found a property and want to know whether it stacks up. We run the numbers before you sign, including the awkward ones.",
    passi: [
      { nome: "The property", testo: "You send us the listing, the court appraisal or the address. When possible, we go and see it." },
      { nome: "The market", testo: "What similar homes in the same area really sell and rent for." },
      { nome: "The works", testo: "What it costs to put right, at local contractors’ prices." },
      { nome: "The risks", testo: "Occupancy, planning irregularities, restrictions, service charges: whatever could break the numbers." },
      { nome: "The final figure", testo: "Total cost, timing, exit price or rent, and the most it makes sense to pay." },
    ],
    facciamo: [
      "A written analysis with every number shown",
      "The highest price at which buying makes sense",
      "A clear opinion: buy, negotiate or walk away",
    ],
    nonFacciamo: [
      "The decision is yours",
      "Planning checks are signed off by a licensed surveyor or architect",
      "Taxes and contracts stay with your accountant and notary",
    ],
    nota: "An analysis reduces mistakes; it does not remove them. We do not promise returns.",
  },

  investimenti: {
    titoloPagina: "Property investment in Sardinia",
    descrizione:
      "We work alongside people investing in property in Sardinia, from abroad too: search, analysis, purchase, works, sale or rental. No promised returns.",
    titolo: "Investments",
    intro: "You invest in a property in Sardinia and we work alongside you on the project, from the search to the sale or the letting.",
    passi: [
      { nome: "Goal", testo: "Capital, timing and the risk you are willing to take. If it is not realistic, we say so." },
      { nome: "Search", testo: "We look at both the open market and court auctions." },
      { nome: "Analysis", testo: "Purchase, works, taxes, timing and exit price, including what happens if things go worse than planned." },
      { nome: "Purchase", testo: "We stay with you through the negotiation, the checks and the deed." },
      { nome: "Works", testo: "We coordinate the works as we do on our own homes." },
      { nome: "Exit", testo: "Sale or rental, according to the plan set at the start." },
    ],
    facciamo: [
      "Search and analysis of opportunities",
      "Coordination of works and paperwork",
      "Support with the sale or the rental",
    ],
    nonFacciamo: [
      "The property is in your name",
      "Decisions stay with you, at every step",
      "The risk of the project is the investor’s",
    ],
    nota: "We do not promise returns. Every property project carries risk: it can take longer, cost more or sell for less than expected.",
  },

  immobili: {
    vendita: {
      titoloPagina: "Renovated homes for sale in Cagliari",
      descrizione: "Homes renovated by Ragoni Group for sale in and around Cagliari: one- and two-bedroom flats, with photos, floor plans and prices.",
      titolo: "For sale",
      intro: "Our renovated homes, in and around Cagliari.",
      vuoto: "We have no homes for sale today.",
    },
    affitto: {
      titoloPagina: "Homes to rent in Cagliari",
      descrizione: "Homes renovated by Ragoni Group to rent in and around Cagliari, with photos, floor plans and monthly rent.",
      titolo: "To rent",
      intro: "Homes we renovated, to rent.",
      vuoto: "We have no homes to rent today.",
    },
    concluse: { vendita: "Already sold", affitto: "Already let" },
    lista: {
      titolo: "Hear about the next one first.",
      testo: "When we put a home on the market, we write to the list first.",
    },
    tipi: {
      appartamento: "Flat",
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
      da: "from {prezzo}",
      alMese: "per month",
      suRichiesta: "Price on request",
      titoloPagina: {
        vendita: "{titolo} for sale {a} {citta}",
        affitto: "{titolo} to rent {a} {citta}",
        concluso: "{titolo}, {citta}",
      },
      descrizionePagina: "{luogo}: {prezzo}, {mq} m². {sintesi}",
      soluzioni: "Choose an option",
      caratteristiche: "Details",
      mq: "Floor area",
      locali: "Rooms",
      unLocale: "1 room",
      nLocali: "{n} rooms",
      bagni: "Bathrooms",
      piano: "Floor",
      classe: "Energy class",
      consegna: "Handover",
      stato: "Status",
      tipo: "Type",
      compreso: "Included in the price",
      planimetria: "Floor plan",
      descrizione: "The home",
      foto: "Photographs of the home",
      ingrandisci: "Open full screen: {foto}",
      fotoGrandi: "Photographs, full screen",
      precedente: "Previous photograph",
      successiva: "Next photograph",
      chiudi: "Close the photographs",
      chiedi: "Ask about this home",
      chiama: "Call",
      informazioni: "Want to see it?",
      informazioniTesto: "Leave your details: we will reply with the floor plan, the full details and possible days for a viewing.",
      messaggio: "I would like to know more about “{titolo}”.",
      messaggioSoluzione: "I would like to know more about “{titolo}”, option “{soluzione}”.",
      soloItaliano: "This description is available in Italian only.",
      render: "Render",
    },
    esempio: "Example",
  },

  progetti: {
    titoloPagina: "Projects",
    descrizione: "Renovations completed by Ragoni Group: before and after, floor area, time on site and type of work.",
    titolo: "Projects",
    intro: "Completed renovations: before and after, floor area, time on site and type of work.",
    vuoto: {
      titolo: "The first projects will appear here once the works are finished.",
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
      "Ragoni Group considers buying properties directly, in Cagliari and across Sardinia. Send us the address, condition and floor area.",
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
      "Ragoni Group buys homes that need work in and around Cagliari, renovates them and puts them back on the market, for sale or to rent.",
    titolo: "About",
    paragrafi: [
      "We buy homes that need work in and around Cagliari. We renovate them, divide them when it makes sense, and put them back on the market, for sale or to rent.",
      "The homes on this site are our own: the people who answer your questions are the people who ran the works. We use the same method for clients who buy at auction and clients who invest in Sardinia.",
    ],
    fondatore: "",
    metodo: {
      titolo: "How we work",
      punti: [
        { nome: "The numbers come first", testo: "Costs, timing and risks on the table before anything is signed." },
        { nome: "Paperwork matters as much as walls", testo: "Documents, compliance and permits handled with the same care as the building work." },
        { nome: "We also say no", testo: "If a home or a project does not stack up, we say so." },
      ],
    },
  },

  journal: {
    titoloPagina: "Journal",
    descrizione: "Notes from Ragoni Group on auctions, renovations and the property market in Sardinia.",
    titolo: "Journal",
    intro: "Notes on auctions, renovations and the property market in Sardinia.",
    vuoto: { titolo: "The first articles are being written.", testo: "" },
    bozza: "Draft",
    bozzaNota: "Draft to review before publishing.",
    tornaAllElenco: "All articles",
    pubblicatoIl: "Published on",
  },

  contatti: {
    titoloPagina: "Contact",
    descrizione: "Contact Ragoni Group in Cagliari: write to us or leave your number and we will call you back.",
    titolo: "Contact",
    intro: "Write to us or leave your number: we will call you back.",
    recapiti: "Contact details",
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
      immobili: "A home for sale or to rent",
      aste: "A court auction",
      analisi: "An investment analysis",
      investimenti: "An investment",
      vendi: "Selling a property",
      altro: "Something else",
    },
    scegli: "Choose",
    indirizzo: "Property address and town",
    statoImmobile: "Condition of the property",
    statiImmobile: {
      da_ristrutturare: "To renovate",
      abitabile: "Liveable as it is",
      ristrutturato: "Renovated",
      altro: "Other",
    },
    mq: "Square metres",
    listaInteresse: "Looking for",
    listaInteressi: { entrambi: "A home to buy or to rent", vendita: "A home to buy", affitto: "A home to rent" },
    consensoLista: "I want to receive emails from Ragoni Group when its properties come on the market.",
    informativa: "We use these details only to reply to you.",
    informativaLista: "We use your email only to write to you when a home comes on the market.",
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
      lista: "You are on the list. We will write to you when a property comes on the market.",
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
    riga: "Renovated homes for sale and to rent, in and around Cagliari.",
    case: "Homes",
    luogo: "Cagliari, Sardinia",
    navigazione: "Site pages",
    vendi: "Sell to us",
    progetti: "Projects",
    journal: "Journal",
    privacy: "Privacy",
    cookie: "Cookies",
    partitaIva: "VAT no.",
  },

  founder: {
    titoloPagina: "Access",
    titolo: "Private access",
    testo: "The management system is not online yet. When it is, this page will take you straight in.",
    entra: "Open the management system",
    home: "Back to the site",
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
            `The data controller is ${legale.societa}, registered office at ${legale.sede}, VAT no. ${legale.partitaIva}. For any request about your data: ${legale.email}.`,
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
            `To write to you when a property comes on the market, only if you joined the list and gave consent (Art. 6(1)(a)). You can withdraw it at any time by writing to ${legale.email}.`,
          ],
        },
        {
          titolo: "For how long",
          testo: ["Requests: 24 months from the last contact, unless they lead to an engagement. List subscription: until you withdraw it."],
        },
        {
          titolo: "Who receives it",
          testo: [
            "The suppliers we need to run the site and the archive of requests: Vercel (site hosting, servers in Frankfurt) and Supabase (archive of requests, servers in the European Union). We do not sell data and we do not use it for third-party advertising.",
          ],
        },
        {
          titolo: "Your rights",
          testo: [
            `You can ask to see, correct or delete your data, to restrict its use or to receive a copy, by writing to ${legale.email}. You can also contact the Italian Data Protection Authority (Garante per la protezione dei dati personali).`,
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
            "Fonts are served by the site itself, with no calls to external services.",
          ],
        },
        {
          titolo: "If something changes",
          testo: ["If we add tools that use cookies in the future, this page will be updated and we will ask for your consent first."],
        },
      ],
    },
  },
};
