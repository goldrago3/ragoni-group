// «Vendite»: le unità dell'operazione una per una (prezzo atteso, listino, stato, date, prezzo
// del rogito, acquirente) e i totali contro il previsto: venduto, in trattativa, scostamento sulle
// unità vendute e proiezione dell'incasso.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { testataOperazione, unitaOperazione, type RigaUnita } from "@/server/moduli/operazioni";
import { Avviso, Data, EtichettaStato, GruppoKpi, Importo, Kpi, Pila, Pulsante, Superficie, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Testata } from "../../_parti/Testata";
import { eUuid, NOMI_STATI_UNITA, TONI_STATI_UNITA, totaliVendite } from "../../valori";
import stili from "../../operazioni.module.css";

export const metadata: Metadata = { title: "Vendite" };

/** La data dello stato in cui è l'unità: rogito, compromesso o proposta. */
function dataDelPasso(u: RigaUnita) {
  if (u.dataRogito) return { etichetta: "rogito", data: u.dataRogito };
  if (u.dataPreliminare) return { etichetta: "compromesso", data: u.dataPreliminare };
  if (u.dataProposta) return { etichetta: "proposta", data: u.dataProposta };
  return null;
}

const COLONNE: readonly Colonna<RigaUnita>[] = [
  {
    chiave: "nome",
    titolo: "Unità",
    principale: true,
    cella: (u) => (
      <span className={stili.nomeCella}>
        {u.nome}
        {u.acquirente ? <span className="grigio piccolo">{u.acquirente}</span> : null}
      </span>
    ),
  },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (u) => <EtichettaStato tono={TONI_STATI_UNITA[u.stato]}>{NOMI_STATI_UNITA[u.stato]}</EtichettaStato> },
  { chiave: "mq", titolo: "Superficie", tipo: "numero", telefono: "nascondi", cella: (u) => <Superficie mq={u.mq} /> },
  { chiave: "atteso", titolo: "Prezzo atteso", tipo: "numero", cella: (u) => <Importo valore={u.prezzoAtteso} decimali={0} /> },
  { chiave: "listino", titolo: "Listino", tipo: "numero", cella: (u) => <Importo valore={u.prezzoListino} decimali={0} /> },
  { chiave: "vendita", titolo: "Prezzo di vendita", tipo: "numero", cella: (u) => (u.prezzoVendita !== null ? <Importo valore={u.prezzoVendita} decimali={0} /> : "—") },
  {
    chiave: "data",
    titolo: "Data",
    cella: (u) => {
      const passo = dataDelPasso(u);
      return passo ? (
        <>
          <Data valore={passo.data} /> <span className="grigio piccolo">{passo.etichetta}</span>
        </>
      ) : (
        "—"
      );
    },
  },
];

export default async function PaginaVendite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();
  const unita = await unitaOperazione(utente, id);
  const oggi = dataIso(adesso());
  const t = totaliVendite(unita);
  const nuova = (
    <Pulsante href={`/operazioni/${id}/vendite/nuova`} icona="piu">
      Nuova unità
    </Pulsante>
  );

  return (
    <>
      <Testata scheda={scheda} sezione="vendite" oggi={oggi} azionePrincipale={nuova} />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {unita.length === 0 ? (
          <Vuoto titolo="Nessuna unità in vendita" azione={nuova}>
            Scrivi le unità che nasceranno dall&apos;operazione (per un frazionamento: una per appartamento) con il prezzo atteso del piano: servono al
            confronto tra previsto e realizzato.
          </Vuoto>
        ) : (
          <>
            <GruppoKpi etichetta={`Vendite di ${scheda.codice}`} colonne={4}>
              <Kpi etichetta="Vendute" valore={`${t.vendute} di ${t.unita}`} nota={t.inTrattativa > 0 ? `${t.inTrattativa} in trattativa` : "nessuna in trattativa"} />
              <Kpi
                etichetta="Realizzato"
                valore={<Importo valore={t.realizzato} decimali={0} />}
                nota={t.previstoVendute !== null ? <>previsto per le vendute <Importo valore={t.previstoVendute} decimali={0} /></> : "rogiti fatti"}
              />
              <Kpi
                etichetta="Scostamento"
                valore={<Importo valore={t.scostamento} decimali={0} segno />}
                tono={t.scostamento === null ? undefined : t.scostamento < 0 ? "negativo" : "positivo"}
                giudizio={t.scostamento === null ? undefined : t.scostamento < 0 ? "sotto il previsto" : "sopra il previsto"}
                nota="sulle unità vendute"
              />
              <Kpi
                etichetta="Proiezione dell'incasso"
                valore={<Importo valore={t.proiezione} decimali={0} />}
                nota={t.previsto !== null ? <>previsto <Importo valore={t.previsto} decimali={0} /></> : "previsto mancante"}
              />
            </GruppoKpi>
            {t.senzaPrezzoAtteso > 0 ? (
              <Avviso tipo="attenzione" variante="striscia" titolo="Prezzo atteso mancante">
                {t.senzaPrezzoAtteso === 1 ? "A un'unità manca il prezzo atteso" : `A ${t.senzaPrezzoAtteso} unità manca il prezzo atteso`}: il previsto è
                incompleto.
              </Avviso>
            ) : null}
            <Tabella
              didascalia={`Unità di ${scheda.codice}`}
              larga
              colonne={COLONNE}
              righe={unita}
              chiave={(u) => u.id}
              collegamento={(u) => `/operazioni/${id}/vendite/${u.id}`}
              totali={{
                atteso: <Importo valore={t.previsto} decimali={0} />,
                listino: <Importo valore={t.listino} decimali={0} />,
                vendita: <Importo valore={t.realizzato} decimali={0} />,
              }}
              etichettaTotali="Totale"
              nota="Le vendite incassate entrano nel libro cassa come incassi: lì si vede l'utile vero."
            />
          </>
        )}
      </Pila>
    </>
  );
}
