// La scheda dell'operazione, riepilogo: il percorso, i numeri che contano, i cinque gate, la check
// list del bene, il Calcolo ROI collegato, previsto e realizzato, i dati, le Note AI e lo storico.
// Cassa e soci, cronoprogramma, vendite, ripartizione e documenti hanno le loro schede.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno, utenteCorrente } from "@/server/contesto";
import {
  attivitaOperazione,
  calcoliCollegati,
  cassaOperazione,
  checklistDelBene,
  gateOperazione,
  operazioneBreve,
  parametriOperazione,
  testataOperazione,
  unitaOperazione,
} from "@/server/moduli/operazioni";
import { eInterno } from "@/server/ruoli";
import { Avviso, Colonne, GruppoKpi, Importo, Kpi, Percentuale, Pila, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NoteAi } from "../../_parti/NoteAi";
import { Storico } from "../../_parti/Storico";
import { CalcoloCollegatoSezione } from "../_parti/Calcoli";
import { RiepilogoChecklist } from "../_parti/Checklist";
import { Consuntivo } from "../_parti/Consuntivo";
import { DatiOperazione } from "../_parti/DatiOperazione";
import { SezioneGate } from "../_parti/Gate";
import { Percorso } from "../_parti/Percorso";
import { Testata } from "../_parti/Testata";
import { NOMI_COLONNE } from "../tipi";
import { avanzamentoAttivita, dopoAcquisto, eUuid, GATE, riepilogoGate, totaliVendite } from "../valori";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const utente = await utenteCorrente();
  if (!utente || !eInterno(utente.ruolo) || !eUuid(id)) return { title: "Operazione" };
  const op = await operazioneBreve(utente, id);
  return { title: op ? `${op.codice} · ${op.nome}` : "Operazione" };
}

