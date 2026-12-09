// I calcoli dell'immobile (max veloce, preventivo, definitivo), dal più recente: esito, offerta
// max e prezzo limite, con il collegamento al calcolo. I numeri li fa il motore dei conti nella
// pagina del calcolo: qui si leggono e basta. In testa i comandi per andare al Calcolo ROI già
// sull'immobile: un calcolo nuovo, un max veloce (parte da mq e zona dell'immobile) e l'elenco
// con tutte le versioni, dove si confrontano. Le pagine leggono l'immobile dal parametro ?bene=.
import type { CalcoloBreve } from "@/server/moduli/immobili";
import { Assente, Data, EtichettaStato, Importo, Pulsante, Sezione, Tabella, TESTO_STIMA, Vuoto, type Colonna } from "@/ui";
import { nomeDi } from "../../mercato/valori";
import { ESITI_CALCOLO, NOMI_TIPI_CALCOLO } from "../valori";
import stili from "../scheda.module.css";

const COLONNE: Colonna<CalcoloBreve>[] = [
  {
    chiave: "calcolo",
    titolo: "Calcolo",
    principale: true,
    cella: (c) => (
      <span>
        {nomeDi(NOMI_TIPI_CALCOLO, c.tipo) ?? c.tipo}, versione {c.versione}
        {c.titolo ? <span className={stili.sotto}>{c.titolo}</span> : null}
      </span>
    ),
  },
  {
    chiave: "esito",
    titolo: "Esito",
    telefono: "testa",
    larghezza: "stretta",
    cella: (c) => {
      const esito = c.esito ? ESITI_CALCOLO[c.esito] : undefined;
      return esito ? <EtichettaStato tono={esito.tono}>{esito.nome}</EtichettaStato> : <Assente />;
    },
  },
  { chiave: "max", titolo: "Offerta max", tipo: "numero", cella: (c) => <Importo valore={c.offertaMax} decimali={0} /> },
  { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", cella: (c) => <Importo valore={c.prezzoLimite} decimali={0} /> },
  {
    chiave: "fatto",
    titolo: "Fatto il",
    larghezza: "stretta",
    cella: (c) => (
      <span>
        <Data valore={c.creatoIl} />
        {c.autore ? <span className={stili.sotto}>{c.autore}</span> : null}
      </span>
    ),
  },
  {
    chiave: "parametri",
    titolo: "Parametri",
    larghezza: "stretta",
    cella: (c) => (c.parametriEsempio ? <EtichettaStato tono="attenzione">Di esempio</EtichettaStato> : "In vigore"),
  },
];

export function Calcoli({ beneId, calcoli, esempio }: { beneId: string; calcoli: CalcoloBreve[]; esempio: readonly string[] }) {
  const nuovo = `/conti/nuovo?bene=${beneId}`;
  const conEsempio = calcoli.some((c) => c.parametriEsempio);
  return (
    <Sezione
      titolo="Calcoli"
      descrizione="Max veloce, preventivo e definitivo dell'immobile, dal più recente."
      azioni={
        // Pulsanti e non semplici link: alti un pollice, sul telefono vanno a capo sotto il titolo.
        <>
          <Pulsante href={nuovo} variante="filo" icona="piu">
            Nuovo calcolo
          </Pulsante>
          <Pulsante href={`/conti/max-veloce?bene=${beneId}`} variante="filo">
            Max veloce<span className="solo-lettori"> per questo immobile</span>
          </Pulsante>
          {calcoli.length > 0 ? (
            <Pulsante href={`/conti?bene=${beneId}`} variante="filo" icona="destra">
              Tutte le versioni<span className="solo-lettori"> dei calcoli</span>
            </Pulsante>
          ) : null}
        </>
      }
    >
      <Tabella
        didascalia="Calcoli dell'immobile"
        colonne={COLONNE}
        righe={calcoli}
        chiave={(c) => c.id}
        collegamento={(c) => `/conti/${c.id}`}
        vuoto={
          <Vuoto
            titolo="Nessun calcolo"
            livello={3}
            compatto
            azione={
              <Pulsante href={nuovo} icona="piu">
                Fai il primo calcolo
              </Pulsante>
            }
          >
            Il calcolo fissa offerta max e prezzo limite dell&apos;immobile, che la Pipeline usa per giudicare il prezzo richiesto.
          </Vuoto>
        }
        nota={
          <p className={stili.notaConti}>
            {TESTO_STIMA}: imposte e costi vengono dai parametri in vigore il giorno del calcolo.
            {conEsempio ? " I calcoli segnati «Di esempio» sono stati fatti con parametri di esempio." : null}
            {esempio.length > 0 ? ` I parametri in vigore oggi sono ancora di esempio (${esempio.join(", ")}).` : null}
          </p>
        }
      />
    </Sezione>
  );
}
