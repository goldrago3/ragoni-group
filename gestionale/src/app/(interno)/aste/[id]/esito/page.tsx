// L'esito della gara di un lotto in corsa (tra i vivi o in watchlist): com'è finita, che cosa
// abbiamo fatto e, se non è aggiudicata, come prosegue (esperimento dopo, stesso esperimento se
// rinviata, o chiuso). L'esito va nell'archivio; il lotto si chiude o passa avanti con le nuove
// date. Un lotto nuovo o scartato va prima promosso o messo in watchlist (da qui, con un tocco):
// così non finisce tra i vivi di nascosto.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaLotto, type LottoConConti } from "@/server/moduli/aste";
import { Avviso, Dato, ElencoDati, EtichettaStima, Importo, IntestazionePagina, Pulsante, Riquadro, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../../_parti/NomeImmobile";
import { cambiaCensimentoAzione } from "../../azioni";
import { ModuloEsito } from "../../_parti/ModuloEsito";
import { AvvisoParametri, MinimaConTriage } from "../../_parti/parti";
import { inCorsa, NOMI_PASSAGGIO, ordinale, testoProcedura } from "../../_parti/regole";
import stili from "../../aste.module.css";

export const metadata: Metadata = { title: "Esito della gara" };

/** Un lotto che non è in corsa: perché l'esito non si registra e, se si può, il comando che lo rimette in corsa. */
function FuoriCorsa({ lotto }: { lotto: LottoConConti }) {
  const torna = (
    <Pulsante href={`/aste/${lotto.id}`} variante="secondario" dimensione="piccolo">
      Torna al lotto
    </Pulsante>
  );
  if (lotto.censimento === "chiuso") {
    return (
      <Avviso tipo="info" titolo="Il lotto è chiuso" azioni={torna}>
        Il suo esito è già nell&apos;archivio. Se la procedura riparte, riapri il lotto dalla sua scheda.
      </Avviso>
    );
  }
  // Dopo il comando si torna qui, con il messaggio, pronti a registrare l'esito.
  const comandi = (
    <form action={cambiaCensimentoAzione} className={stili.comandi}>
      <input type="hidden" name="lotto" value={lotto.id} />
      <input type="hidden" name="torna" value={`/aste/${lotto.id}/esito`} />
      <Pulsante type="submit" name="verso" value="promosso" dimensione="piccolo">
        {NOMI_PASSAGGIO.promosso.comando}
      </Pulsante>
      <Pulsante type="submit" name="verso" value="watchlist" variante="secondario" dimensione="piccolo">
        {NOMI_PASSAGGIO.watchlist.comando}
      </Pulsante>
      {torna}
    </form>
  );
  return (
    <Avviso tipo="info" titolo={lotto.censimento === "scartato" ? "Il lotto è scartato" : "Il lotto è tra i nuovi del censimento"} azioni={comandi}>
      {lotto.censimento === "scartato" && lotto.motivoScarto ? <p>Scartato perché: {lotto.motivoScarto}</p> : null}
      <p>
        L&apos;esito si registra per i lotti che seguiamo: promuovilo tra i lotti vivi o mettilo in watchlist, poi registra
        com&apos;è finita la gara.
      </p>
    </Avviso>
  );
}

export default async function PaginaEsitoLotto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaLotto(utente, id);
  if (!scheda) notFound();
  const { lotto, parametri: conti } = scheda;
  const procedura = testoProcedura(lotto);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Aste", href: "/aste" },
          { etichetta: procedura ?? lotto.codice, href: `/aste/${lotto.id}` },
        ]}
        sopratitolo={<NomeImmobile beneId={lotto.beneId} codice={lotto.codice} nome={lotto.nome} />}
        titolo={`Esito del ${ordinale(lotto.esperimento)} esperimento`}
        sottotitolo="Va nell'archivio degli esiti e nelle statistiche."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {inCorsa(lotto.censimento) ? (
          <>
            <AvvisoParametri parametri={conti} />
            <Riquadro
              titolo="La gara di questo lotto"
              piede={
                <p className={stili.oppure}>
                  Nostro max e prezzo limite vengono dal max veloce o dal Calcolo ROI. <EtichettaStima />
                </p>
              }
            >
              <ElencoDati colonne={2}>
                <Dato termine="Prezzo base" numero>
                  <Importo valore={lotto.prezzoBase} decimali={0} />
                </Dato>
                <Dato termine="Offerta minima" numero>
                  <MinimaConTriage lotto={lotto} />
                </Dato>
                <Dato termine="Nostro max" numero nota="Resta nell'esito com'è oggi">
                  <Importo valore={lotto.offertaMax} decimali={0} />
                </Dato>
                <Dato termine="Prezzo limite" numero>
                  <Importo valore={lotto.prezzoLimite} decimali={0} />
                </Dato>
              </ElencoDati>
            </Riquadro>
            <ModuloEsito
              lotto={{
                id: lotto.id,
                esperimento: lotto.esperimento,
                prezzoBase: lotto.prezzoBase,
                offertaMinima: lotto.offertaMinima,
                offertaMax: lotto.offertaMax,
                prezzoLimite: lotto.prezzoLimite,
                mq: lotto.mq,
              }}
              dataGara={lotto.dataAsta ? dataIso(lotto.dataAsta) : ""}
              dove={lotto.censimento === "watchlist" ? "watchlist" : "vivi"}
              frazioneMinima={conti.aste?.offertaMinima ?? null}
              ribasso={conti.aste?.ribasso ?? null}
              annulla={`/aste/${lotto.id}`}
            />
          </>
        ) : (
          <FuoriCorsa lotto={lotto} />
        )}
      </div>
    </>
  );
}
