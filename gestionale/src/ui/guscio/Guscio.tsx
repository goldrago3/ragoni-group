// Il guscio delle pagine interne: menu laterale per sezioni, barra in alto con la ricerca globale
// e il menu dell'utente. Sul telefono: barra in alto, pannello del menu e barra rapida in basso.
// Va messo una volta sola, nel layout delle pagine interne:
//
//   // app/(interno)/layout.tsx
//   export default async function Layout({ children }: { children: React.ReactNode }) {
//     const utente = await utenteCorrente();   // nome, ruolo e id
//     return <Guscio utente={utente} esci={esci}>{children}</Guscio>;
//   }
import Link from "next/link";
import type { ReactNode } from "react";
import { Icona } from "../icone";
import { iniziali, NOMI_RUOLI, vociPerRuolo, vociRapide, type Ruolo } from "../navigazione";
import { AiutiGuscio } from "./AiutiGuscio";
import { CollegamentoSicurezza, ModuloEsci, RicercaGlobale, type AzioneEsci } from "./condivisi";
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
  /** Strisce fisse sopra il contenuto, per esempio <Avviso variante="striscia">Parametri di esempio…</Avviso>. */
  avvisi?: ReactNode;
  /** Il testo già cercato, per riempire il campo nella pagina dei risultati. */
  ricerca?: string;
  /** Dove va «Esci»: un indirizzo (POST) o una Server Action. */
  esci?: AzioneEsci;
  /** Una riga in fondo al menu laterale, per esempio «Dimostrazione: dati finti». */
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

      {/* Tutta la colonna è navigazione: marchio (la home), sezioni e la riga sull'ambiente. */}
      <nav aria-label="Menu principale" className={stili.laterale} data-solo-schermo>
        <div className={stili.lateraleTesta}>
          <Link href={casa} className={`marchio ${stili.marchio}`}>
            RAGONI GROUP
          </Link>
        </div>
        <div className={stili.lateraleMenu}>
          <MenuLaterale sezioni={sezioni} alias={alias} />
        </div>
        {ambiente ? <p className={stili.ambiente}>{ambiente}</p> : null}
      </nav>

      <div className={stili.colonna}>
        <header className={stili.barra} data-solo-schermo>
          <Link href={casa} className={`marchio ${stili.marchioBarra}`}>
            RAGONI GROUP
          </Link>
          <RicercaGlobale id={ID_RICERCA} valore={ricerca} className={stili.ricercaBarra} />
          <details className={stili.utente} data-tendina>
            <summary className={stili.utenteRiassunto}>
              <span className={stili.monogramma} aria-hidden="true">
                {iniziali(utente.nome)}
              </span>
              <span className={stili.utenteTesto}>
                <span className={stili.utenteNome}>{utente.nome}</span>
                <span className={stili.utenteRuolo}>{NOMI_RUOLI[utente.ruolo]}</span>
              </span>
              <Icona nome="giu" dimensione={14} className={stili.freccia} />
            </summary>
            <div className={stili.utenteTendina}>
              <CollegamentoSicurezza className={stili.tendinaVoce} />
              <ModuloEsci esci={esci} utenteId={utente.id} className={stili.tendinaVoce} />
            </div>
          </details>
          <PulsantiTelefono />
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
