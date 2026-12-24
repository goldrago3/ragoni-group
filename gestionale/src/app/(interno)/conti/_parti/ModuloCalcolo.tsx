"use client";
// Il foglio del Calcolo ROI: la schermata dove si lavora al posto del foglio di calcolo.
// Due viste, come i due fogli di ogni operazione: «Acquisto» (il Calcolo ROI definitivo: unità,
// conto economico con le colonne Target e Best, parametri del calcolo) e «Cessione del preliminare»
// (gli stessi numeri più le celle gialle della cessione). Le celle gialle si scrivono, tutto il
// resto lo calcola il motore dei conti (@/conti) mentre si scrive: è TypeScript puro e gira anche
// qui, con i parametri in vigore passati dalla pagina. Resta un ricalcolo per chi scrive: al
// salvataggio il server rilegge il modulo, rifà tutti i conti con i parametri in vigore e salva i
// suoi numeri, mai questi.
//
// Le due viste restano tutte e due nella pagina (quella chiusa è nascosta): così l'invio porta al
// server ogni cella. I campi sono controllati e l'invio passa da onSubmit dentro una transizione:
// React non riporta il modulo ai valori iniziali dopo un salvataggio con errori.
import {
  startTransition,
  useActionState,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import {
  calcolaCessionePreliminare,
  calcolaRoi,
  NOMI_ALTRI_COSTI,
  NOMI_REGIMI,
  NOMI_VOCI_SPESA,
  REGIMI_ACQUISTO,
  VOCI_ALTRI_COSTI,
  type EsitoScenario,
  type ParametriCalcoloRoi,
  type RisultatoScenario,
  type StatoAltriCosti,
  type VenditaUnita,
} from "@/conti";
import { formatoEuroMq, formatoNumero, formatoPercentuale } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  Assente,
  Avviso,
  BarraAzioni,
  Campo,
  classi,
  EtichettaStato,
  EtichettaStima,
  Icona,
  Importo,
  Numero,
  Percentuale,
  Pulsante,
  Segno,
  Sezione,
  type Tono,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaCalcoloAzione } from "../azioni";
import {
  conCampo,
  datiDaValori,
  etichettaCampo,
  inputDaDati,
  MASSIMO_RIGHE,
  NOMI_PARAMETRI,
  NOMI_SUPERFICI,
  nomeCampo,
  ordinaNumero,
  PARAMETRI_MODULO,
  rigaUnitaFinale,
  rigaUnitaIniziale,
  testoCampo,
  testoNumero,
  testoParametro,
  TIPI_ROI,
  UNITA_PARAMETRI,
  type ParametroModulo,
  type TipoRoi,
  type UnitaParametro,
  type ValoriModulo,
  type VoceSemplice,
} from "../modulo";
import { contoCessione, testoControlli } from "../risultato";
import { NOMI_ESITI, nomeCalcolo, SPIEGAZIONI_ESITI, TONI_ESITI } from "../tipi";
import { ElencoControlli } from "./ElencoControlli";
import { MatriceScenari } from "./MatriceScenari";
import stili from "../foglio.module.css";

export type Vista = "acquisto" | "cessione";

export interface ModuloCalcoloProps {
  iniziali: ValoriModulo;
  /** I parametri in vigore: servono al ricalcolo nel browser. */
  parametri: ParametriCalcoloRoi;
  /** I parametri in vigore sono ancora quelli di esempio. */
  parametriEsempio: boolean;
  /** Il numero che avrà la versione salvata, per tipo. */
  prossime: Record<TipoRoi, number>;
  /** Dove porta «Annulla». */
  annulla: string;
  /** La vista aperta all'inizio. */
  vistaIniziale?: Vista;
}

type Scrivi = (nome: string, testo: string) => void;

interface OpzioniCella {
  /** Il valore che vale se la cella resta vuota: si legge in grigio. */
  segnaposto?: string;
  /** «€», «%», «m²»: sta dentro la cella, a destra. */
  unita?: string;
  decimali?: number;
  /** Una cella di testo (il nome di un'unità), non un numero. */
  testo?: boolean;
  massimo?: number;
}

interface CellaGiallaProps extends OpzioniCella {
  nome: string;
  /** Per i lettori di schermo, quando la cella non ha un'etichetta visibile collegata. */
  etichetta?: string;
  valore: string;
  alCambio: Scrivi;
  errore?: string;
}

/** Una cella gialla: qui si scrive. All'uscita il numero si rimette in ordine («150000» → «150.000»). */
function CellaGialla({ nome, etichetta, valore, alCambio, errore, segnaposto, unita, decimali = 2, testo = false, massimo }: CellaGiallaProps) {
  const id = idCampo(nome);
  const idErrore = `${id}-errore`;
  return (
    <span className={stili.cella} data-errore={errore ? "" : undefined} data-unita={unita ? "" : undefined}>
      <input
        id={id}
        name={nome}
        type="text"
        inputMode={testo ? undefined : "decimal"}
        autoComplete="off"
        maxLength={massimo ?? (testo ? 120 : 24)}
        className={stili.campoCella}
        data-testo={testo ? "" : undefined}
        value={valore}
        placeholder={segnaposto}
        aria-label={etichetta}
        aria-invalid={errore ? true : undefined}
        aria-describedby={errore ? idErrore : undefined}
        onChange={(evento) => alCambio(nome, evento.target.value)}
        onBlur={
          testo
            ? undefined
            : (evento) => {
                const ordinato = ordinaNumero(evento.target.value, decimali);
                if (ordinato !== evento.target.value) alCambio(nome, ordinato);
              }
        }
      />
      {unita ? (
        <span className={stili.unitaCella} aria-hidden="true">
          {unita}
        </span>
      ) : null}
      {errore ? (
        <span id={idErrore} className={stili.erroreCella}>
          {errore}
        </span>
      ) : null}
    </span>
  );
}

