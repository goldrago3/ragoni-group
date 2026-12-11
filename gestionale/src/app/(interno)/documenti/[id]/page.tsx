// La scheda di un documento: i dati, che cosa riguarda, chi lo vede (cliente, investitori,
// collaboratori, in parole e con gli avvisi se una casella non basta), le fatture che lo usano e lo
// storico. Il file si apre da /documenti/[id]/apri (link firmato di un minuto, annotato nel
// registro). Gli interni modificano i dati (?modifica=1); solo l'amministratore elimina, dopo la
// conferma. Un documento che chi guarda non vede, per lui non esiste (404).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatoData } from "@/lib/formato";
import { richiediUtente } from "@/server/contesto";
import { NOMI_TIPI_DOCUMENTO, TIPI_DOCUMENTO } from "@/server/documenti";
import { schedaDocumento, scelteCaricamento, type VoceLegame } from "@/server/moduli/archivio-documenti";
import { eInterno } from "@/server/ruoli";
import { Assente, Avviso, Colonne, Data, Dato, Dialogo, ElencoDati, IntestazionePagina, parametro, Pila, Pulsante, Riquadro, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../_parti/Storico";
import { eliminaDocumentoAzione } from "../_archivio/azioni";
import { ModuloModificaDocumento } from "../_archivio/ModuloModificaDocumento";
import { Legami } from "../_archivio/parti";
import { PERCORSO_ARCHIVIO, pesoFile, RUOLI_ARCHIVIO } from "../_archivio/tipi";
import { chiLoVede } from "../_archivio/visibilita";
import stili from "../_archivio/archivio.module.css";

export const metadata: Metadata = { title: "Documento" };

const NOMI_STORICO: Readonly<Record<string, string>> = {
  titolo: "Titolo",
  tipo: "Tipo",
  data_documento: "Data del documento",
  bene_id: "Immobile",
  operazione_id: "Operazione",
  cantiere_id: "Cantiere",
  contatto_id: "Persona",
  visibile_cliente: "Visibile al cliente",
  visibile_investitori: "Visibile agli investitori",
  visibile_collaboratori: "Visibile ai collaboratori",
  nome_file: "Nome del file",
};

function opzioniDa(voci: readonly VoceLegame[]) {
  return voci.map((v) => ({ valore: v.id, etichetta: v.codice ? `${v.codice} · ${v.nome}` : v.nome }));
}

export default async function PaginaDocumento({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_ARCHIVIO });
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const d = await schedaDocumento(utente, id);
  if (!d) notFound();

  const interno = eInterno(utente.ruolo);
  const inModifica = interno && parametro(parametri, "modifica") === "1";
  const scelte = inModifica ? await scelteCaricamento(utente) : null;
  const visibilita = chiLoVede(d);
  const indirizzo = `${PERCORSO_ARCHIVIO}/${d.id}`;
  const daFoto = d.sopralluogo_id ? "Foto di un sopralluogo." : d.diario_id ? "Foto del diario di cantiere." : null;

  return (
    <>
      <IntestazionePagina
        titolo={d.titolo}
        sopratitolo={NOMI_TIPI_DOCUMENTO[d.tipo]}
        sottotitolo={`${d.nome_file} · ${pesoFile(d.dimensione)}`}
        briciole={[{ etichetta: "Documenti" }, { etichetta: "Archivio", href: PERCORSO_ARCHIVIO }]}
        azioni={
          interno && !inModifica ? (
            <Pulsante href={`${indirizzo}?modifica=1`} variante="secondario" icona="matita">
              Modifica
            </Pulsante>
          ) : null
        }
        azionePrincipale={
          <Pulsante href={`${indirizzo}/apri`} prefetch={false} icona="scarica">
            Apri il file
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {inModifica && scelte ? (
          <Sezione titolo="Modifica i dati" descrizione="Il file resta quello: se è sbagliato, carica quello giusto ed elimina questo.">
            <ModuloModificaDocumento
              documento={{
                id: d.id,
                titolo: d.titolo,
                tipo: d.tipo,
                dataDocumento: d.data_documento,
                beneId: d.bene_id,
                operazioneId: d.operazione_id,
                cantiereId: d.cantiere_id,
                contattoId: d.contatto_id,
                visibileCliente: d.visibile_cliente,
                visibileInvestitori: d.visibile_investitori,
                visibileCollaboratori: d.visibile_collaboratori,
              }}
              tipi={TIPI_DOCUMENTO.filter((t) => utente.eAdmin || t !== "identita").map((t) => ({ valore: t, etichetta: NOMI_TIPI_DOCUMENTO[t] }))}
              scelte={{
                beni: opzioniDa(scelte.beni),
                operazioni: opzioniDa(scelte.operazioni),
                cantieri: opzioniDa(scelte.cantieri),
                persone: opzioniDa(scelte.persone),
              }}
              legamiBloccati={Boolean(d.sopralluogo_id || d.diario_id)}
              annulla={indirizzo}
            />
          </Sezione>
        ) : null}

        <Colonne schema="2-1">
          <Pila spazio="sezioni">
            <Sezione titolo="Dati">
              <ElencoDati colonne={2}>
                <Dato termine="Tipo">{NOMI_TIPI_DOCUMENTO[d.tipo]}</Dato>
                <Dato termine="Data del documento">{d.data_documento ? <Data valore={d.data_documento} /> : <Assente />}</Dato>
                <Dato termine="Caricato" nota={d.caricato_da_nome ? `da ${d.caricato_da_nome}` : undefined}>
                  <Data valore={d.creato_il} formato="data-ora" />
                </Dato>
                <Dato termine="Ultima modifica">
                  <Data valore={d.aggiornato_il} formato="data-ora" />
                </Dato>
                <Dato termine="File" nota={d.mime} largo>
                  {d.nome_file} · {pesoFile(d.dimensione)}
                </Dato>
                {interno ? (
                  <Dato termine="Impronta" nota="SHA-256: se il file cambiasse, non tornerebbe più." largo>
                    <code className={stili.impronta}>{d.impronta}</code>
                  </Dato>
                ) : null}
              </ElencoDati>
            </Sezione>

            <Sezione titolo="Riguarda" descrizione={daFoto ?? undefined}>
              <Legami documento={d} interno={interno} />
            </Sezione>

            {interno && d.fatture.length > 0 ? (
              <Sezione titolo="Fatture">
                <ul className={stili.elencoSemplice}>
                  {d.fatture.map((f) => (
                    <li key={f.id}>
                      <Link href={`/fatture/${f.id}`}>
                        Fattura {f.direzione === "attiva" ? "emessa" : "ricevuta"} {f.numero}
                      </Link>{" "}
                      del {formatoData(f.data)} · {f.ruolo === "xml" ? "il file FatturaPA" : "la copia in PDF"}
                    </li>
                  ))}
                </ul>
              </Sezione>
            ) : null}
          </Pila>

          <Riquadro titolo="Chi lo vede">
            <ul className={stili.elencoSemplice}>
              {visibilita.vedono.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
            {visibilita.avvisi.map((a) => (
              <Avviso key={a} tipo="attenzione">
                {a}
              </Avviso>
            ))}
            {interno && !inModifica && d.tipo !== "identita" ? (
              <p className={stili.nota}>
                <Link href={`${indirizzo}?modifica=1`}>Cambia chi lo vede</Link>
              </p>
            ) : null}
          </Riquadro>
        </Colonne>

        {utente.eAdmin ? (
          <Sezione titolo="Eliminare il documento" livello={2}>
            <p className={stili.nota}>
              Si toglie la scheda e il file dall&apos;archivio. Resta nel registro attività che c&apos;era e chi l&apos;ha tolto.
              {d.fatture.length > 0 ? " La fattura collegata resta, senza questo file." : ""}
            </p>
            <div className={stili.comandi}>
              <Dialogo
                titolo={`Eliminare «${d.titolo}»?`}
                apri={{ etichetta: "Elimina il documento", variante: "pericolo" }}
                descrizione="Scheda e file spariscono dall'archivio e non si recuperano."
                azioni={
                  <Pulsante type="submit" form="elimina-documento" variante="pericolo">
                    Elimina definitivamente
                  </Pulsante>
                }
              >
                <form id="elimina-documento" action={eliminaDocumentoAzione}>
                  <input type="hidden" name="documento" value={d.id} />
                </form>
              </Dialogo>
            </div>
          </Sezione>
        ) : null}

        {interno ? <Storico utente={utente} tabella="documenti" rigaId={d.id} nomi={NOMI_STORICO} /> : null}
      </div>
    </>
  );
}
