// Soci e investitori per operazione: le operazioni con almeno una posizione, con il capitale di
// soci e investitori dentro ciascuna (versato, rimborsato, in corso, interessi e utile pagati) e il
// prossimo pagamento. Ogni riga è UNA operazione: nessuna somma tra operazioni diverse. Il
// rendiconto di ognuna si apre da qui. Ricerca e filtro sono nell'indirizzo (GET).
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { elencoOperazioni, FILTRI_STATO_OPERAZIONI, type FiltroStatoOperazioni, type RigaOperazioneInvestitori } from "@/server/moduli/investitori";
import {
  Assente,
  conParametri,
  Data,
  Filtri,
  Importo,
  IntestazionePagina,
  Numero,
  parametro,
  parametroTra,
  Pulsante,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NOMI_STATI_OPERAZIONE } from "../../immobili/valori";
import { NomeOperazione, SchedeInvestitori } from "../parti";
import { NOMI_TIPI_FLUSSO } from "../valori";
import stili from "../investitori.module.css";

export const metadata: Metadata = { title: "Soci e investitori per operazione" };

const PERCORSO = "/investitori/operazioni";
const NOMI_FILTRO: Record<FiltroStatoOperazioni, string> = { aperte: "Operazioni aperte", tutte: "Anche chiuse e abbandonate" };

const COLONNE: Colonna<RigaOperazioneInvestitori>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    principale: true,
    cella: (r) => <NomeOperazione id={r.id} codice={r.codice} nome={r.nome} />,
  },
  { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: (r) => NOMI_STATI_OPERAZIONE[r.stato] ?? r.stato },
  {
    chiave: "posizioni",
    titolo: "Posizioni",
    tipo: "numero",
    cella: (r) => (
      <span className={stili.rendimento}>
        <Numero valore={r.posizioni} />
        <span className={stili.dettagli}>
          {r.persone === 1 ? "1 persona" : `${r.persone} persone`}
          {r.bozze > 0 ? `, ${r.bozze} da firmare` : ""}
        </span>
      </span>
    ),
  },
  { chiave: "versato", titolo: "Versato", tipo: "numero", cella: (r) => <Importo valore={r.versato} decimali={0} /> },
  { chiave: "restituito", titolo: "Rimborsato", tipo: "numero", cella: (r) => <Importo valore={r.restituito} decimali={0} /> },
  { chiave: "inCorso", titolo: "In corso", tipo: "numero", cella: (r) => <Importo valore={r.inCorso} decimali={0} /> },
  { chiave: "pagato", titolo: "Interessi e utile pagati", tipo: "numero", cella: (r) => <Importo valore={r.interessiUtili} decimali={0} /> },
  {
    chiave: "prossimo",
    titolo: "Prossimo pagamento",
    cella: (r) =>
      r.prossimo ? (
        <span className={stili.flusso}>
          <Data valore={r.prossimo.data} />
          <span className={stili.dettagli}>
            {NOMI_TIPI_FLUSSO[r.prossimo.tipo]} · <Importo valore={r.prossimo.importo} decimali={0} />
          </span>
        </span>
      ) : (
        <Assente />
      ),
  },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: (r) => (
      <Pulsante href={`${PERCORSO}/${r.id}`} variante="secondario" dimensione="piccolo">
        Rendiconto<span className="solo-lettori"> di {r.codice}</span>
      </Pulsante>
    ),
  },
];

export default async function PaginaPerOperazione({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const ricerca = parametro(parametri, "q")?.slice(0, 200);
  const stato = parametroTra(parametri, "stato", FILTRI_STATO_OPERAZIONI, "aperte");
  const righe = await elencoOperazioni(utente, { ricerca, stato });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(ricerca ? [{ etichetta: `Testo: ${ricerca}`, rimuovi: togli("q") }] : []),
    ...(stato !== "aperte" ? [{ etichetta: NOMI_FILTRO[stato], rimuovi: togli("stato") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { q: null, stato: null, esito: null });
  const cosa = righe.length === 1 ? "operazione" : "operazioni";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Soci e investitori", href: "/investitori" }]}
        titolo="Per operazione"
        sottotitolo="Il capitale di soci e investitori dentro ogni operazione: una riga per operazione, mai sommate tra loro."
        azionePrincipale={
          <Pulsante href="/investitori/posizioni/nuova" icona="piu">
            Nuova posizione
          </Pulsante>
        }
      >
        <SchedeInvestitori attiva={PERCORSO} conteggi={{ operazioni: righe.length }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <section aria-labelledby="titolo-operazioni" className={stili.elenco}>
          <h2 id="titolo-operazioni" className="solo-lettori">
            Operazioni con soci e investitori
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra le operazioni"
            ricerca={{ etichetta: "Cerca per indirizzo o codice", valore: ricerca, segnaposto: "Indirizzo o codice (es. ML-031)" }}
            attivi={attivi}
            azzera={senzaFiltri}
            risultati={`${righe.length} ${cosa}`}
          >
            <Selezione etichetta="Quali" nome="stato" defaultValue={stato} opzioni={FILTRI_STATO_OPERAZIONI.map((s) => ({ valore: s, etichetta: NOMI_FILTRO[s] }))} />
          </Filtri>

          <Tabella
            larga
            didascalia={`Operazioni con soci e investitori: ${righe.length} ${cosa}`}
            colonne={COLONNE}
            righe={righe}
            chiave={(r) => r.id}
            evidenzia={(r) => (r.bozze > 0 ? "Ha posizioni da firmare" : null)}
            vuoto={
              attivi.length > 0 ? (
                <Vuoto
                  titolo="Nessuna operazione con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a cercare solo una parte dell&apos;indirizzo, o a includere le operazioni chiuse.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessuna operazione con soci o investitori"
                  azione={
                    <Pulsante href="/investitori/posizioni/nuova" icona="piu">
                      Apri la prima posizione
                    </Pulsante>
                  }
                >
                  Un&apos;operazione compare qui quando ha almeno una posizione, anche in bozza.
                </Vuoto>
              )
            }
            nota={
              <p className={stili.legenda}>
                Importi dai movimenti registrati, sulle posizioni firmate. Su fondo grigio le operazioni con posizioni ancora da firmare.
              </p>
            }
          />
        </section>
      </div>
    </>
  );
}
