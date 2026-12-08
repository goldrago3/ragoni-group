// Testi dell'area cliente Ragoni Renovation.
// Stesse chiavi in italiano e in inglese: genera.mjs controlla che coincidano.

export const it = {
  cliente: {
    area: "Area cliente",
    nav: {
      cantiere: "Il cantiere",
      pagamenti: "Pagamenti e documenti",
    },
    titoloPagina: "Il cantiere",
    enunciato: "I lavori sono al {r}%. A oggi era previsto il {p}%.",
    consegnaTesto: "Contiamo i giorni di lavoro che restano e i ritardi già visti; il peggiore aggiunge due mesi per imprevisti di cantiere.",
    sotto: "Ti seguiamo come consulenti: le imprese e il direttore dei lavori lavorano per te, e ogni spesa la approvi tu.",
    fasi: "Fasi",
    avanzamento: "Avanzamento",
    consegna: "Consegna",
    budget: {
      titolo: "Spesa",
      preventivo: "Preventivo approvato",
      varianti: "Varianti approvate",
      totale: "Totale approvato",
      pagato: "Pagato alle imprese",
      resta: "Da pagare",
    },
    sal: {
      titolo: "Stati di avanzamento",
      testo: "Ogni SAL è il conto dei lavori fatti in un periodo. Lo controlliamo con il direttore dei lavori prima che arrivi a te.",
      colonne: {
        n: "SAL",
        periodo: "Periodo",
        impresa: "Impresa",
        importo: "Importo",
        stato: "Stato",
      },
      stati: {
        pagato: "Approvato e pagato",
        daApprovare: "Da approvare",
      },
      approva: "Controlla e approva",
      didascalia: "Stati di avanzamento dei lavori",
    },
    pagamenti: {
      titoloPagina: "Pagamenti e documenti",
      titolo: "Pagamenti alle imprese",
      testo: "Le imprese le paghi tu, direttamente. Noi controlliamo che ogni importo corrisponda ai lavori fatti.",
      colonne: {
        data: "Data",
        impresa: "Impresa",
        causale: "Causale",
        importo: "Importo",
        stato: "Stato",
      },
      stati: {
        pagato: "Pagato",
        daPagare: "Da pagare",
      },
      didascalia: "Pagamenti alle imprese, dal più recente",
      documenti: "Documenti del cantiere",
    },
  },
};

export const en = {
  cliente: {
    area: "Client area",
    nav: {
      cantiere: "Your works",
      pagamenti: "Payments and documents",
    },
    titoloPagina: "Your works",
    enunciato: "The works are {r}% done. {p}% was planned by today.",
    consegnaTesto: "We count the working days left and the delays already seen; the worst case adds two months for on-site surprises.",
    sotto: "We act as consultants: the contractors and the works director work for you, and you approve every expense.",
    fasi: "Phases",
    avanzamento: "Progress",
    consegna: "Handover",
    budget: {
      titolo: "Spending",
      preventivo: "Approved quote",
      varianti: "Approved changes",
      totale: "Total approved",
      pagato: "Paid to contractors",
      resta: "Still to pay",
    },
    sal: {
      titolo: "Progress payments",
      testo: "Each progress report is the bill for the work done in a period. We check it with the works director before it reaches you.",
      colonne: {
        n: "No.",
        periodo: "Period",
        impresa: "Contractor",
        importo: "Amount",
        stato: "Status",
      },
      stati: {
        pagato: "Approved and paid",
        daApprovare: "Awaiting your approval",
      },
      approva: "Check and approve",
      didascalia: "Progress payments",
    },
    pagamenti: {
      titoloPagina: "Payments and documents",
      titolo: "Payments to contractors",
      testo: "You pay the contractors yourself, directly. We check that every amount matches the work done.",
      colonne: {
        data: "Date",
        impresa: "Contractor",
        causale: "For",
        importo: "Amount",
        stato: "Status",
      },
      stati: {
        pagato: "Paid",
        daPagare: "To pay",
      },
      didascalia: "Payments to contractors, most recent first",
      documenti: "Site documents",
    },
  },
};
