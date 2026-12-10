// L'annuncio dell'immobile: link, prezzo richiesto, stato, struttura, categoria, prossima mossa,
// fonte e contatto. Per un immobile che non è ancora in Pipeline, ce lo mette; non se ha già un
// altro flusso (lotto d'asta, operazione, immobile di un cliente): la stessa regola della scheda,
// che vale anche nel server per chi arriva qui scrivendo l'indirizzo a mano.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { annuncioDaModificare, contattiPerAnnuncio } from "@/server/moduli/mercato";
import { Avviso, IntestazionePagina, Pila, Pulsante } from "@/ui";
import { NOMI_STATI, SPIEGAZIONI_ESCLUSIONE } from "../../../mercato/valori";
import { eUuid } from "../../valori";
import { ModuloAnnuncio } from "./ModuloAnnuncio";

export const metadata: Metadata = { title: "Annuncio" };

export default async function PaginaAnnuncio({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eUuid(id)) notFound();
  const dati = await annuncioDaModificare(utente, id);
  if (!dati) notFound();
  const { annuncio } = dati;
  const scheda = `/immobili/${id}`;
  const briciole = [{ etichetta: "Mercato libero" }, { etichetta: "Pipeline", href: "/mercato" }, { etichetta: dati.codice, href: scheda }];

  if (!annuncio && dati.esclusione) {
    const { titolo, testo } = SPIEGAZIONI_ESCLUSIONE[dati.esclusione];
    return (
      <>
        <IntestazionePagina briciole={briciole} titolo="Metti in Pipeline" sottotitolo={`${dati.codice} · ${dati.nome}`} />
        <Avviso
          tipo="info"
          titolo={`${dati.codice} ${titolo}`}
          azioni={
            <>
              {dati.esclusione === "operazione" && dati.operazioneId ? (
                <Pulsante href={`/operazioni/${dati.operazioneId}`} variante="secondario">
                  Apri l&apos;operazione
                </Pulsante>
              ) : null}
              {dati.esclusione === "lotto" && dati.lottoId ? (
                <Pulsante href={`/aste/${dati.lottoId}`} variante="secondario">
                  Apri il lotto
                </Pulsante>
              ) : null}
              <Pulsante href={scheda} variante="secondario" icona="sinistra">
                Torna alla scheda
              </Pulsante>
            </>
          }
        >
          {testo}
        </Avviso>
      </>
    );
  }

  const contatti = await contattiPerAnnuncio(utente, annuncio?.contattoId);
  const archiviato = annuncio?.stato === "archiviato";
  const importo = (valore: number | null | undefined) => (valore === null || valore === undefined ? "" : formatoNumero(valore, { decimali: 2, minimiDecimali: 0 }));
  const iniziali: Record<string, string> = {
    link: dati.link ?? "",
    prezzoRichiesto: importo(annuncio?.prezzoRichiesto),
    stato: annuncio && annuncio.stato !== "archiviato" ? annuncio.stato : "da_chiamare",
    struttura: annuncio?.struttura ?? "da_decidere",
    categoria: annuncio?.categoria ?? "",
    prossimaMossa: annuncio?.prossimaMossa ?? "",
    quando: annuncio?.quando ?? "",
    fonte: annuncio?.fonte ?? "",
    contattoId: annuncio?.contattoId ?? "",
  };

  return (
    <>
      <IntestazionePagina
        briciole={briciole}
        titolo={annuncio ? "Modifica annuncio" : "Metti in Pipeline"}
        sottotitolo={`${dati.codice} · ${dati.nome}`}
      />
      <Pila spazio="sezioni">
        {archiviato ? (
          <Avviso tipo="info" titolo="È nell'Archivio">
            Qui si correggono i campi; lo stato resta «{NOMI_STATI.archiviato}». Per riportarlo in Pipeline ci sono «Rimetti in Pipeline» e «Cambia
            stato» sulla scheda, o l&apos;Archivio.
          </Avviso>
        ) : null}
        <ModuloAnnuncio
          beneId={id}
          iniziali={iniziali}
          contatti={contatti.map((c) => ({ valore: c.id, etichetta: c.azienda ? `${c.nome} (${c.azienda})` : c.nome }))}
          conStato={!archiviato}
          nuovo={!annuncio}
        />
      </Pila>
    </>
  );
}
