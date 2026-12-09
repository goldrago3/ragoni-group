// Un flusso del calendario: previsto o fatto. Da fare: si segna fatto con data e importo veri
// (posizione firmata), si cambia il previsto, si cancella (con conferma). Fatto: si può annullare
// il pagamento (con conferma), e il flusso torna da fare.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaFlusso } from "@/server/moduli/investitori";
import { Assente, Avviso, Data, Dato, Dialogo, ElencoDati, Importo, IntestazionePagina, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { annullaFattoAzione, eliminaFlussoAzione } from "../../azioni";
import { EtichettaFlusso, NomeOperazione, NomePersona } from "../../parti";
import { comandoFatto, NOMI_FORMULE, NOMI_TIPI_FLUSSO, testoImporto, TIPI_PER_FORMULA } from "../../valori";
import { ModuloFatto } from "../ModuloFatto";
import { ModuloFlusso } from "../ModuloFlusso";
import stili from "../../investitori.module.css";

export const metadata: Metadata = { title: "Flusso" };

export default async function PaginaFlusso({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaFlusso(utente, id);
  if (!scheda) notFound();
  const { flusso: f, posizione: p } = scheda;
  const oggi = dataIso(adesso());
  const fatto = f.dataEffettiva !== null;
  const firmata = p.stato !== "bozza";
  const posizione = `/investitori/posizioni/${p.id}`;
  const comando = comandoFatto(f.tipo);
  // Il tipo che c'è resta tra le scelte anche se per la formula non avrebbe senso (dati vecchi).
  const tipi = TIPI_PER_FORMULA[p.formula].includes(f.tipo) ? TIPI_PER_FORMULA[p.formula] : [f.tipo, ...TIPI_PER_FORMULA[p.formula]];

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: p.contattoNome, href: `/investitori/${p.contattoId}` },
          { etichetta: `Posizione in ${p.operazioneCodice}`, href: posizione },
        ]}
        sopratitolo="Flusso"
        titolo={NOMI_TIPI_FLUSSO[f.tipo]}
        sottotitolo={`${p.contattoNome} in ${p.operazioneCodice} · ${NOMI_FORMULE[p.formula]}`}
        azioni={
          <Pulsante href={posizione} variante="secondario" icona="sinistra">
            Torna alla posizione
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <Sezione titolo="Il flusso" azioni={<EtichettaFlusso flusso={f} oggi={oggi} />}>
          <ElencoDati colonne={2} etichetta="Dati del flusso">
            <Dato termine="Persona">
              <NomePersona id={p.contattoId} nome={p.contattoNome} />
            </Dato>
            <Dato termine="Operazione">
              <NomeOperazione id={p.operazioneId} codice={p.operazioneCodice} nome={p.operazioneNome} />
            </Dato>
            <Dato termine="Data prevista">
              <Data valore={f.dataPrevista} />
            </Dato>
            <Dato termine="Importo previsto" numero>
              <Importo valore={f.importoPrevisto} decimali={2} />
            </Dato>
            <Dato termine="Data effettiva">{f.dataEffettiva ? <Data valore={f.dataEffettiva} /> : <Assente />}</Dato>
            <Dato termine="Importo effettivo" numero>
              {f.importoEffettivo !== null ? <Importo valore={f.importoEffettivo} decimali={2} /> : <Assente />}
            </Dato>
            <Dato termine="Note" largo>
              {f.note ? <p className={stili.nota}>{f.note}</p> : <Assente />}
            </Dato>
          </ElencoDati>
        </Sezione>

        {fatto ? (
          <Sezione titolo="Pagamento registrato" descrizione="Se data o importo sono sbagliati, annulla il pagamento e segnalo di nuovo.">
            <Dialogo
              titolo="Annullare il pagamento?"
              descrizione="Il flusso torna da fare: data e importo effettivi si tolgono. Lo storico resta nel registro attività."
              apri={{ etichetta: "Annulla il pagamento", variante: "pericolo" }}
              azioni={
                <Pulsante type="submit" form="modulo-annulla-flusso" variante="pericolo">
                  Annulla il pagamento
                </Pulsante>
              }
            >
              <form id="modulo-annulla-flusso" action={annullaFattoAzione}>
                <input type="hidden" name="id" value={f.id} />
                <p>
                  {NOMI_TIPI_FLUSSO[f.tipo]} di {p.contattoNome} in {p.operazioneCodice}: torna da fare, con il previsto di prima.
                </p>
              </form>
            </Dialogo>
          </Sezione>
        ) : (
          <>
            <Sezione titolo={`Segna «${comando}»`} descrizione="Con la data e l'importo veri: di norma quelli previsti.">
              {firmata ? (
                <ModuloFatto flussoId={f.id} comando={comando} oggi={oggi} iniziali={{ data: oggi, importo: testoImporto(f.importoPrevisto) }} />
              ) : (
                <Avviso
                  tipo="info"
                  titolo="La posizione è in bozza"
                  azioni={
                    <Pulsante href={`${posizione}/firma`} variante="secondario">
                      Firma la posizione
                    </Pulsante>
                  }
                >
                  Su una bozza i flussi sono solo previsti: si segnano fatti dopo la firma.
                </Avviso>
              )}
            </Sezione>

            <Sezione titolo="Cambia il previsto">
              <ModuloFlusso
                flussoId={f.id}
                tipi={tipi}
                conFatto={false}
                oggi={oggi}
                annulla={posizione}
                iniziali={{ tipo: f.tipo, dataPrevista: f.dataPrevista, importoPrevisto: testoImporto(f.importoPrevisto), note: f.note ?? "" }}
              />
            </Sezione>

            <Sezione titolo="Cancella il flusso" descrizione="Solo un flusso ancora da fare si cancella.">
              <Dialogo
                titolo="Cancellare il flusso?"
                descrizione="Non si può annullare."
                apri={{ etichetta: "Cancella il flusso", variante: "pericolo" }}
                azioni={
                  <Pulsante type="submit" form="modulo-elimina-flusso" variante="pericolo">
                    Cancella il flusso
                  </Pulsante>
                }
              >
                <form id="modulo-elimina-flusso" action={eliminaFlussoAzione}>
                  <input type="hidden" name="id" value={f.id} />
                  <p>
                    {NOMI_TIPI_FLUSSO[f.tipo]} di {p.contattoNome} in {p.operazioneCodice}, previsto per il <Data valore={f.dataPrevista} />: esce
                    dal calendario.
                  </p>
                </form>
              </Dialogo>
            </Sezione>
          </>
        )}
      </div>
    </>
  );
}
