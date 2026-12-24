// Scelta della password nuova dopo il link di recupero: si apre solo nella sessione aperta dal
// link, finché vale il suo permesso (lo ricontrolla l'azione, scegliPassword). Con l'app di
// autenticazione attiva serve prima il codice: il link da solo non scavalca la seconda verifica.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { servizioAccesso } from "@/server/auth";
import { permessoDaLink } from "@/server/auth/accesso";
import { sceltaPasswordNuova } from "../../azioni";
import { ModuloPassword } from "../../ModuloPassword";
import stili from "../../accesso.module.css";

export const metadata: Metadata = { title: "Scegli la password nuova" };

const QUI = "/accesso/nuova-password/scegli";

export default async function PaginaSceltaPassword() {
  const sessione = await servizioAccesso().leggiSessione();
  // Chi è entrato con la password la cambia da Sicurezza, scrivendo quella attuale: qui no.
  if (!sessione || !(await permessoDaLink(sessione, "recupero"))) redirect("/accesso/nuova-password?errore=link");
  if (sessione.mfaAttiva && sessione.aal !== "aal2") redirect(`/accesso/verifica?da=${encodeURIComponent(QUI)}`);

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Scegli la password nuova</h1>
        <p>Per {sessione.email}. Salvandola esci da tutti i dispositivi, poi rientri con la password nuova.</p>
      </div>
      <ModuloPassword azione={sceltaPasswordNuova} pulsante="Salva la password" email={sessione.email} />
    </>
  );
}
