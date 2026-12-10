// «Dati dell'operazione»: struttura, tipo, durata, offerta, preliminare, rogito e note. Lo stato
// non si cambia qui: ha la sua pagina, che controlla gate e requisiti.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { operazioneDaId } from "@/server/moduli/operazioni";
import { IntestazionePagina } from "@/ui";
import { ModuloDati } from "../../_parti/ModuloDati";
import { eUuid, testoImporto } from "../../valori";

export const metadata: Metadata = { title: "Dati dell'operazione" };

export default async function PaginaModificaOperazione({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eUuid(id)) notFound();
  const op = await operazioneDaId(utente, id);
  if (!op) notFound();

  const iniziali: Record<string, string> = {
    struttura: op.struttura,
    tipo: op.tipo ?? "",
    durataPrevistaMesi: op.durataPrevistaMesi === null ? "" : String(op.durataPrevistaMesi),
    dataOfferta: op.dataOfferta ?? "",
    importoOfferta: testoImporto(op.importoOfferta),
    dataPreliminare: op.dataPreliminare ?? "",
    dataAcquisto: op.dataAcquisto ?? "",
    prezzoAcquisto: testoImporto(op.prezzoAcquisto),
    dataChiusura: op.dataChiusura ?? "",
    note: op.note ?? "",
  };

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Operazioni", href: "/operazioni" },
          { etichetta: op.codice, href: `/operazioni/${id}` },
        ]}
        titolo="Dati dell'operazione"
        sottotitolo={`${op.codice} · ${op.nome}`}
      />
      <ModuloDati operazioneId={id} stato={op.stato} iniziali={iniziali} annulla={`/operazioni/${id}`} />
    </>
  );
}
