// Un gate dell'operazione: che cosa verifica, com'è adesso (chi l'ha chiuso e quando) e il modulo
// per aggiornarlo. Chi chiude e quando lo scrive il database.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { contattiPerScelta, gateOperazione, operazioneDaId } from "@/server/moduli/operazioni";
import { Data, Dato, ElencoDati, EtichettaStato, IntestazionePagina, Pila } from "@/ui";
import { ModuloGate } from "../../../_parti/ModuloGate";
import { DESCRIZIONI_GATE, eGate, eUuid, NOMI_GATE, NOMI_STATI_GATE, opzioniContatti, TONI_STATI_GATE } from "../../../valori";

export const metadata: Metadata = { title: "Gate dell'operazione" };

export default async function PaginaGate({ params }: { params: Promise<{ id: string; gate: string }> }) {
  const utente = await richiediInterno();
  const { id, gate } = await params;
  if (!eUuid(id) || !eGate(gate)) notFound();
  const [op, righe] = await Promise.all([operazioneDaId(utente, id), gateOperazione(utente, id)]);
  if (!op) notFound();
  const riga = righe.find((r) => r.gate === gate);
  if (!riga) notFound();
  const contatti = await contattiPerScelta(utente, [riga.responsabileId]);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Operazioni", href: "/operazioni" },
          { etichetta: op.codice, href: `/operazioni/${id}#gate` },
        ]}
        titolo={NOMI_GATE[gate]}
        sottotitolo={`${op.codice} · ${op.nome}`}
        sopratitolo={<EtichettaStato tono={TONI_STATI_GATE[riga.stato]}>{NOMI_STATI_GATE[riga.stato]}</EtichettaStato>}
      />
      <Pila spazio="sezioni">
        <p>{DESCRIZIONI_GATE[gate]}</p>
        {riga.stato !== "aperto" ? (
          <ElencoDati>
            <Dato termine={riga.stato === "chiuso" ? "Chiuso da" : "Segnato da"}>{riga.chiusoDa ?? <span className="grigio">Non registrato</span>}</Dato>
            <Dato termine="Il">
              <Data valore={riga.chiusoIl} formato="data-ora" />
            </Dato>
          </ElencoDati>
        ) : null}
        <ModuloGate
          operazioneId={id}
          gate={gate}
          contatti={opzioniContatti(contatti)}
          iniziali={{ stato: riga.stato, responsabileId: riga.responsabileId ?? "", note: riga.note ?? "" }}
          annulla={`/operazioni/${id}#gate`}
        />
      </Pila>
    </>
  );
}
