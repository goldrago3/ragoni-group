// Un'attività del cronoprogramma: il modulo per correggerla e, con conferma, l'eliminazione.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { attivitaDaId, contattiPerScelta, operazioneBreve } from "@/server/moduli/operazioni";
import { Dialogo, IntestazionePagina, Pila, Pulsante } from "@/ui";
import { ModuloAttivita } from "../../../_parti/ModuloAttivita";
import { eliminaAttivitaAzione } from "../../../azioni";
import { eUuid, opzioniContatti } from "../../../valori";

export const metadata: Metadata = { title: "Attività del cronoprogramma" };

export default async function PaginaAttivita({ params }: { params: Promise<{ id: string; attivita: string }> }) {
  const utente = await richiediInterno();
  const { id, attivita: attivitaId } = await params;
  if (!eUuid(id) || !eUuid(attivitaId)) notFound();
  const [op, attivita] = await Promise.all([operazioneBreve(utente, id), attivitaDaId(utente, id, attivitaId)]);
  if (!op || !attivita) notFound();
  const contatti = await contattiPerScelta(utente, [attivita.responsabileId]);
  const ritorno = `/operazioni/${id}/cronoprogramma`;
  const modulo = `elimina-attivita-${attivita.id}`;
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Operazioni", href: "/operazioni" },
          { etichetta: op.codice, href: `/operazioni/${id}` },
          { etichetta: "Cronoprogramma", href: ritorno },
        ]}
        titolo={attivita.titolo}
        sottotitolo={`${op.codice} · ${op.nome}`}
        azioni={
          <Dialogo
            titolo={`Eliminare «${attivita.titolo}»?`}
            descrizione="L'attività esce dal cronoprogramma. Non si può annullare."
            apri={{ etichetta: "Elimina", variante: "filo" }}
            azioni={
              <Pulsante type="submit" form={modulo} variante="pericolo">
                Elimina l&apos;attività
              </Pulsante>
            }
          >
            <form id={modulo} action={eliminaAttivitaAzione}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="attivita" value={attivita.id} />
            </form>
          </Dialogo>
        }
      />
      <Pila spazio="sezioni">
        <ModuloAttivita
          operazioneId={id}
          attivitaId={attivita.id}
          contatti={opzioniContatti(contatti)}
          iniziali={{
            titolo: attivita.titolo,
            fase: attivita.fase ?? "",
            inizio: attivita.inizio ?? "",
            fine: attivita.fine ?? "",
            completamento: String(attivita.completamento),
            stato: attivita.stato,
            responsabileId: attivita.responsabileId ?? "",
            note: attivita.note ?? "",
          }}
          annulla={ritorno}
        />
      </Pila>
    </>
  );
}
