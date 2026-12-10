// Le operazioni, da «Da offrire» a «Chiusa». Senza stato nell'indirizzo: il tabellone, una colonna
// per stato (gruppi sul telefono) con le chiuse più recenti. Con ?stato=…: l'elenco di quello
// stato in pagine (serve per le chiuse e le abbandonate, che sul tabellone non stanno tutte).
// Filtri, ordinamento e pagina sono nell'indirizzo (GET).
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { elencoPerStato, PER_PAGINA, tabellone, type CartaOperazione } from "@/server/moduli/operazioni";
import {
  conParametri,
  Data,
  EtichettaStato,
  Filtri,
  Importo,
  IntestazionePagina,
  leggiOrdinamento,
  MenuOrdina,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pila,
  Pulsante,
  Tabella,
  Selezione,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Tabellone } from "./_parti/Tabellone";
import { NOMI_STATI, NOMI_STRUTTURE, NOMI_TIPI, ORDINAMENTI_ELENCO, STATI_OPERAZIONE, STRUTTURE, TIPI_OPERAZIONE, TONI_STATI } from "./valori";
import stili from "./operazioni.module.css";

export const metadata: Metadata = { title: "Operazioni" };

const PERCORSO = "/operazioni";

const COLONNE: readonly Colonna<CartaOperazione>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    principale: true,
    cella: (c) => (
      <span className={stili.nomeCella}>
        <span className={stili.codice}>{c.codice}</span>
        <span>{c.nome}</span>
      </span>
    ),
  },
  {
    chiave: "tipo",
    titolo: "Tipo",
    cella: (c) => (
      <span className={stili.nomeCella}>
        <span>{c.tipo ? NOMI_TIPI[c.tipo] : "Da scegliere"}</span>
        {c.struttura !== "acquisto" ? <span className={stili.dettagli}>{NOMI_STRUTTURE[c.struttura]}</span> : null}
      </span>
    ),
  },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (c) => <EtichettaStato tono={TONI_STATI[c.stato]}>{NOMI_STATI[c.stato]}</EtichettaStato> },
  { chiave: "acquisto", titolo: "Acquisto", tipo: "numero", ordinabile: true, primoVerso: "desc", cella: (c) => <Importo valore={c.prezzoAcquisto} decimali={0} /> },
  { chiave: "chiusura", titolo: "Chiusura", ordinabile: true, primoVerso: "desc", cella: (c) => <Data valore={c.dataChiusura} /> },
  {
    chiave: "vendite",
    titolo: "Unità vendute",
    tipo: "numero",
    cella: (c) => (c.unita > 0 ? `${c.unitaVendute} di ${c.unita}` : <span className="grigio">Nessuna</span>),
  },
  { chiave: "aggiornato", titolo: "Aggiornata", ordinabile: true, primoVerso: "desc", telefono: "nascondi", cella: (c) => <Data valore={c.aggiornatoIl} /> },
];

