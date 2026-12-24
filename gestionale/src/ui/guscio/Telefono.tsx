"use client";
// Il guscio sul telefono e sul tablet: i pulsanti della barra in alto, il pannello del menu
// (un <dialog> modale: tiene il fuoco dentro, si chiude con Esc; sul telefono è un foglio che sale
// dal basso, sul tablet una barra che entra da sinistra) e la barra in basso con le pagine di
// ogni giorno più «Altro». Il pannello si chiude da solo quando si cambia pagina.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icona } from "../icone";
import { iniziali, voceAttiva, type Ruolo, type SezioneVisibile, type VoceVisibile } from "../navigazione";
import { CollegamentoSicurezza, ModuloEsci, Persona, RicercaGlobale, type AzioneEsci } from "./condivisi";
import { MenuLaterale } from "./MenuSezioni";
import stili from "./Guscio.module.css";

export const ID_PANNELLO = "pannello-menu";
const ID_RICERCA_PANNELLO = "ricerca-pannello";

/** Apre il pannello del menu; con `cerca` mette il cursore nel campo di ricerca. */
function apriPannello(cerca = false) {
  const pannello = document.getElementById(ID_PANNELLO);
  if (!(pannello instanceof HTMLDialogElement) || pannello.open) return;
  pannello.showModal();
  if (cerca) document.getElementById(ID_RICERCA_PANNELLO)?.focus();
}

/** In alto a destra: la lente (solo telefono) e il menu con la sigla di chi è entrato. */
export function PulsantiTelefono({ nome }: { nome: string }) {
  return (
    <div className={stili.pulsantiTelefono}>
      <button type="button" className={`${stili.pulsanteTondo} ${stili.pulsanteCerca}`} onClick={() => apriPannello(true)} aria-haspopup="dialog" aria-controls={ID_PANNELLO}>
        <Icona nome="cerca" />
        <span className="solo-lettori">Cerca</span>
      </button>
      <button type="button" className={stili.pulsanteMenu} onClick={() => apriPannello()} aria-haspopup="dialog" aria-controls={ID_PANNELLO}>
        <Icona nome="menu" dimensione={18} />
        <span className={stili.siglaScura} aria-hidden="true">
          {iniziali(nome)}
        </span>
        <span className="solo-lettori">Menu</span>
      </button>
    </div>
  );
}

export interface PannelloMenuProps {
  sezioni: SezioneVisibile[];
  utente: { nome: string; ruolo: Ruolo; id?: string };
  esci: AzioneEsci;
  ricerca?: string;
  alias?: Record<string, string>;
}

export function PannelloMenu({ sezioni, utente, esci, ricerca, alias }: PannelloMenuProps) {
  const rif = useRef<HTMLDialogElement>(null);
  const percorso = usePathname();

  // Cambiata pagina: il pannello si chiude (è un elemento del DOM, non uno stato di React).
  useEffect(() => {
    rif.current?.close();
  }, [percorso]);

  return (
    <dialog
      id={ID_PANNELLO}
      ref={rif}
      className={stili.pannello}
      aria-label="Menu"
      // Un clic sul velo (fuori dal pannello) lo chiude.
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) evento.currentTarget.close();
      }}
    >
      <div className={stili.pannelloTesta}>
        <span className={`marchio ${stili.marchio}`}>Ragoni Group</span>
        <button type="button" className={stili.pannelloChiudi} onClick={() => rif.current?.close()}>
          <Icona nome="chiudi" />
          <span className="solo-lettori">Chiudi</span>
        </button>
      </div>
      <div className={stili.pannelloCorpo}>
        <RicercaGlobale id={ID_RICERCA_PANNELLO} valore={ricerca} />
        <nav aria-label="Menu principale">
          <MenuLaterale sezioni={sezioni} alias={alias} prefisso="pannello" />
        </nav>
      </div>
      <div className={stili.pannelloPiede}>
        <p className={stili.pannelloChi}>
          <Persona nome={utente.nome} ruolo={utente.ruolo} />
        </p>
        <div className={stili.pannelloAzioni}>
          <CollegamentoSicurezza className={stili.pannelloAzione} />
          <ModuloEsci esci={esci} utenteId={utente.id} className={stili.pannelloAzione} />
        </div>
      </div>
    </dialog>
  );
}

export interface BarraRapidaProps {
  voci: VoceVisibile[];
  alias?: Record<string, string>;
}

/** Le pagine di ogni giorno a portata di pollice, più «Altro» che apre tutto il menu. Solo sul telefono. */
export function BarraRapida({ voci, alias }: BarraRapidaProps) {
  const percorso = usePathname();
  const attiva = voceAttiva(alias?.[percorso] ?? percorso, [{ voci }]);
  return (
    <nav className={stili.rapida} aria-label="Accesso rapido" data-solo-schermo>
      {voci.map((voce) => (
        <Link key={voce.href} href={voce.href} className={stili.rapidaVoce} aria-current={voce.href === attiva ? "page" : undefined}>
          <span className={stili.rapidaIcona}>
            <Icona nome={voce.icona ?? "documenti"} dimensione={22} />
          </span>
          {voce.breve}
        </Link>
      ))}
      {/* Fuori dalle pagine della barra si è in una di quelle di «Altro»: lo si vede dal segno. */}
      <button type="button" className={stili.rapidaVoce} data-attiva={attiva === null ? "" : undefined} onClick={() => apriPannello()} aria-haspopup="dialog" aria-controls={ID_PANNELLO}>
        <span className={stili.rapidaIcona}>
          <Icona nome="puntini" dimensione={22} />
        </span>
        Altro
      </button>
    </nav>
  );
}
