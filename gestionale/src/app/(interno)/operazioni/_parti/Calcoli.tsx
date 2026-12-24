// Il Calcolo ROI collegato all'operazione: l'ultimo preventivo e l'ultimo definitivo del bene, uno
// per riga: esito, offerta max, prezzo limite, ROI e utile. Si apre e si rifà in /conti.
import type { CalcoloCollegato } from "@/server/moduli/operazioni";
import { EtichettaStato, Importo, Percentuale, Pulsante, Sezione, Tabella, Vuoto, type Colonna } from "@/ui";
import { NOMI_ESITI, nomeCalcolo, TONI_ESITI } from "../../conti/tipi";
import { scenariDaRisultato } from "../valori";
import stili from "../operazioni.module.css";

function esito(valore: string | null) {
  if (valore === "in_target" || valore === "borderline" || valore === "sotto_target") {
    return <EtichettaStato tono={TONI_ESITI[valore]}>{NOMI_ESITI[valore]}</EtichettaStato>;
  }
  return <EtichettaStato tono="spento">{NOMI_ESITI.incompleto}</EtichettaStato>;
}

/** Un calcolo con i numeri dei due scenari già letti dal conto salvato (null se il conto non c'è). */
type RigaCalcolo = CalcoloCollegato & { scenari: ReturnType<typeof scenariDaRisultato> };

// Una riga per calcolo, così preventivo e definitivo si confrontano a colpo d'occhio: i numeri del
// target, quelli che decidono. La riga porta al calcolo, dove c'è tutto il conto (anche il best).
// Senza il conto salvato restano i numeri del target scritti accanto al calcolo.
const COLONNE: readonly Colonna<RigaCalcolo>[] = [
  {
    chiave: "calcolo",
    titolo: "Calcolo",
    principale: true,
    cella: (c) => (
      <span className={stili.nomeCella}>
        <span>{nomeCalcolo(c.tipo, c.versione)}</span>
        {c.titolo ? <span className={stili.dettagli}>{c.titolo}</span> : null}
        {c.parametriEsempio ? <span className={stili.dettagli}>Parametri di esempio</span> : null}
      </span>
    ),
  },
  { chiave: "esito", titolo: "Esito", telefono: "testa", cella: (c) => esito(c.esito) },
  { chiave: "offerta", titolo: "Offerta max", tipo: "numero", cella: (c) => <Importo valore={c.offertaMax} decimali={0} /> },
  { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", cella: (c) => <Importo valore={c.prezzoLimite} decimali={0} /> },
  { chiave: "roi", titolo: "ROI target", tipo: "numero", cella: (c) => <Percentuale frazione={c.scenari?.target?.roi ?? c.roiTarget} decimali={1} /> },
  { chiave: "utile", titolo: "Utile target", tipo: "numero", cella: (c) => <Importo valore={c.scenari?.target?.utile ?? null} decimali={0} /> },
];

export function CalcoloCollegatoSezione({
  beneId,
  calcoli,
}: {
  beneId: string;
  calcoli: { preventivo: CalcoloCollegato | null; definitivo: CalcoloCollegato | null };
}) {
  const nuovo = (
    <Pulsante href={`/conti/nuovo?bene=${beneId}`} variante="secondario" icona="piu">
      Nuovo calcolo
    </Pulsante>
  );
  const presenti = [calcoli.preventivo, calcoli.definitivo].filter((c): c is CalcoloCollegato => c !== null);
  return (
    <Sezione titolo="Calcolo ROI" descrizione="L'ultimo preventivo e l'ultimo definitivo dell'immobile." azioni={presenti.length > 0 ? nuovo : undefined}>
      {presenti.length === 0 ? (
        <Vuoto titolo="Nessun Calcolo ROI per questo immobile." compatto azione={nuovo}>
          Il calcolo dice offerta max, prezzo limite ed esito: serve prima di fare l&apos;offerta.
        </Vuoto>
      ) : (
        <Tabella
          didascalia="L'ultimo preventivo e l'ultimo definitivo dell'immobile"
          colonne={COLONNE}
          righe={presenti.map((c) => ({ ...c, scenari: scenariDaRisultato(c.risultato) }))}
          chiave={(c) => c.id}
          collegamento={(c) => `/conti/${c.id}`}
          densa
        />
      )}
    </Sezione>
  );
}
