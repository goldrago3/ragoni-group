// Le richieste arrivate dai moduli del sito (richiamata, contatto, proposta di vendita): per prime
// quelle da lavorare (nuove, contattate, in corso), le chiuse e lo spam a un tocco. Ricerca per
// nome, email, telefono o messaggio; filtri e pagina nell'indirizzo (GET).
import type { Metadata } from "next";
import Link from "next/link";
import { richiediInterno } from "@/server/contesto";
import { elencoRichieste, STATI_APERTI, type RigaRichiesta } from "@/server/moduli/sito";
import {
  Assente,
  conParametri,
  Data,
  EtichettaStato,
  Filtri,
  IntestazionePagina,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Telefono } from "../../_parti/Telefono";
import { NOMI_STATI_RICHIESTA, NOMI_TIPI_RICHIESTA, STATI_RICHIESTA, TIPI_RICHIESTA, TONI_STATI_RICHIESTA } from "../valori";
import stili from "../sito.module.css";

export const metadata: Metadata = { title: "Richieste dal sito" };

const PERCORSO = "/sito/richieste";
const PER_PAGINA = 50;

const COLONNE: Colonna<RigaRichiesta>[] = [
  {
    chiave: "nome",
    titolo: "Chi",
    principale: true,
    cella: (r) => (
      <span className={stili.nome}>
        <span className={stili.nomeTesta}>
          {r.nome}
          {r.sospetta ? <EtichettaStato tono="attenzione">Sospetta</EtichettaStato> : null}
        </span>
        {r.messaggio ? <span className={stili.sotto}>{r.messaggio.length >= 200 ? `${r.messaggio}…` : r.messaggio}</span> : null}
      </span>
    ),
  },
  { chiave: "tipo", titolo: "Tipo", larghezza: "stretta", cella: (r) => NOMI_TIPI_RICHIESTA[r.tipo] ?? r.tipo },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    larghezza: "stretta",
    cella: (r) => <EtichettaStato tono={TONI_STATI_RICHIESTA[r.stato]}>{NOMI_STATI_RICHIESTA[r.stato]}</EtichettaStato>,
  },
  { chiave: "telefono", titolo: "Telefono", larghezza: "stretta", cella: (r) => (r.telefono ? <Telefono numero={r.telefono} /> : <Assente />) },
  { chiave: "email", titolo: "Email", telefono: "nascondi", cella: (r) => r.email ?? <Assente /> },
  { chiave: "arrivata", titolo: "Arrivata", larghezza: "stretta", cella: (r) => <Data valore={r.creato_il} formato="data-ora" /> },
];

export default async function PaginaRichieste({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const testo = parametro(parametri, "q")?.trim().slice(0, 200) || undefined;
  const stato = parametroTra(parametri, "stato", STATI_RICHIESTA);
  const tipo = parametroTra(parametri, "tipo", TIPI_RICHIESTA);
  const pagina = paginaDa(parametri);
  const elenco = await elencoRichieste(utente, { testo, stato, tipo, pagina, perPagina: PER_PAGINA });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(tipo ? [{ etichetta: NOMI_TIPI_RICHIESTA[tipo], rimuovi: togli("tipo") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { q: null, tipo: null, stato: null, pagina: null, esito: null });
  const conStato = (s: string | null) => conParametri(PERCORSO, parametri, { stato: s, pagina: null, esito: null });
  const aperte = STATI_APERTI.reduce((somma, s) => somma + (elenco.perStato[s] ?? 0), 0);
  const cosa = elenco.totale === 1 ? "richiesta" : "richieste";

  return (
    <>
      <IntestazionePagina
        titolo="Richieste dal sito"
        briciole={[{ etichetta: "Sito" }]}
        sottotitolo="Chi ha scritto dai moduli del sito: richiamate, contatti e proposte di vendita. Ognuna si segue fino a «Chiusa»."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <nav aria-label="Stato delle richieste">
          <ul className={stili.stati}>
            <li>
              <Link href={conStato(null)} className={stili.chip} aria-current={stato ? undefined : "page"}>
                Da lavorare <span className={stili.chipNumero}>{aperte}</span>
              </Link>
            </li>
            {STATI_RICHIESTA.map((s) => (
              <li key={s}>
                <Link href={conStato(s)} className={stili.chip} aria-current={s === stato ? "page" : undefined}>
                  {NOMI_STATI_RICHIESTA[s]} <span className={stili.chipNumero}>{elenco.perStato[s] ?? 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section aria-labelledby="titolo-elenco">
          <h2 id="titolo-elenco" className="solo-lettori">
            Elenco delle richieste
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra le richieste"
            ricerca={{ etichetta: "Cerca per nome, email, telefono o messaggio", valore: testo, segnaposto: "Nome, email o telefono" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ stato }}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Tipo"
              nome="tipo"
              vuota="Tutti"
              defaultValue={tipo ?? ""}
              opzioni={TIPI_RICHIESTA.map((t) => ({ valore: t, etichetta: NOMI_TIPI_RICHIESTA[t] }))}
            />
          </Filtri>
          <Tabella
            didascalia={`Richieste dal sito: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={COLONNE}
            righe={elenco.righe}
            chiave={(r) => r.id}
            collegamento={(r) => `${PERCORSO}/${r.id}`}
            vuoto={
              <Vuoto titolo={stato || attivi.length > 0 ? "Nessuna richiesta con questi filtri" : "Nessuna richiesta da lavorare"}>
                {stato || attivi.length > 0
                  ? "Prova a togliere un filtro o a cercare solo una parte del nome."
                  : "Le richieste arrivano qui dai moduli del sito (richiamata, contatti, vendi a noi). Le chiuse sono sotto «Chiusa»."}
              </Vuoto>
            }
          />
          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["richiesta", "richieste"]} />
        </section>
      </div>
    </>
  );
}
