// Controlli formali di partita IVA, codice fiscale e IBAN. Dicono se il codice è scritto bene
// (lunghezza, caratteri, carattere di controllo), non se esiste davvero: quello lo verifica lo SDI
// con l'Anagrafe tributaria.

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

/** Codice fiscale di persona (16 caratteri) o di società ed enti (11 cifre), con il controllo giusto. */
export function codiceFiscaleValido(valore: string): boolean {
  if (/^\d{11}$/.test(valore)) return partitaIvaValida(valore);
  if (!STRUTTURA_CODICE_FISCALE.test(valore)) return false;
  return carattereControlloCodiceFiscale(valore.slice(0, 15)) === valore.charAt(15);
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
