// Il guscio dell'area riservata (investitori e clienti): più semplice di quello interno.
// Marchio, nome della persona, lingua, Esci; il menu è una fila di schede sul computer e una
// barra in basso sul telefono, dove arriva il pollice. Tutto in italiano o in inglese.
//
//   // app/area/layout.tsx
//   const persona = await personaCorrente();          // nome, ruolo, lingua
//   return <AreaGuscio persona={persona} lingua={persona.lingua}>{children}</AreaGuscio>;
import Link from "next/link";
import type { ReactNode } from "react";
import type { Lingua } from "@/lib/formato";
import { Icona } from "../icone";
import type { AzioneEsci } from "../guscio/condivisi";
import { CambioLingua } from "./CambioLingua";
import { paroleArea } from "./dizionario";
import { FornitoreLinguaArea } from "./LinguaArea";
import { NavArea, type ContatoriArea } from "./NavArea";
import { PERCORSI_AREA, vociArea, type RuoloArea } from "./navigazione";
import stili from "./AreaGuscio.module.css";

export interface PersonaArea {
  nome: string;
  ruolo: RuoloArea;
}

export interface AreaGuscioProps {
  persona: PersonaArea;
  lingua: Lingua;
  children: ReactNode;
  /** Dove va «Esci»: un indirizzo (POST) o una Server Action. */
  esci?: AzioneEsci;
  /** Indirizzo per cambiare lingua, con {lingua} e {torna} da riempire. */
  cambioLingua?: string;
  /** Strisce sopra il contenuto (Avviso variante="striscia"). */
  avvisi?: ReactNode;
  /** Indirizzi da trattare come un'altra voce: { "/area/operazioni/OP-04": "/area/operazioni" }. */
  alias?: Record<string, string>;
  /** I numeri accanto alle voci del menu: { avvisi: { numero: 3, testo: "3 nuovi" } }. */
  contatori?: ContatoriArea;
}

export function AreaGuscio({ persona, lingua, children, esci = PERCORSI_AREA.esci, cambioLingua = PERCORSI_AREA.lingua, avvisi, alias, contatori }: AreaGuscioProps) {
  const parole = paroleArea(lingua);
  const voci = vociArea(persona.ruolo, lingua);
  const testoEsci = (
    <>
      <Icona nome="esci" dimensione={18} />
      <span>{parole.esci}</span>
    </>
  );
  return (
    <div className={stili.area} lang={lingua}>
      <a className="salta" href="#contenuto">
        {parole.vaiAlContenuto}
      </a>
      <header className={stili.testa} data-solo-schermo>
        <div className={stili.testaRiga}>
          <Link href={PERCORSI_AREA.riepilogo} className={`marchio ${stili.marchio}`}>
            RAGONI GROUP
          </Link>
          <div className={stili.comandi}>
            <CambioLingua lingua={lingua} modello={cambioLingua} etichetta={parole.cambiaLingua} />
            {typeof esci === "string" ? (
              <form action={esci} method="post">
                <button type="submit" className={stili.esci}>
                  {testoEsci}
                </button>
              </form>
            ) : (
              <form action={esci}>
                <button type="submit" className={stili.esci}>
                  {testoEsci}
                </button>
              </form>
            )}
          </div>
        </div>
        <div className={stili.persona}>
          <p className={stili.nomeArea}>{parole.areaRiservata}</p>
          <p className={stili.nomePersona}>
            {persona.nome}
            <span className={stili.ruolo}>{persona.ruolo === "investitore" ? parole.investitore : parole.cliente}</span>
          </p>
        </div>
        <NavArea voci={voci} etichetta={parole.menuArea} alias={alias} contatori={contatori} variante="schede" />
      </header>
      {avvisi ? (
        <section className={stili.avvisi} aria-label={parole.avvisi}>
          {avvisi}
        </section>
      ) : null}
      <main id="contenuto" className={stili.contenuto} tabIndex={-1}>
        <FornitoreLinguaArea lingua={lingua}>{children}</FornitoreLinguaArea>
      </main>
      <footer className={stili.piede}>
        <p>{parole.contatti}</p>
      </footer>
      <NavArea voci={voci} etichetta={parole.menuArea} alias={alias} contatori={contatori} variante="barra" />
    </div>
  );
}
