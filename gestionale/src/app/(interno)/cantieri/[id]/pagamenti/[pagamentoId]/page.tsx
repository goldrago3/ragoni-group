// Un pagamento del cantiere: nuovo (indirizzo «nuovo», anche da un SAL con ?sal=) o da
// correggere. Lo registrano amministratore e soci per seguire chi deve ancora ricevere che cosa:
// il pagamento lo fa il committente all'impresa o al tecnico, non Ragoni Renovation.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { leggiPagamento, personeOpzioni, salDi } from "@/server/moduli/cantieri";
import { formatoEuro } from "@/lib/formato";
import { Avviso, parametro, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo } from "../../../_lib/campi";
import { indirizzoCantiere, NOMI_PAGATORI, NOMI_STATI_PAGAMENTO, SAL_APPROVATI } from "../../../_lib/nomi";
import { residuoSal } from "../../../_lib/sal";
import { apriCantiere, idDallIndirizzo, oggi } from "../../../_parti/accesso";
import { ModuloPagamento } from "../../../_parti/ModuliCantiere";
import { Consulente, Stato } from "../../../_parti/parti";
import { TestaParte } from "../../../_parti/TestaCantiere";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "Pagamento" };

export default async function PaginaPagamento({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; pagamentoId: string }>;
  searchParams: Promise<Parametri>;
}) {
  const utente = await richiediInterno();
  const { id, pagamentoId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const c = aperto.cantiere;
  const nuovo = pagamentoId === "nuovo";
  const [pagamento, persone, sal] = await Promise.all([
    nuovo ? Promise.resolve(null) : leggiPagamento(utente, c.id, idDallIndirizzo(pagamentoId)),
    personeOpzioni(utente, c.id),
    salDi(utente, c.id),
  ]);
  if (!nuovo && !pagamento) notFound();

  const approvati = sal.filter((s) => SAL_APPROVATI.includes(s.stato) || s.id === pagamento?.sal_id);
  const opzioniSal = approvati.map((s) => ({
    valore: s.id,
    etichetta: `SAL n. ${s.numero} di ${s.impresa_nome ?? "impresa"} (${formatoEuro(s.importo, { decimali: 0 })})`,
  }));
  const chiPaga = c.cliente_id ? `${NOMI_PAGATORI.cliente}${c.cliente_nome ? ` (${c.cliente_nome})` : ""}` : NOMI_PAGATORI.ragoni;

  // Da un SAL: beneficiario, descrizione e importo (il residuo ancora senza data) già scritti.
  const daSal = nuovo ? approvati.find((s) => s.id === parametro(parametri, "sal")) : undefined;
  const conto = daSal
    ? residuoSal(daSal, [
        { stato: "pagato", importo: daSal.pagato },
        { stato: "previsto", importo: daSal.previsto },
      ])
    : null;
  const iniziali: Record<string, string> = pagamento
    ? {
        beneficiarioId: pagamento.beneficiario_id,
        salId: pagamento.sal_id ?? "",
        descrizione: pagamento.descrizione,
        importo: inCampo(pagamento.importo),
        stato: pagamento.stato === "pagato" ? "pagato" : "previsto",
        dataPrevista: pagamento.data_prevista ?? "",
        dataPagamento: pagamento.data_pagamento ?? "",
        note: pagamento.note ?? "",
      }
    : daSal && conto
      ? {
          beneficiarioId: daSal.impresa_id,
          salId: daSal.id,
          descrizione: `SAL n. ${daSal.numero}`,
          importo: conto.daProgrammare > 0 ? inCampo(conto.daProgrammare) : "",
          stato: "previsto",
          dataPrevista: oggi(),
        }
      : { stato: "previsto", dataPrevista: oggi() };

  // Il beneficiario deve essere tra le scelte, anche se in rubrica ha cambiato categoria.
  const beneficiari = persone.map((p) => ({ valore: p.id, etichetta: p.nome }));
  const giaScelto = pagamento ?? (daSal ? { beneficiario_id: daSal.impresa_id, beneficiario_nome: daSal.impresa_nome } : null);
  if (giaScelto && !beneficiari.some((b) => b.valore === giaScelto.beneficiario_id)) {
    beneficiari.unshift({ valore: giaScelto.beneficiario_id, etichetta: giaScelto.beneficiario_nome ?? "Beneficiario attuale" });
  }

  return (
    <>
      <TestaParte
        aperto={aperto}
        parte="pagamenti"
        titolo={pagamento ? pagamento.descrizione : "Nuovo pagamento"}
        sottotitolo={pagamento ? <Stato nome={NOMI_STATI_PAGAMENTO[pagamento.stato]} /> : undefined}
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {pagamento?.stato === "annullato" ? (
          <Avviso tipo="info" titolo="Pagamento annullato">
            Non conta più nei totali e non si corregge: se serve, registrane uno nuovo.
          </Avviso>
        ) : (
          <Sezione titolo={pagamento ? "Dati del pagamento" : "Chi paga chi, quando e quanto"}>
            <ModuloPagamento
              cantiereId={c.id}
              pagamentoId={pagamento?.id}
              beneficiari={beneficiari}
              sal={opzioniSal}
              chiPaga={chiPaga}
              iniziali={iniziali}
              annulla={indirizzoCantiere(c.id, "pagamenti")}
            />
          </Sezione>
        )}
        <Consulente />
      </div>
    </>
  );
}
