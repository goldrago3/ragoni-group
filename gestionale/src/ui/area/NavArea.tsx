"use client";
// Il menu dell'area: schede sotto la testata (computer) o barra fissa in basso (telefono).
// Il CSS mostra l'una o l'altra; la voce corrente la dice usePathname.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icona } from "../icone";
import type { VoceArea } from "./navigazione";
import stili from "./AreaGuscio.module.css";

export interface NavAreaProps {
  voci: VoceArea[];
  etichetta: string;
  variante: "schede" | "barra";
  alias?: Record<string, string>;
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

export function NavArea({ voci, etichetta, variante, alias }: NavAreaProps) {
  const corrente = voceCorrente(usePathname(), voci, alias);
  return (
    <nav aria-label={etichetta} className={variante === "barra" ? stili.barra : stili.schede} data-solo-schermo>
      <ul>
        {voci.map((voce) => (
          <li key={voce.href}>
            <Link href={voce.href} className={stili.voce} aria-current={voce.href === corrente ? "page" : undefined}>
              {variante === "barra" ? <Icona nome={voce.icona} dimensione={22} /> : null}
              <span>{voce.etichetta}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
