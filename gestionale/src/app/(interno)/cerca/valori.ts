// Come si scrive un risultato della ricerca: due righe, la cosa trovata sopra e il resto sotto.
// Canale, stato, categorie e tipo di documento arrivano già in parole dalla vista del database
// (migrazione 0047, D-074): qui passano come sono. Fatture, offerte e incarichi hanno nel titolo
// anche la controparte («Fattura 45/2026 · Impianti Finti Srl»), e la vista separa le parti con un
// puntino: qui la controparte scende nella seconda riga e i puntini diventano virgole. Funzione
// pura, provata a parte.
import type { TipoRisultato } from "@/server/ricerca";

export interface RigheRisultato {
  titolo: string;
  dettaglio: string | null;
}

const SEPARATORE = " · ";

/** Le due righe di un risultato. */
export function righeRisultato(voce: { tipo: TipoRisultato; titolo: string; dettaglio: string | null }): RigheRisultato {
  switch (voce.tipo) {
    case "bene":
    case "operazione":
    case "cantiere":
    case "contatto":
    case "documento":
      return { titolo: voce.titolo, dettaglio: voce.dettaglio?.trim() ? voce.dettaglio : null };
    case "fattura":
    case "offerta":
    case "incarico": {
      const [titolo = voce.titolo, ...chi] = voce.titolo.split(SEPARATORE);
      const resto = [...chi, ...(voce.dettaglio ? voce.dettaglio.split(SEPARATORE) : [])].filter((parte) => parte.trim().length > 0);
      return { titolo, dettaglio: resto.length > 0 ? resto.join(", ") : null };
    }
  }
}
