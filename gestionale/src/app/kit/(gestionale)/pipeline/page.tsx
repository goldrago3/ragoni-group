// PAGINA MODELLO: elenco con filtri, ordinamento, paginazione e prezzi giudicati dai conti.
// Da copiare per gli elenchi dei moduli (pipeline, lotti, movimenti…): cambiano i dati e le colonne.
// I filtri e l'ordinamento stanno nell'indirizzo (GET): la pagina si può salvare e mandare.
import type { Metadata } from "next";
import { formatoEuro, leggiNumero } from "@/lib/formato";
import {
  CampoImporto,
  conParametri,
  DataRelativa,
  EtichettaStato,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  leggiOrdinamento,
  MenuAzioni,
  MenuOrdina,
  Numero,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pulsante,
  Segno,
  Selezione,
  Tabella,
  VoceAzione,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Flash,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { PIPELINE, STATI_PIPELINE, ZONE, type ImmobilePipeline, type StatoPipeline } from "../../dati";
import { soloKit } from "../../guardia";
import stili from "./pipeline.module.css";

export const metadata: Metadata = { title: "Pipeline" };

const PERCORSO = "/kit/pipeline";
const PER_PAGINA = 8;
const CHIAVI_STATI = Object.keys(STATI_PIPELINE) as StatoPipeline[];

const MESSAGGI: Record<string, Flash> = {
  salvato: { tipo: "successo", testo: "Immobile salvato.", dettaglio: "Lo trovi evidenziato nell'elenco." },
};

const eurMq = (immobile: ImmobilePipeline) => immobile.prezzo / immobile.mq;

const COLONNE: Colonna<ImmobilePipeline>[] = [
  {
    chiave: "immobile",
    titolo: "Immobile",
    principale: true,
    larghezza: "larga",
    cella: (immobile) => (
      <>
        <span className={stili.indirizzo}>{immobile.indirizzo}</span>
        <span className={stili.dettagli}>
          {immobile.codice}, {immobile.tipologia.toLowerCase()}, {immobile.mq}&nbsp;m², piano {immobile.piano.toLowerCase()}
        </span>
      </>
    ),
  },
  { chiave: "zona", titolo: "Zona", telefono: "nascondi", cella: (immobile) => immobile.zona },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    larghezza: "stretta",
    cella: (immobile) => <EtichettaStato tono={STATI_PIPELINE[immobile.stato].tono}>{STATI_PIPELINE[immobile.stato].etichetta}</EtichettaStato>,
  },
  {
    chiave: "prezzo",
    titolo: "Prezzo richiesto",
    tipo: "numero",
    ordinabile: true,
    primoVerso: "asc",
    cella: (immobile) => (
      <Importo
        valore={immobile.prezzo}
        decimali={0}
        soglie={immobile.max !== null && immobile.limite !== null ? { obiettivo: immobile.max, limite: immobile.limite, meglio: "basso" } : undefined}
      />
    ),
  },
  { chiave: "max", titolo: "Prezzo max", tipo: "numero", cella: (immobile) => <Importo valore={immobile.max} decimali={0} /> },
  {
    chiave: "eurMq",
    titolo: "€/m²",
    tipo: "numero",
    ordinabile: true,
    primoVerso: "asc",
    telefono: "nascondi",
    cella: (immobile) => <Importo valore={eurMq(immobile)} alMq />,
  },
  {
    chiave: "aggiornato",
    titolo: "Aggiornato",
    ordinabile: true,
    primoVerso: "desc",
    larghezza: "stretta",
    cella: (immobile) => <DataRelativa valore={immobile.aggiornato} mostraData={false} />,
  },
];

type Confronto = (a: ImmobilePipeline, b: ImmobilePipeline) => number;

const perData: Confronto = (a, b) => a.aggiornato.localeCompare(b.aggiornato);

/** Le colonne che si possono ordinare, con il loro confronto (dal più piccolo). */
const CONFRONTI: Record<string, Confronto> = {
  prezzo: (a, b) => a.prezzo - b.prezzo,
  eurMq: (a, b) => eurMq(a) - eurMq(b),
  aggiornato: perData,
};