/** Una tendina dentro una cella gialla: anche questa è una scelta di chi scrive. */
function SceltaGialla({
  nome,
  valore,
  opzioni,
  alCambio,
}: {
  nome: string;
  valore: string;
  opzioni: readonly { valore: string; etichetta: string }[];
  alCambio: Scrivi;
}) {
  return (
    <span className={stili.cella}>
      <select
        id={idCampo(nome)}
        name={nome}
        className={classi(stili.campoCella, stili.sceltaCella)}
        value={valore}
        onChange={(evento) => alCambio(nome, evento.target.value)}
      >
        {opzioni.map((opzione) => (
          <option key={opzione.valore} value={opzione.valore}>
            {opzione.etichetta}
          </option>
        ))}
      </select>
      <Icona nome="giu" dimensione={16} className={stili.frecciaCella} />
    </span>
  );
}

/** Un campo con l'etichetta sopra: la cella dentro prende il nome dall'etichetta. */
function CampoGiallo({
  nome,
  etichetta,
  aiuto,
  doppio,
  children,
}: {
  nome: string;
  etichetta: string;
  aiuto?: ReactNode;
  doppio?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={stili.campo} data-doppio={doppio ? "" : undefined}>
      <label htmlFor={idCampo(nome)} className={stili.etichettaCampo}>
        {etichetta}
      </label>
      {children}
      {aiuto ? <p className={stili.aiutoCampo}>{aiuto}</p> : null}
    </div>
  );
}

const SIMBOLI_UNITA: Record<UnitaParametro, string> = {
  percento: "%",
  euro: "€",
  euroMq: "€/m²",
};

const OPZIONI_REGIME = REGIMI_ACQUISTO.map((regime) => ({
  valore: regime,
  etichetta: NOMI_REGIMI[regime],
}));
const OPZIONI_CANALE = [
  { valore: "mercato_libero", etichetta: "Mercato libero" },
  { valore: "asta", etichetta: "Asta" },
];

const AIUTI_PARAMETRI: Partial<Record<ParametroModulo, string>> = {
  provvigioneAcquisto: "Alle aste vale zero se non la scrivi.",
  accontoOperePercentuale: "La parte di opere, imprevisti e tecnico da pagare prima di vendere.",
  accontoOpereEuro: "Se è maggiore di zero vince sulla percentuale.",
  roiOffertaMax: "Fissa l'offerta max, sul target.",
  roiPrezzoLimite: "Fissa il prezzo limite, sul target.",
  sogliaLavoriEuroMq: "Sotto questa cifra il computo va verificato.",
};

const TONI_ALTRI_COSTI: Record<StatoAltriCosti, Tono> = {
  completo: "positivo",
  voci_vuote: "attenzione",
  solo_forfait: "attenzione",
  dettaglio_vuoto: "negativo",
};

function testoAltriCosti(stato: StatoAltriCosti, vuote: number): string {
  switch (stato) {
    case "completo":
      return "completo";
    case "voci_vuote":
      return vuote === 1 ? "parziale, 1 voce vuota" : `parziale, ${vuote} voci vuote`;
    case "solo_forfait":
      return "parziale, c'è solo il forfait";
    case "dettaglio_vuoto":
      return "manca, il dettaglio è vuoto";
  }
}

function tonoEsito(esito: EsitoScenario | null): Tono {
  return esito === null ? "spento" : TONI_ESITI[esito];
}

function percento(frazione: number): string {
  return formatoPercentuale(frazione, { decimali: 2, minimiDecimali: 0 });
}

