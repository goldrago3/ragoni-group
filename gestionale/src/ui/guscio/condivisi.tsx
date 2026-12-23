// Pezzi del guscio usati sia dal server (barra in alto, barra laterale) sia dal pannello del
// telefono (client). Niente hook e niente API del server: si disegnano uguali da tutte e due le
// parti (il conteggio del lavoro in sospeso prima di «Esci» sta in ModuloUscita, che è un
// componente del browser).
import Link from "next/link";
import { Icona, TRACCIATO_R } from "../icone";
import { iniziali, NOMI_RUOLI, PERCORSI_GUSCIO, type Ruolo } from "../navigazione";
import { ModuloUscita } from "./ModuloUscita";
import stili from "./Guscio.module.css";

/** Dove va «Esci»: un indirizzo (il modulo fa POST lì) oppure una Server Action. */
export type AzioneEsci = string | ((dati: FormData) => void | Promise<void>);

/**
 * La tessera del marchio: la «R» bianca sul rosso cementina, la stessa dell'icona del sito.
 * È un disegno, non un carattere: resta uguale anche prima che arrivi il carattere.
 */
export function Tessera({ className }: { className?: string }) {
  return (
    <svg className={className ? `${stili.tessera} ${className}` : stili.tessera} viewBox="0 0 64 64" width={36} height={36} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="17" fill="var(--cementina)" />
      <path fill="#fff" d={TRACCIATO_R} transform="translate(6.4 6.4) scale(0.8)" />
    </svg>
  );
}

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
      {/* La scorciatoia: Ctrl+K, ⌘K sul Mac (data-mac su <html>, lo mette AiutiGuscio). Vale anche «/». */}
      <span className={stili.ricercaTasti} aria-hidden="true">
        <kbd className={`${stili.tasto} ${stili.tastoMac}`}>⌘K</kbd>
        <kbd className={`${stili.tasto} ${stili.tastoAltri}`}>Ctrl K</kbd>
      </span>
    </form>
  );
}

/**
 * «Esci» è sempre un modulo POST: un collegamento GET si potrebbe aprire da un'altra pagina.
 * Con utenteId, prima di uscire avvisa se sul telefono ci sono foto o bozze del sopralluogo di
 * quella persona, che l'uscita cancella (ModuloUscita). Con soloIcona si vede solo il disegno:
 * la parola resta per i lettori di schermo e nel suggerimento.
 */
export function ModuloEsci({ esci, utenteId, className, soloIcona }: { esci: AzioneEsci; utenteId?: string; className?: string; soloIcona?: boolean }) {
  return (
    <ModuloUscita esci={esci} utenteId={utenteId}>
      <button type="submit" className={className} title={soloIcona ? "Esci" : undefined}>
        <Icona nome="esci" dimensione={18} />
        {soloIcona ? <span className="solo-lettori">Esci</span> : "Esci"}
      </button>
    </ModuloUscita>
  );
}

export function CollegamentoSicurezza({ className }: { className?: string }) {
  return (
    <Link href={PERCORSI_GUSCIO.sicurezza} className={className}>
      <Icona nome="scudo" dimensione={18} />
      Sicurezza
    </Link>
  );
}

/** Chi è entrato: la sigla, il nome e il ruolo. */
export function Persona({ nome, ruolo }: { nome: string; ruolo: Ruolo }) {
  return (
    <>
      <span className={stili.sigla} aria-hidden="true">
        {iniziali(nome)}
      </span>
      <span className={stili.personaTesto}>
        <span className={stili.personaNome}>{nome}</span>
        <span className={stili.personaRuolo}>{NOMI_RUOLI[ruolo]}</span>
      </span>
    </>
  );
}
