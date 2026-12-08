"use client";
// Le voci del menu, con la voce della pagina aperta segnata (aria-current). Sta nel client perché
// il guscio vive in un layout, che non si ridisegna quando si cambia pagina: l'indirizzo lo sa
// solo usePathname.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icona } from "../icone";
import { voceAttiva, type SezioneVisibile } from "../navigazione";
import stili from "./Guscio.module.css";

export interface MenuSezioniProps {
  sezioni: SezioneVisibile[];
  /** Indirizzi da trattare come un'altra voce: { "/cerca": "/" }. */
  alias?: Record<string, string>;
}

/** Una sezione con una voce sola dallo stesso nome (Cruscotto, Rubrica) è un collegamento diretto. */
function eDiretta(sezione: SezioneVisibile) {
  return sezione.voci.length === 1 && sezione.voci[0]?.etichetta === sezione.titolo;
}

function useVoceAttiva(sezioni: SezioneVisibile[], alias?: Record<string, string>) {
  const percorso = usePathname();
  return voceAttiva(alias?.[percorso] ?? percorso, sezioni);
}

function SoloLettura({ attiva }: { attiva: boolean }) {
  return attiva ? <span className="solo-lettori"> (solo lettura)</span> : null;
}

/** Menu laterale (schermo largo): le sezioni si aprono una alla volta, quella della pagina è aperta. */
export function MenuLaterale({ sezioni, alias }: MenuSezioniProps) {
  const attiva = useVoceAttiva(sezioni, alias);
  return (
    <ul className={stili.menu}>
      {sezioni.map((sezione) => {
        const prima = sezione.voci[0];
        if (prima && eDiretta(sezione)) {
          return (
            <li key={sezione.titolo}>
              <Link href={prima.href} className={stili.sezioneLink} aria-current={prima.href === attiva ? "page" : undefined}>
                {sezione.titolo}
              </Link>
            </li>
          );
        }
        const aperta = sezione.voci.some((voce) => voce.href === attiva);
        return (
          <li key={sezione.titolo}>
            <details className={stili.sezione} open={aperta}>
              <summary className={stili.sezioneTitolo}>
                {sezione.titolo}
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
  );
}

/** Lo stesso menu nel pannello del telefono, aperto tutto: un indice con la sezione a sinistra. */
export function IndiceMenu({ sezioni, alias }: MenuSezioniProps) {
  const attiva = useVoceAttiva(sezioni, alias);
  return (
    <ul className={stili.indice}>
      {sezioni.map((sezione) => {
        const prima = sezione.voci[0];
        if (prima && eDiretta(sezione)) {
          return (
            <li key={sezione.titolo} className={stili.indiceRiga}>
              <Link href={prima.href} className={stili.indiceDiretto} aria-current={prima.href === attiva ? "page" : undefined}>
                {sezione.titolo}
              </Link>
            </li>
          );
        }
        const id = `indice-${sezione.titolo.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        return (
          <li key={sezione.titolo} className={stili.indiceRiga}>
            <p className={stili.indiceTitolo} id={id}>
              {sezione.titolo}
            </p>
            <ul className={stili.indiceVoci} aria-labelledby={id}>
              {sezione.voci.map((voce) => (
                <li key={voce.href}>
                  <Link href={voce.href} className={stili.indiceVoce} aria-current={voce.href === attiva ? "page" : undefined}>
                    {voce.etichetta}
                    <SoloLettura attiva={voce.soloLettura} />
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
