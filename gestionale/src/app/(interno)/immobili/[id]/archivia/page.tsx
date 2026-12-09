// Archiviare un annuncio: la conferma chiede il motivo (senza motivo non si archivia). L'immobile
// esce dalla Pipeline e va nell'Archivio con la data di oggi e lo stato a cui eravamo arrivati;
// da lì si rimette in Pipeline con un comando.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { annuncioDaModificare } from "@/server/moduli/mercato";
import { Avviso, BarraAzioni, IntestazionePagina, parametro, Pila, Pulsante, Scelta, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { archiviaAzione } from "../../../mercato/azioni";
import { destinazioneRitorno, MOTIVI, nomeDi, NOMI_MOTIVI, NOMI_STATI } from "../../../mercato/valori";
import { eUuid } from "../../valori";
import moduli from "../../../mercato/moduli.module.css";

export const metadata: Metadata = { title: "Archivia" };

const OPZIONI_MOTIVI = MOTIVI.map((m) => ({ valore: m, etichetta: NOMI_MOTIVI[m] }));

export default async function PaginaArchivia({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const dati = await annuncioDaModificare(utente, id);
  if (!dati) notFound();
  const scheda = `/immobili/${id}`;
  // Dove tornare dopo: la Pipeline con i suoi filtri, le Chiamate o la scheda. Solo pagine del modulo.
  const torna = destinazioneRitorno(parametro(parametri, "torna"), scheda);
  const { annuncio } = dati;
  const briciole = [{ etichetta: "Mercato libero" }, { etichetta: "Pipeline", href: "/mercato" }, { etichetta: dati.codice, href: scheda }];

  return (
    <>
      <IntestazionePagina briciole={briciole} titolo={`Archiviare ${dati.codice}?`} sottotitolo={dati.nome} />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {!annuncio ? (
          <Avviso
            tipo="info"
            titolo={`${dati.codice} non è in Pipeline`}
            azioni={
              <Pulsante href={scheda} variante="secondario" icona="sinistra">
                Torna alla scheda
              </Pulsante>
            }
          >
            Si archivia solo un immobile della Pipeline del mercato libero.
          </Avviso>
        ) : annuncio.stato === "archiviato" ? (
          <Avviso
            tipo="info"
            titolo={`${dati.codice} è già nell'Archivio`}
            azioni={
              <Pulsante href={scheda} variante="secondario" icona="sinistra">
                Torna alla scheda
              </Pulsante>
            }
          >
            Motivo: {nomeDi(NOMI_MOTIVI, annuncio.motivo) ?? "non indicato"}. Dalla scheda o dall&apos;Archivio si rimette in Pipeline.
          </Avviso>
        ) : (
          <form action={archiviaAzione} className={moduli.modulo}>
            <input type="hidden" name="bene" value={id} />
            <input type="hidden" name="torna" value={torna} />
            <Pila spazio="largo">
              <p>
                {dati.codice} esce dalla Pipeline e va nell&apos;Archivio, con la data di oggi e lo stato a cui eravamo arrivati: «
                {NOMI_STATI[annuncio.stato]}». Si rimette in Pipeline quando vuoi, dall&apos;Archivio o dalla scheda.
              </p>
              <Scelta legenda="Perché lo archiviamo?" nome="motivo" opzioni={OPZIONI_MOTIVI} obbligatorio aiuto="Senza motivo non si archivia." />
            </Pila>
            <BarraAzioni>
              <Pulsante href={torna} variante="secondario">
                Annulla
              </Pulsante>
              <Pulsante type="submit" variante="pericolo">
                Archivia {dati.codice}
              </Pulsante>
            </BarraAzioni>
          </form>
        )}
      </Pila>
    </>
  );
}
