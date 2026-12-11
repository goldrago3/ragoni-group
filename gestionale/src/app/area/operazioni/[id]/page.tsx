// La scheda di un'operazione dell'investitore: i fatti e la linea del tempo, i numeri della sua
// partecipazione (realizzato su bianco, stima su carta con peggiore e target), i lavori con gli
// aggiornamenti dal cantiere, le foto prima, durante e dopo, le unità, i documenti e i suoi
// movimenti. Un'operazione che non c'è o non è sua risponde 404: non si dice che esiste.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { risultatoPrevisto, type PosizioneConConti } from "@/app/(interno)/investitori/valori";
import { formatoSuperficie, type Lingua } from "@/lib/formato";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { schedaArea, type FotoArea } from "@/server/moduli/area";
import { Assente, Colonne, Dato, ElencoDati, IntestazionePagina, PERCORSI_AREA, Pila, Sezione, Tabella, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import {
  esitoRispettoAvvio,
  faseFoto,
  guadagnoRealizzato,
  movimentiDi,
  noteStime,
  righeRealizzato,
  righeStima,
  scenariUguali,
  somma,
  statoArea,
  statoUnita,
  tappeOperazione,
  ultimoAggiornamento,
  type FaseFoto,
  type UnitaArea,
} from "../../_parti/calcoli";
import { BloccoStima, Codice, ElencoDocumenti, Fatti, FotoFase, Lavori, TabellaMovimenti, TabellaStima, Tappe, type FotoScheda } from "../../_parti/componenti";
import {
  aggiornatoAl,
  dataBreve,
  dataLunga,
  descriviLavori,
  dettaglioContratto,
  euro,
  nomeFormula,
  nomeStato,
  nomeStatoUnita,
  nomeTipo,
  nomeVoceRealizzato,
  quandoRealizzato,
  riempi,
  testoEsito,
  valoreRealizzato,
} from "../../_parti/frasi";
import { testiArea, type TestiArea } from "../../_parti/testi";
import stili from "../../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  // Il nome dell'operazione non va nel titolo della finestra: resta nella cronologia del browser.
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").operazioni.titoloPagina };
}

/** I numeri di una partecipazione: realizzato (bianco) accanto alla stima (carta). */
function NumeriPartecipazione({
  partecipazione: p,
  unita,
  t,
  lingua,
  titolo,
}: {
  partecipazione: PosizioneConConti;
  unita: readonly UnitaArea[];
  t: TestiArea;
  lingua: Lingua;
  titolo: string | null;
}) {
  const conclusa = p.rendiconto.conclusa;
  const righe = righeRealizzato(p, unita);
  // Chiusa: al posto della stima corrente, quella scritta all'avvio e dove è caduto il risultato.
  const stime = conclusa ? p.stimeAvvio : p.stimeInVigore;
  const voci = righeStima(p.posizione.formula, stime);
  const avvio = risultatoPrevisto(p.stimeAvvio);
  const esito = conclusa && avvio ? esitoRispettoAvvio(guadagnoRealizzato(p), avvio) : null;
  const s = t.scheda;
  // Con più partecipazioni ognuna ha il suo titolo (h3): Realizzato e Stima scendono di un livello.
  const livello = titolo ? 4 : 3;
  const TitoloRealizzato = titolo ? "h4" : "h3";
  return (
    <Pila spazio="medio">
      {titolo ? <h3 className={stili.titoloBlocco}>{titolo}</h3> : null}
      <Colonne schema="1-1">
        <section className={stili.realizzato}>
          <TitoloRealizzato className={stili.titoloBlocco}>{s.realizzato}</TitoloRealizzato>
          <ElencoDati>
            {righe.map((riga) => {
              const valore = valoreRealizzato(t, lingua, riga);
              const quando = quandoRealizzato(t, lingua, riga);
              return (
                <Dato
                  key={riga.voce}
                  termine={
                    <>
                      {nomeVoceRealizzato(t, riga.voce)}
                      {quando ? <span className={stili.notaVoce}>{quando}</span> : null}
                    </>
                  }
                  numero
                >
                  <span className={stili.cifra}>{valore ?? <Assente lingua={lingua} />}</span>
                </Dato>
              );
            })}
          </ElencoDati>
          {esito ? <p className={stili.esito}>{testoEsito(t, esito)}</p> : null}
        </section>
        <BloccoStima
          titolo={conclusa ? s.stimaAvvio : s.stima}
          livello={livello}
          etichetta={t.comune.stima}
          note={voci.length > 0 ? [scenariUguali(voci) ? t.comune.uguali : null, ...noteStime(stime)] : []}
        >
          {voci.length > 0 ? (
            <TabellaStima t={t} lingua={lingua} righe={voci} didascalia={conclusa ? s.avvioDidascalia : s.stimaDidascalia} />
          ) : (
            <p className={stili.stimaAssente}>{conclusa ? s.avvioAssente : s.stimaAssente}</p>
          )}
        </BloccoStima>
      </Colonne>
    </Pila>
  );
}

