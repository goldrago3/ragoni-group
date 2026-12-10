// Il calendario di soci e investitori: versamenti, rimborsi, interessi e utile delle posizioni
// firmate, mese per mese, con le somme di ogni mese (su tutto il filtro, non solo sulla pagina).
// Da fare: dal più vecchio, così gli scaduti stanno in cima; fatti: dal più recente. Ogni riga
// da fare ha il comando rapido «Pagato oggi» (o «Ricevuto oggi»); il flusso si apre per data e
// importo veri. Filtri e pagina sono nell'indirizzo (GET).
import type { Metadata } from "next";
import { adesso, dataIso, formatoData, formatoMese } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import {
  calendario,
  FILTRI_CALENDARIO,
  opzioniPosizione,
  quadroScadenze,
  type FiltroCalendario,
  type MeseCalendario,
  type RigaCalendario,
} from "@/server/moduli/investitori";
import {
  CampoData,
  conParametri,
  Data,
  Filtri,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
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
import { ComandiFlusso, EtichettaFlusso, NomeOperazione, NomePersona, SchedeInvestitori } from "../parti";
import { eUuid, NOMI_FORMULE, NOMI_TIPI_FLUSSO, perMese, piuGiorni, TIPI_FLUSSO } from "../valori";
import stili from "../investitori.module.css";

export const metadata: Metadata = { title: "Calendario di soci e investitori" };

const PERCORSO = "/investitori/calendario";
const PER_PAGINA = 100;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const FILTRI = ["stato", "tipo", "contatto", "operazione", "dal", "al"] as const;
const NOMI_STATI_CALENDARIO: Record<FiltroCalendario, string> = { da_fare: "Da fare", fatti: "Fatti", tutti: "Tutti" };

function colonne(oggi: string, torna: string): Colonna<RigaCalendario>[] {
  return [
    {
      chiave: "persona",
      titolo: "Persona",
      principale: true,
      cella: (r) => <NomePersona id={r.contattoId} nome={r.contattoNome} dettaglio={NOMI_FORMULE[r.formula]} />,
    },
    {
      chiave: "data",
      titolo: "Data",
      larghezza: "stretta",
      cella: (r) => (
        <span className={stili.flusso}>
          <Data valore={r.data} />
          <span className={stili.dettagli}>{r.flusso.dataEffettiva ? "effettiva" : "prevista"}</span>
        </span>
      ),
    },
    {
      chiave: "operazione",
      titolo: "Operazione",
      cella: (r) => <NomeOperazione id={r.operazioneId} codice={r.operazioneCodice} nome={r.operazioneNome} />,
    },
    { chiave: "tipo", titolo: "Tipo", cella: (r) => NOMI_TIPI_FLUSSO[r.flusso.tipo] },
    {
      chiave: "importo",
      titolo: "Importo",
      tipo: "numero",
      cella: (r) => <Importo valore={r.flusso.importoEffettivo ?? r.flusso.importoPrevisto} decimali={2} />,
    },
    { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: (r) => <EtichettaFlusso flusso={r.flusso} oggi={oggi} /> },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (r) => (
        <ComandiFlusso
          flusso={r.flusso}
          firmata
          torna={torna}
          descrizione={`${NOMI_TIPI_FLUSSO[r.flusso.tipo].toLowerCase()} di ${r.contattoNome} del ${formatoData(r.data)}`}
        />
      ),
    },
  ];
}

function SommeMese({ mese }: { mese: MeseCalendario | undefined }) {
  if (!mese) return null;
  return (
    <ul className={stili.somme}>
      <li>
        A soci e investitori: <strong><Importo valore={mese.uscite} decimali={0} /></strong>
      </li>
      <li>
        Versamenti: <strong><Importo valore={mese.entrate} decimali={0} /></strong>
      </li>
      <li>{mese.numero === 1 ? "1 movimento" : `${mese.numero} movimenti`}</li>
      {mese.scaduti > 0 ? <li>{mese.scaduti === 1 ? "1 scaduto" : `${mese.scaduti} scaduti`}</li> : null}
    </ul>
  );
}

