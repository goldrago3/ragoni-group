// Dopo il link dell'invito: la persona sceglie la password e il suo profilo nasce dall'invito.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { servizioAccesso } from "@/server/auth";
import { sceltaPasswordInvito } from "../../azioni";
import { ModuloPassword } from "../../ModuloPassword";
import stili from "../../accesso.module.css";

export const metadata: Metadata = { title: "Scegli la password" };

export default async function PaginaPasswordInvito() {
  // Qui il profilo non esiste ancora: basta la sessione aperta dal link.
  const sessione = await servizioAccesso().leggiSessione();
  if (!sessione) redirect("/accesso/invito?errore=link");

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Scegli la password</h1>
        <p>Per {sessione.email}. La userai insieme all&apos;email per entrare.</p>
      </div>
      <ModuloPassword azione={sceltaPasswordInvito} pulsante="Salva ed entra" email={sessione.email} />
    </>
  );
}
