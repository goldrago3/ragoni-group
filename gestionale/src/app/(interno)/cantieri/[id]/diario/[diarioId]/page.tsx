// Una voce del diario: nuova (indirizzo «nuova») o da correggere. Dal telefono si scrive il
// giorno, si scattano le foto con la fotocamera e si salvano tra i documenti del cantiere
// (legate alla voce). La corregge chi l'ha scritta, o un interno; solo un interno decide se la
// vede il cliente e, se il cantiere è di un'operazione, se la leggono i suoi investitori.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoData } from "@/lib/formato";
import { richiediUtente } from "@/server/contesto";
import { linkFoto } from "@/server/documenti";
import { fotoDiario, leggiVoceDiario } from "@/server/moduli/cantieri";
import { Galleria, Sezione, type Foto, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere } from "../../../_lib/nomi";
import { apriCantiere, idDallIndirizzo, oggi, RUOLI_CANTIERI } from "../../../_parti/accesso";
import { ModuloDiario } from "../../../_parti/ModuloDiario";
import { TestaParte } from "../../../_parti/TestaCantiere";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "Voce del diario" };

export default async function PaginaVoceDiario({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; diarioId: string }>;
  searchParams: Promise<Parametri>;
}) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id, diarioId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno } = aperto;
  const diario = indirizzoCantiere(c.id, "diario");

  if (diarioId === "nuova") {
    return (
      <>
        <TestaParte aperto={aperto} parte="diario" titolo="Nuova voce del diario" />
        <div className={stili.pagina}>
          <MessaggioFlash parametri={parametri} />
          <ModuloDiario cantiereId={c.id} interno={interno} perInvestitori={c.operazione_id !== null} iniziali={{ data: oggi() }} annulla={diario} />
        </div>
      </>
    );
  }

  const voce = await leggiVoceDiario(utente, c.id, idDallIndirizzo(diarioId));
  // La voce la corregge chi l'ha scritta o un interno (come le policy del database).
  if (!voce || !(interno || voce.autore_id === utente.id)) notFound();
  const foto = (await fotoDiario(utente, c.id, [voce.id])).filter((f) => f.mime.startsWith("image/"));
  const link = await linkFoto(foto);
  const galleria: Foto[] = foto.flatMap((f) => {
    const src = link.get(f.id);
    return src ? [{ src, alt: f.titolo, larghezza: 1200, altezza: 900, didascalia: f.titolo }] : [];
  });

  return (
    <>
      <TestaParte aperto={aperto} parte="diario" titolo={`Diario del ${formatoData(voce.data)}`} />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {galleria.length > 0 ? (
          <Sezione titolo="Foto già caricate" livello={2} descrizione="Restano: quelle che aggiungi qui sotto si sommano. Per toglierne una, vai ai documenti del cantiere.">
            <Galleria foto={galleria} etichetta={`Foto del ${formatoData(voce.data)}`} fitta />
          </Sezione>
        ) : null}
        <ModuloDiario
          cantiereId={c.id}
          diarioId={voce.id}
          interno={interno}
          perInvestitori={c.operazione_id !== null}
          iniziali={{
            data: voce.data,
            meteo: voce.meteo ?? "",
            testo: voce.testo,
            presenze: voce.presenze ?? "",
            visibileCliente: voce.visibile_cliente ? "1" : "",
            visibileInvestitori: voce.visibile_investitori ? "1" : "",
          }}
          annulla={`${diario}#voce-${voce.id}`}
        />
      </div>
    </>
  );
}
