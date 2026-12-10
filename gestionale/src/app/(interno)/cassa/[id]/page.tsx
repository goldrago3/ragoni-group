// La scheda di un movimento, che è anche il suo modulo: si corregge qui. In alto che cosa fa alla
// banca (motore) e, se c'è, la riga dell'estratto conto a cui è abbinato: un movimento abbinato
// non si cancella e non cambia verso, perché la banca dice il contrario. In fondo lo storico.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { opzioniMovimento, schedaMovimento } from "@/server/moduli/cassa";
import { Assente, Avviso, Data, Dato, Dialogo, ElencoDati, Importo, IntestazionePagina, parametro, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../_parti/Storico";
import { EffettoBanca, EtichettePagamento, EtichettaTipo, SalvadanaiMovimento } from "../_parti/parti";
import { ModuloMovimento } from "../_parti/ModuloMovimento";
import { eliminaMovimentoAzione } from "../azioni";
import { NOMI_STORICO_MOVIMENTO } from "../tipi";
import { eUuid, ritornoCassa, testoImporto } from "../valori";
import stili from "../cassa.module.css";

export const metadata: Metadata = { title: "Movimento" };

export default async function PaginaMovimento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const m = eUuid(id) ? await schedaMovimento(utente, id) : null;
  if (!m) notFound(); // non esiste, o la RLS non lo fa vedere: per chi guarda è uguale
  const opzioni = await opzioniMovimento(utente, m.contatto_id);
  const torna = ritornoCassa(parametro(parametri, "torna"), "") || undefined;
  const indietro = torna ?? "/cassa";
  const idCancella = `cancella-${m.id}`;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Cassa", href: "/cassa" }]}
        sopratitolo={
          <span className={stili.etichette}>
            <EtichettaTipo tipo={m.tipo} />
            <EtichettePagamento tipo={m.tipo} fuoriBanca={m.fuori_banca} previsto={m.previsto} />
            <Data valore={m.data} />
          </span>
        }
        titolo={m.descrizione}
        azioni={
          m.abbinato ? undefined : (
            <Dialogo
              titolo="Cancellare il movimento?"
              apri={{ etichetta: "Cancella", variante: "secondario", icona: "chiudi" }}
              azioni={
                <Pulsante type="submit" form={idCancella} variante="pericolo">
                  Cancella il movimento
                </Pulsante>
              }
            >
              <form id={idCancella} action={eliminaMovimentoAzione}>
                <input type="hidden" name="id" value={m.id} />
                {torna ? <input type="hidden" name="torna" value={torna} /> : null}
              </form>
              <p>
                «{m.descrizione}» del <Data valore={m.data} />, <Importo valore={m.importo} />. Il saldo di «{m.salvadanaio.nome}» cambia, e non si torna
                indietro: il registro attività tiene traccia di chi l&apos;ha cancellato.
              </p>
            </Dialogo>
          )
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {m.riga ? (
          <Avviso
            tipo="info"
            titolo="Abbinato alla banca"
            azioni={
              <Pulsante href={`/cassa/estratti/${m.riga.estratto_id}?stato=abbinata`} variante="secondario" dimensione="piccolo">
                Apri l&apos;estratto
              </Pulsante>
            }
          >
            Riga del <Data valore={m.riga.data} /> in «{m.riga.nome_file}»: <Importo valore={m.riga.importo} segno />. Per cancellare il movimento, togli
            prima l&apos;abbinamento dall&apos;estratto.
          </Avviso>
        ) : null}

        <ElencoDati colonne={2} etichetta="Il movimento">
          <Dato termine="In banca" numero>
            <EffettoBanca effetto={m.effetto} fuoriBanca={m.fuori_banca} previsto={m.previsto} />
          </Dato>
          <Dato termine={m.arrivo ? "Da → verso" : "Salvadanaio"}>
            <SalvadanaiMovimento salvadanaio={m.salvadanaio} arrivo={m.arrivo} />
          </Dato>
          <Dato termine="Documento">
            {m.documento_id ? <a href={`/documenti/${m.documento_id}/apri`}>{m.documento_titolo ?? "Apri il documento"}</a> : <Assente />}
          </Dato>
          <Dato termine="Registrato">
            <Data valore={m.creato_il} formato="data-ora" />
            {m.creato_da_nome ? ` da ${m.creato_da_nome}` : ""}
          </Dato>
        </ElencoDati>

        <ModuloMovimento
          salvadanai={opzioni.salvadanai}
          persone={opzioni.persone}
          iniziali={{
            data: m.data,
            tipo: m.tipo,
            salvadanaio: m.salvadanaio_id,
            verso: m.verso_salvadanaio_id ?? "",
            voce: m.voce ?? "",
            persona: m.contatto_id ?? "",
            descrizione: m.descrizione,
            importo: testoImporto(m.importo),
            pagamento: m.previsto ? "previsto" : m.fuori_banca ? "tasca" : "banca",
            note: m.note ?? "",
          }}
          id={m.id}
          torna={torna}
          annulla={indietro}
          documento={m.documento_id ? { id: m.documento_id, titolo: m.documento_titolo ?? "documento" } : null}
          abbinato={m.abbinato}
        />

        <Storico utente={utente} tabella="movimenti" rigaId={m.id} nomi={NOMI_STORICO_MOVIMENTO} />
      </div>
    </>
  );
}
