"use client";
// Il modulo del Calcolo ROI, nelle sezioni del foglio (immobile e superfici, acquisto, opere e
// costi per scenario, altri costi, unità finali, durate, cessione del preliminare), con l'anteprima
// dei risultati che si aggiorna mentre si scrive. Il motore dei conti (@/conti) è TypeScript puro
// e gira anche qui, con i parametri in vigore passati dalla pagina; ma è solo un'anteprima: al
// salvataggio il server rilegge il modulo, rifà tutti i conti con i parametri in vigore e salva i
// suoi numeri, mai questi.
//
// I campi sono tutti controllati (lo stato è la fonte dell'anteprima) e l'invio passa da onSubmit
// dentro una transizione: così React non riporta il modulo ai valori iniziali dopo un salvataggio
// con errori. Senza JavaScript il modulo si invia lo stesso all'azione del server.
import { startTransition, useActionState, useDeferredValue, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  calcolaCessionePreliminare,
  calcolaRoi,
  NOMI_ALTRI_COSTI,
  NOMI_REGIMI,
  NOMI_VOCI_SPESA,
  REGIMI_ACQUISTO,
  SCENARI,
  VOCI_ALTRI_COSTI,
  VOCI_SOVRASCRIVIBILI,
  type ParametriCalcoloRoi,
  type RegimeAcquisto,
  type Scenario,
  type VenditaUnita,
} from "@/conti";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  Avviso,
  BarraAzioni,
  Campo,
  CampoImporto,
  CampoNumero,
  Casella,
  EtichettaStato,
  EtichettaStima,
  GrigliaCampi,
  GruppoKpi,
  Importo,
  Interruttore,
  Kpi,
  Numero,
  Percentuale,
  Pulsante,
  Scelta,
  Sezione,
  Selezione,
} from "@/ui";
import { RiepilogoErrori } from "../../mercato/RiepilogoErrori";
import { idCampo } from "../../mercato/tipi";
import { salvaCalcoloAzione } from "../azioni";
import {
  attivaCessione,
  datiDaValori,
  etichettaCampo,
  inputDaDati,
  MASSIMO_RIGHE,
  NOMI_SCENARI,
  NOMI_SUPERFICI,
  nomeCampo,
  rigaUnitaFinale,
  rigaUnitaIniziale,
  SUPERFICI,
  VOCI_SEMPLICI,
  type GruppoVoci,
  type RigaUnitaFinale,
  type RigaUnitaIniziale,
  type TipoRoi,
  type ValoriCessione,
  type ValoriModulo,
  type ValoriVoce,
  type VoceSemplice,
} from "../modulo";
import { contoPerScenari, testoControlli } from "../risultato";
import { NOMI_ESITI, nomeCalcolo, TONI_ESITI } from "../tipi";
import { ContoCessione } from "./ContoCessione";
import { ElencoControlli } from "./ElencoControlli";
import { MatriceScenari } from "./MatriceScenari";
import stili from "../conti.module.css";

export interface ModuloCalcoloProps {
  iniziali: ValoriModulo;
  /** I parametri in vigore: servono solo all'anteprima. */
  parametri: ParametriCalcoloRoi;
  /** I parametri in vigore sono ancora quelli di esempio. */
  parametriEsempio: boolean;
  /** Il numero che avrà la versione salvata, per tipo. */
  prossime: Record<TipoRoi, number>;
  /** Dove porta «Annulla». */
  annulla: string;
}

type Errore = (nome: string) => string | undefined;

const SEZIONI = [
  { id: "sezione-immobile", etichetta: "Immobile" },
  { id: "sezione-acquisto", etichetta: "Acquisto" },
  { id: "sezione-costi", etichetta: "Opere e costi" },
  { id: "sezione-altri-costi", etichetta: "Altri costi" },
  { id: "sezione-unita", etichetta: "Unità finali" },
  { id: "sezione-durate", etichetta: "Durate" },
  { id: "sezione-cessione", etichetta: "Cessione" },
  { id: "sezione-anteprima", etichetta: "Anteprima" },
] as const;

const AIUTI_VOCI: Record<VoceSemplice, string> = {
  notaioOneriAsta: "Mercato libero: il notaio. Asta: gli oneri del decreto e delle cancellazioni.",
  opere: "Dal computo o dai preventivi.",
  imprevisti: "Di solito più alti nello scenario peggiore.",
  tecnicoPratiche: "Progetto, direzione dei lavori, pratiche edilizie e catastali.",
};

const MODI_IMPORTO_OPZIONI = (base: string) => [
  { valore: "importo", etichetta: "In euro" },
  { valore: "percentuale", etichetta: `In percentuale ${base}` },
];

const MODI_DENARO_OPZIONI = [
  { valore: "nessuno", etichetta: "Non lo conto" },
  { valore: "tasso", etichetta: "A tasso annuo" },
  { valore: "importo", etichetta: "Un importo in euro" },
];

function conScenario(voce: ValoriVoce, scenario: Scenario, testo: string): ValoriVoce {
  const nuova: ValoriVoce = { ...voce };
  nuova[scenario] = testo;
  return nuova;
}

