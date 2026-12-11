"use client";
// Il menu dell'area: schede sotto la testata (computer) o barra fissa in basso (telefono).
// Il CSS mostra l'una o l'altra; la voce corrente la dice usePathname. Accanto a una voce può
// stare un numero (gli avvisi da leggere): un quadratino nero che i lettori di schermo saltano,
// perché leggono la frase che lo accompagna.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icona } from "../icone";
import type { ChiaveArea } from "./dizionario";
import type { VoceArea } from "./navigazione";
import stili from "./AreaGuscio.module.css";

/** Un numero accanto a una voce del menu, con la frase per i lettori di schermo («3 nuovi»). */
export interface ContatoreArea {
  numero: number;
  testo: string;
}

export type ContatoriArea = Partial<Record<ChiaveArea, ContatoreArea>>;

export interface NavAreaProps {
  voci: VoceArea[];
  etichetta: string;
  variante: "schede" | "barra";
  alias?: Record<string, string>;
  contatori?: ContatoriArea;
}

/** Oltre 99 il quadratino resta piccolo: la frase per i lettori di schermo dice il numero vero. */
function cifre(numero: number): string {
  return numero > 99 ? "99+" : String(numero);
}

function voceCorrente(percorso: string, voci: VoceArea[], alias?: Record<string, string>): string | null {
  const senzaBarra = percorso.length > 1 ? percorso.replace(/\/$/, "") : percorso;
  const pulito = alias?.[senzaBarra] ?? senzaBarra;
  let migliore: string | null = null;
  for (const voce of voci) {
    const esatta = pulito === voce.href;
    // La prima voce (/area) vale solo per sé; le altre anche per le pagine sotto.
    const sotto = voce.href !== voci[0]?.href && pulito.startsWith(`${voce.href}/`);
    if ((esatta || sotto) && (!migliore || voce.href.length > migliore.length)) migliore = voce.href;
  }
  return migliore;
}

export function NavArea({ voci, etichetta, variante, alias, contatori }: NavAreaProps) {
  const corrente = voceCorrente(usePathname(), voci, alias);
  return (
    <nav aria-label={etichetta} className={variante === "barra" ? stili.barra : stili.schede} data-solo-schermo>
      <ul>
        {voci.map((voce) => {
          const contatore = contatori?.[voce.chiave];
          const conNumero = contatore !== undefined && contatore.numero > 0;
          return (
            <li key={voce.href}>
              <Link href={voce.href} className={stili.voce} aria-current={voce.href === corrente ? "page" : undefined}>
                {variante === "barra" ? <Icona nome={voce.icona} dimensione={22} /> : null}
                <span>{voce.etichetta}</span>
                {conNumero ? (
                  <>
                    {" "}
                    <span className={stili.contatore} aria-hidden="true">
                      {cifre(contatore.numero)}
                    </span>
                    <span className="solo-lettori">{contatore.testo}</span>
                  </>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
