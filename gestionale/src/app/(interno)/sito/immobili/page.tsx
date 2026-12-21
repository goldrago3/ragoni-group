// La vetrina del sito: gli immobili in vendita e in affitto. Prima quelli online, poi le bozze;
// ognuno porta alla sua scheda, dove si corregge e si mette online o si toglie.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { elencoImmobiliSito, type RigaImmobileSito } from "@/server/moduli/vetrina";
import { Assente, Data, EtichettaStato, Importo, IntestazionePagina, Pulsante, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NOMI_CONTRATTI, NOMI_STATI_VETRINA, NOMI_TIPI_VETRINA, TONI_STATI_VETRINA } from "../valori";
import stili from "../sito.module.css";

export const metadata: Metadata = { title: "Immobili sul sito" };

const COLONNE: Colonna<RigaImmobileSito>[] = [
  {
    chiave: "titolo",
    titolo: "Immobile",
    principale: true,
    cella: (r) => (
      <span className={stili.nome}>
        <span className={stili.nomeTesta}>
          {r.titolo}
          {r.pubblicato ? <EtichettaStato tono="positivo">Online</EtichettaStato> : <EtichettaStato tono="spento">Bozza</EtichettaStato>}
        </span>
        <span className={stili.sotto}>
          {[NOMI_TIPI_VETRINA[r.tipo], r.citta, r.zona].filter(Boolean).join(" · ")} · {r.foto === 1 ? "1 foto" : `${r.foto} foto`}
        </span>
      </span>
    ),
  },
  { chiave: "contratto", titolo: "Contratto", larghezza: "stretta", cella: (r) => NOMI_CONTRATTI[r.contratto] },
  { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: (r) => <EtichettaStato tono={TONI_STATI_VETRINA[r.stato]}>{NOMI_STATI_VETRINA[r.stato]}</EtichettaStato> },
  { chiave: "mq", titolo: "Mq", tipo: "numero", larghezza: "stretta", cella: (r) => r.mq.toLocaleString("it-IT") },
  { chiave: "prezzo", titolo: "Prezzo", tipo: "numero", cella: (r) => (r.prezzo === null ? <Assente /> : <Importo valore={r.prezzo} decimali={0} />) },
  { chiave: "data", titolo: "Annuncio del", larghezza: "stretta", telefono: "nascondi", cella: (r) => <Data valore={r.pubblicato_il} /> },
];

export default async function PaginaImmobiliSito({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const righe = await elencoImmobiliSito(utente);
  const online = righe.filter((r) => r.pubblicato).length;
  return (
    <>
      <IntestazionePagina
        titolo="Immobili sul sito"
        briciole={[{ etichetta: "Sito" }]}
        sottotitolo={`Gli annunci di vendita e affitto della vetrina: ${online} online, ${righe.length - online} in bozza.`}
        azionePrincipale={
          <Pulsante href="/sito/immobili/nuovo" icona="piu">
            Nuovo immobile
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Tabella
          didascalia={`Immobili sul sito: ${righe.length}`}
          colonne={COLONNE}
          righe={righe}
          chiave={(r) => r.id}
          collegamento={(r) => `/sito/immobili/${r.id}`}
          vuoto={
            <Vuoto
              titolo="La vetrina è vuota"
              azione={
                <Pulsante href="/sito/immobili/nuovo" icona="piu">
                  Aggiungi il primo immobile
                </Pulsante>
              }
            >
              Un immobile scritto qui va online sul sito quando spunti «Pubblicato sul sito».
            </Vuoto>
          }
        />
      </div>
    </>
  );
}