/** Una voce di spesa: un campo uguale nei tre scenari, oppure un campo per scenario. */
function CampoVoce({
  gruppo,
  chiave,
  etichetta,
  aiuto,
  voce,
  cambia,
  errore,
}: {
  gruppo: GruppoVoci;
  chiave: string;
  etichetta: string;
  aiuto?: ReactNode;
  voce: ValoriVoce;
  cambia: (voce: ValoriVoce) => void;
  errore: Errore;
}) {
  const base = nomeCampo(gruppo, chiave);
  const nomeTutti = nomeCampo(base, "tutti");
  const nomeDiverse = nomeCampo(base, "diverse");
  const alterna = (evento: ChangeEvent<HTMLInputElement>) => {
    if (evento.target.checked) {
      // Si parte dal valore unico: basta cambiare lo scenario che è diverso.
      const parti = (testo: string) => (testo.trim() === "" ? voce.tutti : testo);
      cambia({ ...voce, diverse: true, peggiore: parti(voce.peggiore), target: parti(voce.target), migliore: parti(voce.migliore) });
    } else {
      cambia({ ...voce, diverse: false, tutti: voce.tutti.trim() === "" ? voce.target : voce.tutti });
    }
  };
  return (
    <div className={stili.voce}>
      {voce.diverse ? (
        <fieldset className={stili.voceScenari}>
          <legend className={stili.voceLegenda}>{etichetta}</legend>
          <div className={stili.voceTre}>
            {SCENARI.map((scenario) => {
              const nome = nomeCampo(base, scenario);
              return (
                <CampoImporto
                  key={scenario}
                  id={idCampo(nome)}
                  nome={nome}
                  etichetta={
                    <>
                      {NOMI_SCENARI[scenario]}
                      <span className="solo-lettori">, {etichetta}</span>
                    </>
                  }
                  value={voce[scenario]}
                  onChange={(evento) => cambia(conScenario(voce, scenario, evento.target.value))}
                  errore={errore(nome)}
                />
              );
            })}
          </div>
          {aiuto ? <p className={stili.nota}>{aiuto}</p> : null}
        </fieldset>
      ) : (
        <CampoImporto
          id={idCampo(nomeTutti)}
          nome={nomeTutti}
          etichetta={etichetta}
          aiuto={aiuto}
          value={voce.tutti}
          onChange={(evento) => cambia({ ...voce, tutti: evento.target.value })}
          errore={errore(nomeTutti)}
          className={stili.voceUguale}
        />
      )}
      <Casella
        id={idCampo(nomeDiverse)}
        nome={nomeDiverse}
        etichetta={
          <>
            Diversa per scenario<span className="solo-lettori">: {etichetta}</span>
          </>
        }
        checked={voce.diverse}
        onChange={alterna}
      />
    </div>
  );
}

