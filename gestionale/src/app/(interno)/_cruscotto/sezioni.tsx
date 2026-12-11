// Le parti del cruscotto (/): i numeri in alto e i riquadri, uno per tema, ognuno con i
// collegamenti alle pagine del suo modulo. Ricevono quello che il server ha già letto e calcolato
// (src/server/moduli/cruscotto.ts, con il motore dei conti): qui non si fanno conti, si mostrano.
// Sul telefono i riquadri vanno uno sotto l'altro nell'ordine della pagina: prima le scadenze e le
// offerte aperte, le cose da fare oggi; poi pipeline, cassa, cantieri, rendimenti ed esiti.
import Link from "next/link";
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
import parti from "../_parti/parti.module.css";
import { NOMI_STATO } from "../aste/_parti/regole";
import type { Margine } from "../cantieri/_lib/margine";
import { NOMI_STATI_CANTIERE } from "../cantieri/_lib/nomi";
import { giudizioPrezzo, NOMI_STATI as NOMI_STATI_MERCATO, TONI_STATI as TONI_STATI_MERCATO } from "../mercato/valori";
import { NOMI_STATI as NOMI_STATI_OPERAZIONE, TONI_STATI as TONI_STATI_OPERAZIONE } from "../operazioni/valori";
import {
  dataDellOfferta,
  NOMI_ORIZZONTI,
  NOMI_PERIODI_ESITI,
  nomeTipoScadenza,
  ORIZZONTE_PREDEFINITO,
  ORIZZONTI,
  PERIODI_ESITI,
  PERIODO_ESITI_PREDEFINITO,
  versoScostamento,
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

/** Codice e nome come in tutto il gestionale (gli stessi stili di NomeImmobile), senza collegamento: lo ha già la riga. */
function CodiceENome({ codice, nome }: { codice: string; nome: string }) {
  return (
    <span className={parti.immobile}>
      <span className={parti.immobileCodice}>{codice}</span>
      <span className={parti.immobileNome}>{nome}</span>
    </span>
  );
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
    <GruppoKpi etichetta="Il cruscotto in numeri">
      <Kpi
        etichetta={`Scadenze entro ${scadenze.giorni} giorni`}
        valore={<Numero valore={scadenze.totaleProssime} />}
        tono={scadute > 0 ? "negativo" : undefined}
        giudizio={scadute > 0 ? plurale(scadute, "scaduta", "scadute") : undefined}
        nota={
          scadenze.daPagare !== null ? (
            <>
              Da pagare <Importo valore={scadenze.daPagare} decimali={0} />
            </>
          ) : (
            "Nessun pagamento in scadenza"
          )
        }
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

function ElencoScadenze({ righe, oggi }: { righe: readonly RigaScadenza[]; oggi: string }) {
  return (
    <ul className={stili.scadenze}>
      {righe.map((r) => {
        // Un collegamento per riga: tutta la riga porta alla scheda, il codice dentro è testo.
        const contenuto = (
          <>
            <span className={stili.scadenzaQuando}>
              <DataRelativa valore={r.data} tipo={APPUNTAMENTI.has(r.tipo) ? "evento" : "scadenza"} oggi={oggi} />
              {r.ora ? <span className={stili.dettaglio}>ore {formatoOra(r.ora)}</span> : null}
            </span>
            <span className={stili.scadenzaCosa}>
              <span className={stili.dettaglio}>
                {nomeTipoScadenza(r.tipo)}
                {r.codice ? <> · {r.codice}</> : null}
              </span>
              <span className={stili.scadenzaTitolo}>{r.titolo}</span>
            </span>
            <span className={stili.scadenzaImporto}>{r.importo !== null ? <Importo valore={r.importo} /> : null}</span>
          </>
        );
        return (
          <li key={`${r.fonte}:${r.fonteId}:${r.tipo}:${r.data}`}>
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

export function RiquadroScadenze({ scadenze, entro, parametri }: { scadenze: Scadenze; entro: Orizzonte; parametri: Parametri }) {
  const inElenco = scadenze.prossime.slice(0, SCADENZE_IN_ELENCO);
  const altre = scadenze.totaleProssime - inElenco.length;
  const totali = [
    scadenze.daPagare !== null ? (
      <span key="pagare">
        Da pagare <Importo valore={scadenze.daPagare} />
      </span>
    ) : null,
    scadenze.daIncassare !== null ? (
      <span key="incassare">
        Da incassare <Importo valore={scadenze.daIncassare} />
      </span>
    ) : null,
  ].filter((voce) => voce !== null);
  return (
    <div id="scadenze" className={stili.ancora}>
      <Riquadro
        titolo="Scadenze"
        livello={2}
        className={stili.pieno}
        azioni={<VaiA href="/scadenze">Scadenzario</VaiA>}
        piede={
          totali.length > 0 ? (
            <p className={stili.totali}>
              {totali}
              <span className={stili.dettaglio}>fino al {formatoData(scadenze.fino)}</span>
            </p>
          ) : undefined
        }
      >
        <div className={stili.corpo}>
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
          {scadenze.totaleScadute > 0 ? (
            <section className={stili.gruppo} aria-labelledby="titolo-scadute">
              <h3 id="titolo-scadute" className={stili.titoletto}>
                Scadute e ancora aperte: {scadenze.totaleScadute}
              </h3>
              <ElencoScadenze righe={scadenze.scadute} oggi={scadenze.oggi} />
              {scadenze.totaleScadute > scadenze.scadute.length ? (
                <p className={stili.nota}>
                  Qui le {scadenze.scadute.length} più vecchie: <Link href="/scadenze">tutte nello scadenzario</Link>.
                </p>
              ) : null}
            </section>
          ) : null}
          {inElenco.length === 0 ? (
            <Vuoto
              livello={3}
              compatto
              titolo={`Nessuna scadenza nei prossimi ${scadenze.giorni} giorni`}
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
                Da oggi al {formatoData(scadenze.fino)}: {scadenze.totaleProssime}
              </h3>
              <ElencoScadenze righe={inElenco} oggi={scadenze.oggi} />
              {altre > 0 ? (
                <p className={stili.nota}>
                  E {plurale(altre, "altra", "altre")}: <Link href="/scadenze">apri lo scadenzario</Link>.
                </p>
              ) : null}
            </section>
          )}
        </div>
      </Riquadro>
    </div>
  );
}

// ─── Offerte aperte ──────────────────────────────────────────────────────────────────────────────

function statoOfferta(o: OffertaAperta): { etichetta: string; tono: Tono } {
  if (o.stato === "offerta_depositata") return NOMI_STATO.offerta_depositata;
  return { etichetta: NOMI_STATI_MERCATO[o.stato], tono: TONI_STATI_MERCATO[o.stato] };
}

function colonneOfferte(oggi: string): Colonna<OffertaAperta>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      larghezza: "larga",
      cella: (o) => (
        <>
          <NomeImmobile beneId={o.beneId} codice={o.codice} nome={o.nome} collegamento={false} />
          <span className={stili.dettaglio}>{o.tipo === "asta" ? "Asta" : "Mercato libero"}</span>
        </>
      ),
    },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (o) => {
        const stato = statoOfferta(o);
        return <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>;
      },
    },
    {
      chiave: "prezzo",
      titolo: "Prezzo",
      tipo: "numero",
      cella: (o) => {
        if (o.tipo === "asta") return <Importo valore={o.prezzo} decimali={0} />;
        // Il segno dice dove sta il prezzo richiesto rispetto ai nostri conti, come nella Pipeline.
        const giudizio = giudizioPrezzo(o.prezzo, o.offertaMax, o.prezzoLimite);
        return <Importo valore={o.prezzo} decimali={0} tono={giudizio.tono} descrizione={giudizio.parola ?? undefined} />;
      },
    },
    { chiave: "max", titolo: "Offerta max", tipo: "numero", cella: (o) => <Importo valore={o.offertaMax} decimali={0} /> },
    {
      chiave: "mossa",
      titolo: "Prossima mossa",
      cella: (o) => {
        const data = dataDellOfferta(o);
        const testo = o.prossimaMossa ?? (o.tipo === "asta" && !o.quando && o.dataAsta ? "Giorno dell'asta" : null);
        return (
          <span className={stili.mossa}>
            {data ? <DataRelativa valore={data} tipo="scadenza" oggi={oggi} mostraData /> : <Assente />}
            {testo ? <span className={stili.dettaglio}>{testo}</span> : null}
          </span>
        );
      },
    },
  ];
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
          <Tabella
            didascalia="Offerte aperte, dalla prossima mossa più vicina"
            colonne={colonneOfferte(oggi)}
            righe={offerte}
            chiave={(o) => `${o.tipo}:${o.id}`}
            collegamento={(o) => (o.tipo === "asta" ? `/aste/${o.id}` : `/immobili/${o.beneId}`)}
            nota="Prezzo: per il mercato libero il prezzo richiesto, con il segno rispetto all'offerta max e al prezzo limite; per le aste l'offerta minima."
          />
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
            <svg className={stili.passoBarra} width="100%" height="10" aria-hidden="true" focusable="false">
              {p.numero > 0 ? <rect x="0" y="0" width={`${Math.round((p.numero / massimo) * 1000) / 10}%`} height="10" /> : null}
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
    .map((o) => ({ etichetta: `${o.codice} · ${o.nome}`, breve: o.codice, valore: o.impegnato }));
  return (
    <Riquadro titolo="Capitale" livello={2} azioni={<VaiA href="/cassa/salvadanai">Salvadanai</VaiA>}>
      {cassa.salvadanai === 0 ? (
        <Vuoto livello={3} compatto titolo="Nessun capitale registrato">
          Il capitale libero e quello impegnato vengono dai salvadanai: quelli delle persone e quelli delle operazioni.
        </Vuoto>
      ) : (
        <div className={stili.corpo}>
          <ElencoDati colonne={2} etichetta="Il capitale a oggi">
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
  return (
    <article className={stili.cantiere}>
      <h3 className={stili.cantiereTitolo}>
        <Link href={`/cantieri/${c.id}`} className={stili.cantiereLink}>
          <CodiceENome codice={c.codice} nome={c.nome} />
        </Link>
      </h3>
      <p className={stili.etichette}>
        <EtichettaStato tono={stato.tono}>{stato.etichetta}</EtichettaStato>
        {c.inRitardo ? (
          <EtichettaStato tono="negativo" descrizione="la fine prevista è passata">
            In ritardo
          </EtichettaStato>
        ) : null}
        <span className={stili.dettaglio}>
          {c.operazioneCodice ? `Operazione ${c.operazioneCodice}` : c.clienteNome ? `Cliente: ${c.clienteNome}` : null}
          {c.finePrevista ? ` · fine prevista ${formatoData(c.finePrevista)}` : null}
        </span>
      </p>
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
              {temporale === null ? " · senza date di inizio e fine non si confronta col tempo" : indietro ? " · indietro rispetto al tempo" : null}
            </>
          }
        />
      )}
      <ElencoDati colonne={2}>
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

function fonteDelRealizzato(r: RendimentoOperazione): string | null {
  if (r.senzaCassa) return "Senza salvadanaio: il realizzato non si calcola";
  if (!r.realizzato) return "Realizzato quando ci sono spese e incassi delle vendite";
  return r.realizzato.mesi !== null ? `Realizzato in ${formatoNumero(r.realizzato.mesi, { decimali: 1 })} mesi` : null;
}

const COLONNE_RENDIMENTI: Colonna<RendimentoOperazione>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    principale: true,
    larghezza: "larga",
    cella: (r) => {
      const realizzato = fonteDelRealizzato(r);
      return (
        <>
          <CodiceENome codice={r.codice} nome={r.nome} />
          <span className={stili.dettaglio}>
            {fonteDelPrevisto(r)}
            {realizzato ? ` · ${realizzato}` : null}
          </span>
        </>
      );
    },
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
            evidenzia={(r) => r.realizzato?.avvisi[0] ?? false}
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
    let etichetta = `${e.codice} · ${formatoData(e.data)}`;
    if (usate.has(etichetta)) etichetta = `${etichetta} · ${e.esperimento}° esperimento`;
    usate.add(etichetta);
    return { etichetta, breve: e.codice, valore: e.analisi.percentualeSullaBase };
  });
}

export function RiquadroEsiti({ esiti, periodo, parametri }: { esiti: EsitiAste; periodo: PeriodoEsiti; parametri: Parametri }) {
  const s = esiti.statistiche;
  const mediana = s.medianaAggiudicazioneSuBase;
  return (
    <div id="esiti" className={stili.ancora}>
      <Riquadro titolo="Esiti delle aste" livello={2} className={stili.pieno} azioni={<VaiA href="/aste/esiti">Tutti gli esiti</VaiA>}>
        <div className={stili.corpo}>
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
