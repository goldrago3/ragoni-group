// La vetrina del sito: i progetti fatti (frazionamenti, cambi d'uso, ristrutturazioni). Prima
// quelli online, poi le bozze; ognuno porta alla sua scheda.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { elencoProgettiSito, type RigaProgettoSito } from "@/server/moduli/vetrina";
import { EtichettaStato, IntestazionePagina, Pulsante, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NOMI_INTERVENTI } from "../valori";
import stili from "../sito.module.css";

export const metadata: Metadata = { title: "Progetti sul sito" };

const COLONNE: Colonna<RigaProgettoSito>[] = [
  {
    chiave: "titolo",
    titolo: "Progetto",
    principale: true,
    cella: (r) => (
      <span className={stili.nome}>
        <span className={stili.nomeTesta}>
          {r.titolo}
          {r.pubblicato ? <EtichettaStato tono="positivo">Online</EtichettaStato> : <EtichettaStato tono="spento">Bozza</EtichettaStato>}
        </span>
        <span className={stili.sotto}>
          {r.citta} · {r.foto === 1 ? "1 foto" : `${r.foto} foto`}
        </span>
      </span>
    ),
  },
  { chiave: "intervento", titolo: "Intervento", cella: (r) => NOMI_INTERVENTI[r.intervento] },
  { chiave: "mq", titolo: "Mq", tipo: "numero", larghezza: "stretta", cella: (r) => r.mq.toLocaleString("it-IT") },
  { chiave: "durata", titolo: "Mesi", tipo: "numero", larghezza: "stretta", cella: (r) => r.durata_mesi.toLocaleString("it-IT") },
  { chiave: "anno", titolo: "Anno", tipo: "numero", larghezza: "stretta", cella: (r) => String(r.anno) },
];

export default async function PaginaProgettiSito({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const righe = await elencoProgettiSito(utente);
  const online = righe.filter((r) => r.pubblicato).length;
  return (
    <>
      <IntestazionePagina
        titolo="Progetti sul sito"
        briciole={[{ etichetta: "Sito" }]}
        sottotitolo={`I lavori fatti, da mostrare a chi ci sceglie: ${online} online, ${righe.length - online} in bozza.`}
        azionePrincipale={
          <Pulsante href="/sito/progetti/nuovo" icona="piu">
            Nuovo progetto
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Tabella
          didascalia={`Progetti sul sito: ${righe.length}`}
          colonne={COLONNE}
          righe={righe}
          chiave={(r) => r.id}
          collegamento={(r) => `/sito/progetti/${r.id}`}
          vuoto={
            <Vuoto
              titolo="Ancora nessun progetto"
              azione={
                <Pulsante href="/sito/progetti/nuovo" icona="piu">
                  Aggiungi il primo progetto
                </Pulsante>
              }
            >
              Un cantiere già chiuso, con le foto del prima e del dopo, è un buon primo progetto da raccontare.
            </Vuoto>
          }
        />
      </div>
    </>
  );
}
