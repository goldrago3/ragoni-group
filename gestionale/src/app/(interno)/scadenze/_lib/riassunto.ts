// Il riassunto in cima allo scadenzario: quante voci cadono questa settimana, e come si dicono le
// somme da pagare e da incassare. Le somme le fa il database su tutte le voci fino all'orizzonte
// (scadute comprese, anche oltre quelle che l'agenda mostra, fisco tra i pagamenti); qui si decide
// solo come mostrarle: le voci senza importo restano fuori dalla somma e si dice quante sono, e se
// nessuna voce ha l'importo la somma è mancante («—»), non zero. Puro, con le prove.
import type { SommaScadenzario, VoceScadenzario } from "../tipi";
import type { Agenda } from "./settimane";

export interface RiassuntoAgenda {
  /** Le scadute in agenda (al massimo quelle che il server manda: il conteggio vero lo dà il server). */
  scadute: number;
  questaSettimana: number;
}

export function riassuntoAgenda(agenda: Agenda<Pick<VoceScadenzario, "tipo" | "importo">>): RiassuntoAgenda {
  return {
    scadute: agenda.scadute.length,
    questaSettimana: agenda.settimane[0]?.voci.length ?? 0,
  };
}

/** Il valore di una somma: null se ci sono voci ma nessuna ha l'importo, perché lì 0 € sarebbe falso. */
export function valoreSomma(somma: SommaScadenzario): number | null {
  return somma.conImporto === 0 && somma.senzaImporto > 0 ? null : somma.importo;
}

/** La nota sotto una somma: fin dove arriva (`base`) e, se ce ne sono, quante voci non hanno l'importo. */
export function notaSomma(somma: SommaScadenzario, base: string): string {
  if (somma.senzaImporto === 0) return base;
  const quante = somma.senzaImporto === 1 ? "1 voce senza importo" : `${somma.senzaImporto} voci senza importo`;
  return `${base}; ${quante}, fuori dalla somma`;
}
