// Nuova operazione. Un'operazione nasce sempre da un immobile (ne prende codice e nome, D-005):
// senza ?bene=… si sceglie l'immobile (cerca per codice, comune o via; gli immobili dei clienti di
// Ragoni Renovation e quelli che hanno già un'operazione non ci sono); con ?bene=… il modulo.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediInterno } from "@/server/contesto";
import { beneDaAprire, beniPerNuovaOperazione, type BeneDaAprire } from "@/server/moduli/operazioni";
import {
  Avviso,
  Dato,
  ElencoDati,
  Filtri,
  Importo,
  IntestazionePagina,
  parametro,
  Pila,
  Pulsante,
  Riquadro,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NOMI_CANALI, NOMI_STATI_LOTTO } from "../../immobili/valori";
import { NOMI_STATI as NOMI_STATI_ANNUNCIO, nomeDi } from "../../mercato/valori";
import { ModuloNuova } from "../_parti/ModuloNuova";
import { eUuid } from "../valori";
import stili from "../operazioni.module.css";

export const metadata: Metadata = { title: "Nuova operazione" };

function provenienza(b: BeneDaAprire): string {
  const canale = NOMI_CANALI[b.canale] ?? b.canale;
  if (b.lottoStato) return `${canale} · lotto ${(NOMI_STATI_LOTTO[b.lottoStato] ?? b.lottoStato).toLowerCase()}`;
  const annuncio = nomeDi(NOMI_STATI_ANNUNCIO, b.annuncioStato);
  return annuncio ? `${canale} · ${annuncio.toLowerCase()}` : canale;
}

const COLONNE: readonly Colonna<BeneDaAprire>[] = [
  {
    chiave: "immobile",
    titolo: "Immobile",
    principale: true,
    cella: (b) => (
      <span className={stili.nomeCella}>
        <span className={stili.codice}>{b.codice}</span>
        <span>{b.nome}</span>
      </span>
    ),
  },
  { chiave: "provenienza", titolo: "Da dove arriva", cella: (b) => provenienza(b) },
  { chiave: "max", titolo: "Offerta max", tipo: "numero", cella: (b) => <Importo valore={b.offertaMax} decimali={0} /> },
  { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", telefono: "nascondi", cella: (b) => <Importo valore={b.prezzoLimite} decimali={0} /> },
];

export default async function PaginaNuovaOperazione({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const beneScelto = parametro(parametri, "bene");
  const ricerca = parametro(parametri, "q");

  if (beneScelto) {
    const bene = eUuid(beneScelto) ? await beneDaAprire(utente, beneScelto) : null;
    return (
      <>
        <IntestazionePagina
          titolo="Nuova operazione"
          briciole={[{ etichetta: "Operazioni", href: "/operazioni" }]}
          sottotitolo={bene ? `Dall'immobile ${bene.codice}: l'operazione ne prende codice e nome.` : undefined}
        />
        <Pila spazio="sezioni">
          <MessaggioFlash parametri={parametri} />
          {!bene ? (
            <Vuoto
              titolo="Immobile non trovato: forse è stato eliminato."
              azione={
                <Pulsante href="/operazioni/nuova" variante="secondario">
                  Scegli un altro immobile
                </Pulsante>
              }
            />
          ) : bene.operazioneId ? (
            <Avviso
              tipo="info"
              titolo={`${bene.codice} ha già la sua operazione`}
              azioni={
                <Pulsante href={`/operazioni/${bene.operazioneId}`} variante="secondario">
                  Apri l&apos;operazione {bene.codice}
                </Pulsante>
              }
            >
              Un&apos;operazione per immobile: continua da quella.
            </Avviso>
          ) : bene.canale === "cliente" ? (
            <Avviso
              tipo="attenzione"
              titolo="Immobile di un cliente"
              azioni={
                <Pulsante href={`/immobili/${bene.id}`} variante="secondario">
                  Torna all&apos;immobile
                </Pulsante>
              }
            >
              Gli immobili dei clienti di Ragoni Renovation non diventano operazioni: si seguono come cantieri.
            </Avviso>
          ) : (
            <>
              <Riquadro titolo="Immobile">
                <ElencoDati colonne={2}>
                  <Dato termine="Immobile">
                    <Link href={`/immobili/${bene.id}`} className={stili.codice}>
                      {bene.codice}
                    </Link>{" "}
                    {bene.nome}
                  </Dato>
                  <Dato termine="Da dove arriva">{provenienza(bene)}</Dato>
                  <Dato termine="Offerta max" numero>
                    <Importo valore={bene.offertaMax} decimali={0} />
                  </Dato>
                  <Dato termine="Prezzo limite" numero>
                    <Importo valore={bene.prezzoLimite} decimali={0} />
                  </Dato>
                </ElencoDati>
              </Riquadro>
              <ModuloNuova beneId={bene.id} iniziali={{ struttura: "acquisto" }} annulla="/operazioni/nuova" />
            </>
          )}
        </Pila>
      </>
    );
  }

  const beni = await beniPerNuovaOperazione(utente, ricerca);
  return (
    <>
      <IntestazionePagina
        titolo="Nuova operazione"
        briciole={[{ etichetta: "Operazioni", href: "/operazioni" }]}
        sottotitolo="Scegli l'immobile: l'operazione ne prende codice e nome. Qui ci sono quelli del mercato e delle aste che non hanno ancora un'operazione."
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <Filtri
          azione="/operazioni/nuova"
          etichetta="Cerca l'immobile"
          ricerca={{ nome: "q", etichetta: "Cerca l'immobile", valore: ricerca, segnaposto: "Codice, comune o via" }}
          azzera={ricerca ? "/operazioni/nuova" : undefined}
          risultati={`${beni.length} ${beni.length === 1 ? "immobile" : "immobili"}${beni.length === 30 ? " (i più recenti)" : ""}`}
        />
        <Tabella
          didascalia={ricerca ? `Immobili per «${ricerca}»` : "Immobili aggiornati di recente, senza operazione"}
          colonne={COLONNE}
          righe={beni}
          chiave={(b) => b.id}
          collegamento={(b) => `/operazioni/nuova?bene=${b.id}`}
          vuoto={
            <Vuoto
              titolo={ricerca ? `Nessun immobile senza operazione per «${ricerca}».` : "Nessun immobile senza operazione."}
              azione={
                <Pulsante href="/mercato" variante="secondario">
                  Vai alla Pipeline
                </Pulsante>
              }
            >
              Un immobile entra dal mercato libero (Pipeline) o dalle aste; quelli che hanno già un&apos;operazione la trovi nel tabellone.
            </Vuoto>
          }
        />
      </Pila>
    </>
  );
}
