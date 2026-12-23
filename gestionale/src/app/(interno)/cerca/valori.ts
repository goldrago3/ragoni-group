// Come si scrive un risultato della ricerca. La vista del database dà il dettaglio com'è salvato
// («in_lavori», «agente, impresa») e mette nel titolo di fatture, offerte e incarichi anche la
// controparte («Fattura 45/2026 · Impianti Finti Srl»): qui diventano due righe in chiaro, la cosa
// trovata sopra e il resto sotto. Funzione pura, provata a parte.
import type { TipoRisultato } from "@/server/ricerca";
import { NOMI_CANALI, NOMI_STATI_CANTIERE, NOMI_STATI_OPERAZIONE } from "../immobili/valori";
import { nomiCategorie } from "../rubrica/valori";

export interface RigheRisultato {
  titolo: string;
  dettaglio: string | null;
}

const SEPARATORE = " · ";

function inChiaro(nomi: Record<string, string>, valore: string | null): string | null {
  if (!valore) return null;
  return nomi[valore] ?? valore;
}

/**
 * Le due righe di un risultato. `nomiDocumenti` sono i nomi dei tipi di documento: arrivano da chi
 * chiama perché stanno accanto al codice che carica i file, che qui non serve.
 */
export function righeRisultato(
  voce: { tipo: TipoRisultato; titolo: string; dettaglio: string | null },
  nomiDocumenti: Record<string, string>,
): RigheRisultato {
  switch (voce.tipo) {
    case "bene":
      return { titolo: voce.titolo, dettaglio: inChiaro(NOMI_CANALI, voce.dettaglio) };
    case "operazione":
      return { titolo: voce.titolo, dettaglio: inChiaro(NOMI_STATI_OPERAZIONE, voce.dettaglio) };
    case "cantiere":
      return { titolo: voce.titolo, dettaglio: inChiaro(NOMI_STATI_CANTIERE, voce.dettaglio) };
    case "contatto":
      return { titolo: voce.titolo, dettaglio: voce.dettaglio ? nomiCategorie(voce.dettaglio.split(", ")) || null : null };
    case "documento":
      return { titolo: voce.titolo, dettaglio: inChiaro(nomiDocumenti, voce.dettaglio) };
    case "fattura":
    case "offerta":
    case "incarico": {
      const [titolo = voce.titolo, ...chi] = voce.titolo.split(SEPARATORE);
      const resto = [...chi, ...(voce.dettaglio ? voce.dettaglio.split(SEPARATORE) : [])].filter((parte) => parte.trim().length > 0);
      return { titolo, dettaglio: resto.length > 0 ? resto.join(", ") : null };
    }
  }
}
