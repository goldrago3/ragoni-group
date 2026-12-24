// Grafici in SVG, disegnati sul server. Le misure stanno negli attributi SVG (x, y, width, height,
// anche in percentuale), mai in attributi style: la CSP li bloccherebbe.
// Regole: una serie sola per grafico (il titolo la nomina, niente legenda); barre nere su base
// zero; il colore di stato solo se c'è un giudizio, sempre con il segno e il valore scritto;
// i numeri restano leggibili come testo (valori accanto alle barre o tabella dei dati).
import { useId, type ReactNode } from "react";
import { formatoEuro, formatoNumero, formatoPercentuale } from "@/lib/formato";
import { classi } from "./classi";
import { Segno } from "./icone";
import type { Tono } from "./tono";
import stili from "./grafici.module.css";

export type FormatoValore = "euro" | "euro-intero" | "percentuale" | "numero";

function formatta(valore: number, formato: FormatoValore): string {
  switch (formato) {
    case "euro":
      return formatoEuro(valore);
    case "euro-intero":
      return formatoEuro(valore, { decimali: 0 });
    case "percentuale":
      return formatoPercentuale(valore, { decimali: 1, minimiDecimali: 0 });
    case "numero":
      return formatoNumero(valore, { decimali: 1, minimiDecimali: 0 });
  }
}

function tra(valore: number, minimo: number, massimo: number): number {
  return Math.min(Math.max(valore, minimo), massimo);
}

/** Arrotonda le coordinate: l'HTML resta corto e uguale tra server e prove. */
function c(numero: number): number {
  return Math.round(numero * 100) / 100;
}

// ---------------------------------------------------------------------------------------------
// Barra di avanzamento

export interface BarraAvanzamentoProps {
  /** Che cosa avanza: «Lavori», «Budget speso». */
  etichetta: ReactNode;
  valore: number;
  /** Il totale: 1 se `valore` è una frazione (di norma), oppure il budget in euro. */
  massimo?: number;
  /** Il testo del valore; di norma la percentuale («62%»). */
  testo?: string;
  /** Una tacca di riferimento sulla barra: l'avanzamento previsto a oggi, il budget. */
  riferimento?: number;
  /** Che cosa è la tacca: «previsto a oggi: 70%». Scritto sotto la barra e letto dai lettori di schermo. */
  etichettaRiferimento?: string;
  /** Riga in piccolo sotto: «12.400 € di 18.000 €». */
  nota?: ReactNode;
  tono?: Tono;
  /** avanzamento = lavori, pratiche (progressbar); misura = quota di un totale (meter). */
  tipo?: "avanzamento" | "misura";
  className?: string;
}

