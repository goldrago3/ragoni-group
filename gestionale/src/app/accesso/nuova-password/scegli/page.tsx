// Scelta della password nuova dopo il link di recupero. Con l'app di autenticazione attiva
// serve prima il codice: il link da solo non scavalca la seconda verifica.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { servizioAccesso } from "@/server/auth";
import { sceltaPasswordNuova } from "../../azioni";
import { ModuloPassword } from "../../ModuloPassword";
import stili from "../../accesso.module.css";

export const metadata: Metadata = { title: "Scegli la password nuova" };

const QUI = "/accesso/nuova-password/scegli";

export default async function PaginaSceltaPassword() {
  const sessione = await servizioAccesso().leggiSessione();
  if (!sessione) redirect("/accesso/nuova-password?errore=link");
  if (sessione.mfaAttiva && sessione.aal !== "aal2") redirect(`/accesso/verifica?da=${encodeURIComponent(QUI)}`);

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Scegli la password nuova</h1>
        <p>Per {sessione.email}. Salvandola, esci dagli altri dispositivi.</p>
      </div>
      <ModuloPassword azione={sceltaPasswordNuova} pulsante="Salva la password" email={sessione.email} />
    </>
  );
}
