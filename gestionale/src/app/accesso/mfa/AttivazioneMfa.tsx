"use client";
// Attivazione dell'app di autenticazione in due passi, con un'azione sola (passoMfa): «Inizia»
// chiede al server un segreto nuovo (QR e chiave da scrivere a mano), poi il primo codice lo
// conferma. Il segreto si crea solo con il pulsante, mai all'apertura della pagina.
import { useActionState } from "react";
import { Avviso, Campo, Pulsante } from "@/ui";
import { passoMfa } from "../azioni";
import type { StatoAttivazione } from "../tipi";
import stili from "../accesso.module.css";

/** La chiave a gruppi di quattro: si copia a mano senza perdere il segno. */
function aGruppi(segreto: string): string {
  return segreto.replace(/(.{4})/g, "$1 ").trim();
}

export function AttivazioneMfa({ da }: { da?: string }) {
  const [stato, invia, inCorso] = useActionState(passoMfa, { fase: "inizio" } as StatoAttivazione);

  if (stato.fase === "inizio") {
    return (
      <form action={invia} className={stili.modulo}>
        {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
        <input type="hidden" name="passo" value="inizia" />
        <ol className={stili.passi}>
          <li>
            <p>Installa sul telefono un&apos;app di autenticazione: Google Authenticator, Microsoft Authenticator, 1Password o simili.</p>
          </li>
          <li>
            <p>Premi «Inizia»: compare un codice QR da inquadrare con l&apos;app.</p>
          </li>
          <li>
            <p>Scrivi il codice di sei cifre che l&apos;app mostra.</p>
          </li>
        </ol>
        <div className={stili.comandi}>
          <Pulsante type="submit" pieno disabled={inCorso}>
            {inCorso ? "Preparazione…" : "Inizia"}
          </Pulsante>
        </div>
      </form>
    );
  }

  const { attivazione, codiceDimostrativo } = stato;
  return (
    <form action={invia} className={stili.modulo}>
      {stato.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={stato.messaggio} /> : null}
      <input type="hidden" name="passo" value="conferma" />
      <input type="hidden" name="da" value={da ?? ""} />
      <ol className={stili.passi}>
        <li>
          {attivazione.qr ? (
            <>
              <p>Inquadra il codice QR con l&apos;app.</p>
              {/* eslint-disable-next-line @next/next/no-img-element -- QR in data URI: niente da ottimizzare */}
              <img src={attivazione.qr} alt="Codice QR per l'app di autenticazione" className={stili.qr} width={180} height={180} />
            </>
          ) : (
            <p>
              Sul telefono: <a href={attivazione.indirizzo}>apri nell&apos;app di autenticazione</a>. Dal computer: scrivi a mano la
              chiave qui sotto nell&apos;app.
            </p>
          )}
          <p className="piccolo grigio">Chiave da scrivere a mano, se il QR non si legge:</p>
          <p className={stili.segreto}>{aGruppi(attivazione.segreto)}</p>
        </li>
        <li>
          {codiceDimostrativo ? (
            <p className="piccolo grigio">
              Dimostrazione: il codice di adesso è <strong className="cifre">{codiceDimostrativo}</strong>.
            </p>
          ) : null}
          <Campo
            etichetta="Codice di 6 cifre"
            nome="codice"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            className={stili.codice}
            required
            autoFocus
          />
        </li>
      </ol>
      <div className={stili.comandi}>
        <Pulsante type="submit" pieno disabled={inCorso}>
          {inCorso ? "Verifica in corso…" : "Attiva"}
        </Pulsante>
      </div>
    </form>
  );
}