export default async function PaginaOperazione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const oggi = dataIso(adesso());

  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();
  const [gate, cassa, unita, attivita, parametriConti, checklist, calcoli] = await Promise.all([
    gateOperazione(utente, id),
    cassaOperazione(utente, id),
    unitaOperazione(utente, id),
    attivitaOperazione(utente, id),
    parametriOperazione(utente),
    checklistDelBene(utente, scheda.beneId),
    calcoliCollegati(utente, scheda.beneId),
  ]);

  const g = riepilogoGate(gate);
  const vendite = totaliVendite(unita);
  const lavori = avanzamentoAttivita(attivita, oggi);
  const comprata = dopoAcquisto(scheda.stato) || (scheda.stato === "abbandonata" && scheda.prezzoAcquisto !== null);
  const stato = cassa?.stato ?? null;
  const fasiVendita = scheda.stato === "in_vendita" || scheda.stato === "chiusa";
  const mancaAcquisto = dopoAcquisto(scheda.stato) && scheda.struttura !== "cessione_preliminare" && (!scheda.dataAcquisto || scheda.prezzoAcquisto === null);
  const ultimaNota = scheda.note?.split("\n").filter((r) => r.startsWith("Abbandonata il")).at(-1);

  return (
    <>
      <Testata scheda={scheda} sezione="riepilogo" oggi={oggi} />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />

        {scheda.stato === "abbandonata" ? (
          <Avviso
            tipo="info"
            titolo="Operazione abbandonata"
            azioni={
              <Pulsante href={`/operazioni/${id}/stato?verso=da_offrire`} variante="secondario">
                Riprendi l&apos;operazione
              </Pulsante>
            }
          >
            {ultimaNota ?? "Il motivo non è scritto nelle note."}
          </Avviso>
        ) : (
          <Percorso scheda={scheda} />
        )}

        {mancaAcquisto ? (
          <Avviso
            tipo="attenzione"
            titolo="Mancano i dati del rogito"
            azioni={
              <Pulsante href={`/operazioni/${id}/modifica`} variante="secondario">
                Completa i dati
              </Pulsante>
            }
          >
            L&apos;operazione è oltre l&apos;acquisto ma mancano data del rogito o prezzo d&apos;acquisto: servono al consuntivo e alla durata.
          </Avviso>
        ) : null}

        {parametriConti.diEsempio.length > 0 ? (
          <Avviso tipo="attenzione" variante="striscia" titolo="Parametri di esempio">
            I parametri in vigore sono ancora di esempio ({parametriConti.diEsempio.join(", ")}): le stime fiscali sono indicative.
          </Avviso>
        ) : null}

        <GruppoKpi etichetta={`${scheda.codice} in numeri`} colonne={4}>
          {comprata ? (
            <Kpi etichetta="Prezzo d'acquisto" valore={<Importo valore={scheda.prezzoAcquisto} decimali={0} />} nota={scheda.dataAcquisto ? "al rogito" : "data del rogito mancante"} />
          ) : (
            <Kpi
              etichetta="Offerta"
              valore={<Importo valore={scheda.importoOfferta} decimali={0} />}
              nota={scheda.bene.offertaMax !== null ? <>offerta max <Importo valore={scheda.bene.offertaMax} decimali={0} /></> : "offerta max mancante"}
            />
          )}
          <Kpi
            etichetta="Gate chiusi"
            valore={`${g.chiusi} di ${GATE.length}`}
            tono={g.chiusi === GATE.length ? "positivo" : g.sospesi > 0 || comprata ? "attenzione" : "neutro"}
            giudizio={g.sospesi > 0 ? (g.sospesi === 1 ? "1 condizione sospensiva" : `${g.sospesi} condizioni sospensive`) : undefined}
            href="#gate"
          />
          <Kpi
            etichetta="Margine di cassa"
            valore={<Importo valore={stato?.margine ?? null} decimali={0} />}
            tono={stato && stato.margine !== null ? (stato.margine < 0 ? "negativo" : "positivo") : undefined}
            giudizio={stato && stato.serveCapitale ? "serve capitale" : undefined}
            nota={stato ? <>saldo <Importo valore={stato.saldo} decimali={0} /> · disponibile <Importo valore={stato.disponibile} decimali={0} /></> : "nessun salvadanaio"}
            href={`/operazioni/${id}/cassa`}
          />
          {fasiVendita || unita.length > 0 ? (
            <Kpi
              etichetta="Unità vendute"
              valore={unita.length > 0 ? `${vendite.vendute} di ${vendite.unita}` : <span className="grigio">Nessuna unità</span>}
              nota={vendite.realizzato !== null ? <>rogiti per <Importo valore={vendite.realizzato} decimali={0} /></> : "nessun rogito"}
              href={`/operazioni/${id}/vendite`}
            />
          ) : (
            <Kpi
              etichetta="Cronoprogramma"
              valore={<Percentuale frazione={lavori.media} decimali={0} />}
              tono={lavori.inRitardo > 0 ? "negativo" : undefined}
              giudizio={lavori.inRitardo > 0 ? `${lavori.inRitardo} in ritardo` : undefined}
              nota={lavori.totale > 0 ? `${lavori.fatte} di ${lavori.totale} attività fatte` : "nessuna attività"}
              href={`/operazioni/${id}/cronoprogramma`}
            />
          )}
        </GruppoKpi>

        <Colonne schema="2-1">
          <Pila spazio="sezioni">
            <SezioneGate operazioneId={id} stato={scheda.stato} gate={gate} />
            <RiepilogoChecklist beneId={scheda.beneId} voci={checklist} />
            <CalcoloCollegatoSezione beneId={scheda.beneId} calcoli={calcoli} />
            <Consuntivo
              cassa={cassa}
              calcolo={calcoli.definitivo ?? calcoli.preventivo}
              parametri={parametriConti}
              dataAcquisto={scheda.dataAcquisto}
              dataChiusura={scheda.dataChiusura}
              oggi={oggi}
            />
          </Pila>
          <Pila spazio="sezioni">
            <DatiOperazione scheda={scheda} />
            <NoteAi utente={utente} legame={{ operazioneId: id }} />
          </Pila>
        </Colonne>

        <Storico utente={utente} tabella="operazioni" rigaId={id} nomi={NOMI_COLONNE} />
      </Pila>
    </>
  );
}
