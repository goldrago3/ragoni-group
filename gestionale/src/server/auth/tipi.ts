// L'accesso al gestionale, dietro un'interfaccia: in produzione Supabase Auth (solo su
// invito, sessioni nei cookie HttpOnly lette dal server), in modalità dimostrativa un
// accesso finto con gli stessi passi (password, poi codice a tempo).

export interface SessioneAccesso {
  utenteId: string;
  email: string;
  /** aal2 = seconda verifica fatta in questa sessione. */
  aal: "aal1" | "aal2";
  sessioneId: string;
  /**
   * L'utente ha una seconda verifica (app di autenticazione) attiva. Lo dice chi tiene l'accesso
   * (Supabase Auth, o il database della dimostrazione), mai i dati che arrivano dal browser.
   */
  mfaAttiva: boolean;
  /**
   * L'ora dell'accesso, in secondi dal 1970, presa dalla sessione (il browser non la può cambiare):
   * serve alla scadenza delle sessioni (src/server/auth/scadenza.ts). null se la sessione non la dice.
   */
  accessoIl: number | null;
  /**
   * La sessione è nata scrivendo la password, dal modulo d'accesso. false = nata in un altro modo:
   * dal link di un'email (invito, recupero, link magico) o da un accesso che il gestionale non offre.
   * Lo dice chi tiene l'accesso (il token firmato di Supabase, o il database della dimostrazione),
   * mai il browser. Nel gestionale si entra solo con la password: una sessione nata da un link serve
   * a scegliere la password, a scrivere il codice prima di sceglierla e a uscire (SICUREZZA.md, C38).
   */
  conPassword: boolean;
}

export interface AttivazioneMfa {
  fattoreId: string;
  /** Il segreto da scrivere a mano nell'app, se il QR non si legge. */
  segreto: string;
  /** L'indirizzo otpauth:// (lo stesso del QR). */
  indirizzo: string;
  /** Il QR come immagine SVG (data URI), se il fornitore lo dà. */
  qr?: string;
}

export interface ServizioAccesso {
  leggiSessione(): Promise<SessioneAccesso | null>;
  /**
   * Password giusta: sessione nuova (aal1), e quella che il browser aveva prima, se ne aveva una,
   * chiusa. Sbagliata: false, senza dire perché, e la sessione di prima resta com'è.
   */
  accedi(email: string, password: string): Promise<{ ok: true; utenteId: string; serveMfa: boolean } | { ok: false }>;
  verificaMfa(codice: string): Promise<boolean>;
  iniziaAttivazioneMfa(): Promise<AttivazioneMfa>;
  confermaAttivazioneMfa(fattoreId: string, codice: string): Promise<boolean>;
  esci(): Promise<void>;
  /** Chiude la sessione su tutti i dispositivi. */
  esciOvunque(): Promise<void>;
  /** Chiude le altre sessioni e tiene questa (dopo un cambio di password). */
  esciAltrove(): Promise<void>;
  /**
   * Cambia la password della sessione aperta. `attuale` è la password di adesso, quando la persona
   * l'ha scritta (cambio da Sicurezza): Supabase la ricontrolla se nel progetto è acceso «Require
   * current password when updating» (DA_FARE_LUCA.md, punto 4). Dopo un link (invito o recupero)
   * non c'è, e Supabase non la chiede: l'invitato non ha ancora una password, e la sessione aperta
   * da un link per lui è un recupero.
   */
  cambiaPassword(nuova: string, attuale?: string): Promise<boolean>;
  /**
   * Controlla la password di chi è già dentro (per cambiarla dalle impostazioni), senza
   * toccare la sessione aperta: il livello di verifica (aal2) resta quello di prima.
   */
  verificaPassword(email: string, password: string): Promise<boolean>;
  /**
   * L'amministratore toglie l'app di autenticazione a una persona che ha perso il telefono:
   * le sue sessioni si chiudono e al prossimo accesso la riattiva da capo.
   */
  azzeraMfa(utenteId: string): Promise<void>;
  /**
   * Crea l'utente invitato. In produzione Supabase manda l'email (il modello dell'email porta
   * a /accesso/invito con il token: DA_FARE_LUCA.md); in modalità dimostrativa si mostra il link.
   */
  invita(email: string): Promise<{ utenteId: string; link?: string }>;
  /**
   * Il link dell'invito o del recupero password apre una sessione, e dice quale: la persona e l'id
   * della sessione appena aperta, a cui si lega il permesso di scegliere la password
   * (permesso-password.ts). null = link non valido, scaduto o già usato: nessuna sessione.
   */
  confermaLink(token: string, tipo: "invito" | "recupero"): Promise<{ utenteId: string; sessioneId: string } | null>;
  /** Manda il link per scegliere una password nuova (se l'email esiste; la risposta è sempre la stessa). */
  recuperaPassword(email: string): Promise<{ link?: string }>;
  /** Toglie l'utente dall'accesso (cancellazione per la privacy). */
  eliminaUtente(utenteId: string): Promise<void>;
}
