// Le regole delle password nuove (invito, recupero, cambio da Sicurezza): ASVS V6.2.
//
// Conta la lunghezza, non la composizione: niente obblighi di maiuscole, cifre o simboli
// (V6.2.5). In più si rifiutano le password che chi prova a indovinare prova per prime:
// - le più usate al mondo (password-comuni.ts, V6.2.4 e V6.2.12);
// - le parole dell'azienda e del gestionale, il nome e l'email della persona (V6.2.11).
// La password si controlla e si salva così com'è (V6.2.8): niente tagli né trasformazioni.
import "server-only";
import { passwordComune } from "./password-comuni";

export const MINIMO_CARATTERI = 12;
/**
 * Supabase Auth salva le password con bcrypt, che usa solo i primi 72 byte: oltre, il resto non
 * conterebbe e due password diverse varrebbero come la stessa. Meglio dirlo che tagliare.
 */
export const MASSIMO_BYTE = 72;
/** Pezzi del nome o dell'email più corti di così («Ugo», «Eva») sono dentro troppe parole comuni. */
const MINIMO_PEZZO = 4;

/** Le parole di Ragoni Group e del gestionale: le prime che prova chi conosce l'azienda. */
const PAROLE_DEL_CONTESTO = ["ragonigroup", "ragoni", "gestionale", "renovation"];

/** Particelle dei cognomi e sigle societarie: non identificano la persona, si lasciano passare. */
const PARTICELLE = new Set(["della", "delle", "dello", "degli", "dalla", "dalle", "dallo", "dagli", "srls"]);

export interface PersonaPassword {
  email: string;
  /** Nome e cognome come scritti nel profilo o nell'invito, se si sanno. */
  nome?: string | null;
}

/** Minuscolo e senza accenti: «Niccolò» e «NICCOLO» sono la stessa parola. */
function piega(testo: string): string {
  return testo.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Le parole di un testo (solo lettere), piegate, abbastanza lunghe da identificare qualcuno. */
function parole(testo: string): string[] {
  return piega(testo)
    .split(/[^\p{L}]+/u)
    .filter((parola) => parola.length >= MINIMO_PEZZO && !PARTICELLE.has(parola));
}

/** Il motivo per cui la password non va bene, oppure null se va bene. */
export function controllaPassword(password: string, persona: PersonaPassword): string | null {
  // I caratteri si contano come li vede una persona: un'emoji è un carattere, non due.
  if (Array.from(password).length < MINIMO_CARATTERI) return `La password deve avere almeno ${MINIMO_CARATTERI} caratteri.`;
  if (Buffer.byteLength(password, "utf8") > MASSIMO_BYTE) {
    return `La password è troppo lunga: può avere al massimo ${MASSIMO_BYTE} caratteri, e lettere accentate, simboli ed emoji contano per due o più.`;
  }
  if (/^(.)\1+$/su.test(password)) return "La password non può essere un solo carattere ripetuto.";
  if (passwordComune(password)) {
    return "Questa password è tra le più usate al mondo e si indovina in pochi tentativi: scegline un'altra.";
  }

  const piegata = piega(password);
  if (PAROLE_DEL_CONTESTO.some((parola) => piegata.includes(parola))) {
    return "La password non può contenere il nome dell'azienda o del gestionale (ragoni, renovation, gestionale).";
  }
  if (persona.nome && parole(persona.nome).some((parola) => piegata.includes(parola))) {
    return "La password non può contenere il tuo nome o il tuo cognome.";
  }
  const locale = piega(persona.email.split("@")[0] ?? "");
  const pezziEmail = [...(locale.length >= MINIMO_PEZZO ? [locale] : []), ...parole(locale)];
  if (pezziEmail.some((pezzo) => piegata.includes(pezzo))) return "La password non può contenere la tua email.";
  return null;
}
