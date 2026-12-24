// Seconda verifica: il codice dell'app di autenticazione, dopo la password. E durante il recupero
// della password, per chi ha l'app: prima il codice, poi la password nuova. Quella sessione viene
// dal link dell'email e nel gestionale non entra (utenteCorrente la rifiuta): qui scrive il codice
// e torna a scegliere la password.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Avviso, ModuloUscita, parametro, Pulsante, type Parametri } from "@/ui";
import { modalitaDemo } from "@/server/ambiente";
import { sessioneDiRecupero } from "@/server/auth/accesso";
import { codiceDimostrativo } from "@/server/auth/demo";
import { utenteCorrente } from "@/server/contesto";
import { casaDi, destinazioneSicura, eInterno } from "@/server/ruoli";
import { ModuloCodice } from "../ModuloCodice";
import stili from "../accesso.module.css";

export const metadata: Metadata = { title: "Seconda verifica" };

const SCELTA_PASSWORD = "/accesso/nuova-password/scegli";

/** Chi deve scrivere il codice: la persona entrata con la password, o quella che sta recuperando la password. */
async function chiVerifica(daRichiesto: string): Promise<{ id: string; email: string; da: string }> {
  const utente = await utenteCorrente();
  if (utente) {
    if (!utente.mfaAttiva) {
      redirect(eInterno(utente.ruolo) ? `/accesso/mfa${daRichiesto ? `?da=${encodeURIComponent(daRichiesto)}` : ""}` : casaDi(utente.ruolo));
    }
    if (utente.aal === "aal2") redirect(destinazioneSicura(daRichiesto, casaDi(utente.ruolo)));
    return { id: utente.id, email: utente.email, da: daRichiesto };
  }
  const recupero = await sessioneDiRecupero();
  if (!recupero) redirect("/accesso?errore=sessione");
  // Senza app, o con il codice già scritto, non c'è niente da verificare: si sceglie la password.
  if (!recupero.mfaAttiva || recupero.aal === "aal2") redirect(SCELTA_PASSWORD);
  return { id: recupero.utenteId, email: recupero.email, da: SCELTA_PASSWORD };
}

export default async function PaginaVerifica({ searchParams }: { searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const chi = await chiVerifica(destinazioneSicura(parametro(parametri, "da"), ""));

  const codice = modalitaDemo() ? await codiceDimostrativo() : null;

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Seconda verifica</h1>
        <p>Apri l&apos;app di autenticazione sul telefono e scrivi il codice di sei cifre per {chi.email}.</p>
      </div>
      {codice ? (
        <Avviso tipo="info" titolo={`Dimostrazione: il codice di adesso è ${codice.slice(0, 3)} ${codice.slice(3)}`}>
          Vale circa un minuto. Se scade, ricarica la pagina.
        </Avviso>
      ) : null}
      <ModuloCodice da={chi.da || undefined} />
      {/* Come «Esci» del guscio: un modulo POST verso /esci, che chiude la sessione e pulisce il browser
          (e prima avvisa se sul telefono restano foto o bozze del sopralluogo di questa persona). */}
      <ModuloUscita esci="/esci" utenteId={chi.id} className={stili.collegamenti}>
        <span className="piccolo grigio">Non sei tu, o non hai il telefono?</span>
        <Pulsante type="submit" variante="filo" dimensione="piccolo">
          Esci
        </Pulsante>
      </ModuloUscita>
      <p className="piccolo grigio">
        Telefono perso o cambiato? Chiedi all&apos;amministratore di azzerare la seconda verifica: al prossimo accesso la
        riattivi.
      </p>
    </>
  );
}
