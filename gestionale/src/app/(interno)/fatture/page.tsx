// Le fatture: quelle che emettiamo (Ragoni Group e Ragoni Renovation) e quelle che riceviamo dai
// fornitori, in un elenco solo. Filtri per verso, stato, società, cliente o fornitore, anno e
// scadenza del pagamento, con la ricerca per numero, nome o codice; in alto quanto resta da
// incassare e da pagare e quante sono scadute. Filtri, ordine e pagina sono nell'indirizzo.
import type { Metadata } from "next";
import Link from "next/link";
import { adesso, dataIso } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { TIPI_DOCUMENTO } from "@/server/fatturapa";
import { elencoFatture, opzioniFiltriFatture, type RigaFattura } from "@/server/moduli/fatture";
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
import {
  DIREZIONI,
  eAperta,
  FILTRI_SCADENZA,
  NOMI_DIREZIONI,
  NOMI_DIREZIONI_PLURALE,
  NOMI_FILTRI_SCADENZA,
  NOMI_SOCIETA,
  NOMI_STATI_FILTRO,
  nomeStato,
  ORDINI,
  PER_PAGINA_FATTURE,
  PERCORSO_FATTURE,
  SOCIETA,
  STATI,
  TONI_STATI,
  type OrdineFatture,
} from "./tipi";
import stili from "./fatture.module.css";

export const metadata: Metadata = { title: "Fatture" };

