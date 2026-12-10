// Le righe del modulo di una versione (scaglioni, zone, imposte fisse): quali ci sono e quante
// vuote offrire in più. Senza altre dipendenze, perché serve anche al modulo nel browser.

/** Il prefisso dei campi del gruppo: li separa da data, nota e comandi del modulo. */
export const PREFISSO = "v";

/** Quante righe vuote in più offre il modulo per aggiungere scaglioni, zone, imposte. */
export const RIGHE_IN_PIU = 2;

/** I numeri delle righe presenti tra i nomi dei campi, per un elenco di righe con nome `base`. */
export function indiciDa(nomi: Iterable<string>, base: string): number[] {
  const indici = new Set<number>();
  const inizio = `${base}.`;
  for (const nome of nomi) {
    if (!nome.startsWith(inizio)) continue;
    const parte = nome.slice(inizio.length).split(".")[0] ?? "";
    if (/^\d{1,3}$/.test(parte)) indici.add(Number(parte));
  }
  return [...indici].sort((a, b) => a - b);
}

/** Le righe da mostrare nel modulo: quelle che ci sono, più qualcuna vuota per aggiungere. */
export function righeDelModulo(valori: Readonly<Record<string, string>>, base: string, inPiu = RIGHE_IN_PIU): number[] {
  const presenti = indiciDa(Object.keys(valori), base);
  const prossima = presenti.length > 0 ? Math.max(...presenti) + 1 : 0;
  return [...presenti, ...Array.from({ length: inPiu }, (_, i) => prossima + i)];
}
