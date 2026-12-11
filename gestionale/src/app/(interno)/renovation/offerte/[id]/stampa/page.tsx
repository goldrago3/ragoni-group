// La versione da stampare di un'offerta (o da salvare in PDF dal browser): la nostra società, il
// cliente, le voci con imponibile, IVA e totale, le tranche del project management, la validità, le
// note e la frase che dice chi siamo: consulenti, non impresa né direzione lavori. Menu e comandi
// non si stampano (data-solo-schermo); dati riservati (IBAN, codice fiscale) non ci sono.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaOfferta } from "@/server/moduli/renovation";
import { Avviso, Data, Importo, IntestazionePagina, Percentuale, Pulsante, TESTO_STIMA } from "@/ui";
import { totaliOfferta, trancheDiFee, verificaProjectManagement } from "../../../_lib/conti";
import { AvvisoEsempio } from "../../../parti";
import { FRASE_CONSULENTE } from "../../../valori";
import { PulsanteStampa } from "../../../PulsanteStampa";
import stili from "../../../renovation.module.css";

export const metadata: Metadata = { title: "Offerta da stampare" };

export default async function PaginaStampaOfferta({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const scheda = await schedaOfferta(utente, id);
  if (!scheda) notFound();
  const { offerta: o, righe, acquistati, renovation, esempio, societa } = scheda;
  const base = `/renovation/offerte/${o.id}`;
  const totali = totaliOfferta(righe, renovation.iva);
  const verifica = verificaProjectManagement(righe, o.budget_lavori, acquistati, renovation);
  const rate = verifica?.coerente ? trancheDiFee(verifica.scritta, "project_management", renovation).tranche : [];

  return (
    <>
      <div data-solo-schermo="">
        <IntestazionePagina
          briciole={[
            { etichetta: "Offerte Renovation", href: "/renovation/offerte" },
            { etichetta: `Offerta ${o.numero}`, href: base },
          ]}
          titolo="Versione da stampare"
          sottotitolo="Stampa o salva in PDF dal browser: menu e comandi non escono sul foglio."
          azioni={
            <Pulsante href={base} variante="secondario" icona="sinistra">
              Torna all&apos;offerta
            </Pulsante>
          }
          azionePrincipale={<PulsanteStampa etichetta="Stampa o salva in PDF" />}
        />
        <div className={stili.pagina}>
          <AvvisoEsempio gruppi={esempio} />
          {o.stato === "bozza" ? (
            <Avviso tipo="info" titolo="È ancora una bozza">
              Controlla voci e importi; quando la mandi al cliente, dalla scheda segnala come inviata.
            </Avviso>
          ) : null}
          {verifica && !verifica.coerente ? (
            <Avviso tipo="attenzione" titolo="La fee di project management non torna con il listino">
              Controllala nella scheda dell&apos;offerta prima di mandarla.
            </Avviso>
          ) : null}
        </div>
      </div>

      <div className={stili.pagina}>
        <article className={stili.foglio} aria-label={`Offerta ${o.numero}`}>
          <header className={stili.testata}>
            <div>
              <p className={stili.marchio}>Ragoni Renovation</p>
              {societa ? (
                <address className={stili.societa}>
                  {societa.denominazione}
                  {societa.indirizzo ? (
                    <>
                      <br />
                      {societa.indirizzo}
                    </>
                  ) : null}
                  {societa.partitaIva ? (
                    <>
                      <br />
                      P. IVA {societa.partitaIva}
                    </>
                  ) : null}
                  {societa.email ? (
                    <>
                      <br />
                      {societa.email}
                    </>
                  ) : null}
                </address>
              ) : null}
            </div>
            <div className={stili.riferimenti}>
              <p className={stili.titoloDocumento}>Offerta n. {o.numero}</p>
              <p>
                del <Data valore={o.data} />
              </p>
              {o.valida_fino ? (
                <p>
                  valida fino al <Data valore={o.valida_fino} />
                </p>
              ) : null}
              <p>
                Per <strong>{o.cliente_nome}</strong>
                {o.cliente_email ? (
                  <>
                    <br />
                    {o.cliente_email}
                  </>
                ) : null}
              </p>
            </div>
          </header>

          <table className={stili.voceDocumento}>
            <caption className="solo-lettori">Voci dell&apos;offerta</caption>
            <thead>
              <tr>
                <th scope="col">Servizio</th>
                <th scope="col" className={stili.importoDocumento}>
                  Importo
                </th>
              </tr>
            </thead>
            <tbody>
              {righe.map((r) => (
                <tr key={r.id}>
                  <td>{r.descrizione}</td>
                  <td className={stili.importoDocumento}>
                    <Importo valore={r.importo} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Imponibile</th>
                <td className={stili.importoDocumento}>
                  <Importo valore={totali.imponibile} />
                </td>
              </tr>
              <tr>
                <th scope="row">
                  IVA <Percentuale frazione={totali.aliquota} decimali={2} minimiDecimali={0} />
                </th>
                <td className={stili.importoDocumento}>
                  <Importo valore={totali.iva} />
                </td>
              </tr>
              <tr>
                <th scope="row">Totale</th>
                <td className={stili.importoDocumento}>
                  <Importo valore={totali.totale} />
                </td>
              </tr>
            </tfoot>
          </table>
          <p className={stili.piccolo}>Importi in euro. IVA e totale: {TESTO_STIMA.toLowerCase()}.</p>

          {o.budget_lavori !== null && verifica ? (
            <p>
              La fee di project management è calcolata sul budget lavori di <Importo valore={o.budget_lavori} decimali={0} />
              {verifica.scalati > 0 ? (
                <>
                  ; ne sono scalati advisory e pacchetto (<Importo valore={verifica.scalati} />), che così non si pagano due volte.
                </>
              ) : (
                "."
              )}
            </p>
          ) : null}
          {rate.length > 1 ? (
            <p>
              Il project management si paga in {rate.length} tranche:{" "}
              {rate.map((t, indice) => (
                <span key={t.numero}>
                  {indice > 0 ? (indice === rate.length - 1 ? " e " : ", ") : null}
                  <Percentuale frazione={t.percentuale} decimali={2} minimiDecimali={0} /> (<Importo valore={t.importo} /> più IVA)
                </span>
              ))}
              .
            </p>
          ) : null}

          {o.note ? (
            <section>
              <h2 className={stili.titoletto}>Note</h2>
              <p className={stili.nota}>{o.note}</p>
            </section>
          ) : null}

          <p className={stili.consulente}>{FRASE_CONSULENTE}</p>
        </article>
      </div>
    </>
  );
}
