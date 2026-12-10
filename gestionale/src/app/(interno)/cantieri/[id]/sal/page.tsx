// I SAL del cantiere. L'impresa prepara e presenta i suoi (vede solo quelli, RLS); il direttore
// dei lavori li approva o li rimanda; gli interni vedono tutto e possono prepararli per
// un'impresa. In testa quello che aspetta qualcuno: da approvare, rimandati, in bozza. Per ogni
// SAL: importo, ritenuta, pagato e residuo (il committente paga l'impresa, non Ragoni).
import type { Metadata } from "next";
import { sommaImporti } from "@/conti";
import { formatoEuro } from "@/lib/formato";
import { richiediUtente } from "@/server/contesto";
import { salDi, type Sal } from "@/server/moduli/cantieri";
import { Avviso, Data, Importo, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere, NOMI_STATI_SAL, SAL_APPROVATI } from "../../_lib/nomi";
import { residuoSal, type ResiduoSal } from "../../_lib/sal";
import { apriCantiere, RUOLI_CANTIERI } from "../../_parti/accesso";
import { Consulente, Stato } from "../../_parti/parti";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "SAL" };

type RigaSal = Sal & { conto: ResiduoSal };

/** Pagato e previsto del SAL (somme già fatte dalla query) come pagamenti, per residuoSal. */
function conto(s: Sal): ResiduoSal {
  return residuoSal(s, [
    { stato: "pagato", importo: s.pagato },
    { stato: "previsto", importo: s.previsto },
  ]);
}

function colonne(conImpresa: boolean): Colonna<RigaSal>[] {
  return [
    {
      chiave: "numero",
      titolo: "SAL",
      principale: true,
      cella: (s) => (conImpresa ? `n. ${s.numero} · ${s.impresa_nome ?? "Impresa"}` : `SAL n. ${s.numero}`),
    },
    { chiave: "data", titolo: "Data", larghezza: "stretta", cella: (s) => <Data valore={s.data} /> },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (s) => <Stato nome={NOMI_STATI_SAL[s.stato]} /> },
    { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (s) => <Importo valore={s.importo} /> },
    { chiave: "ritenuta", titolo: "Ritenuta", tipo: "numero", telefono: "nascondi", cella: (s) => <Importo valore={s.ritenuta} /> },
    { chiave: "pagato", titolo: "Pagato", tipo: "numero", cella: (s) => <Importo valore={s.conto.pagato} /> },
    {
      chiave: "residuo",
      titolo: "Da pagare",
      tipo: "numero",
      cella: (s) => (SAL_APPROVATI.includes(s.stato) ? <Importo valore={s.conto.residuo} tono={s.conto.residuo > 0 ? "attenzione" : "positivo"} /> : "—"),
    },
  ];
}

export default async function PaginaSal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno, direttore, impresa, vedeTutto } = aperto;
  const sal: RigaSal[] = (await salDi(utente, c.id)).map((s) => ({ ...s, conto: conto(s) }));
  const base = indirizzoCantiere(c.id, "sal");
  const prepara = interno || impresa;
  const nuovo = `${base}/nuovo`;

  const daApprovare = sal.filter((s) => s.stato === "presentato");
  const rimandati = sal.filter((s) => s.stato === "respinto");
  const inBozza = sal.filter((s) => s.stato === "bozza");
  const approvati = sal.filter((s) => SAL_APPROVATI.includes(s.stato));
  const decide = interno || direttore;
  const primo = daApprovare[0];

  const principale =
    decide && daApprovare.length === 1 && primo ? (
      <Pulsante href={`${base}/${primo.id}`}>Approva il SAL n. {primo.numero}</Pulsante>
    ) : prepara ? (
      <Pulsante href={nuovo} icona="piu">
        Prepara un SAL
      </Pulsante>
    ) : undefined;

  return (
    <>
      <TestaCantiere aperto={aperto} attiva="sal" azionePrincipale={principale} />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {decide && daApprovare.length > 0 ? (
          <Avviso tipo="attenzione" titolo={daApprovare.length === 1 ? "1 SAL da approvare" : `${daApprovare.length} SAL da approvare`}>
            <ul className={stili.righe}>
              {daApprovare.map((s) => (
                <li key={s.id}>
                  <Pulsante href={`${base}/${s.id}`} variante="secondario" pieno>
                    SAL n. {s.numero} di {s.impresa_nome ?? "impresa"}: {formatoEuro(s.importo, { decimali: 0 })}
                  </Pulsante>
                </li>
              ))}
            </ul>
          </Avviso>
        ) : null}
        {(interno || impresa) && rimandati.length > 0 ? (
          <Avviso tipo="errore" titolo={rimandati.length === 1 ? "1 SAL rimandato all'impresa" : `${rimandati.length} SAL rimandati all'impresa`}>
            Apri il SAL, leggi la nota del direttore dei lavori, riaprilo e correggilo.
          </Avviso>
        ) : null}
        {prepara && inBozza.length > 0 ? (
          <Avviso tipo="info" titolo={inBozza.length === 1 ? "1 SAL in bozza" : `${inBozza.length} SAL in bozza`}>
            Il direttore dei lavori lo vede quando lo presenti.
          </Avviso>
        ) : null}

        {sal.length === 0 ? (
          <Vuoto
            titolo="Nessun SAL"
            azione={
              prepara ? (
                <Pulsante href={nuovo} icona="piu">
                  Prepara il primo SAL
                </Pulsante>
              ) : undefined
            }
          >
            {impresa
              ? "Il SAL dice quanto lavoro è fatto: scrivi l'avanzamento di ogni lavorazione e presentalo al direttore dei lavori."
              : "Il SAL lo prepara l'impresa e lo approva il direttore dei lavori. Qui li trovi tutti, con quanto è stato pagato."}
          </Vuoto>
        ) : (
          <Sezione titolo={vedeTutto ? "Tutti i SAL" : "I tuoi SAL"}>
            <Tabella
              didascalia="Stati di avanzamento lavori"
              colonne={colonne(vedeTutto)}
              righe={sal}
              chiave={(s) => s.id}
              collegamento={(s) => `${base}/${s.id}`}
              evidenzia={(s) => (s.stato === "presentato" && decide ? "Da approvare" : s.stato === "respinto" && prepara ? "Rimandato" : false)}
              totali={{
                importo: <Importo valore={sommaImporti(approvati.map((s) => s.importo))} />,
                pagato: <Importo valore={sommaImporti(approvati.map((s) => s.conto.pagato))} />,
                residuo: <Importo valore={sommaImporti(approvati.map((s) => s.conto.residuo))} />,
              }}
              etichettaTotali="SAL approvati"
              nota="Importi IVA esclusa. «Da pagare» è l'importo meno la ritenuta e meno quanto già pagato."
            />
          </Sezione>
        )}
        <Consulente />
      </div>
    </>
  );
}
