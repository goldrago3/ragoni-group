// Una voce della check list documentale: si correggono nome, stato, data, chi la fornisce,
// documento e note; si toglie dopo la conferma (resta traccia nel registro attività).
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { documentiDi } from "@/server/moduli/documenti";
import { leggiVoce } from "@/server/moduli/immobili";
import { Dialogo, IntestazionePagina, Pulsante } from "@/ui";
import { eliminaVoceAzione } from "../../../azioni";
import { eUuid, NOMI_SEZIONI } from "../../../valori";
import { ModuloVoce } from "../ModuloVoce";

export const metadata: Metadata = { title: "Voce della check list" };

export default async function PaginaVoce({ params }: { params: Promise<{ id: string; voce: string }> }) {
  const utente = await richiediInterno();
  const { id, voce: idVoce } = await params;
  if (!eUuid(id) || !eUuid(idVoce)) notFound();
  const voce = await leggiVoce(utente, idVoce);
  if (!voce) notFound();
  // Un indirizzo con l'immobile sbagliato porta a quello giusto.
  if (voce.beneId !== id) redirect(`/immobili/${voce.beneId}/checklist/${voce.id}`);
  const documenti = await documentiDi(utente, { beneId: id });

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: voce.codice, href: `/immobili/${id}` },
          { etichetta: "Check list", href: `/immobili/${id}#checklist` },
        ]}
        sopratitolo={NOMI_SEZIONI[voce.sezione]}
        titolo={voce.voce}
        sottotitolo={`${voce.codice} · ${voce.nome}`}
        azioni={
          <Dialogo
            titolo={`Togliere «${voce.voce}»?`}
            descrizione="La voce esce dalla check list. Il documento collegato, se c'è, resta tra i documenti dell'immobile."
            apri={{ etichetta: "Togli la voce", variante: "pericolo" }}
            azioni={
              <Pulsante type="submit" form="togli-voce" variante="pericolo">
                Togli la voce
              </Pulsante>
            }
          >
            <form id="togli-voce" action={eliminaVoceAzione}>
              <input type="hidden" name="idVoce" value={voce.id} />
              <input type="hidden" name="bene" value={id} />
              <p>Resta traccia nel registro attività. Se serve di nuovo, si aggiunge con «Aggiungi voce».</p>
            </form>
          </Dialogo>
        }
      />
      <ModuloVoce
        beneId={id}
        idVoce={voce.id}
        iniziali={{
          voce: voce.voce,
          stato: voce.stato,
          data: voce.data ?? "",
          fornitore: voce.fornitore ?? "",
          documentoId: voce.documentoId ?? "",
          note: voce.note ?? "",
        }}
        documenti={documenti.map((d) => ({ valore: d.id, etichetta: d.titolo }))}
      />
    </>
  );
}
