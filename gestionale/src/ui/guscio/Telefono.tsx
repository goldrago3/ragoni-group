"use client";
// Il guscio sul telefono e sul tablet: i due pulsanti della barra in alto, il pannello del menu
// (un <dialog> modale: tiene il fuoco dentro, si chiude con Esc) e la barra rapida in basso.
// Il pannello si chiude da solo quando si cambia pagina.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icona } from "../icone";
import { NOMI_RUOLI, voceAttiva, type Ruolo, type SezioneVisibile, type VoceVisibile } from "../navigazione";
import { CollegamentoSicurezza, ModuloEsci, RicercaGlobale, type AzioneEsci } from "./condivisi";
import { IndiceMenu } from "./MenuSezioni";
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

export function PulsantiTelefono() {
  return (
    <div className={stili.pulsantiTelefono}>
      <button type="button" className={`${stili.pulsanteBarra} ${stili.pulsanteCerca}`} onClick={() => apriPannello(true)} aria-haspopup="dialog" aria-controls={ID_PANNELLO}>
        <Icona nome="cerca" />
        <span className="solo-lettori">Cerca</span>
      </button>
      <button type="button" className={stili.pulsanteBarra} onClick={() => apriPannello()} aria-haspopup="dialog" aria-controls={ID_PANNELLO}>
        <Icona nome="menu" />
        Menu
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
        <span className={`marchio ${stili.marchioBarra}`}>RAGONI GROUP</span>
        <button type="button" className={stili.pulsanteBarra} onClick={() => rif.current?.close()}>
          <Icona nome="chiudi" />
          Chiudi
        </button>
      </div>
      <div className={stili.pannelloCorpo}>
        <RicercaGlobale id={ID_RICERCA_PANNELLO} valore={ricerca} />
        <nav aria-label="Menu principale">
          <IndiceMenu sezioni={sezioni} alias={alias} />
        </nav>
        <div className={stili.pannelloUtente}>
          <p>
            <span className={stili.utenteNome}>{utente.nome}</span>
            <span className={stili.utenteRuolo}>{NOMI_RUOLI[utente.ruolo]}</span>
          </p>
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

/** Le voci più usate a portata di pollice, più «Menu». Solo sul telefono. */
export function BarraRapida({ voci, alias }: BarraRapidaProps) {
  const percorso = usePathname();
  const attiva = voceAttiva(alias?.[percorso] ?? percorso, [{ voci }]);
  return (
    <nav className={stili.rapida} aria-label="Accesso rapido" data-solo-schermo>
      {voci.map((voce) => (
        <Link key={voce.href} href={voce.href} className={stili.rapidaVoce} aria-current={voce.href === attiva ? "page" : undefined}>
          <Icona nome={voce.icona ?? "documenti"} dimensione={22} />
          {voce.breve}
        </Link>
      ))}
      <button type="button" className={stili.rapidaVoce} onClick={() => apriPannello()} aria-haspopup="dialog" aria-controls={ID_PANNELLO}>
        <Icona nome="menu" dimensione={22} />
        Menu
      </button>
    </nav>
  );
}
