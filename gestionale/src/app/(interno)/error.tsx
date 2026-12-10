"use client";
// Un errore inatteso in una pagina interna: lo stesso messaggio per tutti, senza dettagli tecnici.
// Il codice è l'impronta che Next scrive anche nel registro del server: basta quello per ritrovare
// l'errore. «Riprova» rifà la pagina sul server.
import { codiceErrore } from "@/lib/errore-pagina";
import { Avviso, IntestazionePagina, Pulsante } from "@/ui";

export default function ErrorePagina({ error, retry }: { error: unknown; retry: () => void }) {
  const codice = codiceErrore(error);
  return (
    <>
      <IntestazionePagina titolo="Qualcosa non ha funzionato" />
      <Avviso
        tipo="errore"
        titolo="La pagina non si è aperta."
        azioni={
          <>
            <Pulsante onClick={() => retry()}>Riprova</Pulsante>
            <Pulsante href="/" variante="secondario">
              Vai al cruscotto
            </Pulsante>
          </>
        }
      >
        Riprova tra poco. Se succede ancora, scrivilo a chi gestisce il gestionale
        {codice ? (
          <>
            {" "}
            con questo codice: <code>{codice}</code>
          </>
        ) : null}
        .
      </Avviso>
    </>
  );
}
