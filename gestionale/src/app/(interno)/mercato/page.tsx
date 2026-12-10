// La Pipeline del mercato libero: gli immobili che stiamo seguendo, con le 16 colonne del foglio
// di lavoro (immobile, link, contatto, metri, prezzi, struttura, stato, motivo, prossima mossa,
// quando, note, occupazione, categoria). Filtri, ordinamento e pagina sono nell'indirizzo (GET):
// la vista si salva e si manda. ?contatto=ID (dalla scheda della rubrica) tiene gli annunci di cui
// quella persona è il contatto. Le righe in valutazione o con la prossima mossa scaduta o entro
// 7 giorni sono in evidenza; il prezzo richiesto è giudicato contro offerta max e prezzo limite.
import type { Metadata } from "next";
import { adesso, dataIso } from "@/lib/formato";
import { eId } from "@/app/(interno)/rubrica/valori";
import { comeUtente, richiediInterno } from "@/server/contesto";
import { elencoPipeline, opzioniPipeline, riepilogoPipeline, type RigaPipeline } from "@/server/moduli/mercato";
import { nomeContatto } from "@/server/moduli/rubrica";
import { gruppiDiEsempio } from "@/server/parametri";
import {
  Assente,
  Casella,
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
  parametro,
  parametroTra,
  Pulsante,
  Segno,
  Selezione,
  Superficie,
  Tabella,
  TESTO_STIMA,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../_parti/NomeImmobile";
import { ContattoCella, MenuAnnuncio, SchedeMercato } from "./parti";
import {
  CATEGORIE,
  collegamentoEsterno,
  giudizioPrezzo,
  motivoEvidenza,
  nomeDi,
  NOMI_CATEGORIE,
  NOMI_MOTIVI,
  NOMI_OCCUPAZIONI,
  NOMI_STATI,
  NOMI_STRUTTURE,
  OCCUPAZIONI,
  ORDINI,
  sitoDi,
  STATI,
  STRUTTURE,
  TONI_STATI,
  type Ordine,
} from "./valori";
import stili from "./mercato.module.css";

export const metadata: Metadata = { title: "Pipeline" };

const PERCORSO = "/mercato";
const PER_PAGINA = 50;
const FILTRI = ["q", "stato", "struttura", "categoria", "occupazione", "comune", "zona", "evidenza", "contatto"] as const;

function colonne(oggi: string, torna: string, conMotivo: boolean): Colonna<RigaPipeline>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (r) => <NomeImmobile beneId={r.beneId} codice={r.codice} nome={r.nome} collegamento={false} />,
    },
    {
      chiave: "link",
      titolo: "Link annuncio",
      larghezza: "stretta",
      cella: (r) => {
        const link = collegamentoEsterno(r.link);
        return link ? (
          <a href={link} target="_blank" rel="noopener noreferrer">
            {sitoDi(link)}
            <span className="solo-lettori"> (si apre in un&apos;altra finestra)</span>
          </a>
        ) : (
          <Assente />
        );
      },
    },
    { chiave: "contatto", titolo: "Contatto", cella: (r) => <ContattoCella contatto={r.contatto} /> },
    { chiave: "mq", titolo: "MQ", tipo: "numero", cella: (r) => <Superficie mq={r.mq} /> },
    {
      chiave: "prezzo",
      titolo: "Prezzo richiesto",
      tipo: "numero",
      ordinabile: true,
      primoVerso: "asc",
      cella: (r) => {
        const giudizio = giudizioPrezzo(r.prezzo, r.offertaMax, r.prezzoLimite);
        return <Importo valore={r.prezzo} decimali={0} tono={giudizio.tono} descrizione={giudizio.parola ?? undefined} />;
      },
    },
    { chiave: "max", titolo: "Offerta max", tipo: "numero", cella: (r) => <Importo valore={r.offertaMax} decimali={0} /> },
    { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", cella: (r) => <Importo valore={r.prezzoLimite} decimali={0} /> },
    { chiave: "struttura", titolo: "Struttura", telefono: "nascondi", cella: (r) => NOMI_STRUTTURE[r.struttura] },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      larghezza: "stretta",
      cella: (r) => <EtichettaStato tono={TONI_STATI[r.stato]}>{NOMI_STATI[r.stato]}</EtichettaStato>,
    },
    {
      chiave: "motivo",
      titolo: "Motivo",
      telefono: conMotivo ? "mostra" : "nascondi",
      cella: (r) => nomeDi(NOMI_MOTIVI, r.motivo) ?? <Assente />,
    },
    {
      chiave: "prossima",
      titolo: "Prossima mossa",
      cella: (r) => (r.prossimaMossa ? <span className={stili.prossima}>{r.prossimaMossa}</span> : <Assente />),
    },
    {
      chiave: "quando",
      titolo: "Quando",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (r) =>
        r.stato === "archiviato" ? <Data valore={r.quando} /> : <DataRelativa valore={r.quando} tipo="scadenza" oggi={oggi} />,
    },
    {
      chiave: "noteMie",
      titolo: "Note mie",
      cella: (r) => (r.noteMie ? <span className={stili.nota}>{r.noteMie}</span> : <Assente />),
    },
    {
      chiave: "noteAi",
      titolo: "Note AI",
      telefono: "nascondi",
      cella: (r) =>
        r.notaAi ? (
          <span className={stili.notaAi}>
            <span className={stili.dettagli}>
              <Data valore={r.notaAi.quando} />
              {r.notaAi.quante > 1 ? ` · ultima di ${r.notaAi.quante}` : null}
            </span>
            <span className={stili.nota}>{r.notaAi.testo}</span>
          </span>
        ) : (
          <Assente />
        ),
    },
    { chiave: "occupazione", titolo: "Occupazione", cella: (r) => nomeDi(NOMI_OCCUPAZIONI, r.occupazione) ?? <Assente /> },
    {
      chiave: "categoria",
      titolo: "Categoria",
      larghezza: "stretta",
      cella: (r) => (r.categoria ? <span className={stili.etichettaCategoria}>{NOMI_CATEGORIE[r.categoria]}</span> : <Assente />),
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (r) => <MenuAnnuncio beneId={r.beneId} codice={r.codice} stato={r.stato} torna={torna} />,
    },
  ];
}