export function BarraAvanzamento({
  etichetta,
  valore,
  massimo = 1,
  testo,
  riferimento,
  etichettaRiferimento,
  nota,
  tono = "neutro",
  tipo = "avanzamento",
  className,
}: BarraAvanzamentoProps) {
  const idEtichetta = useId();
  const frazione = massimo > 0 ? valore / massimo : 0;
  const scritto = testo ?? formatoPercentuale(frazione, { decimali: 0 });
  const pieno = c(tra(frazione, 0, 1) * 100);
  const tacca = riferimento !== undefined && massimo > 0 ? c(tra(riferimento / massimo, 0, 1) * 100) : null;
  return (
    <div className={classi(stili.barra, className)} data-tono={tono}>
      <div className={stili.barraTesta}>
        <span id={idEtichetta} className={stili.barraEtichetta}>
          {etichetta}
        </span>
        <span className={stili.barraValore}>
          {tono !== "neutro" ? <Segno tono={tono} /> : null}
          {scritto}
        </span>
      </div>
      <div
        role={tipo === "misura" ? "meter" : "progressbar"}
        aria-labelledby={idEtichetta}
        aria-valuemin={0}
        aria-valuemax={massimo}
        aria-valuenow={valore}
        aria-valuetext={etichettaRiferimento ? `${scritto}; ${etichettaRiferimento}` : scritto}
        className={stili.barraTraccia}
      >
        <svg width="100%" height="12" aria-hidden="true" focusable="false">
          <rect className={stili.binario} x="0" y="3" width="100%" height="6" rx="3" />
          <rect className={stili.pieno} x="0" y="3" width={`${pieno}%`} height="6" rx="3" />
          {tacca !== null ? <rect className={stili.taccaRiferimento} x={`${tacca}%`} y="0" width="2" height="12" transform="translate(-1 0)" /> : null}
        </svg>
      </div>
      {etichettaRiferimento || nota ? (
        <p className={stili.barraNota}>
          {nota}
          {nota && etichettaRiferimento ? <br /> : null}
          {etichettaRiferimento ? (
            <span className={stili.legendaTacca}>
              <svg width="2" height="10" aria-hidden="true" focusable="false">
                <rect width="2" height="10" />
              </svg>
              {etichettaRiferimento}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Grafico a barre

export interface DatoGrafico {
  etichetta: string;
  /** Etichetta corta per l'asse delle colonne: «dic» invece di «dicembre 2026». */
  breve?: string;
  valore: number | null;
  /** Solo se il dato ha un giudizio (sotto obiettivo, fuori budget): colora la barra e mette il segno. */
  tono?: Tono;
  /** Testo del valore, se il formato non basta. */
  testo?: string;
}

export interface GraficoBarreProps {
  /** Il titolo nomina la serie e l'unità: «Margine per operazione, in euro». */
  titolo: ReactNode;
  dati: DatoGrafico[];
  /** orizzontale = categorie con il nome lungo (un'operazione per riga); verticale = tempo (mesi). */
  orientamento?: "orizzontale" | "verticale";
  formato?: FormatoValore;
  /** Una linea di riferimento: l'obiettivo, la media. */
  riferimento?: { valore: number; etichetta: string };
  /** Fonte o spiegazione, sotto il grafico. */
  nota?: ReactNode;
  className?: string;
}

/** Tacche «tonde» sull'asse: 0, 10.000, 20.000… con 3–5 intervalli. */
function tacche(minimo: number, massimo: number): number[] {
  const ampiezza = massimo - minimo || Math.abs(massimo) || 1;
  const grezzo = ampiezza / 4;
  const potenza = 10 ** Math.floor(Math.log10(grezzo));
  const passo = ([1, 2, 2.5, 5, 10].map((m) => m * potenza).find((p) => ampiezza / p <= 5) ?? 10 * potenza);
  const inizio = Math.floor(minimo / passo) * passo;
  const fine = Math.ceil(massimo / passo) * passo;
  const risultato: number[] = [];
  for (let valore = inizio; valore <= fine + passo / 1000; valore += passo) risultato.push(c(valore));
  return risultato;
}

function Testa({ titolo }: { titolo: ReactNode }) {
  return <figcaption className={stili.titolo}>{titolo}</figcaption>;
}

export function GraficoBarre({ titolo, dati, orientamento = "orizzontale", formato = "numero", riferimento, nota, className }: GraficoBarreProps) {
  const valori = dati.map((dato) => dato.valore).filter((valore): valore is number => valore !== null && Number.isFinite(valore));
  if (riferimento) valori.push(riferimento.valore);
  const minimo = Math.min(0, ...valori);
  const massimo = Math.max(0, ...valori);

  if (orientamento === "verticale") {
    return (
      <Istogramma titolo={titolo} dati={dati} formato={formato} riferimento={riferimento} nota={nota} minimo={minimo} massimo={massimo} className={className} />
    );
  }

  const ampiezza = massimo - minimo || 1;
  const zero = c(((0 - minimo) / ampiezza) * 100);
  const lineaRiferimento = riferimento ? c(((riferimento.valore - minimo) / ampiezza) * 100) : null;

  return (
    <figure className={classi(stili.grafico, className)}>
      <Testa titolo={titolo} />
      <ul className={stili.righe}>
        {dati.map((dato) => {
          const valore = dato.valore;
          const scritto = valore === null ? "—" : (dato.testo ?? formatta(valore, formato));
          const x = valore === null ? zero : c(((Math.min(valore, 0) - minimo) / ampiezza) * 100);
          const larghezza = valore === null ? 0 : c((Math.abs(valore) / ampiezza) * 100);
          return (
            <li key={dato.etichetta} className={stili.riga} data-tono={dato.tono ?? "neutro"}>
              <span className={stili.rigaEtichetta}>
                {dato.tono && dato.tono !== "neutro" ? <Segno tono={dato.tono} /> : null}
                {dato.etichetta}
              </span>
              <svg className={stili.rigaBarra} width="100%" height="14" aria-hidden="true" focusable="false">
                {larghezza > 0 ? (
                  <rect className={stili.barraDato} x={`${x}%`} y="1" width={`${larghezza}%`} height="12" rx="3">
                    <title>{`${dato.etichetta}: ${scritto}`}</title>
                  </rect>
                ) : null}
                {minimo < 0 ? <rect className={stili.assePieno} x={`${zero}%`} y="0" width="1" height="14" /> : null}
                {lineaRiferimento !== null ? <rect className={stili.riferimento} x={`${lineaRiferimento}%`} y="0" width="1" height="14" /> : null}
              </svg>
              <span className={stili.rigaValore}>
                {scritto}
                {valore === null ? <span className="solo-lettori">non disponibile</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {riferimento || nota ? (
        <p className={stili.nota}>
          {riferimento ? (
            <span className={stili.legendaRiferimento}>
              <svg width="12" height="10" aria-hidden="true" focusable="false">
                <rect x="5.5" y="0" width="1" height="10" />
              </svg>
              {riferimento.etichetta}: {formatta(riferimento.valore, formato)}
            </span>
          ) : null}
          {riferimento && nota ? <br /> : null}
          {nota}
        </p>
      ) : null}
    </figure>
  );
}

const ALTEZZA_COLONNE = 176;
const MARGINE_ALTO = 18;

interface IstogrammaProps extends Omit<GraficoBarreProps, "orientamento"> {
  formato: FormatoValore;
  minimo: number;
  massimo: number;
}

/** Colonne nel tempo: assi leggeri, valori nella tabella dei dati e al passaggio del mouse. */
function Istogramma({ titolo, dati, formato, riferimento, nota, minimo, massimo, className }: IstogrammaProps) {
  const scala = tacche(minimo, massimo);
  const basso = scala[0] ?? minimo;
  const alto = scala[scala.length - 1] ?? massimo;
  const area = ALTEZZA_COLONNE - MARGINE_ALTO;
  const y = (valore: number) => c(MARGINE_ALTO + ((alto - valore) / (alto - basso || 1)) * area);
  const passo = 100 / Math.max(dati.length, 1);
  const spazio = Math.min(passo * 0.28, 3);

  const cifreScala = scala.map((tacca) => ({ tacca, testo: formatta(tacca, formato === "euro" ? "euro-intero" : formato) }));
  // La scala ha una colonna sua, larga quanto la cifra più lunga (11 px tabellari: ~6,4 px a
  // carattere): le colonne del grafico non ci passano mai sopra. La larghezza è un attributo SVG.
  const larghezzaScala = Math.ceil(Math.max(...cifreScala.map((cifra) => cifra.testo.length), 1) * 6.4) + 10;

  return (
    <figure className={classi(stili.grafico, className)}>
      <Testa titolo={titolo} />
      <div className={stili.colonne}>
        <svg className={stili.scala} width={larghezzaScala} height={ALTEZZA_COLONNE} aria-hidden="true" focusable="false">
          {cifreScala.map(({ tacca, testo }) => (
            <text key={tacca} className={stili.tacca} x={larghezzaScala - 8} y={y(tacca) + 4} textAnchor="end">
              {testo}
            </text>
          ))}
        </svg>
        <svg className={stili.areaColonne} width="100%" height={ALTEZZA_COLONNE} aria-hidden="true" focusable="false">
          {scala.map((tacca) => (
            <rect key={tacca} className={tacca === 0 ? stili.assePieno : stili.griglia} x="0" y={y(tacca)} width="100%" height="1" />
          ))}
          {dati.map((dato, indice) => {
            if (dato.valore === null || !Number.isFinite(dato.valore)) return null;
            const cima = y(Math.max(dato.valore, 0));
            const fondo = y(Math.min(dato.valore, 0));
            return (
              <rect
                key={dato.etichetta}
                className={stili.colonna}
                data-tono={dato.tono ?? "neutro"}
                x={`${c(indice * passo + spazio)}%`}
                y={cima}
                width={`${c(passo - spazio * 2)}%`}
                height={Math.max(c(fondo - cima), 1)}
                rx="3"
              >
                <title>{`${dato.etichetta}: ${dato.testo ?? formatta(dato.valore, formato)}`}</title>
              </rect>
            );
          })}
          {riferimento ? <rect className={stili.riferimento} x="0" y={y(riferimento.valore)} width="100%" height="1.5" /> : null}
        </svg>
        <ol className={stili.asseX} aria-hidden="true">
          {dati.map((dato) => (
            <li key={dato.etichetta}>{dato.breve ?? dato.etichetta}</li>
          ))}
        </ol>
      </div>
      {riferimento || nota ? (
        <p className={stili.nota}>
          {riferimento ? (
            <span className={stili.legendaRiferimento}>
              <svg width="14" height="10" aria-hidden="true" focusable="false">
                <rect x="0" y="4.5" width="14" height="1.5" />
              </svg>
              {riferimento.etichetta}: {formatta(riferimento.valore, formato)}
            </span>
          ) : null}
          {riferimento && nota ? <br /> : null}
          {nota}
        </p>
      ) : null}
      <details className={stili.datiGrafico}>
        <summary>Tabella dei dati</summary>
        <table className={stili.tabellaDati}>
          <caption className="solo-lettori">{titolo}</caption>
          <tbody>
            {dati.map((dato) => (
              <tr key={dato.etichetta}>
                <th scope="row">{dato.etichetta}</th>
                <td>
                  {dato.tono && dato.tono !== "neutro" ? <Segno tono={dato.tono} /> : null}
                  {dato.valore === null ? "—" : (dato.testo ?? formatta(dato.valore, formato))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

// ---------------------------------------------------------------------------------------------
// Sparkline

export interface SparklineProps {
  valori: readonly number[];
  /** Che cosa dice la linea, per chi non la vede: «Cassa negli ultimi 12 mesi: da 41.000 € a 58.200 €». */
  etichetta: string;
  larghezza?: number;
  altezza?: number;
  tono?: Tono;
  className?: string;
}

export function Sparkline({ valori, etichetta, larghezza = 120, altezza = 28, tono = "neutro", className }: SparklineProps) {
  if (valori.length < 2) return null;
  const margine = 3;
  const minimo = Math.min(...valori);
  const massimo = Math.max(...valori);
  const ampiezza = massimo - minimo || 1;
  const punti = valori.map((valore, indice) => ({
    x: c(margine + (indice / Math.max(valori.length - 1, 1)) * (larghezza - margine * 2)),
    y: c(margine + ((massimo - valore) / ampiezza) * (altezza - margine * 2)),
  }));
  const ultimo = punti[punti.length - 1];
  return (
    <svg
      className={classi(stili.sparkline, className)}
      data-tono={tono}
      width={larghezza}
      height={altezza}
      viewBox={`0 0 ${larghezza} ${altezza}`}
      role="img"
      aria-label={etichetta}
    >
      <polyline className={stili.linea} points={punti.map((punto) => `${punto.x},${punto.y}`).join(" ")} />
      {ultimo ? <circle className={stili.punto} cx={ultimo.x} cy={ultimo.y} r="2.5" /> : null}
    </svg>
  );
}
