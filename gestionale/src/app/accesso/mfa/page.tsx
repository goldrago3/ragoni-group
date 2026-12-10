// Attivazione obbligatoria della seconda verifica per amministratori e soci (e facoltativa per
// gli altri). Chi l'ha già attiva non la rifà da qui: se cambia telefono, l'amministratore la
// azzera e al prossimo accesso si riattiva.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Avviso, ModuloUscita, parametro, Pulsante, type Parametri } from "@/ui";
import { modalitaDemo } from "@/server/ambiente";
import { utenteCorrente } from "@/server/contesto";
import { casaDi, destinazioneSicura, eInterno } from "@/server/ruoli";
import stili from "../accesso.module.css";
import { AttivazioneMfa } from "./AttivazioneMfa";

export const metadata: Metadata = { title: "Attiva la seconda verifica" };

export default async function PaginaMfa({ searchParams }: { searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const da = destinazioneSicura(parametro(parametri, "da"), "");
  const utente = await utenteCorrente();
  if (!utente) redirect("/accesso?errore=sessione");
  if (utente.mfaAttiva) {
    redirect(utente.aal === "aal2" ? destinazioneSicura(da, casaDi(utente.ruolo)) : `/accesso/verifica${da ? `?da=${encodeURIComponent(da)}` : ""}`);
  }

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Attiva la seconda verifica</h1>
        <p>
          {eInterno(utente.ruolo)
            ? "Per amministratori e soci è obbligatoria: oltre alla password serve un codice che cambia ogni 30 secondi sul tuo telefono."
            : "Oltre alla password, un codice che cambia ogni 30 secondi sul tuo telefono."}
        </p>
      </div>
      {modalitaDemo() ? (
        <Avviso tipo="info" titolo="Dimostrazione">
          Dopo «Inizia» puoi usare un&apos;app di autenticazione vera con la chiave mostrata, oppure il codice che compare sopra il campo.
        </Avviso>
      ) : null}
      <AttivazioneMfa da={da || undefined} />
      {/* Come «Esci» del guscio: un modulo POST verso /esci, che chiude la sessione e pulisce il browser
          (e prima avvisa se sul telefono restano foto o bozze del sopralluogo di questa persona). */}
      <ModuloUscita esci="/esci" utenteId={utente.id} className={stili.collegamenti}>
        <span className="piccolo grigio">Non sei tu, o non hai il telefono a portata di mano?</span>
        <Pulsante type="submit" variante="filo" dimensione="piccolo">
          Esci
        </Pulsante>
      </ModuloUscita>
    </>
  );
}
