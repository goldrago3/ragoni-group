// Dopo il link dell'invito: la persona sceglie la password e il suo profilo nasce dall'invito. Si
// apre solo nella sessione aperta dal link, finché vale il suo permesso (lo ricontrolla l'azione,
// accettaInvito).
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { servizioAccesso } from "@/server/auth";
import { permessoDaLink } from "@/server/auth/accesso";
import { sceltaPasswordInvito } from "../../azioni";
import { ModuloPassword } from "../../ModuloPassword";
import stili from "../../accesso.module.css";

export const metadata: Metadata = { title: "Scegli la password" };

export default async function PaginaPasswordInvito() {
  // Qui il profilo non esiste ancora: serve la sessione aperta dal link dell'invito.
  const sessione = await servizioAccesso().leggiSessione();
  if (!sessione || !(await permessoDaLink(sessione, "invito"))) redirect("/accesso/invito?errore=link");

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Scegli la password</h1>
        <p>Per {sessione.email}. Dopo averla salvata entri con questa email e la password scelta.</p>
      </div>
      <ModuloPassword azione={sceltaPasswordInvito} pulsante="Salva la password" email={sessione.email} />
    </>
  );
}
