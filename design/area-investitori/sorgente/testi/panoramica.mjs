// Testi della panoramica.
// Stesse chiavi in italiano e in inglese: genera.mjs controlla che coincidano.

export const it = {
  panoramica: {
    titoloPagina: "Panoramica",
    saluto: "{nome} {cognome}",
    enunciato: "Oggi hai {capitale} in {n} operazioni aperte.",
    sotto: "Una operazione è chiusa. Dall’inizio ti sono rientrati {rientrato} di capitale e {incassati} tra interessi e utili.",
    cifre: {
      titolo: "In sintesi",
      investito: "Capitale investito oggi",
      investitoNota: "Nelle operazioni aperte",
      rientrato: "Capitale rientrato",
      rientratoNota: "Dalle operazioni chiuse",
      incassati: "Interessi e utili incassati",
      incassatiNota: "Dall’inizio",
      operazioni: "Operazioni",
      operazioniValore: "{attive} attive, {chiuse} chiusa",
    },
    previstoSezione: "Previsto",
    previsto: {
      titolo: "Risultato previsto delle operazioni aperte",
      testo: "Gli interessi e gli utili che ci aspettiamo di pagarti nelle operazioni aperte. Sono calcolati prima di partire, compreso lo scenario in cui va peggio del previsto, e aggiornati a ogni rendiconto. Non sono una promessa.",
    },
    prossimo: {
      titolo: "Prossimo incasso previsto",
      cosa: "Interessi, seconda rata di tre",
      uguali: "I due scenari coincidono perché data e importo sono fissati dal contratto.",
    },
    grafico: {
      titolo: "Versato e rientrato",
      testo: "Quanto hai versato in tutto e quanto ti è rientrato, capitale più interessi e utili, mese per mese.",
      versato: "Versato",
      rientrato: "Rientrato",
      dati: "Vedi i dati del grafico",
      mese: "Mese",
    },
    operazioni: {
      titolo: "Le tue operazioni",
      tutte: "Vedi tutte le operazioni",
    },
  },
};

export const en = {
  panoramica: {
    titoloPagina: "Overview",
    saluto: "{nome} {cognome}",
    enunciato: "Today you have {capitale} in {n} open deals.",
    sotto: "One deal is closed. Since the start, {rientrato} of capital and {incassati} of interest and profit have come back to you.",
    cifre: {
      titolo: "At a glance",
      investito: "Capital invested today",
      investitoNota: "In open deals",
      rientrato: "Capital returned",
      rientratoNota: "From closed deals",
      incassati: "Interest and profit received",
      incassatiNota: "Since the start",
      operazioni: "Deals",
      operazioniValore: "{attive} active, {chiuse} closed",
    },
    previstoSezione: "Ahead",
    previsto: {
      titolo: "Expected result of open deals",
      testo: "The interest and profit we expect to pay you on your open deals. They are worked out before starting, including the scenario where things go worse than planned, and updated with every statement. They are not a promise.",
    },
    prossimo: {
      titolo: "Next expected payment",
      cosa: "Interest, second instalment of three",
      uguali: "The two scenarios match because date and amount are fixed by the contract.",
    },
    grafico: {
      titolo: "Paid in and returned",
      testo: "How much you have paid in overall and how much has come back to you, capital plus interest and profit, month by month.",
      versato: "Paid in",
      rientrato: "Returned",
      dati: "Show the chart data",
      mese: "Month",
    },
    operazioni: {
      titolo: "Your deals",
      tutte: "See all deals",
    },
  },
};
