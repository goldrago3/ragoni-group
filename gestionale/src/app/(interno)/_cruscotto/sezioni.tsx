// Le parti della pagina «Oggi» (/): le cose da fare oggi, i numeri, e un pannello per tema, ognuno
// con i collegamenti alle pagine del suo modulo. Ricevono quello che il server ha già letto e
// calcolato (src/server/moduli/cruscotto.ts, con il motore dei conti): qui non si fanno conti, si
// mostrano. L'ordine è quello della giornata: prima le scadenze arretrate e quelle di oggi, con il
// comando per aprirle accanto; poi i quattro numeri; poi offerte aperte e prossime scadenze,
// operazioni, pipeline, cassa, cantieri ed esiti. Sul telefono i pannelli vanno uno sotto l'altro
// nello stesso ordine. Scadenze e offerte sono elenchi a righe che vanno a capo secondo la
// larghezza del pannello (non tabelle a più colonne), e i dati nelle mezze colonne e nelle schede
// dei cantieri stanno su una colonna sola, perché i numeri abbiano il loro spazio.
import Link from "next/link";
import type { ReactNode } from "react";
import { formatoData, formatoEuro, formatoNumero, formatoOra, formatoPercentuale } from "@/lib/formato";
import type {
  CantiereAttivo,
  Cassa,
  DatiCruscotto,
  EsitiAste,
  OffertaAperta,
  Pipeline,
  RendimentoOperazione,
  RigaScadenza,
  Scadenze,
} from "@/server/moduli/cruscotto";
import {
  Assente,
  Avviso,
  BarraAvanzamento,
  conParametri,
  DataRelativa,
  Dato,
  ElencoDati,
  EtichettaStato,
  EtichettaStima,
  GraficoBarre,
  GruppoKpi,
  Importo,
  Kpi,
  Numero,
  Percentuale,
  Pulsante,
  Riquadro,
  Sparkline,
  Tabella,
  Vuoto,
  type Colonna,
  type DatoGrafico,
  type Parametri,
  type Tono,
} from "@/ui";
import { NomeImmobile } from "../_parti/NomeImmobile";
import { NOMI_STATO } from "../aste/_parti/regole";
import type { Margine } from "../cantieri/_lib/margine";
import { NOMI_STATI_CANTIERE } from "../cantieri/_lib/nomi";
import { NomeCantiere } from "../cantieri/_parti/parti";
import { NomeOperazione } from "../cassa/_parti/parti";
import { giudizioPrezzo, NOMI_STATI as NOMI_STATI_MERCATO, TONI_STATI as TONI_STATI_MERCATO } from "../mercato/valori";
import { NOMI_STATI as NOMI_STATI_OPERAZIONE, TONI_STATI as TONI_STATI_OPERAZIONE } from "../operazioni/valori";
import {
  NOMI_ORIZZONTI,
  NOMI_PERIODI_ESITI,
  nomeTipoScadenza,
  ORIZZONTE_PREDEFINITO,
  ORIZZONTI,
  PERIODI_ESITI,
  PERIODO_ESITI_PREDEFINITO,
  quandoDellOfferta,
  versoScostamento,
  type ConteggioVerso,
  type Orizzonte,
  type PeriodoEsiti,
} from "./valori";
import stili from "./cruscotto.module.css";

/** Quante delle prossime scadenze si elencano: le altre stanno nello scadenzario. */
const SCADENZE_IN_ELENCO = 10;

/** Le scadenze che sono appuntamenti: «tra 3 giorni», non «scade tra 3 giorni». */
const APPUNTAMENTI = new Set(["appuntamento", "asta_gara", "visita"]);

function plurale(numero: number, uno: string, tanti: string): string {
  return `${numero} ${numero === 1 ? uno : tanti}`;
}

/** Un comando piccolo in testa a un riquadro: la pagina del modulo. */
function VaiA({ href, children }: { href: string; children: string }) {
  return (
    <Pulsante href={href} variante="filo" dimensione="piccolo" icona="destra" iconaDopo>
      {children}
    </Pulsante>
  );
}

/**
 * La scelta di un periodo, nell'indirizzo (GET): ogni vista si salva e si manda. Il valore di norma
 * toglie il parametro; la pagina resta dov'è (scroll={false}) e senza JavaScript torna al riquadro.
 */
function SceltaPeriodo<T extends string>({
  etichetta,
  nome,
  scelte,
  nomi,
  attiva,
  predefinita,
  parametri,
  ancora,
}: {
  etichetta: string;
  nome: string;
  scelte: readonly T[];
  nomi: Record<T, string>;
  attiva: T;
  predefinita: T;
  parametri: Parametri;
  ancora: string;
}) {
  return (
    <nav aria-label={etichetta} className={stili.scelta}>
      {scelte.map((scelta) => (
        <Link
          key={scelta}
          href={`${conParametri("/", parametri, { [nome]: scelta === predefinita ? null : scelta, esito: null })}#${ancora}`}
          scroll={false}
          className={stili.sceltaVoce}
          aria-current={scelta === attiva ? "true" : undefined}
        >
          {nomi[scelta]}
        </Link>
      ))}
    </nav>
  );
}

// ─── I numeri in alto ────────────────────────────────────────────────────────────────────────────

function giudizioQuadratura(cassa: Cassa): { tono: Tono | undefined; giudizio: string | undefined } {
  if (cassa.salvadanai === 0) return { tono: undefined, giudizio: undefined };
  const ultima = cassa.ultimaQuadratura;
  if (!ultima) return { tono: "attenzione", giudizio: "mai controllata" };
  return ultima.differenza === 0 ? { tono: "positivo", giudizio: "quadra" } : { tono: "negativo", giudizio: "non quadra" };
}

/**
 * La nota del numero delle scadenze: quanto c'è da pagare. I pagamenti senza importo non entrano
 * nella somma e si dicono a parte: con soli pagamenti senza importo non c'è «nessun pagamento».
 */
function notaPagamenti(scadenze: Scadenze): ReactNode {
  const { numero, senzaImporto } = scadenze.pagamenti;
  if (numero === 0) return "Nessun pagamento in scadenza";
  const senza = senzaImporto > 0 ? `${plurale(senzaImporto, "pagamento", "pagamenti")} senza importo` : null;
  if (scadenze.daPagare === null) return senza;
  return (
    <>
      Da pagare <Importo valore={scadenze.daPagare} decimali={0} />
      {senza ? `, più ${senza}` : null}
    </>
  );
}

