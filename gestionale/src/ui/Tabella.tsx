// Tabella generica e tipizzata, disegnata sul server.
// - Numeri a destra con cifre tabellari; intestazioni con scope; didascalia sempre presente.
// - Ordinamento con collegamenti GET (?ordina=prezzo&verso=desc) e aria-sort sulla colonna.
// - Riga cliccabile: il collegamento vero è nella cella principale (lo raggiunge Tab e lo legge
//   il lettore di schermo); con il CSS copre tutta la riga.
// - Sul telefono (sotto i 720 px) ogni riga diventa una scheda: la cella principale fa da titolo,
//   le altre diventano coppie «nome valore». Oppure, con suTelefono="scorri", la tabella scorre
//   di lato con la prima colonna ferma. Le funzioni `cella` girano sul server: la tabella non va
//   usata dentro un componente client.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Vuoto } from "./avvisi";
import { classi } from "./classi";
import { Icona } from "./icone";
import type { Ordinamento, Verso } from "./url";
import stili from "./Tabella.module.css";

export type TipoColonna = "testo" | "numero" | "azioni";

export interface Colonna<T> {
  /** Nome della colonna: chiave di React e valore di ?ordina=. */
  chiave: string;
  titolo: ReactNode;
  cella: (riga: T) => ReactNode;
  /** numero = a destra, cifre tabellari, non va a capo; azioni = comandi in fondo alla riga. */
  tipo?: TipoColonna;
  /** Si può ordinare (serve `ordinamento` sulla tabella). */
  ordinabile?: boolean;
  /** Verso del primo clic: di norma decrescente per i numeri (i più grandi in cima), crescente per il resto. */
  primoVerso?: Verso;
  /**
   * La cella che nomina la riga (codice o indirizzo): è l'intestazione di riga, porta il
   * collegamento e sul telefono fa da titolo della scheda. Una sola; di norma la prima colonna.
   */
  principale?: boolean;
  /** Sul telefono: mostra (di norma), nascondi, testa = in alto a destra nella scheda (lo stato). */
  telefono?: "mostra" | "nascondi" | "testa";
  /** stretta = non va a capo (codici, date); larga = prende lo spazio che avanza (indirizzi, note). */
  larghezza?: "stretta" | "larga";
  /** Il nome nella scheda del telefono, se `titolo` non è un testo semplice. */
  etichetta?: string;
}

export interface TabellaProps<T> {
  /** Che cosa contiene la tabella: la legge il lettore di schermo. */
  didascalia: ReactNode;
  /** Mostra la didascalia sopra la tabella (di norma è solo per i lettori di schermo). */
  mostraDidascalia?: boolean;
  colonne: readonly Colonna<T>[];
  righe: readonly T[];
  chiave: (riga: T) => string;
  /** Da leggiOrdinamento(): colonna e verso correnti, e gli indirizzi per cambiare. */
  ordinamento?: Ordinamento;
  /** L'indirizzo della scheda di ogni riga. */
  collegamento?: (riga: T) => string | undefined;
  /** Righe da far notare (appena salvata, da rivedere): restituisci il motivo, che viene letto. */
  evidenzia?: (riga: T) => string | false | null | undefined;
  /** schede (di norma) o scorri. */
  suTelefono?: "schede" | "scorri";
  /** Una riga di totali in fondo, per chiave di colonna. */
  totali?: Partial<Record<string, ReactNode>>;
  etichettaTotali?: string;
  /** Che cosa mostrare senza righe; di norma «Nessun risultato». */
  vuoto?: ReactNode;
  /** Righe più basse, per gli elenchi lunghi (movimenti). */
  densa?: boolean;
  /** Tabella molto larga (molte colonne): scorre di lato anche sul computer, senza testata fissa. */
  larga?: boolean;
  /** Sotto la tabella: legenda, fonte, avvertenze. */
  nota?: ReactNode;
  className?: string;
}

function etichettaColonna<T>(colonna: Colonna<T>): string {
  if (colonna.etichetta) return colonna.etichetta;
  return typeof colonna.titolo === "string" ? colonna.titolo : colonna.chiave;
}

