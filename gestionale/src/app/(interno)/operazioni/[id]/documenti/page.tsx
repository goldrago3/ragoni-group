// «Documenti» dell'operazione: contratti, preliminari, rogiti, perizie. Gli interni decidono, uno
// per uno, che cosa vedono gli investitori dell'operazione nella loro area.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { testataOperazione } from "@/server/moduli/operazioni";
import { Pila, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SezioneDocumenti } from "../../../_parti/documenti/SezioneDocumenti";
import { Testata } from "../../_parti/Testata";
import { eUuid } from "../../valori";

export const metadata: Metadata = { title: "Documenti dell'operazione" };

export default async function PaginaDocumentiOperazione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();
  const oggi = dataIso(adesso());
  return (
    <>
      <Testata scheda={scheda} sezione="documenti" oggi={oggi} />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <SezioneDocumenti
          utente={utente}
          legame={{ operazioneId: id }}
          percorso={`/operazioni/${id}/documenti`}
          titolo={`Documenti di ${scheda.codice}`}
          tipoPredefinito="contratto"
          visibilita={{ investitori: true }}
        />
        <p className="grigio piccolo">
          I documenti dell&apos;immobile (visure, planimetrie, perizie) stanno nella scheda dell&apos;immobile; qui quelli dell&apos;operazione. Un
          documento segnato «visibile agli investitori» lo vedono solo gli investitori con una posizione firmata in questa operazione.
        </p>
      </Pila>
    </>
  );
}
