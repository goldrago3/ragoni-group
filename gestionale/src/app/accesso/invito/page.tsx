// Il link dell'invito (dall'email). La pagina non consuma il link da sola: i programmi di posta
// aprono i link per controllarli, e un invito non deve bruciarsi così. Serve il pulsante.
import type { Metadata } from "next";
import { Avviso, parametro, Pulsante, type Parametri } from "@/ui";
import { MESSAGGI } from "@/server/auth/accesso";
import { apriInvito } from "../azioni";
import stili from "../accesso.module.css";

export const metadata: Metadata = { title: "Invito" };

export default async function PaginaInvito({ searchParams }: { searchParams: Promise<Parametri> }) {
  const parametri = await searchParams;
  const token = parametro(parametri, "token_hash") ?? "";
  const errore = parametro(parametri, "errore") === "link" || !token || parametro(parametri, "type") !== "invite";

  return (
    <>
      <div className={stili.testa}>
        <h1 className="titolo-1">Benvenuto</h1>
        <p>
          Sei stato invitato nel gestionale di Ragoni Group. Premi «Continua» e scegli la tua password.
          <br />
          <span lang="en">You have been invited to Ragoni Group&apos;s private area. Press «Continua» to choose your password.</span>
        </p>
      </div>
      {errore ? (
        <Avviso tipo="errore" ruolo="alert" titolo={MESSAGGI.invito} />
      ) : (
        <form action={apriInvito} className={stili.modulo}>
          <input type="hidden" name="token_hash" value={token} />
          <div className={stili.comandi}>
            <Pulsante type="submit" pieno>
              Continua
            </Pulsante>
          </div>
        </form>
      )}
    </>
  );
}
