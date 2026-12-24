// I pagamenti del cantiere: chi paga (il cliente, o Ragoni sui cantieri delle nostre
// operazioni), a chi, quando e quanto, per quale SAL; pagati, previsti e residui. Ragoni
// Renovation non incassa né paga i lavori: qui si seguono, non si muovono soldi. L'impresa vede
// solo quelli che riceve (RLS); tecnico e direttore dei lavori tutti.
import type { Metadata } from "next";
import Link from "next/link";
import { sommaImporti } from "@/conti";
import { richiediUtente } from "@/server/contesto";
import { pagamentiDi, salDi, type Pagamento } from "@/server/moduli/cantieri";
import { Assente, CampoData, Data, GruppoKpi, Importo, Kpi, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere, NOMI_PAGATORI, NOMI_STATI_PAGAMENTO, SAL_APPROVATI } from "../../_lib/nomi";
import { residuoSal } from "../../_lib/sal";
import { apriCantiere, oggi, RUOLI_CANTIERI } from "../../_parti/accesso";
import { Conferma, Consulente, Stato } from "../../_parti/parti";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import { annullaPagamentoAzione, segnaPagatoAzione } from "../../azioni";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Pagamenti" };

function colonne(cantiereId: string, interno: boolean, giorno: string): Colonna<Pagamento>[] {
  const base: Colonna<Pagamento>[] = [
    {
      chiave: "descrizione",
      titolo: "Pagamento",
      principale: true,
      cella: (g) => (
        <span className={stili.rigaVoce}>
          <span>{g.descrizione}</span>
          {g.sal_id && g.sal_numero !== null ? (
            <span className={stili.rigaDettaglio}>
              {/* Per gli interni la riga intera porta al pagamento: un link dentro un altro link
                  non si può (un link per riga), e il SAL resta scritto in chiaro. */}
              {interno && g.stato !== "annullato" ? (
                <>
                  SAL n. {g.sal_numero}
                  {g.sal_impresa_nome ? ` di ${g.sal_impresa_nome}` : ""}
                </>
              ) : (
                <Link href={`${indirizzoCantiere(cantiereId, "sal")}/${g.sal_id}`}>
                  SAL n. {g.sal_numero}
                  {g.sal_impresa_nome ? ` di ${g.sal_impresa_nome}` : ""}
                </Link>
              )}
            </span>
          ) : null}
        </span>
      ),
    },
    { chiave: "beneficiario", titolo: "A chi", cella: (g) => g.beneficiario_nome ?? <Assente /> },
    { chiave: "pagatore", titolo: "Chi paga", telefono: "nascondi", cella: (g) => NOMI_PAGATORI[g.pagatore] },
    {
      chiave: "data",
      titolo: "Quando",
      cella: (g) =>
        g.stato === "pagato" ? (
          <Data valore={g.data_pagamento} />
        ) : (
          <span className={g.stato === "previsto" && g.data_prevista !== null && g.data_prevista < giorno ? stili.negativo : undefined}>
            <Data valore={g.data_prevista} />
            {g.stato === "previsto" && g.data_prevista !== null && g.data_prevista < giorno ? " (scaduto)" : null}
          </span>
        ),
    },
    {
      chiave: "importo",
      titolo: "Importo",
      tipo: "numero",
      cella: (g) => (g.stato === "annullato" ? <s><Importo valore={g.importo} /></s> : <Importo valore={g.importo} />),
    },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (g) => <Stato nome={NOMI_STATI_PAGAMENTO[g.stato]} /> },
  ];
  if (!interno) return base;
  return [
    ...base,
    {
      chiave: "comandi",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (g) =>
        g.stato === "previsto" ? (
          <span className={stili.comandiScheda}>
            <Conferma
              id={`pagato-${g.id}`}
              titolo="Segnare il pagamento come fatto?"
              descrizione={`${g.descrizione}: il committente ha pagato ${g.beneficiario_nome ?? "il beneficiario"}.`}
              apri={{ etichetta: "Pagato", variante: "secondario", dimensione: "piccolo" }}
              conferma="Segna pagato"
              variante="principale"
              azione={segnaPagatoAzione}
              campi={{ cantiereId, pagamentoId: g.id }}
            >
              <CampoData etichetta="Pagato il" nome="dataPagamento" defaultValue={giorno} required />
            </Conferma>
            <Conferma
              id={`annulla-${g.id}`}
              titolo="Annullare il pagamento previsto?"
              descrizione="Resta nell'elenco, barrato, e non conta più nei totali."
              apri={{ etichetta: "Annulla", variante: "filo", dimensione: "piccolo" }}
              conferma="Annulla il pagamento"
              azione={annullaPagamentoAzione}
              campi={{ cantiereId, pagamentoId: g.id }}
            />
          </span>
        ) : null,
    },
  ];
}

