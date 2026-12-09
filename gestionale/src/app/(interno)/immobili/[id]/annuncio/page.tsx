// L'annuncio dell'immobile: link, prezzo richiesto, stato, struttura, categoria, prossima mossa,
// fonte e contatto. Per un immobile che non è ancora in Pipeline, ce lo mette (un lotto d'asta
// no: ha il suo flusso nelle Aste).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { annuncioDaModificare, contattiPerAnnuncio } from "@/server/moduli/mercato";
import { Avviso, IntestazionePagina, Pila, Pulsante } from "@/ui";
import { NOMI_STATI } from "../../../mercato/valori";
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

  if (!annuncio && dati.eLotto) {
    return (
      <>
        <IntestazionePagina briciole={briciole} titolo="Metti in Pipeline" sottotitolo={`${dati.codice} · ${dati.nome}`} />
        <Avviso
          tipo="info"
          titolo={`${dati.codice} è un lotto d'asta`}
          azioni={
            <Pulsante href={scheda} variante="secondario" icona="sinistra">
              Torna alla scheda
            </Pulsante>
          }
        >
          I lotti si seguono dalle Aste, non dalla Pipeline del mercato libero.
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
            Qui si correggono i campi; lo stato resta «{NOMI_STATI.archiviato}». Per riportarlo in Pipeline c&apos;è «Rimetti in Pipeline» sulla scheda o
            nell&apos;Archivio.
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