function Intestazione<T>({ colonna, ordinamento }: { colonna: Colonna<T>; ordinamento?: Ordinamento }) {
  const tipo = colonna.tipo ?? "testo";
  const attiva = ordinamento?.chiave === colonna.chiave;
  const verso: Verso | undefined = attiva ? ordinamento?.verso : undefined;
  const ariaSort = verso === "asc" ? "ascending" : verso === "desc" ? "descending" : undefined;
  const contenuto =
    colonna.ordinabile && ordinamento ? (
      <Link
        href={ordinamento.href(colonna.chiave, attiva ? (verso === "asc" ? "desc" : "asc") : (colonna.primoVerso ?? (tipo === "numero" ? "desc" : "asc")))}
        className={stili.ordina}
        data-attiva={attiva ? "" : undefined}
        scroll={false}
      >
        <span>{colonna.titolo}</span>
        <Icona nome={verso === "asc" ? "su" : verso === "desc" ? "giu" : "ordina"} dimensione={14} className={stili.iconaOrdina} />
        <span className="solo-lettori">{attiva ? ", inverti l'ordine" : ", ordina"}</span>
      </Link>
    ) : (
      colonna.titolo
    );
  return (
    <th
      scope="col"
      role="columnheader"
      aria-sort={ariaSort}
      data-tipo={tipo}
      data-principale={colonna.principale ? "" : undefined}
      data-larghezza={colonna.larghezza}
    >
      {contenuto}
    </th>
  );
}

export function Tabella<T>({
  didascalia,
  mostraDidascalia,
  colonne,
  righe,
  chiave,
  ordinamento,
  collegamento,
  evidenzia,
  suTelefono = "schede",
  totali,
  etichettaTotali = "Totale",
  vuoto,
  densa,
  larga,
  nota,
  className,
}: TabellaProps<T>) {
  const idDidascalia = useId();
  if (righe.length === 0) {
    return <div className={classi(stili.senzaRighe, className)} data-pannello="">{vuoto ?? <Vuoto titolo="Nessun risultato" compatto livello={3} />}</div>;
  }

  const principale = colonne.find((colonna) => colonna.principale) ?? colonne[0];
  // Una tabella che scorre di lato deve prendere il fuoco, altrimenti con la tastiera non si scorre:
  // diventa una regione col nome della didascalia, raggiungibile con Tab.
  const scorre = suTelefono === "scorri" || larga;

  return (
    <div className={classi(stili.blocco, className)} data-pannello="">
      <div
        className={stili.contenitore}
        data-telefono={suTelefono}
        data-densa={densa ? "" : undefined}
        data-larga={larga ? "" : undefined}
        {...(scorre ? { role: "region", "aria-labelledby": idDidascalia, tabIndex: 0 } : {})}
      >
        <table className={stili.tabella} role="table">
          <caption id={idDidascalia} className={mostraDidascalia ? stili.didascalia : "solo-lettori"}>
            {didascalia}
          </caption>
          <thead className={stili.testa} role="rowgroup">
            <tr role="row">
              {colonne.map((colonna) => (
                <Intestazione key={colonna.chiave} colonna={colonna} ordinamento={ordinamento} />
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {righe.map((riga) => {
              const indirizzo = collegamento?.(riga);
              const motivo = evidenzia?.(riga) || null;
              return (
                <tr
                  key={chiave(riga)}
                  role="row"
                  className={stili.riga}
                  data-collegata={indirizzo ? "" : undefined}
                  data-evidenziata={motivo ? "" : undefined}
                >
                  {colonne.map((colonna) => {
                    const attributi = {
                      "data-tipo": colonna.tipo ?? "testo",
                      "data-telefono": colonna.telefono ?? "mostra",
                      "data-larghezza": colonna.larghezza,
                    };
                    const contenuto = colonna.cella(riga);
                    if (colonna === principale) {
                      return (
                        <th key={colonna.chiave} scope="row" role="rowheader" data-principale="" {...attributi}>
                          {indirizzo ? (
                            <Link href={indirizzo} className={stili.collegamentoRiga}>
                              {contenuto}
                            </Link>
                          ) : (
                            contenuto
                          )}
                          {motivo ? <span className="solo-lettori"> ({motivo})</span> : null}
                        </th>
                      );
                    }
                    return (
                      <td key={colonna.chiave} role="cell" {...attributi}>
                        <span className={stili.etichettaCella} aria-hidden="true">
                          {etichettaColonna(colonna)}
                        </span>
                        <span className={stili.valoreCella}>{contenuto}</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          {totali ? (
            <tfoot className={stili.piede} role="rowgroup">
              <tr role="row" className={stili.riga}>
                {colonne.map((colonna, indice) => {
                  const tipo = colonna.tipo ?? "testo";
                  if (indice === 0) {
                    return (
                      <th key={colonna.chiave} scope="row" role="rowheader" data-principale="" data-tipo="testo">
                        {etichettaTotali}
                      </th>
                    );
                  }
                  const valore = totali[colonna.chiave];
                  return (
                    <td key={colonna.chiave} role="cell" data-tipo={tipo} data-vuota={valore === undefined ? "" : undefined}>
                      <span className={stili.etichettaCella} aria-hidden="true">
                        {etichettaColonna(colonna)}
                      </span>
                      <span className={stili.valoreCella}>{valore}</span>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {nota ? <div className={stili.nota}>{nota}</div> : null}
    </div>
  );
}
