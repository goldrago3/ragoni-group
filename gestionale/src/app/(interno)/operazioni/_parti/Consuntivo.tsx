// Previsto e realizzato: ROI e ROE dello scenario target del Calcolo ROI contro quelli veri del
// libro cassa (spese, anche pagate di tasca, e incassi), calcolati dal motore dei conti
// (calcolaConsuntivo). Si mostra quando ci sono incassi e spese. L'utile netto è una stima fiscale.
import type { ReactNode } from "react";
import { calcolaConsuntivo } from "@/conti";
import type { CalcoloCollegato, CassaOperazione, ParametriOperazione } from "@/server/moduli/operazioni";
import { Avviso, EtichettaStima, Importo, Percentuale, Sezione, Tabella, Vuoto, type Colonna } from "@/ui";
import { mesiTra } from "../../investitori/valori";
import { nomeCalcolo } from "../../conti/tipi";
import { previsioneDaCalcolo } from "../valori";
import stili from "../operazioni.module.css";

type Riga = { voce: string; previsto: ReactNode; realizzato: ReactNode; scostamento: ReactNode };

const COLONNE: readonly Colonna<Riga>[] = [
  { chiave: "voce", titolo: "", principale: true, cella: (r) => r.voce },
  { chiave: "previsto", titolo: "Previsto", tipo: "numero", cella: (r) => r.previsto },
  { chiave: "realizzato", titolo: "Realizzato", tipo: "numero", cella: (r) => r.realizzato },
  { chiave: "scostamento", titolo: "Scostamento", tipo: "numero", cella: (r) => r.scostamento },
];

export function Consuntivo({
  cassa,
  calcolo,
  parametri,
  dataAcquisto,
  dataChiusura,
  oggi,
}: {
  cassa: CassaOperazione | null;
  calcolo: CalcoloCollegato | null;
  parametri: ParametriOperazione;
  dataAcquisto: string | null;
  dataChiusura: string | null;
  oggi: string;
}) {
  const stato = cassa?.stato ?? null;
  if (!cassa || !stato || stato.incassato <= 0 || stato.speso <= 0) {
    return (
      <Sezione titolo="Previsto e realizzato">
        <Vuoto titolo="Il confronto si fa quando nel libro cassa ci sono spese e incassi delle vendite." compatto />
      </Sezione>
    );
  }
  const inizio = dataAcquisto ?? cassa.primaData;
  const fine = dataChiusura ?? oggi;
  const mesi = inizio && inizio <= fine ? Math.round(mesiTra(inizio, fine) * 10) / 10 : null;
  const previsione = calcolo ? previsioneDaCalcolo(calcolo) : undefined;
  // Senza parametri fiscali in vigore l'imposta non si stima: il motore riceve 0 solo per i conti
  // lordi (utile, ROI, ROE, che non dipendono dall'imposta) e il netto non si mostra: al suo posto
  // il motivo. Così l'avviso «Numeri incompleti» parla solo dei dati del libro cassa.
  const imposta = parametri.impostaUtile;
  const r = calcolaConsuntivo(
    { speseTotali: stato.speso, incassi: stato.incassato, cashOut: cassa.cashOut, mesi },
    { impostaUtile: imposta ?? 0 },
    previsione,
  );
  const righe: Riga[] = [
    {
      voce: "Utile",
      previsto: <Importo valore={previsione?.utile ?? null} decimali={0} />,
      realizzato: <Importo valore={r.utile} decimali={0} />,
      scostamento: <Importo valore={r.scostamenti?.utile ?? null} decimali={0} segno />,
    },
    {
      voce: "ROI",
      previsto: <Percentuale frazione={previsione?.roi ?? null} decimali={1} />,
      realizzato: <Percentuale frazione={r.roi} decimali={1} />,
      scostamento: <Percentuale frazione={r.scostamenti?.roi ?? null} decimali={1} segno />,
    },
    {
      voce: "ROE annuo",
      previsto: <Percentuale frazione={previsione?.roeAnnuo ?? null} decimali={1} />,
      realizzato: <Percentuale frazione={r.roeAnnuo} decimali={1} />,
      scostamento: <Percentuale frazione={r.scostamenti?.roeAnnuo ?? null} decimali={1} segno />,
    },
  ];
  const errori = r.controlli.filter((c) => c.livello === "errore" && c.codice !== "parametri_non_validi");
  return (
    <Sezione
      titolo="Previsto e realizzato"
      descrizione={
        calcolo
          ? `Previsto: scenario target di ${nomeCalcolo(calcolo.tipo, calcolo.versione)}. Realizzato: libro cassa${dataChiusura ? " alla chiusura" : " a oggi"}.`
          : "Senza Calcolo ROI non c'è un previsto: si vede solo il realizzato, dal libro cassa."
      }
    >
      <Tabella didascalia="Previsto e realizzato" colonne={COLONNE} righe={righe} chiave={(x) => x.voce} densa />
      <p className={stili.piccolo}>
        Spese <Importo valore={stato.speso} decimali={0} /> (anche quelle pagate di tasca), incassi <Importo valore={stato.incassato} decimali={0} />, cash out{" "}
        <Importo valore={cassa.cashOut} decimali={0} />, {mesi === null ? "durata mancante" : `${mesi.toLocaleString("it-IT")} mesi`}.
      </p>
      {imposta === null ? (
        <p className={stili.piccolo}>Parametri fiscali mancanti: utile netto e ROE netto non si stimano.</p>
      ) : (
        <p className={stili.piccolo}>
          Utile netto <Importo valore={r.utileNetto} decimali={0} />, ROE netto annuo <Percentuale frazione={r.roeNettoAnnuo} decimali={1} />{" "}
          <EtichettaStima />
          {parametri.impostaDiEsempio ? " · imposta sull'utile dei parametri di esempio" : ""}
        </p>
      )}
      {errori.length > 0 ? (
        <Avviso tipo="attenzione" titolo="Numeri incompleti">
          {errori.map((c) => c.messaggio).join(" ")}
        </Avviso>
      ) : null}
    </Sezione>
  );
}
