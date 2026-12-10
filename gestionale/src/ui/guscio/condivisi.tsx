// Pezzi del guscio usati sia dal server (barra in alto) sia dal pannello del telefono (client).
// Niente hook e niente API del server: si disegnano uguali da tutte e due le parti (il conteggio
// del lavoro in sospeso prima di «Esci» sta in ModuloUscita, che è un componente del browser).
import Link from "next/link";
import { Icona } from "../icone";
import { PERCORSI_GUSCIO } from "../navigazione";
import { ModuloUscita } from "./ModuloUscita";
import stili from "./Guscio.module.css";

/** Dove va «Esci»: un indirizzo (il modulo fa POST lì) oppure una Server Action. */
export type AzioneEsci = string | ((dati: FormData) => void | Promise<void>);

export function RicercaGlobale({ id, valore, className }: { id: string; valore?: string; className?: string }) {
  return (
    <form role="search" action={PERCORSI_GUSCIO.cerca} method="get" className={className ? `${stili.ricerca} ${className}` : stili.ricerca}>
      <label htmlFor={id} className="solo-lettori">
        Cerca nel gestionale
      </label>
      <Icona nome="cerca" dimensione={18} className={stili.ricercaIcona} />
      <input
        id={id}
        className={stili.ricercaCampo}
        type="search"
        name="q"
        defaultValue={valore}
        placeholder="Cerca immobili, codici, persone e documenti"
        autoComplete="off"
        enterKeyHint="search"
        spellCheck={false}
      />
      <kbd className={stili.ricercaTasto} aria-hidden="true">
        /
      </kbd>
    </form>
  );
}

/**
 * «Esci» è sempre un modulo POST: un collegamento GET si potrebbe aprire da un'altra pagina.
 * Con utenteId, prima di uscire avvisa se sul telefono ci sono foto o bozze del sopralluogo di
 * quella persona, che l'uscita cancella (ModuloUscita).
 */
export function ModuloEsci({ esci, utenteId, className }: { esci: AzioneEsci; utenteId?: string; className?: string }) {
  return (
    <ModuloUscita esci={esci} utenteId={utenteId}>
      <button type="submit" className={className}>
        <Icona nome="esci" dimensione={18} />
        Esci
      </button>
    </ModuloUscita>
  );
}

export function CollegamentoSicurezza({ className }: { className?: string }) {
  return (
    <Link href={PERCORSI_GUSCIO.sicurezza} className={className}>
      <Icona nome="utente" dimensione={18} />
      Sicurezza
    </Link>
  );
}
