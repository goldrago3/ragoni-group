// Archivio esiti: com'è finita ogni gara che abbiamo seguito. Base, offerta minima, il nostro max
// di allora, che cosa abbiamo fatto, l'esito, l'aggiudicazione, la percentuale sulla base, il
// prezzo al mq, quanto mancava al nostro max e se il nostro max avrebbe vinto. In testa le
// statistiche (statisticheEsitiAste del motore: mediana aggiudicazione su base, aste deserte) e
// le gare passate ancora senza esito, da registrare. Filtri, ordine e pagina nell'indirizzo.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { archivioEsiti, statisticheDegliEsiti, type EsitoRegistrato, type LottoConConti } from "@/server/moduli/aste";
import {
  Assente,
  conParametri,
  Data,
  DataRelativa,
  EtichettaStato,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  leggiOrdinamento,
  MenuOrdina,
  Numero,
  Paginazione,
  paginaDa,
  PARAMETRO_ESITO,
  parametro,
  parametroTra,
  Percentuale,
  Pulsante,
  Sezione,
  Selezione,
  Tabella,
  TESTO_STIMA,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { AvvisoParametri, MinimaConTriage, SchedeAste } from "../_parti/parti";
import {
  anniDegliEsiti,
  ESITI,
  filtraEsiti,
  NOMI_COSA_FATTA,
  NOMI_ESITO,
  NOMI_STATO,
  ordinale,
  ordinaEsiti,
  ORDINI_ESITI,
  paginaValida,
  righeDellaPagina,
  type OrdineEsiti,
} from "../_parti/regole";
import stili from "../aste.module.css";

export const metadata: Metadata = { title: "Archivio esiti" };

const PERCORSO = "/aste/esiti";
const PER_PAGINA = 50;
// «risultato» e non «esito»: ?esito= è il parametro dei messaggi dopo un'azione (PARAMETRO_ESITO).
const FILTRI = ["q", "risultato", "anno"] as const;

/** Aggiudicazione meno nostro max: positivo = mancava, negativo = avanzava. */
function CellaScarto({ esito }: { esito: EsitoRegistrato }) {
  const scarto = esito.analisi.mancavaAlNostroMax;
  if (scarto === null) return <Assente />;
  return (
    <span className={stili.minima}>
      <Importo valore={Math.abs(scarto)} decimali={0} />
      <span className={stili.triageParola}>{scarto > 0 ? "mancavano" : scarto < 0 ? "avanzavano" : "pari"}</span>
    </span>
  );
}

function CellaVittoria({ esito }: { esito: EsitoRegistrato }) {
  const vinto = esito.analisi.nostroMaxAvrebbeVinto;
  if (vinto === null) return <Assente />;
  return <EtichettaStato tono={vinto ? "positivo" : "spento"}>{vinto ? "Sì" : "No"}</EtichettaStato>;
}

function colonne(): Colonna<EsitoRegistrato>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (e) => <NomeImmobile beneId={e.beneId} codice={e.codice} nome={e.nome} collegamento={false} />,
    },
    {
      chiave: "data",
      titolo: "Gara",
      ordinabile: true,
      primoVerso: "desc",
      larghezza: "stretta",
      cella: (e) => (
        <span className={stili.procedura}>
          <Data valore={e.dataAsta} />
          <span className={stili.dettaglio}>{ordinale(e.esperimento)} esperimento</span>
        </span>
      ),
    },
    { chiave: "base", titolo: "Base", tipo: "numero", cella: (e) => <Importo valore={e.prezzoBase} decimali={0} /> },
    { chiave: "minima", titolo: "Offerta minima", tipo: "numero", telefono: "nascondi", cella: (e) => <Importo valore={e.offertaMinima} decimali={0} /> },
    { chiave: "max", titolo: "Nostro max", tipo: "numero", cella: (e) => <Importo valore={e.nostroMax} decimali={0} /> },
    {
      chiave: "fatto",
      titolo: "Che cosa abbiamo fatto",
      etichetta: "Che cosa abbiamo fatto",
      telefono: "nascondi",
      cella: (e) => (
        <span className={stili.procedura}>
          <span>{NOMI_COSA_FATTA[e.cosaAbbiamoFatto]}</span>
          {e.nostraOfferta !== null ? (
            <span className={stili.dettaglio}>
              Nostra offerta <Importo valore={e.nostraOfferta} decimali={0} />
            </span>
          ) : null}
        </span>
      ),
    },
    {
      chiave: "esito",
      titolo: "Esito",
      telefono: "testa",
      cella: (e) => <EtichettaStato tono={NOMI_ESITO[e.esito].tono}>{NOMI_ESITO[e.esito].etichetta}</EtichettaStato>,
    },
    {
      chiave: "aggiudicazione",
      titolo: "Aggiudicazione",
      tipo: "numero",
      cella: (e) => (
        <span className={stili.minima}>
          <Importo valore={e.prezzoAggiudicazione} decimali={0} />
          {e.offerenti !== null ? <span className={stili.triageParola}>{e.offerenti === 1 ? "1 offerente" : `${e.offerenti} offerenti`}</span> : null}
        </span>
      ),
    },
    {
      chiave: "sullabase",
      titolo: "% sulla base",
      etichetta: "% sulla base",
      tipo: "numero",
      ordinabile: true,
      cella: (e) => <Percentuale frazione={e.analisi.percentualeSullaBase} decimali={1} />,
    },
    {
      chiave: "euromq",
      titolo: "€/mq",
      etichetta: "€/mq",
      tipo: "numero",
      ordinabile: true,
      cella: (e) => <Importo valore={e.analisi.euroMq} alMq />,
    },
    { chiave: "scarto", titolo: "Al nostro max", etichetta: "Rispetto al nostro max", tipo: "numero", cella: (e) => <CellaScarto esito={e} /> },
    { chiave: "vittoria", titolo: "Avremmo vinto", etichetta: "Il nostro max avrebbe vinto", cella: (e) => <CellaVittoria esito={e} /> },
    {
      chiave: "note",
      titolo: "Note",
      telefono: "nascondi",
      cella: (e) => (e.note ? <span className={stili.nota}>{e.note}</span> : <Assente />),
    },
  ];
}