export function ModuloCalcolo({ iniziali, parametri, parametriEsempio, prossime, annulla }: ModuloCalcoloProps) {
  const [valori, setValori] = useState<ValoriModulo>(iniziali);
  const [scelto, setScelto] = useState<Scenario>("peggiore");
  const [stato, invia, inAttesa] = useActionState(salvaCalcoloAzione, STATO_VUOTO);
  const errore: Errore = (nome) => stato.errori?.[nome];
  const nomiErrori = useMemo(
    () => Object.fromEntries(Object.keys(stato.errori ?? {}).map((nome) => [nome, etichettaCampo(nome)])),
    [stato.errori],
  );

  // L'anteprima segue i valori con un attimo di ritardo: chi scrive non aspetta i conti.
  const differiti = useDeferredValue(valori);
  const anteprima = useMemo(() => {
    const { dati, nonValidi } = datiDaValori(differiti);
    const { input, cessione, righeUnitaFinali } = inputDaDati(dati);
    const risultato = calcolaRoi(input, parametri);
    const vendutePerRiga = new Map<number, VenditaUnita>();
    righeUnitaFinali.forEach((riga, indice) => {
      const unita = risultato.vendite.unita[indice];
      if (unita) vendutePerRiga.set(riga, unita);
    });
    return {
      risultato,
      gruppi: contoPerScenari(risultato),
      cessioneInput: cessione,
      cessione: cessione ? calcolaCessionePreliminare(cessione) : null,
      vendutePerRiga,
      nonValidi,
    };
  }, [differiti, parametri]);
  const { risultato } = anteprima;
  const soglieRoi = { obiettivo: parametri.calcolo.roiOffertaMax, limite: parametri.calcolo.roiPrezzoLimite, meglio: "alto" as const };

  function alInvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  // ── Aggiornare lo stato ──
  const cambia = <K extends keyof ValoriModulo>(chiave: K, valore: ValoriModulo[K]) => setValori((prima) => ({ ...prima, [chiave]: valore }));
  const cambiaVoce = (gruppo: GruppoVoci, chiave: string, voce: ValoriVoce) =>
    setValori((prima) => ({ ...prima, [gruppo]: { ...prima[gruppo], [chiave]: voce } }) as ValoriModulo);
  const cambiaSuperficie = (superficie: (typeof SUPERFICI)[number], testo: string) =>
    setValori((prima) => ({ ...prima, superfici: { ...prima.superfici, [superficie]: testo } }));
  const cambiaDurata = (scenario: Scenario, testo: string) => setValori((prima) => ({ ...prima, durataMesi: { ...prima.durataMesi, [scenario]: testo } }));
  const cambiaCessione = (parte: Exclude<keyof ValoriCessione, "attiva">, testo: string) =>
    setValori((prima) => ({ ...prima, cessione: { ...prima.cessione, [parte]: testo } }) as ValoriModulo);
  const cambiaFinale = (indice: number, parte: keyof RigaUnitaFinale, testo: string) =>
    setValori((prima) => ({ ...prima, unitaFinali: prima.unitaFinali.map((riga, i) => (i === indice ? { ...riga, [parte]: testo } : riga)) }));
  const cambiaIniziale = (indice: number, parte: keyof RigaUnitaIniziale, testo: string) =>
    setValori((prima) => ({ ...prima, unitaIniziali: prima.unitaIniziali.map((riga, i) => (i === indice ? { ...riga, [parte]: testo } : riga)) }));
  const aggiungiFinale = () =>
    setValori((prima) =>
      prima.unitaFinali.length >= MASSIMO_RIGHE ? prima : { ...prima, unitaFinali: [...prima.unitaFinali, rigaUnitaFinale(prima.unitaFinali.length + 1)] },
    );
  const togliFinale = (indice: number) => setValori((prima) => ({ ...prima, unitaFinali: prima.unitaFinali.filter((_, i) => i !== indice) }));
  const aggiungiIniziale = () =>
    setValori((prima) =>
      prima.unitaIniziali.length >= MASSIMO_RIGHE
        ? prima
        : { ...prima, unitaIniziali: [...prima.unitaIniziali, rigaUnitaIniziale(prima.unitaIniziali.length + 1)] },
    );
  const togliIniziale = (indice: number) => setValori((prima) => ({ ...prima, unitaIniziali: prima.unitaIniziali.filter((_, i) => i !== indice) }));
  const accendiCessione = (accesa: boolean) =>
    setValori((prima) => (accesa ? attivaCessione(prima, parametri.calcolo.tassoDenaroAnnuo) : { ...prima, cessione: { ...prima.cessione, attiva: false } }));

  // Le scelte a pallini (Scelta) non sono controllate: il cambio si legge dall'evento che risale.
  const allaScelta = (evento: FormEvent<HTMLDivElement>) => {
    const scelta = evento.target as HTMLInputElement;
    if (scelta.name === "tipo" && (scelta.value === "preventivo" || scelta.value === "definitivo")) cambia("tipo", scelta.value);
    if (scelta.name === "canale" && (scelta.value === "mercato_libero" || scelta.value === "asta")) cambia("canale", scelta.value);
  };

  const c = valori.cessione;
  const imposteTarget = risultato.scenari.target.dettaglioImposte;
  const offerta = risultato.offertaMax;
  const sovrascritteCompilate = VOCI_SOVRASCRIVIBILI.some((voce) => {
    const v = valori.sovrascritture[voce];
    return v.diverse ? SCENARI.some((scenario) => v[scenario].trim() !== "") : v.tutti.trim() !== "";
  });

  const selettore = (
    <div className={stili.selettoreScenari} role="group" aria-label="Scenario da vedere">
      {SCENARI.map((scenario) => (
        <button key={scenario} type="button" className={stili.bottoneScenario} aria-pressed={scenario === scelto} onClick={() => setScelto(scenario)}>
          {NOMI_SCENARI[scenario]}
        </button>
      ))}
    </div>
  );

  return (
    <form action={invia} onSubmit={alInvio} noValidate className={stili.modulo}>
      <input type="hidden" name="beneId" value={valori.beneId} />
      <input type="hidden" name="immobile" value={valori.immobile} />
      <RiepilogoErrori stato={stato} nomi={nomiErrori} />

      <nav className={stili.indice} aria-label="Sezioni del modulo">
        <ul className={stili.indiceElenco}>
          {SEZIONI.map((sezione) => (
            <li key={sezione.id}>
              <a href={`#${sezione.id}`} className={stili.indiceVoce}>
                {sezione.etichetta}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className={stili.disposizione}>
        <div className={stili.campiModulo}>
          <Sezione id="sezione-immobile" titolo="Immobile e superfici" className={stili.sezioneModulo} descrizione={valori.immobile || undefined}>
            <GrigliaCampi>
              <div onChange={allaScelta}>
                <Scelta
                  legenda="Tipo di calcolo"
                  nome="tipo"
                  valore={valori.tipo}
                  inRiga
                  opzioni={[
                    { valore: "preventivo", etichetta: "Preventivo", descrizione: "Prima dell'offerta, con i prezzi stimati." },
                    { valore: "definitivo", etichetta: "Definitivo", descrizione: "Con i numeri veri: offerta accettata, computo fatto." },
                  ]}
                  errore={errore("tipo")}
                />
              </div>
              <Campo
                id={idCampo("titolo")}
                nome="titolo"
                etichetta="Titolo"
                facoltativo
                aiuto="Per distinguere le versioni, per esempio «Con frazionamento in due»."
                maxLength={120}
                value={valori.titolo}
                onChange={(evento) => cambia("titolo", evento.target.value)}
                errore={errore("titolo")}
                larghezza="meta"
              />
              <Campo
                id={idCampo("link")}
                nome="link"
                tipo="url"
                etichetta="Link dell'annuncio o della procedura"
                facoltativo
                maxLength={600}
                value={valori.link}
                onChange={(evento) => cambia("link", evento.target.value)}
                errore={errore("link")}
                larghezza="meta"
              />
            </GrigliaCampi>

            <h3 className="titolo-3">Unità iniziali</h3>
            <ul className={stili.righe}>
              {valori.unitaIniziali.map((riga, indice) => {
                const numero = indice + 1;
                return (
                  <li key={indice} className={stili.rigaUnita} data-colonne="3">
                    <Campo
                      id={idCampo(nomeCampo("unitaIniziali", indice, "nome"))}
                      nome={nomeCampo("unitaIniziali", indice, "nome")}
                      etichetta={
                        <>
                          Nome<span className="solo-lettori"> dell&apos;unità iniziale {numero}</span>
                        </>
                      }
                      maxLength={80}
                      value={riga.nome}
                      onChange={(evento) => cambiaIniziale(indice, "nome", evento.target.value)}
                      errore={errore(nomeCampo("unitaIniziali", indice, "nome"))}
                    />
                    <CampoNumero
                      id={idCampo(nomeCampo("unitaIniziali", indice, "mq"))}
                      nome={nomeCampo("unitaIniziali", indice, "mq")}
                      etichetta={
                        <>
                          Mq<span className="solo-lettori"> dell&apos;unità iniziale {numero}</span>
                        </>
                      }
                      suffisso="m²"
                      value={riga.mq}
                      onChange={(evento) => cambiaIniziale(indice, "mq", evento.target.value)}
                      errore={errore(nomeCampo("unitaIniziali", indice, "mq"))}
                    />
                    <div className={stili.togli}>
                      <Pulsante
                        variante="filo"
                        icona="chiudi"
                        onClick={() => togliIniziale(indice)}
                        disabled={valori.unitaIniziali.length <= 1}
                        aria-label={`Togli l'unità iniziale ${numero}`}
                      >
                        Togli
                      </Pulsante>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div>
              <Pulsante variante="secondario" icona="piu" onClick={aggiungiIniziale} disabled={valori.unitaIniziali.length >= MASSIMO_RIGHE}>
                Aggiungi un&apos;unità iniziale
              </Pulsante>
            </div>

            <h3 className="titolo-3">Superfici</h3>
            <GrigliaCampi>
              {SUPERFICI.map((superficie) => (
                <CampoNumero
                  key={superficie}
                  id={idCampo(nomeCampo("superfici", superficie))}
                  nome={nomeCampo("superfici", superficie)}
                  etichetta={NOMI_SUPERFICI[superficie]}
                  suffisso="m²"
                  facoltativo={superficie !== "commerciali"}
                  aiuto={superficie === "commerciali" ? "Servono ai valori al mq e al controllo del computo." : undefined}
                  value={valori.superfici[superficie]}
                  onChange={(evento) => cambiaSuperficie(superficie, evento.target.value)}
                  errore={errore(nomeCampo("superfici", superficie))}
                  larghezza="terzo"
                />
              ))}
            </GrigliaCampi>
          </Sezione>

          <Sezione id="sezione-acquisto" titolo="Acquisto" className={stili.sezioneModulo}>
            <GrigliaCampi>
              <div onChange={allaScelta}>
                <Scelta
                  legenda="Canale"
                  nome="canale"
                  valore={valori.canale}
                  inRiga
                  opzioni={[
                    { valore: "mercato_libero", etichetta: "Mercato libero" },
                    { valore: "asta", etichetta: "Asta", descrizione: "Niente provvigione d'acquisto." },
                  ]}
                  errore={errore("canale")}
                />
              </div>
              {valori.canale === "mercato_libero" ? (
                <Casella
                  id={idCampo("vendutoDaPrivatoSenzaAgenzia")}
                  nome="vendutoDaPrivatoSenzaAgenzia"
                  etichetta="Vende un privato, senza agenzia"
                  aiuto="Niente provvigione d'acquisto."
                  checked={valori.vendutoDaPrivatoSenzaAgenzia}
                  onChange={(evento) => cambia("vendutoDaPrivatoSenzaAgenzia", evento.target.checked)}
                />
              ) : null}
              <Selezione
                id={idCampo("regime")}
                nome="regime"
                etichetta="Regime d'acquisto"
                opzioni={REGIMI_ACQUISTO.map((regime) => ({ valore: regime, etichetta: NOMI_REGIMI[regime] }))}
                value={valori.regime}
                onChange={(evento) => {
                  const regime = REGIMI_ACQUISTO.find((r) => r === evento.target.value);
                  if (regime) cambia("regime", regime satisfies RegimeAcquisto);
                }}
                errore={errore("regime")}
                larghezza="meta"
              />
              <CampoImporto
                id={idCampo("prezzoAcquisto")}
                nome="prezzoAcquisto"
                etichetta="Prezzo d'acquisto"
                aiuto="Uguale nei tre scenari. Vuoto: gli scenari non si calcolano, offerta max e prezzo limite sì."
                value={valori.prezzoAcquisto}
                onChange={(evento) => cambia("prezzoAcquisto", evento.target.value)}
                errore={errore("prezzoAcquisto")}
                larghezza="meta"
              />
              <CampoImporto
                id={idCampo("renditaCatastale")}
                nome="renditaCatastale"
                etichetta="Rendita catastale"
                facoltativo
                aiuto="Dalla visura. Vuota: le imposte si stimano sul prezzo."
                value={valori.renditaCatastale}
                onChange={(evento) => cambia("renditaCatastale", evento.target.value)}
                errore={errore("renditaCatastale")}
                larghezza="meta"
              />
            </GrigliaCampi>
            <p className={stili.nota}>
              Imposte d&apos;acquisto: <Importo valore={imposteTarget?.totale ?? null} decimali={0} />
              {imposteTarget?.stimataSulPrezzo ? " (stimate sul prezzo)" : null}. Provvigione d&apos;acquisto:{" "}
              <Importo valore={risultato.scenari.target.voci.provvigioneAcquisto} decimali={0} />. <EtichettaStima />
            </p>
          </Sezione>

          <Sezione
            id="sezione-costi"
            titolo="Opere e costi per scenario"
            className={stili.sezioneModulo}
            descrizione="Una cifra vale per i tre scenari; spunta «Diversa per scenario» per scriverne tre."
          >
            <div className={stili.voci}>
              {VOCI_SEMPLICI.map((voce) => (
                <CampoVoce
                  key={voce}
                  gruppo="voci"
                  chiave={voce}
                  etichetta={NOMI_VOCI_SPESA[voce]}
                  aiuto={
                    voce === "opere" ? (
                      <>
                        {AIUTI_VOCI.opere} Sotto <Importo valore={parametri.calcolo.sogliaLavoriEuroMq} decimali={0} alMq /> di opere e imprevisti il
                        computo va verificato.
                      </>
                    ) : (
                      AIUTI_VOCI[voce]
                    )
                  }
                  voce={valori.voci[voce]}
                  cambia={(nuova) => cambiaVoce("voci", voce, nuova)}
                  errore={errore}
                />
              ))}
            </div>
            <p className={stili.nota}>
              Il motore calcola da sé la provvigione di vendita (<Percentuale frazione={parametri.calcolo.provvigioneVendita} decimali={2} /> del
              ricavo) e gli oneri finanziari (<Percentuale frazione={parametri.calcolo.tassoDenaroAnnuo} decimali={2} /> l&apos;anno sul capitale
              impiegato), dai parametri in vigore.
            </p>
            <details className={stili.apribile} open={sovrascritteCompilate || undefined}>
              <summary className={stili.apribileTitolo}>Imposte, provvigioni e oneri scritti a mano</summary>
              <div className={stili.apribileCorpo}>
                <p className={stili.nota}>
                  Solo se hai il conto vero (del notaio, dell&apos;agenzia, della banca): sostituisce il calcolo in quello scenario e i controlli lo
                  segnalano.
                </p>
                <div className={stili.voci}>
                  {VOCI_SOVRASCRIVIBILI.map((voce) => (
                    <CampoVoce
                      key={voce}
                      gruppo="sovrascritture"
                      chiave={voce}
                      etichetta={NOMI_VOCI_SPESA[voce]}
                      voce={valori.sovrascritture[voce]}
                      cambia={(nuova) => cambiaVoce("sovrascritture", voce, nuova)}
                      errore={errore}
                    />
                  ))}
                </div>
              </div>
            </details>
          </Sezione>

          <Sezione
            id="sezione-altri-costi"
            titolo="Altri costi"
            className={stili.sezioneModulo}
            descrizione="Una voce vuota vale «mancante»: nel totale conta zero, ma i controlli la segnalano. Se una spesa non c'è, scrivi 0."
          >
            <div className={stili.voci}>
              {VOCI_ALTRI_COSTI.map((voce) => (
                <CampoVoce
                  key={voce}
                  gruppo="altriCosti"
                  chiave={voce}
                  etichetta={NOMI_ALTRI_COSTI[voce]}
                  voce={valori.altriCosti[voce]}
                  cambia={(nuova) => cambiaVoce("altriCosti", voce, nuova)}
                  errore={errore}
                />
              ))}
            </div>
          </Sezione>

          <Sezione
            id="sezione-unita"
            titolo="Unità finali e vendite"
            className={stili.sezioneModulo}
            descrizione={
              <>
                Il prezzo atteso è lo scenario target. Peggiore: prezzo × <Numero valore={parametri.vendite.coefficientePeggiore} decimali={3} />,
                arrotondato per difetto a <Importo valore={parametri.vendite.arrotondamentoPeggiore} decimali={0} />. Listino (migliore): prezzo ×{" "}
                <Numero valore={parametri.vendite.coefficienteListino} decimali={3} />, arrotondato per eccesso a{" "}
                <Importo valore={parametri.vendite.arrotondamentoListino} decimali={0} />.
              </>
            }
          >
            <ul className={stili.righe}>
              {valori.unitaFinali.map((riga, indice) => {
                const numero = indice + 1;
                const venduta = anteprima.vendutePerRiga.get(indice);
                return (
                  <li key={indice} className={stili.rigaUnita}>
                    <Campo
                      id={idCampo(nomeCampo("unitaFinali", indice, "nome"))}
                      nome={nomeCampo("unitaFinali", indice, "nome")}
                      etichetta={
                        <>
                          Nome<span className="solo-lettori"> dell&apos;unità finale {numero}</span>
                        </>
                      }
                      maxLength={80}
                      value={riga.nome}
                      onChange={(evento) => cambiaFinale(indice, "nome", evento.target.value)}
                      errore={errore(nomeCampo("unitaFinali", indice, "nome"))}
                    />
                    <CampoNumero
                      id={idCampo(nomeCampo("unitaFinali", indice, "mq"))}
                      nome={nomeCampo("unitaFinali", indice, "mq")}
                      etichetta={
                        <>
                          Mq<span className="solo-lettori"> dell&apos;unità finale {numero}</span>
                        </>
                      }
                      suffisso="m²"
                      value={riga.mq}
                      onChange={(evento) => cambiaFinale(indice, "mq", evento.target.value)}
                      errore={errore(nomeCampo("unitaFinali", indice, "mq"))}
                    />
                    <CampoImporto
                      id={idCampo(nomeCampo("unitaFinali", indice, "prezzo"))}
                      nome={nomeCampo("unitaFinali", indice, "prezzo")}
                      etichetta={
                        <>
                          Prezzo atteso<span className="solo-lettori"> dell&apos;unità finale {numero}</span>
                        </>
                      }
                      value={riga.prezzo}
                      onChange={(evento) => cambiaFinale(indice, "prezzo", evento.target.value)}
                      errore={errore(nomeCampo("unitaFinali", indice, "prezzo"))}
                    />
                    <div className={stili.togli}>
                      <Pulsante
                        variante="filo"
                        icona="chiudi"
                        onClick={() => togliFinale(indice)}
                        disabled={valori.unitaFinali.length <= 1}
                        aria-label={`Togli l'unità finale ${numero}`}
                      >
                        Togli
                      </Pulsante>
                    </div>
                    <p className={stili.calcolate} aria-live="polite">
                      <span>
                        Peggiore <strong>{venduta ? <Importo valore={venduta.peggiore} decimali={0} /> : "—"}</strong>
                      </span>
                      <span>
                        Listino <strong>{venduta ? <Importo valore={venduta.listino} decimali={0} /> : "—"}</strong>
                      </span>
                      <span>
                        Al mq <strong>{venduta ? <Importo valore={venduta.euroMq} decimali={0} alMq /> : "—"}</strong>
                      </span>
                    </p>
                  </li>
                );
              })}
            </ul>
            <div>
              <Pulsante variante="secondario" icona="piu" onClick={aggiungiFinale} disabled={valori.unitaFinali.length >= MASSIMO_RIGHE}>
                Aggiungi un&apos;unità finale
              </Pulsante>
            </div>
            <dl className={stili.totaliVendite} aria-label="Vendita per scenario">
              {SCENARI.map((scenario) => (
                <div key={scenario} className={stili.totaleVendita}>
                  <dt>Vendita {NOMI_SCENARI[scenario].toLowerCase()}</dt>
                  <dd>
                    <Importo valore={risultato.vendite.totali[scenario]} decimali={0} />
                  </dd>
                </div>
              ))}
            </dl>
          </Sezione>

          <Sezione
            id="sezione-durate"
            titolo="Durate"
            className={stili.sezioneModulo}
            descrizione="Mesi dall'acquisto alla vendita, per scenario: servono agli oneri finanziari e al ROE annuo."
          >
            <GrigliaCampi>
              {SCENARI.map((scenario) => (
                <CampoNumero
                  key={scenario}
                  id={idCampo(nomeCampo("durataMesi", scenario))}
                  nome={nomeCampo("durataMesi", scenario)}
                  etichetta={`Durata, scenario ${NOMI_SCENARI[scenario].toLowerCase()}`}
                  suffisso="mesi"
                  value={valori.durataMesi[scenario]}
                  onChange={(evento) => cambiaDurata(scenario, evento.target.value)}
                  errore={errore(nomeCampo("durataMesi", scenario))}
                  larghezza="terzo"
                />
              ))}
            </GrigliaCampi>
          </Sezione>

          <Sezione
            id="sezione-cessione"
            titolo="Cessione del preliminare"
            className={stili.sezioneModulo}
            descrizione="Facoltativa: firmiamo il preliminare versando la caparra, poi cediamo il contratto a chi subentra."
          >
            <Interruttore
              id={idCampo("cessione.attiva")}
              nome="cessione.attiva"
              etichetta="Valuta anche la cessione del preliminare"
              checked={c.attiva}
              onChange={(evento) => accendiCessione(evento.target.checked)}
            />
            {c.attiva ? (
              <>
                <GrigliaCampi>
                  <CampoImporto
                    id={idCampo("cessione.prezzoPreliminare")}
                    nome="cessione.prezzoPreliminare"
                    etichetta="Prezzo del preliminare"
                    aiuto="Parte dal prezzo d'acquisto."
                    value={c.prezzoPreliminare}
                    onChange={(evento) => cambiaCessione("prezzoPreliminare", evento.target.value)}
                    errore={errore("cessione.prezzoPreliminare")}
                    larghezza="meta"
                  />
                  <CampoImporto
                    id={idCampo("cessione.caparra")}
                    nome="cessione.caparra"
                    etichetta="Caparra"
                    value={c.caparra}
                    onChange={(evento) => cambiaCessione("caparra", evento.target.value)}
                    errore={errore("cessione.caparra")}
                    larghezza="meta"
                  />
                  <CampoImporto
                    id={idCampo("cessione.notaioRegistrazione")}
                    nome="cessione.notaioRegistrazione"
                    etichetta="Notaio e registrazione"
                    facoltativo
                    value={c.notaioRegistrazione}
                    onChange={(evento) => cambiaCessione("notaioRegistrazione", evento.target.value)}
                    errore={errore("cessione.notaioRegistrazione")}
                    larghezza="meta"
                  />
                  <CampoImporto
                    id={idCampo("cessione.lavori")}
                    nome="cessione.lavori"
                    etichetta="Lavori prima della cessione"
                    facoltativo
                    value={c.lavori}
                    onChange={(evento) => cambiaCessione("lavori", evento.target.value)}
                    errore={errore("cessione.lavori")}
                    larghezza="meta"
                  />
                  <Selezione
                    id={idCampo("cessione.agenziaTipo")}
                    nome="cessione.agenziaTipo"
                    etichetta="Agenzia al preliminare"
                    opzioni={MODI_IMPORTO_OPZIONI("del prezzo del preliminare")}
                    value={c.agenziaTipo}
                    onChange={(evento) => cambiaCessione("agenziaTipo", evento.target.value === "percentuale" ? "percentuale" : "importo")}
                    larghezza="meta"
                  />
                  <CampoNumero
                    id={idCampo("cessione.agenziaValore")}
                    nome="cessione.agenziaValore"
                    etichetta={c.agenziaTipo === "percentuale" ? "Agenzia, in percentuale" : "Agenzia, in euro"}
                    suffisso={c.agenziaTipo === "percentuale" ? "%" : "€"}
                    facoltativo
                    value={c.agenziaValore}
                    onChange={(evento) => cambiaCessione("agenziaValore", evento.target.value)}
                    errore={errore("cessione.agenziaValore")}
                    larghezza="meta"
                  />
                  <CampoImporto
                    id={idCampo("cessione.valoreCessione")}
                    nome="cessione.valoreCessione"
                    etichetta="Valore della cessione"
                    aiuto="Quanto paga in tutto chi subentra: il resto del prezzo va al venditore, la differenza a noi."
                    value={c.valoreCessione}
                    onChange={(evento) => cambiaCessione("valoreCessione", evento.target.value)}
                    errore={errore("cessione.valoreCessione")}
                    larghezza="meta"
                  />
                  <CampoImporto
                    id={idCampo("cessione.utileMinimo")}
                    nome="cessione.utileMinimo"
                    etichetta="Utile minimo voluto"
                    facoltativo
                    aiuto="Serve al prezzo massimo del preliminare."
                    value={c.utileMinimo}
                    onChange={(evento) => cambiaCessione("utileMinimo", evento.target.value)}
                    errore={errore("cessione.utileMinimo")}
                    larghezza="meta"
                  />
                  <Selezione
                    id={idCampo("cessione.provvigioneTipo")}
                    nome="cessione.provvigioneTipo"
                    etichetta="Provvigione sulla cessione"
                    opzioni={MODI_IMPORTO_OPZIONI("del valore della cessione")}
                    value={c.provvigioneTipo}
                    onChange={(evento) => cambiaCessione("provvigioneTipo", evento.target.value === "percentuale" ? "percentuale" : "importo")}
                    larghezza="meta"
                  />
                  <CampoNumero
                    id={idCampo("cessione.provvigioneValore")}
                    nome="cessione.provvigioneValore"
                    etichetta={c.provvigioneTipo === "percentuale" ? "Provvigione, in percentuale" : "Provvigione, in euro"}
                    suffisso={c.provvigioneTipo === "percentuale" ? "%" : "€"}
                    facoltativo
                    value={c.provvigioneValore}
                    onChange={(evento) => cambiaCessione("provvigioneValore", evento.target.value)}
                    errore={errore("cessione.provvigioneValore")}
                    larghezza="meta"
                  />
                  <Selezione
                    id={idCampo("cessione.denaroTipo")}
                    nome="cessione.denaroTipo"
                    etichetta="Costo del denaro"
                    opzioni={MODI_DENARO_OPZIONI}
                    value={c.denaroTipo}
                    onChange={(evento) => {
                      const modo = evento.target.value;
                      cambiaCessione("denaroTipo", modo === "tasso" || modo === "importo" ? modo : "nessuno");
                    }}
                    larghezza="meta"
                  />
                  {c.denaroTipo === "tasso" ? (
                    <>
                      <CampoNumero
                        id={idCampo("cessione.denaroTasso")}
                        nome="cessione.denaroTasso"
                        etichetta="Tasso annuo"
                        suffisso="%"
                        value={c.denaroTasso}
                        onChange={(evento) => cambiaCessione("denaroTasso", evento.target.value)}
                        errore={errore("cessione.denaroTasso")}
                        larghezza="terzo"
                      />
                      <CampoNumero
                        id={idCampo("cessione.denaroMesi")}
                        nome="cessione.denaroMesi"
                        etichetta="Per quanti mesi"
                        suffisso="mesi"
                        value={c.denaroMesi}
                        onChange={(evento) => cambiaCessione("denaroMesi", evento.target.value)}
                        errore={errore("cessione.denaroMesi")}
                        larghezza="terzo"
                      />
                      <CampoImporto
                        id={idCampo("cessione.denaroEsposizione")}
                        nome="cessione.denaroEsposizione"
                        etichetta="Capitale esposto"
                        facoltativo
                        aiuto="Vuoto: versato al preliminare più lavori."
                        value={c.denaroEsposizione}
                        onChange={(evento) => cambiaCessione("denaroEsposizione", evento.target.value)}
                        errore={errore("cessione.denaroEsposizione")}
                        larghezza="terzo"
                      />
                    </>
                  ) : null}
                  {c.denaroTipo === "importo" ? (
                    <CampoImporto
                      id={idCampo("cessione.denaroImporto")}
                      nome="cessione.denaroImporto"
                      etichetta="Costo del denaro, in euro"
                      value={c.denaroImporto}
                      onChange={(evento) => cambiaCessione("denaroImporto", evento.target.value)}
                      errore={errore("cessione.denaroImporto")}
                      larghezza="meta"
                    />
                  ) : null}
                </GrigliaCampi>
                {anteprima.cessione && anteprima.cessioneInput ? (
                  <ContoCessione input={anteprima.cessioneInput} risultato={anteprima.cessione} />
                ) : null}
              </>
            ) : null}
          </Sezione>
        </div>

        <aside className={stili.laterale} aria-label="Anteprima in breve">
          <p className={stili.lateraleTitolo}>Anteprima</p>
          <div>
            <EtichettaStato tono={TONI_ESITI[risultato.esito]}>{NOMI_ESITI[risultato.esito]}</EtichettaStato>
          </div>
          <dl className={stili.numeriChiave}>
            <div className={stili.numeroChiave}>
              <dt>Offerta max</dt>
              <dd>
                <Importo valore={offerta} decimali={0} />
              </dd>
            </div>
            <div className={stili.numeroChiave}>
              <dt>Prezzo limite</dt>
              <dd>
                <Importo valore={risultato.prezzoLimite} decimali={0} />
              </dd>
            </div>
          </dl>
          <table className={stili.miniTabella}>
            <caption className="solo-lettori">Utile e ROI per scenario</caption>
            <thead>
              <tr>
                <th scope="col" className={stili.miniTesta}>
                  Scenario
                </th>
                <th scope="col" className={stili.miniTesta}>
                  Utile
                </th>
                <th scope="col" className={stili.miniTesta}>
                  ROI
                </th>
              </tr>
            </thead>
            <tbody>
              {SCENARI.map((scenario) => (
                <tr key={scenario}>
                  <th scope="row" className={stili.miniVoce}>
                    {NOMI_SCENARI[scenario]}
                  </th>
                  <td className={stili.miniCella}>
                    <Importo valore={risultato.scenari[scenario].utile} decimali={0} />
                  </td>
                  <td className={stili.miniCella}>
                    <Percentuale frazione={risultato.scenari[scenario].roi} decimali={1} soglie={soglieRoi} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={stili.nota}>
            Controlli: {testoControlli(risultato.controlli)}. <a href="#sezione-anteprima">Vedi tutto</a>
          </p>
          <EtichettaStima />
        </aside>
      </div>

      <Sezione
        id="sezione-anteprima"
        titolo="Anteprima del risultato"
        className={stili.sezioneModulo}
        descrizione="Si aggiorna mentre scrivi. Al salvataggio il server rifà tutti i conti con i parametri in vigore."
      >
        {parametriEsempio ? (
          <Avviso tipo="attenzione" titolo="Parametri di esempio">
            Provvigioni, imposte e soglie sono ancora i valori di esempio: questi numeri non sono veri. I parametri veri li inserisce
            l&apos;amministratore in Impostazioni.
          </Avviso>
        ) : null}
        <GruppoKpi etichetta="Numeri chiave dell'anteprima">
          <Kpi etichetta="Esito" valore={NOMI_ESITI[risultato.esito]} tono={TONI_ESITI[risultato.esito]} giudizio="" nota="Sul ROI dello scenario peggiore." />
          <Kpi
            etichetta="Offerta max"
            valore={<Importo valore={offerta} decimali={0} />}
            nota={
              <>
                Il peggiore fa il <Percentuale frazione={parametri.calcolo.roiOffertaMax} decimali={0} />.
              </>
            }
            stima
          />
          <Kpi
            etichetta="Prezzo limite"
            valore={<Importo valore={risultato.prezzoLimite} decimali={0} />}
            nota={
              <>
                Il peggiore fa il <Percentuale frazione={parametri.calcolo.roiPrezzoLimite} decimali={0} />.
              </>
            }
            stima
          />
          <Kpi
            etichetta="ROI del target"
            valore={<Percentuale frazione={risultato.scenari.target.roi} decimali={2} />}
            nota={
              <>
                ROE annuo <Percentuale frazione={risultato.scenari.target.roeAnnuo} decimali={2} />.
              </>
            }
          />
        </GruppoKpi>
        <MatriceScenari gruppi={anteprima.gruppi} didascalia="Anteprima: voci e risultati per scenario" scelto={scelto} selettore={selettore} soglieRoi={soglieRoi} />
        <h3 className="titolo-3">Controlli</h3>
        <ElencoControlli controlli={risultato.controlli} />
        {anteprima.nonValidi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Alcuni campi non sono numeri">
            Nell&apos;anteprima valgono vuoti: {anteprima.nonValidi.map(etichettaCampo).join("; ")}. Scrivi le cifre all&apos;italiana, per esempio
            185.000 o 1.250,50.
          </Avviso>
        ) : null}
      </Sezione>

      <BarraAzioni
        nota={
          <>
            Anteprima: <strong>{NOMI_ESITI[risultato.esito]}</strong>
            {offerta !== null ? (
              <>
                {" "}
                · offerta max <Importo valore={offerta} decimali={0} />
              </>
            ) : null}
            . Si salva come {nomeCalcolo(valori.tipo, prossime[valori.tipo])}.
          </>
        }
      >
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva il calcolo"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