export default async function PaginaOperazioni({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  const ricerca = parametro(parametri, "q");
  const tipo = parametroTra(parametri, "tipo", TIPI_OPERAZIONE);
  const struttura = parametroTra(parametri, "struttura", STRUTTURE);
  const stato = parametroTra(parametri, "stato", STATI_OPERAZIONE);
  const filtri = { ricerca, tipo, struttura };

  const attivi: FiltroAttivo[] = [];
  if (ricerca) attivi.push({ etichetta: `Ricerca: ${ricerca}`, rimuovi: conParametri(PERCORSO, parametri, { q: null, pagina: null }) });
  if (tipo) attivi.push({ etichetta: `Tipo: ${NOMI_TIPI[tipo]}`, rimuovi: conParametri(PERCORSO, parametri, { tipo: null, pagina: null }) });
  if (struttura) attivi.push({ etichetta: `Struttura: ${NOMI_STRUTTURE[struttura]}`, rimuovi: conParametri(PERCORSO, parametri, { struttura: null, pagina: null }) });
  if (stato) attivi.push({ etichetta: `Stato: ${NOMI_STATI[stato]}`, rimuovi: conParametri(PERCORSO, parametri, { stato: null, pagina: null, ordina: null, verso: null }) });

  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINAMENTI_ELENCO, predefinito: { chiave: "aggiornato", verso: "desc" } });
  const pagina = paginaDa(parametri);
  const [vista, elenco] = await Promise.all([
    stato ? null : tabellone(utente, filtri, oggi),
    stato ? elencoPerStato(utente, stato, filtri, ordinamento, pagina, oggi) : null,
  ]);
  const totale = vista ? Object.values(vista.conteggi).reduce((t, n) => t + n, 0) : (elenco?.totale ?? 0);
  const conFiltri = attivi.length > 0;

  return (
    <>
      <IntestazionePagina
        titolo={stato ? `Operazioni: ${NOMI_STATI[stato].toLowerCase()}` : "Operazioni"}
        briciole={stato ? [{ etichetta: "Operazioni", href: conParametri(PERCORSO, parametri, { stato: null, pagina: null, ordina: null, verso: null }) }] : undefined}
        sottotitolo={stato ? undefined : "Da «Da offrire» a «Chiusa»: un'operazione per immobile, con gate, cassa, cronoprogramma, vendite e ripartizione."}
        azionePrincipale={
          <Pulsante href="/operazioni/nuova" icona="piu">
            Nuova operazione
          </Pulsante>
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />

        <Filtri
          azione={PERCORSO}
          etichetta="Filtra le operazioni"
          ricerca={{ nome: "q", etichetta: "Cerca", valore: ricerca, segnaposto: "Codice, comune o via" }}
          attivi={attivi}
          azzera={PERCORSO}
          conservati={{ stato, ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
          risultati={`${totale} ${totale === 1 ? "operazione" : "operazioni"}`}
        >
          <Selezione
            etichetta="Tipo"
            nome="tipo"
            vuota="Tutti i tipi"
            defaultValue={tipo ?? ""}
            opzioni={TIPI_OPERAZIONE.map((t) => ({ valore: t, etichetta: NOMI_TIPI[t] }))}
          />
          <Selezione
            etichetta="Struttura"
            nome="struttura"
            vuota="Tutte le strutture"
            defaultValue={struttura ?? ""}
            opzioni={STRUTTURE.map((s) => ({ valore: s, etichetta: NOMI_STRUTTURE[s] }))}
          />
        </Filtri>

        {vista ? (
          totale === 0 ? (
            conFiltri ? (
              <Vuoto
                titolo="Nessuna operazione con questi filtri."
                azione={
                  <Pulsante href={PERCORSO} variante="secondario">
                    Togli i filtri
                  </Pulsante>
                }
              />
            ) : (
              <Vuoto
                titolo="Nessuna operazione, per ora. Un'operazione nasce da un immobile del mercato o di un'asta."
                azione={
                  <Pulsante href="/operazioni/nuova" icona="piu">
                    Apri la prima operazione
                  </Pulsante>
                }
              />
            )
          ) : (
            <Tabellone carte={vista.carte} conteggi={vista.conteggi} parametri={parametri} />
          )
        ) : null}

        {elenco && stato ? (
          <>
            <MenuOrdina
              ordinamento={ordinamento}
              opzioni={[
                { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornate di recente" },
                { chiave: "chiusura", verso: "desc", etichetta: "Chiuse di recente" },
                { chiave: "acquisto", verso: "desc", etichetta: "Acquistate di recente" },
                { chiave: "codice", verso: "asc", etichetta: "Codice" },
              ]}
            />
            <Tabella
              didascalia={`Operazioni ${NOMI_STATI[stato].toLowerCase()}: ${elenco.totale}, pagina ${pagina}`}
              larga
              colonne={COLONNE}
              righe={elenco.righe}
              chiave={(c) => c.id}
              ordinamento={ordinamento}
              collegamento={(c) => `/operazioni/${c.id}`}
              vuoto={
                <Vuoto
                  titolo={conFiltri ? "Nessuna operazione in questo stato con questi filtri." : `Nessuna operazione «${NOMI_STATI[stato]}».`}
                  compatto
                  azione={
                    <Pulsante href={conParametri(PERCORSO, parametri, { stato: null, pagina: null, ordina: null, verso: null })} variante="secondario">
                      Torna al tabellone
                    </Pulsante>
                  }
                />
              }
            />
            <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["operazione", "operazioni"]} />
          </>
        ) : null}
      </Pila>
    </>
  );
}
