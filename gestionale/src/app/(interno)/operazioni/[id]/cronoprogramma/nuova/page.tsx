// «Nuova attività» del cronoprogramma dell'operazione.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { contattiPerScelta, operazioneBreve } from "@/server/moduli/operazioni";
import { IntestazionePagina } from "@/ui";
import { ModuloAttivita } from "../../../_parti/ModuloAttivita";
import { eUuid, opzioniContatti } from "../../../valori";

export const metadata: Metadata = { title: "Nuova attività" };

export default async function PaginaNuovaAttivita({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eUuid(id)) notFound();
  const [op, contatti] = await Promise.all([operazioneBreve(utente, id), contattiPerScelta(utente)]);
  if (!op) notFound();
  const ritorno = `/operazioni/${id}/cronoprogramma`;
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Operazioni", href: "/operazioni" },
          { etichetta: op.codice, href: `/operazioni/${id}` },
          { etichetta: "Cronoprogramma", href: ritorno },
        ]}
        titolo="Nuova attività"
        sottotitolo={`${op.codice} · ${op.nome}`}
      />
      <ModuloAttivita operazioneId={id} contatti={opzioniContatti(contatti)} iniziali={{ stato: "da_fare", completamento: "0" }} annulla={ritorno} />
    </>
  );
}
