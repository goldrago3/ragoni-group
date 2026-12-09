// Una voce nuova della check list documentale, nella sezione scelta (?sezione=catasto arriva dal
// comando «Aggiungi voce» della sezione). Finisce in fondo alla sua sezione.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { documentiDi } from "@/server/moduli/documenti";
import { beneBreve } from "@/server/moduli/immobili";
import { IntestazionePagina, parametroTra, type Parametri } from "@/ui";
import { eUuid, SEZIONI } from "../../../valori";
import { ModuloVoce } from "../ModuloVoce";

export const metadata: Metadata = { title: "Nuova voce della check list" };

export default async function PaginaNuovaVoce({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const bene = await beneBreve(utente, id);
  if (!bene) notFound();
  const documenti = await documentiDi(utente, { beneId: id });
  const sezione = parametroTra(parametri, "sezione", SEZIONI);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: bene.codice, href: `/immobili/${id}` },
          { etichetta: "Check list", href: `/immobili/${id}#checklist` },
        ]}
        titolo="Nuova voce"
        sottotitolo={`${bene.codice} · ${bene.nome}`}
      />
      <ModuloVoce
        beneId={id}
        iniziali={{ sezione: sezione ?? "", stato: "da_chiedere" }}
        documenti={documenti.map((d) => ({ valore: d.id, etichetta: d.titolo }))}
      />
    </>
  );
}
