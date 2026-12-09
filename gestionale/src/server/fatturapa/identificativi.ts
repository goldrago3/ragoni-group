// Controlli formali di partita IVA, codice fiscale, IBAN e indirizzi email. Dicono se il codice è
// scritto bene (lunghezza, caratteri, carattere di controllo), non se esiste davvero: quello lo
// verifica lo SDI con l'Anagrafe tributaria.

/** Toglie spazi e prefisso IT da una partita IVA italiana. */
export function normalizzaPartitaIva(valore: string): string {
  const compatta = valore.replace(/\s+/g, "").toUpperCase();
  return compatta.startsWith("IT") ? compatta.slice(2) : compatta;
}

/** La cifra di controllo (l'undicesima) di una partita IVA, date le prime dieci cifre. */
export function cifraControlloPartitaIva(primeDieci: string): number {
  if (!/^\d{10}$/.test(primeDieci)) throw new Error("Servono esattamente 10 cifre.");
  let somma = 0;
  for (let posizione = 0; posizione < 10; posizione++) {
    let cifra = primeDieci.charCodeAt(posizione) - 48;
    // Le cifre in posizione pari (seconda, quarta...) valgono il doppio, meno 9 se superano 9.
    if (posizione % 2 === 1) {
      cifra *= 2;
      if (cifra > 9) cifra -= 9;
    }
    somma += cifra;
  }
  return (10 - (somma % 10)) % 10;
}

/** Undici cifre con la cifra di controllo giusta (va bene anche per i codici fiscali numerici). */
export function partitaIvaValida(valore: string): boolean {
  if (!/^\d{11}$/.test(valore) || /^0+$/.test(valore)) return false;
  return cifraControlloPartitaIva(valore.slice(0, 10)) === valore.charCodeAt(10) - 48;
}

// Valori dei caratteri in posizione dispari (prima, terza...) per il carattere di controllo.
const VALORI_DISPARI: Record<string, number> = {
  "0": 1, "1": 0, "2": 5, "3": 7, "4": 9, "5": 13, "6": 15, "7": 17, "8": 19, "9": 21,
  A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18,
  N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
};

// Cognome, nome, anno, mese, giorno e sesso, comune, controllo. Le cifre possono essere sostituite
// da lettere (LMNPQRSTUV) nei casi di omocodia.
const STRUTTURA_CODICE_FISCALE =
  /^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/;

/** Il carattere di controllo (il sedicesimo) di un codice fiscale, dati i primi quindici. */
export function carattereControlloCodiceFiscale(primiQuindici: string): string {
  if (!/^[A-Z0-9]{15}$/.test(primiQuindici)) throw new Error("Servono 15 lettere maiuscole o cifre.");
  let somma = 0;
  for (let posizione = 0; posizione < 15; posizione++) {
    const carattere = primiQuindici.charAt(posizione);
    if (posizione % 2 === 0) {
      somma += VALORI_DISPARI[carattere] ?? 0;
    } else {
      // In posizione pari le cifre valgono se stesse, le lettere da 0 (A) a 25 (Z).
      const codice = carattere.charCodeAt(0);
      somma += codice <= 57 ? codice - 48 : codice - 65;
    }
  }
  return String.fromCharCode(65 + (somma % 26));
}

/** Un codice fiscale di persona ha la forma giusta (lettere e cifre al loro posto), controllo a parte? */
export function strutturaCodiceFiscaleValida(valore: string): boolean {
  return STRUTTURA_CODICE_FISCALE.test(valore);
}

/** Codice fiscale di persona (16 caratteri) o di società ed enti (11 cifre), con il controllo giusto. */
export function codiceFiscaleValido(valore: string): boolean {
  if (/^\d{11}$/.test(valore)) return partitaIvaValida(valore);
  if (!STRUTTURA_CODICE_FISCALE.test(valore)) return false;
  return carattereControlloCodiceFiscale(valore.slice(0, 15)) === valore.charAt(15);
}

// I prefissi delle partite IVA diverse dal codice ISO della nazione. La Grecia usa EL (nel file resta
// GR, il codice ISO). Le partite IVA dell'Irlanda del Nord (nazione GB) cominciano con XI e valgono
// per gli scambi di beni con l'UE: nel file vanno con il paese XI, come nel VIES.
const PREFISSI_IVA_PARTICOLARI: readonly { nazione: string; prefisso: string; paese: string }[] = [
  { nazione: "GR", prefisso: "EL", paese: "GR" },
  { nazione: "GB", prefisso: "XI", paese: "XI" },
];

