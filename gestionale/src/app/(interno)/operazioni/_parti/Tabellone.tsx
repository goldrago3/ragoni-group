// Il tabellone delle operazioni: una colonna per stato, nell'ordine del percorso. Gli stati con
// operazioni prendono lo spazio; quelli vuoti restano stretti, con il nome in verticale, così il
// percorso si vede intero senza scorrere di lato. Sul telefono un gruppo per stato (i vuoti non
// si vedono). Ogni carta è un solo collegamento alla scheda, alto almeno quanto un dito: codice,
// nome leggibile, il numero che conta in quella fase e i segnali (condizioni sospensive, ritardi).
import Link from "next/link";
import type { CartaOperazione } from "@/server/moduli/operazioni";
import { Data, EtichettaStato, Importo, conParametri, type Parametri } from "@/ui";
import { dopoAcquisto, GATE, NOMI_STATI, NOMI_STRUTTURE, NOMI_TIPI, PERCORSO, type StatoOperazione } from "../valori";
import stili from "../operazioni.module.css";

function Dettaglio({ c }: { c: CartaOperazione }) {
  switch (c.stato) {
    case "da_offrire":
    case "accettata":
      return (
        <span>
          Gate chiusi {c.gateChiusi} di {GATE.length}
        </span>
      );
    case "offerta_fatta":
      return (
        <span>
          Offerta <Importo valore={c.importoOfferta} decimali={0} />
          {c.dataOfferta ? (
            <>
              {" "}
              del <Data valore={c.dataOfferta} formato="breve" />
            </>
          ) : null}
        </span>
      );
    case "acquistata":
    case "in_lavori":
      return (
        <span>
          Acquisto <Importo valore={c.prezzoAcquisto} decimali={0} />
        </span>
      );
    case "in_vendita":
      return c.unita > 0 ? (
        <span>
          Vendute {c.unitaVendute} di {c.unita}
        </span>
      ) : (
        <span>Nessuna unità in elenco</span>
      );
    case "chiusa":
      return (
        <span>
          Chiusa il <Data valore={c.dataChiusura} />
        </span>
      );
    case "abbandonata":
      return (
        <span>
          Aggiornata il <Data valore={c.aggiornatoIl} />
        </span>
      );
  }
}

function Segnali({ c }: { c: CartaOperazione }) {
  const segnali: { testo: string; tono: "attenzione" | "negativo" | "neutro" }[] = [];
  if (c.lottoId) segnali.push({ testo: "Da asta", tono: "neutro" });
  if (c.gateSospesi > 0) segnali.push({ testo: c.gateSospesi === 1 ? "1 condizione sospensiva" : `${c.gateSospesi} condizioni sospensive`, tono: "attenzione" });
  if (dopoAcquisto(c.stato) && c.stato !== "chiusa" && c.gateChiusi < GATE.length) segnali.push({ testo: "Gate da chiudere", tono: "attenzione" });
  if (c.attivitaInRitardo > 0) segnali.push({ testo: `${c.attivitaInRitardo} in ritardo`, tono: "negativo" });
  if (segnali.length === 0) return null;
  return (
    <span className={stili.segnali}>
      {segnali.map((s) => (
        <EtichettaStato key={s.testo} tono={s.tono}>
          {s.testo}
        </EtichettaStato>
      ))}
    </span>
  );
}

export function Carta({ c }: { c: CartaOperazione }) {
  return (
    <Link href={`/operazioni/${c.id}`} className={stili.carta}>
      <span className={stili.cartaCodice}>{c.codice}</span>
      <span className={stili.cartaNome}>{c.nome}</span>
      <span className={stili.cartaDettagli}>
        {c.tipo ? <span>{NOMI_TIPI[c.tipo]}</span> : null}
        {c.struttura !== "acquisto" ? <span>{NOMI_STRUTTURE[c.struttura]}</span> : null}
        <Dettaglio c={c} />
      </span>
      <Segnali c={c} />
    </Link>
  );
}

export function Tabellone({
  carte,
  conteggi,
  parametri,
}: {
  carte: readonly CartaOperazione[];
  conteggi: Record<StatoOperazione, number>;
  parametri: Parametri;
}) {
  const perStato = (stato: StatoOperazione) => carte.filter((c) => c.stato === stato);
  return (
    <div className={stili.vistaTabellone}>
      <div className={stili.tabellone}>
        {PERCORSO.map((stato) => {
          const sue = perStato(stato);
          const titolo = `titolo-stato-${stato}`;
          return (
            <section key={stato} id={`stato-${stato}`} className={stili.colonna} aria-labelledby={titolo} data-vuota={sue.length === 0 ? "" : undefined}>
              <h2 id={titolo} className={stili.colonnaTesta}>
                <span className={stili.colonnaNome}>{NOMI_STATI[stato]}</span>
                <span className={stili.conteggio}>
                  <span className="solo-lettori">, </span>
                  {conteggi[stato]}
                  <span className="solo-lettori"> {conteggi[stato] === 1 ? "operazione" : "operazioni"}</span>
                </span>
              </h2>
              {sue.length > 0 ? (
                <ul className={stili.carte}>
                  {sue.map((c) => (
                    <li key={c.id}>
                      <Carta c={c} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="solo-lettori">Nessuna operazione.</p>
              )}
              {stato === "chiusa" && conteggi.chiusa > sue.length ? (
                <Link href={conParametri("/operazioni", parametri, { stato: "chiusa", pagina: null })} className={stili.altre}>
                  Tutte le chiuse ({conteggi.chiusa})
                </Link>
              ) : null}
            </section>
          );
        })}
      </div>
      {conteggi.abbandonata > 0 ? (
        <p className={stili.fuoriPercorso}>
          Fuori dal percorso:{" "}
          <Link href={conParametri("/operazioni", parametri, { stato: "abbandonata", pagina: null })}>
            {conteggi.abbandonata === 1 ? "1 operazione abbandonata" : `${conteggi.abbandonata} operazioni abbandonate`}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
