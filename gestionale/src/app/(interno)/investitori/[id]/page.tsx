// La vista di gruppo di una persona: tutte le sue operazioni, una per una, con quello che ha
// versato e ricevuto in ciascuna, e la somma delle sue posizioni. Non è un fondo: nessun paniere,
// nessun rendimento percentuale su più operazioni insieme (quello di ognuna sta nella sua riga).
// Sotto: le bozze da firmare, i prossimi pagamenti, il riepilogo annuale in PDF e i contratti.
// In testa, solo se non torna, la verifica incrociata delle cifre che la persona legge nella sua area.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { numeriPanoramica } from "@/app/area/_parti/calcoli";
import { adesso, dataIso, formatoData } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { vistaDiGruppo, type PosizioneConConti } from "@/server/moduli/investitori";
import {
  Assente,
  conParametri,
  Data,
  EtichettaStima,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Pulsante,
  Riquadro,
  Sezione,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SezioneDocumenti } from "../../_parti/documenti/SezioneDocumenti";
import { ComandiFlusso, EtichettaFlusso, EtichettaPosizione, NomeOperazione, RendimentoCella } from "../parti";
import { VerificaArea } from "../VerificaArea";
import {
  anniDelRiepilogo,
  categorieDaMostrare,
  dettaglioFormula,
  NOMI_FORMULE,
  NOMI_TIPI_FLUSSO,
  prossimiFlussi,
  prossimoFlusso,
  type Flusso,
  type Posizione,
} from "../valori";
import stili from "../investitori.module.css";

export const metadata: Metadata = { title: "Soci e investitori" };

function somma(a: number, b: number): number {
  return Math.round((a + b) * 100) / 100;
}

function Formula({ posizione }: { posizione: Posizione }) {
  return (
    <span className={stili.formula}>
      {NOMI_FORMULE[posizione.formula]}
      <span className={stili.dettagli}>{dettaglioFormula(posizione)}</span>
    </span>
  );
}

const COLONNE_FIRMATE: Colonna<PosizioneConConti>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    principale: true,
    cella: ({ posizione: p }) => <NomeOperazione id={p.operazioneId} codice={p.operazioneCodice} nome={p.operazioneNome} />,
  },
  { chiave: "formula", titolo: "Formula", cella: ({ posizione: p }) => <Formula posizione={p} /> },
  { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: ({ posizione: p }) => <EtichettaPosizione stato={p.stato} /> },
  { chiave: "versato", titolo: "Versato", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.versato} decimali={0} /> },
  { chiave: "restituito", titolo: "Rimborsato", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.restituito} decimali={0} /> },
  {
    chiave: "guadagno",
    titolo: "Interessi e utile",
    tipo: "numero",
    cella: ({ rendiconto: r }) => <Importo valore={r.guadagnoRealizzato} decimali={0} />,
  },
  { chiave: "inCorso", titolo: "In corso", tipo: "numero", cella: ({ rendiconto: r }) => <Importo valore={r.capitaleInCorso} decimali={0} /> },
  {
    chiave: "prossimo",
    titolo: "Prossimo movimento",
    telefono: "nascondi",
    cella: ({ flussi }) => {
      const flusso = prossimoFlusso(flussi);
      return flusso ? (
        <span className={stili.flusso}>
          <Data valore={flusso.dataPrevista} />
          <span className={stili.dettagli}>
            {NOMI_TIPI_FLUSSO[flusso.tipo]} · <Importo valore={flusso.importoPrevisto} decimali={0} />
          </span>
        </span>
      ) : (
        <Assente />
      );
    },
  },
  { chiave: "rendimento", titolo: "Rendimento", cella: (p) => <RendimentoCella posizione={p} /> },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: ({ posizione: p }) => (
      <Pulsante href={`/investitori/posizioni/${p.id}`} variante="secondario" dimensione="piccolo">
        Apri<span className="solo-lettori"> la posizione in {p.operazioneCodice}</span>
      </Pulsante>
    ),
  },
];

const COLONNE_BOZZE: Colonna<PosizioneConConti>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    principale: true,
    cella: ({ posizione: p }) => <NomeOperazione id={p.operazioneId} codice={p.operazioneCodice} nome={p.operazioneNome} />,
  },
  { chiave: "formula", titolo: "Formula", cella: ({ posizione: p }) => <Formula posizione={p} /> },
  { chiave: "capitale", titolo: "Capitale", tipo: "numero", cella: ({ posizione: p }) => <Importo valore={p.capitale} decimali={0} /> },
  {
    chiave: "azioni",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: ({ posizione: p }) => (
      <span className={stili.comandiRiga}>
        <Pulsante href={`/investitori/posizioni/${p.id}/firma`} dimensione="piccolo">
          Firma<span className="solo-lettori"> la posizione in {p.operazioneCodice}</span>
        </Pulsante>
        <Pulsante href={`/investitori/posizioni/${p.id}`} variante="filo" dimensione="piccolo">
          Apri<span className="solo-lettori"> la bozza in {p.operazioneCodice}</span>
        </Pulsante>
      </span>
    ),
  },
];