export function NumeriInAlto({ dati }: { dati: DatiCruscotto }) {
  const { scadenze, offerte, cassa } = dati;
  const scadute = scadenze.totaleScadute;
  const sulMercato = offerte.filter((o) => o.tipo === "mercato").length;
  const alleAste = offerte.length - sulMercato;
  const ultima = cassa.ultimaQuadratura;
  const quadratura = giudizioQuadratura(cassa);
  const andamento = cassa.andamento.map((punto) => punto.somma).filter((somma): somma is number => somma !== null);
  const primo = andamento[0];
  const ultimo = andamento[andamento.length - 1];
  return (
    <GruppoKpi etichetta="I numeri di oggi">
      <Kpi
        etichetta={`Scadenze entro ${scadenze.giorni} giorni`}
        valore={<Numero valore={scadenze.totaleProssime} />}
        tono={scadute > 0 ? "negativo" : undefined}
        giudizio={scadute > 0 ? plurale(scadute, "scaduta", "scadute") : undefined}
        nota={notaPagamenti(scadenze)}
        href="#scadenze"
      />
      <Kpi
        etichetta="Offerte aperte"
        valore={<Numero valore={offerte.length} />}
        nota={offerte.length === 0 ? "Nessuna in attesa di risposta" : `${sulMercato} sul mercato, ${alleAste} alle aste`}
        href="#offerte"
      />
      <Kpi
        etichetta="Somma dei salvadanai"
        valore={<Importo valore={cassa.sommaSalvadanai} decimali={0} />}
        tono={quadratura.tono}
        giudizio={quadratura.giudizio}
        nota={
          cassa.salvadanai === 0 ? (
            "La cassa non è ancora cominciata"
          ) : ultima ? (
            <>
              Banca al <time dateTime={ultima.data}>{formatoData(ultima.data)}</time>
              {ultima.differenza === 0 ? null : (
                <>
                  , differenza <Importo valore={ultima.differenza} segno conSegno={false} />
                </>
              )}
            </>
          ) : (
            "Nessun controllo con la banca"
          )
        }
        andamento={
          andamento.length >= 2 && primo !== undefined && ultimo !== undefined ? (
            <Sparkline
              valori={andamento}
              etichetta={`Somma dei salvadanai nell'ultimo anno, a fine mese: da ${formatoEuro(primo, { decimali: 0 })} a ${formatoEuro(ultimo, { decimali: 0 })}`}
            />
          ) : undefined
        }
        href="/cassa"
      />
      <Kpi
        etichetta="Capitale libero"
        valore={<Importo valore={cassa.salvadanai === 0 ? null : cassa.libero} decimali={0} />}
        nota={
          cassa.salvadanai === 0 ? (
            "Nessun salvadanaio"
          ) : (
            <>
              Impegnato nelle operazioni <Importo valore={cassa.impegnato} decimali={0} />
            </>
          )
        }
        href="/cassa/salvadanai"
      />
    </GruppoKpi>
  );
}

// ─── Scadenze ────────────────────────────────────────────────────────────────────────────────────

/**
 * Le righe delle scadenze. Di norma tutta la riga porta alla scheda (un collegamento solo, il
 * codice dentro è testo). Con `conAzione` la riga resta ferma e il comando «Apri» sta accanto: è
 * l'elenco delle cose da fare oggi, dove il comando si deve vedere.
 */
