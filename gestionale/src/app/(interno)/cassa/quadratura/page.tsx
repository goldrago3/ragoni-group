// La quadratura: il saldo della banca, scritto a mano, contro la somma dei salvadanai a quella data.
// La differenza la calcola il motore (quadratura); lo storico dei controlli resta, con chi li ha
// fatti. Se non quadra, di solito mancano movimenti: le righe della banca da abbinare li mostrano.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { paginaQuadratura, type RigaQuadratura } from "@/server/moduli/cassa";
import {
  Assente,
  Avviso,
  Data,
  Dialogo,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  paginaDa,
  Paginazione,
  Pulsante,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloQuadratura } from "../_parti/ModuloQuadratura";
import { SchedeCassa } from "../_parti/parti";
import { eliminaQuadraturaAzione } from "../azioni";
import stili from "../cassa.module.css";

export const metadata: Metadata = { title: "Quadratura" };

const PERCORSO = "/cassa/quadratura";
const PER_PAGINA = 20;

const COLONNE: Colonna<RigaQuadratura>[] = [
  { chiave: "data", titolo: "Data", principale: true, cella: (q) => <Data valore={q.data} /> },
  { chiave: "banca", titolo: "Saldo della banca", tipo: "numero", cella: (q) => <Importo valore={q.saldo_banca} /> },
  { chiave: "somma", titolo: "Somma dei salvadanai", tipo: "numero", cella: (q) => <Importo valore={q.somma_salvadanai} /> },
  {
    chiave: "differenza",
    titolo: "Differenza",
    tipo: "numero",
    telefono: "testa",
    cella: (q) => (
      <Importo valore={q.differenza} segno tono={q.differenza === 0 ? "positivo" : "negativo"} descrizione={q.differenza === 0 ? "quadra" : "non quadra"} />
    ),
  },
  {
    chiave: "chi",
    titolo: "Registrato",
    telefono: "nascondi",
    cella: (q) => (
      <>
        {q.creato_da_nome ?? <Assente />}
        {q.note ? <span className={stili.dettagli}>{q.note}</span> : null}
      </>
    ),
  },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: (q) => (
      <Dialogo
        titolo="Togliere questo controllo dallo storico?"
        apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
        azioni={
          <Pulsante type="submit" form={`togli-${q.id}`} variante="pericolo">
            Togli il controllo
          </Pulsante>
        }
      >
        <form id={`togli-${q.id}`} action={eliminaQuadraturaAzione}>
          <input type="hidden" name="id" value={q.id} />
        </form>
        <p>
          Il controllo del <Data valore={q.data} /> sparisce dallo storico. I movimenti non cambiano. Serve se il saldo era scritto sbagliato.
        </p>
      </Dialogo>
    ),
  },
];

export default async function PaginaQuadratura({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const pagina = paginaDa(parametri);
  const q = await paginaQuadratura(utente, { pagina, perPagina: PER_PAGINA });
  const ultima = pagina === 1 ? (q.storico[0] ?? null) : null;

  return (
    <>
      <IntestazionePagina
        titolo="Quadratura"
        sottotitolo="La somma dei salvadanai deve essere uguale al saldo della banca. Controlla almeno una volta al mese."
      >
        <SchedeCassa attiva="/cassa/quadratura" daAbbinare={q.daAbbinare.conteggio} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="La quadratura in numeri">
          <Kpi etichetta="Somma dei salvadanai" valore={<Importo valore={q.somma} />} nota="A oggi: è quanto deve esserci in banca" href="/cassa/salvadanai" />
          {ultima ? (
            <Kpi
              etichetta="Ultimo controllo"
              valore={<Importo valore={ultima.differenza} segno />}
              tono={ultima.differenza === 0 ? "positivo" : "negativo"}
              giudizio={ultima.differenza === 0 ? "quadra" : "non quadra"}
              nota={
                <>
                  Differenza al <Data valore={ultima.data} />
                </>
              }
            />
          ) : null}
          <Kpi
            etichetta="Righe della banca da abbinare"
            valore={<Numero valore={q.daAbbinare.conteggio} />}
            tono={q.daAbbinare.conteggio > 0 ? "attenzione" : "neutro"}
            nota={
              q.daAbbinare.conteggio > 0 ? (
                <>
                  Entrate <Importo valore={q.daAbbinare.entrate} />, uscite <Importo valore={q.daAbbinare.uscite} />
                </>
              ) : (
                "Tutte abbinate o ignorate"
              )
            }
            href="/cassa/estratti"
          />
        </GruppoKpi>

        {q.avvisi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Movimenti che non contano">
            {q.avvisi.join(" ")} Finché non si correggono, la somma dei salvadanai non li comprende.
          </Avviso>
        ) : null}
        {q.daAbbinare.conteggio > 0 ? (
          <Avviso
            tipo="info"
            variante="striscia"
            azioni={
              <Pulsante href="/cassa/estratti" variante="secondario" dimensione="piccolo">
                Abbina le righe
              </Pulsante>
            }
          >
            Se non quadra, guarda prima le righe della banca da abbinare: di solito sono i movimenti che mancano.
          </Avviso>
        ) : null}

        <Sezione titolo="Nuovo controllo" descrizione="Scrivi il saldo che vedi nell'home banking: la differenza si vede subito, prima di registrare.">
          <ModuloQuadratura
            oggi={q.oggi}
            andamento={q.andamento}
            suggerimento={q.suggerimento ? { data: q.suggerimento.data, saldo: q.suggerimento.saldo, estratto: q.suggerimento.estratto } : null}
          />
        </Sezione>

        <Sezione titolo="Storico dei controlli">
          <Tabella
            didascalia={`Controlli di quadratura, pagina ${pagina}`}
            mostraDidascalia={false}
            colonne={COLONNE}
            righe={q.storico}
            chiave={(r) => r.id}
            evidenzia={(r) => (r.differenza !== 0 ? "Non quadrava" : null)}
            vuoto={<Vuoto titolo="Nessun controllo ancora">Il primo controllo si fa qui sopra: basta il saldo della banca di oggi.</Vuoto>}
          />
          <Paginazione pagina={pagina} totale={q.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["controllo", "controlli"]} />
        </Sezione>
      </div>
    </>
  );
}
