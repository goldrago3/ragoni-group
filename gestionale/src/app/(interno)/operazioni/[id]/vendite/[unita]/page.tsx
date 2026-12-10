// Un'unità in vendita: il modulo per aggiornarla (stato, date, prezzo del rogito, acquirente) e,
// con conferma, l'eliminazione.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { contattiPerScelta, operazioneBreve, unitaDaId } from "@/server/moduli/operazioni";
import { Dialogo, EtichettaStato, IntestazionePagina, Pulsante } from "@/ui";
import { ModuloUnita } from "../../../_parti/ModuloUnita";
import { eliminaUnitaAzione } from "../../../azioni";
import { eUuid, NOMI_STATI_UNITA, opzioniContatti, testoImporto, testoNumero, TONI_STATI_UNITA } from "../../../valori";

export const metadata: Metadata = { title: "Unità in vendita" };

export default async function PaginaUnita({ params }: { params: Promise<{ id: string; unita: string }> }) {
  const utente = await richiediInterno();
  const { id, unita: unitaId } = await params;
  if (!eUuid(id) || !eUuid(unitaId)) notFound();
  const [op, unita] = await Promise.all([operazioneBreve(utente, id), unitaDaId(utente, id, unitaId)]);
  if (!op || !unita) notFound();
  const contatti = await contattiPerScelta(utente, [unita.acquirenteId]);
  const ritorno = `/operazioni/${id}/vendite`;
  const modulo = `elimina-unita-${unita.id}`;
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Operazioni", href: "/operazioni" },
          { etichetta: op.codice, href: `/operazioni/${id}` },
          { etichetta: "Vendite", href: ritorno },
        ]}
        titolo={unita.nome}
        sottotitolo={`${op.codice} · ${op.nome}`}
        sopratitolo={<EtichettaStato tono={TONI_STATI_UNITA[unita.stato]}>{NOMI_STATI_UNITA[unita.stato]}</EtichettaStato>}
        azioni={
          <Dialogo
            titolo={`Eliminare «${unita.nome}»?`}
            descrizione="L'unità esce dalle vendite e dai totali. Non si può annullare."
            apri={{ etichetta: "Elimina", variante: "filo" }}
            azioni={
              <Pulsante type="submit" form={modulo} variante="pericolo">
                Elimina l&apos;unità
              </Pulsante>
            }
          >
            <form id={modulo} action={eliminaUnitaAzione}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="unita" value={unita.id} />
            </form>
          </Dialogo>
        }
      />
      <ModuloUnita
        operazioneId={id}
        unitaId={unita.id}
        contatti={opzioniContatti(contatti)}
        iniziali={{
          nome: unita.nome,
          mq: testoNumero(unita.mq),
          prezzoAtteso: testoImporto(unita.prezzoAtteso),
          prezzoListino: testoImporto(unita.prezzoListino),
          stato: unita.stato,
          prezzoVendita: testoImporto(unita.prezzoVendita),
          acquirenteId: unita.acquirenteId ?? "",
          dataProposta: unita.dataProposta ?? "",
          dataPreliminare: unita.dataPreliminare ?? "",
          dataRogito: unita.dataRogito ?? "",
          note: unita.note ?? "",
        }}
        annulla={ritorno}
      />
    </>
  );
}
