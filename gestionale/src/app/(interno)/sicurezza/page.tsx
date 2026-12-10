// Sicurezza: password, seconda verifica, uscita da tutti i dispositivi e, per chi lavora nel
// gestionale, i token con cui Claude legge e scrive i dati.
import type { Metadata } from "next";
import { richiediUtente } from "@/server/contesto";
import { eInterno } from "@/server/ruoli";
import { Dato, ElencoDati, EtichettaStato, IntestazionePagina, ModuloUscita, Pila, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloCambioPassword } from "./ModuloCambioPassword";
import stili from "./sicurezza.module.css";

export const metadata: Metadata = { title: "Sicurezza" };

const MESSAGGI = {
  password: {
    tipo: "successo",
    testo: "Password cambiata",
    dettaglio: "Le sessioni aperte sugli altri dispositivi sono state chiuse.",
  },
  mfa: { tipo: "successo", testo: "Seconda verifica attivata" },
} as const;

export default async function PaginaSicurezza({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["amministratore", "socio", "collaboratore"] }, "/sicurezza");
  const parametri = await searchParams;
  const interno = eInterno(utente.ruolo);

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina titolo="Sicurezza" sottotitolo={`${utente.nome} · ${utente.email}`} />
      <MessaggioFlash parametri={parametri} messaggi={MESSAGGI} />

      <Sezione titolo="Password" descrizione="Cambiandola, le sessioni aperte sugli altri dispositivi si chiudono.">
        <ModuloCambioPassword email={utente.email} />
      </Sezione>

      <Sezione titolo="Seconda verifica" descrizione="Il codice a sei cifre dell'app di autenticazione, chiesto a ogni accesso.">
        <Pila spazio="medio">
          <ElencoDati>
            <Dato termine="Stato">
              {utente.mfaAttiva ? (
                <EtichettaStato tono="positivo">Attiva</EtichettaStato>
              ) : (
                <EtichettaStato tono="attenzione">Non attiva</EtichettaStato>
              )}
            </Dato>
            {utente.mfaAttiva ? <Dato termine="Questa sessione">Verificata con il codice</Dato> : null}
          </ElencoDati>
          <p className={`grigio ${stili.testo}`}>
            {utente.mfaAttiva
              ? "Se cambi telefono o lo perdi, chiedi all'amministratore di azzerare la seconda verifica: al prossimo accesso la riattivi con il telefono nuovo."
              : interno
                ? "Per amministratore e soci è obbligatoria."
                : "Non è obbligatoria per il tuo ruolo, ma protegge l'accesso anche se qualcuno scopre la password."}
          </p>
          {!utente.mfaAttiva ? (
            <div>
              <Pulsante href="/accesso/mfa?da=/sicurezza" variante="secondario">
                Attiva la seconda verifica
              </Pulsante>
            </div>
          ) : null}
        </Pila>
      </Sezione>

      <Sezione
        titolo="Dispositivi"
        descrizione="Chiude la sessione su tutti i telefoni e i computer, compreso questo. Serve se hai perso un dispositivo o sei entrato da un computer non tuo."
      >
        {/* Come «Esci»: un modulo POST verso /esci (non una Server Action), così anche questo browser
            riceve Clear-Site-Data e butta cache e memoria del sito. Prima avvisa se sul telefono
            ci sono foto o bozze del sopralluogo non ancora salvate, che si perderebbero. */}
        <ModuloUscita esci="/esci" utenteId={utente.id} ovunque>
          <Pulsante type="submit" variante="pericolo">
            Esci da tutti i dispositivi
          </Pulsante>
        </ModuloUscita>
      </Sezione>

      {interno ? (
        <Sezione
          titolo="Accesso per Claude"
          descrizione="I token personali con cui Claude legge e scrive i dati del gestionale, con i tuoi stessi permessi. Non scrivono mai le Note mie."
        >
          <div>
            <Pulsante href="/impostazioni/token" variante="secondario">
              Gestisci i token
            </Pulsante>
          </div>
        </Sezione>
      ) : null}
    </Pila>
  );
}
