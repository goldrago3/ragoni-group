// I pezzi delle pagine dell'area riservata, disegnati sul server: il blocco di stima su carta, gli
// scenari affiancati, la linea del tempo, il grafico versato e rientrato, gli elenchi di documenti
// e di movimenti, i filtri. Le frasi vengono da frasi.ts e i numeri da calcoli.ts: qui c'è solo
// come si vedono. Niente attributi style (CSP): le misure che cambiano sono attributi SVG.
import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { Lingua } from "@/lib/formato";
import type { DocumentoArea } from "@/server/moduli/area";
import { Assente, Avviso, BarraAvanzamento, EtichettaStima, IntestazionePagina, PERCORSI_AREA, Pila, Pulsante } from "@/ui";
import { percorsoScalini, scalaGrafico, tacche, type MovimentoArea, type OperazioneArea, type PuntoGrafico, type RigaStima, type Tappa } from "./calcoli";
import {
  dataBreve,
  euro,
  formatoFile,
  nomeMovimento,
  nomeVoceStima,
  riempi,
  testoMese,
  testoStatoTappa,
  testoValoreStima,
  type DescrizioneLavori,
} from "./frasi";
import type { TestiArea } from "./testi";
import stili from "./area.module.css";

// ─── Stati della pagina ─────────────────────────────────────────────────────────────────────

/** Un profilo d'investitore non ancora collegato alla sua scheda: nessuna cifra, solo chi scrivere. */
export function NonCollegato({ t, titolo }: { t: TestiArea; titolo: string }) {
  return (
    <Pila spazio="largo">
      <IntestazionePagina titolo={titolo} />
      <Avviso tipo="info" titolo={t.stati.nonCollegato}>
        <a href={t.contatti} className={stili.link}>
          {t.profilo.scrivici}
        </a>
      </Avviso>
    </Pila>
  );
}

/**
 * Nessuna operazione ancora: che cosa comparirà dopo la firma del primo contratto e il link ai
 * contatti. Nessuna cifra a zero, nessun invito a investire (specifica §6.5).
 */
export function SenzaOperazioni({ t }: { t: TestiArea }) {
  return (
    <Pila spazio="largo">
      <IntestazionePagina titolo={t.stati.vuoto.titolo} sottotitolo={t.stati.vuoto.testo} />
      <p>
        <a href={t.contatti} className={stili.link}>
          {t.stati.vuoto.domande}
        </a>
      </p>
    </Pila>
  );
}

/**
 * Mentre arrivano i dati (specifica §6.5, «Caricamento»): il titolo per i lettori di schermo, la
 * riga «Carichiamo i tuoi dati» annunciata con calma, gli scheletri su carta della forma del
 * titolo e del registro. Si vede solo dopo 300 ms (CSS), così una pagina veloce non lampeggia; il
 * trattino si muove solo per chi non ha chiesto meno movimento.
 */
export function CaricamentoArea({ t }: { t: TestiArea }) {
  return (
    <div aria-busy="true" className={stili.caricamento}>
      <h1 className="solo-lettori">{t.stati.caricamento.titoloPagina}</h1>
      <p role="status" className={stili.caricamentoRiga}>
        <span className={stili.trattino} aria-hidden="true" />
        {t.stati.caricamento.testo}
      </p>
      <div className={stili.scheletri} aria-hidden="true">
        <span className={stili.scheletroTitolo} />
        <span className={stili.scheletroTitoloCorto} />
        {[1, 2, 3, 4].map((riga) => (
          <span key={riga} className={stili.scheletroRiga} />
        ))}
      </div>
    </div>
  );
}

/**
 * I dati non si sono letti (specifica §6.5, «Errore»): annunciato subito, dice che i dati sono al
 * sicuro, poi Riprova (rilegge la pagina) e Scrivici. Nessuna cifra vecchia mostrata come attuale:
 * l'area non tiene copie dei dati, quindi non c'è un «ultimo aggiornamento riuscito» da mostrare.
 */
