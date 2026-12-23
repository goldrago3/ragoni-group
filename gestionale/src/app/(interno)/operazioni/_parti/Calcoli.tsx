// Il Calcolo ROI collegato all'operazione: l'ultimo preventivo e l'ultimo definitivo del bene, con
// ROI e ROE per scenario, offerta max, prezzo limite ed esito. Si apre e si rifà in /conti.
import type { CalcoloCollegato } from "@/server/moduli/operazioni";
import { Dato, ElencoDati, EtichettaStato, Importo, Percentuale, Pulsante, Riquadro, Sezione, Tabella, Vuoto, type Colonna } from "@/ui";
import { NOMI_ESITI, nomeCalcolo, TONI_ESITI } from "../../conti/tipi";
import { NOMI_SCENARI, SCENARI, scenariDaRisultato, type NumeriScenario } from "../valori";
import stili from "../operazioni.module.css";

type RigaScenario = NumeriScenario & { scenario: string };

const COLONNE: readonly Colonna<RigaScenario>[] = [
  { chiave: "scenario", titolo: "Scenario", principale: true, cella: (r) => r.scenario },
  { chiave: "roi", titolo: "ROI", tipo: "numero", cella: (r) => <Percentuale frazione={r.roi} decimali={1} /> },
  { chiave: "roe", titolo: "ROE annuo", tipo: "numero", cella: (r) => <Percentuale frazione={r.roeAnnuo} decimali={1} /> },
  { chiave: "utile", titolo: "Utile", tipo: "numero", cella: (r) => <Importo valore={r.utile} decimali={0} /> },
];

function esito(valore: string | null) {
  if (valore === "in_target" || valore === "borderline" || valore === "sotto_target") {
    return <EtichettaStato tono={TONI_ESITI[valore]}>{NOMI_ESITI[valore]}</EtichettaStato>;
  }
  return <EtichettaStato tono="spento">{NOMI_ESITI.incompleto}</EtichettaStato>;
}

function UnCalcolo({ c }: { c: CalcoloCollegato }) {
  const scenari = scenariDaRisultato(c.risultato);
  // Le righe sono gli scenari che il calcolo ha (target e best); senza il conto salvato restano i
  // numeri del target scritti accanto al calcolo.
  const righe: RigaScenario[] = scenari
    ? SCENARI.flatMap((s) => {
        const numeri = scenari[s];
        return numeri ? [{ scenario: NOMI_SCENARI[s], ...numeri }] : [];
      })
    : [{ scenario: NOMI_SCENARI.target, roi: c.roiTarget, roeAnnuo: c.roeTarget, utile: null, vendita: null, speseTotali: null }];
  return (
    <Riquadro
      titolo={nomeCalcolo(c.tipo, c.versione)}
      livello={3}
      azioni={
        <Pulsante href={`/conti/${c.id}`} variante="filo">
          Apri il calcolo
        </Pulsante>
      }
    >
      <ElencoDati colonne={2}>
        <Dato termine="Offerta max" numero>
          <Importo valore={c.offertaMax} decimali={0} />
        </Dato>
        <Dato termine="Prezzo limite" numero>
          <Importo valore={c.prezzoLimite} decimali={0} />
        </Dato>
        <Dato termine="Esito" nota={c.parametriEsempio ? "Calcolato con parametri di esempio." : undefined}>
          {esito(c.esito)}
        </Dato>
        {c.titolo ? <Dato termine="Titolo">{c.titolo}</Dato> : null}
      </ElencoDati>
      <Tabella didascalia={`Scenari di ${nomeCalcolo(c.tipo, c.versione)}`} colonne={COLONNE} righe={righe} chiave={(r) => r.scenario} densa />
    </Riquadro>
  );
}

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
        <div className={stili.calcoli}>
          {presenti.map((c) => (
            <UnCalcolo key={c.id} c={c} />
          ))}
        </div>
      )}
    </Sezione>
  );
}
