"use client";
// IT / EN: due collegamenti, la lingua corrente segnata. L'indirizzo di ritorno è la pagina
// in cui si è, così si cambia lingua senza perdere il posto.
import { usePathname } from "next/navigation";
import type { Lingua } from "@/lib/formato";
import { NOMI_LINGUE } from "./dizionario";
import stili from "./AreaGuscio.module.css";

const LINGUE: readonly Lingua[] = ["it", "en"];

export interface CambioLinguaProps {
  lingua: Lingua;
  /** Indirizzo con {lingua} e {torna}: "/area/lingua?lingua={lingua}&torna={torna}". */
  modello: string;
  etichetta: string;
}

export function CambioLingua({ lingua, modello, etichetta }: CambioLinguaProps) {
  const percorso = usePathname();
  return (
    <nav aria-label={etichetta} className={stili.lingue}>
      <ul>
        {LINGUE.map((codice) => (
          <li key={codice}>
            <a
              href={modello.replace("{lingua}", codice).replace("{torna}", encodeURIComponent(percorso))}
              className={stili.lingua}
              lang={codice}
              hrefLang={codice}
              aria-current={codice === lingua ? "true" : undefined}
            >
              <span aria-hidden="true">{NOMI_LINGUE[codice].breve}</span>
              <span className="solo-lettori">{NOMI_LINGUE[codice].nome}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
