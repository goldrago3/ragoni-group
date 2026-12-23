// Il guscio delle pagine interne. Schermo largo: barra laterale color cementina con il nome, il
// menu per gruppi e, in fondo, chi è entrato con l'uscita; in alto l'intestazione fissa con la
// ricerca. Telefono: barra compatta in alto con la tessera «R», la lente e il menu; in basso le
// pagine di ogni giorno più «Altro», che apre tutto il menu come un foglio.
// Va messo una volta sola, nel layout delle pagine interne:
//
//   // app/(interno)/layout.tsx
//   export default async function Layout({ children }: { children: React.ReactNode }) {
//     const utente = await utenteCorrente();   // nome, ruolo e id
//     return <Guscio utente={utente} esci={esci}>{children}</Guscio>;
//   }
import Link from "next/link";
import type { ReactNode } from "react";
import { PERCORSI_GUSCIO, vociPerRuolo, vociRapide, type Ruolo } from "../navigazione";
import { AiutiGuscio } from "./AiutiGuscio";
import { ModuloEsci, Persona, RicercaGlobale, Tessera, type AzioneEsci } from "./condivisi";
import { FotoInCaricamento } from "./FotoInCaricamento";
import { MenuLaterale } from "./MenuSezioni";
import { BarraRapida, PannelloMenu, PulsantiTelefono } from "./Telefono";
import stili from "./Guscio.module.css";

export type { AzioneEsci } from "./condivisi";

const ID_RICERCA = "ricerca-globale";

export interface UtenteGuscio {
  nome: string;
  ruolo: Ruolo;
  /** Chi è: serve a «Esci» per contare le sue foto e bozze del sopralluogo rimaste sul telefono. */
  id?: string;
}

export interface GuscioProps {
  utente: UtenteGuscio;
  children: ReactNode;
  /** Avvisi che valgono per tutte le pagine, sopra il contenuto: <Avviso variante="striscia">Parametri di esempio…</Avviso>. */
  avvisi?: ReactNode;
  /** Il testo già cercato, per riempire il campo nella pagina dei risultati. */
  ricerca?: string;
  /** Dove va «Esci»: un indirizzo (POST) o una Server Action. */
  esci?: AzioneEsci;
  /** Un'etichetta nell'intestazione che dice dove si è, per esempio «Demo, dati inventati». */
  ambiente?: string;
  /** Indirizzi da trattare come un'altra voce del menu: { "/cerca": "/" }. */
  alias?: Record<string, string>;
}

export function Guscio({ utente, children, avvisi, ricerca, esci = "/esci", ambiente, alias }: GuscioProps) {
  const sezioni = vociPerRuolo(utente.ruolo);
  const rapide = vociRapide(utente.ruolo);
  const casa = sezioni[0]?.voci[0]?.href ?? "/";

  return (
    <div className={stili.guscio}>
      <a className="salta" href="#contenuto">
        Vai al contenuto
      </a>

      <div className={stili.laterale} data-solo-schermo>
        {/* Il nome (porta alla pagina iniziale) e le sezioni sono la navigazione principale. */}
        <nav aria-label="Menu principale" className={stili.lateraleNav}>
          <div className={stili.lateraleTesta}>
            <Link href={casa} className={`marchio ${stili.marchio}`}>
              Ragoni Group
            </Link>
          </div>
          <div className={stili.lateraleMenu}>
            <MenuLaterale sezioni={sezioni} alias={alias} />
          </div>
        </nav>
        <div className={stili.persona}>
          <Link href={PERCORSI_GUSCIO.sicurezza} className={stili.personaChi} title="Il tuo accesso e la sicurezza">
            <Persona nome={utente.nome} ruolo={utente.ruolo} />
          </Link>
          <ModuloEsci esci={esci} utenteId={utente.id} className={stili.personaEsci} soloIcona />
        </div>
      </div>

      <div className={stili.colonna}>
        <header className={stili.barra} data-solo-schermo>
          <Link href={casa} className={stili.tesseraLink}>
            <Tessera />
            <span className="solo-lettori">Ragoni Group</span>
          </Link>
          <RicercaGlobale id={ID_RICERCA} valore={ricerca} className={stili.ricercaBarra} />
          <div className={stili.barraDestra}>
            {ambiente ? (
              <p className={stili.ambiente}>
                <span>{ambiente}</span>
              </p>
            ) : null}
            <PulsantiTelefono nome={utente.nome} />
          </div>
        </header>

        <FotoInCaricamento utenteId={utente.id} />

        {avvisi ? (
          <section className={stili.avvisi} aria-label="Avvisi">
            {avvisi}
          </section>
        ) : null}

        <main id="contenuto" className={stili.contenuto} tabIndex={-1}>
          {children}
        </main>
      </div>

      <BarraRapida voci={rapide} alias={alias} />
      <PannelloMenu sezioni={sezioni} utente={utente} esci={esci} ricerca={ricerca} alias={alias} />
      <AiutiGuscio idRicerca={ID_RICERCA} />
    </div>
  );
}