export default async function PaginaPipeline({ searchParams }: { searchParams: Promise<Parametri> }) {
  soloKit();
  const parametri = await searchParams;

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const testo = parametro(parametri, "q")?.trim() ?? "";
  const zona = parametroTra(parametri, "zona", ZONE);
  const stato = parametroTra(parametri, "stato", CHIAVI_STATI);
  const prezzoFino = leggiNumero(parametro(parametri, "prezzo"));
  const ordinamento = leggiOrdinamento(parametri, {
    percorso: PERCORSO,
    consentite: Object.keys(CONFRONTI),
    predefinito: { chiave: "aggiornato", verso: "desc" },
  });

  const trovati = PIPELINE.filter(
    (immobile) =>
      (!testo || `${immobile.codice} ${immobile.indirizzo}`.toLowerCase().includes(testo.toLowerCase())) &&
      (!zona || immobile.zona === zona) &&
      (!stato || immobile.stato === stato) &&
      (prezzoFino === null || immobile.prezzo <= prezzoFino),
  );
  const confronto = CONFRONTI[ordinamento.chiave] ?? perData;
  const ordinati = [...trovati].sort((a, b) => confronto(a, b) * (ordinamento.verso === "asc" ? 1 : -1));
  const pagina = paginaDa(parametri);
  const visibili = ordinati.slice((pagina - 1) * PER_PAGINA, pagina * PER_PAGINA);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(zona ? [{ etichetta: `Zona: ${zona}`, rimuovi: togli("zona") }] : []),
    ...(stato ? [{ etichetta: `Stato: ${STATI_PIPELINE[stato].etichetta}`, rimuovi: togli("stato") }] : []),
    ...(prezzoFino !== null ? [{ etichetta: `Prezzo fino a ${formatoEuro(prezzoFino, { decimali: 0 })}`, rimuovi: togli("prezzo") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { q: null, zona: null, stato: null, prezzo: null, pagina: null });

  const vivi = PIPELINE.filter((immobile) => immobile.stato !== "scartato" && immobile.stato !== "acquistato");
  const entroMax = vivi.filter((immobile) => immobile.max !== null && immobile.prezzo <= immobile.max);

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Mercato libero", href: PERCORSO }]}
        titolo="Pipeline"
        sottotitolo="Gli immobili del mercato libero che stiamo seguendo, a Cagliari e nell'hinterland."
        azioni={
          <>
            <Pulsante href="/importa" variante="secondario" icona="carica">
              Importa elenco
            </Pulsante>
            <MenuAzioni>
              <VoceAzione href={conParametri(PERCORSO, parametri, { formato: "csv" })} icona="scarica">
                Esporta in CSV
              </VoceAzione>
              <VoceAzione href="/mercato/archivio" icona="documenti">
                Vai all&apos;archivio
              </VoceAzione>
            </MenuAzioni>
          </>
        }
        azionePrincipale={
          <Pulsante href="/kit/modulo" icona="piu">
            Nuovo immobile
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} messaggi={MESSAGGI} />

        <GruppoKpi etichetta="La pipeline in numeri">
          <Kpi etichetta="Immobili seguiti" valore={<Numero valore={vivi.length} />} nota="Esclusi acquistati e scartati" />
          <Kpi
            etichetta="Da visitare"
            valore={<Numero valore={vivi.filter((immobile) => immobile.stato === "da-visitare").length} />}
            nota="Sopralluoghi da fissare"
          />
          <Kpi
            etichetta="Offerte aperte"
            valore={<Numero valore={vivi.filter((immobile) => immobile.stato === "offerta" || immobile.stato === "trattativa").length} />}
            tono="attenzione"
            giudizio="in attesa di risposta"
          />
          <Kpi etichetta="Entro il prezzo max" valore={<Numero valore={entroMax.length} />} tono="positivo" giudizio="reggono i conti" nota={`su ${vivi.length} immobili seguiti`} />
        </GruppoKpi>

        <section aria-labelledby="titolo-elenco" className={stili.elenco}>
          <h2 id="titolo-elenco" className="solo-lettori">
            Elenco degli immobili
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra la pipeline"
            ricerca={{ etichetta: "Cerca per indirizzo o codice", valore: testo, segnaposto: "Indirizzo o codice, es. ML-031" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${trovati.length} ${trovati.length === 1 ? "immobile" : "immobili"}`}
          >
            <Selezione etichetta="Zona" nome="zona" vuota="Tutte le zone" defaultValue={zona ?? ""} opzioni={ZONE.map((nome) => ({ valore: nome, etichetta: nome }))} />
            <Selezione
              etichetta="Stato"
              nome="stato"
              vuota="Tutti gli stati"
              defaultValue={stato ?? ""}
              opzioni={CHIAVI_STATI.map((chiave) => ({ valore: chiave, etichetta: STATI_PIPELINE[chiave].etichetta }))}
            />
            <CampoImporto etichetta="Prezzo fino a" nome="prezzo" defaultValue={parametro(parametri, "prezzo") ?? ""} placeholder="200.000" />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati di recente" },
              { chiave: "prezzo", verso: "asc", etichetta: "Prezzo più basso" },
              { chiave: "prezzo", verso: "desc", etichetta: "Prezzo più alto" },
              { chiave: "eurMq", verso: "asc", etichetta: "€/m² più basso" },
            ]}
          />

          <Tabella
            didascalia={`Pipeline del mercato libero: ${trovati.length} immobili, pagina ${pagina}`}
            colonne={COLONNE}
            righe={visibili}
            chiave={(immobile) => immobile.codice}
            ordinamento={ordinamento}
            collegamento={(immobile) => `/kit/scheda?codice=${immobile.codice}`}
            evidenzia={(immobile) => immobile.codice === parametro(parametri, "evidenzia") && "appena salvato"}
            vuoto={
              <Vuoto
                titolo="Nessun immobile con questi filtri"
                azione={
                  <Pulsante href={senzaFiltri} variante="secondario">
                    Azzera filtri
                  </Pulsante>
                }
              >
                Prova a togliere un filtro o a cercare solo una parte dell&apos;indirizzo.
              </Vuoto>
            }
            nota={
              <p className={stili.legenda}>
                Prezzo richiesto rispetto ai conti: <Segno tono="positivo" /> entro il prezzo max, <Segno tono="attenzione" /> tra il max e il
                limite, <Segno tono="negativo" /> oltre il limite. Senza conti il prezzo resta nero.
              </p>
            }
          />

          <Paginazione pagina={pagina} totale={trovati.length} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["immobile", "immobili"]} />
        </section>
      </div>
    </>
  );
}