export default async function PaginaPipeline({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const testo = parametro(parametri, "q")?.slice(0, 200);
  const stato = parametroTra(parametri, "stato", STATI);
  const struttura = parametroTra(parametri, "struttura", STRUTTURE);
  const categoria = parametroTra(parametri, "categoria", CATEGORIE);
  const occupazione = parametroTra(parametri, "occupazione", OCCUPAZIONI);
  const comune = parametro(parametri, "comune")?.slice(0, 80);
  const zona = parametro(parametri, "zona")?.slice(0, 60);
  const soloEvidenza = parametro(parametri, "evidenza") === "1";
  const contattoScelto = parametro(parametri, "contatto")?.toLowerCase();
  const contatto = eId(contattoScelto) ? contattoScelto : undefined;
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI, predefinito: { chiave: "quando", verso: "asc" } });
  const chiaveOrdine: Ordine = ORDINI.find((o) => o === ordinamento.chiave) ?? "quando";
  const pagina = paginaDa(parametri);

  const [elenco, riepilogo, opzioni, esempio, nomeDelContatto] = await Promise.all([
    elencoPipeline(utente, {
      filtri: { testo, stato, struttura, categoria, occupazione, comune, zona, soloEvidenza, contatto },
      ordine: { chiave: chiaveOrdine, verso: ordinamento.verso },
      pagina,
      perPagina: PER_PAGINA,
      oggi,
    }),
    riepilogoPipeline(utente, oggi),
    opzioniPipeline(utente),
    comeUtente(utente, gruppiDiEsempio),
    contatto ? nomeContatto(utente, contatto) : null,
  ]);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(stato ? [{ etichetta: `Stato: ${NOMI_STATI[stato]}`, rimuovi: togli("stato") }] : []),
    ...(struttura ? [{ etichetta: `Struttura: ${NOMI_STRUTTURE[struttura]}`, rimuovi: togli("struttura") }] : []),
    ...(categoria ? [{ etichetta: `Categoria: ${NOMI_CATEGORIE[categoria]}`, rimuovi: togli("categoria") }] : []),
    ...(occupazione ? [{ etichetta: `Occupazione: ${NOMI_OCCUPAZIONI[occupazione]}`, rimuovi: togli("occupazione") }] : []),
    ...(comune ? [{ etichetta: `Comune: ${comune}`, rimuovi: togli("comune") }] : []),
    ...(zona ? [{ etichetta: `Zona: ${zona}`, rimuovi: togli("zona") }] : []),
    ...(soloEvidenza ? [{ etichetta: "Solo in evidenza", rimuovi: togli("evidenza") }] : []),
    ...(contatto ? [{ etichetta: `Contatto: ${nomeDelContatto ?? "persona non trovata"}`, rimuovi: togli("contatto") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  // Dopo un comando rapido si torna qui, con filtri, ordine e pagina com'erano.
  const torna = conParametri(PERCORSO, parametri, { esito: null });
  const conMotivo = stato === "archiviato";
  const cosa = elenco.totale === 1 ? "immobile" : "immobili";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Mercato libero" }]}
        titolo="Pipeline"
        sottotitolo="Gli immobili del mercato libero che stiamo seguendo, dalla prima chiamata alla trattativa."
        azioni={
          // Un tocco per restare sulle righe che chiedono attenzione, con gli altri filtri com'erano.
          <Pulsante
            href={conParametri(PERCORSO, parametri, { evidenza: soloEvidenza ? null : "1", pagina: null, esito: null })}
            variante="secondario"
            icona="filtri"
          >
            {soloEvidenza ? "Mostra tutte le righe" : "Solo in evidenza"}
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href="/mercato/nuovo" icona="piu">
            Nuovo annuncio
          </Pulsante>
        }
      >
        <SchedeMercato attiva={PERCORSO} conteggi={{ pipeline: riepilogo.inPipeline, chiamate: riepilogo.daChiamare, archivio: riepilogo.archiviati }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="La Pipeline in numeri">
          <Kpi etichetta="In Pipeline" valore={<Numero valore={riepilogo.inPipeline} />} nota="Esclusi gli archiviati" href={PERCORSO} />
          <Kpi etichetta="Da chiamare" valore={<Numero valore={riepilogo.daChiamare} />} nota="Raggruppati per contatto" href="/mercato/chiamate" />
          <Kpi
            etichetta="In evidenza"
            valore={<Numero valore={riepilogo.inEvidenza} />}
            nota={`${riepilogo.inValutazione} in valutazione, ${riepilogo.entroSettimana} con la prossima mossa entro 7 giorni`}
            href={conParametri(PERCORSO, {}, { evidenza: "1" })}
          />
          <Kpi
            etichetta="Prossime mosse scadute"
            valore={<Numero valore={riepilogo.scaduti} />}
            tono={riepilogo.scaduti > 0 ? "negativo" : "neutro"}
            giudizio={riepilogo.scaduti > 0 ? "da riprogrammare" : undefined}
            nota="«Quando» già passato"
            href={conParametri(PERCORSO, {}, { evidenza: "1", ordina: "quando", verso: "asc" })}
          />
        </GruppoKpi>

        <section aria-labelledby="titolo-elenco" className={stili.elenco}>
          <h2 id="titolo-elenco" className="solo-lettori">
            Elenco degli immobili
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra la Pipeline"
            ricerca={{ etichetta: "Cerca per indirizzo, codice o contatto", valore: testo, segnaposto: "Indirizzo, codice (ML-031) o contatto" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso"), contatto }}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Stato"
              nome="stato"
              vuota="Tutti, esclusi gli archiviati"
              defaultValue={stato ?? ""}
              opzioni={STATI.map((s) => ({ valore: s, etichetta: NOMI_STATI[s] }))}
            />
            <Selezione
              etichetta="Struttura"
              nome="struttura"
              vuota="Tutte"
              defaultValue={struttura ?? ""}
              opzioni={STRUTTURE.map((s) => ({ valore: s, etichetta: NOMI_STRUTTURE[s] }))}
            />
            <Selezione
              etichetta="Categoria"
              nome="categoria"
              vuota="Tutte"
              defaultValue={categoria ?? ""}
              opzioni={CATEGORIE.map((c) => ({ valore: c, etichetta: NOMI_CATEGORIE[c] }))}
            />
            <Selezione
              etichetta="Occupazione"
              nome="occupazione"
              vuota="Tutte"
              defaultValue={occupazione ?? ""}
              opzioni={OCCUPAZIONI.map((o) => ({ valore: o, etichetta: NOMI_OCCUPAZIONI[o] }))}
            />
            <Selezione
              etichetta="Comune"
              nome="comune"
              vuota="Tutti i comuni"
              defaultValue={comune ?? ""}
              opzioni={opzioni.comuni.map((c) => ({ valore: c, etichetta: c }))}
            />
            <Selezione
              etichetta="Zona"
              nome="zona"
              vuota="Tutte le zone"
              defaultValue={zona ?? ""}
              opzioni={opzioni.zone.map((z) => ({ valore: z, etichetta: z }))}
            />
            <Casella etichetta="Solo in evidenza" nome="evidenza" defaultChecked={soloEvidenza} aiuto="In valutazione, o con «Quando» scaduto o entro 7 giorni." />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            ancheSulComputer
            opzioni={[
              { chiave: "quando", verso: "asc", etichetta: "Prossime mosse prima" },
              { chiave: "prezzo", verso: "asc", etichetta: "Prezzo più basso" },
              { chiave: "prezzo", verso: "desc", etichetta: "Prezzo più alto" },
              { chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati di recente" },
            ]}
          />

          <Tabella
            didascalia={`Pipeline del mercato libero: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne(oggi, torna, conMotivo)}
            righe={elenco.righe}
            chiave={(r) => r.annuncioId}
            ordinamento={ordinamento}
            collegamento={(r) => `/immobili/${r.beneId}`}
            evidenzia={(r) => motivoEvidenza(r, oggi)}
            larga
            vuoto={
              riepilogo.inPipeline + riepilogo.archiviati === 0 ? (
                <Vuoto
                  titolo="La Pipeline è vuota"
                  azione={
                    <Pulsante href="/mercato/nuovo" icona="piu">
                      Aggiungi il primo annuncio
                    </Pulsante>
                  }
                >
                  Gli annunci si aggiungono da qui o da Claude (strumento aggiungi_annuncio): i doppioni si riconoscono dal link e dall&apos;indirizzo.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessun immobile con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a togliere un filtro o a cercare solo una parte dell&apos;indirizzo. Gli archiviati sono nell&apos;Archivio.
                </Vuoto>
              )
            }
            nota={
              <div className={stili.legenda}>
                <p>
                  Prezzo richiesto rispetto ai conti: <Segno tono="positivo" /> entro l&apos;offerta max, <Segno tono="attenzione" /> tra offerta max e
                  prezzo limite, <Segno tono="negativo" /> oltre il prezzo limite. Senza offerta max o prezzo limite il prezzo resta nero.
                </p>
                <p>Su fondo grigio le righe in evidenza: in valutazione, o con «Quando» scaduto o entro 7 giorni.</p>
                <p>
                  Offerta max e prezzo limite vengono dai conti dell&apos;immobile: {TESTO_STIMA.toLowerCase()}.
                  {esempio.length > 0 ? ` Attenzione: i parametri in vigore sono ancora di esempio (${esempio.join(", ")}).` : null}
                </p>
              </div>
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["immobile", "immobili"]} />
        </section>
      </div>
    </>
  );
}
