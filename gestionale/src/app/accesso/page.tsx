// La pagina di accesso. In modalità dimostrativa c'è anche una nota in fondo al pannello, che si
// apre sulle persone di prova, con un pulsante per entrare come ciascuna (la password è scritta
// qui: non è un segreto, la modalità dimostrativa non può girare in produzione).
import { redirect } from "next/navigation";
import { Avviso, Icona, parametro, Pulsante, type Parametri } from "@/ui";
import { modalitaDemo } from "@/server/ambiente";
import { MESSAGGI } from "@/server/auth/accesso";
import { MOTIVO_SCADUTA } from "@/server/auth/scadenza";
import { utenteCorrente } from "@/server/contesto";
import { ELENCO_UTENTI_DEMO, PASSWORD_DEMO } from "@/server/demo/utenti";
import { casaDi, destinazioneSicura, eInterno } from "@/server/ruoli";
import { accediDimostrativo } from "./azioni";
import { ModuloAccesso } from "./ModuloAccesso";
import stili from "./accesso.module.css";

const ESITI: Record<string, { tipo: "successo" | "errore"; testo: string }> = {
  uscito: { tipo: "successo", testo: "Sei uscito dal gestionale." },
  "uscito-ovunque": { tipo: "successo", testo: "Sei uscito da tutti i dispositivi." },
  "password-cambiata": { tipo: "successo", testo: "Password cambiata. Entra con quella nuova." },
  "invito-accettato": { tipo: "successo", testo: "Password salvata. Entra con la tua email e la password scelta." },
};

const ERRORI: Record<string, string> = {
  sessione: MESSAGGI.sessione,
  troppi: MESSAGGI.troppi,
};

export default async function PaginaAccesso({ searchParams }: { searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const da = destinazioneSicura(parametro(parametri, "da"), "");

  // Chi è già dentro (con la seconda verifica, se serve) non ha niente da fare qui.
  const utente = await utenteCorrente();
  if (utente && (!eInterno(utente.ruolo) || utente.mfaAttiva) && (!utente.mfaAttiva || utente.aal === "aal2")) {
    redirect(destinazioneSicura(da, casaDi(utente.ruolo)));
  }

  const esito = ESITI[parametro(parametri, "esito") ?? ""];
  const errore = ERRORI[parametro(parametri, "errore") ?? ""];
  // Il proxy chiude le sessioni scadute (60 minuti senza attività o 12 ore) e manda qui con il motivo.
  const scaduta = parametro(parametri, "motivo") === MOTIVO_SCADUTA;
  const demo = modalitaDemo();

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Accedi</h1>
        <p>Con l&apos;email e la password del tuo invito. Amministratori e soci confermano con il codice dell&apos;app di autenticazione.</p>
      </div>
      {esito ? <Avviso tipo={esito.tipo} ruolo="status" titolo={esito.testo} /> : null}
      {errore ? <Avviso tipo="errore" ruolo="alert" titolo={errore} /> : null}
      {scaduta && !errore ? (
        <Avviso tipo="attenzione" ruolo="status" titolo="Sessione scaduta: entra di nuovo">
          Si esce da soli dopo un&apos;ora senza attività e comunque dopo 12 ore dall&apos;accesso.
        </Avviso>
      ) : null}
      <ModuloAccesso da={da || undefined} />

      {demo ? (
        <details className={stili.demo}>
          <summary className={stili.demoTitolo}>
            <span className={stili.demoSegno}>Demo</span>
            Scegli una persona di prova
            <Icona nome="giu" dimensione={18} className={stili.demoFreccia} />
          </summary>
          <div className={stili.demoCorpo}>
            <p className="piccolo grigio">
              I dati sono inventati. La password è la stessa per tutte le persone di prova:{" "}
              <strong className="cifre">{PASSWORD_DEMO}</strong>. Il codice della seconda verifica compare nella pagina successiva.
            </p>
            <ul className={stili.persone}>
              {ELENCO_UTENTI_DEMO.map((persona) => (
                <li key={persona.chiave} className={stili.persona}>
                  <div>
                    <div className={stili.personaNome}>{persona.nome}</div>
                    <div className={stili.personaRuolo}>
                      {persona.email}
                      <br />
                      {persona.descrizione}
                    </div>
                  </div>
                  <form action={accediDimostrativo}>
                    <input type="hidden" name="persona" value={persona.chiave} />
                    <input type="hidden" name="da" value={da} />
                    <Pulsante type="submit" variante="secondario" dimensione="piccolo" aria-label={`Entra come ${persona.nome}`}>
                      Entra
                    </Pulsante>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        </details>
      ) : null}
    </>
  );
}