export function ErroreCaricamento({ t, titolo, riprova }: { t: TestiArea; titolo: string; riprova: string }) {
  return (
    <Pila spazio="largo">
      <IntestazionePagina titolo={titolo} />
      <Avviso
        tipo="errore"
        ruolo="alert"
        titolo={t.stati.errore.titolo}
        azioni={
          <>
            <Pulsante href={riprova}>{t.stati.errore.riprova}</Pulsante>
            <a href={t.contatti} className={stili.link}>
              {t.stati.errore.scrivici}
            </a>
          </>
        }
      >
        {t.stati.errore.testo}
      </Avviso>
    </Pila>
  );
}

// ─── Stime ──────────────────────────────────────────────────────────────────────────────────

/**
 * Il blocco di una stima: fondo carta, titolo, l'etichetta «Stima» in un riquadro, la spiegazione,
 * poi gli scenari. Il realizzato non ci va mai dentro (specifica §1, regola 1).
 */
export function BloccoStima({
  titolo,
  etichetta,
  livello = 2,
  descrizione,
  children,
  note,
}: {
  titolo: ReactNode;
  etichetta: string;
  livello?: 2 | 3 | 4;
  descrizione?: ReactNode;
  children: ReactNode;
  /** Righe in piccolo sotto gli scenari: perché coincidono, che cosa c'è nel peggiore. */
  note?: readonly (string | null | false | undefined)[];
}) {
  const id = useId();
  const Titolo = livello === 4 ? "h4" : livello === 3 ? "h3" : "h2";
  const righe = (note ?? []).filter((n): n is string => typeof n === "string" && n !== "");
  return (
    <section className={stili.stima} aria-labelledby={id}>
      <div className={stili.stimaTesta}>
        <Titolo id={id} className={stili.stimaTitolo}>
          {titolo}
        </Titolo>
        <EtichettaStima className={stili.etichetta}>{etichetta}</EtichettaStima>
      </div>
      {descrizione ? <p className={stili.stimaTesto}>{descrizione}</p> : null}
      {children}
      {righe.map((nota) => (
        <p key={nota} className={stili.stimaNota}>
          {nota}
        </p>
      ))}
    </section>
  );
}

export interface ValoreScenario {
  valore: ReactNode;
  /** Sotto la cifra, più piccolo: la data dell'incasso. */
  sotto?: ReactNode;
}

/** Peggiore a sinistra, target a destra: stesso corpo, stesso peso, stesso colore. Mai uno solo. */
export function Scenari({ t, peggiore, target }: { t: TestiArea; peggiore: ValoreScenario; target: ValoreScenario }) {
  return (
    <dl className={stili.scenari}>
      <div className={stili.scenario}>
        <dt className={stili.scenarioNome}>{t.comune.peggiore}</dt>
        <dd className={stili.scenarioValore}>
          {peggiore.valore}
          {peggiore.sotto ? <span className={stili.scenarioSotto}>{peggiore.sotto}</span> : null}
        </dd>
      </div>
      <div className={stili.scenario}>
        <dt className={stili.scenarioNome}>{t.comune.target}</dt>
        <dd className={stili.scenarioValore}>
          {target.valore}
          {target.sotto ? <span className={stili.scenarioSotto}>{target.sotto}</span> : null}
        </dd>
      </div>
    </dl>
  );
}

