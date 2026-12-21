// Pagamenti e documenti del cantiere del cliente (specifica §6.12): i pagamenti alle imprese,
// prima quelli da fare, poi i documenti del cantiere resi visibili a lui (contratti, computo,
// preventivi, pratiche, verbali dei SAL). Le imprese le paga il cliente, direttamente.
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { datiCantiereCliente, documentiCantiereCliente, type DatiCantiereCliente, type DocumentoCantiere } from "@/server/moduli/area-cliente";
import { IntestazionePagina, PERCORSI_AREA, Pila, Sezione, type Parametri } from "@/ui";
import { ElencoDocumenti, ErroreCaricamento, NonCollegato } from "../../_parti/componenti";
import { dataBreve, euro } from "../../_parti/frasi";
import { testiArea } from "../../_parti/testi";
import stili from "../../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").cliente.pagamenti.titoloPagina };
}

export default async function PaginaPagamentiCantiere({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["cliente"] }, PERCORSI_AREA.pagamenti);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const k = t.cliente.pagamenti;
  const scelto = typeof parametri.c === "string" ? parametri.c : undefined;

  let dati: DatiCantiereCliente | null;
  let documenti: DocumentoCantiere[] = [];
  try {
    dati = await datiCantiereCliente(utente, scelto);
    if (dati) documenti = await documentiCantiereCliente(utente, dati.cantiere.id);
  } catch (errore) {
    unstable_rethrow(errore);
    console.error("[area] pagamenti del cliente non letti:", errore instanceof Error ? errore.name : typeof errore);
    return <ErroreCaricamento t={t} titolo={t.stati.errore.titoloPagina} riprova={PERCORSI_AREA.pagamenti} />;
  }
  if (!dati) return <NonCollegato t={t} titolo={k.titoloPagina} />;

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina sopratitolo={dati.cantiere.nome} titolo={k.titoloPagina} />
      <Sezione titolo={k.titolo} descrizione={k.testo}>
        {dati.pagamenti.length === 0 ? (
          <p className={stili.vuotoSezione}>{k.nessuno}</p>
        ) : (
          <table className={stili.tabella}>
            <caption className="solo-lettori">{k.didascalia}</caption>
            <thead>
              <tr>
                <th scope="col" className={stili.colonnaData}>
                  {k.colonne.data}
                </th>
                <th scope="col">{k.colonne.causale}</th>
                <th scope="col" className={stili.num}>
                  {k.colonne.importo}
                </th>
                <th scope="col" className={stili.stato}>
                  {k.colonne.stato}
                </th>
              </tr>
            </thead>
            <tbody>
              {dati.pagamenti.map((p) => {
                const data = p.dataPagamento ?? p.dataPrevista;
                return (
                  <tr key={p.id}>
                    <td className={stili.colonnaData}>{data ? <time dateTime={data}>{dataBreve(data, lingua)}</time> : null}</td>
                    <th scope="row" className={stili.movimento}>
                      {data ? <span className={stili.dataTelefono}>{dataBreve(data, lingua)}</span> : null}
                      <span className={stili.movimentoTipo}>{p.descrizione}</span>
                      {p.impresa ? <span className={stili.movimentoOperazione}>{p.impresa}</span> : null}
                    </th>
                    <td className={stili.num}>{euro(p.importo, lingua, true)}</td>
                    <td className={stili.stato}>{p.stato === "pagato" ? k.stati.pagato : k.stati.daPagare}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Sezione>
      <Sezione titolo={k.documenti}>
        <ElencoDocumenti
          documenti={documenti.map((d) => ({ ...d, gruppo: "altri" as const, operazioneId: null }))}
          t={t}
          lingua={lingua}
          vuoto={k.documentiNessuno}
        />
      </Sezione>
    </Pila>
  );
}
