// La modifica di un lotto e del suo immobile, con lo stesso modulo del lotto nuovo. Il censimento
// non si cambia da qui (ci sono i comandi), lo stato solo sui lotti aperti. Se cambiano mq, zona o
// pratiche e max e limite vengono dal max veloce, il server li ricalcola.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { contattiDelleAste, schedaLotto } from "@/server/moduli/aste";
import { IntestazionePagina } from "@/ui";
import { NomeImmobile } from "../../../_parti/NomeImmobile";
import { ModuloLotto } from "../../_parti/ModuloLotto";
import { AvvisoParametri } from "../../_parti/parti";
import { perCampoDataOra, STATI_APERTI, testoProcedura } from "../../_parti/regole";
import stili from "../../aste.module.css";

export const metadata: Metadata = { title: "Modifica il lotto" };

/** Un numero scritto come lo scrive una persona («90», «85,5», «210.000»); vuoto se manca. */
function numero(valore: number | null): string {
  return valore === null ? "" : formatoNumero(valore, { decimali: 2, minimiDecimali: 0 });
}

export default async function PaginaModificaLotto({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaLotto(utente, id);
  if (!scheda) notFound();
  const { lotto, parametri: conti, praticheUltimoVeloce } = scheda;
  const contatti = await contattiDelleAste(utente, [lotto.delegato, lotto.custode]);
  const zone = conti.maxVeloce ? Object.keys(conti.maxVeloce.uscitePerZona).sort((a, b) => a.localeCompare(b, "it")) : [];
  const aperto = lotto.censimento !== "chiuso" && lotto.censimento !== "scartato";
  const statoModificabile = aperto && STATI_APERTI.some((s) => s === lotto.stato);

  const iniziali: Record<string, string> = {
    link: lotto.link ?? "",
    comune: lotto.comune,
    via: lotto.via ?? "",
    civico: lotto.civico ?? "",
    interno: lotto.interno ?? "",
    zona: lotto.zona ?? "",
    mq: numero(lotto.mq),
    occupazione: lotto.occupazione ?? "",
    tribunale: lotto.tribunale ?? "",
    rge: lotto.rge ?? "",
    numeroLotto: lotto.numeroLotto ?? "",
    delegatoId: lotto.delegato?.id ?? "",
    custodeId: lotto.custode?.id ?? "",
    esperimento: String(lotto.esperimento),
    prezzoBase: numero(lotto.prezzoBase),
    offertaMinima: numero(lotto.offertaMinima),
    rilancioMinimo: numero(lotto.rilancioMinimo),
    cauzione: numero(lotto.cauzionePercentuale),
    modalita: lotto.modalita ?? "",
    termineOfferte: perCampoDataOra(lotto.termineOfferte),
    dataAsta: perCampoDataOra(lotto.dataAsta),
    visitaEntro: lotto.visitaEntro ?? "",
    visita: perCampoDataOra(lotto.visita),
    stato: lotto.stato,
    prossimaMossa: lotto.prossimaMossa ?? "",
    quando: lotto.quando ?? "",
    pratiche: numero(praticheUltimoVeloce),
    noteMie: lotto.noteMie ?? "",
  };

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Aste", href: "/aste" },
          { etichetta: testoProcedura(lotto) ?? lotto.codice, href: `/aste/${lotto.id}` },
        ]}
        sopratitolo={<NomeImmobile beneId={lotto.beneId} codice={lotto.codice} nome={lotto.nome} />}
        titolo="Modifica il lotto"
        sottotitolo="Il censimento si cambia dai comandi del lotto; chiusura e scarto li decidono l'esito della gara e lo scarto col motivo."
      />
      <div className={stili.pagina}>
        <AvvisoParametri parametri={conti} />
        <ModuloLotto
          lottoId={lotto.id}
          iniziali={iniziali}
          delegati={contatti.delegati}
          custodi={contatti.custodi}
          zone={zone}
          frazioneMinima={conti.aste?.offertaMinima ?? null}
          statoModificabile={statoModificabile}
          eAdmin={utente.eAdmin}
          annulla={`/aste/${lotto.id}`}
        />
      </div>
    </>
  );
}