export default async function PaginaPagamenti({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno, vedeTutto } = aperto;
  const giorno = oggi();
  const [pagamenti, sal] = await Promise.all([pagamentiDi(utente, c.id), salDi(utente, c.id)]);
  const pagati = pagamenti.filter((g) => g.stato === "pagato");
  const previsti = pagamenti.filter((g) => g.stato === "previsto");
  const scaduti = previsti.filter((g) => g.data_prevista !== null && g.data_prevista < giorno);
  // Quanto resta da pagare sui SAL approvati: importo meno ritenuta meno pagato (residuoSal).
  const residuo = sommaImporti(
    sal
      .filter((s) => SAL_APPROVATI.includes(s.stato))
      .map(
        (s) =>
          residuoSal(s, [
            { stato: "pagato", importo: s.pagato },
            { stato: "previsto", importo: s.previsto },
          ]).residuo,
      ),
  );
  const nuovo = `${indirizzoCantiere(c.id, "pagamenti")}/nuovo`;

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="pagamenti"
        azionePrincipale={
          interno ? (
            <Pulsante href={nuovo} icona="piu">
              Registra un pagamento
            </Pulsante>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <GruppoKpi etichetta="Pagamenti del cantiere" colonne={vedeTutto ? 4 : 2}>
          <Kpi etichetta="Pagato" valore={<Importo valore={sommaImporti(pagati.map((g) => g.importo))} decimali={0} />} nota={`${pagati.length} pagamenti`} />
          <Kpi
            etichetta="Previsto"
            valore={<Importo valore={sommaImporti(previsti.map((g) => g.importo))} decimali={0} />}
            nota={scaduti.length > 0 ? `${scaduti.length} con la data passata` : `${previsti.length} da pagare`}
            tono={scaduti.length > 0 ? "attenzione" : undefined}
          />
          {vedeTutto ? (
            <>
              <Kpi
                etichetta="Residuo sui SAL approvati"
                valore={<Importo valore={residuo} decimali={0} />}
                nota="Importo meno ritenuta, meno pagato"
                href={indirizzoCantiere(c.id, "sal")}
              />
              {/* Parole corte: nel posto di un numero una frase lunga va su tre righe. */}
              <Kpi etichetta="Chi paga" valore={c.cliente_id ? "Il cliente" : "Ragoni"} nota={c.cliente_nome ?? "Cantiere di una nostra operazione"} />
            </>
          ) : null}
        </GruppoKpi>
        {pagamenti.length === 0 ? (
          <Vuoto
            titolo="Nessun pagamento"
            azione={
              interno ? (
                <Pulsante href={nuovo} icona="piu">
                  Registra il primo pagamento
                </Pulsante>
              ) : undefined
            }
          >
            {interno
              ? "Registra i pagamenti previsti e fatti dal committente alle imprese e ai tecnici: si vede quanto resta da pagare su ogni SAL."
              : "Non ci sono pagamenti registrati che ti riguardano."}
          </Vuoto>
        ) : (
          <Sezione titolo="Tutti i pagamenti">
            <Tabella
              didascalia="Pagamenti del cantiere"
              colonne={colonne(c.id, interno, giorno)}
              righe={pagamenti}
              chiave={(g) => g.id}
              collegamento={interno ? (g) => (g.stato === "annullato" ? undefined : `${indirizzoCantiere(c.id, "pagamenti")}/${g.id}`) : undefined}
              evidenzia={(g) => (g.stato === "previsto" && g.data_prevista !== null && g.data_prevista < giorno ? "Data passata" : false)}
              nota="Importi come da fattura dell'impresa o del tecnico al committente."
            />
          </Sezione>
        )}
        <Consulente />
      </div>
    </>
  );
}
