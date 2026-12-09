// Le Note mie di un immobile: le scrive solo l'amministratore, dal gestionale. La pagina è sua
// (richiediAdmin), e anche il database respinge chi non lo è (trigger proteggi_note_mie).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediAdmin } from "@/server/contesto";
import { leggiBene } from "@/server/moduli/immobili";
import { IntestazionePagina } from "@/ui";
import { eUuid } from "../../valori";
import { ModuloNoteMie } from "./ModuloNoteMie";

export const metadata: Metadata = { title: "Note mie" };

export default async function PaginaNoteMie({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediAdmin();
  const { id } = await params;
  if (!eUuid(id)) notFound();
  const bene = await leggiBene(utente, id);
  if (!bene) notFound();
  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Immobili" }, { etichetta: bene.codice, href: `/immobili/${id}` }]}
        titolo="Note mie"
        sottotitolo={`${bene.codice} · ${bene.nome}`}
      />
      <ModuloNoteMie beneId={id} testo={bene.noteMie ?? ""} />
    </>
  );
}
