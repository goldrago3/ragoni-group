// Paginazione con collegamenti GET (?pagina=3): gli altri parametri (filtri, ordinamento) restano.
// Sul computer: conteggio, numeri delle pagine vicine, precedente e successiva.
// Sul telefono: solo precedente e successiva, larghe, con «Pagina 3 di 12» in mezzo.
import Link from "next/link";
import { formatoNumero } from "@/lib/formato";
import { classi } from "./classi";
import { Icona } from "./icone";
import { conParametri, type Parametri } from "./url";
import stili from "./Paginazione.module.css";

export interface PaginazioneProps {
  /** Pagina corrente, da 1 (leggila con paginaDa(parametri)). */
  pagina: number;
  /** Quanti elementi in tutto. */
  totale: number;
  perPagina: number;
  /** Indirizzo della pagina, senza parametri: "/mercato". */
  percorso: string;
  /** I searchParams correnti, per tenere filtri e ordinamento. */
  parametri: Parametri;
  /** Il nome di una cosa e di più cose: ["immobile", "immobili"]. */
  cosa?: readonly [string, string];
  /** Nome del parametro, se nella pagina ci sono due elenchi. */
  nome?: string;
  className?: string;
}

type Passo = number | "salto";

/** 1 … 4 5 6 … 12: sempre la prima e l'ultima, la corrente e le due vicine. */
function passi(pagina: number, pagine: number): Passo[] {
  const scelte = new Set([1, pagine, pagina - 1, pagina, pagina + 1].filter((n) => n >= 1 && n <= pagine));
  const ordinate = [...scelte].sort((a, b) => a - b);
  const risultato: Passo[] = [];
  ordinate.forEach((numero, indice) => {
    const prima = ordinate[indice - 1];
    if (prima !== undefined && numero - prima === 2) risultato.push(prima + 1);
    else if (prima !== undefined && numero - prima > 2) risultato.push("salto");
    risultato.push(numero);
  });
  return risultato;
}

export function Paginazione({ pagina, totale, perPagina, percorso, parametri, cosa = ["elemento", "elementi"], nome = "pagina", className }: PaginazioneProps) {
  const pagine = Math.max(1, Math.ceil(totale / perPagina));
  const corrente = Math.min(Math.max(1, pagina), pagine);
  const da = totale === 0 ? 0 : (corrente - 1) * perPagina + 1;
  const a = Math.min(corrente * perPagina, totale);
  const indirizzo = (numero: number) => conParametri(percorso, parametri, { [nome]: numero === 1 ? null : numero });
  const conteggio =
    totale === 0
      ? `Nessun ${cosa[0]}`
      : `${formatoNumero(da)}–${formatoNumero(a)} di ${formatoNumero(totale)} ${totale === 1 ? cosa[0] : cosa[1]}`;

  if (pagine === 1) {
    return <p className={classi(stili.soloConteggio, className)}>{conteggio}</p>;
  }

  return (
    <nav aria-label="Pagine dell'elenco" className={classi(stili.paginazione, className)}>
      <p className={stili.conteggio}>{conteggio}</p>
      <ul className={stili.passi}>
        <li className={stili.estremo}>
          {corrente > 1 ? (
            <Link href={indirizzo(corrente - 1)} rel="prev" className={stili.freccia}>
              <Icona nome="sinistra" dimensione={18} />
              <span>Precedente</span>
            </Link>
          ) : (
            // Alla prima pagina «Precedente» resta al suo posto, letto come collegamento non disponibile.
            <span className={stili.freccia} role="link" aria-disabled="true">
              <Icona nome="sinistra" dimensione={18} />
              <span>Precedente</span>
            </span>
          )}
        </li>
        {passi(corrente, pagine).map((passo, indice) =>
          passo === "salto" ? (
            <li key={`salto-${indice}`} className={stili.numero} aria-hidden="true">
              <span className={stili.salto}>…</span>
            </li>
          ) : (
            <li key={passo} className={stili.numero}>
              <Link href={indirizzo(passo)} className={stili.pagina} aria-current={passo === corrente ? "page" : undefined}>
                <span className="solo-lettori">Pagina </span>
                {passo}
              </Link>
            </li>
          ),
        )}
        <li className={stili.posizione} aria-hidden="true">
          Pagina {corrente} di {pagine}
        </li>
        <li className={stili.estremo}>
          {corrente < pagine ? (
            <Link href={indirizzo(corrente + 1)} rel="next" className={stili.freccia}>
              <span>Successiva</span>
              <Icona nome="destra" dimensione={18} />
            </Link>
          ) : (
            <span className={stili.freccia} role="link" aria-disabled="true">
              <span>Successiva</span>
              <Icona nome="destra" dimensione={18} />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
