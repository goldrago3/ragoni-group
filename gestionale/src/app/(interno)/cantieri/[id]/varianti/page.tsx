// Le varianti del cantiere: che cosa cambia, quanto costa in più (o in meno), quanti giorni, e
// se è approvata. Le vede tutta la squadra del cantiere (e il cliente nella sua area). Gli
// interni le scrivono, le approvano o le respingono e vedono l'effetto sul budget: spesa
// prevista e margine con le varianti approvate, e con quelle ancora proposte.
import type { Metadata } from "next";
import { sommaImporti } from "@/conti";
import { richiediUtente } from "@/server/contesto";
import { riepilogoCantiere, variantiDi, type Variante } from "@/server/moduli/cantieri";
import { Assente, Data, GruppoKpi, Importo, Kpi, Numero, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere, NOMI_STATI_VARIANTE } from "../../_lib/nomi";
import { margineCantiere } from "../../_lib/quadro";
import { apriCantiere, oggi, RUOLI_CANTIERI } from "../../_parti/accesso";
import { Consulente, Stato } from "../../_parti/parti";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import { decidiVarianteAzione } from "../../azioni";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Varianti" };

function colonne(cantiereId: string, interno: boolean, giorno: string): Colonna<Variante>[] {
  const base: Colonna<Variante>[] = [
    {
      chiave: "descrizione",
      titolo: "Variante",
      principale: true,
      larghezza: "larga",
      cella: (v) => (
        <span className={stili.rigaVoce}>
          <span>
            n. {v.numero} · {v.descrizione}
          </span>
          {v.impresa_nome ? <span className={stili.rigaDettaglio}>{v.impresa_nome}</span> : null}
        </span>
      ),
    },
    { chiave: "data", titolo: "Data", larghezza: "stretta", cella: (v) => <Data valore={v.data} /> },
    { chiave: "importo", titolo: "Costo", tipo: "numero", cella: (v) => <Importo valore={v.importo} segno /> },
    { chiave: "giorni", titolo: "Giorni", tipo: "numero", telefono: "nascondi", cella: (v) => <Numero valore={v.giorni} conSegno={false} /> },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (v) => <Stato nome={NOMI_STATI_VARIANTE[v.stato]} /> },
  ];
  if (!interno) return base;
  return [
    ...base,
    {
      chiave: "comandi",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (v) =>
        v.stato === "proposta" ? (
          <span className={stili.comandiScheda}>
            {(["approvata", "respinta"] as const).map((decisione) => (
              <form key={decisione} action={decidiVarianteAzione}>
                <input type="hidden" name="cantiereId" value={cantiereId} />
                <input type="hidden" name="varianteId" value={v.id} />
                <input type="hidden" name="decisione" value={decisione} />
                <input type="hidden" name="data" value={giorno} />
                <Pulsante type="submit" variante={decisione === "approvata" ? "principale" : "secondario"} dimensione="piccolo">
                  {decisione === "approvata" ? "Approva" : "Respingi"}
                </Pulsante>
              </form>
            ))}
          </span>
        ) : null,
    },
  ];
}

export default async function PaginaVarianti({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno } = aperto;
  const giorno = oggi();
  const [varianti, dati] = await Promise.all([variantiDi(utente, c.id), interno ? riepilogoCantiere(utente, c.id) : Promise.resolve(null)]);
  const margine = dati ? margineCantiere(c, dati, giorno) : null;
  const approvate = varianti.filter((v) => v.stato === "approvata");
  const proposte = varianti.filter((v) => v.stato === "proposta");
  const giorniApprovati = approvate.reduce((somma, v) => somma + v.giorni, 0);
  const nuova = `${indirizzoCantiere(c.id, "varianti")}/nuova`;

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="varianti"
        azionePrincipale={
          interno ? (
            <Pulsante href={nuova} icona="piu">
              Nuova variante
            </Pulsante>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {varianti.length > 0 ? (
          <GruppoKpi etichetta="Effetto delle varianti" colonne={margine ? 4 : 2}>
            <Kpi
              etichetta="Varianti approvate"
              valore={<Importo valore={sommaImporti(approvate.map((v) => v.importo))} segno />}
              nota={giorniApprovati === 0 ? "Tempi invariati" : `${giorniApprovati > 0 ? "+" : ""}${giorniApprovati} giorni`}
            />
            <Kpi
              etichetta="Proposte da decidere"
              valore={<Importo valore={sommaImporti(proposte.map((v) => v.importo))} segno />}
              nota={proposte.length === 1 ? "1 variante" : `${proposte.length} varianti`}
              tono={proposte.length > 0 ? "attenzione" : undefined}
            />
            {margine ? (
              <>
                <Kpi
                  etichetta="Margine sul budget"
                  valore={margine.margine === null ? <Assente /> : <Importo valore={margine.margine} segno />}
                  nota={margine.budget === null ? "Budget dei lavori mancante" : "Con le varianti approvate"}
                  tono={margine.margine === null ? undefined : margine.margine < 0 ? "negativo" : "positivo"}
                />
                <Kpi
                  etichetta="Se approvi le proposte"
                  valore={margine.margineConProposte === null ? <Assente /> : <Importo valore={margine.margineConProposte} segno />}
                  nota="Margine con tutte le varianti proposte"
                  tono={margine.margineConProposte === null ? undefined : margine.margineConProposte < 0 ? "negativo" : "positivo"}
                />
              </>
            ) : null}
          </GruppoKpi>
        ) : null}
        {varianti.length === 0 ? (
          <Vuoto
            titolo="Nessuna variante"
            azione={
              interno ? (
                <Pulsante href={nuova} icona="piu">
                  Scrivi una variante
                </Pulsante>
              ) : undefined
            }
          >
            Una variante cambia i lavori previsti: costo in più o in meno, giorni, e chi la fa. Conta nel budget quando è approvata.
          </Vuoto>
        ) : (
          <Sezione titolo="Tutte le varianti">
            <Tabella
              didascalia="Varianti del cantiere"
              colonne={colonne(c.id, interno, giorno)}
              righe={varianti}
              chiave={(v) => v.id}
              collegamento={interno ? (v) => `${indirizzoCantiere(c.id, "varianti")}/${v.id}` : undefined}
              evidenzia={(v) => (v.stato === "proposta" ? "Da decidere" : false)}
              nota="Importi IVA esclusa: positivo = costa di più, negativo = si risparmia."
            />
          </Sezione>
        )}
        <Consulente />
      </div>
    </>
  );
}