function ElencoScadenze({ righe, oggi, conAzione = false }: { righe: readonly RigaScadenza[]; oggi: string; conAzione?: boolean }) {
  return (
    <ul className={stili.scadenze}>
      {righe.map((r) => {
        const contenuto = (
          <>
            <span className={stili.scadenzaQuando}>
              <DataRelativa valore={r.data} tipo={APPUNTAMENTI.has(r.tipo) ? "evento" : "scadenza"} oggi={oggi} />
              {r.ora ? <span className={stili.dettaglio}>ore {formatoOra(r.ora)}</span> : null}
            </span>
            <span className={stili.scadenzaCosa}>
              <span className={stili.scadenzaTipo}>
                {nomeTipoScadenza(r.tipo)}
                {r.codice ? (
                  <>
                    {" "}
                    <span className={stili.codice}>{r.codice}</span>
                  </>
                ) : null}
              </span>
              <span className={stili.scadenzaTitolo}>{r.titolo}</span>
            </span>
            {r.importo !== null ? (
              <span className={stili.scadenzaImporto}>
                <Importo valore={r.importo} />
              </span>
            ) : null}
          </>
        );
        const chiave = `${r.fonte}:${r.fonteId}:${r.tipo}:${r.data}`;
        if (conAzione) {
          return (
            <li key={chiave}>
              <div className={stili.scadenza} data-azione="">
                {contenuto}
                {r.href ? (
                  <span className={stili.scadenzaAzione}>
                    <Pulsante href={r.href} variante="secondario" dimensione="piccolo" aria-label={`Apri: ${r.titolo}`}>
                      Apri
                    </Pulsante>
                  </span>
                ) : null}
              </div>
            </li>
          );
        }
        return (
          <li key={chiave}>
            {r.href ? (
              <Link href={r.href} className={stili.scadenza}>
                {contenuto}
              </Link>
            ) : (
              <div className={stili.scadenza}>{contenuto}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** «Da pagare 61.500 €» nel piede: le scadenze di quel verso senza importo non entrano nella somma e si contano a parte. */
function TotaleVerso({ etichetta, totale, conteggio, nomi }: { etichetta: string; totale: number | null; conteggio: ConteggioVerso; nomi: [string, string] }) {
  if (conteggio.numero === 0) return null;
  const senza = conteggio.senzaImporto > 0 ? `${plurale(conteggio.senzaImporto, nomi[0], nomi[1])} senza importo` : null;
  if (totale === null) return <span>{`${etichetta}: ${senza ?? ""}`}</span>;
  return (
    <span>
      {etichetta} <Importo valore={totale} />
      {senza ? `, più ${senza}` : null}
    </span>
  );
}

/** Le scadenze di oggi: le prossime partono da oggi compreso. */
function scadenzeDiOggi(scadenze: Scadenze): RigaScadenza[] {
  return scadenze.prossime.filter((r) => r.data === scadenze.oggi);
}

/**
 * Il primo pannello della pagina: le scadenze arretrate ancora aperte e quelle di oggi, ognuna con
 * il comando per aprirla. Sono le stesse righe dello scadenzario: qui niente si calcola.
 */
export function DaFareOggi({ scadenze }: { scadenze: Scadenze }) {
  const diOggi = scadenzeDiOggi(scadenze);
  const numero = scadenze.totaleScadute + diOggi.length;
  return (
    <div id="da-fare" className={stili.ancora}>
      <Riquadro
        titolo={
          <>
            Da fare oggi{" "}
            <span className={stili.conto} data-zero={numero === 0 ? "" : undefined}>
              {numero}
              <span className="solo-lettori">{numero === 1 ? " cosa" : " cose"}</span>
            </span>
          </>
        }
        livello={2}
        azioni={<VaiA href="/scadenze">Scadenzario</VaiA>}
      >
        {numero === 0 ? (
          <Vuoto livello={3} compatto titolo="Niente in scadenza oggi">
            Nessuna scadenza arretrata e nessuna per oggi. Qui arrivano pagamenti, incassi, scadenze fiscali, aste, visite, prossime mosse e
            attività dei cantieri, il giorno in cui scadono.
          </Vuoto>
        ) : (
          <div className={stili.corpo}>
            {scadenze.totaleScadute > 0 ? (
              <section className={stili.gruppo} aria-labelledby="titolo-scadute">
                <h3 id="titolo-scadute" className={stili.titoletto}>
                  Scadute e ancora aperte: {scadenze.totaleScadute}
                </h3>
                <ElencoScadenze righe={scadenze.scadute} oggi={scadenze.oggi} conAzione />
                {scadenze.totaleScadute > scadenze.scadute.length ? (
                  <p className={stili.nota}>
                    Qui le {scadenze.scadute.length} più vecchie: <Link href="/scadenze">tutte nello scadenzario</Link>.
                  </p>
                ) : null}
              </section>
            ) : null}
            {diOggi.length > 0 ? (
              <section className={stili.gruppo} aria-labelledby="titolo-di-oggi">
                <h3 id="titolo-di-oggi" className={stili.titoletto}>
                  Per oggi: {diOggi.length}
                </h3>
                <ElencoScadenze righe={diOggi} oggi={scadenze.oggi} conAzione />
              </section>
            ) : null}
          </div>
        )}
      </Riquadro>
    </div>
  );
}

/** Le scadenze da domani alla fine del periodo scelto: quelle di oggi e le arretrate stanno in «Da fare oggi». */
export function RiquadroScadenze({ scadenze, entro, parametri }: { scadenze: Scadenze; entro: Orizzonte; parametri: Parametri }) {
  const diOggi = scadenzeDiOggi(scadenze).length;
  const dopo = scadenze.prossime.filter((r) => r.data !== scadenze.oggi);
  const totaleDopo = scadenze.totaleProssime - diOggi;
  const inElenco = dopo.slice(0, SCADENZE_IN_ELENCO);
  const altre = totaleDopo - inElenco.length;
  const conTotali = scadenze.pagamenti.numero > 0 || scadenze.incassi.numero > 0;
  return (
    <div id="scadenze" className={stili.ancora}>
      <Riquadro
        titolo="Prossime scadenze"
        livello={2}
        className={stili.pieno}
        azioni={
          <>
            <SceltaPeriodo
              etichetta="Scadenze da mostrare"
              nome="entro"
              scelte={ORIZZONTI}
              nomi={NOMI_ORIZZONTI}
              attiva={entro}
              predefinita={ORIZZONTE_PREDEFINITO}
              parametri={parametri}
              ancora="scadenze"
            />
            <VaiA href="/scadenze">Scadenzario</VaiA>
          </>
        }
        piede={
          conTotali ? (
            <p className={stili.totali}>
              <TotaleVerso etichetta="Da pagare" totale={scadenze.daPagare} conteggio={scadenze.pagamenti} nomi={["pagamento", "pagamenti"]} />
              <TotaleVerso etichetta="Da incassare" totale={scadenze.daIncassare} conteggio={scadenze.incassi} nomi={["incasso", "incassi"]} />
              <span className={stili.dettaglio}>da oggi al {formatoData(scadenze.fino)}</span>
            </p>
          ) : undefined
        }
      >
        {inElenco.length === 0 ? (
          <Vuoto
            livello={3}
            compatto
            titolo={diOggi > 0 ? `Dopo oggi, nessuna scadenza nei prossimi ${scadenze.giorni} giorni` : `Nessuna scadenza nei prossimi ${scadenze.giorni} giorni`}
            azione={
              entro === "7" ? (
                <Pulsante href={`${conParametri("/", parametri, { entro: "30", esito: null })}#scadenze`} variante="secondario">
                  Guarda i prossimi 30 giorni
                </Pulsante>
              ) : (
                <Pulsante href="/scadenze" variante="secondario">
                  Apri lo scadenzario
                </Pulsante>
              )
            }
          >
            Qui arrivano pagamenti, incassi, scadenze fiscali, aste, visite, prossime mosse e attività dei cantieri.
          </Vuoto>
        ) : (
          <section className={stili.gruppo} aria-labelledby="titolo-prossime">
            <h3 id="titolo-prossime" className={stili.titoletto}>
              Da domani al {formatoData(scadenze.fino)}: {totaleDopo}
            </h3>
            <ElencoScadenze righe={inElenco} oggi={scadenze.oggi} />
            {altre > 0 ? (
              <p className={stili.nota}>
                E {plurale(altre, "altra", "altre")}: <Link href="/scadenze">apri lo scadenzario</Link>.
              </p>
            ) : null}
          </section>
        )}
      </Riquadro>
    </div>
  );
}

// ─── Offerte aperte ──────────────────────────────────────────────────────────────────────────────

function statoOfferta(o: OffertaAperta): { etichetta: string; tono: Tono } {
  if (o.stato === "offerta_depositata") return NOMI_STATO.offerta_depositata;
  return { etichetta: NOMI_STATI_MERCATO[o.stato], tono: TONI_STATI_MERCATO[o.stato] };
}

/**
 * La data che conta e di che cosa è: la prossima mossa, se ha una data, se no il giorno dell'asta,
 * detto come tale. Una mossa senza data non deve sembrare fissata per il giorno dell'asta.
 */
function QuandoOfferta({ o, oggi }: { o: OffertaAperta; oggi: string }) {
  const quando = quandoDellOfferta(o);
  if (!quando) {
    return (
      <>
        <Assente />
        <span className={stili.dettaglio}>Nessuna data</span>
      </>
    );
  }
  if (quando.di === "mossa") {
    return (
      <>
        <DataRelativa valore={quando.data} tipo="scadenza" oggi={oggi} />
        <span className={stili.dettaglio}>Prossima mossa</span>
      </>
    );
  }
  return (
    <>
      <DataRelativa valore={quando.data} oggi={oggi} />
      <span className={stili.dettaglio}>{o.dataAsta ? `Asta, ore ${formatoOra(o.dataAsta)}` : "Asta"}</span>
    </>
  );
}

/** Il prezzo e la nostra offerta max, ognuno col suo nome: in una riga stretta vanno a capo. */
function PrezziOfferta({ o }: { o: OffertaAperta }) {
  // Mercato: il segno dice dove sta il prezzo richiesto rispetto ai nostri conti, come nella Pipeline.
  const giudizio = o.tipo === "mercato" ? giudizioPrezzo(o.prezzo, o.offertaMax, o.prezzoLimite) : null;
  return (
    <span className={stili.prezzi}>
      <span className={stili.prezzo}>
        <span className={stili.prezzoNome}>{o.tipo === "asta" ? "Offerta minima" : "Prezzo richiesto"}</span>{" "}
        <Importo valore={o.prezzo} decimali={0} tono={giudizio?.tono} descrizione={giudizio?.parola ?? undefined} />
      </span>
      {o.tipo === "asta" ? (
        <span className={stili.prezzo}>
          <span className={stili.prezzoNome}>Base</span> <Importo valore={o.base} decimali={0} />
        </span>
      ) : null}
      <span className={stili.prezzo}>
        <span className={stili.prezzoNome}>Offerta max</span> <Importo valore={o.offertaMax} decimali={0} />
      </span>
    </span>
  );
}

function ElencoOfferte({ offerte, oggi }: { offerte: readonly OffertaAperta[]; oggi: string }) {
  return (
    <ul className={stili.offerte} aria-label="Offerte aperte, dalla data più vicina">
      {offerte.map((o) => {
        const stato = statoOfferta(o);
        const conData = quandoDellOfferta(o)?.di === "mossa";
        // Un collegamento per riga: tutta la riga porta al lotto o alla scheda dell'immobile, il codice dentro è testo.
        return (
          <li key={`${o.tipo}:${o.id}`}>
            <Link href={o.tipo === "asta" ? `/aste/${o.id}` : `/immobili/${o.beneId}`} className={stili.offerta}>
              <span className={stili.offertaQuando}>
                <QuandoOfferta o={o} oggi={oggi} />
              </span>
              <span className={stili.offertaCosa}>
                <NomeImmobile beneId={o.beneId} codice={o.codice} nome={o.nome} collegamento={false} />
                <span className={stili.offertaStato}>
                  <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>
                  <span className={stili.nota}>{o.tipo === "asta" ? "Asta" : "Mercato libero"}</span>
                </span>
                <PrezziOfferta o={o} />
                {o.prossimaMossa ? (
                  <span className={stili.dettaglio}>{conData ? o.prossimaMossa : `Prossima mossa, senza data: ${o.prossimaMossa}`}</span>
                ) : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function RiquadroOfferte({ offerte, oggi }: { offerte: readonly OffertaAperta[]; oggi: string }) {
  return (
    <div id="offerte" className={stili.ancora}>
      <Riquadro
        titolo="Offerte aperte"
        livello={2}
        className={stili.pieno}
        piede={
          <p className={stili.collegamenti}>
            <Link href="/mercato">Pipeline del mercato</Link>
            <Link href="/aste">Lotti vivi</Link>
          </p>
        }
      >
        {offerte.length === 0 ? (
          <Vuoto
            livello={3}
            compatto
            titolo="Nessuna offerta in attesa di risposta"
            azione={
              <Pulsante href="/mercato?stato=da_offrire" variante="secondario">
                Immobili da offrire
              </Pulsante>
            }
          >
            Qui compaiono le offerte fatte e le trattative del mercato libero e le offerte depositate alle aste, finché non c&apos;è una
            risposta.
          </Vuoto>
        ) : (
          <div className={stili.corpo}>
            <ElencoOfferte offerte={offerte} oggi={oggi} />
            <p className={stili.nota}>
              Dalla data più vicina. Il segno sul prezzo richiesto lo confronta con la nostra offerta max e con il prezzo limite, come nella
              Pipeline.
            </p>
          </div>
        )}
      </Riquadro>
    </div>
  );
}

// ─── Pipeline ────────────────────────────────────────────────────────────────────────────────────

type Passo = { chiave: string; nome: string; numero: number; href: string };

/** Le righe dell'imbuto: ogni stato porta all'elenco già filtrato. La barra è in proporzione al più grande. */
function Imbuto({ passi, etichetta, unita }: { passi: readonly Passo[]; etichetta: string; unita: [string, string] }) {
  const massimo = Math.max(1, ...passi.map((p) => p.numero));
  return (
    <ol className={stili.imbuto} aria-label={etichetta}>
      {passi.map((p) => (
        <li key={p.chiave}>
          <Link href={p.href} className={stili.passo} data-vuoto={p.numero === 0 ? "" : undefined}>
            <span className={stili.passoNome}>{p.nome}</span>
            <svg className={stili.passoBarra} width="100%" height="8" aria-hidden="true" focusable="false">
              {p.numero > 0 ? <rect x="0" y="0" width={`${Math.round((p.numero / massimo) * 1000) / 10}%`} height="8" rx="4" /> : null}
            </svg>
            <span className={stili.passoNumero}>
              {p.numero}
              <span className="solo-lettori"> {p.numero === 1 ? unita[0] : unita[1]}</span>
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function RiquadroMercato({ pipeline }: { pipeline: Pipeline }) {
  const totale = pipeline.mercato.reduce((somma, p) => somma + p.numero, 0);
  return (
    <Riquadro
      titolo="Mercato libero"
      livello={2}
      azioni={<VaiA href="/mercato">Pipeline</VaiA>}
      piede={totale > 0 ? <p className={stili.nota}>{plurale(totale, "immobile", "immobili")} in pipeline, senza l&apos;archivio.</p> : undefined}
    >
      {totale === 0 ? (
        <Vuoto
          livello={3}
          compatto
          titolo="Nessun immobile in pipeline"
          azione={
            <Pulsante href="/mercato/nuovo" variante="secondario" icona="piu">
              Nuovo immobile
            </Pulsante>
          }
        >
          Gli annunci di agenzie e privati, da chiamare fino alla trattativa.
        </Vuoto>
      ) : (
        <Imbuto
          etichetta="Immobili del mercato libero per stato"
          unita={["immobile", "immobili"]}
          passi={pipeline.mercato.map((p) => ({ chiave: p.stato, nome: NOMI_STATI_MERCATO[p.stato], numero: p.numero, href: `/mercato?stato=${p.stato}` }))}
        />
      )}
    </Riquadro>
  );
}

export function RiquadroAste({ pipeline }: { pipeline: Pipeline }) {
  const totale = pipeline.aste.reduce((somma, p) => somma + p.numero, 0);
  return (
    <Riquadro
      titolo="Aste"
      livello={2}
      azioni={<VaiA href="/aste">Lotti vivi</VaiA>}
      piede={
        totale > 0 || pipeline.watchlist > 0 ? (
          <p className={stili.collegamenti}>
            <span>{plurale(totale, "lotto vivo", "lotti vivi")}</span>
            {pipeline.watchlist > 0 ? <Link href="/aste#watchlist">{pipeline.watchlist} in watchlist</Link> : <span>nessuno in watchlist</span>}
          </p>
        ) : undefined
      }
    >
      {totale === 0 ? (
        <Vuoto
          livello={3}
          compatto
          titolo="Nessun lotto vivo"
          azione={
            <Pulsante href="/aste/censimento" variante="secondario">
              Apri il censimento
            </Pulsante>
          }
        >
          I lotti promossi dal censimento, dallo studio all&apos;offerta depositata.
          {pipeline.watchlist === 1 ? " In watchlist ce n'è uno." : pipeline.watchlist > 1 ? ` In watchlist ce ne sono ${pipeline.watchlist}.` : null}
        </Vuoto>
      ) : (
        <Imbuto
          etichetta="Lotti vivi per stato"
          unita={["lotto", "lotti"]}
          passi={pipeline.aste.map((p) => ({ chiave: p.stato, nome: NOMI_STATO[p.stato].etichetta, numero: p.numero, href: `/aste?stato=${p.stato}` }))}
        />
      )}
    </Riquadro>
  );
}

// ─── Cassa e capitale ────────────────────────────────────────────────────────────────────────────

export function RiquadroCassa({ cassa }: { cassa: Cassa }) {
  const ultima = cassa.ultimaQuadratura;
  return (
    <Riquadro
      titolo="Cassa"
      livello={2}
      azioni={<VaiA href="/cassa">Movimenti</VaiA>}
      piede={
        cassa.salvadanai > 0 ? (
          <p className={stili.collegamenti}>
            <Link href="/cassa/quadratura">{ultima ? "Nuova quadratura con la banca" : "Fai la prima quadratura"}</Link>
          </p>
        ) : undefined
      }
    >
      {cassa.salvadanai === 0 ? (
        <Vuoto
          livello={3}
          compatto
          titolo="La cassa non è ancora cominciata"
          azione={
            <Pulsante href="/cassa/salvadanai/nuovo" variante="secondario" icona="piu">
              Crea il primo salvadanaio
            </Pulsante>
          }
        >
          Ogni euro del conto sta in un salvadanaio: uno per ogni socio o investitore e uno per ogni operazione.
        </Vuoto>
      ) : (
        <div className={stili.corpo}>
          <ElencoDati colonne={1} etichetta="La cassa a oggi">
            <Dato numero termine="Somma dei salvadanai" nota="Quanto deve esserci in banca, a oggi">
              <Importo valore={cassa.sommaSalvadanai} />
            </Dato>
            <Dato
              numero
              termine="Saldo della banca"
              nota={
                ultima ? (
                  <>
                    All&apos;ultimo controllo, del <time dateTime={ultima.data}>{formatoData(ultima.data)}</time>
                  </>
                ) : (
                  "Mai controllato: confronta la cassa con l'estratto conto"
                )
              }
            >
              {ultima ? <Importo valore={ultima.saldoBanca} /> : <Assente />}
            </Dato>
            <Dato numero termine="Differenza" nota={ultima ? "Banca meno salvadanai, quel giorno" : undefined}>
              {ultima ? (
                <span className={stili.differenza}>
                  <Importo valore={ultima.differenza} segno conSegno={false} />
                  <EtichettaStato tono={ultima.differenza === 0 ? "positivo" : "negativo"}>{ultima.differenza === 0 ? "Quadra" : "Non quadra"}</EtichettaStato>
                </span>
              ) : (
                <Assente />
              )}
            </Dato>
          </ElencoDati>
          {cassa.movimentiScartati > 0 ? (
            <Avviso tipo="attenzione" titolo="Movimenti che non contano">
              {cassa.movimentiScartati === 1
                ? "Un movimento ha degli errori e resta fuori dai saldi finché non si corregge: lo trovi in Cassa."
                : `${cassa.movimentiScartati} movimenti hanno degli errori e restano fuori dai saldi finché non si correggono: li trovi in Cassa.`}
            </Avviso>
          ) : null}
        </div>
      )}
    </Riquadro>
  );
}

export function RiquadroCapitale({ cassa }: { cassa: Cassa }) {
  const dati: DatoGrafico[] = cassa.operazioni
    .filter((o) => o.impegnato > 0)
    .map((o) => ({ etichetta: `${o.codice}, ${o.nome}`, breve: o.codice, valore: o.impegnato }));
  return (
    <Riquadro titolo="Capitale" livello={2} azioni={<VaiA href="/cassa/salvadanai">Salvadanai</VaiA>}>
      {cassa.salvadanai === 0 ? (
        <Vuoto
          livello={3}
          compatto
          titolo="Nessun capitale registrato"
          azione={
            <Pulsante href="/cassa/salvadanai/nuovo" variante="secondario" icona="piu">
              Crea un salvadanaio
            </Pulsante>
          }
        >
          Il capitale libero e quello impegnato vengono dai salvadanai: quelli delle persone e quelli delle operazioni.
        </Vuoto>
      ) : (
        <div className={stili.corpo}>
          {/* Una colonna sola: il riquadro sta in mezza pagina, e in due colonne ai numeri resterebbero pochi pixel. */}
          <ElencoDati colonne={1} etichetta="Il capitale a oggi">
            <Dato numero termine="Libero" nota="Nei salvadanai delle persone: non ancora in un'operazione">
              <Importo valore={cassa.libero} decimali={0} />
            </Dato>
            <Dato numero termine="Impegnato" nota="Messo dalle persone nelle operazioni e non ancora tornato">
              <Importo valore={cassa.impegnato} decimali={0} />
            </Dato>
            <Dato numero termine="Nelle operazioni" nota="Saldi dei salvadanai delle operazioni: ancora da spendere">
              <Importo valore={cassa.cassaOperazioni} decimali={0} />
            </Dato>
            <Dato numero termine="Spese previste" nota="Promesse e non ancora pagate">
              <Importo valore={cassa.bloccato} decimali={0} />
            </Dato>
            {cassa.fondiGenerali !== 0 ? (
              <Dato numero termine="Fondi generali" nota="Saldi dei fondi senza una persona">
                <Importo valore={cassa.fondiGenerali} decimali={0} />
              </Dato>
            ) : null}
          </ElencoDati>
          {dati.length > 0 ? (
            <GraficoBarre
              titolo="Capitale impegnato per operazione, in euro"
              dati={dati}
              formato="euro-intero"
              nota={
                <>
                  Versamenti e spese pagate di tasca, meno quello che è già tornato. <Link href="/cassa/salvadanai#chi-ha-messo-cosa">Chi ha messo cosa</Link>
                </>
              }
            />
          ) : null}
        </div>
      )}
    </Riquadro>
  );
}

// ─── Cantieri ────────────────────────────────────────────────────────────────────────────────────

/** Più del computo costa di più: attenzione; meno o uguale va bene (come nella scheda del cantiere). */
function tonoScostamento(scostamento: number | null): Tono {
  const verso = versoScostamento(scostamento);
  return verso === "sopra" ? "attenzione" : verso === "sotto" ? "positivo" : "neutro";
}

function tonoMargine(margine: number | null): Tono {
  if (margine === null) return "neutro";
  return margine < 0 ? "negativo" : "positivo";
}

function notaScostamento(m: Margine) {
  if (m.scostamentoPercentuale !== null) {
    return (
      <>
        <Percentuale frazione={m.scostamentoPercentuale} decimali={1} segno conSegno={false} /> sul computo
      </>
    );
  }
  if (m.contratto === null) return "Nessun preventivo scelto";
  if (!m.computoCompleto) return m.vociSenzaPrezzo > 0 ? `${plurale(m.vociSenzaPrezzo, "voce", "voci")} del computo senza prezzo` : "Manca il computo";
  return "Contratto meno computo";
}

function SchedaCantiere({ c }: { c: CantiereAttivo }) {
  const m = c.margine;
  const stato = NOMI_STATI_CANTIERE[c.stato];
  const economico = m.avanzamentoEconomico;
  const temporale = m.avanzamentoTemporale;
  // Indietro rispetto al tempo: i lavori maturati sono meno del tempo passato (scarto negativo).
  const indietro = m.scarto !== null && m.scarto < 0;
  // L'operazione e il cliente portano alle loro schede: collegamenti a parte, fuori da quello del titolo.
  const legami = [
    c.operazioneId && c.operazioneCodice ? (
      <Link key="operazione" href={`/operazioni/${c.operazioneId}`}>
        {`Operazione ${c.operazioneCodice}`}
      </Link>
    ) : null,
    c.clienteId && c.clienteNome ? (
      <Link key="cliente" href={`/rubrica/${c.clienteId}`}>
        {`Cliente: ${c.clienteNome}`}
      </Link>
    ) : null,
  ].filter((legame) => legame !== null);
  return (
    <article className={stili.cantiere}>
      <h3 className={stili.cantiereTitolo}>
        <Link href={`/cantieri/${c.id}`} className={stili.cantiereLink}>
          <NomeCantiere id={c.id} codice={c.codice} nome={c.nome} collegamento={false} />
        </Link>
      </h3>
      <p className={stili.etichette}>
        <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>
        {c.inRitardo ? (
          <EtichettaStato tono="negativo" descrizione="la fine prevista è passata">
            In ritardo
          </EtichettaStato>
        ) : null}
        {c.finePrevista ? <span className={stili.nota}>{`Fine prevista ${formatoData(c.finePrevista)}`}</span> : null}
      </p>
      {legami.length > 0 ? <p className={stili.collegamenti}>{legami}</p> : null}
      {economico === null ? (
        <p className={stili.nota}>
          <strong>Lavori maturati</strong>: <Assente /> manca la spesa prevista (un preventivo scelto o i prezzi del computo).
        </p>
      ) : (
        <BarraAvanzamento
          etichetta="Lavori maturati (SAL approvati)"
          valore={Math.min(1, Math.max(0, economico))}
          testo={formatoPercentuale(economico, { decimali: 0 })}
          riferimento={temporale ?? undefined}
          etichettaRiferimento={temporale === null ? undefined : `tempo trascorso: ${formatoPercentuale(temporale, { decimali: 0 })}`}
          tono={indietro ? "attenzione" : "neutro"}
          nota={
            <>
              <Importo valore={m.salApprovati} decimali={0} /> su <Importo valore={m.spesaPrevista} decimali={0} />
              {temporale === null ? ", senza date di inizio e fine non si confronta col tempo" : indietro ? ", indietro rispetto al tempo" : null}
            </>
          }
        />
      )}
      {/* Una colonna sola: la scheda è larga almeno 20rem, in due colonne ai numeri resterebbero pochi pixel. */}
      <ElencoDati colonne={1}>
        <Dato numero termine="Scostamento dal computo" nota={notaScostamento(m)}>
          <Importo valore={m.scostamentoContratto} decimali={0} segno tono={tonoScostamento(m.scostamentoContratto)} />
        </Dato>
        <Dato numero termine="Margine sul budget" nota={m.budget === null ? "Manca il budget" : "Budget meno spesa prevista"}>
          <Importo valore={m.margine} decimali={0} segno tono={tonoMargine(m.margine)} />
        </Dato>
      </ElencoDati>
    </article>
  );
}

export function RiquadroCantieri({ cantieri }: { cantieri: readonly CantiereAttivo[] }) {
  const inRitardo = cantieri.filter((c) => c.inRitardo).length;
  return (
    <Riquadro
      titolo="Cantieri attivi"
      livello={2}
      azioni={<VaiA href="/cantieri">Tutti i cantieri</VaiA>}
      piede={
        cantieri.length > 0 ? (
          <p className={stili.nota}>
            {plurale(cantieri.length, "cantiere aperto", "cantieri aperti")}
            {inRitardo > 0 ? `, ${inRitardo} in ritardo` : ""}. La tacca sulla barra è il tempo trascorso; i numeri vengono dalla scheda di ogni cantiere.
          </p>
        ) : undefined
      }
    >
      {cantieri.length === 0 ? (
        <Vuoto
          livello={3}
          compatto
          titolo="Nessun cantiere aperto"
          azione={
            <Pulsante href="/cantieri/nuovo" variante="secondario" icona="piu">
              Nuovo cantiere
            </Pulsante>
          }
        >
          I cantieri in preparazione, in corso e sospesi compaiono qui con l&apos;avanzamento e lo scostamento dal computo.
        </Vuoto>
      ) : (
        <ul className={stili.cantieri}>
          {cantieri.map((c) => (
            <li key={c.id}>
              <SchedaCantiere c={c} />
            </li>
          ))}
        </ul>
      )}
    </Riquadro>
  );
}

// ─── ROI e ROE ───────────────────────────────────────────────────────────────────────────────────

function fonteDelPrevisto(r: RendimentoOperazione): string {
  if (!r.calcolo) return "Nessun Calcolo ROI: il previsto manca";
  const tipo = r.calcolo.tipo === "definitivo" ? "Definitivo" : "Preventivo";
  return `${tipo} v${r.calcolo.versione}${r.calcolo.parametriEsempio ? ", con parametri di esempio" : ""}`;
}

/** Da dove viene il realizzato, o perché manca: si legge nella riga, non solo nel bordo che la fa notare. */
function fonteDelRealizzato(r: RendimentoOperazione): string {
  if (r.senzaCassa) return "Senza salvadanaio: il realizzato non si calcola";
  if (!r.realizzato) return "Realizzato quando ci sono spese e incassi delle vendite";
  const avviso = r.realizzato.avvisi[0];
  if (avviso) return `Realizzato incompleto. ${avviso}`;
  return r.realizzato.mesi !== null
    ? `Realizzato in ${formatoNumero(r.realizzato.mesi, { decimali: 1 })} mesi`
    : "Realizzato senza la durata: controlla le date dell'operazione";
}

const COLONNE_RENDIMENTI: Colonna<RendimentoOperazione>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    principale: true,
    larghezza: "larga",
    cella: (r) => (
      <>
        <NomeOperazione id={r.id} codice={r.codice} nome={r.nome} collegamento={false} />
        <span className={stili.dettaglio}>{fonteDelPrevisto(r)}</span>
        <span className={stili.dettaglio}>{fonteDelRealizzato(r)}</span>
      </>
    ),
  },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    cella: (r) => <EtichettaStato tono={TONI_STATI_OPERAZIONE[r.stato]}>{NOMI_STATI_OPERAZIONE[r.stato]}</EtichettaStato>,
  },
  { chiave: "roiPrevisto", titolo: "ROI previsto", tipo: "numero", cella: (r) => <Percentuale frazione={r.previsto?.roi ?? null} decimali={1} /> },
  { chiave: "roePrevisto", titolo: "ROE annuo previsto", tipo: "numero", cella: (r) => <Percentuale frazione={r.previsto?.roeAnnuo ?? null} decimali={1} /> },
  { chiave: "roiRealizzato", titolo: "ROI realizzato", tipo: "numero", cella: (r) => <Percentuale frazione={r.realizzato?.roi ?? null} decimali={1} /> },
  {
    chiave: "roeRealizzato",
    titolo: "ROE annuo realizzato",
    tipo: "numero",
    cella: (r) => <Percentuale frazione={r.realizzato?.roeAnnuo ?? null} decimali={1} />,
  },
];

export function RiquadroRendimenti({ rendimenti, parametriEsempio }: { rendimenti: readonly RendimentoOperazione[]; parametriEsempio: readonly string[] }) {
  const calcoliDiEsempio = rendimenti.filter((r) => r.calcolo?.parametriEsempio).map((r) => r.codice);
  const conEsempio = calcoliDiEsempio.length > 0 || parametriEsempio.length > 0;
  // Sei colonne: dove il riquadro è stretto (computer piccolo) la tabella scorre di lato dentro il
  // riquadro (larga), invece di allargare la pagina; sul telefono resta a schede. Le righe con il
  // realizzato incompleto si fanno notare, e il perché è scritto nella cella dell'operazione.
  return (
    <Riquadro titolo="ROI e ROE delle operazioni" livello={2} azioni={<VaiA href="/operazioni">Operazioni</VaiA>}>
      <div className={stili.corpo}>
        {conEsempio ? (
          <Avviso tipo="attenzione" titolo="Parametri di esempio">
            {calcoliDiEsempio.length === 1
              ? `Il previsto di ${calcoliDiEsempio.join("")} viene da un calcolo fatto con parametri di esempio: non è un numero vero. `
              : calcoliDiEsempio.length > 1
                ? `I previsti di ${calcoliDiEsempio.join(", ")} vengono da calcoli fatti con parametri di esempio: non sono numeri veri. `
                : null}
            {parametriEsempio.length > 0 ? "Finché in vigore ci sono valori di esempio, anche i prossimi calcoli li useranno." : null}
          </Avviso>
        ) : null}
        {rendimenti.length === 0 ? (
          <Vuoto
            livello={3}
            compatto
            titolo="Nessuna operazione in corso"
            azione={
              <Pulsante href="/operazioni/nuova" variante="secondario" icona="piu">
                Nuova operazione
              </Pulsante>
            }
          >
            Le operazioni aperte e quelle chiuse nell&apos;ultimo anno, con il ROI e il ROE previsti dal Calcolo ROI e quelli realizzati dalla cassa.
          </Vuoto>
        ) : (
          <Tabella
            didascalia="ROI e ROE previsti e realizzati per operazione"
            colonne={COLONNE_RENDIMENTI}
            righe={rendimenti}
            chiave={(r) => r.id}
            collegamento={(r) => `/operazioni/${r.id}`}
            evidenzia={(r) => (r.realizzato !== null && r.realizzato.avvisi.length > 0 ? "da rivedere" : false)}
            larga
            nota={
              <>
                Previsti: lo scenario target dell&apos;ultimo Calcolo ROI (il definitivo, se c&apos;è), con le imposte stimate: <EtichettaStima />. Realizzati: dal
                libro cassa, quando ci sono spese e incassi delle vendite; lordi, prima dell&apos;imposta sull&apos;utile, come nel Consuntivo della scheda.
                Operazioni aperte e chiuse nell&apos;ultimo anno.
              </>
            }
          />
        )}
      </div>
    </Riquadro>
  );
}

// ─── Esiti delle aste ────────────────────────────────────────────────────────────────────────────

/** Le barre degli esiti recenti: un'etichetta per riga, senza doppioni (fanno da chiave). */
function datiEsiti(esiti: EsitiAste): DatoGrafico[] {
  const usate = new Set<string>();
  return esiti.recenti.map((e) => {
    let etichetta = `${e.codice}, ${formatoData(e.data)}`;
    if (usate.has(etichetta)) etichetta = `${etichetta}, ${e.esperimento}° esperimento`;
    usate.add(etichetta);
    return { etichetta, breve: e.codice, valore: e.analisi.percentualeSullaBase };
  });
}

export function RiquadroEsiti({ esiti, periodo, parametri }: { esiti: EsitiAste; periodo: PeriodoEsiti; parametri: Parametri }) {
  const s = esiti.statistiche;
  const mediana = s.medianaAggiudicazioneSuBase;
  return (
    <div id="esiti" className={stili.ancora}>
      <Riquadro
        titolo="Esiti delle aste"
        livello={2}
        className={stili.pieno}
        azioni={
          <>
            <SceltaPeriodo
              etichetta="Periodo degli esiti"
              nome="esiti"
              scelte={PERIODI_ESITI}
              nomi={NOMI_PERIODI_ESITI}
              attiva={periodo}
              predefinita={PERIODO_ESITI_PREDEFINITO}
              parametri={parametri}
              ancora="esiti"
            />
            <VaiA href="/aste/esiti">Tutti gli esiti</VaiA>
          </>
        }
      >
        <div className={stili.corpo}>
          {s.totale === 0 ? (
            <Vuoto
              livello={3}
              compatto
              titolo={periodo === "12mesi" ? "Nessuna asta tenuta negli ultimi 12 mesi" : "Nessun esito registrato"}
              azione={
                <Pulsante href="/aste/esiti" variante="secondario">
                  Registra gli esiti
                </Pulsante>
              }
            >
              Con gli esiti delle aste (aggiudicate e deserte) qui si vede a quanto si aggiudica sul prezzo base e quante volte il nostro max avrebbe
              vinto.
            </Vuoto>
          ) : (
            <div className={stili.esiti}>
              <ElencoDati colonne={1} etichetta="Le aste che si sono tenute">
                <Dato numero termine="Aste tenute" nota={`${plurale(s.aggiudicate, "aggiudicata", "aggiudicate")}, ${plurale(s.deserte, "deserta", "deserte")}; rinvii e sospensioni non contano`}>
                  <Numero valore={s.totale} />
                </Dato>
                <Dato numero termine="Deserte" nota={`${s.deserte} su ${s.totale}`}>
                  <Percentuale frazione={s.percentualeDeserte} decimali={0} />
                </Dato>
                <Dato numero termine="Aggiudicazione mediana sul prezzo base" nota="Prezzo di aggiudicazione diviso il prezzo base, delle aggiudicate">
                  <Percentuale frazione={mediana} decimali={1} />
                </Dato>
                <Dato
                  numero
                  termine="Il nostro max avrebbe vinto"
                  nota={
                    esiti.conNostroMax > 0
                      ? "Volte in cui il nostro max superava l'aggiudicazione, tra le aggiudicate in cui lo avevamo registrato"
                      : "Nessuna aggiudicata con il nostro max registrato"
                  }
                >
                  {esiti.conNostroMax > 0 ? (
                    <>
                      {s.vinteColNostroMax} su {esiti.conNostroMax}
                    </>
                  ) : (
                    <Assente />
                  )}
                </Dato>
                <Dato numero termine="Aggiudicate a noi">
                  <Numero valore={esiti.aggiudicateANoi} />
                </Dato>
              </ElencoDati>
              {esiti.recenti.length > 0 ? (
                <GraficoBarre
                  titolo="Aggiudicazione sul prezzo base, aste più recenti"
                  dati={datiEsiti(esiti)}
                  formato="percentuale"
                  riferimento={mediana !== null ? { valore: mediana, etichetta: "Mediana del periodo" } : undefined}
                  nota={
                    esiti.recenti.length === 1
                      ? "L'ultima asta aggiudicata con il prezzo base."
                      : `Le ultime ${esiti.recenti.length} aste aggiudicate con il prezzo base, dalla più recente.`
                  }
                />
              ) : null}
            </div>
          )}
        </div>
      </Riquadro>
    </div>
  );
}
