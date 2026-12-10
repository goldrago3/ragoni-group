// Seconda verifica: il codice dell'app di autenticazione, dopo la password.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Avviso, ModuloUscita, parametro, Pulsante, type Parametri } from "@/ui";
import { modalitaDemo } from "@/server/ambiente";
import { codiceDimostrativo } from "@/server/auth/demo";
import { utenteCorrente } from "@/server/contesto";
import { casaDi, destinazioneSicura, eInterno } from "@/server/ruoli";
import { ModuloCodice } from "../ModuloCodice";
import stili from "../accesso.module.css";

export const metadata: Metadata = { title: "Seconda verifica" };

export default async function PaginaVerifica({ searchParams }: { searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const da = destinazioneSicura(parametro(parametri, "da"), "");
  const utente = await utenteCorrente();
  if (!utente) redirect("/accesso?errore=sessione");
  if (!utente.mfaAttiva) {
    redirect(eInterno(utente.ruolo) ? `/accesso/mfa${da ? `?da=${encodeURIComponent(da)}` : ""}` : casaDi(utente.ruolo));
  }
  if (utente.aal === "aal2") redirect(destinazioneSicura(da, casaDi(utente.ruolo)));

  const codice = modalitaDemo() ? await codiceDimostrativo() : null;

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Seconda verifica</h1>
        <p>Apri l&apos;app di autenticazione sul telefono e scrivi il codice di sei cifre per {utente.email}.</p>
      </div>
      {codice ? (
        <Avviso tipo="info" titolo={`Dimostrazione: il codice di adesso è ${codice.slice(0, 3)} ${codice.slice(3)}`}>
          Vale circa un minuto. Se scade, ricarica la pagina.
        </Avviso>
      ) : null}
      <ModuloCodice da={da || undefined} />
      {/* Come «Esci» del guscio: un modulo POST verso /esci, che chiude la sessione e pulisce il browser
          (e prima avvisa se sul telefono restano foto o bozze del sopralluogo di questa persona). */}
      <ModuloUscita esci="/esci" utenteId={utente.id} className={stili.collegamenti}>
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
