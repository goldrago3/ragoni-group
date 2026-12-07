// Password della modalità dimostrativa: scrypt con sale casuale, confronto a tempo costante.
// In produzione le password le tiene Supabase Auth (bcrypt) e il gestionale non le vede mai.
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";

const N = 16384;
const LUNGHEZZA = 32;

function scrypt(password: string, sale: Buffer, opzioni: ScryptOptions): Promise<Buffer> {
  return new Promise((risolvi, rifiuta) => {
    scryptCallback(password, sale, LUNGHEZZA, opzioni, (errore, chiave) => (errore ? rifiuta(errore) : risolvi(chiave)));
  });
}

/** «scrypt$N$sale$impronta», tutto in base64url. */
export async function impronta(password: string): Promise<string> {
  const sale = randomBytes(16);
  const chiave = await scrypt(password, sale, { N, r: 8, p: 1 });
  return `scrypt$${N}$${sale.toString("base64url")}$${chiave.toString("base64url")}`;
}

export async function verifica(password: string, salvata: string | null | undefined): Promise<boolean> {
  if (!salvata) {
    // Stesso tempo anche senza password salvata: chi prova non capisce se l'utente esiste.
    await scrypt(password, Buffer.alloc(16), { N, r: 8, p: 1 });
    return false;
  }
  const [schema, n, sale, attesa] = salvata.split("$");
  if (schema !== "scrypt" || !n || !sale || !attesa) return false;
  const chiave = await scrypt(password, Buffer.from(sale, "base64url"), { N: Number(n), r: 8, p: 1 });
  const atteso = Buffer.from(attesa, "base64url");
  return atteso.length === chiave.length && timingSafeEqual(atteso, chiave);
}