/**
 * Paese e codice dell'identificativo IVA di un cliente estero, senza il prefisso del paese se c'è:
 * nazione FR e FR12345678901 → FR e 12345678901; nazione GR e EL123456789 → GR e 123456789.
 * `codice` è già senza spazi e in maiuscolo.
 */
export function identificativoIvaEstero(codice: string, nazione: string): { paese: string; codice: string } {
  const prefissi = [{ nazione, prefisso: nazione, paese: nazione }, ...PREFISSI_IVA_PARTICOLARI];
  for (const voce of prefissi) {
    // Solo se dopo il prefisso resta un codice vero (almeno due caratteri).
    if (voce.nazione === nazione && codice.startsWith(voce.prefisso) && codice.length > voce.prefisso.length + 1) {
      return { paese: voce.paese, codice: codice.slice(voce.prefisso.length) };
    }
  }
  return { paese: nazione, codice };
}

/** La lunghezza massima degli indirizzi email nello schema (PECDestinatario ed Email dei contatti). */
export const MASSIMO_EMAIL = 256;

// Il tipo EmailType dello schema, usato per PECDestinatario: parti di caratteri ASCII separate da
// punti, una @, poi un dominio dello stesso tipo o un indirizzo tra parentesi quadre. La variante
// dello schema con la parte prima della @ tra virgolette non si usa e qui non c'è.
const PARTE_EMAIL = "[!#-'*+/-9=?A-Z^-~-]+(?:\\.[!#-'*+/-9=?A-Z^-~-]+)*";
const EMAIL_TYPE = new RegExp(`^${PARTE_EMAIL}@(?:${PARTE_EMAIL}|\\[[\\t -Z^-~]*\\])$`);
// Una PEC vera ha un dominio: niente indirizzi tra parentesi quadre.
const EMAIL_CON_DOMINIO = new RegExp(`^${PARTE_EMAIL}@${PARTE_EMAIL}$`);

/** Il valore ha il formato del tipo EmailType dello schema, in al massimo 256 caratteri? */
export function formatoEmailSchema(valore: string): boolean {
  // La lunghezza prima del pattern: su un testo enorme anche un pattern semplice è lento.
  return valore.length <= MASSIMO_EMAIL && EMAIL_TYPE.test(valore);
}

/**
 * Una PEC da scrivere in PECDestinatario: il formato EmailType dello schema (quindi solo caratteri
 * ASCII, senza spazi né punti all'inizio, alla fine o di fila), con un dominio che ha almeno un punto.
 */
export function pecValida(valore: string): boolean {
  return valore.length <= MASSIMO_EMAIL && EMAIL_CON_DOMINIO.test(valore) && valore.slice(valore.indexOf("@") + 1).includes(".");
}

/**
 * Un'email per i contatti della società (tipo EmailContattiType: da 7 a 256 caratteri, una @ e un
 * punto dopo). Lo schema accetta quasi ogni carattere; qui in più niente spazi, niente @ ripetute e
 * niente caratteri invisibili o di controllo, che in un XML non possono stare o non si vedono.
 */
export function emailContattiValida(valore: string): boolean {
  if (valore.length > 2 * MASSIMO_EMAIL) return false;
  const lunghezza = [...valore].length;
  return lunghezza >= 7 && lunghezza <= MASSIMO_EMAIL && /^[^\s@\p{C}]+@[^\s@\p{C}]+\.[^\s@\p{C}]+$/u.test(valore);
}

/** Toglie spazi e mette in maiuscolo. */
export function normalizzaIban(valore: string): string {
  return valore.replace(/\s+/g, "").toUpperCase();
}

/** IBAN con le cifre di controllo giuste (modulo 97). Gli italiani hanno 27 caratteri. */
export function ibanValido(valore: string): boolean {
  const iban = normalizzaIban(valore);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  if (iban.startsWith("IT") && !/^IT\d{2}[A-Z]\d{10}[A-Z0-9]{12}$/.test(iban)) return false;
  // Le prime quattro lettere vanno in fondo, le lettere diventano numeri (A = 10... Z = 35).
  const riordinato = iban.slice(4) + iban.slice(0, 4);
  let resto = 0;
  for (const carattere of riordinato) {
    const numero = /[A-Z]/.test(carattere) ? String(carattere.charCodeAt(0) - 55) : carattere;
    for (const cifra of numero) resto = (resto * 10 + Number(cifra)) % 97;
  }
  return resto === 1;
}
