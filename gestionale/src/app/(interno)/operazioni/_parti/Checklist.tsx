// Il riepilogo della check list documentale del bene, sezione per sezione: verificate, ricevute,
// mancanti (da chiedere o richieste) e problemi. La check list si compila nella scheda immobile.
import { Pulsante, Sezione, Tabella, Vuoto, type Colonna } from "@/ui";
import { riepilogoChecklist, type RigaChecklist } from "../valori";

const COLONNE: readonly Colonna<RigaChecklist>[] = [
  { chiave: "sezione", titolo: "Sezione", principale: true, cella: (r) => r.nome },
  { chiave: "verificate", titolo: "Verificate", tipo: "numero", cella: (r) => r.verificate },
  { chiave: "ricevute", titolo: "Ricevute", tipo: "numero", cella: (r) => r.ricevute },
  { chiave: "mancanti", titolo: "Mancanti", tipo: "numero", cella: (r) => r.mancanti },
  { chiave: "problemi", titolo: "Problemi", tipo: "numero", cella: (r) => (r.problemi > 0 ? <strong>{r.problemi}</strong> : r.problemi) },
];

export function RiepilogoChecklist({ beneId, voci }: { beneId: string; voci: readonly { sezione: string; stato: string }[] }) {
  const { righe, totale } = riepilogoChecklist(voci);
  const apri = (
    <Pulsante href={`/immobili/${beneId}#checklist`} variante="secondario" icona="documenti">
      Apri la check list
    </Pulsante>
  );
  return (
    <Sezione
      titolo="Check list documentale"
      descrizione={
        totale.totale > 0
          ? `${totale.totale} voci: ${totale.verificate} verificate, ${totale.ricevute} ricevute, ${totale.mancanti} mancanti, ${totale.problemi} con problemi.`
          : undefined
      }
      azioni={totale.totale > 0 ? apri : undefined}
    >
      {totale.totale === 0 ? (
        <Vuoto titolo="La check list dell'immobile è vuota." compatto azione={apri}>
          Nella scheda immobile si aggiungono le voci tipiche (visure, titoli edilizi, APE…) con un comando.
        </Vuoto>
      ) : (
        <Tabella
          didascalia="Check list per sezione"
          colonne={COLONNE}
          righe={righe.filter((r) => r.totale > 0)}
          chiave={(r) => r.sezione}
          densa
          totali={{ verificate: totale.verificate, ricevute: totale.ricevute, mancanti: totale.mancanti, problemi: totale.problemi }}
          etichettaTotali="Totale"
        />
      )}
    </Sezione>
  );
}
