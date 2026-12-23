// La ricerca globale: parole in qualsiasi ordine («roma quarto 10»), codici brevi («ml31»),
// nomi di persone, documenti, fatture (numero e controparte), offerte e incarichi di Renovation
// («2026-004»). Ognuno trova solo ciò che può vedere: la vista del database gira con i permessi
// di chi cerca. Un codice esatto porta dritto alla sua pagina.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { preparaRicerca } from "@/lib/ricerca";
import { richiediUtente } from "@/server/contesto";
import { NOMI_TIPI_DOCUMENTO } from "@/server/documenti";
import { cercaOvunque, NOMI_TIPI_RISULTATO, type RisultatoRicerca, type TipoRisultato } from "@/server/ricerca";
import { IntestazionePagina, Pila, Pulsante, Vuoto, parametro, type Parametri } from "@/ui";
import { righeRisultato } from "./valori";
import stili from "./cerca.module.css";

export const metadata: Metadata = { title: "Cerca" };

const ORDINE: readonly TipoRisultato[] = ["bene", "operazione", "cantiere", "contatto", "fattura", "offerta", "incarico", "documento"];
const LIMITE = 60;

export default async function PaginaCerca({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["amministratore", "socio", "collaboratore"] });
  const parametri = await searchParams;
  const testo = (parametro(parametri, "q") ?? "").slice(0, 200);
  const risultati = testo ? await cercaOvunque(utente, testo, LIMITE) : [];

  // Un codice breve che corrisponde a una cosa sola: si va dritti alla sua pagina.
  const { codice } = preparaRicerca(testo);
  const esatti = codice ? risultati.filter((r) => r.codice === codice) : [];
  if (esatti.length === 1 && esatti[0]) redirect(esatti[0].indirizzo);

  const gruppi = ORDINE.map((tipo) => ({ tipo, voci: risultati.filter((r) => r.tipo === tipo) })).filter((g) => g.voci.length > 0);

  return (
    <Pila spazio="largo">
      <IntestazionePagina
        titolo="Cerca"
        sottotitolo="Parole in qualsiasi ordine, codici brevi come ML-031, nomi, documenti, fatture e offerte (2026-004)."
      />

      <form role="search" action="/cerca" method="get" className={stili.modulo}>
        <label htmlFor="cerca-pagina" className="solo-lettori">
          Cerca nel gestionale
        </label>
        <input
          id="cerca-pagina"
          className={stili.campo}
          type="search"
          name="q"
          defaultValue={testo}
          placeholder="Per esempio: roma quarto 10, ml31, Rossi"
          autoComplete="off"
          enterKeyHint="search"
          spellCheck={false}
          autoFocus={!testo}
        />
        <Pulsante type="submit">Cerca</Pulsante>
      </form>

      {!testo ? null : risultati.length === 0 ? (
        <Vuoto titolo={`Nessun risultato per «${testo}»`}>
          Prova con meno parole, solo il comune o solo la via, oppure con il codice breve. Le parole come «via», «di», «del»
          non contano.
        </Vuoto>
      ) : (
        <Pila spazio="largo">
          <p className="grigio piccolo" role="status">
            {risultati.length === LIMITE
              ? `I primi ${LIMITE} risultati: aggiungi una parola per restringere.`
              : risultati.length === 1
                ? "Un risultato."
                : `${risultati.length} risultati.`}
          </p>
          {gruppi.map(({ tipo, voci }) => (
            <section key={tipo} aria-labelledby={`gruppo-${tipo}`} className={stili.gruppo}>
              <h2 id={`gruppo-${tipo}`} className={stili.titoloGruppo}>
                {NOMI_TIPI_RISULTATO[tipo]} <span className="grigio cifre">{voci.length}</span>
              </h2>
              <ul className={stili.elenco}>
                {voci.map((voce) => (
                  <Risultato key={`${voce.tipo}-${voce.id}`} voce={voce} />
                ))}
              </ul>
            </section>
          ))}
        </Pila>
      )}
    </Pila>
  );
}

function Risultato({ voce }: { voce: RisultatoRicerca }) {
  const { titolo, dettaglio } = righeRisultato(voce, NOMI_TIPI_DOCUMENTO);
  return (
    <li>
      <Link href={voce.indirizzo} className={stili.voce}>
        {voce.codice ? <span className={`${stili.codice} cifre`}>{voce.codice}</span> : null}
        <span className={stili.testi}>
          <span className={stili.titolo}>{titolo}</span>
          {dettaglio ? <span className={`${stili.dettaglio} grigio`}>{dettaglio}</span> : null}
        </span>
      </Link>
    </li>
  );
}