function colonneDaRegistrare(): Colonna<LottoConConti>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (l) => <NomeImmobile beneId={l.beneId} codice={l.codice} nome={l.nome} collegamento={false} />,
    },
    { chiave: "esperimento", titolo: "Esperimento", tipo: "numero", cella: (l) => ordinale(l.esperimento) },
    { chiave: "asta", titolo: "Gara", larghezza: "stretta", cella: (l) => <DataRelativa valore={l.dataAsta} /> },
    { chiave: "minima", titolo: "Offerta minima", tipo: "numero", cella: (l) => <MinimaConTriage lotto={l} /> },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (l) => <EtichettaStato tono={NOMI_STATO[l.stato].tono}>{NOMI_STATO[l.stato].etichetta}</EtichettaStato>,
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (l) => (
        <Pulsante href={`/aste/${l.id}/esito`} variante="secondario" dimensione="piccolo">
          Registra l&apos;esito
        </Pulsante>
      ),
    },
  ];
}

export default async function PaginaEsiti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;

  const testo = parametro(parametri, "q")?.slice(0, 200);
  const esito = parametroTra(parametri, "risultato", ESITI);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI_ESITI, predefinito: { chiave: "data", verso: "desc" } });
  const chiaveOrdine: OrdineEsiti = ORDINI_ESITI.find((o) => o === ordinamento.chiave) ?? "data";

  const { esiti, daRegistrare, parametri: conti } = await archivioEsiti(utente, testo);
  const anni = anniDegliEsiti(esiti);
  const anno = parametroTra(parametri, "anno", anni);
  const filtrati = ordinaEsiti(filtraEsiti(esiti, { esito, anno }), chiaveOrdine, ordinamento.verso);
  const pagina = paginaValida(paginaDa(parametri), filtrati.length, PER_PAGINA);
  const righe = righeDellaPagina(filtrati, pagina, PER_PAGINA);
  const statistiche = statisticheDegliEsiti(filtrati);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, [PARAMETRO_ESITO]: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(esito ? [{ etichetta: `Esito: ${NOMI_ESITO[esito].etichetta}`, rimuovi: togli("risultato") }] : []),
    ...(anno ? [{ etichetta: `Anno: ${anno}`, rimuovi: togli("anno") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, [PARAMETRO_ESITO]: null });
  const cosa = filtrati.length === 1 ? "esito" : "esiti";
  const primo = daRegistrare[0];

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Aste", href: "/aste" }]}
        titolo="Archivio esiti"
        sottotitolo="Com'è finita ogni gara che abbiamo seguito, confrontata con il nostro max di allora."
        azionePrincipale={
          primo ? (
            <Pulsante href={daRegistrare.length === 1 ? `/aste/${primo.id}/esito` : "#da-registrare"} icona="aste">
              {daRegistrare.length === 1 ? "Registra l'esito" : `Registra ${daRegistrare.length} esiti`}
            </Pulsante>
          ) : undefined
        }
      >
        <SchedeAste attiva={PERCORSO} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {daRegistrare.length > 0 ? (
          <Sezione
            id="da-registrare"
            titolo="Gare da registrare"
            descrizione="Gare già passate di lotti vivi o in watchlist: registra com'è finita, così il lotto passa all'archivio o all'esperimento dopo."
          >
            <div className={stili.blocco}>
              <AvvisoParametri parametri={conti} />
              <Tabella
                didascalia={`Gare da registrare: ${daRegistrare.length}`}
                colonne={colonneDaRegistrare()}
                righe={daRegistrare}
                chiave={(l) => l.id}
                collegamento={(l) => `/aste/${l.id}/esito`}
              />
            </div>
          </Sezione>
        ) : null}

        <GruppoKpi etichetta="Le statistiche degli esiti">
          <Kpi
            etichetta="Aste tenute"
            valore={<Numero valore={statistiche.totale} />}
            nota={`${statistiche.aggiudicate} aggiudicate, ${statistiche.deserte} deserte`}
          />
          <Kpi
            etichetta="Aggiudicazione su base"
            valore={<Percentuale frazione={statistiche.medianaAggiudicazioneSuBase} decimali={1} />}
            nota="Mediana delle aggiudicate"
          />
          <Kpi
            etichetta="Aste deserte"
            valore={<Percentuale frazione={statistiche.percentualeDeserte} decimali={0} />}
            nota={`${statistiche.deserte} su ${statistiche.totale}`}
            href={conParametri(PERCORSO, {}, { risultato: "deserta" })}
          />
          <Kpi
            etichetta="Avremmo vinto"
            valore={<Numero valore={statistiche.vinteColNostroMax} />}
            nota={`Aggiudicate sotto il nostro max, su ${statistiche.aggiudicate}`}
          />
        </GruppoKpi>

        <section aria-labelledby="titolo-esiti" className={stili.pagina}>
          <h2 id="titolo-esiti" className="solo-lettori">
            Elenco degli esiti
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra l'archivio degli esiti"
            ricerca={{ etichetta: "Cerca per indirizzo, codice o RGE", valore: testo, segnaposto: "Indirizzo, codice (AS-010) o RGE (123/2024)" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${filtrati.length} ${cosa}`}
          >
            <Selezione
              etichetta="Esito"
              nome="risultato"
              vuota="Tutti"
              defaultValue={esito ?? ""}
              opzioni={ESITI.map((e) => ({ valore: e, etichetta: NOMI_ESITO[e].etichetta }))}
            />
            <Selezione etichetta="Anno" nome="anno" vuota="Tutti" defaultValue={anno ?? ""} opzioni={anni.map((a) => ({ valore: a, etichetta: a }))} />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            ancheSulComputer
            opzioni={[
              { chiave: "data", verso: "desc", etichetta: "Gare più recenti" },
              { chiave: "data", verso: "asc", etichetta: "Gare più vecchie" },
              { chiave: "sullabase", verso: "asc", etichetta: "% sulla base più bassa" },
              { chiave: "sullabase", verso: "desc", etichetta: "% sulla base più alta" },
              { chiave: "euromq", verso: "asc", etichetta: "€/mq più basso" },
            ]}
          />

          <Tabella
            didascalia={`Archivio esiti: ${filtrati.length} ${cosa}, pagina ${pagina}`}
            colonne={colonne()}
            righe={righe}
            chiave={(e) => e.id}
            ordinamento={ordinamento}
            collegamento={(e) => `/aste/${e.lottoId}`}
            larga
            vuoto={
              esiti.length === 0 && !testo ? (
                <Vuoto
                  titolo="L'archivio è vuoto"
                  azione={
                    <Pulsante href="/aste" variante="secondario">
                      Apri i lotti vivi
                    </Pulsante>
                  }
                >
                  Dopo ogni gara registra l&apos;esito dalla pagina del lotto: aggiudicazione, aste deserte e rinvii finiscono qui e fanno le statistiche.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessun esito con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo una parte dell&apos;indirizzo.
                </Vuoto>
              )
            }
            nota={
              <>
                <p>
                  Le statistiche contano solo le aste che si sono tenute (aggiudicate e deserte), con i filtri scelti: rinvii e sospensioni restano
                  nell&apos;elenco ma non nei numeri.
                </p>
                <p>
                  «Al nostro max»: quanto mancava al nostro max per arrivare all&apos;aggiudicazione, o quanto avanzava. Il nostro max è quello di allora
                  (max veloce o Calcolo ROI): {TESTO_STIMA.toLowerCase()}.
                </p>
              </>
            }
          />

          <Paginazione pagina={pagina} totale={filtrati.length} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["esito", "esiti"]} />
        </section>
      </div>
    </>
  );
}
