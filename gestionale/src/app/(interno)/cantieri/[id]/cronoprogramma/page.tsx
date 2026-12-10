// Il cronoprogramma del cantiere: le attività con inizio, fine e avanzamento, come diagramma nel
// tempo e come tabella (la stessa informazione, per chi non vede il disegno e sul telefono).
// Gli interni le scrivono; la squadra aggiorna stato e avanzamento (aggiorna_attivita_cantiere).
import type { Metadata } from "next";
import { richiediUtente } from "@/server/contesto";
import { attivitaDi, type Attivita } from "@/server/moduli/cantieri";
import { Assente, Data, GruppoKpi, Kpi, Percentuale, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere, NOMI_STATI_ATTIVITA } from "../../_lib/nomi";
import { apriCantiere, oggi, RUOLI_CANTIERI } from "../../_parti/accesso";
import { Gantt } from "../../_parti/Gantt";
import { Stato } from "../../_parti/parti";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Cronoprogramma" };

/** Doveva essere finita e non lo è. */
function inRitardo(a: Attivita, giorno: string): boolean {
  return a.stato !== "fatta" && a.fine !== null && a.fine < giorno;
}

function colonne(giorno: string): Colonna<Attivita>[] {
  return [
    {
      chiave: "titolo",
      titolo: "Attività",
      principale: true,
      larghezza: "larga",
      cella: (a) => (
        <span className={stili.rigaVoce}>
          <span>{a.titolo}</span>
          {a.fase || a.dipende_titolo ? (
            <span className={stili.rigaDettaglio}>
              {[a.fase, a.dipende_titolo ? `dopo «${a.dipende_titolo}»` : null].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </span>
      ),
    },
    { chiave: "inizio", titolo: "Inizio", larghezza: "stretta", cella: (a) => <Data valore={a.inizio} formato="breve" /> },
    {
      chiave: "fine",
      titolo: "Fine",
      larghezza: "stretta",
      cella: (a) => (
        <span className={inRitardo(a, giorno) ? stili.negativo : undefined}>
          <Data valore={a.fine} formato="breve" />
          {inRitardo(a, giorno) ? " (in ritardo)" : null}
        </span>
      ),
    },
    { chiave: "completamento", titolo: "Avanzamento", tipo: "numero", cella: (a) => <Percentuale frazione={a.completamento / 100} decimali={0} /> },
    { chiave: "responsabile", titolo: "Chi la fa", telefono: "nascondi", cella: (a) => a.responsabile_nome ?? <Assente /> },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (a) => <Stato nome={NOMI_STATI_ATTIVITA[a.stato]} /> },
  ];
}

export default async function PaginaCronoprogramma({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno } = aperto;
  const giorno = oggi();
  const attivita = await attivitaDi(utente, c.id);
  const fatte = attivita.filter((a) => a.stato === "fatta").length;
  const ritardo = attivita.filter((a) => inRitardo(a, giorno)).length;
  const bloccate = attivita.filter((a) => a.stato === "bloccata").length;
  const percorso = indirizzoCantiere(c.id, "cronoprogramma");
  const nuova = `${percorso}/nuova`;

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="cronoprogramma"
        azionePrincipale={
          interno ? (
            <Pulsante href={nuova} icona="piu">
              Aggiungi attività
            </Pulsante>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {attivita.length === 0 ? (
          <Vuoto
            titolo="Cronoprogramma vuoto"
            azione={
              interno ? (
                <Pulsante href={nuova} icona="piu">
                  Aggiungi la prima attività
                </Pulsante>
              ) : undefined
            }
          >
            {interno
              ? "Le attività del cantiere con inizio, fine e chi le fa: la squadra aggiorna l'avanzamento dal telefono."
              : "Ragoni non ha ancora scritto il cronoprogramma di questo cantiere."}
          </Vuoto>
        ) : (
          <>
            <GruppoKpi etichetta="Come vanno i tempi" colonne={3}>
              <Kpi etichetta="Attività fatte" valore={`${fatte} di ${attivita.length}`} />
              <Kpi etichetta="In ritardo" valore={String(ritardo)} tono={ritardo > 0 ? "negativo" : "positivo"} nota="Fine passata, non ancora fatte" />
              <Kpi etichetta="Bloccate" valore={String(bloccate)} tono={bloccate > 0 ? "attenzione" : undefined} />
            </GruppoKpi>
            <Gantt
              attivita={attivita}
              oggi={giorno}
              estremi={[c.inizio_effettivo ?? c.inizio_previsto, c.fine_effettiva ?? c.fine_prevista]}
            />
            <Sezione titolo="Attività" descrizione={interno ? undefined : "Tocca un'attività per aggiornare stato e avanzamento."}>
              <Tabella
                didascalia="Attività del cronoprogramma"
                colonne={colonne(giorno)}
                righe={attivita}
                chiave={(a) => a.id}
                collegamento={(a) => `${percorso}/${a.id}`}
                evidenzia={(a) => (inRitardo(a, giorno) ? "In ritardo" : a.stato === "bloccata" ? "Bloccata" : false)}
              />
            </Sezione>
          </>
        )}
      </div>
    </>
  );
}
