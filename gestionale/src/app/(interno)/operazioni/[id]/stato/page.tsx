// «Cambia stato»: senza ?verso= l'elenco dei passaggi ammessi, ognuno con che cosa chiede; con
// ?verso= il modulo di quel passaggio (solo i dati che servono). Prima di chiudere, gli avvisi su
// unità non vendute, attività aperte e prospetto non salvato; prima dell'acquisto, i gate.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { attivitaOperazione, gateOperazione, testataOperazione, unitaOperazione } from "@/server/moduli/operazioni";
import { Avviso, EtichettaStato, IntestazionePagina, Pila, Pulsante, Riquadro, Vuoto, parametro, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloStato } from "../../_parti/ModuloStato";
import {
  avvisiChiusura,
  comandoPassaggio,
  eStatoOperazione,
  eUuid,
  NOMI_STATI,
  passaggiAmmessi,
  riepilogoGate,
  spiegazionePassaggio,
  testoImporto,
  TONI_STATI,
} from "../../valori";
import stili from "../../operazioni.module.css";

export const metadata: Metadata = { title: "Cambia stato" };

export default async function PaginaStatoOperazione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();
  const [gate, unita, attivita] = await Promise.all([gateOperazione(utente, id), unitaOperazione(utente, id), attivitaOperazione(utente, id)]);

  const ammessi = passaggiAmmessi(scheda.stato, scheda.struttura);
  const richiesto = parametro(parametri, "verso");
  const verso = richiesto && eStatoOperazione(richiesto) && ammessi.includes(richiesto) ? richiesto : null;
  const g = riepilogoGate(gate);
  const oggi = dataIso(adesso());
  const ritorno = `/operazioni/${id}`;

  const intestazione = (
    <IntestazionePagina
      briciole={[
        { etichetta: "Operazioni", href: "/operazioni" },
        { etichetta: scheda.codice, href: ritorno },
      ]}
      titolo={verso ? comandoPassaggio(scheda.stato, verso) : "Cambia stato"}
      sottotitolo={`${scheda.codice} · ${scheda.nome}`}
      sopratitolo={
        <>
          Ora: <EtichettaStato tono={TONI_STATI[scheda.stato]}>{NOMI_STATI[scheda.stato]}</EtichettaStato>
        </>
      }
    />
  );

  if (!verso) {
    return (
      <>
        {intestazione}
        <Pila spazio="sezioni">
          <MessaggioFlash parametri={parametri} />
          {richiesto ? (
            <Avviso tipo="attenzione" titolo="Passaggio non ammesso">
              Da «{NOMI_STATI[scheda.stato]}» non si passa a «{eStatoOperazione(richiesto) ? NOMI_STATI[richiesto] : richiesto}». Scegli uno dei passaggi qui sotto.
            </Avviso>
          ) : null}
          {ammessi.length === 0 ? (
            <Vuoto titolo="Nessun passaggio da qui" azione={<Pulsante href={ritorno}>Torna alla scheda</Pulsante>} />
          ) : (
            ammessi.map((v) => (
              <Riquadro
                key={v}
                titolo={comandoPassaggio(scheda.stato, v)}
                azioni={
                  <Pulsante href={`/operazioni/${id}/stato?verso=${v}`} variante={v === "abbandonata" ? "filo" : "secondario"} icona="destra">
                    Scegli
                  </Pulsante>
                }
              >
                <p className={stili.note}>
                  Verso «{NOMI_STATI[v]}». {spiegazionePassaggio(scheda.stato, v)}
                </p>
              </Riquadro>
            ))
          )}
          <p>
            <Link href={ritorno}>Torna alla scheda di {scheda.codice}</Link>
          </p>
        </Pila>
      </>
    );
  }

  const avvisi = verso === "chiusa" ? avvisiChiusura({ unita, attivita, ripartizioni: scheda.conteggi.ripartizioni }) : [];
  const iniziali: Record<string, string> = {
    dataOfferta: scheda.dataOfferta ?? oggi,
    importoOfferta: testoImporto(scheda.importoOfferta),
    dataPreliminare: scheda.dataPreliminare ?? "",
    dataAcquisto: scheda.dataAcquisto ?? "",
    prezzoAcquisto: testoImporto(scheda.prezzoAcquisto ?? scheda.importoOfferta),
    dataChiusura: oggi,
    motivo: "",
  };

  return (
    <>
      {intestazione}
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        <p className={stili.note}>{spiegazionePassaggio(scheda.stato, verso)}</p>
        {verso === "acquistata" && g.daChiudere.length > 0 ? (
          <Avviso
            tipo="attenzione"
            titolo="Prima dell'acquisto i gate devono essere chiusi"
            azioni={
              <Pulsante href={`${ritorno}#gate`} variante="secondario">
                Vai ai gate
              </Pulsante>
            }
          >
            Da chiudere: {g.daChiudere.join(", ")}. Una condizione sospensiva va sciolta prima del rogito.
          </Avviso>
        ) : null}
        {scheda.stato === "chiusa" && scheda.versioneApprovata !== null ? (
          <Avviso tipo="attenzione" titolo="Prospetto approvato">
            La versione {scheda.versioneApprovata} del prospetto di ripartizione è approvata: per riaprire l&apos;operazione l&apos;amministratore deve prima annullare
            l&apos;approvazione.
          </Avviso>
        ) : null}
        {avvisi.length > 0 ? (
          <Avviso tipo="info" titolo="Prima di chiudere">
            <ul>
              {avvisi.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Avviso>
        ) : null}
        <ModuloStato operazioneId={id} da={scheda.stato} verso={verso} iniziali={iniziali} annulla={ritorno} offertaMax={scheda.bene.offertaMax} />
      </Pila>
    </>
  );
}
