// «Cronoprogramma»: le attività dell'operazione (pratiche, lavori, vendite) con inizio, fine,
// avanzamento e responsabile. Sullo schermo largo il diagramma nel tempo; sul telefono l'elenco
// con le barre di avanzamento (lo stesso elenco c'è anche sotto il diagramma, per chi non lo vede).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { attivitaOperazione, testataOperazione, type RigaAttivita } from "@/server/moduli/operazioni";
import { BarraAvanzamento, Data, EtichettaStato, GruppoKpi, Kpi, Percentuale, Pila, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Gantt } from "../../../cantieri/_parti/Gantt";
import { Testata } from "../../_parti/Testata";
import { avanzamentoAttivita, eUuid, inRitardo, NOMI_STATI_ATTIVITA, TONI_STATI_ATTIVITA } from "../../valori";
import stili from "../../operazioni.module.css";

export const metadata: Metadata = { title: "Cronoprogramma" };

function colonne(oggi: string): readonly Colonna<RigaAttivita>[] {
  return [
    {
      chiave: "titolo",
      titolo: "Attività",
      principale: true,
      cella: (a) => (
        <span className={stili.nomeCella}>
          {a.titolo}
          {a.fase ? <span className="grigio piccolo">{a.fase}</span> : null}
        </span>
      ),
    },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (a) =>
        inRitardo(a, oggi) ? (
          <EtichettaStato tono="negativo">In ritardo</EtichettaStato>
        ) : (
          <EtichettaStato tono={TONI_STATI_ATTIVITA[a.stato]}>{NOMI_STATI_ATTIVITA[a.stato]}</EtichettaStato>
        ),
    },
    {
      chiave: "periodo",
      titolo: "Periodo",
      cella: (a) =>
        a.inizio || a.fine ? (
          <>
            <Data valore={a.inizio} /> – <Data valore={a.fine} />
          </>
        ) : (
          <span className="grigio">Date mancanti</span>
        ),
    },
    {
      chiave: "avanzamento",
      titolo: "Avanzamento",
      larghezza: "larga",
      cella: (a) => (
        <BarraAvanzamento
          etichetta={`Avanzamento di ${a.titolo}`}
          valore={a.completamento / 100}
          testo={`${a.completamento}%`}
          tono={inRitardo(a, oggi) ? "negativo" : a.stato === "fatta" ? "positivo" : undefined}
          className={stili.avanzamento}
        />
      ),
    },
    { chiave: "responsabile", titolo: "Responsabile", cella: (a) => a.responsabile ?? "—" },
  ];
}

export default async function PaginaCronoprogramma({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();
  const attivita = await attivitaOperazione(utente, id);
  const oggi = dataIso(adesso());
  const a = avanzamentoAttivita(attivita, oggi);
  const inizi = attivita.map((x) => x.inizio).filter((d): d is string => d !== null).sort();
  const fini = attivita.map((x) => x.fine).filter((d): d is string => d !== null).sort();
  const nuova = (
    <Pulsante href={`/operazioni/${id}/cronoprogramma/nuova`} icona="piu">
      Nuova attività
    </Pulsante>
  );

  return (
    <>
      <Testata scheda={scheda} sezione="cronoprogramma" oggi={oggi} azionePrincipale={nuova} />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {attivita.length === 0 ? (
          <Vuoto titolo="Nessuna attività nel cronoprogramma" azione={nuova}>
            Scrivi le tappe dell&apos;operazione: pratiche in Comune, lavori, frazionamento al catasto, messa in vendita. Ognuna con inizio, fine e chi la
            segue.
          </Vuoto>
        ) : (
          <>
            <GruppoKpi etichetta="Avanzamento del cronoprogramma" colonne={4}>
              <Kpi etichetta="Avanzamento medio" valore={<Percentuale frazione={a.media} decimali={0} />} nota={`${a.fatte} di ${a.totale} attività fatte`} />
              <Kpi
                etichetta="In ritardo"
                valore={String(a.inRitardo)}
                tono={a.inRitardo > 0 ? "negativo" : "positivo"}
                giudizio={a.inRitardo > 0 ? "fine passata" : "nessuna"}
              />
              <Kpi etichetta="Bloccate" valore={String(a.bloccate)} tono={a.bloccate > 0 ? "attenzione" : undefined} />
              <Kpi
                etichetta="Periodo"
                valore={inizi[0] ? <Data valore={inizi[0]} /> : <span className="grigio">Mancante</span>}
                nota={fini.at(-1) ? <>fine prevista <Data valore={fini.at(-1)} /></> : "fine mancante"}
              />
            </GruppoKpi>
            <div className={stili.soloLargo}>
              <Sezione titolo="Nel tempo" livello={3}>
                <Gantt
                  attivita={attivita.map((x) => ({ id: x.id, titolo: x.titolo, inizio: x.inizio, fine: x.fine, completamento: x.completamento }))}
                  oggi={oggi}
                  estremi={[scheda.dataAcquisto, inizi[0] ?? null, fini.at(-1) ?? null]}
                />
              </Sezione>
            </div>
            <Tabella
              didascalia={`Attività di ${scheda.codice}`}
              colonne={colonne(oggi)}
              righe={attivita}
              chiave={(x) => x.id}
              collegamento={(x) => `/operazioni/${id}/cronoprogramma/${x.id}`}
            />
          </>
        )}
      </Pila>
    </>
  );
}
