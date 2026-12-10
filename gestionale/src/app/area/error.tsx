"use client";
// Un errore inatteso nell'area riservata: il componente gira nel browser e non conosce la lingua
// della persona, quindi il messaggio è in italiano e in inglese. Nessun dettaglio tecnico.
import { codiceErrore } from "@/lib/errore-pagina";
import { Avviso, Pulsante } from "@/ui";

export default function ErroreArea({ error, retry }: { error: unknown; retry: () => void }) {
  const codice = codiceErrore(error);
  return (
    <Avviso
      tipo="errore"
      titolo={
        <>
          <span lang="it">La pagina non si è aperta.</span> <span lang="en">The page did not load.</span>
        </>
      }
      azioni={
        <Pulsante onClick={() => retry()}>
          <span lang="it">Riprova</span> · <span lang="en">Try again</span>
        </Pulsante>
      }
    >
      <span lang="it">Riprova tra poco.</span> <span lang="en">Please try again shortly.</span>
      {codice ? (
        <>
          {" "}
          <code>{codice}</code>
        </>
      ) : null}
    </Avviso>
  );
}