export function ModuloCalcolo({ iniziali, parametri, parametriEsempio, prossime, annulla, vistaIniziale = "acquisto" }: ModuloCalcoloProps) {
  const [valori, setValori] = useState<ValoriModulo>(iniziali);
  const [vista, setVista] = useState<Vista>(vistaIniziale);
  /** Dopo un errore di salvataggio i pannelli chiusi si aprono, per arrivare al campo sbagliato. */
  const [tuttoAperto, setTuttoAperto] = useState(false);
  const [stato, invia, inAttesa] = useActionState(salvaCalcoloAzione, STATO_VUOTO);
  const errore = (nome: string) => stato.errori?.[nome];
  const nomiErrori = useMemo(() => Object.fromEntries(Object.keys(stato.errori ?? {}).map((nome) => [nome, etichettaCampo(nome)])), [stato.errori]);

  // Il conto segue i valori con un attimo di ritardo: chi scrive non aspetta i conti.
  const differiti = useDeferredValue(valori);
  const conto = useMemo(() => {
    const { dati, nonValidi } = datiDaValori(differiti);
    const { input, cessione: cessioneInput, righeUnitaFinali } = inputDaDati(dati);
    const risultato = calcolaRoi(input, parametri);
    // La cessione si calcola sempre: senza caparra il motore lascia il blocco vuoto, come il foglio.
    const cessione = calcolaCessionePreliminare(input, cessioneInput ?? { caparra: null }, parametri);
    const vendutePerRiga = new Map<number, VenditaUnita>();
    righeUnitaFinali.forEach((riga, indice) => {
      const unita = risultato.vendite.unita[indice];
      if (unita) vendutePerRiga.set(riga, unita);
    });
    return {
      risultato,
      cessione,
      gruppiCessione: contoCessione(cessione),
      vendutePerRiga,
      nonValidi,
    };
  }, [differiti, parametri]);
  const { risultato, cessione } = conto;
  const target = risultato.scenari.target;
  const migliore = risultato.scenari.migliore;
  const usati = risultato.parametri;
  const soglieRoi = usati
    ? {
        roiOffertaMax: usati.roiOffertaMax,
        roiPrezzoLimite: usati.roiPrezzoLimite,
      }
    : null;

  function alInvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  /** Un collegamento del riepilogo degli errori porta a un campo: prima si apre la vista dove sta. */
  function alRiepilogo(evento: MouseEvent<HTMLDivElement>) {
    const collegamento = (evento.target as HTMLElement).closest("a");
    const ancora = collegamento?.getAttribute("href") ?? "";
    if (!ancora.startsWith("#")) return;
    const nome = ancora.slice(idCampo("").length + 1);
    flushSync(() => {
      setVista(nome.startsWith("cessione.") ? "cessione" : "acquisto");
      setTuttoAperto(true);
    });
  }

  // ── Scrivere nello stato ──
  const scrivi: Scrivi = useCallback((nome, testo) => setValori((prima) => conCampo(prima, nome, testo)), []);
  const aggiungiFinale = () =>
    setValori((prima) =>
      prima.unitaFinali.length >= MASSIMO_RIGHE
        ? prima
        : {
            ...prima,
            unitaFinali: [...prima.unitaFinali, rigaUnitaFinale(prima.unitaFinali.length + 1)],
          },
    );
  const togliFinale = (indice: number) =>
    setValori((prima) => ({
      ...prima,
      unitaFinali: prima.unitaFinali.filter((_, i) => i !== indice),
    }));
  const aggiungiIniziale = () =>
    setValori((prima) =>
      prima.unitaIniziali.length >= MASSIMO_RIGHE
        ? prima
        : {
            ...prima,
            unitaIniziali: [...prima.unitaIniziali, rigaUnitaIniziale(prima.unitaIniziali.length + 1)],
          },
    );
  const togliIniziale = (indice: number) =>
    setValori((prima) => ({
      ...prima,
      unitaIniziali: prima.unitaIniziali.filter((_, i) => i !== indice),
    }));

  const cella = (nome: string, etichetta: string | null, opzioni: OpzioniCella = {}) => (
    <CellaGialla
      nome={nome}
      etichetta={etichetta ?? undefined}
      valore={testoCampo(valori, nome)}
      alCambio={scrivi}
      errore={errore(nome)}
      {...opzioni}
    />
  );

  // ── Le righe del conto ──
  /** Una riga da scrivere: una cella per scenario; il Best vuoto mostra in grigio il valore del Target. */
  const rigaScritta = (etichetta: string, base: string, nota?: ReactNode) => (
    <tr className={stili.riga}>
      <th scope="row" className={stili.voce}>
        {etichetta}
        {nota ? <span className={stili.notaVoce}>{nota}</span> : null}
      </th>
      <td>{cella(nomeCampo(base, "target"), `${etichetta}, target`)}</td>
      <td>
        {cella(nomeCampo(base, "migliore"), `${etichetta}, best`, {
          segnaposto: testoCampo(valori, nomeCampo(base, "target")),
        })}
      </td>
    </tr>
  );
  /** Una riga calcolata: le due cifre, in colonna con quelle scritte. */
  const rigaCalcolata = (
    etichetta: string,
    leggi: (scenario: RisultatoScenario) => ReactNode,
    opzioni: {
      nota?: ReactNode;
      tipo?: "totale" | "risultato";
      stima?: boolean;
    } = {},
  ) => (
    <tr className={stili.riga} data-tipo={opzioni.tipo}>
      <th scope="row" className={stili.voce}>
        {etichetta}
        {opzioni.stima ? <span className={stili.segnoStima}>stima</span> : null}
        {opzioni.nota ? <span className={stili.notaVoce}>{opzioni.nota}</span> : null}
      </th>
      <td className={stili.calcolata}>{leggi(target)}</td>
      <td className={stili.calcolata}>{leggi(migliore)}</td>
    </tr>
  );
  const euro = (valore: number | null) => <Numero valore={valore} decimali={0} />;
  const rendimento = (valore: number | null) => <Percentuale frazione={valore} decimali={2} />;
  const vocePerScenario = (voce: VoceSemplice) => rigaScritta(NOMI_VOCI_SPESA[voce], nomeCampo("voci", voce));

  const imposte = target.dettaglioImposte;
  const notaImposte = imposte
    ? imposte.stimataSulPrezzo
      ? "Manca la rendita: stimate sul prezzo."
      : imposte.tipoBase === "valore_catastale"
        ? `Sul valore catastale${imposte.minimoApplicato ? ", si applica il minimo" : ""}.`
        : "Sul prezzo."
    : undefined;
  const coefficienteBest = parametri.vendite.coefficienteListino;
  const regolaBest =
    Number.isFinite(coefficienteBest) && Number.isFinite(parametri.vendite.arrotondamentoListino)
      ? `il Target più il ${percento(coefficienteBest - 1)}, arrotondato per eccesso ai ${formatoNumero(parametri.vendite.arrotondamentoListino)} euro`
      : "calcolato dal Target";

  const esito = risultato.esito;
  const verifiche = risultato.controlliFoglio;
  const lavoriMq = verifiche.lavori;
  const erroriNascosti = Object.keys(stato.errori ?? {}).length > 0 || tuttoAperto;
  const cessioneTarget = cessione.scenari.target;
  const cessioneBest = cessione.scenari.migliore;
  // La cessione non ha le soglie del ROI: conta se l'utile del target arriva al minimo voluto.
  const esitoCessione: { tono: Tono; testo: string } | null = !cessione.attiva
    ? { tono: "spento", testo: "Manca la caparra" }
    : cessione.utileMinimo !== null && cessione.utileMinimo > 0 && cessioneTarget.utile !== null
      ? cessioneTarget.utile >= cessione.utileMinimo
        ? { tono: "positivo", testo: "Sopra l'utile minimo" }
        : { tono: "negativo", testo: "Sotto l'utile minimo" }
      : null;
  const etichettaEsito =
    vista === "acquisto" ? (
      <EtichettaStato tono={TONI_ESITI[esito]}>{NOMI_ESITI[esito]}</EtichettaStato>
    ) : esitoCessione ? (
      <EtichettaStato tono={esitoCessione.tono}>{esitoCessione.testo}</EtichettaStato>
    ) : null;
  // Il prezzo che vale nel preliminare se le celle restano vuote: quello dell'acquisto.
  const prezzoPreliminare = {
    target: testoNumero(cessione.conto.scenari.target.voci.prezzoAcquisto),
    migliore: testoNumero(cessione.conto.scenari.migliore.voci.prezzoAcquisto),
  };
  const riassuntoParametri = usati
    ? `Provvigioni ${percento(usati.provvigioneAcquisto)} e ${percento(usati.provvigioneVendita)}, denaro ${percento(usati.tassoDenaroAnnuo)}, soglie ${percento(usati.roiOffertaMax)} e ${percento(usati.roiPrezzoLimite)}`
    : "Parametri non validi";

  return (
    <form action={invia} onSubmit={alInvio} noValidate className={stili.modulo}>
      <input type="hidden" name="beneId" value={valori.beneId} />
      <div onClickCapture={alRiepilogo}>
        <RiepilogoErrori stato={stato} nomi={nomiErrori} />
      </div>
      <div className={stili.barraViste}>
        <div className={stili.viste} role="group" aria-label="Foglio da vedere">
          <button type="button" className={stili.vista} aria-pressed={vista === "acquisto"} onClick={() => setVista("acquisto")}>
            Acquisto
          </button>
          <button type="button" className={stili.vista} aria-pressed={vista === "cessione"} onClick={() => setVista("cessione")}>
            Cessione del preliminare
          </button>
        </div>
        <p className={stili.notaViste}>Scrivi nelle celle gialle: il resto si calcola mentre scrivi.</p>
      </div>

      <div className={stili.disposizione}>
        {/* ── Vista «Acquisto»: il foglio del Calcolo ROI ── */}
        <div className={stili.colonna} hidden={vista !== "acquisto"}>
          <Sezione titolo="Immobile">
            <div className={stili.campi}>
              <CampoGiallo nome="regime" etichetta="Regime d'acquisto">
                <SceltaGialla nome="regime" valore={valori.regime} opzioni={OPZIONI_REGIME} alCambio={scrivi} />
              </CampoGiallo>
              <CampoGiallo nome="canale" etichetta="Canale">
                <SceltaGialla nome="canale" valore={valori.canale} opzioni={OPZIONI_CANALE} alCambio={scrivi} />
              </CampoGiallo>
              <CampoGiallo nome="renditaCatastale" etichetta="Rendita catastale">
                {cella("renditaCatastale", null, { unita: "€" })}
              </CampoGiallo>
              <CampoGiallo nome="superfici.commerciali" etichetta={NOMI_SUPERFICI.commerciali}>
                {cella("superfici.commerciali", null, { unita: "m²" })}
              </CampoGiallo>
            </div>
            <details className={stili.apribile} data-interno="" open={erroriNascosti || undefined}>
              <summary className={stili.apribileTitolo}>
                <span className={stili.apribileNome}>Nome, link, altre superfici e unità iniziali</span>
                <Icona nome="giu" dimensione={18} className={stili.apribileFreccia} />
              </summary>
              <div className={stili.apribileCorpo}>
                <div className={stili.campi} data-larghi="">
                  <Campo
                    id={idCampo("immobile")}
                    nome="immobile"
                    etichetta="Immobile"
                    maxLength={320}
                    value={valori.immobile}
                    onChange={(evento) => scrivi("immobile", evento.target.value)}
                    errore={errore("immobile")}
                  />
                  <Campo
                    id={idCampo("titolo")}
                    nome="titolo"
                    etichetta="Titolo della versione"
                    facoltativo
                    aiuto="Per distinguere le versioni, per esempio «Con frazionamento in due»."
                    maxLength={120}
                    value={valori.titolo}
                    onChange={(evento) => scrivi("titolo", evento.target.value)}
                    errore={errore("titolo")}
                  />
                  <Campo
                    id={idCampo("link")}
                    nome="link"
                    tipo="url"
                    etichetta="Link dell'annuncio o della procedura"
                    facoltativo
                    maxLength={600}
                    value={valori.link}
                    onChange={(evento) => scrivi("link", evento.target.value)}
                    errore={errore("link")}
                  />
                </div>
                <div className={stili.campi}>
                  {(["netti", "balconi", "lordi", "giardino"] as const).map((superficie) => (
                    <CampoGiallo key={superficie} nome={nomeCampo("superfici", superficie)} etichetta={NOMI_SUPERFICI[superficie]}>
                      {cella(nomeCampo("superfici", superficie), null, {
                        unita: "m²",
                      })}
                    </CampoGiallo>
                  ))}
                </div>
                <div>
                  <div className={stili.testaUnita} aria-hidden="true">
                    <span>Unità iniziali</span>
                    <span>Mq</span>
                  </div>
                  <ul className={stili.unita}>
                    {valori.unitaIniziali.map((_, indice) => {
                      const numero = indice + 1;
                      const base = nomeCampo("unitaIniziali", indice);
                      return (
                        <li key={indice} className={stili.rigaUnita}>
                          <div className={stili.nomeUnita}>
                            {cella(nomeCampo(base, "nome"), `Nome dell'unità iniziale ${numero}`, { testo: true, massimo: 80 })}
                            <button
                              type="button"
                              className={stili.togli}
                              onClick={() => togliIniziale(indice)}
                              disabled={valori.unitaIniziali.length <= 1}
                              aria-label={`Togli l'unità iniziale ${numero}`}
                            >
                              <Icona nome="chiudi" dimensione={16} />
                            </button>
                          </div>
                          <div>
                            <span className={stili.didascalia} aria-hidden="true">
                              Mq
                            </span>
                            {cella(nomeCampo(base, "mq"), `Mq dell'unità iniziale ${numero}`)}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <div className={stili.sottoElenco}>
                    <Pulsante
                      variante="secondario"
                      dimensione="piccolo"
                      icona="piu"
                      onClick={aggiungiIniziale}
                      disabled={valori.unitaIniziali.length >= MASSIMO_RIGHE}
                    >
                      Aggiungi un&apos;unità iniziale
                    </Pulsante>
                  </div>
                </div>
              </div>
            </details>
          </Sezione>

          <Sezione
            titolo="Vendita"
            descrizione={<>Le unità che si vendono. Target è il prezzo di chiusura realistico; il Best, se non lo scrivi, è {regolaBest}.</>}
          >
            <div className={stili.testaUnita} aria-hidden="true">
              <span>Unità</span>
              <span>Mq</span>
              <span>Target</span>
              <span>Best</span>
            </div>
            <ul className={stili.unita}>
              {valori.unitaFinali.map((_, indice) => {
                const numero = indice + 1;
                const base = nomeCampo("unitaFinali", indice);
                const venduta = conto.vendutePerRiga.get(indice);
                return (
                  <li key={indice} className={stili.rigaUnita}>
                    <div className={stili.nomeUnita}>
                      {cella(nomeCampo(base, "nome"), `Nome dell'unità ${numero}`, { testo: true, massimo: 80 })}
                      <button
                        type="button"
                        className={stili.togli}
                        onClick={() => togliFinale(indice)}
                        disabled={valori.unitaFinali.length <= 1}
                        aria-label={`Togli l'unità ${numero}`}
                      >
                        <Icona nome="chiudi" dimensione={16} />
                      </button>
                    </div>
                    <div>
                      <span className={stili.didascalia} aria-hidden="true">
                        Mq
                      </span>
                      {cella(nomeCampo(base, "mq"), `Mq dell'unità ${numero}`)}
                    </div>
                    <div>
                      <span className={stili.didascalia} aria-hidden="true">
                        Target
                      </span>
                      {cella(nomeCampo(base, "prezzo"), `Prezzo target dell'unità ${numero}`)}
                    </div>
                    <div>
                      <span className={stili.didascalia} aria-hidden="true">
                        Best
                      </span>
                      {cella(nomeCampo(base, "prezzoMigliore"), `Prezzo best dell'unità ${numero}`, {
                        segnaposto: venduta && !venduta.miglioreScrittoAMano ? testoNumero(venduta.migliore, 0) : undefined,
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className={stili.piedeUnita}>
              <span>Vendita totale</span>
              <span>{risultato.vendite.mq > 0 ? <Numero valore={risultato.vendite.mq} decimali={1} unita="m²" /> : <Assente />}</span>
              <span>{euro(risultato.vendite.totali.target)}</span>
              <span>{euro(risultato.vendite.totali.migliore)}</span>
            </div>
            <div className={stili.piedeUnita} data-secondario="">
              <span>Al mq</span>
              <span />
              <span>{formatoEuroMq(risultato.vendite.euroMq.target)}</span>
              <span>{formatoEuroMq(risultato.vendite.euroMq.migliore)}</span>
            </div>
            <div className={stili.sottoElenco}>
              <Pulsante
                variante="secondario"
                dimensione="piccolo"
                icona="piu"
                onClick={aggiungiFinale}
                disabled={valori.unitaFinali.length >= MASSIMO_RIGHE}
              >
                Aggiungi un&apos;unità
              </Pulsante>
            </div>
          </Sezione>

          <Sezione titolo="Conto economico" descrizione="Importi in euro. Il Best lasciato vuoto vale come il Target.">
            <table className={stili.foglio}>
              <caption className="solo-lettori">Conto economico per scenario: le voci in riga, Target e Best in colonna.</caption>
              <colgroup>
                <col />
                <col className={stili.colonnaScenario} />
                <col className={stili.colonnaScenario} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Voce</th>
                  <th scope="col" className={stili.testaScenario}>
                    Target
                  </th>
                  <th scope="col" className={stili.testaScenario}>
                    Best
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className={stili.gruppo}>
                  <th scope="rowgroup" colSpan={3}>
                    Acquisto
                  </th>
                </tr>
                {rigaScritta("Prezzo d'acquisto", "prezzoAcquisto")}
                {rigaScritta("Durata, in mesi", "durataMesi", "Dall'acquisto all'ultima vendita.")}
              </tbody>
              <tbody>
                <tr className={stili.gruppo}>
                  <th scope="rowgroup" colSpan={3}>
                    Spese
                  </th>
                </tr>
                {rigaCalcolata(NOMI_VOCI_SPESA.imposte, (s) => euro(s.voci.imposte), { stima: true, nota: notaImposte })}
                {rigaCalcolata(NOMI_VOCI_SPESA.provvigioneAcquisto, (s) => euro(s.voci.provvigioneAcquisto), {
                  nota: usati ? `${percento(usati.provvigioneAcquisto)} del prezzo.` : undefined,
                })}
                {vocePerScenario("notaioOneriAsta")}
                {vocePerScenario("opere")}
                {vocePerScenario("imprevisti")}
                {vocePerScenario("tecnicoPratiche")}
                {rigaCalcolata(NOMI_VOCI_SPESA.altriCosti, (s) => euro(s.voci.altriCosti), {
                  nota: "La somma del dettaglio qui sotto, uguale nei due scenari.",
                })}
                {VOCI_ALTRI_COSTI.map((voce) => (
                  <tr key={voce} className={stili.riga} data-tipo="dettaglio">
                    <th scope="row" className={stili.voce}>
                      {NOMI_ALTRI_COSTI[voce]}
                    </th>
                    <td colSpan={2}>{cella(nomeCampo("altriCosti", voce), NOMI_ALTRI_COSTI[voce])}</td>
                  </tr>
                ))}
                {rigaCalcolata(NOMI_VOCI_SPESA.provvigioneVendita, (s) => euro(s.voci.provvigioneVendita), {
                  nota: usati ? `${percento(usati.provvigioneVendita)} della vendita.` : undefined,
                })}
                {rigaCalcolata(NOMI_VOCI_SPESA.oneriFinanziari, (s) => euro(s.voci.oneriFinanziari), {
                  nota: usati ? `${percento(usati.tassoDenaroAnnuo)} all'anno sui soldi usciti.` : undefined,
                })}
                {rigaCalcolata("Spese totali", (s) => euro(s.speseTotali), {
                  tipo: "totale",
                })}
              </tbody>
              <tbody>
                <tr className={stili.gruppo}>
                  <th scope="rowgroup" colSpan={3}>
                    Risultato
                  </th>
                </tr>
                {rigaCalcolata("Vendita", (s) => euro(s.vendita))}
                {rigaCalcolata("Utile", (s) => euro(s.utile), {
                  tipo: "risultato",
                })}
                {rigaCalcolata(
                  "ROI",
                  (s) => (
                    <Percentuale frazione={s.roi} decimali={2} tono={s.roi === null ? undefined : tonoEsito(s.esito)} />
                  ),
                  {
                    tipo: "risultato",
                  },
                )}
                {rigaCalcolata("Servono (cash out)", (s) => euro(s.cashOut), {
                  nota: "I soldi da avere pronti.",
                })}
                {rigaCalcolata("ROE sul periodo", (s) => rendimento(s.roePeriodo))}
                {rigaCalcolata("ROE annuo", (s) => rendimento(s.roeAnnuo))}
                {rigaCalcolata("Imposta sull'utile", (s) => euro(s.impostaUtile), { stima: true })}
                {rigaCalcolata("Utile netto", (s) => euro(s.utileNetto), {
                  stima: true,
                })}
                {rigaCalcolata("ROE annuo netto", (s) => rendimento(s.roeNettoAnnuo), { stima: true })}
                {rigaCalcolata("Esito", (s) =>
                  s.esito === null ? <Assente /> : <EtichettaStato tono={TONI_ESITI[s.esito]}>{NOMI_ESITI[s.esito]}</EtichettaStato>,
                )}
              </tbody>
            </table>
            <p className={stili.nota}>
              Le righe segnate «stima» sono conti fiscali: <EtichettaStima />
            </p>
          </Sezione>

          <details className={stili.apribile} open={erroriNascosti || undefined}>
            <summary className={stili.apribileTitolo}>
              <span className={stili.apribileNome}>Parametri di questo calcolo</span>
              {parametriEsempio ? <EtichettaStato tono="attenzione">Predefiniti di esempio</EtichettaStato> : null}
              <span className={stili.apribileRiassunto}>{riassuntoParametri}</span>
              <Icona nome="giu" dimensione={18} className={stili.apribileFreccia} />
            </summary>
            <div className={stili.apribileCorpo}>
              <p className={stili.nota}>
                Ogni caso è a sé: quello che scrivi qui vale solo per questo calcolo. Una cella vuota prende il valore predefinito di Impostazioni,
                che vedi in grigio.
                {parametriEsempio
                  ? " Oggi i predefiniti sono ancora valori di esempio: finché non si mettono quelli veri in Impostazioni, scrivi qui i tuoi."
                  : ""}
              </p>
              <div className={stili.campi} data-larghi="">
                {PARAMETRI_MODULO.map((parametro) => {
                  const nome = nomeCampo("parametri", parametro);
                  return (
                    <CampoGiallo key={parametro} nome={nome} etichetta={NOMI_PARAMETRI[parametro]} aiuto={AIUTI_PARAMETRI[parametro]}>
                      {cella(nome, null, {
                        unita: SIMBOLI_UNITA[UNITA_PARAMETRI[parametro]],
                        decimali: 4,
                        segnaposto: usati ? testoParametro(parametro, usati[parametro]) : undefined,
                      })}
                    </CampoGiallo>
                  );
                })}
              </div>
            </div>
          </details>
        </div>

        {/* ── Vista «Cessione del preliminare» ── */}
        <div className={stili.colonna} hidden={vista !== "cessione"}>
          <Sezione
            titolo="Cessione del preliminare"
            descrizione="Firmiamo il preliminare versando la caparra, facciamo i lavori e cediamo il contratto ai compratori finali. Vendite, costi e parametri sono quelli dell'acquisto: qui si scrivono solo le celle gialle."
          >
            <div className={stili.campi} data-larghi="" data-sopra-conto="">
              <div className={stili.campo} data-doppio="">
                <span className={stili.etichettaCampo} id="etichetta-prezzo-preliminare">
                  Prezzo d&apos;acquisto nel preliminare
                </span>
                <div className={stili.coppiaCampi} role="group" aria-labelledby="etichetta-prezzo-preliminare">
                  <div>
                    <span className={stili.sottoEtichetta} aria-hidden="true">
                      Target
                    </span>
                    {cella("cessione.prezzo.target", "Prezzo d'acquisto nel preliminare, target", {
                      segnaposto: prezzoPreliminare.target,
                      unita: "€",
                    })}
                  </div>
                  <div>
                    <span className={stili.sottoEtichetta} aria-hidden="true">
                      Best
                    </span>
                    {cella("cessione.prezzo.migliore", "Prezzo d'acquisto nel preliminare, best", {
                      segnaposto: prezzoPreliminare.migliore,
                      unita: "€",
                    })}
                  </div>
                </div>
                <p className={stili.aiutoCampo}>Vuoto vuol dire il prezzo dell&apos;acquisto.</p>
              </div>
              <CampoGiallo nome="cessione.caparra" etichetta="Caparra ai venditori" aiuto="Torna alla cessione. Senza caparra il conto resta vuoto.">
                {cella("cessione.caparra", null, { unita: "€" })}
              </CampoGiallo>
              <CampoGiallo nome="cessione.notaioRegistrazione" etichetta="Notaio e registrazione del preliminare">
                {cella("cessione.notaioRegistrazione", null, { unita: "€" })}
              </CampoGiallo>
              <CampoGiallo nome="cessione.utileMinimo" etichetta="Utile minimo voluto" aiuto="Serve al prezzo max del preliminare.">
                {cella("cessione.utileMinimo", null, { unita: "€" })}
              </CampoGiallo>
            </div>
            {cessione.attiva ? null : (
              <Avviso tipo="info" titolo="Scrivi la caparra">
                Il conto della cessione compare quando c&apos;è la caparra, come nel foglio.
              </Avviso>
            )}
            <MatriceScenari
              gruppi={conto.gruppiCessione}
              didascalia="Cessione del preliminare: le voci in riga, Target e Best in colonna."
              soglieRoi={soglieRoi}
            />
            {cessione.controlli.length > 0 ? <ElencoControlli controlli={cessione.controlli} /> : null}
          </Sezione>
        </div>

        {/* ── Il risultato, sempre sotto gli occhi ── */}
        <aside className={stili.risultato} aria-label="Risultato del calcolo">
          <div className={stili.risultatoTesta}>
            <h2 className={stili.risultatoTitolo}>{vista === "acquisto" ? "Se compriamo" : "Se cediamo il preliminare"}</h2>
            {etichettaEsito}
          </div>

          {vista === "acquisto" ? (
            <>
              <div className={stili.primo}>
                <span className={stili.primoEtichetta}>ROI del target</span>
                <span className={stili.primoNumero} data-tono={TONI_ESITI[esito]}>
                  {target.roi === null ? "—" : formatoPercentuale(target.roi, { decimali: 1 })}
                </span>
                <span className={stili.primoSotto}>{SPIEGAZIONI_ESITI[esito]}</span>
              </div>
              <table className={stili.confronto}>
                <caption className="solo-lettori">I numeri chiave nei due scenari</caption>
                <thead>
                  <tr>
                    <td className={stili.confrontoVuota} />
                    <th scope="col">Target</th>
                    <th scope="col">Best</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Utile</th>
                    <td>{euro(target.utile)}</td>
                    <td>{euro(migliore.utile)}</td>
                  </tr>
                  <tr>
                    <th scope="row">ROI</th>
                    <td>{rendimento(target.roi)}</td>
                    <td>{rendimento(migliore.roi)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Servono</th>
                    <td>{euro(target.cashOut)}</td>
                    <td>{euro(migliore.cashOut)}</td>
                  </tr>
                  <tr>
                    <th scope="row">ROE annuo</th>
                    <td>{rendimento(target.roeAnnuo)}</td>
                    <td>{rendimento(migliore.roeAnnuo)}</td>
                  </tr>
                </tbody>
              </table>
              <dl className={stili.soglie}>
                <div className={stili.soglia}>
                  <dt>
                    Offerta max
                    <span className={stili.sogliaNota}>{usati ? `Il target fa il ${percento(usati.roiOffertaMax)}` : "Parametri non validi"}</span>
                  </dt>
                  <dd>
                    <Importo valore={risultato.offertaMax} decimali={0} />
                  </dd>
                </div>
                <div className={stili.soglia}>
                  <dt>
                    Prezzo limite
                    <span className={stili.sogliaNota}>{usati ? `Il target fa il ${percento(usati.roiPrezzoLimite)}` : "Parametri non validi"}</span>
                  </dt>
                  <dd>
                    <Importo valore={risultato.prezzoLimite} decimali={0} />
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <>
              <div className={stili.primo}>
                <span className={stili.primoEtichetta}>Utile della cessione, target</span>
                <span
                  className={stili.primoNumero}
                  data-tono={cessioneTarget.utile === null ? "spento" : cessioneTarget.utile <= 0 ? "negativo" : (esitoCessione?.tono ?? "neutro")}
                >
                  {cessioneTarget.utile === null ? "—" : formatoNumero(cessioneTarget.utile)}
                </span>
                <span className={stili.primoSotto}>
                  {cessione.attiva ? "In euro, tolti lavori, agenzie, notaio e costo del denaro." : "Scrivi la caparra per vedere il conto."}
                </span>
              </div>
              <table className={stili.confronto}>
                <caption className="solo-lettori">La cessione nei due scenari</caption>
                <thead>
                  <tr>
                    <td className={stili.confrontoVuota} />
                    <th scope="col">Target</th>
                    <th scope="col">Best</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Utile</th>
                    <td>{euro(cessioneTarget.utile)}</td>
                    <td>{euro(cessioneBest.utile)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Cassa alla firma</th>
                    <td>{euro(cessioneTarget.cassaAllaFirma)}</td>
                    <td>{euro(cessioneBest.cassaAllaFirma)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Cassa con i lavori</th>
                    <td>{euro(cessioneTarget.cassaTotale)}</td>
                    <td>{euro(cessioneBest.cassaTotale)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Se salta, utile</th>
                    <td>{euro(cessioneTarget.seSalta.utile)}</td>
                    <td>{euro(cessioneBest.seSalta.utile)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Se salta, cassa in più</th>
                    <td>{euro(cessioneTarget.seSalta.cassaInPiu)}</td>
                    <td>{euro(cessioneBest.seSalta.cassaInPiu)}</td>
                  </tr>
                </tbody>
              </table>
              <dl className={stili.soglie}>
                <div className={stili.soglia}>
                  <dt>
                    Prezzo max del preliminare
                    <span className={stili.sogliaNota}>
                      {cessione.utileMinimo !== null && cessione.utileMinimo > 0
                        ? `Per un utile di ${formatoNumero(cessione.utileMinimo)} euro sul target`
                        : "Compare con l'utile minimo"}
                    </span>
                  </dt>
                  <dd>
                    <Importo valore={cessioneTarget.prezzoMaxPreliminare} decimali={0} />
                  </dd>
                </div>
              </dl>
            </>
          )}

          <ul className={stili.verifiche} aria-label="Controlli del foglio">
            <li className={stili.verifica}>
              <Segno tono={TONI_ALTRI_COSTI[verifiche.altriCosti.stato]} />
              <span>
                <span className={stili.verificaNome}>Altri costi:</span> {testoAltriCosti(verifiche.altriCosti.stato, verifiche.altriCosti.vuote)}
              </span>
            </li>
            <li className={stili.verifica}>
              <Segno tono={lavoriMq.sottoSoglia === null ? "spento" : lavoriMq.sottoSoglia ? "attenzione" : "positivo"} />
              <span>
                <span className={stili.verificaNome}>Lavori:</span>{" "}
                {lavoriMq.euroMq === null
                  ? "mancano i mq commerciali"
                  : `${formatoEuroMq(lavoriMq.euroMq)}${
                      lavoriMq.sottoSoglia && lavoriMq.soglia !== null
                        ? `, sotto la soglia di ${formatoEuroMq(lavoriMq.soglia)}: computo da verificare`
                        : ""
                    }`}
              </span>
            </li>
            <li className={stili.verifica}>
              <Segno tono={verifiche.datiObbligatori.inseriti >= verifiche.datiObbligatori.totale ? "positivo" : "negativo"} />
              <span>
                <span className={stili.verificaNome}>Dati obbligatori:</span> {verifiche.datiObbligatori.inseriti} su{" "}
                {verifiche.datiObbligatori.totale}
                {verifiche.datiObbligatori.mancanti.length > 0 ? `. Mancano: ${verifiche.datiObbligatori.mancanti.join(", ")}` : ""}
              </span>
            </li>
            {conto.nonValidi.length > 0 ? (
              <li className={stili.verifica}>
                <Segno tono="negativo" />
                <span>
                  <span className={stili.verificaNome}>Non sono numeri:</span> {conto.nonValidi.map(etichettaCampo).join("; ")}. Finché restano così
                  valgono vuoti.
                </span>
              </li>
            ) : null}
          </ul>

          {risultato.controlli.length > 0 ? (
            <details className={stili.avvisiMotore}>
              <summary>
                <span>Avvisi del conto: {testoControlli(risultato.controlli)}</span>
                <Icona nome="giu" dimensione={16} className={stili.apribileFreccia} />
              </summary>
              <ElencoControlli controlli={risultato.controlli} />
            </details>
          ) : null}
        </aside>
      </div>

      <BarraAzioni
        nota={
          <span className={stili.inBreve}>
            {etichettaEsito}
            {vista === "acquisto" ? (
              <>
                <span className={stili.inBreveVoce}>
                  <span className={stili.inBreveNome}>ROI target</span>
                  <span className={stili.inBreveValore}>{rendimento(target.roi)}</span>
                </span>
                <span className={stili.inBreveVoce} data-secondaria="">
                  <span className={stili.inBreveNome}>Utile</span>
                  <span className={stili.inBreveValore}>
                    <Importo valore={target.utile} decimali={0} />
                  </span>
                </span>
                <span className={stili.inBreveVoce} data-secondaria="">
                  <span className={stili.inBreveNome}>Offerta max</span>
                  <span className={stili.inBreveValore}>
                    <Importo valore={risultato.offertaMax} decimali={0} />
                  </span>
                </span>
              </>
            ) : (
              <>
                <span className={stili.inBreveVoce}>
                  <span className={stili.inBreveNome}>Utile della cessione</span>
                  <span className={stili.inBreveValore}>
                    <Importo valore={cessioneTarget.utile} decimali={0} />
                  </span>
                </span>
                <span className={stili.inBreveVoce} data-secondaria="">
                  <span className={stili.inBreveNome}>Alla firma</span>
                  <span className={stili.inBreveValore}>
                    <Importo valore={cessioneTarget.cassaAllaFirma} decimali={0} />
                  </span>
                </span>
                <span className={stili.inBreveVoce} data-secondaria="">
                  <span className={stili.inBreveNome}>Con i lavori</span>
                  <span className={stili.inBreveValore}>
                    <Importo valore={cessioneTarget.cassaTotale} decimali={0} />
                  </span>
                </span>
              </>
            )}
          </span>
        }
      >
        <label className={stili.salvaCome}>
          <span className={stili.salvaComeNome}>Salva come</span>
          <span className={stili.salvaComeCella}>
            <select
              name="tipo"
              className={stili.salvaComeScelta}
              value={valori.tipo}
              aria-label="Salva come"
              onChange={(evento) => {
                const scelto = TIPI_ROI.find((tipo) => tipo === evento.target.value);
                if (scelto) setValori((prima) => ({ ...prima, tipo: scelto }));
              }}
            >
              {TIPI_ROI.map((tipo) => (
                <option key={tipo} value={tipo}>
                  {nomeCalcolo(tipo, prossime[tipo])}
                </option>
              ))}
            </select>
            <Icona nome="giu" dimensione={16} className={stili.salvaComeFreccia} />
          </span>
        </label>
        <Pulsante href={annulla} variante="secondario" className={stili.soloComputer}>
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva il calcolo"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
