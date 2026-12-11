"use client";
// Un errore inatteso nell'area riservata, nella lingua della persona: il guscio dell'area gliela
// passa (useLinguaArea), perché questo componente gira nel browser senza i dati della pagina.
// Se la lingua non c'è (fuori dal guscio), il messaggio è in italiano e in inglese insieme.
// Nessun dettaglio tecnico: solo il codice che Next scrive anche nel registro del server.
import { codiceErrore } from "@/lib/errore-pagina";
import { Avviso, paroleArea, Pulsante, useLinguaArea } from "@/ui";

export default function ErroreArea({ error, retry }: { error: unknown; retry: () => void }) {
  const codice = codiceErrore(error);
  const lingua = useLinguaArea();
  const dettaglio = codice ? (
    <>
      {" "}
      <code>{codice}</code>
    </>
  ) : null;

  if (lingua) {
    const parole = paroleArea(lingua);
    return (
      <Avviso tipo="errore" titolo={parole.paginaNonAperta} azioni={<Pulsante onClick={() => retry()}>{parole.riprova}</Pulsante>}>
        {parole.riprovaTraPoco}
        {dettaglio}
      </Avviso>
    );
  }

  const [it, en] = [paroleArea("it"), paroleArea("en")];
  return (
    <Avviso
      tipo="errore"
      titolo={
        <>
          <span lang="it">{it.paginaNonAperta}</span> <span lang="en">{en.paginaNonAperta}</span>
        </>
      }
      azioni={
        <Pulsante onClick={() => retry()}>
          <span lang="it">{it.riprova}</span> · <span lang="en">{en.riprova}</span>
        </Pulsante>
      }
    >
      <span lang="it">{it.riprovaTraPoco}</span> <span lang="en">{en.riprovaTraPoco}</span>
      {dettaglio}
    </Avviso>
  );
}
