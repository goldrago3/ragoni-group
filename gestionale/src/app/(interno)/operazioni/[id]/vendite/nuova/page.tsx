// «Nuova unità» in vendita dell'operazione.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { contattiPerScelta, operazioneBreve } from "@/server/moduli/operazioni";
import { IntestazionePagina } from "@/ui";
import { ModuloUnita } from "../../../_parti/ModuloUnita";
import { eUuid, opzioniContatti } from "../../../valori";

export const metadata: Metadata = { title: "Nuova unità" };

export default async function PaginaNuovaUnita({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eUuid(id)) notFound();
  const [op, contatti] = await Promise.all([operazioneBreve(utente, id), contattiPerScelta(utente)]);
  if (!op) notFound();
  const ritorno = `/operazioni/${id}/vendite`;
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Operazioni", href: "/operazioni" },
          { etichetta: op.codice, href: `/operazioni/${id}` },
          { etichetta: "Vendite", href: ritorno },
        ]}
        titolo="Nuova unità"
        sottotitolo={`${op.codice} · ${op.nome}`}
      />
      <ModuloUnita operazioneId={id} contatti={opzioniContatti(contatti)} iniziali={{ stato: "progetto" }} annulla={ritorno} />
    </>
  );
}
