// Movimenti: il denaro tra l'investitore e le sue operazioni, come un estratto conto. Totali,
// filtri per tipo e per operazione (nell'indirizzo: ?tipo=interessi&operazione=OP-04, così un
// collegamento porta al filtro), la tabella dal più recente. Sopra le 50 righe, «Mostra altri».
// Gli importi sono quelli registrati, al centesimo come le ricevute.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { datiArea } from "@/server/moduli/area";
import { conParametri, IntestazionePagina, parametro, parametroTra, PERCORSI_AREA, Pila, Vuoto, type ModificheParametri, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { filtraMovimenti, movimentiDi, operazioniPerFiltro, totaliMovimenti, TIPI_MOVIMENTO } from "../_parti/calcoli";
import { NonCollegato, TabellaMovimenti } from "../_parti/componenti";
import { FiltriScelte } from "../_parti/FiltriScelte";
import { euro, riempi } from "../_parti/frasi";
import { testiArea } from "../_parti/testi";
import stili from "../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").movimenti.titoloPagina };
}

const PER_PAGINA = 50;
const MASSIMO = 5000;

/** Quante righe mostrare: multipli di 50, da 50 a MASSIMO; un valore strano vale 50. */
function quanteRighe(valore: string | undefined): number {
  const numero = Number(valore);
  if (!Number.isInteger(numero) || numero <= PER_PAGINA) return PER_PAGINA;
  return Math.min(Math.ceil(numero / PER_PAGINA) * PER_PAGINA, MASSIMO);
}

export default async function PaginaMovimenti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.movimenti);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const m = t.movimenti;

  const dati = await datiArea(utente);
  if (!dati) return <NonCollegato t={t} titolo={m.titolo} />;
  const { partecipazioni, operazioni } = dati;

  const tutti = movimentiDi(partecipazioni);
  const intestazione = <IntestazionePagina titolo={m.titolo} sottotitolo={m.intro} />;
  if (tutti.length === 0) {
    return (
      <Pila spazio="sezioni">
        {intestazione}
        <MessaggioFlash parametri={parametri} />
        <Vuoto titolo={m.vuoto}>{m.vuotoTesto}</Vuoto>
      </Pila>
    );
  }

  const scelteOperazione = operazioniPerFiltro(partecipazioni, operazioni);
  const tipo = parametroTra(parametri, "tipo", TIPI_MOVIMENTO);
  const operazione = parametroTra(
    parametri,
    "operazione",
    scelteOperazione.map((o) => o.codice),
  );
  const quanti = quanteRighe(parametro(parametri, "quanti"));
  const filtrati = filtraMovimenti(tutti, { tipo, operazione });
  const mostrati = filtrati.slice(0, quanti);
  const totali = totaliMovimenti(filtrati);
  const conFiltri = tipo !== undefined || operazione !== undefined;
  // Solo i parametri dei filtri: gli altri (un esito già mostrato) non passano da un link all'altro.
  const indirizzo = (modifiche: ModificheParametri) => conParametri(PERCORSI_AREA.movimenti, { tipo, operazione }, modifiche);

  return (
    <Pila spazio="sezioni">
      {intestazione}
      <MessaggioFlash parametri={parametri} />

      <div className={stili.totaliBlocco}>
        <dl className={stili.totali}>
          <div className={stili.totale}>
            <dt>{m.totali.versato}</dt>
            <dd className={stili.cifraGrande}>{euro(totali.versato, lingua)}</dd>
          </div>
          <div className={stili.totale}>
            <dt>{m.totali.ricevuto}</dt>
            <dd className={stili.cifraGrande}>{euro(totali.ricevuto, lingua)}</dd>
          </div>
        </dl>
        {conFiltri ? <p className={stili.notaPiccola}>{m.conFiltri}</p> : null}
      </div>

      <FiltriScelte
        azione={PERCORSI_AREA.movimenti}
        etichetta={m.filtri}
        invia={t.comune.mostra}
        gruppi={[
          {
            nome: "tipo",
            titolo: m.tipo,
            attivo: tipo ?? "",
            scelte: [
              { etichetta: m.tutti, valore: "", href: indirizzo({ tipo: undefined, quanti: undefined }) },
              ...TIPI_MOVIMENTO.map((valore) => ({ etichetta: m.tipiFiltro[valore], valore, href: indirizzo({ tipo: valore, quanti: undefined }) })),
            ],
          },
          // Con una sola operazione il filtro per operazione non serve.
          ...(scelteOperazione.length > 1
            ? [
                {
                  nome: "operazione",
                  titolo: m.operazione,
                  attivo: operazione ?? "",
                  scelte: [
                    { etichetta: m.tutte, valore: "", href: indirizzo({ operazione: undefined, quanti: undefined }) },
                    ...scelteOperazione.map((o) => ({ etichetta: o.etichetta, valore: o.codice, href: indirizzo({ operazione: o.codice, quanti: undefined }) })),
                  ],
                },
              ]
            : []),
        ]}
      />

      {filtrati.length === 0 ? (
        <p className={stili.nessuno}>
          {m.nessuno}{" "}
          <Link href={PERCORSI_AREA.movimenti} className={stili.link}>
            {m.togliFiltri}
          </Link>
        </p>
      ) : (
        <Pila spazio="medio">
          <TabellaMovimenti movimenti={mostrati} t={t} lingua={lingua} didascalia={m.didascalia} />
          {filtrati.length > mostrati.length ? (
            <p className={stili.altri}>
              <span className={stili.notaPiccola}>{riempi(m.mostrati, { n: mostrati.length, tot: filtrati.length })}</span>
              <Link href={indirizzo({ quanti: quanti + PER_PAGINA })} className={stili.link} scroll={false}>
                {m.mostraAltri}
              </Link>
            </p>
          ) : null}
          <p className={stili.notaPiccola}>{m.nota}</p>
        </Pila>
      )}
    </Pila>
  );
}