/** Le voci di una stima su più righe: voce, peggiore, target. */
export function TabellaStima({ t, lingua, righe, didascalia }: { t: TestiArea; lingua: Lingua; righe: readonly RigaStima[]; didascalia: string }) {
  return (
    <table className={stili.tabellaStima}>
      <caption className="solo-lettori">{didascalia}</caption>
      <thead>
        <tr>
          <th scope="col">{t.scheda.voce}</th>
          <th scope="col">{t.comune.peggiore}</th>
          <th scope="col">{t.comune.target}</th>
        </tr>
      </thead>
      <tbody>
        {righe.map((riga) => (
          <tr key={riga.voce}>
            <th scope="row">{nomeVoceStima(t, riga.voce)}</th>
            <td>{testoValoreStima(t, lingua, riga, riga.peggiore)}</td>
            <td>{testoValoreStima(t, lingua, riga, riga.target)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─── Operazione: fatti e lavori ─────────────────────────────────────────────────────────────

export interface FormulaFatti {
  nome: string;
  /** Le condizioni del contratto in una riga, in grigio sotto il nome. */
  dettaglio: string;
}

/** Tipo, formula, capitale e stato: quattro colonne, due al telefono. */
export function Fatti({
  t,
  lingua,
  tipo,
  formule,
  capitale,
  stato,
}: {
  t: TestiArea;
  lingua: Lingua;
  tipo: string | null;
  formule: readonly FormulaFatti[];
  capitale: number;
  stato: string | null;
}) {
  const o = t.operazioni;
  return (
    <dl className={stili.fatti}>
      <div className={stili.fatto}>
        <dt>{o.tipo}</dt>
        <dd>{tipo ?? <Assente lingua={lingua} />}</dd>
      </div>
      <div className={stili.fatto}>
        <dt>{o.formula}</dt>
        <dd>
          {formule.map((f) => (
            <span key={`${f.nome}-${f.dettaglio}`} className={stili.formula}>
              {f.nome}
              {f.dettaglio ? <span className={stili.dettaglio}>{f.dettaglio}</span> : null}
            </span>
          ))}
        </dd>
      </div>
      <div className={stili.fatto}>
        <dt>{o.capitale}</dt>
        <dd className={stili.cifraFatto}>{euro(capitale, lingua)}</dd>
      </div>
      <div className={stili.fatto}>
        <dt>{o.stato}</dt>
        <dd>{stato ?? <Assente lingua={lingua} />}</dd>
      </div>
    </dl>
  );
}

/**
 * I lavori: durante il cantiere la barra (fatto, con la tacca sul previsto a oggi) e la prossima
 * tappa; prima e dopo, una frase. La percentuale è scritta nel testo, non solo disegnata.
 */
export function Lavori({ lavori, etichetta, etichettaProssima }: { lavori: DescrizioneLavori; etichetta: string; etichettaProssima?: string }) {
  return (
    <div className={stili.lavori}>
      {lavori.realizzato !== null ? (
        <BarraAvanzamento etichetta={etichetta} valore={lavori.realizzato} massimo={100} testo={lavori.testo} riferimento={lavori.previsto ?? undefined} />
      ) : (
        <p className={stili.lavoriRiga}>
          <span className={stili.lavoriEtichetta}>{etichetta}</span> {lavori.testo}
        </p>
      )}
      {lavori.prossima ? (
        <p className={stili.lavoriRiga}>
          {etichettaProssima ? <span className={stili.lavoriEtichetta}>{etichettaProssima}</span> : null} {lavori.prossima}
        </p>
      ) : null}
    </div>
  );
}

// ─── Linea del tempo ────────────────────────────────────────────────────────────────────────

function QuandoTappa({ tappa, t, lingua }: { tappa: Tappa; t: TestiArea; lingua: Lingua }) {
  if (tappa.stato === "fatto" && tappa.data) {
    return (
      <span className={stili.tappaQuando}>
        <time dateTime={tappa.data}>{dataBreve(tappa.data, lingua)}</time>
      </span>
    );
  }
  if (tappa.stato === "inCorso" && tappa.data) {
    return <span className={stili.tappaQuando}>{riempi(t.operazioni.dal, { data: dataBreve(tappa.data, lingua) })}</span>;
  }
  if (tappa.stima) {
    return (
      <span className={stili.tappaQuando}>
        <EtichettaStima className={stili.etichetta}>{t.comune.stima}</EtichettaStima>
        <span className={stili.tappaScenario}>
          {t.comune.peggiore}: {testoMese(tappa.stima.peggiore, lingua, true)}
        </span>
        <span className={stili.tappaScenario}>
          {t.comune.target}: {testoMese(tappa.stima.target, lingua, true)}
        </span>
      </span>
    );
  }
  return null;
}

/**
 * Le cinque tappe: barra piena se fatta, a metà se in corso, vuota se da fare; lo stato scritto
 * per i lettori di schermo e aria-current sulla tappa in corso. Compatta: al telefono solo i nomi.
 */
export function Tappe({ tappe, t, lingua, compatte }: { tappe: readonly Tappa[]; t: TestiArea; lingua: Lingua; compatte?: boolean }) {
  return (
    <ol className={stili.tappe} data-compatte={compatte ? "" : undefined} aria-label={t.operazioni.tappe}>
      {tappe.map((tappa) => (
        <li key={tappa.chiave} className={stili.tappa} data-stato={tappa.stato} aria-current={tappa.stato === "inCorso" ? "step" : undefined}>
          <span className={stili.tappaBarra} aria-hidden="true" />
          <span className={stili.tappaNome}>
            {t.tappe[tappa.chiave]}
            <span className="solo-lettori">, {testoStatoTappa(t, tappa.stato)}</span>
          </span>
          <QuandoTappa tappa={tappa} t={t} lingua={lingua} />
        </li>
      ))}
    </ol>
  );
}

// ─── Grafico versato e rientrato ────────────────────────────────────────────────────────────

/** Le etichette dell'asse dei mesi: marzo e settembre, più l'ultimo mese a destra (§6.5.1). */
function etichetteMesi(serie: readonly PuntoGrafico[]): { testo: boolean; secondaria: boolean; ultimo: boolean }[] {
  const n = serie.length;
  // Con molti mesi settembre non ci sta: resta solo marzo, come al telefono.
  const conSettembre = n <= 30;
  return serie.map((p, i) => {
    const ultimo = i === n - 1;
    const marzo = p.mese.endsWith("-03");
    const settembre = p.mese.endsWith("-09") && conSettembre;
    // Vicino all'ultimo mese l'etichetta si sovrapporrebbe: si tiene solo l'ultima.
    const lontano = i < n - 4;
    return { testo: ultimo || ((marzo || settembre) && lontano), secondaria: settembre && !ultimo, ultimo };
  });
}

/**
 * Versato e rientrato mese per mese: due linee a scalini (versato continua, rientrato tratteggiata),
 * nessun colore e nessuna area. L'SVG è nascosto ai lettori di schermo: per loro c'è la tabella
 * dei mesi in cui qualcosa è cambiato, dentro «Vedi i dati del grafico». Le etichette degli assi
 * sono HTML, così restano leggibili a ogni larghezza; i valori di oggi stanno nella legenda.
 */
export function Grafico({ serie, t, lingua }: { serie: readonly PuntoGrafico[]; t: TestiArea; lingua: Lingua }) {
  const ultimo = serie.at(-1);
  if (!ultimo) return null;
  const g = t.panoramica.grafico;
  const massimo = Math.max(...serie.map((p) => Math.max(p.versato, p.rientrato)));
  const scala = scalaGrafico(massimo);
  const asse = scala.at(-1) ?? 0;
  const etichette = etichetteMesi(serie);
  return (
    <div className={stili.grafico}>
      <div className={stili.graficoCorpo} aria-hidden="true">
        <div className={stili.asseY}>
          {scala.map((valore) => (
            <span key={valore}>{euro(valore, lingua)}</span>
          ))}
        </div>
        <div className={stili.disegno}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={stili.svg} focusable="false">
            {asse > 0
              ? scala.map((valore) => {
                  const y = 100 - (valore / asse) * 100;
                  return <line key={valore} x1="0" x2="100" y1={y} y2={y} className={valore === 0 ? stili.lineaZero : stili.lineaGriglia} vectorEffect="non-scaling-stroke" />;
                })
              : null}
            {tacche(serie).map((x) => (
              <line key={x} x1={x} x2={x} y1="100" y2="96" className={stili.lineaZero} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={percorsoScalini(serie.map((p) => p.rientrato), asse)} className={stili.lineaRientrato} vectorEffect="non-scaling-stroke" />
            <path d={percorsoScalini(serie.map((p) => p.versato), asse)} className={stili.lineaVersato} vectorEffect="non-scaling-stroke" />
          </svg>
          <div className={stili.asseX}>
            {serie.map((p, i) => {
              const e = etichette[i];
              return (
                <span key={p.mese} className={stili.mese} data-secondaria={e?.secondaria ? "" : undefined} data-ultimo={e?.ultimo ? "" : undefined}>
                  {e?.testo ? <span>{testoMese(p.mese, lingua, true)}</span> : null}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <p className={stili.legendaGrafico} aria-hidden="true">
        <span className={stili.legendaVoce}>
          <span className={stili.segnoVersato} />
          {g.versato} {euro(ultimo.versato, lingua)}
        </span>
        <span className={stili.legendaVoce}>
          <span className={stili.segnoRientrato} />
          {g.rientrato} {euro(ultimo.rientrato, lingua)}
        </span>
      </p>
      <details className={stili.dati}>
        <summary>{g.dati}</summary>
        <table className={stili.tabella}>
          <caption className="solo-lettori">{t.panoramica.graficoDidascalia}</caption>
          <thead>
            <tr>
              <th scope="col">{g.mese}</th>
              <th scope="col" className={stili.num}>
                {g.versato}
              </th>
              <th scope="col" className={stili.num}>
                {g.rientrato}
              </th>
            </tr>
          </thead>
          <tbody>
            {serie
              .filter((p) => p.cambiato)
              .map((p) => (
                <tr key={p.mese}>
                  <th scope="row">{testoMese(p.mese, lingua)}</th>
                  <td className={stili.num}>{euro(p.versato, lingua)}</td>
                  <td className={stili.num}>{euro(p.rientrato, lingua)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

// ─── Movimenti ──────────────────────────────────────────────────────────────────────────────

/**
 * I movimenti come un estratto conto: data, movimento (con l'operazione sotto, in grigio),
 * versato, ricevuto. Ogni importo sta in una sola colonna, al centesimo come la ricevuta.
 * Al telefono la colonna della data sparisce e la data va sopra il movimento.
 */
export function TabellaMovimenti({
  movimenti,
  t,
  lingua,
  didascalia,
  conOperazione = true,
}: {
  movimenti: readonly MovimentoArea[];
  t: TestiArea;
  lingua: Lingua;
  didascalia: string;
  conOperazione?: boolean;
}) {
  const c = t.movimenti.colonne;
  return (
    <table className={stili.tabella}>
      <caption className="solo-lettori">{didascalia}</caption>
      <thead>
        <tr>
          <th scope="col" className={stili.colonnaData}>
            {c.data}
          </th>
          <th scope="col">{c.movimento}</th>
          <th scope="col" className={stili.num}>
            {c.versato}
          </th>
          <th scope="col" className={stili.num}>
            {c.ricevuto}
          </th>
        </tr>
      </thead>
      <tbody>
        {movimenti.map((m) => (
          <tr key={m.id}>
            <td className={stili.colonnaData}>
              <time dateTime={m.data}>{dataBreve(m.data, lingua)}</time>
            </td>
            <th scope="row" className={stili.movimento}>
              <span className={stili.dataTelefono}>{dataBreve(m.data, lingua)}</span>
              <span className={stili.movimentoTipo}>{nomeMovimento(t, m.tipo)}</span>
              {conOperazione ? (
                <span className={stili.movimentoOperazione}>
                  {m.nome} <Codice codice={m.codice} t={t} href={schedaDi(m.operazioneId)} />
                </span>
              ) : null}
            </th>
            <td className={stili.num}>{m.verso === "versato" ? euro(m.importo, lingua, true) : null}</td>
            <td className={stili.num}>{m.verso === "ricevuto" ? euro(m.importo, lingua, true) : null}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─── Documenti ──────────────────────────────────────────────────────────────────────────────

/**
 * Un elenco di documenti, dal più recente: nome, poi in grigio operazione, data, formato e peso;
 * a destra «Scarica» (link firmato a scadenza breve, da /documenti/[id]/apri), che per i lettori
 * di schermo dice anche quale documento.
 */
export function ElencoDocumenti({
  documenti,
  t,
  lingua,
  vuoto,
  operazioni,
}: {
  documenti: readonly DocumentoArea[];
  t: TestiArea;
  lingua: Lingua;
  vuoto: string;
  /** Le operazioni, per scrivere di quale è un documento; senza, non si scrive (nella scheda è già nel titolo). */
  operazioni?: Readonly<Record<string, Pick<OperazioneArea, "nome" | "codice">>>;
}) {
  if (documenti.length === 0) return <p className={stili.vuotoSezione}>{vuoto}</p>;
  return (
    <ul className={stili.documenti}>
      {documenti.map((d) => {
        const operazione = d.operazioneId && operazioni ? operazioni[d.operazioneId] : undefined;
        const meta = [dataBreve(d.data, lingua), formatoFile(t, d.mime, d.nomeFile, d.dimensione)].join(" · ");
        return (
          <li key={d.id} className={stili.documento}>
            <div className={stili.documentoTesto}>
              <span className={stili.documentoNome}>{d.titolo}</span>
              <span className={stili.documentoMeta}>
                {operazione && d.operazioneId ? (
                  <>
                    {operazione.nome} <Codice codice={operazione.codice} t={t} href={schedaDi(d.operazioneId)} />
                    {" · "}
                  </>
                ) : null}
                {meta}
              </span>
            </div>
            {/* Un <a> semplice: un collegamento di Next potrebbe chiedere il file in anticipo. */}
            <a href={`/documenti/${d.id}/apri`} className={stili.scarica}>
              {t.comune.scarica}
              <span className="solo-lettori"> {d.titolo}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Foto ───────────────────────────────────────────────────────────────────────────────────

export interface FotoScheda {
  id: string;
  src: string;
  /** Che cosa si vede: il titolo che abbiamo dato alla foto. */
  alt: string;
}

/**
 * Le foto di una fase, la prima in evidenza; un clic apre la foto intera in un'altra scheda. Un
 * <img> semplice con larghezza e altezza: next/image scrive un attributo style, vietato dalla CSP.
 */
export function FotoFase({ foto, etichetta, nuovaScheda }: { foto: readonly FotoScheda[]; etichetta: string; nuovaScheda: string }) {
  return (
    <ul className={stili.foto} aria-label={etichetta}>
      {foto.map((f, indice) => (
        <li key={f.id} className={stili.fotoVoce} data-prima={indice === 0 ? "" : undefined}>
          <a href={f.src} target="_blank" rel="noopener" className={stili.fotoCollegamento}>
            {/* eslint-disable-next-line @next/next/no-img-element -- next/image scrive un attributo style, vietato dalla CSP */}
            <img src={f.src} alt={f.alt} width={1200} height={800} loading={indice < 2 ? "eager" : "lazy"} decoding="async" className={stili.fotoImmagine} />
            <span className="solo-lettori"> {nuovaScheda}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Il codice breve dell'operazione, accanto al nome. Con href porta alla scheda: il codice è il
 * modo corto di indicare un'operazione, e da ogni elenco si arriva alla sua pagina.
 */
export function Codice({ codice, t, href }: { codice: string; t: TestiArea; href?: string }) {
  const contenuto = (
    <>
      <span className="solo-lettori">{riempi(t.comune.codice, { codice })}</span>
      <span aria-hidden="true">{codice}</span>
    </>
  );
  return href ? (
    <Link href={href} className={stili.codiceLink}>
      {contenuto}
    </Link>
  ) : (
    <span className={stili.codice}>{contenuto}</span>
  );
}

/** L'indirizzo della scheda di un'operazione dell'area. */
export function schedaDi(operazioneId: string): string {
  return `${PERCORSI_AREA.operazioni}/${operazioneId}`;
}
