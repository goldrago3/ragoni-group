// Un'attività del cronoprogramma: nuova (indirizzo «nuova», solo interni) o esistente. Gli
// interni la scrivono tutta; la squadra del cantiere aggiorna stato, avanzamento e note di
// cantiere (funzione aggiorna_attivita_cantiere), anche dal telefono.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediUtente } from "@/server/contesto";
import { attivitaDi, personeOpzioni } from "@/server/moduli/cantieri";
import { Assente, Data, Dato, ElencoDati, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo } from "../../../_lib/campi";
import { indirizzoCantiere, NOMI_STATI_ATTIVITA } from "../../../_lib/nomi";
import { apriCantiere, idDallIndirizzo, RUOLI_CANTIERI } from "../../../_parti/accesso";
import { ModuloAttivita, ModuloAvanzamento } from "../../../_parti/ModuliCantiere";
import { Conferma, Stato } from "../../../_parti/parti";
import { TestaParte } from "../../../_parti/TestaCantiere";
import { eliminaAttivitaAzione } from "../../../azioni";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "Attività del cronoprogramma" };

export default async function PaginaAttivita({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; attivitaId: string }>;
  searchParams: Promise<Parametri>;
}) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id, attivitaId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno } = aperto;
  const nuova = attivitaId === "nuova";
  // Le attività nuove le scrivono gli interni.
  if (nuova && !interno) notFound();
  const cercata = nuova ? null : idDallIndirizzo(attivitaId);
  const [tutte, persone] = await Promise.all([attivitaDi(utente, c.id), interno ? personeOpzioni(utente, c.id) : Promise.resolve([])]);
  const attivita = cercata ? tutte.find((a) => a.id === cercata) : undefined;
  if (!nuova && !attivita) notFound();
  const elenco = indirizzoCantiere(c.id, "cronoprogramma");
  const altre = tutte.filter((a) => a.id !== attivita?.id).map((a) => ({ valore: a.id, etichetta: a.titolo }));
  const opzioniPersone = persone.map((p) => ({ valore: p.id, etichetta: p.nome }));

  return (
    <>
      <TestaParte
        aperto={aperto}
        parte="cronoprogramma"
        titolo={attivita ? attivita.titolo : "Nuova attività"}
        sottotitolo={attivita ? <Stato nome={NOMI_STATI_ATTIVITA[attivita.stato]} /> : undefined}
        azioni={
          interno && attivita ? (
            <Conferma
              id="elimina-attivita"
              titolo={`Togliere «${attivita.titolo}» dal cronoprogramma?`}
              descrizione="Le attività che dipendevano da questa restano, senza dipendenza."
              apri={{ etichetta: "Togli", variante: "secondario" }}
              conferma="Togli l'attività"
              azione={eliminaAttivitaAzione}
              campi={{ cantiereId: c.id, attivitaId: attivita.id }}
            />
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {attivita && !interno ? (
          <>
            <ElencoDati colonne={2}>
              <Dato termine="Fase">{attivita.fase ?? <Assente />}</Dato>
              <Dato termine="Chi la fa">{attivita.responsabile_nome ?? <Assente />}</Dato>
              <Dato termine="Inizio">
                <Data valore={attivita.inizio} />
              </Dato>
              <Dato termine="Fine">
                <Data valore={attivita.fine} />
              </Dato>
              {attivita.dipende_titolo ? <Dato termine="Dopo">{attivita.dipende_titolo}</Dato> : null}
            </ElencoDati>
            <Sezione titolo="Aggiorna l'avanzamento">
              <ModuloAvanzamento
                cantiereId={c.id}
                attivitaId={attivita.id}
                iniziali={{ completamento: String(attivita.completamento), stato: attivita.stato, note: attivita.note ?? "" }}
                annulla={elenco}
              />
            </Sezione>
          </>
        ) : (
          <ModuloAttivita
            cantiereId={c.id}
            attivitaId={attivita?.id}
            persone={opzioniPersone}
            altre={altre}
            iniziali={
              attivita
                ? {
                    titolo: attivita.titolo,
                    fase: attivita.fase ?? "",
                    inizio: attivita.inizio ?? "",
                    fine: attivita.fine ?? "",
                    completamento: inCampo(attivita.completamento),
                    stato: attivita.stato,
                    responsabileId: attivita.responsabile_id ?? "",
                    dipendeDa: attivita.dipende_da ?? "",
                    visibileCliente: attivita.visibile_cliente ? "1" : "",
                    note: attivita.note ?? "",
                  }
                : { stato: "da_fare", completamento: "0", inizio: c.inizio_effettivo ?? c.inizio_previsto ?? "" }
            }
            annulla={elenco}
          />
        )}
      </div>
    </>
  );
}
