// Il cantiere del cliente di Ragoni Renovation (specifica §6.12): a che punto sono i lavori contro
// il cronoprogramma, le fasi, la consegna, la spesa (preventivo e varianti approvate contro il
// pagato alle imprese), gli stati di avanzamento e gli aggiornamenti dal cantiere. Tutto con
// l'identità del cliente: vede solo i suoi cantieri e quello che abbiamo reso visibile a lui.
// L'approvazione del SAL dall'area resta fuori finché Luca e l'avvocato non decidono se basta
// un bottone (specifica §8): oggi il SAL lo approva il direttore dei lavori.
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { adesso, dataIso } from "@/lib/formato";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { datiCantiereCliente, type DatiCantiereCliente } from "@/server/moduli/area-cliente";
import { BarraAvanzamento, Dato, ElencoDati, IntestazionePagina, PERCORSI_AREA, Pila, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ErroreCaricamento, NonCollegato } from "../_parti/componenti";
import { dataBreve, dataLunga, euro, riempi } from "../_parti/frasi";
import { testiArea } from "../_parti/testi";
import stili from "../_parti/area.module.css";
import { avanzamento, fasi, spesa, statoSalCliente } from "./_lib/calcoli";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").cliente.titoloPagina };
}

export default async function PaginaCantiere({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["cliente"] }, PERCORSI_AREA.cantiere);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const k = t.cliente;
  const scelto = typeof parametri.c === "string" ? parametri.c : undefined;

  let dati: DatiCantiereCliente | null;
  try {
    dati = await datiCantiereCliente(utente, scelto);
  } catch (errore) {
    unstable_rethrow(errore);
    console.error("[area] cantiere del cliente non letto:", errore instanceof Error ? errore.name : typeof errore);
    return <ErroreCaricamento t={t} titolo={t.stati.errore.titoloPagina} riprova={PERCORSI_AREA.cantiere} />;
  }
  if (!dati) return <NonCollegato t={t} titolo={k.titoloPagina} />;

  const { cantiere: c } = dati;
  const oggi = dataIso(adesso());
  const av = avanzamento(dati.attivita, oggi);
  const elencoFasi = fasi(dati.attivita);
  const conti = spesa(c.budget, dati.varianti, dati.pagamenti);
  const finiti = c.stato === "chiuso" || c.fineEffettiva !== null;

  const enunciato = finiti
    ? k.enunciatoFiniti
    : !av || (av.realizzato === 0 && c.stato === "preparazione")
      ? k.enunciatoNonIniziati
      : av.previsto !== null
        ? riempi(k.enunciato, { r: av.realizzato, p: av.previsto })
        : riempi(k.enunciatoSoloFatto, { r: av.realizzato });
  const testoAvanzamento = av ? (av.previsto !== null ? riempi(k.avanzamentoTesto, { r: av.realizzato, p: av.previsto }) : riempi(k.avanzamentoSoloFatto, { r: av.realizzato })) : k.avanzamentoAssente;
  const prossima = av?.prossima ? (av.prossima.data ? riempi(k.prossima, { cosa: av.prossima.titolo, data: dataLunga(av.prossima.data, lingua) }) : riempi(k.prossimaSenzaData, { cosa: av.prossima.titolo })) : null;
  const consegna = c.fineEffettiva ? riempi(k.consegnaFatta, { data: dataLunga(c.fineEffettiva, lingua) }) : c.finePrevista ? riempi(k.consegnaPrevista, { data: dataLunga(c.finePrevista, lingua) }) : k.consegnaAssente;
  const nomeFase = { fatta: k.faseFatta, inCorso: k.faseInCorso, daFare: k.faseDaFare } as const;
  const riga = [c.indirizzo, c.descrizione, riempi(k.aggiornato, { data: dataBreve(c.aggiornatoIl.slice(0, 10), lingua) })].filter(Boolean).join(" · ");

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina sopratitolo={riga} titolo={enunciato} sottotitolo={<p className={stili.grande}>{k.sotto}</p>} />
      <MessaggioFlash parametri={parametri} />

      {dati.altri.length > 0 ? (
        <nav aria-label={k.altri}>
          <p className={stili.dopoElenco}>
            {k.altri}:{" "}
            {dati.altri.map((x, i) => (
              <span key={x.id}>
                {i > 0 ? " · " : null}
                <Link href={`${PERCORSI_AREA.cantiere}?c=${x.id}`} className={stili.link}>
                  {x.nome}
                </Link>
              </span>
            ))}
          </p>
        </nav>
      ) : null}

      <Sezione titolo={k.avanzamento}>
        <Pila spazio="medio">
          {elencoFasi.length > 0 ? (
            <ol className={stili.aggiornamenti} aria-label={k.fasi}>
              {elencoFasi.map((f) => (
                <li key={f.nome} className={stili.aggiornamento}>
                  <span className={stili.aggiornamentoData}>{nomeFase[f.stato]}</span>
                  <p className={stili.aggiornamentoTesto}>{f.nome}</p>
                </li>
              ))}
            </ol>
          ) : null}
          {av ? (
            <BarraAvanzamento etichetta={k.avanzamento} valore={av.realizzato} massimo={100} testo={testoAvanzamento} riferimento={av.previsto ?? undefined} />
          ) : (
            <p className={stili.vuotoSezione}>{testoAvanzamento}</p>
          )}
          {prossima ? <p className={stili.lavoriRiga}>{prossima}</p> : null}
          <p className={stili.lavoriRiga}>
            <span className={stili.lavoriEtichetta}>{k.consegna}</span> {consegna}
          </p>
        </Pila>
      </Sezione>

      <Sezione titolo={k.budget.titolo}>
        {conti.preventivo === null ? <p className={stili.vuotoSezione}>{k.budget.assente}</p> : null}
        <ElencoDati>
          {conti.preventivo !== null ? (
            <Dato termine={k.budget.preventivo} numero>
              <span className={stili.cifra}>{euro(conti.preventivo, lingua)}</span>
            </Dato>
          ) : null}
          <Dato termine={k.budget.varianti} numero>
            <span className={stili.cifra}>{euro(conti.varianti, lingua)}</span>
          </Dato>
          {conti.totale !== null ? (
            <Dato termine={k.budget.totale} numero>
              <span className={stili.cifra}>{euro(conti.totale, lingua)}</span>
            </Dato>
          ) : null}
          <Dato termine={k.budget.pagato} numero>
            <span className={stili.cifra}>{euro(conti.pagato, lingua)}</span>
          </Dato>
          {conti.resta !== null ? (
            <Dato termine={k.budget.resta} numero>
              <span className={stili.cifra}>{euro(conti.resta, lingua)}</span>
            </Dato>
          ) : null}
        </ElencoDati>
      </Sezione>

      <Sezione titolo={k.sal.titolo} descrizione={k.sal.testo}>
        {dati.sal.length === 0 ? (
          <p className={stili.vuotoSezione}>{k.sal.nessuno}</p>
        ) : (
          <table className={stili.tabella}>
            <caption className="solo-lettori">{k.sal.didascalia}</caption>
            <thead>
              <tr>
                <th scope="col">{k.sal.colonne.n}</th>
                <th scope="col">{k.sal.colonne.periodo}</th>
                <th scope="col" className={stili.num}>
                  {k.sal.colonne.importo}
                </th>
                <th scope="col" className={stili.stato}>
                  {k.sal.colonne.stato}
                </th>
              </tr>
            </thead>
            <tbody>
              {dati.sal.map((s) => {
                const stato = statoSalCliente(s.stato);
                return (
                  <tr key={s.id}>
                    <th scope="row">{s.numero}</th>
                    <td>
                      {s.dal && s.al ? riempi(k.sal.dal, { dal: dataBreve(s.dal, lingua), al: dataBreve(s.al, lingua) }) : dataBreve(s.data, lingua)}
                      {s.impresa ? <span className={stili.movimentoOperazione}>{s.impresa}</span> : null}
                    </td>
                    <td className={stili.num}>{euro(s.importo, lingua, true)}</td>
                    <td className={stili.stato}>{stato ? k.sal.stati[stato] : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Sezione>

      <Sezione titolo={k.aggiornamenti}>
        {dati.aggiornamenti.length > 0 ? (
          <ol className={stili.aggiornamenti}>
            {dati.aggiornamenti.map((a) => (
              <li key={a.id} className={stili.aggiornamento}>
                <time dateTime={a.data} className={stili.aggiornamentoData}>
                  {dataLunga(a.data, lingua)}
                </time>
                <p className={stili.aggiornamentoTesto}>{a.testo}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className={stili.vuotoSezione}>{k.aggiornamentiNessuno}</p>
        )}
      </Sezione>
    </Pila>
  );
}