export default async function PaginaCalendario({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const oggi = dataIso(adesso());

  const stato = parametroTra(parametri, "stato", FILTRI_CALENDARIO, "da_fare");
  const tipo = parametroTra(parametri, "tipo", TIPI_FLUSSO);
  const contatto = parametro(parametri, "contatto");
  const operazione = parametro(parametri, "operazione");
  const contattoId = eUuid(contatto) ? contatto : undefined;
  const operazioneId = eUuid(operazione) ? operazione : undefined;
  const dalGrezzo = parametro(parametri, "dal");
  const alGrezzo = parametro(parametri, "al");
  const dal = dalGrezzo && DATA.test(dalGrezzo) ? dalGrezzo : undefined;
  const al = alGrezzo && DATA.test(alGrezzo) ? alGrezzo : undefined;
  const pagina = paginaDa(parametri);

  const [esito, quadro, opzioni] = await Promise.all([
    calendario(utente, { stato, tipo, contattoId, operazioneId, dal, al, pagina, perPagina: PER_PAGINA, oggi }),
    quadroScadenze(utente, oggi),
    opzioniPosizione(utente, { contattoId, operazioneId }),
  ]);

  const nomePersona = opzioni.persone.find((p) => p.id === contattoId)?.nome;
  const operazioneScelta = opzioni.operazioni.find((o) => o.id === operazioneId);
  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(stato !== "da_fare" ? [{ etichetta: NOMI_STATI_CALENDARIO[stato], rimuovi: togli("stato") }] : []),
    ...(tipo ? [{ etichetta: NOMI_TIPI_FLUSSO[tipo], rimuovi: togli("tipo") }] : []),
    ...(contattoId ? [{ etichetta: `Persona: ${nomePersona ?? "scelta"}`, rimuovi: togli("contatto") }] : []),
    ...(operazioneId ? [{ etichetta: `Operazione: ${operazioneScelta?.codice ?? "scelta"}`, rimuovi: togli("operazione") }] : []),
    ...(dal ? [{ etichetta: `Dal ${formatoData(dal)}`, rimuovi: togli("dal") }] : []),
    ...(al ? [{ etichetta: `Al ${formatoData(al)}`, rimuovi: togli("al") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const torna = conParametri(PERCORSO, parametri, { esito: null });
  const gruppi = perMese(esito.righe, (r) => r.data);
  const sommeDi = new Map(esito.mesi.map((m) => [m.mese, m]));
  const cosa = esito.totale === 1 ? "movimento" : "movimenti";

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Soci e investitori", href: "/investitori" }]}
        titolo="Calendario"
        sottotitolo="Rimborsi, interessi, utile e versamenti delle posizioni firmate, previsti e fatti, mese per mese."
        azionePrincipale={
          <Pulsante href="/investitori/posizioni/nuova" icona="piu">
            Nuova posizione
          </Pulsante>
        }
      >
        <SchedeInvestitori attiva={PERCORSO} conteggi={{ scaduti: quadro.scaduti.numero || undefined }} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="Pagamenti da fare">
          <Kpi
            etichetta="Scaduti"
            valore={<Numero valore={quadro.scaduti.numero} />}
            tono={quadro.scaduti.numero > 0 ? "negativo" : "neutro"}
            giudizio={quadro.scaduti.numero > 0 ? "da pagare o da segnare" : undefined}
            nota={
              <>
                Per <Importo valore={quadro.scaduti.importo} decimali={0} />
              </>
            }
            href={conParametri(PERCORSO, {}, { stato: "da_fare", al: piuGiorni(oggi, -1) })}
          />
          <Kpi
            etichetta="Da pagare in 30 giorni"
            valore={<Importo valore={quadro.prossimi30.importo} decimali={0} />}
            nota={quadro.prossimi30.numero === 1 ? "1 pagamento" : `${quadro.prossimi30.numero} pagamenti`}
            href={conParametri(PERCORSO, {}, { stato: "da_fare", dal: oggi, al: piuGiorni(oggi, 30) })}
          />
          <Kpi
            etichetta="Versamenti attesi in 30 giorni"
            valore={<Importo valore={quadro.versamenti30.importo} decimali={0} />}
            nota={quadro.versamenti30.numero === 1 ? "1 versamento" : `${quadro.versamenti30.numero} versamenti`}
            href={conParametri(PERCORSO, {}, { stato: "da_fare", tipo: "versamento", dal: oggi, al: piuGiorni(oggi, 30) })}
          />
        </GruppoKpi>

        <section aria-labelledby="titolo-calendario" className={stili.elenco}>
          <h2 id="titolo-calendario" className="solo-lettori">
            Movimenti in calendario
          </h2>
          <Filtri azione={PERCORSO} etichetta="Filtra il calendario" attivi={attivi} azzera={senzaFiltri} risultati={`${esito.totale} ${cosa}`}>
            <Selezione
              etichetta="Quali"
              nome="stato"
              defaultValue={stato}
              opzioni={FILTRI_CALENDARIO.map((s) => ({ valore: s, etichetta: NOMI_STATI_CALENDARIO[s] }))}
            />
            <Selezione
              etichetta="Tipo"
              nome="tipo"
              vuota="Tutti i tipi"
              defaultValue={tipo ?? ""}
              opzioni={TIPI_FLUSSO.map((t) => ({ valore: t, etichetta: NOMI_TIPI_FLUSSO[t] }))}
            />
            <Selezione
              etichetta="Persona"
              nome="contatto"
              vuota="Tutte le persone"
              defaultValue={contattoId ?? ""}
              opzioni={opzioni.persone.map((p) => ({ valore: p.id, etichetta: p.nome }))}
            />
            <Selezione
              etichetta="Operazione"
              nome="operazione"
              vuota="Tutte le operazioni"
              defaultValue={operazioneId ?? ""}
              opzioni={opzioni.operazioni.map((o) => ({ valore: o.id, etichetta: `${o.codice} · ${o.nome}` }))}
            />
            <CampoData etichetta="Dal" nome="dal" defaultValue={dal ?? ""} />
            <CampoData etichetta="Al" nome="al" defaultValue={al ?? ""} />
          </Filtri>

          {gruppi.length === 0 ? (
            attivi.length > 0 ? (
              <Vuoto
                titolo="Nessun movimento con questi filtri"
                azione={
                  <Pulsante href={senzaFiltri} variante="secondario">
                    Azzera filtri
                  </Pulsante>
                }
              >
                Prova a togliere un filtro o ad allargare le date.
              </Vuoto>
            ) : (
              <Vuoto
                titolo="Niente da fare"
                azione={
                  <Pulsante href={conParametri(PERCORSO, {}, { stato: "tutti" })} variante="secondario">
                    Mostra anche i fatti
                  </Pulsante>
                }
              >
                Nessun versamento, rimborso o distribuzione in calendario. I flussi si aggiungono dalla scheda di ogni posizione; per un
                prestito, dal suo piano.
              </Vuoto>
            )
          ) : (
            <div className={stili.mesi}>
              {gruppi.map((gruppo) => (
                <section key={gruppo.mese} className={stili.mese} aria-labelledby={`mese-${gruppo.mese}`}>
                  <div className={stili.testaMese}>
                    <h3 id={`mese-${gruppo.mese}`}>
                      <Data valore={`${gruppo.mese}-01`} formato="mese" />
                    </h3>
                    <SommeMese mese={sommeDi.get(gruppo.mese)} />
                  </div>
                  <Tabella
                    larga
                    didascalia={`Movimenti di ${formatoMese(`${gruppo.mese}-01`)}`}
                    colonne={colonne(oggi, torna)}
                    righe={gruppo.righe}
                    chiave={(r) => r.flusso.id}
                    evidenzia={(r) => (r.flusso.dataEffettiva === null && r.flusso.dataPrevista < oggi ? "Scaduto" : null)}
                    densa
                  />
                </section>
              ))}
            </div>
          )}

          <p className={stili.legenda}>
            Le somme di ogni mese contano tutti i movimenti del filtro, anche quelli nelle altre pagine: effettivi se fatti, previsti se
            no. Il compenso di gestione è trattenuto dalla quota della persona e non entra nelle somme.
          </p>

          <Paginazione pagina={pagina} totale={esito.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["movimento", "movimenti"]} />
        </section>
      </div>
    </>
  );
}
