// L'esito della gara di un lotto vivo o in watchlist: com'è finita, che cosa abbiamo fatto e,
// se non è aggiudicata, come prosegue (esperimento dopo, stesso esperimento se rinviata, o chiuso).
// L'esito va nell'archivio; il lotto si chiude o passa avanti con le nuove date.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaLotto } from "@/server/moduli/aste";
import { Avviso, Dato, ElencoDati, Importo, IntestazionePagina, Pulsante, Riquadro } from "@/ui";
import { NomeImmobile } from "../../../_parti/NomeImmobile";
import { ModuloEsito } from "../../_parti/ModuloEsito";
import { AvvisoParametri, MinimaConTriage } from "../../_parti/parti";
import { ordinale, testoProcedura } from "../../_parti/regole";
import stili from "../../aste.module.css";

export const metadata: Metadata = { title: "Esito della gara" };

export default async function PaginaEsitoLotto({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaLotto(utente, id);
  if (!scheda) notFound();
  const { lotto, parametri: conti } = scheda;
  const aperto = lotto.censimento !== "chiuso" && lotto.censimento !== "scartato";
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
        {aperto ? (
          <>
            <AvvisoParametri parametri={conti} />
            <Riquadro titolo="La gara di questo lotto">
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
              seguitoIniziale={lotto.censimento === "watchlist" ? "watchlist" : "vivi"}
              frazioneMinima={conti.aste?.offertaMinima ?? null}
              ribasso={conti.aste?.ribasso ?? null}
              annulla={`/aste/${lotto.id}`}
            />
          </>
        ) : (
          <Avviso
            tipo="info"
            titolo={lotto.censimento === "chiuso" ? "Il lotto è chiuso" : "Il lotto è scartato"}
            azioni={
              <Pulsante href={`/aste/${lotto.id}`} variante="secondario" dimensione="piccolo">
                Torna al lotto
              </Pulsante>
            }
          >
            Un esito si registra solo per un lotto vivo o in watchlist: riapri il lotto o rimettilo tra i nuovi, poi registra l&apos;esito.
          </Avviso>
        )}
      </div>
    </>
  );
}
