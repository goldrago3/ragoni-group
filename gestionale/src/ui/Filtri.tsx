// Filtri di un elenco: un modulo GET (l'indirizzo dice sempre che cosa si sta guardando, e si
// può salvare o mandare). Sopra: la ricerca libera e i campi; sotto: i filtri attivi come
// etichette con la crocetta, «Azzera filtri» e il numero di risultati.
// Sul telefono i campi stanno in un pannello che si apre con «Filtri»; ricerca ed etichette
// restano sempre visibili.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { classi } from "./classi";
import { Icona } from "./icone";
import { MenuAzioni, VoceAzione } from "./MenuAzioni";
import { PannelloFiltri } from "./PannelloFiltri";
import { Pulsante } from "./Pulsante";
import type { Ordinamento, Verso } from "./url";
import stili from "./Filtri.module.css";

export interface FiltroAttivo {
  /** Come si legge il filtro: «Zona: Marina», «Prezzo fino a 200.000 €». */
  etichetta: string;
  /** L'indirizzo senza questo filtro (conParametri(percorso, parametri, { zona: null })). */
  rimuovi: string;
}

export interface FiltriProps {
  /** L'indirizzo dell'elenco: "/mercato". */
  azione: string;
  /** Nome del modulo per i lettori di schermo: «Filtra la pipeline». */
  etichetta: string;
  /** I campi: Selezione, CampoData, CampoImporto… con `larghezza` ignorata. */
  children?: ReactNode;
  /** La ricerca libera, sempre visibile (anche sul telefono). */
  ricerca?: { nome?: string; etichetta: string; valore?: string; segnaposto?: string };
  attivi?: FiltroAttivo[];
  /** L'indirizzo senza filtri. */
  azzera?: string;
  /** Parametri da tenere quando si applicano i filtri: { ordina: "prezzo", verso: "asc" }. */
  conservati?: Record<string, string | undefined>;
  /** «238 immobili»: annunciato quando cambia. */
  risultati?: ReactNode;
  className?: string;
}

export function Filtri({ azione, etichetta, children, ricerca, attivi = [], azzera, conservati, risultati, className }: FiltriProps) {
  const idRicerca = useId();
  return (
    <div className={classi(stili.filtri, className)}>
      <form action={azione} method="get" role="search" aria-label={etichetta} className={stili.modulo} data-campi={children ? "" : undefined}>
        {conservati
          ? Object.entries(conservati).map(([nome, valore]) => (valore ? <input key={nome} type="hidden" name={nome} value={valore} /> : null))
          : null}
        {ricerca ? (
          <div className={stili.ricerca}>
            <label htmlFor={idRicerca} className="solo-lettori">
              {ricerca.etichetta}
            </label>
            <Icona nome="cerca" dimensione={18} className={stili.ricercaIcona} />
            <input
              id={idRicerca}
              type="search"
              name={ricerca.nome ?? "q"}
              defaultValue={ricerca.valore}
              placeholder={ricerca.segnaposto ?? ricerca.etichetta}
              className={stili.ricercaCampo}
              autoComplete="off"
              enterKeyHint="search"
            />
          </div>
        ) : null}
        {children ? (
          <PannelloFiltri conteggio={attivi.length}>
            <div className={stili.campi}>{children}</div>
            <div className={stili.applica}>
              <Pulsante type="submit" variante="secondario">
                Applica filtri
              </Pulsante>
            </div>
          </PannelloFiltri>
        ) : (
          <Pulsante type="submit" variante="secondario" className={stili.soloRicerca}>
            Cerca
          </Pulsante>
        )}
      </form>
      {attivi.length > 0 || risultati ? (
        <div className={stili.stato}>
          {attivi.length > 0 ? (
            <ul className={stili.attivi} aria-label="Filtri attivi">
              {attivi.map((filtro) => (
                <li key={filtro.etichetta}>
                  <Link href={filtro.rimuovi} className={stili.etichettaFiltro} scroll={false}>
                    <span>{filtro.etichetta}</span>
                    <Icona nome="chiudi" dimensione={14} />
                    <span className="solo-lettori">, togli il filtro</span>
                  </Link>
                </li>
              ))}
              {azzera && attivi.length > 1 ? (
                <li>
                  <Link href={azzera} className={stili.azzera} scroll={false}>
                    Azzera filtri
                  </Link>
                </li>
              ) : null}
            </ul>
          ) : null}
          {risultati ? (
            <p className={stili.risultati} role="status">
              {risultati}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface MenuOrdinaProps {
  ordinamento: Ordinamento;
  /** Le scelte possibili, già con il verso: [{ chiave: "prezzo", verso: "asc", etichetta: "Prezzo più basso" }]. */
  opzioni: readonly { chiave: string; verso: Verso; etichetta: string }[];
  /** Solo sul telefono (di norma), dove la tabella diventa schede e la testata non si vede. */
  ancheSulComputer?: boolean;
}

/** «Ordina: Prezzo più basso» come tendina di collegamenti. */
export function MenuOrdina({ ordinamento, opzioni, ancheSulComputer }: MenuOrdinaProps) {
  const corrente = opzioni.find((opzione) => opzione.chiave === ordinamento.chiave && opzione.verso === ordinamento.verso);
  return (
    <div className={classi(stili.ordina, ancheSulComputer && stili.ordinaSempre)}>
      <MenuAzioni etichetta={corrente ? `Ordina: ${corrente.etichetta}` : "Ordina"} allinea="sinistra">
        {opzioni.map((opzione) => (
          <VoceAzione key={`${opzione.chiave}-${opzione.verso}`} href={ordinamento.href(opzione.chiave, opzione.verso)}>
            {opzione === corrente ? <span className="solo-lettori">(scelto) </span> : null}
            {opzione.etichetta}
          </VoceAzione>
        ))}
      </MenuAzioni>
    </div>
  );
}
