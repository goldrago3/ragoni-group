// Testi di profilo e sicurezza.
// Stesse chiavi in italiano e in inglese: genera.mjs controlla che coincidano.

export const it = {
  profilo: {
    titoloPagina: "Profilo e sicurezza",
    titolo: "Profilo e sicurezza",
    dati: {
      titolo: "Dati personali",
      nome: "Nome e cognome",
      email: "Email",
      telefono: "Telefono",
      cf: "Codice fiscale",
      indirizzo: "Indirizzo",
      nota: "Per cambiare questi dati scrivici: li verifichiamo prima di aggiornarli.",
    },
    conto: {
      titolo: "Conto per i pagamenti",
      iban: "IBAN",
      intestatario: "Intestatario",
      banca: "Banca",
      nota: "Per cambiarlo serve una richiesta firmata e una nostra telefonata di conferma: è la protezione principale dei tuoi soldi.",
    },
    sicurezza: {
      titolo: "Accesso",
      verifica: "Verifica in due passaggi",
      verificaValore: "Attiva dal {data}, con l’app di autenticazione",
      codici: "Codici di recupero",
      codiciValore: "{n} su {tot} ancora validi",
      nuoviCodici: "Genera nuovi codici",
      cambiaApp: "Cambia app",
      password: "Password",
      passwordValore: "Cambiata il {data}",
      cambiaPassword: "Cambia password",
    },
    dispositivi: {
      titolo: "Dispositivi collegati",
      colonne: {
        dispositivo: "Dispositivo",
        luogo: "Luogo",
        ultimo: "Ultimo accesso",
      },
      questo: "Questo dispositivo",
      esci: "Esci da tutti i dispositivi",
      esciNota: "Chiude ogni sessione aperta, anche questa: per rientrare servono password e codice.",
      didascalia: "Dispositivi da cui hai fatto l’accesso",
    },
    lingua: {
      titolo: "Lingua",
      legenda: "Lingua dell’area riservata e delle email",
    },
    tuoiDati: {
      titolo: "I tuoi dati",
      testo: "Un archivio con i tuoi dati personali, le operazioni, i movimenti e i documenti. Lo prepariamo e ti scriviamo quando è pronto.",
      scarica: "Scarica i tuoi dati",
    },
  },
};

export const en = {
  profilo: {
    titoloPagina: "Profile and security",
    titolo: "Profile and security",
    dati: {
      titolo: "Personal details",
      nome: "Name",
      email: "Email",
      telefono: "Phone",
      cf: "Tax code",
      indirizzo: "Address",
      nota: "To change these details, write to us: we check them before updating.",
    },
    conto: {
      titolo: "Account for payments",
      iban: "IBAN",
      intestatario: "Account holder",
      banca: "Bank",
      nota: "Changing it takes a signed request and a confirmation call from us: it is the main protection of your money.",
    },
    sicurezza: {
      titolo: "Sign-in",
      verifica: "Two-step verification",
      verificaValore: "On since {data}, with the authenticator app",
      codici: "Recovery codes",
      codiciValore: "{n} of {tot} still valid",
      nuoviCodici: "Create new codes",
      cambiaApp: "Change app",
      password: "Password",
      passwordValore: "Changed on {data}",
      cambiaPassword: "Change password",
    },
    dispositivi: {
      titolo: "Signed-in devices",
      colonne: {
        dispositivo: "Device",
        luogo: "Place",
        ultimo: "Last sign-in",
      },
      questo: "This device",
      esci: "Sign out of all devices",
      esciNota: "Closes every open session, this one included: to get back in you need your password and code.",
      didascalia: "Devices you have signed in from",
    },
    lingua: {
      titolo: "Language",
      legenda: "Language of the private area and emails",
    },
    tuoiDati: {
      titolo: "Your data",
      testo: "An archive with your personal details, deals, transactions and documents. We prepare it and write to you when it is ready.",
      scarica: "Download your data",
    },
  },
};
