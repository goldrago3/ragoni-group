"use client";
// Le voci del menu, con la voce della pagina aperta segnata (aria-current). Sta nel client perché
// il guscio vive in un layout, che non si ridisegna quando si cambia pagina: l'indirizzo lo sa
// solo usePathname. Lo stesso menu serve la barra laterale e il pannello del telefono.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icona } from "../icone";
import { sezioniPerGruppo, voceAttiva, type SezioneVisibile } from "../navigazione";
import stili from "./Guscio.module.css";

export interface MenuSezioniProps {
  sezioni: SezioneVisibile[];
  /** Indirizzi da trattare come un'altra voce: { "/cerca": "/" }. */
  alias?: Record<string, string>;
  /** Distingue gli id quando il menu è due volte nella pagina (barra laterale e pannello). */
  prefisso?: string;
}

/** Una sezione con una voce sola dallo stesso nome (Oggi, Rubrica) è un collegamento diretto. */
function eDiretta(sezione: SezioneVisibile) {
  return sezione.voci.length === 1 && sezione.voci[0]?.etichetta === sezione.titolo;
}

function SoloLettura({ attiva }: { attiva: boolean }) {
  return attiva ? <span className="solo-lettori"> (solo lettura)</span> : null;
}

/**
 * Il menu: in cima le pagine di ogni giorno, poi i gruppi con il loro nome. Una sezione con più
 * voci si apre e si chiude (<details>: funziona anche senza JavaScript); ne resta aperta una
 * sola, e quando si cambia pagina si apre quella della pagina.
 */
export function MenuLaterale({ sezioni, alias, prefisso = "menu" }: MenuSezioniProps) {
  const percorso = usePathname();
  const attiva = voceAttiva(alias?.[percorso] ?? percorso, sezioni);
  const ramoDellaPagina = sezioni.find((sezione) => !eDiretta(sezione) && sezione.voci.some((voce) => voce.href === attiva))?.titolo ?? null;
  // Il ramo aperto è uno stato della persona finché resta sulla pagina; cambiata pagina, torna
  // quello della pagina (si aggiusta durante il disegno, senza un effetto).
  const [stato, setStato] = useState({ pagina: attiva, aperto: ramoDellaPagina });
  if (stato.pagina !== attiva) setStato({ pagina: attiva, aperto: ramoDellaPagina });
  const aperto = stato.pagina === attiva ? stato.aperto : ramoDellaPagina;

  return (
    <div className={stili.menu}>
      {sezioniPerGruppo(sezioni).map((gruppo, indice) => {
        const id = `${prefisso}-gruppo-${indice}`;
        return (
          <div key={gruppo.nome ?? "ogni-giorno"} className={stili.gruppo}>
            {gruppo.nome ? (
              <p className={stili.gruppoNome} id={id}>
                {gruppo.nome}
              </p>
            ) : null}
            <ul className={stili.elenco} aria-labelledby={gruppo.nome ? id : undefined}>
              {gruppo.sezioni.map((sezione) => {
                const prima = sezione.voci[0];
                if (prima && eDiretta(sezione)) {
                  return (
                    <li key={sezione.titolo}>
                      <Link href={prima.href} className={stili.sezione} aria-current={prima.href === attiva ? "page" : undefined}>
                        <Icona nome={sezione.icona} dimensione={18} className={stili.sezioneIcona} />
                        <span className={stili.sezioneNome}>{sezione.titolo}</span>
                      </Link>
                    </li>
                  );
                }
                const dentro = sezione.titolo === ramoDellaPagina;
                return (
                  <li key={sezione.titolo}>
                    <details
                      className={stili.ramo}
                      open={aperto === sezione.titolo}
                      onToggle={(evento) => {
                        const eAperto = evento.currentTarget.open;
                        setStato((prima) => {
                          if (eAperto) return prima.aperto === sezione.titolo ? prima : { ...prima, aperto: sezione.titolo };
                          return prima.aperto === sezione.titolo ? { ...prima, aperto: null } : prima;
                        });
                      }}
                    >
                      <summary className={stili.sezione} data-dentro={dentro ? "" : undefined}>
                        <Icona nome={sezione.icona} dimensione={18} className={stili.sezioneIcona} />
                        <span className={stili.sezioneNome}>{sezione.titolo}</span>
                        <Icona nome="giu" dimensione={14} className={stili.freccia} />
                      </summary>
                      <ul className={stili.voci}>
                        {sezione.voci.map((voce) => (
                          <li key={voce.href}>
                            <Link href={voce.href} className={stili.voce} aria-current={voce.href === attiva ? "page" : undefined}>
                              {voce.etichetta}
                              <SoloLettura attiva={voce.soloLettura} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