const FASI: readonly FaseFoto[] = ["prima", "durante", "dopo"];

/** Due unità possono avere lo stesso nome: la riga si riconosce dalla posizione. */
type RigaUnita = UnitaArea & { indice: number };

export default async function PaginaScheda({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.operazioni);
  const { id } = await params;
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const s = t.scheda;

  const scheda = await schedaArea(utente, id);
  if (!scheda) notFound();
  const { operazione: op, partecipazioni, documenti, foto } = scheda;

  const stato = statoArea(op);
  // Le stime della chiusura sono di una partecipazione: con più partecipazioni vale la prima.
  const tappe = tappeOperazione(op, partecipazioni[0]?.stimeInVigore.chiusura);
  const lavori = descriviLavori(t, lingua, op, "scheda");
  const movimenti = movimentiDi(partecipazioni);
  const aggiornato = ultimoAggiornamento(partecipazioni);
  const formule = partecipazioni.map((p) => ({ nome: nomeFormula(t, p.posizione.formula), dettaglio: dettaglioContratto(p.posizione, lingua) }));
  const capitale = somma(partecipazioni.map((p) => p.posizione.capitale));

  const perFase: Record<FaseFoto, FotoScheda[]> = { prima: [], durante: [], dopo: [] };
  for (const f of foto.filter((f): f is FotoArea & { src: string } => f.src !== null)) {
    perFase[faseFoto(f.data, op.inizioLavori, op.fineLavori)].push({ id: f.id, src: f.src, alt: f.titolo });
  }

  const righeUnita: RigaUnita[] = op.unita.map((u, indice) => ({ ...u, indice }));
  const colonneUnita: Colonna<RigaUnita>[] = [
    { chiave: "unita", titolo: s.colonne.unita, cella: (u) => u.nome, principale: true },
    { chiave: "mq", titolo: s.colonne.mq, tipo: "numero", cella: (u) => (u.mq === null ? <Assente lingua={lingua} /> : formatoSuperficie(u.mq, { lingua })) },
    {
      chiave: "prezzo",
      titolo: s.colonne.prezzo,
      tipo: "numero",
      cella: (u) => {
        if (u.prezzo === null) return <Assente lingua={lingua} />;
        return statoUnita(u.stato) === "venduta" ? euro(u.prezzo, lingua) : riempi(s.prezzoRichiesto, { prezzo: euro(u.prezzo, lingua) });
      },
    },
    { chiave: "data", titolo: s.colonne.data, cella: (u) => (u.data ? <time dateTime={u.data}>{dataBreve(u.data, lingua)}</time> : <Assente lingua={lingua} />) },
    { chiave: "stato", titolo: s.colonne.stato, cella: (u) => nomeStatoUnita(t, statoUnita(u.stato)) },
  ];

  return (
    <Pila spazio="sezioni">
      <Pila spazio="medio">
        <p>
          <Link href={PERCORSI_AREA.operazioni} className={stili.torna}>
            <span aria-hidden="true">← </span>
            {s.torna}
          </Link>
        </p>
        <IntestazionePagina
          sopratitolo={
            <>
              <Codice codice={op.codice} t={t} />
              {aggiornato ? <span className={stili.aggiornato}>{aggiornatoAl(t, lingua, aggiornato)}</span> : null}
            </>
          }
          titolo={op.nome}
          sottotitolo={<p className={stili.grande}>{formule.map((f) => riempi(s.partecipazione, { formula: f.nome })).join(" · ")}</p>}
        />
        <MessaggioFlash parametri={parametri} />
        <Fatti t={t} lingua={lingua} tipo={nomeTipo(t, op.tipo, op.canale)} formule={formule} capitale={capitale} stato={nomeStato(t, stato)} />
        {tappe ? <Tappe tappe={tappe} t={t} lingua={lingua} /> : null}
      </Pila>

      <Sezione titolo={s.numeri}>
        <Pila spazio="largo">
          {partecipazioni.map((p) => (
            <NumeriPartecipazione
              key={p.posizione.id}
              partecipazione={p}
              unita={op.unita}
              t={t}
              lingua={lingua}
              titolo={partecipazioni.length > 1 ? nomeFormula(t, p.posizione.formula) : null}
            />
          ))}
        </Pila>
      </Sezione>

      <Sezione titolo={s.lavori}>
        <Pila spazio="largo">
          {lavori ? <Lavori lavori={lavori} etichetta={s.lavori} /> : null}
          <Sezione titolo={s.aggiornamenti} livello={3}>
            {op.aggiornamenti.length > 0 ? (
              <ol className={stili.aggiornamenti}>
                {op.aggiornamenti.map((a, indice) => (
                  <li key={`${a.data}-${indice}`} className={stili.aggiornamento}>
                    <time dateTime={a.data} className={stili.aggiornamentoData}>
                      {dataLunga(a.data, lingua)}
                    </time>
                    <p className={stili.aggiornamentoTesto}>{a.testo}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={stili.vuotoSezione}>{s.aggiornamentiNessuno}</p>
            )}
          </Sezione>
        </Pila>
      </Sezione>

      <Sezione titolo={s.foto}>
        <div className={stili.fasi}>
          {FASI.map((fase) => (
            <section key={fase} className={stili.fase}>
              <h3 className={stili.titoloBlocco}>{s[fase]}</h3>
              {perFase[fase].length > 0 ? (
                <FotoFase foto={perFase[fase]} etichetta={riempi(s.fotoFase, { fase: s[fase] })} nuovaScheda={s.nuovaScheda} />
              ) : (
                <p className={stili.fotoVuota}>{fase === "dopo" ? s.dopoNonAncora : s.fotoNessuna}</p>
              )}
            </section>
          ))}
        </div>
      </Sezione>

      <Sezione titolo={s.unita}>
        {op.unita.length > 0 ? (
          <Tabella didascalia={s.unitaDidascalia} colonne={colonneUnita} righe={righeUnita} chiave={(u) => String(u.indice)} suTelefono="scorri" />
        ) : (
          <p className={stili.vuotoSezione}>{s.unitaNessuna}</p>
        )}
      </Sezione>

      <Sezione titolo={s.documenti}>
        <ElencoDocumenti documenti={documenti} t={t} lingua={lingua} vuoto={s.documentiNessuno} />
      </Sezione>

      <Sezione titolo={s.movimenti}>
        {movimenti.length > 0 ? (
          <TabellaMovimenti movimenti={movimenti} t={t} lingua={lingua} didascalia={s.movimentiDidascalia} conOperazione={false} />
        ) : (
          <p className={stili.vuotoSezione}>{s.movimentiNessuno}</p>
        )}
      </Sezione>
    </Pila>
  );
}