const FILTRI = ["q", "direzione", "stato", "societa", "controparte", "anno", "scadenza", "operazione", "cantiere"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function nomeTipo(codice: string): string | null {
  return codice in TIPI_DOCUMENTO && codice !== "TD01" ? TIPI_DOCUMENTO[codice as keyof typeof TIPI_DOCUMENTO] : null;
}

export default async function PaginaFatture({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  const testo = parametro(parametri, "q")?.slice(0, 200);
  const direzione = parametroTra(parametri, "direzione", DIREZIONI);
  const stato = parametroTra(parametri, "stato", STATI);
  const societa = parametroTra(parametri, "societa", SOCIETA);
  const controparteId = parametro(parametri, "controparte");
  const controparte = controparteId && UUID.test(controparteId) ? controparteId.toLowerCase() : undefined;
  const operazioneId = parametro(parametri, "operazione");
  const operazione = operazioneId && UUID.test(operazioneId) ? operazioneId.toLowerCase() : undefined;
  const cantiereId = parametro(parametri, "cantiere");
  const cantiere = cantiereId && UUID.test(cantiereId) ? cantiereId.toLowerCase() : undefined;
  const annoLetto = Number(parametro(parametri, "anno"));
  const anno = Number.isInteger(annoLetto) && annoLetto >= 2000 && annoLetto <= 2100 ? annoLetto : undefined;
  const scadenza = parametroTra(parametri, "scadenza", FILTRI_SCADENZA);
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO_FATTURE, consentite: ORDINI, predefinito: { chiave: "data", verso: "desc" } });
  const ordina: OrdineFatture = ORDINI.find((o) => o === ordinamento.chiave) ?? "data";
  const pagina = paginaDa(parametri);

  const [elenco, opzioni] = await Promise.all([
    elencoFatture(utente, {
      direzione,
      stato,
      societa,
      controparteId: controparte,
      anno,
      scadenza,
      testo,
      operazioneId: operazione,
      cantiereId: cantiere,
      ordina,
      verso: ordinamento.verso,
      pagina,
      perPagina: PER_PAGINA_FATTURE,
      oggi,
    }),
    opzioniFiltriFatture(utente),
  ]);
  const { somme } = elenco;

  const togli = (...nomi: string[]) => conParametri(PERCORSO_FATTURE, parametri, { ...Object.fromEntries(nomi.map((n) => [n, null])), pagina: null, esito: null });
  const con = (modifiche: Record<string, string | null>) => conParametri(PERCORSO_FATTURE, parametri, { ...modifiche, pagina: null, esito: null });
  const nomeControparte = controparte ? (opzioni.controparti.find((k) => k.id === controparte)?.nome ?? "scelta") : null;
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(direzione ? [{ etichetta: NOMI_DIREZIONI_PLURALE[direzione], rimuovi: togli("direzione") }] : []),
    ...(stato ? [{ etichetta: `Stato: ${NOMI_STATI_FILTRO[stato]}`, rimuovi: togli("stato") }] : []),
    ...(societa ? [{ etichetta: NOMI_SOCIETA[societa], rimuovi: togli("societa") }] : []),
    ...(nomeControparte ? [{ etichetta: `Con: ${nomeControparte}`, rimuovi: togli("controparte") }] : []),
    ...(anno ? [{ etichetta: `Anno ${anno}`, rimuovi: togli("anno") }] : []),
    ...(scadenza ? [{ etichetta: NOMI_FILTRI_SCADENZA[scadenza], rimuovi: togli("scadenza") }] : []),
    ...(operazione ? [{ etichetta: "Di un'operazione", rimuovi: togli("operazione") }] : []),
    ...(cantiere ? [{ etichetta: "Di un cantiere", rimuovi: togli("cantiere") }] : []),
  ];
  const senzaFiltri = togli(...FILTRI);
  const cosa = somme.totale === 1 ? "fattura" : "fatture";
  const nuova = direzione ? `/fatture/nuova?direzione=${direzione}` : "/fatture/nuova";

  const colonne: Colonna<RigaFattura>[] = [
    {
      chiave: "numero",
      titolo: "Numero",
      principale: true,
      ordinabile: true,
      primoVerso: "desc",
      cella: (r) => (
        <span className={stili.cella}>
          <span className={stili.forte}>{r.stato === "bozza" ? "Bozza" : r.numero}</span>
          <span className={stili.sotto}>
            {[NOMI_DIREZIONI[r.direzione], NOMI_SOCIETA[r.societa], nomeTipo(r.tipo_documento)].filter(Boolean).join(" · ")}
          </span>
        </span>
      ),
    },
    { chiave: "data", titolo: "Data", ordinabile: true, primoVerso: "desc", larghezza: "stretta", cella: (r) => <Data valore={r.data} /> },
    {
      chiave: "controparte",
      titolo: "Cliente o fornitore",
      ordinabile: true,
      primoVerso: "asc",
      cella: (r) => <Link href={`/rubrica/${r.controparte_id}`}>{r.controparte_nome}</Link>,
    },
    {
      chiave: "riguarda",
      titolo: "Riguarda",
      telefono: "nascondi",
      cella: (r) =>
        r.operazione_id || r.cantiere_id ? (
          <span className={stili.cella}>
            {r.operazione_id ? (
              <span>
                <Link href={`/operazioni/${r.operazione_id}`} className={stili.forte}>
                  {r.operazione_codice}
                </Link>{" "}
                <span className={stili.sotto}>{r.operazione_nome}</span>
              </span>
            ) : null}
            {r.cantiere_id ? (
              // Il cantiere di un'operazione porta lo stesso codice e lo stesso nome: non si ripetono.
              r.operazione_id && r.cantiere_codice === r.operazione_codice ? (
                <Link href={`/cantieri/${r.cantiere_id}`} className={stili.sotto}>
                  Cantiere<span className="solo-lettori"> {r.cantiere_codice}</span>
                </Link>
              ) : (
                <span>
                  <Link href={`/cantieri/${r.cantiere_id}`} className={stili.forte}>
                    {r.cantiere_codice}
                  </Link>{" "}
                  <span className={stili.sotto}>{r.cantiere_nome}</span>
                </span>
              )
            ) : null}
          </span>
        ) : (
          <Assente />
        ),
    },
    {
      chiave: "totale",
      titolo: "Totale",
      tipo: "numero",
      ordinabile: true,
      primoVerso: "desc",
      cella: (r) => (
        <span className={stili.cellaNumero}>
          <Importo valore={r.totale} />
          {r.ritenuta > 0 ? (
            <span className={stili.sotto}>
              netto <Importo valore={r.totale - r.ritenuta} />
            </span>
          ) : null}
        </span>
      ),
    },
    {
      chiave: "scadenza",
      titolo: "Scadenza",
      ordinabile: true,
      primoVerso: "asc",
      larghezza: "stretta",
      cella: (r) =>
        r.scadenza ? eAperta(r.stato) ? <DataRelativa valore={r.scadenza} tipo="scadenza" /> : <Data valore={r.scadenza} /> : <Assente />,
    },
    {
      chiave: "stato",
      titolo: "Stato",
      cella: (r) => <EtichettaStato tono={TONI_STATI[r.stato]}>{nomeStato(r.stato, r.direzione)}</EtichettaStato>,
    },
  ];

  return (
    <>
      <IntestazionePagina
        titolo="Fatture"
        briciole={[{ etichetta: "Documenti" }]}
        sottotitolo="Quelle che emettiamo e quelle che riceviamo: numeri, IVA, scadenze, invio allo SDI e pagamenti."
        azioni={
          <Pulsante href="/scadenze" variante="secondario" icona="calendario">
            Scadenzario
          </Pulsante>
        }
        azionePrincipale={
          <Pulsante href={nuova} icona="piu">
            Nuova fattura
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="Fatture in sospeso, con i filtri scelti">
          <Kpi etichetta="Da incassare" valore={<Importo valore={somme.daIncassare} decimali={0} />} nota="emesse e non ancora pagate" href={con({ direzione: "attiva", scadenza: "aperte" })} />
          <Kpi etichetta="Da pagare" valore={<Importo valore={somme.daPagare} decimali={0} />} nota="ricevute e non ancora pagate" href={con({ direzione: "passiva", scadenza: "aperte" })} />
          <Kpi
            etichetta="Scadute"
            valore={<Numero valore={somme.scadute} />}
            nota="non pagate dopo la scadenza"
            tono={somme.scadute > 0 ? "negativo" : "positivo"}
            giudizio={somme.scadute > 0 ? "da sollecitare o pagare" : "nessuna"}
            href={con({ scadenza: "scadute" })}
          />
          <Kpi etichetta="Totale fatture" valore={<Importo valore={somme.importo} decimali={0} />} nota="IVA compresa, senza bozze e annullate" />
        </GruppoKpi>

        <nav aria-label="Emesse o ricevute">
          <ul className={stili.schede}>
            <li>
              <Link href={con({ direzione: null })} className={stili.chip} aria-current={direzione ? undefined : "page"}>
                Tutte
              </Link>
            </li>
            {DIREZIONI.map((d) => (
              <li key={d}>
                <Link href={con({ direzione: d })} className={stili.chip} aria-current={direzione === d ? "page" : undefined}>
                  {NOMI_DIREZIONI_PLURALE[d]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section aria-labelledby="titolo-fatture">
          <h2 id="titolo-fatture" className="solo-lettori">
            Elenco delle fatture
          </h2>
          <Filtri
            azione={PERCORSO_FATTURE}
            etichetta="Filtra le fatture"
            ricerca={{ etichetta: "Cerca per numero, cliente, fornitore o codice", valore: testo, segnaposto: "R12/2026, Esempio Srl, CA-001…" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{
              ordina: parametro(parametri, "ordina"),
              verso: parametro(parametri, "verso"),
              direzione,
              operazione,
              cantiere,
            }}
            risultati={`${somme.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Stato"
              nome="stato"
              vuota="Tutti"
              defaultValue={stato ?? ""}
              opzioni={STATI.map((s) => ({ valore: s, etichetta: NOMI_STATI_FILTRO[s] }))}
            />
            <Selezione
              etichetta="Scadenza"
              nome="scadenza"
              vuota="Tutte"
              defaultValue={scadenza ?? ""}
              opzioni={FILTRI_SCADENZA.map((s) => ({ valore: s, etichetta: NOMI_FILTRI_SCADENZA[s] }))}
            />
            <Selezione
              etichetta="Società"
              nome="societa"
              vuota="Tutte e due"
              defaultValue={societa ?? ""}
              opzioni={SOCIETA.map((s) => ({ valore: s, etichetta: NOMI_SOCIETA[s] }))}
            />
            <Selezione
              etichetta="Cliente o fornitore"
              nome="controparte"
              vuota="Tutti"
              defaultValue={controparte ?? ""}
              opzioni={opzioni.controparti.map((k) => ({ valore: k.id, etichetta: k.nome }))}
            />
            <Selezione
              etichetta="Anno"
              nome="anno"
              vuota="Tutti"
              defaultValue={anno ? String(anno) : ""}
              opzioni={opzioni.anni.map((a) => ({ valore: String(a), etichetta: String(a) }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "data", verso: "desc", etichetta: "Più recenti" },
              { chiave: "scadenza", verso: "asc", etichetta: "Scadenza più vicina" },
              { chiave: "totale", verso: "desc", etichetta: "Importo più alto" },
              { chiave: "controparte", verso: "asc", etichetta: "Cliente o fornitore, dalla A" },
              { chiave: "numero", verso: "desc", etichetta: "Numero" },
            ]}
          />

          <Tabella
            didascalia={`Fatture: ${somme.totale} ${cosa}, pagina ${pagina}`}
            colonne={colonne}
            righe={elenco.righe}
            chiave={(r) => r.id}
            ordinamento={ordinamento}
            collegamento={(r) => `${PERCORSO_FATTURE}/${r.id}`}
            evidenzia={(r) => (eAperta(r.stato) && r.scadenza !== null && r.scadenza < oggi ? "scaduta e non pagata" : false)}
            vuoto={
              attivi.length === 0 ? (
                <Vuoto
                  titolo="Ancora nessuna fattura"
                  azione={
                    <div className={stili.comandi}>
                      <Pulsante href="/fatture/nuova?direzione=attiva" icona="piu">
                        Emetti una fattura
                      </Pulsante>
                      <Pulsante href="/fatture/nuova?direzione=passiva" variante="secondario">
                        Registra una fattura ricevuta
                      </Pulsante>
                    </div>
                  }
                >
                  Le fatture emesse si scrivono in bozza, si emettono e si inviano allo SDI da qui. Le ricevute si registrano con la scadenza, così
                  compaiono nello scadenzario.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessuna fattura con questi filtri"
                  azione={
                    <Pulsante href={senzaFiltri} variante="secondario">
                      Azzera filtri
                    </Pulsante>
                  }
                >
                  Prova a cercare solo il numero («12») o una parte del nome.
                </Vuoto>
              )
            }
          />

          <Paginazione
            pagina={pagina}
            totale={somme.totale}
            perPagina={PER_PAGINA_FATTURE}
            percorso={PERCORSO_FATTURE}
            parametri={parametri}
            cosa={["fattura", "fatture"]}
          />
        </section>
      </div>
    </>
  );
}
