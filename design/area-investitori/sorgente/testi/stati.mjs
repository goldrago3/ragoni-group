// Testi degli stati: nessuna operazione, caricamento, errore.
// Stesse chiavi in italiano e in inglese: genera.mjs controlla che coincidano.

export const it = {
  stati: {
    vuoto: {
      titoloPagina: "Panoramica",
      titolo: "Non hai ancora operazioni.",
      testo: "Dal giorno in cui firmi il contratto della tua prima operazione, qui trovi capitale, lavori, documenti e conti, aggiornati a ogni passaggio.",
      domande: "Domande? Scrivici",
    },
    caricamento: {
      titoloPagina: "Panoramica",
      testo: "Carichiamo i tuoi dati",
    },
    errore: {
      titoloPagina: "Panoramica",
      titolo: "Non riusciamo a caricare i tuoi dati.",
      testo: "Il problema è dal nostro lato e i tuoi dati sono al sicuro. Riprova tra qualche minuto; se continua, scrivici.",
      riprova: "Riprova",
      ultimo: "Ultimo aggiornamento riuscito: {data}",
      scrivici: "Scrivici",
    },
  },
};

export const en = {
  stati: {
    vuoto: {
      titoloPagina: "Overview",
      titolo: "You have no deals yet.",
      testo: "From the day you sign the contract for your first deal with us, you find capital, works, documents and accounts here, updated at every step.",
      domande: "Questions? Write to us",
    },
    caricamento: {
      titoloPagina: "Overview",
      testo: "Loading your data",
    },
    errore: {
      titoloPagina: "Overview",
      titolo: "We can’t load your data.",
      testo: "The problem is on our side and your data is safe. Try again in a few minutes; if it keeps happening, write to us.",
      riprova: "Try again",
      ultimo: "Last successful update: {data}",
      scrivici: "Write to us",
    },
  },
};
