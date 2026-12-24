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
  /** Password giusta: sessione aperta (aal1). Sbagliata: false, senza dire perché. */
  accedi(email: string, password: string): Promise<{ ok: true; utenteId: string; serveMfa: boolean } | { ok: false }>;
  verificaMfa(codice: string): Promise<boolean>;
  iniziaAttivazioneMfa(): Promise<AttivazioneMfa>;
  confermaAttivazioneMfa(fattoreId: string, codice: string): Promise<boolean>;
  esci(): Promise<void>;
  /** Chiude la sessione su tutti i dispositivi. */
  esciOvunque(): Promise<void>;
  /** Chiude le altre sessioni e tiene questa (dopo un cambio di password). */
  esciAltrove(): Promise<void>;
  cambiaPassword(nuova: string): Promise<boolean>;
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
  /** Il link dell'invito o del recupero password apre una sessione. */
  confermaLink(token: string, tipo: "invito" | "recupero"): Promise<boolean>;
  /** Manda il link per scegliere una password nuova (se l'email esiste; la risposta è sempre la stessa). */
  recuperaPassword(email: string): Promise<{ link?: string }>;
  /** Toglie l'utente dall'accesso (cancellazione per la privacy). */
  eliminaUtente(utenteId: string): Promise<void>;
}
