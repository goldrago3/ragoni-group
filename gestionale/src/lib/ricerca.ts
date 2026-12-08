// La ricerca a parole in qualsiasi ordine: «roma quarto 10» trova «Quartu Sant'Elena - Via
// Roma 10 (Lungomare)». Il testo si normalizza come fa public.normalizza() nel database
// (minuscole, niente accenti né punteggiatura); le parole vuote come «via», «di», «del» si
// ignorano; le parole lunghe perdono la vocale finale, così «quarto» trova Quartu e
// «giardini» trova giardino. Funzioni pure, provate in ricerca.test.ts.

/** Parole che non aiutano a trovare un immobile o una persona. */
const PAROLE_VUOTE = new Set([
  "via", "viale", "vle", "v", "di", "d", "del", "della", "dello", "dei", "degli", "delle", "da", "dal",
  "dalla", "dai", "il", "lo", "la", "i", "gli", "le", "l", "e", "ed", "a", "al", "alla", "ai", "in",
  "nel", "nella", "su", "sul", "sulla", "per", "con", "n", "nr", "num", "numero", "civico", "snc",
]);

/** Varianti che la vocale finale non basta a coprire: si cerca la forma del database. */
const VARIANTI: Record<string, string> = {
  quarto: "quart",
  quartu: "quart",
  santelena: "elena",
  selargio: "selargius",
  monserato: "monserrato",
  ca: "cagliari",
};

/** Come public.normalizza(): minuscole, senza accenti, solo lettere e cifre separate da spazi. */
export function normalizza(testo: string): string {
  return testo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ø/g, "o")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function radice(parola: string): string {
  const variante = VARIANTI[parola];
  if (variante) return variante;
  // Solo le parole lunghe: «roma» resta «roma», «quarto» diventa «quart».
  if (parola.length >= 5 && /[aeiou]$/.test(parola) && !/\d/.test(parola)) return parola.slice(0, -1);
  return parola;
}

export interface Ricerca {
  /** I pezzi che devono comparire tutti nel testo normalizzato, in qualsiasi ordine. */
  termini: string[];
  /** Se la ricerca è un codice breve (ML-031, as10, RR 4): la sua forma esatta. */
  codice: string | null;
}

const CODICE = /^([a-z]{2})\s*-?\s*0*(\d{1,4})(?:\s*\/\s*(\d))?$/i;

export function preparaRicerca(testo: string): Ricerca {
  const pulito = testo.trim().slice(0, 200);
  const codice = CODICE.exec(pulito);
  const comeCodice = codice
    ? `${codice[1]?.toUpperCase()}-${(codice[2] ?? "").padStart(3, "0")}${codice[3] ? `/${codice[3]}` : ""}`
    : null;
  const parole = normalizza(pulito)
    .split(" ")
    .filter((p) => p && !PAROLE_VUOTE.has(p));
  // Le stesse radici non si ripetono; al massimo otto pezzi.
  const termini = [...new Set(parole.map(radice))].slice(0, 8);
  return { termini, codice: comeCodice };
}

/** Il modello LIKE di un termine: i termini normalizzati hanno solo lettere, cifre e spazi. */
export function modelloLike(termine: string): string {
  return `%${termine.replace(/[%_\\]/g, "")}%`;
}
