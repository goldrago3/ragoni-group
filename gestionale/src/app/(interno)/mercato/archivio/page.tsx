// L'Archivio del mercato libero: gli immobili usciti dalla Pipeline, dal più recente, con la data,
// il motivo e fin dove eravamo arrivati (lo stato prima dell'archivio). «Rimetti in Pipeline» li
// riporta in quello stato. Filtri e pagina stanno nell'indirizzo, come nella Pipeline.
import type { Metadata } from "next";
import Link from "next/link";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { elencoArchivio, motiviArchivio, riepilogoPipeline, type RigaArchivio } from "@/server/moduli/mercato";
import {
  Assente,
  conParametri,
  Data,
  EtichettaStato,
  Filtri,
  Importo,
  IntestazionePagina,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pulsante,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { MenuAnnuncio, RimettiInPipeline, SchedeMercato } from "../parti";
import { MOTIVI, nomeDi, NOMI_CATEGORIE, NOMI_MOTIVI, NOMI_STATI, TONI_STATI } from "../valori";
import stili from "../mercato.module.css";

export const metadata: Metadata = { title: "Archivio" };

const PERCORSO = "/mercato/archivio";
const PER_PAGINA = 50;

function colonne(torna: string): Colonna<RigaArchivio>[] {
  return [
    {
      chiave: "immobile",
      titolo: "Immobile",
      principale: true,
      cella: (r) => <NomeImmobile beneId={r.beneId} codice={r.codice} nome={r.nome} collegamento={false} />,
    },
    { chiave: "archiviato", titolo: "Archiviato il", larghezza: "stretta", cella: (r) => <Data valore={r.archiviatoIl} /> },
    { chiave: "motivo", titolo: "Motivo", telefono: "testa", cella: (r) => nomeDi(NOMI_MOTIVI, r.motivo) ?? <Assente /> },
    {
      chiave: "arrivati",
      titolo: "Fin dove eravamo arrivati",
      etichetta: "Arrivati a",
      cella: (r) => (r.statoPrima ? <EtichettaStato tono={TONI_STATI[r.statoPrima]}>{NOMI_STATI[r.statoPrima]}</EtichettaStato> : <Assente />),
    },
    { chiave: "prezzo", titolo: "Prezzo richiesto", tipo: "numero", cella: (r) => <Importo valore={r.prezzo} decimali={0} /> },
    {
      chiave: "categoria",
      titolo: "Categoria",
      telefono: "nascondi",
      larghezza: "stretta",
      cella: (r) => (r.categoria ? <span className={stili.etichettaCategoria}>{NOMI_CATEGORIE[r.categoria]}</span> : <Assente />),
    },
    {
      chiave: "contatto",
      titolo: "Contatto",
      telefono: "nascondi",
      cella: (r) => (r.contatto ? <Link href={`/rubrica/${r.contatto.id}`}>{r.contatto.nome}</Link> : <Assente />),
    },
    {
      chiave: "prossima",
      titolo: "Ultima prossima mossa",
      telefono: "nascondi",
      cella: (r) => (r.prossimaMossa ? <span className={stili.prossima}>{r.prossimaMossa}</span> : <Assente />),
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (r) => (
        <span className={stili.comandiRiga}>
          <RimettiInPipeline beneId={r.beneId} codice={r.codice} torna={torna} />
          <MenuAnnuncio beneId={r.beneId} codice={r.codice} stato="archiviato" torna={torna} />
        </span>
      ),
    },
  ];
}

export default async function PaginaArchivio({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const testo = parametro(parametri, "q")?.slice(0, 200);
  const motivo = parametroTra(parametri, "motivo", MOTIVI);
  const pagina = paginaDa(parametri);

  const [elenco, motivi, riepilogo] = await Promise.all([
    elencoArchivio(utente, { filtri: { testo, motivo }, pagina, perPagina: PER_PAGINA }),
    motiviArchivio(utente),
    riepilogoPipeline(utente, dataIso(adesso())),
  ]);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(motivo ? [{ etichetta: `Motivo: ${NOMI_MOTIVI[motivo]}`, rimuovi: togli("motivo") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { q: null, motivo: null, pagina: null });
  // Dopo «Rimetti in Pipeline» si torna qui, con filtri e pagina com'erano.
  const torna = conParametri(PERCORSO, parametri, {});
  // Il motivo con quanti immobili ha: si vede subito perché lasciamo.
  const quanti = new Map(motivi.map((m) => [m.motivo, m.quanti]));
  const cosa = elenco.totale === 1 ? "immobile" : "immobili";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Mercato libero" }]}
        titolo="Archivio"
        sottotitolo="Gli immobili usciti dalla Pipeline: quando, perché e fin dove eravamo arrivati."
      >
        <SchedeMercato attiva={PERCORSO} conteggi={{ pipeline: riepilogo.inPipeline, chiamate: riepilogo.daChiamare, archivio: riepilogo.archiviati }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <section aria-labelledby="titolo-archivio" className={stili.elenco}>
          <h2 id="titolo-archivio" className="solo-lettori">
            Immobili in archivio
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra l'Archivio"
            ricerca={{ etichetta: "Cerca per indirizzo, codice o contatto", valore: testo, segnaposto: "Indirizzo, codice (ML-031) o contatto" }}
            attivi={attivi}
            azzera={senzaFiltri}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Motivo"
              nome="motivo"
              vuota="Tutti i motivi"
              defaultValue={motivo ?? ""}
              opzioni={MOTIVI.map((m) => ({ valore: m, etichetta: `${NOMI_MOTIVI[m]} (${quanti.get(m) ?? 0})` }))}
            />
          </Filtri>

          <Tabella
            larga
            didascalia={`Archivio del mercato libero: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne(torna)}
            righe={elenco.righe}
            chiave={(r) => r.annuncioId}
            collegamento={(r) => `/immobili/${r.beneId}`}
            vuoto={
              riepilogo.archiviati === 0 ? (
                <Vuoto
                  titolo="L'Archivio è vuoto"
                  azione={
                    <Pulsante href="/mercato" variante="secondario">
                      Apri la Pipeline
                    </Pulsante>
                  }
                >
                  Un immobile arriva qui quando lo archivi dalla Pipeline, con il motivo. Da qui si rimette in Pipeline quando serve.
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
                  Prova a togliere un filtro o a cercare solo una parte dell&apos;indirizzo.
                </Vuoto>
              )
            }
            nota={
              <p className={stili.legenda}>
                «Rimetti in Pipeline» riporta l&apos;immobile allo stato a cui eravamo arrivati (o «Da chiamare», se non si sa) e toglie il motivo.
              </p>
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["immobile", "immobili"]} />
        </section>
      </div>
    </>
  );
}
