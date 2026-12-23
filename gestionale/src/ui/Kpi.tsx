// Indicatori: che cosa misura (piccolo, grigio), il numero grande e largo, e una nota (obiettivo,
// periodo, base). Il numero prende colore solo se è un esito (`tono`).
// Vanno sempre dentro GruppoKpi, che è l'elenco <dl> e il pannello: una riga sola divisa da
// filetti, non tante schede. Ogni Kpi è un termine con le sue definizioni.
import Link from "next/link";
import type { ReactNode } from "react";
import { classi } from "./classi";
import { Segno } from "./icone";
import { EtichettaStima } from "./stato";
import type { Lingua } from "@/lib/formato";
import { parolaTono, type Tono } from "./tono";
import stili from "./Kpi.module.css";

export interface GruppoKpiProps {
  children: ReactNode;
  /** Colonne sullo schermo largo: di norma 4. Sul telefono sono sempre 2. */
  colonne?: 2 | 3 | 4;
  /** Nome del gruppo per i lettori di schermo, se il titolo della sezione non basta. */
  etichetta?: string;
  className?: string;
}

export function GruppoKpi({ children, colonne = 4, etichetta, className }: GruppoKpiProps) {
  return (
    <dl className={classi(stili.gruppo, className)} data-colonne={colonne} aria-label={etichetta}>
      {children}
    </dl>
  );
}

export interface KpiProps {
  /** Che cosa misura: «ROI annualizzato», «Cassa disponibile». */
  etichetta: ReactNode;
  /** Il valore: di norma <Importo>, <Percentuale> o <Numero> senza soglie (il giudizio lo dà `tono`). */
  valore: ReactNode;
  /** Il riferimento: «obiettivo 25%», «al 30 novembre», «su 12 operazioni». */
  nota?: ReactNode;
  /** Giudizio sul valore: colora il numero e scrive la parola accanto al segno. */
  tono?: Tono;
  /** La parola del giudizio, se quella del tono non basta: «sotto obiettivo», «3 in ritardo». */
  giudizio?: string;
  /** Un piccolo grafico (Sparkline) sotto il numero. */
  andamento?: ReactNode;
  /** Pagina di dettaglio: tutto il riquadro diventa cliccabile. */
  href?: string;
  /** È un calcolo fiscale: aggiunge «Stima, da validare col commercialista» (o il testo dato, per l'inglese). */
  stima?: boolean | string;
  /** La lingua della parola del tono, quando non c'è `giudizio` (l'area riservata è anche in inglese). */
  lingua?: Lingua;
  className?: string;
}

export function Kpi({ etichetta, valore, nota, tono = "neutro", giudizio, andamento, href, stima, lingua = "it", className }: KpiProps) {
  const parola = giudizio ?? parolaTono(tono, lingua);
  return (
    <div className={classi(stili.kpi, href && stili.cliccabile, className)} data-tono={tono}>
      <dt className={stili.etichetta}>
        {href ? (
          <Link href={href} className={stili.collegamento}>
            {etichetta}
          </Link>
        ) : (
          etichetta
        )}
      </dt>
      <dd className={stili.valore}>{valore}</dd>
      {parola ? (
        <dd className={stili.giudizio}>
          <Segno tono={tono} />
          {parola}
        </dd>
      ) : null}
      {nota ? <dd className={stili.nota}>{nota}</dd> : null}
      {andamento ? <dd className={stili.andamento}>{andamento}</dd> : null}
      {stima ? (
        <dd className={stili.stima}>
          <EtichettaStima>{typeof stima === "string" ? stima : undefined}</EtichettaStima>
        </dd>
      ) : null}
    </div>
  );
}
