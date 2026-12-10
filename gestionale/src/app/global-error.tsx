"use client";
// L'ultimo riparo: un errore nel layout radice. Sostituisce tutto il documento, quindi porta con sé
// html, body e foglio di stile di base. Nessun dettaglio tecnico.
import "@/ui/base.css";
import { codiceErrore } from "@/lib/errore-pagina";

export default function ErroreGlobale({ error, retry }: { error: unknown; retry: () => void }) {
  const codice = codiceErrore(error);
  return (
    <html lang="it">
      <body>
        <title>Errore | Ragoni Group</title>
        <main id="contenuto">
          <h1>Qualcosa non ha funzionato</h1>
          <p>
            Riprova tra poco.
            {codice ? (
              <>
                {" "}
                Codice: <code>{codice}</code>
              </>
            ) : null}
          </p>
          <button type="button" onClick={() => retry()}>
            Riprova
          </button>
        </main>
      </body>
    </html>
  );
}