type Prossimo = { flusso: Flusso; posizione: Posizione };

function colonneProssimi(oggi: string, torna: string): Colonna<Prossimo>[] {
  return [
    {
      chiave: "quando",
      titolo: "Quando",
      principale: true,
      cella: ({ flusso }) => (
        <span className={stili.flusso}>
          <Data valore={flusso.dataPrevista} />
          <span className={stili.dettagli}>{NOMI_TIPI_FLUSSO[flusso.tipo]}</span>
        </span>
      ),
    },
    {
      chiave: "operazione",
      titolo: "Operazione",
      cella: ({ posizione: p }) => <NomeOperazione id={p.operazioneId} codice={p.operazioneCodice} nome={p.operazioneNome} />,
    },
    { chiave: "importo", titolo: "Importo previsto", tipo: "numero", cella: ({ flusso }) => <Importo valore={flusso.importoPrevisto} decimali={0} /> },
    { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: ({ flusso }) => <EtichettaFlusso flusso={flusso} oggi={oggi} /> },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: ({ flusso, posizione: p }) => (
        <ComandiFlusso
          flusso={flusso}
          firmata={p.stato !== "bozza"}
          torna={torna}
          descrizione={`${NOMI_TIPI_FLUSSO[flusso.tipo].toLowerCase()} del ${formatoData(flusso.dataPrevista)} in ${p.operazioneCodice}`}
        />
      ),
    },
  ];
}

