// Il risultato di un max veloce salvato: offerta max e prezzo limite salvati (con i lavori al
// massimo, l'estremo prudente), il conto rifatto con i dati e i parametri salvati per i due
// estremi dei lavori, i dati dell'annuncio e i parametri usati. Componente server.
import { numeroValido, type EstremoMaxVeloce } from "@/conti";
import type { Calcolo } from "@/server/moduli/conti";
import {
  Assente,
  Colonne,
  Data,
  Dato,
  ElencoDati,
  EtichettaStima,
  GruppoKpi,
  Importo,
  Kpi,
  Percentuale,
  Pila,
  Sezione,
  Superficie,
  Tabella,
  type Colonna,
} from "@/ui";
import type { VeloceRiletto } from "../risultato";
import { ElencoControlli } from "./ElencoControlli";

type RigaEstremo = { chiave: string; nome: string; estremo: EstremoMaxVeloce | null };

const COLONNE: Colonna<RigaEstremo>[] = [
  { chiave: "nome", titolo: "Lavori", principale: true, cella: (r) => r.nome },
  { chiave: "alMq", titolo: "Lavori al mq", tipo: "numero", cella: (r) => <Importo valore={r.estremo?.lavoriEuroMq ?? null} decimali={0} alMq /> },
  { chiave: "lavori", titolo: "Costo dei lavori", tipo: "numero", cella: (r) => <Importo valore={r.estremo?.lavori ?? null} decimali={0} /> },
  { chiave: "offerta", titolo: "Offerta max", tipo: "numero", cella: (r) => <Importo valore={r.estremo?.prezzoMax ?? null} decimali={0} /> },
  { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", cella: (r) => <Importo valore={r.estremo?.prezzoLimite ?? null} decimali={0} /> },
];

export function RisultatoVeloce({ calcolo, riletto }: { calcolo: Calcolo; riletto: VeloceRiletto }) {
  const { input, risultato } = riletto;
  const p = riletto.parametri as unknown as Record<string, unknown>;
  const lavori = (typeof p.lavoriEuroMq === "object" && p.lavoriEuroMq !== null ? p.lavoriEuroMq : {}) as Record<string, unknown>;
  const righe: RigaEstremo[] = [
    { chiave: "minimi", nome: "Al minimo di riferimento", estremo: risultato.conLavoriMinimi },
    { chiave: "massimi", nome: "Al massimo di riferimento", estremo: risultato.conLavoriMassimi },
  ];
  return (
    <Pila spazio="sezioni">
      <GruppoKpi colonne={3} etichetta="Numeri chiave salvati">
        <Kpi etichetta="Offerta max" valore={<Importo valore={calcolo.offertaMax} decimali={0} />} nota="Con i lavori al massimo di riferimento." stima />
        <Kpi etichetta="Prezzo limite" valore={<Importo valore={calcolo.prezzoLimite} decimali={0} />} nota="Con i lavori al massimo di riferimento." stima />
        <Kpi
          etichetta="Uscita del peggiore"
          valore={<Importo valore={risultato.uscita} decimali={0} />}
          nota={
            <>
              <Importo valore={risultato.uscitaEuroMq} decimali={0} alMq /> {input.uscitaEuroMq !== null && input.uscitaEuroMq !== undefined ? "scritta a mano" : "dalla zona"}.
            </>
          }
        />
      </GruppoKpi>

      <Sezione titolo="I due estremi dei lavori" descrizione={<>Rifatto con i dati e i parametri salvati. <EtichettaStima /></>}>
        <Tabella didascalia="Il max veloce con i lavori al minimo e al massimo" colonne={COLONNE} righe={righe} chiave={(r) => r.chiave} />
      </Sezione>

      <Sezione titolo="Controlli">
        <ElencoControlli controlli={risultato.controlli} />
      </Sezione>

      <Colonne schema="1-1">
        <Sezione titolo="Dati dell'annuncio">
          <ElencoDati>
            <Dato termine="Mq commerciali" numero>
              <Superficie mq={numeroValido(input.mq)} decimali={2} />
            </Dato>
            <Dato termine="Zona">{input.zona ?? <Assente />}</Dato>
            <Dato termine="Uscita €/mq scritta a mano" numero>
              <Importo valore={numeroValido(input.uscitaEuroMq)} decimali={0} alMq />
            </Dato>
            <Dato termine="Tecnico e pratiche" numero>
              <Importo valore={numeroValido(input.pratiche)} decimali={0} />
            </Dato>
            <Dato termine="Provvigione d'acquisto">{input.senzaProvvigioneAcquisto ? "No: asta o privato senza agenzia" : "Sì"}</Dato>
          </ElencoDati>
        </Sezione>
        <Sezione titolo="Parametri usati" descrizione="Quelli in vigore al salvataggio.">
          <ElencoDati>
            <Dato termine="In vigore dal">
              <Data valore={risultato.validiDal} />
            </Dato>
            <Dato termine="ROI voluto e ROI del prezzo limite" numero>
              <Percentuale frazione={numeroValido(p.roiMax)} decimali={1} /> e <Percentuale frazione={numeroValido(p.roiLimite)} decimali={1} />
            </Dato>
            <Dato termine="Lavori di riferimento al mq" numero>
              <Importo valore={numeroValido(lavori.minimo)} decimali={0} alMq /> – <Importo valore={numeroValido(lavori.massimo)} decimali={0} alMq />
            </Dato>
            <Dato termine="Imprevisti sui lavori" numero>
              <Percentuale frazione={numeroValido(p.imprevisti)} decimali={1} />
            </Dato>
            <Dato termine="Costi fissi" numero>
              <Importo valore={numeroValido(p.forfait)} decimali={0} />
            </Dato>
            <Dato termine="Imposte d'acquisto" numero nota={<EtichettaStima />}>
              <Percentuale frazione={numeroValido(p.imposte)} decimali={1} />
            </Dato>
            <Dato termine="Provvigioni d'acquisto e di vendita" numero>
              <Percentuale frazione={numeroValido(p.provvigioneAcquisto)} decimali={1} /> e{" "}
              <Percentuale frazione={numeroValido(p.provvigioneVendita)} decimali={1} />
            </Dato>
          </ElencoDati>
        </Sezione>
      </Colonne>
    </Pila>
  );
}
