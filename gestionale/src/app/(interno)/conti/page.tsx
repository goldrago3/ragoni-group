// I calcoli salvati (/conti): Calcolo ROI (preventivi e definitivi) e max veloce. Filtri,
// ordine e pagina stanno nell'indirizzo. Di norma si vede solo l'ultima versione di ogni
// calcolo (è quella che conta per l'immobile); con un immobile scelto, tutte le sue versioni.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import {
  beniConCalcoli,
  elencoCalcoli,
  eUuid,
  ORDINI_CALCOLI,
  parametriConti,
  TIPI_CALCOLO,
  type OrdineCalcoli,
  type ParametriModulo,
  type RigaCalcolo,
} from "@/server/moduli/conti";
import {
  conParametri,
  Data,
  EtichettaStato,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  leggiOrdinamento,
  MenuOrdina,
  Numero,
  paginaDa,
  Paginazione,
  parametro,
  parametroTra,
  Percentuale,
  Pila,
  Pulsante,
  Selezione,
  Tabella,
  TESTO_STIMA,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../_parti/NomeImmobile";
import { ESITI, NOMI_ESITI, NOMI_TIPI, nomeCalcolo, PARAMETRO_ESITO_FILTRO, REGOLA_MAX_IMMOBILE, SPIEGAZIONI_ESITI, TONI_ESITI } from "./tipi";
import { EsitoCalcolo } from "./_parti/EsitoCalcolo";
import { etichettaBene, opzioniBeni } from "./valori";
import stili from "./conti.module.css";

export const metadata: Metadata = { title: "Calcolo ROI" };

const PERCORSO = "/conti";
const PER_PAGINA = 25;
const VERSIONI = ["ultime", "tutte"] as const;
/** I parametri dei filtri: «Azzera filtri» li toglie tutti (ordine e pagina a parte). */
const FILTRI = ["q", "tipo", PARAMETRO_ESITO_FILTRO, "bene", "versioni"];

/**
 * Le colonne dell'elenco. Finché i parametri in vigore sono di esempio lo dice già l'avviso in
 * testa a ogni pagina, e ripeterlo su ogni riga è solo rumore: il segnale «Parametri di esempio»
 * compare sulla riga quando i parametri veri ci sono e quel calcolo è rimasto fatto con gli esempi.
 */
function colonne(esempioInVigore: ParametriModulo["esempio"]): Colonna<RigaCalcolo>[] {
  const fattoConEsempi = (r: RigaCalcolo) => r.parametriEsempio && !(r.tipo === "veloce" ? esempioInVigore.maxVeloce : esempioInVigore.calcoloRoi);
  return [
    {
      chiave: "calcolo",
      titolo: "Calcolo",
      principale: true,
      cella: (r) => (
        <span className={stili.nomeCalcolo}>
          {nomeCalcolo(r.tipo, r.versione)}
          {r.titolo ? <span className={stili.titoloCalcolo}>{r.titolo}</span> : null}
          {!r.ultima || fattoConEsempi(r) ? (
            <span className={stili.segnali}>
              {!r.ultima ? <EtichettaStato tono="spento">Versione superata</EtichettaStato> : null}
              {fattoConEsempi(r) ? <EtichettaStato tono="attenzione">Parametri di esempio</EtichettaStato> : null}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      chiave: "immobile",
      titolo: "Immobile",
      ordinabile: true,
      larghezza: "larga",
      // La riga porta alla scheda del calcolo, che ha il link all'immobile: qui il codice non è un
      // secondo link (docs/SVILUPPO.md, «Nomi e codici»).
      cella: (r) => <NomeImmobile beneId={r.beneId} codice={r.codice} nome={r.nome} collegamento={false} />,
    },
    { chiave: "esito", titolo: "Esito", telefono: "testa", cella: (r) => <EsitoCalcolo riga={r} /> },
    { chiave: "offerta", titolo: "Offerta max", tipo: "numero", ordinabile: true, cella: (r) => <Importo valore={r.offertaMax} decimali={0} /> },
    { chiave: "limite", titolo: "Prezzo limite", tipo: "numero", telefono: "nascondi", cella: (r) => <Importo valore={r.prezzoLimite} decimali={0} /> },
    { chiave: "roi", titolo: "ROI target", tipo: "numero", ordinabile: true, cella: (r) => <Percentuale frazione={r.roiTarget} decimali={1} /> },
    { chiave: "roe", titolo: "ROE annuo", tipo: "numero", telefono: "nascondi", cella: (r) => <Percentuale frazione={r.roeTarget} decimali={1} /> },
    {
      chiave: "data",
      titolo: "Salvato",
      ordinabile: true,
      cella: (r) => (
        <>
          <Data valore={r.creatoIl} formato="breve" />
          {r.autore ? <span className={stili.autore}>{r.autore}</span> : null}
        </>
      ),
    },
  ];
}

const OPZIONI_ORDINE = [
  { chiave: "data", verso: "desc", etichetta: "Salvati di recente" },
  { chiave: "data", verso: "asc", etichetta: "Salvati da più tempo" },
  { chiave: "roi", verso: "desc", etichetta: "ROI target più alto" },
  { chiave: "roi", verso: "asc", etichetta: "ROI target più basso" },
  { chiave: "offerta", verso: "desc", etichetta: "Offerta max più alta" },
  { chiave: "immobile", verso: "asc", etichetta: "Immobile, per codice" },
] as const;

export default async function PaginaCalcoli({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const testo = parametro(parametri, "q")?.slice(0, 200);
  const tipo = parametroTra(parametri, "tipo", TIPI_CALCOLO);
  const esito = parametroTra(parametri, PARAMETRO_ESITO_FILTRO, ESITI);
  const beneScritto = parametro(parametri, "bene");
  const beneId = beneScritto && eUuid(beneScritto) ? beneScritto : undefined;
  const versioni = parametroTra(parametri, "versioni", VERSIONI, beneId ? "tutte" : "ultime");
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: ORDINI_CALCOLI, predefinito: { chiave: "data", verso: "desc" } });
  const ordina: OrdineCalcoli = ORDINI_CALCOLI.find((o) => o === ordinamento.chiave) ?? "data";
  const pagina = paginaDa(parametri);

  const [elenco, beni, esempioInVigore] = await Promise.all([
    elencoCalcoli(utente, {
      tipo,
      esito,
      beneId,
      testo,
      soloUltime: versioni === "ultime",
      ordina,
      verso: ordinamento.verso,
      pagina,
      perPagina: PER_PAGINA,
    }),
    beniConCalcoli(utente),
    // Se i parametri in vigore non si leggono, il segnale resta su ogni riga fatta con gli esempi.
    parametriConti(utente).then(
      (p) => p.esempio,
      () => ({ calcoloRoi: false, maxVeloce: false }),
    ),
  ]);

  const bene = beneId ? (beni.find((b) => b.id === beneId) ?? null) : null;
  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const versioniDiverse = versioni !== (beneId ? "tutte" : "ultime");
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(tipo ? [{ etichetta: `Tipo: ${NOMI_TIPI[tipo]}`, rimuovi: togli("tipo") }] : []),
    ...(esito ? [{ etichetta: `Esito: ${NOMI_ESITI[esito]}`, rimuovi: togli(PARAMETRO_ESITO_FILTRO) }] : []),
    ...(beneId ? [{ etichetta: `Immobile: ${bene ? etichettaBene(bene) : "senza calcoli"}`, rimuovi: togli("bene") }] : []),
    ...(versioniDiverse ? [{ etichetta: versioni === "tutte" ? "Tutte le versioni" : "Solo le ultime versioni", rimuovi: togli("versioni") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const cosa = elenco.totale === 1 ? "calcolo" : "calcoli";
  const nuovo = beneId ? `/conti/nuovo?bene=${beneId}` : "/conti/nuovo";

  return (
    <>
      <IntestazionePagina
        titolo="Calcolo ROI"
        sottotitolo={`Preventivi, definitivi e max veloce salvati: ogni salvataggio è una versione nuova. ${REGOLA_MAX_IMMOBILE}`}
        azioni={
          <Pulsante href={beneId ? `/conti/max-veloce?bene=${beneId}` : "/conti/max-veloce"} variante="secondario">
            Max veloce
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href={nuovo} icona="piu">
            Nuovo calcolo
          </Pulsante>
        }
      />

      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="I Calcoli ROI per esito" colonne={4}>
          {ESITI.map((e) => (
            <Kpi
              key={e}
              etichetta={NOMI_ESITI[e]}
              valore={<Numero valore={elenco.conteggi[e]} />}
              tono={elenco.conteggi[e] > 0 ? TONI_ESITI[e] : "neutro"}
              giudizio=""
              nota={esito === e ? "Filtro attivo: tocca per toglierlo" : SPIEGAZIONI_ESITI[e]}
              href={conParametri(PERCORSO, parametri, {
                [PARAMETRO_ESITO_FILTRO]: esito === e ? null : e,
                // Il max veloce non ha esito: con il filtro sul tipo «Max veloce» non si vedrebbe niente.
                ...(tipo === "veloce" ? { tipo: null } : {}),
                pagina: null,
                esito: null,
              })}
            />
          ))}
        </GruppoKpi>

        <section aria-labelledby="titolo-elenco-calcoli">
          <h2 id="titolo-elenco-calcoli" className="solo-lettori">
            Calcoli salvati
          </h2>
          <Pila>
            <Filtri
              azione={PERCORSO}
              etichetta="Filtra i calcoli"
              ricerca={{ etichetta: "Cerca per indirizzo o codice dell'immobile", valore: testo, segnaposto: "Via, comune o codice (ML-031)" }}
              attivi={attivi}
              azzera={attivi.length > 0 ? senzaFiltri : undefined}
              conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
              risultati={`${elenco.totale} ${cosa}${versioni === "ultime" ? ", ultime versioni" : ""}`}
            >
              <Selezione
                etichetta="Tipo"
                nome="tipo"
                vuota="Tutti i tipi"
                defaultValue={tipo ?? ""}
                opzioni={TIPI_CALCOLO.map((t) => ({ valore: t, etichetta: NOMI_TIPI[t] }))}
              />
              <Selezione
                etichetta="Esito"
                nome={PARAMETRO_ESITO_FILTRO}
                vuota="Tutti gli esiti"
                defaultValue={esito ?? ""}
                opzioni={ESITI.map((e) => ({ valore: e, etichetta: NOMI_ESITI[e] }))}
              />
              <Selezione etichetta="Immobile" nome="bene" vuota="Tutti gli immobili" defaultValue={bene?.id ?? ""} opzioni={opzioniBeni(beni)} />
              <Selezione
                etichetta="Versioni"
                nome="versioni"
                defaultValue={versioni}
                opzioni={[
                  { valore: "ultime", etichetta: "Solo l'ultima di ogni calcolo" },
                  { valore: "tutte", etichetta: "Tutte le versioni" },
                ]}
              />
            </Filtri>

            <MenuOrdina ordinamento={ordinamento} opzioni={OPZIONI_ORDINE} />

            <Tabella
              larga
              didascalia={`Calcoli salvati: ${elenco.totale} ${cosa}, pagina ${pagina}`}
              colonne={colonne(esempioInVigore)}
              righe={elenco.righe}
              chiave={(r) => r.id}
              ordinamento={ordinamento}
              collegamento={(r) => `/conti/${r.id}`}
              vuoto={
                attivi.length === 0 ? (
                  <Vuoto
                    titolo="Nessun calcolo salvato"
                    azione={
                      <Pulsante href="/conti/nuovo" icona="piu">
                        Nuovo calcolo
                      </Pulsante>
                    }
                  >
                    Il Calcolo ROI parte da un immobile del Mercato libero o delle Aste. Per un annuncio al volo basta il max veloce: mq e zona.
                  </Vuoto>
                ) : beneId && !bene ? (
                  <Vuoto
                    titolo="Questo immobile non ha calcoli"
                    azione={
                      <Pulsante href={nuovo} icona="piu">
                        Calcola questo immobile
                      </Pulsante>
                    }
                  >
                    Salvando un Calcolo ROI si aggiornano anche offerta max e prezzo limite dell&apos;immobile, se non sono scritti a mano.
                  </Vuoto>
                ) : (
                  <Vuoto
                    titolo="Nessun calcolo con questi filtri"
                    azione={
                      <Pulsante href={senzaFiltri} variante="secondario">
                        Azzera filtri
                      </Pulsante>
                    }
                  >
                    Prova a togliere un filtro. Le versioni superate si vedono scegliendo «Tutte le versioni».
                  </Vuoto>
                )
              }
              nota={
                <p className={stili.nota}>
                  Offerta max e prezzo limite: {TESTO_STIMA.toLowerCase()}. L&apos;esito lo decide il ROI del target; il max veloce non ha
                  esito.
                </p>
              }
            />

            <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["calcolo", "calcoli"]} />
          </Pila>
        </section>
      </Pila>
    </>
  );
}
