"use client";
// La fine del sopralluogo: il giudizio (o «decido dopo») e l'ora di fine, che di norma è
// adesso. Prima di concludere si salva quello che il taccuino non ha ancora salvato; se ci sono
// foto ancora in caricamento lo si dice (continuano anche dopo, finché la pagina resta aperta).
// Lo stesso modulo corregge ore e giudizio di un sopralluogo concluso.
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { Avviso, BarraAzioni, CampoData, Pulsante, Scelta } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { concludiAzione } from "../azioni";
import { NOMI_CAMPI_CHIUSURA } from "../tipi";
import { conteggi } from "../_lib/coda";
import { GIUDIZI, INFO_GIUDIZI, perCampoOra, type Giudizio } from "../valori";
import { useFotoSopralluogo } from "./ContestoFoto";
import stili from "../sopralluogo.module.css";

const OPZIONI_GIUDIZIO = [
  ...GIUDIZI.map((giudizio) => ({ valore: giudizio, etichetta: INFO_GIUDIZI[giudizio].nome, descrizione: INFO_GIUDIZI[giudizio].descrizione })),
  { valore: "dopo", etichetta: "Decido dopo", descrizione: "Il giudizio si dà anche più tardi, da qui." },
];

export interface ModuloChiusuraProps {
  sopralluogoId: string;
  modo: "concludi" | "correggi";
  /** ISO. */
  inizio: string;
  /** ISO; null se manca. */
  fine: string | null;
  giudizio: Giudizio | null;
  /** Salva il taccuino prima di chiudere; true se è tutto salvato. */
  svuota: () => Promise<boolean>;
  /** Dove torna «Torna al riepilogo» (solo correggendo). */
  annulla?: string;
}

export function ModuloChiusura({ sopralluogoId, modo, inizio, fine, giudizio, svuota, annulla }: ModuloChiusuraProps) {
  const [stato, invia, inAttesa] = useActionState(concludiAzione, STATO_VUOTO);
  const { coda } = useFotoSopralluogo();
  const [preparazione, setPreparazione] = useState(false);
  const [problema, setProblema] = useState<string | null>(null);
  const [avvisato, setAvvisato] = useState(false);
  const { daCaricare } = conteggi(coda);
  const valori = stato.valori ?? {};
  const occupato = preparazione || inAttesa;
  const fotoInSospeso = modo === "concludi" && daCaricare > 0;

  function chiudi(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (occupato) return;
    // Con foto ancora in caricamento, il primo tocco avvisa e il secondo conclude.
    if (fotoInSospeso && !avvisato) {
      setAvvisato(true);
      return;
    }
    const dati = new FormData(evento.currentTarget);
    setProblema(null);
    setPreparazione(true);
    void svuota().then((salvato) => {
      setPreparazione(false);
      if (!salvato) {
        setProblema("Le ultime modifiche del taccuino non sono ancora salvate: controlla la connessione e riprova.");
        return;
      }
      startTransition(() => invia(dati));
    });
  }

  const testo = occupato ? "Salvo…" : modo === "correggi" ? "Salva ore e giudizio" : fotoInSospeso && avvisato ? "Concludi lo stesso" : "Concludi sopralluogo";

  return (
    <form action={invia} onSubmit={chiudi} noValidate className={stili.chiusura}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_CHIUSURA} />
      {problema ? (
        <Avviso tipo="errore" variante="striscia">
          {problema}
        </Avviso>
      ) : null}
      <input type="hidden" name="sopralluogo" value={sopralluogoId} />
      <input type="hidden" name="modo" value={modo} />
      <Scelta legenda="Com'è andata?" nome="giudizio" opzioni={OPZIONI_GIUDIZIO} valore={valori.giudizio ?? giudizio ?? undefined} errore={stato.errori?.giudizio} />
      {modo === "correggi" ? (
        <CampoData conOra etichetta="Inizio" nome="inizio" defaultValue={valori.inizio ?? perCampoOra(inizio)} errore={stato.errori?.inizio} larghezza="piena" />
      ) : null}
      <CampoData
        conOra
        etichetta="Fine"
        nome="fine"
        defaultValue={valori.fine ?? (modo === "correggi" ? perCampoOra(fine) : "")}
        aiuto={modo === "concludi" ? "Vuota vuol dire adesso." : "Vuota resta com'è."}
        errore={stato.errori?.fine}
        facoltativo
        larghezza="piena"
      />
      {fotoInSospeso && avvisato ? (
        <Avviso tipo="attenzione" variante="striscia" titolo={daCaricare === 1 ? "1 foto ancora in caricamento" : `${daCaricare} foto ancora in caricamento`}>
          Continuano anche dopo: resta su questa pagina finché non sono tutte caricate.
        </Avviso>
      ) : null}
      {modo === "concludi" ? (
        // Nel sopralluogo in corso la fascia in basso è di «Scatta foto»: qui il comando sta al suo
        // posto, largo quanto lo schermo, invece di una seconda barra che le finirebbe sotto.
        <Pulsante type="submit" disabled={occupato} icona="destra" iconaDopo pieno>
          {testo}
        </Pulsante>
      ) : (
        <BarraAzioni nota="Check list, chi c'era e note si salvano da sole.">
          {annulla ? (
            <Pulsante href={annulla} variante="secondario">
              Torna al riepilogo
            </Pulsante>
          ) : null}
          <Pulsante type="submit" disabled={occupato}>
            {testo}
          </Pulsante>
        </BarraAzioni>
      )}
    </form>
  );
}