export default async function PaginaPersona({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const vista = await vistaDiGruppo(utente, id);
  if (!vista) notFound(); // non esiste, o chi chiede non la può vedere: per l'utente è uguale
  const { persona, firmate, bozze, totali } = vista;
  const oggi = dataIso(adesso());
  const percorso = `/investitori/${persona.id}`;

  const anni = anniDelRiepilogo(
    firmate.flatMap((p) => p.flussi),
    oggi,
  );
  const annoScorso = Number(oggi.slice(0, 4)) - 1;
  const annoProposto = anni.includes(annoScorso) ? annoScorso : (anni[0] ?? annoScorso);
  const prossimi = prossimiFlussi(firmate, 8);
  const descrizione = [
    categorieDaMostrare(persona.categorie),
    persona.haAccesso ? "ha l'accesso all'area riservata" : "senza accesso all'area riservata",
    persona.archiviato ? "archiviata in rubrica" : null,
  ]
    .filter((parte): parte is string => Boolean(parte))
    .join(" · ");
  const nuova = conParametri("/investitori/posizioni/nuova", {}, { contatto: persona.id });

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Soci e investitori", href: "/investitori" }]}
        titolo={persona.nome}
        sottotitolo={descrizione}
        azioni={
          <>
            <Pulsante href={`/rubrica/${persona.id}`} variante="secondario" icona="utente">
              Scheda in rubrica
            </Pulsante>
            <Pulsante href={conParametri("/investitori/calendario", {}, { contatto: persona.id, stato: "tutti" })} variante="secondario" icona="calendario">
              Calendario
            </Pulsante>
          </>
        }
        azionePrincipale={
          <Pulsante href={nuova} icona="piu">
            Nuova posizione
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <VerificaArea numeri={numeriPanoramica(firmate)} />

        <Sezione
          titolo="Le sue operazioni"
          descrizione="Ogni riga è una posizione in una sola operazione. I totali sono la somma delle sue posizioni, operazione per operazione: non è un fondo comune."
        >
          <GruppoKpi etichetta="Somma delle sue posizioni firmate">
            <Kpi etichetta="Versato" valore={<Importo valore={totali.versato} decimali={0} />} nota="Capitale messo nelle operazioni" />
            <Kpi etichetta="Rimborsato" valore={<Importo valore={totali.restituito} decimali={0} />} nota="Capitale già tornato" />
            <Kpi
              etichetta="Interessi e utile ricevuti"
              valore={<Importo valore={somma(totali.interessi, totali.utile)} decimali={0} />}
              nota="Importi lordi, già pagati"
            />
            <Kpi
              etichetta="Capitale in corso"
              valore={<Importo valore={totali.capitaleInCorso} decimali={0} />}
              nota={`${totali.aperte === 1 ? "1 posizione aperta" : `${totali.aperte} posizioni aperte`}, ${totali.concluse === 1 ? "1 conclusa" : `${totali.concluse} concluse`}`}
            />
          </GruppoKpi>

          <Tabella
            larga
            didascalia={`Le posizioni firmate di ${persona.nome}`}
            colonne={COLONNE_FIRMATE}
            righe={firmate}
            chiave={(p) => p.posizione.id}
            totali={{
              versato: <Importo valore={totali.versato} decimali={0} />,
              restituito: <Importo valore={totali.restituito} decimali={0} />,
              guadagno: <Importo valore={somma(totali.interessi, totali.utile)} decimali={0} />,
              inCorso: <Importo valore={totali.capitaleInCorso} decimali={0} />,
            }}
            etichettaTotali="Somma delle sue posizioni"
            vuoto={
              <Vuoto
                titolo={bozze.length > 0 ? "Nessuna posizione firmata, per ora" : "Nessuna posizione"}
                azione={
                  <Pulsante href={nuova} icona="piu">
                    Nuova posizione
                  </Pulsante>
                }
              >
                {bozze.length > 0
                  ? "Le bozze sono qui sotto: dopo la firma compaiono qui e nella sua area."
                  : "Una posizione è il suo capitale in una nostra operazione: prestito, quota dell'utile o operazione per suo conto."}
              </Vuoto>
            }
            nota={
              <div className={stili.legenda}>
                <p>
                  Importi dai movimenti registrati. Rendimento: realizzato a posizione conclusa; prima, quello del contratto (prestito) o la
                  stima in vigore nei due scenari, peggiore e target. È sempre di una sola posizione.
                </p>
                <p>
                  <EtichettaStima /> Interessi e utile sono lordi: le imposte dipendono dalla situazione della persona e non si calcolano qui.
                </p>
              </div>
            }
          />
        </Sezione>

        {firmate.length > 0 ? (
          <Riquadro titolo="Quello che è previsto" variante="carta">
            <dl className={stili.scenari}>
              <div className={stili.scenario}>
                <dt>Da ricevere secondo il calendario</dt>
                <dd>
                  <Importo valore={totali.daRicevere} decimali={0} />
                </dd>
              </div>
              <div className={stili.scenario}>
                <dt>Risultato stimato delle posizioni aperte</dt>
                <dd>
                  {totali.risultatoPrevisto ? (
                    <>
                      <Importo valore={totali.risultatoPrevisto.peggiore} decimali={0} /> peggiore ·{" "}
                      <Importo valore={totali.risultatoPrevisto.target} decimali={0} /> target
                    </>
                  ) : (
                    <Assente />
                  )}
                </dd>
              </div>
            </dl>
            <p className={stili.legenda}>
              Rimborsi, interessi e utile già messi in calendario e non ancora pagati; il risultato stimato è la somma, posizione per
              posizione, di interessi ancora da ricevere e utile delle stime in vigore. Sono stime, non promesse di rendimento.
            </p>
          </Riquadro>
        ) : null}

        {bozze.length > 0 ? (
          <Sezione titolo="Bozze da firmare" descrizione="La persona non le vede: compaiono nella sua area solo dopo la firma, con le stime all'avvio.">
            <Tabella didascalia={`Le bozze di ${persona.nome}`} colonne={COLONNE_BOZZE} righe={bozze} chiave={(p) => p.posizione.id} />
          </Sezione>
        ) : null}

        {firmate.length > 0 ? (
          <Sezione
            titolo="Prossimi movimenti"
            descrizione="Versamenti, rimborsi, interessi e utile ancora da fare, dal più vicino."
            azioni={
              <Pulsante href={conParametri("/investitori/calendario", {}, { contatto: persona.id })} variante="filo" icona="calendario">
                Tutto il calendario
              </Pulsante>
            }
          >
            <Tabella
              larga
              didascalia={`Prossimi movimenti di ${persona.nome}`}
              colonne={colonneProssimi(oggi, percorso)}
              righe={prossimi}
              chiave={(r) => r.flusso.id}
              vuoto={
                <Vuoto titolo="Niente in calendario" compatto>
                  Nessun movimento da fare: i flussi si aggiungono dalla scheda di ogni posizione.
                </Vuoto>
              }
            />
          </Sezione>
        ) : null}

        <Sezione
          titolo="Riepilogo annuale in PDF"
          descrizione="Per ogni sua operazione: versato e ricevuto nell'anno e capitale ancora investito a fine anno, con la somma delle sue posizioni."
        >
          <form method="get" action={`${percorso}/riepilogo`} className={stili.scarica}>
            <Selezione
              etichetta="Anno"
              nome="anno"
              defaultValue={String(annoProposto)}
              opzioni={anni.map((anno) => ({ valore: String(anno), etichetta: anno === annoScorso + 1 ? `${anno}, in corso` : String(anno) }))}
            />
            <Selezione
              etichetta="Lingua"
              nome="lingua"
              defaultValue={persona.lingua ?? "it"}
              opzioni={[
                { valore: "it", etichetta: "Italiano" },
                { valore: "en", etichetta: "English" },
              ]}
            />
            <Pulsante type="submit" variante="secondario" icona="scarica">
              Scarica il PDF
            </Pulsante>
          </form>
          <p className={stili.legenda}>
            <EtichettaStima /> Documento informativo, non una certificazione fiscale: importi lordi dai movimenti registrati, imposte non
            calcolate. L&apos;anno in corso è provvisorio.
          </p>
        </Sezione>

        <SezioneDocumenti
          utente={utente}
          legame={{ contattoId: persona.id }}
          percorso={percorso}
          titolo="Contratti e documenti"
          tipoPredefinito="contratto"
        />
        {/* Senza caselle di visibilità: un documento legato solo alla persona lo vedono solo gli
            interni (la policy dell'investitore chiede l'operazione), e la casella prometterebbe il contrario. */}
        <p className={stili.legenda}>Questi documenti restano interni: non compaiono nell&apos;area investitori.</p>

      </div>
    </>
  );
}
