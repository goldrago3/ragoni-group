// Codici a tempo (TOTP, RFC 6238) per la modalità dimostrativa e per le prove nel browser:
// in produzione la seconda verifica la fa Supabase Auth. Stessi parametri delle app di
// autenticazione: HMAC-SHA1, 30 secondi, 6 cifre.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(dati: Buffer): string {
  let bit = 0;
  let valore = 0;
  let uscita = "";
  for (const byte of dati) {
    valore = (valore << 8) | byte;
    bit += 8;
    while (bit >= 5) {
      uscita += ALFABETO[(valore >>> (bit - 5)) & 31];
      bit -= 5;
    }
  }
  if (bit > 0) uscita += ALFABETO[(valore << (5 - bit)) & 31];
  return uscita;
}

export function daBase32(testo: string): Buffer {
  const pulito = testo.toUpperCase().replace(/[\s=-]/g, "");
  let bit = 0;
  let valore = 0;
  const byte: number[] = [];
  for (const carattere of pulito) {
    const indice = ALFABETO.indexOf(carattere);
    if (indice < 0) throw new Error("Segreto TOTP non valido.");
    valore = (valore << 5) | indice;
    bit += 5;
    if (bit >= 8) {
      byte.push((valore >>> (bit - 8)) & 255);
      bit -= 8;
    }
  }
  return Buffer.from(byte);
}

export function nuovoSegreto(): string {
  return base32(randomBytes(20));
}

/** Il codice di 6 cifre per un passo di 30 secondi. */
export function codicePerPasso(segreto: string, passo: number): string {
  const contatore = Buffer.alloc(8);
  contatore.writeBigUInt64BE(BigInt(passo));
  const hmac = createHmac("sha1", daBase32(segreto)).update(contatore).digest();
  const scostamento = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const numero =
    (((hmac[scostamento] ?? 0) & 0x7f) << 24) |
    ((hmac[scostamento + 1] ?? 0) << 16) |
    ((hmac[scostamento + 2] ?? 0) << 8) |
    (hmac[scostamento + 3] ?? 0);
  return String(numero % 1_000_000).padStart(6, "0");
}

export function passoAttuale(adesso = Date.now()): number {
  return Math.floor(adesso / 30_000);
}

export function codiceAttuale(segreto: string, adesso = Date.now()): string {
  return codicePerPasso(segreto, passoAttuale(adesso));
}

/**
 * Verifica un codice accettando il passo prima e dopo (orologi non allineati). Restituisce
 * il passo usato, così chi chiama può rifiutare un codice già usato (ripetizione).
 */
export function verificaCodice(segreto: string, codice: string, adesso = Date.now()): number | null {
  if (!/^\d{6}$/.test(codice)) return null;
  const passo = passoAttuale(adesso);
  for (const delta of [0, -1, 1]) {
    const atteso = Buffer.from(codicePerPasso(segreto, passo + delta));
    if (timingSafeEqual(atteso, Buffer.from(codice))) return passo + delta;
  }
  return null;
}

/** L'indirizzo otpauth:// che le app di autenticazione leggono (anche dal QR). */
export function indirizzoOtpauth(segreto: string, email: string, emittente = "Ragoni Gestionale"): string {
  const etichetta = encodeURIComponent(`${emittente}:${email}`);
  return `otpauth://totp/${etichetta}?secret=${segreto}&issuer=${encodeURIComponent(emittente)}&algorithm=SHA1&digits=6&period=30`;
}
