// Gli estratti conto importati, dal più recente, con quante righe restano da abbinare. Ogni riga
// della banca si abbina a un movimento (proposta automatica o scelta a mano), diventa un movimento
// nuovo o si ignora: così la cassa segue la banca e la quadratura torna.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { elencoEstratti, type Estratto } from "@/server/moduli/estratti";
import {
  Assente,
  Data,
  EtichettaStato,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  paginaDa,
  Paginazione,
  Pulsante,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SchedeCassa } from "../_parti/parti";
import stili from "../cassa.module.css";

export const metadata: Metadata = { title: "Estratti conto" };

const PERCORSO = "/cassa/estratti";
const PER_PAGINA = 20;

const COLONNE: Colonna<Estratto>[] = [
  {
    chiave: "nome",
    titolo: "Estratto",
    principale: true,
    larghezza: "larga",
    cella: (e) => (
      <>
        <span className={stili.descrizione}>{e.nome_file}</span>
        <span className={stili.dettagli}>
          {e.banca ? `${e.banca} · ` : ""}importato il <Data valore={e.importato_il} />
          {e.importato_da_nome ? ` da ${e.importato_da_nome}` : ""}
        </span>
      </>
    ),
  },
  {
    chiave: "periodo",
    titolo: "Periodo",
    cella: (e) =>
      e.dal && e.al ? (
        <>
          <Data valore={e.dal} /> – <Data valore={e.al} />
        </>
      ) : (
        <Assente />
      ),
  },
  {
    chiave: "stato",
    titolo: "Da abbinare",
    telefono: "testa",
    cella: (e) =>
      e.da_abbinare > 0 ? (
        <EtichettaStato tono="attenzione">{e.da_abbinare === 1 ? "1 da abbinare" : `${e.da_abbinare} da abbinare`}</EtichettaStato>
      ) : (
        <EtichettaStato tono="positivo">Tutto abbinato</EtichettaStato>
      ),
  },
  { chiave: "righe", titolo: "Righe", tipo: "numero", telefono: "nascondi", cella: (e) => <Numero valore={e.righe} /> },
  { chiave: "entrate", titolo: "Entrate", tipo: "numero", telefono: "nascondi", cella: (e) => <Importo valore={e.entrate} /> },
  { chiave: "uscite", titolo: "Uscite", tipo: "numero", telefono: "nascondi", cella: (e) => <Importo valore={e.uscite} /> },
  { chiave: "saldo", titolo: "Saldo finale", tipo: "numero", cella: (e) => <Importo valore={e.saldo_finale} /> },
];

export default async function PaginaEstratti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const pagina = paginaDa(parametri);
  const { estratti, totale, daAbbinare, ultimo } = await elencoEstratti(utente, { pagina, perPagina: PER_PAGINA });

  return (
    <>
      <IntestazionePagina
        titolo="Estratti conto"
        sottotitolo="Le righe della banca, una per una: ognuna si abbina a un movimento della cassa."
        azionePrincipale={
          <Pulsante href="/cassa/estratti/importa" icona="carica">
            Importa un estratto
          </Pulsante>
        }
      >
        <SchedeCassa attiva="/cassa/estratti" daAbbinare={daAbbinare} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {totale > 0 ? (
          <GruppoKpi etichetta="Gli estratti in numeri">
            <Kpi
              etichetta="Righe da abbinare"
              valore={<Numero valore={daAbbinare} />}
              tono={daAbbinare > 0 ? "attenzione" : "positivo"}
              giudizio={daAbbinare > 0 ? undefined : "tutto abbinato"}
              nota="In tutti gli estratti"
            />
            <Kpi
              etichetta="Ultimo saldo della banca"
              valore={<Importo valore={ultimo?.saldo_finale} />}
              nota={
                ultimo?.al ? (
                  <>
                    Al <Data valore={ultimo.al} />, da «{ultimo.nome_file}»
                  </>
                ) : (
                  "Nessun estratto con il saldo finale"
                )
              }
              href="/cassa/quadratura"
            />
          </GruppoKpi>
        ) : null}
        <Tabella
          didascalia={`Estratti conto, pagina ${pagina}`}
          mostraDidascalia={false}
          colonne={COLONNE}
          righe={estratti}
          chiave={(e) => e.id}
          collegamento={(e) => (e.da_abbinare > 0 ? `${PERCORSO}/${e.id}?stato=da_abbinare` : `${PERCORSO}/${e.id}`)}
          vuoto={
            <Vuoto
              titolo="Nessun estratto conto"
              azione={
                <Pulsante href="/cassa/estratti/importa" icona="carica">
                  Importa il primo estratto
                </Pulsante>
              }
            >
              Scarica dall&apos;home banking l&apos;estratto in CSV: le righe si abbinano ai movimenti, e quelle senza movimento diventano movimenti con un
              tocco.
            </Vuoto>
          }
        />
        <Paginazione pagina={pagina} totale={totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["estratto", "estratti"]} />
      </div>
    </>
  );
}
