// Il nome di una persona della rubrica diviso in nome e cognome, come li vuole il file FatturaPA
// per un cliente privato. La rubrica tiene un solo campo («Maria De Luca»): il cognome è l'ultima
// parola, con le particelle che la precedono (De, Di, Della, Lo, Van…). Non può indovinare un doppio
// cognome senza particella: la scheda della fattura mostra la divisione, perché la si controlli.

const PARTICELLE = new Set([
  "d'", "da", "dal", "dall'", "dalla", "dalle", "de", "de'", "dei", "del", "dell'", "della", "delle", "degli", "di",
  "la", "le", "lo", "li", "van", "von", "der", "den", "mc", "mac", "san", "santa", "st.",
]);

export function dividiNomeCognome(completo: string): { nome: string; cognome: string } | null {
  const parole = completo.trim().split(/\s+/).filter(Boolean);
  if (parole.length < 2) return null;
  let inizio = parole.length - 1;
  // Le particelle prima dell'ultima parola vanno col cognome; almeno una parola resta al nome.
  while (inizio > 1 && PARTICELLE.has((parole[inizio - 1] ?? "").toLowerCase())) inizio -= 1;
  return { nome: parole.slice(0, inizio).join(" "), cognome: parole.slice(inizio).join(" ") };
}
