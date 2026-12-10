// La scheda di una posizione: il capitale di una persona in una sola operazione. Condizioni del
// contratto; rendiconto dai movimenti registrati (fondo bianco); stime all'avvio e in vigore con
// la previsione nei due scenari (fondo carta: una stima non sta mai accanto a un dato realizzato);
// piano del prestito dal motore dei conti; flussi in calendario con i comandi; storico.
// Una bozza si firma da qui (stime all'avvio) o si cancella; una firmata si aggiorna (stime a
// ogni rendiconto) e, quando finisce, si segna rimborsata o chiusa.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso, formatoData } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { schedaPosizione } from "@/server/moduli/investitori";
import {
  Assente,
  Avviso,
  Data,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStima,
  Importo,
  IntestazionePagina,
  MenuAzioni,
  Numero,
  Percentuale,
  Pulsante,
  Riquadro,
  SeparatoreAzioni,
  Sezione,
  Tabella,
  VoceAzione,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../../_parti/Storico";
import { cambiaStatoPosizioneAzione, eliminaPosizioneAzione, generaFlussiAzione } from "../../azioni";
import { ComandiFlusso, EtichettaFlusso, EtichettaPosizione, NomeOperazione, NomePersona, ValoreStima } from "../../parti";
import {
  annualizzatoDaMostrare,
  DESCRIZIONE_VOCI,
  dettaglioFormula,
  NOMI_FORMULE,
  NOMI_PERIODICITA,
  NOMI_TIPI_FLUSSO,
  VOCI_PER_FORMULA,
  VOCI_STIMA,
  type Flusso,
  type PianoPosizione,
  type Stima,
  type StimeInVigore,
  type VoceStima,
} from "../../valori";
import stili from "../../investitori.module.css";

export const metadata: Metadata = { title: "Posizione" };

const COMANDI_STATO = {
  attiva: "Rimetti attiva",
  rimborsata: "Segna rimborsata",
  chiusa: "Segna chiusa",
} as const;

const NOMI_STORICO: Readonly<Record<string, string>> = {
  formula: "Formula",
  capitale: "Capitale",
  tasso_annuo: "Tasso annuo",
  periodicita_interessi: "Periodicità degli interessi",
  quota_utile: "Quota dell'utile",
  compenso_percentuale: "Compenso in percentuale",
  compenso_fisso: "Compenso fisso",
  data_inizio: "Data di inizio",
  scadenza: "Scadenza",
  stato: "Stato",
  contratto_id: "Contratto",
  note: "Note",
  // Le note interne stanno in posizioni_note (migrazione 0019): il loro campo è «testo».
  testo: "Note",
};

type RigaPiano = NonNullable<PianoPosizione["piano"]>["righe"][number];

const COLONNE_PIANO: Colonna<RigaPiano>[] = [
  { chiave: "numero", titolo: "Rata", principale: true, cella: (r) => `Rata ${r.numero}` },
  { chiave: "data", titolo: "Data", cella: (r) => <Data valore={r.data} /> },
  { chiave: "interessi", titolo: "Interessi", tipo: "numero", cella: (r) => <Importo valore={r.quotaInteressi} decimali={2} /> },
  { chiave: "capitale", titolo: "Capitale", tipo: "numero", cella: (r) => <Importo valore={r.quotaCapitale} decimali={2} /> },
  { chiave: "totale", titolo: "Totale", tipo: "numero", cella: (r) => <Importo valore={r.totale} decimali={2} /> },
];

function colonneFlussi(oggi: string, firmata: boolean, torna: string, codice: string): Colonna<Flusso>[] {
  return [
    {
      chiave: "tipo",
      titolo: "Flusso",
      principale: true,
      cella: (f) => (
        <span className={stili.flusso}>
          {NOMI_TIPI_FLUSSO[f.tipo]}
          {f.note ? <span className={stili.dettagli}>{f.note}</span> : null}
        </span>
      ),
    },
    { chiave: "prevista", titolo: "Data prevista", larghezza: "stretta", cella: (f) => <Data valore={f.dataPrevista} /> },
    { chiave: "previsto", titolo: "Importo previsto", tipo: "numero", cella: (f) => <Importo valore={f.importoPrevisto} decimali={2} /> },
    { chiave: "stato", titolo: "Stato", telefono: "testa", larghezza: "stretta", cella: (f) => <EtichettaFlusso flusso={f} oggi={oggi} /> },
    { chiave: "effettiva", titolo: "Data effettiva", larghezza: "stretta", cella: (f) => (f.dataEffettiva ? <Data valore={f.dataEffettiva} /> : <Assente />) },
    {
      chiave: "effettivo",
      titolo: "Importo effettivo",
      tipo: "numero",
      cella: (f) => (f.importoEffettivo !== null ? <Importo valore={f.importoEffettivo} decimali={2} /> : <Assente />),
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (f) => (
        <ComandiFlusso
          flusso={f}
          firmata={firmata}
          torna={torna}
          descrizione={`${NOMI_TIPI_FLUSSO[f.tipo].toLowerCase()} del ${formatoData(f.dataPrevista)} in ${codice}`}
        />
      ),
    },
  ];
}

function colonneStime(inVigore: StimeInVigore, avvio: StimeInVigore): Colonna<VoceStima>[] {
  const aggiornata = (voce: VoceStima): Stima | null => {
    const corrente = inVigore[voce];
    return corrente && corrente.id !== avvio[voce]?.id ? corrente : null;
  };
  return [
    {
      chiave: "voce",
      titolo: "Voce",
      principale: true,
      cella: (voce) => (
        <span className={stili.formula}>
          {DESCRIZIONE_VOCI[voce].etichetta}
          <span className={stili.dettagli}>{DESCRIZIONE_VOCI[voce].aiuto}</span>
        </span>
      ),
    },
    { chiave: "avvioPeggiore", titolo: "All'avvio: peggiore", tipo: "numero", cella: (voce) => <ValoreStima voce={voce} valore={avvio[voce]?.peggiore} /> },
    { chiave: "avvioTarget", titolo: "All'avvio: target", tipo: "numero", cella: (voce) => <ValoreStima voce={voce} valore={avvio[voce]?.target} /> },
    { chiave: "oraPeggiore", titolo: "In vigore: peggiore", tipo: "numero", cella: (voce) => <ValoreStima voce={voce} valore={inVigore[voce]?.peggiore} /> },
    { chiave: "oraTarget", titolo: "In vigore: target", tipo: "numero", cella: (voce) => <ValoreStima voce={voce} valore={inVigore[voce]?.target} /> },
    {
      chiave: "dal",
      titolo: "Aggiornata",
      larghezza: "stretta",
      cella: (voce) => {
        const stima = aggiornata(voce);
        if (stima) return <Data valore={stima.validaDal} />;
        return inVigore[voce] ? <span className={stili.dettagli}>all&apos;avvio</span> : <Assente />;
      },
    },
  ];
}

export default async function PaginaPosizione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaPosizione(utente, id);
  if (!scheda) notFound(); // non esiste, o chi chiede non la può vedere: per l'utente è uguale
  const { posizione: p, rendiconto: r, flussi, previsione, pianoPosizione } = scheda;
  const oggi = dataIso(adesso());
  const base = `/investitori/posizioni/${p.id}`;
  const bozza = p.stato === "bozza";
  const prestito = p.formula === "prestito";
  const pianoPronto = prestito && pianoPosizione.piano !== null;
  const conRate = flussi.some((f) => f.tipo === "interessi" || f.tipo === "rimborso_capitale");
  const vociStime = VOCI_STIMA.filter((voce) => VOCI_PER_FORMULA[p.formula].includes(voce) || scheda.stimeInVigore[voce] !== undefined);
  const durata = r.mesi;
  // Lo stesso annualizzato delle altre pagine: solo da tre mesi in su (valori.ts).
  const annualizzatoRealizzato = annualizzatoDaMostrare(r.rendimento, durata);

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Soci e investitori", href: "/investitori" },
          { etichetta: p.contattoNome, href: `/investitori/${p.contattoId}` },
        ]}
        sopratitolo={`Posizione · ${NOMI_FORMULE[p.formula]}`}
        titolo={`${p.contattoNome} in ${p.operazioneCodice}`}
        sottotitolo={p.operazioneNome}
        azioni={
          <form action={cambiaStatoPosizioneAzione}>
            <input type="hidden" name="id" value={p.id} />
            <MenuAzioni etichetta="Altri comandi">
              <VoceAzione href={`${base}/modifica`} icona="matita">
                Modifica le condizioni
              </VoceAzione>
              <VoceAzione href={`${base}/flussi/nuovo`} icona="piu">
                Aggiungi un flusso
              </VoceAzione>
              {pianoPronto && !conRate ? (
                <VoceAzione type="submit" formAction={generaFlussiAzione} icona="calendario">
                  Metti in calendario il piano
                </VoceAzione>
              ) : null}
              {bozza ? null : (
                <>
                  <SeparatoreAzioni />
                  {(["attiva", "rimborsata", "chiusa"] as const)
                    .filter((stato) => stato !== p.stato)
                    .map((stato) => (
                      <VoceAzione key={stato} type="submit" name="stato" value={stato}>
                        {COMANDI_STATO[stato]}
                      </VoceAzione>
                    ))}
                  <VoceAzione href={`${base}/stime`}>Storico delle stime</VoceAzione>
                </>
              )}
              <SeparatoreAzioni />
              <VoceAzione href={`/investitori/operazioni/${p.operazioneId}`} icona="operazioni">
                Rendiconto dell&apos;operazione
              </VoceAzione>
              <VoceAzione href={`/investitori/${p.contattoId}`} icona="utente">
                Tutte le posizioni di {p.contattoNome}
              </VoceAzione>
            </MenuAzioni>
          </form>
        }
        azionePrincipale={
          bozza ? (
            <Pulsante href={`${base}/firma`}>Firma la posizione</Pulsante>
          ) : (
            <Pulsante href={`${base}/stime`} icona="matita">
              Aggiorna le stime
            </Pulsante>
          )
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {bozza ? (
          <Avviso
            tipo="attenzione"
            titolo={`Bozza: ${p.contattoNome} non la vede ancora`}
            azioni={
              <>
                <Pulsante href={`${base}/firma`}>Firma la posizione</Pulsante>
                <Dialogo
                  titolo="Cancellare questa bozza?"
                  descrizione="Non si può annullare."
                  apri={{ etichetta: "Cancella la bozza", variante: "pericolo" }}
                  azioni={
                    <Pulsante type="submit" form="modulo-elimina-posizione" variante="pericolo">
                      Cancella la bozza
                    </Pulsante>
                  }
                >
                  <form id="modulo-elimina-posizione" action={eliminaPosizioneAzione}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="torna" value={`/investitori/${p.contattoId}`} />
                    <p>
                      Si cancellano la posizione di {p.contattoNome} in {p.operazioneCodice}
                      {flussi.length > 0 ? ` e ${flussi.length === 1 ? "il suo flusso" : `i suoi ${flussi.length} flussi`} in calendario` : ""}.
                    </p>
                  </form>
                </Dialogo>
              </>
            }
          >
            Si firma quando è firmato il contratto: alla firma si scrivono le stime all&apos;avvio, peggiore e target per ogni voce, che
            poi non cambiano più. Su una bozza non si segnano pagamenti.
          </Avviso>
        ) : null}

        <Sezione titolo="Condizioni" azioni={<EtichettaPosizione stato={p.stato} />}>
          <ElencoDati colonne={2} etichetta="Condizioni della posizione">
            <Dato termine="Persona">
              <NomePersona id={p.contattoId} nome={p.contattoNome} />
            </Dato>
            <Dato termine="Operazione">
              <NomeOperazione id={p.operazioneId} codice={p.operazioneCodice} nome={p.operazioneNome} />
            </Dato>
            <Dato termine="Formula" nota={dettaglioFormula(p)}>
              {NOMI_FORMULE[p.formula]}
            </Dato>
            <Dato termine="Capitale" numero>
              <Importo valore={p.capitale} decimali={2} />
            </Dato>
            {prestito ? (
              <>
                <Dato termine="Tasso annuo" numero>
                  {p.tassoAnnuo !== null ? <Percentuale frazione={p.tassoAnnuo} decimali={2} minimiDecimali={0} /> : <Assente />}
                </Dato>
                <Dato termine="Interessi">{p.periodicitaInteressi ? NOMI_PERIODICITA[p.periodicitaInteressi] : <Assente />}</Dato>
              </>
            ) : (
              <Dato termine="Quota dell'utile" numero>
                {p.quotaUtile !== null ? (
                  <Percentuale frazione={p.quotaUtile} decimali={2} minimiDecimali={0} />
                ) : p.formula === "conto_investitore" ? (
                  "Tutto l'utile"
                ) : (
                  <Assente />
                )}
              </Dato>
            )}
            {p.formula === "conto_investitore" ? (
              <Dato termine="Compenso di gestione" nota="Trattenuto dalla sua quota dell'utile, a favore di Ragoni Group">
                {p.compensoPercentuale !== null ? (
                  <>
                    <Percentuale frazione={p.compensoPercentuale} decimali={2} minimiDecimali={0} /> dell&apos;utile
                  </>
                ) : p.compensoFisso !== null ? (
                  <>
                    <Importo valore={p.compensoFisso} decimali={2} /> fisso
                  </>
                ) : (
                  <Assente />
                )}
              </Dato>
            ) : null}
            <Dato termine="Data di inizio">{p.dataInizio ? <Data valore={p.dataInizio} /> : <Assente />}</Dato>
            <Dato termine="Scadenza" nota={pianoPosizione.mesi !== null ? `${pianoPosizione.mesi} mesi dall'inizio` : undefined}>
              {p.scadenza ? <Data valore={p.scadenza} /> : <Assente />}
            </Dato>
            <Dato termine="Contratto" nota={scheda.contratto ? undefined : "Si collega dalla modifica, tra i contratti della persona o dell'operazione"}>
              {scheda.contratto ? <a href={`/documenti/${scheda.contratto.id}/apri`}>{scheda.contratto.titolo}</a> : <Assente />}
            </Dato>
            <Dato termine="Note" largo>
              {p.note ? <p className={stili.nota}>{p.note}</p> : <Assente />}
            </Dato>
          </ElencoDati>
        </Sezione>

        <Sezione titolo="Rendiconto" descrizione="Dai movimenti registrati, con data e importo veri. Importi lordi.">
          <ElencoDati colonne={2} etichetta="Rendiconto della posizione">
            <Dato
              termine="Versato"
              numero
              nota={
                r.daVersare > 0 ? (
                  <>
                    Ancora da versare: <Importo valore={r.daVersare} decimali={2} />
                  </>
                ) : undefined
              }
            >
              <Importo valore={r.versato} decimali={2} />
            </Dato>
            <Dato termine="Capitale rimborsato" numero>
              <Importo valore={r.restituito} decimali={2} />
            </Dato>
            {prestito ? (
              <Dato termine="Interessi ricevuti" numero>
                <Importo valore={r.interessi} decimali={2} />
              </Dato>
            ) : (
              <Dato termine="Utile ricevuto" numero>
                <Importo valore={r.utile} decimali={2} />
              </Dato>
            )}
            {p.formula === "conto_investitore" ? (
              <Dato termine="Compenso di gestione trattenuto" numero nota="Non è un incasso per la persona">
                <Importo valore={r.compensoTrattenuto} decimali={2} />
              </Dato>
            ) : null}
            <Dato termine="Ricevuto in tutto" numero nota="Capitale, interessi e utile">
              <Importo valore={r.ricevuto} decimali={2} />
            </Dato>
            <Dato termine="Capitale in corso" numero nota="Versato e non ancora rimborsato">
              <Importo valore={r.capitaleInCorso} decimali={2} />
            </Dato>
            <Dato
              termine="Rendimento realizzato"
              numero
              nota={
                r.rendimento && durata !== null ? (
                  <>
                    In <Numero valore={durata} decimali={1} /> mesi
                    {annualizzatoRealizzato !== null ? (
                      <>
                        ; annualizzato <Percentuale frazione={annualizzatoRealizzato} decimali={1} />
                      </>
                    ) : null}
                  </>
                ) : r.conclusa ? undefined : (
                  "Si conta a posizione conclusa"
                )
              }
            >
              {r.rendimento?.rendimento !== null && r.rendimento?.rendimento !== undefined ? (
                <Percentuale frazione={r.rendimento.rendimento} decimali={1} />
              ) : (
                <Assente />
              )}
            </Dato>
            <Dato termine="Imposte" nota="Interessi e utile sono lordi: il trattamento fiscale dipende dalla persona e lo decide il commercialista.">
              <span>
                Non calcolate qui <EtichettaStima />
              </span>
            </Dato>
          </ElencoDati>
        </Sezione>

        <Riquadro
          titolo="Stime e previsione"
          variante="carta"
          azioni={
            bozza ? null : (
              <Pulsante href={`${base}/stime`} variante="secondario" dimensione="piccolo">
                Aggiorna le stime
              </Pulsante>
            )
          }
        >
          {scheda.stime.length === 0 ? (
            <Vuoto
              titolo={bozza ? "Le stime si scrivono alla firma" : "Nessuna stima scritta"}
              compatto
              azione={
                <Pulsante href={bozza ? `${base}/firma` : `${base}/stime`} variante="secondario">
                  {bozza ? "Firma con le stime all'avvio" : "Scrivi le stime"}
                </Pulsante>
              }
            >
              Ogni voce ha due valori, peggiore e target. All&apos;avvio si fissano e non cambiano più; poi si aggiornano a ogni rendiconto.
            </Vuoto>
          ) : (
            <Tabella
              didascalia="Stime della posizione: all'avvio e in vigore"
              colonne={colonneStime(scheda.stimeInVigore, scheda.stimeAvvio)}
              righe={vociStime}
              chiave={(voce) => voce}
              suTelefono="schede"
            />
          )}

          {previsione?.peggiore && previsione.target ? (
            <dl className={stili.scenari}>
              {(["peggiore", "target"] as const).map((scenario) => {
                const valore = previsione[scenario];
                if (!valore) return null;
                const contratto = previsione.fonte === "contratto";
                const annualizzato = annualizzatoDaMostrare(valore.rendimento, valore.mesi);
                return (
                  <div key={scenario} className={stili.scenario}>
                    <dt>{contratto ? (scenario === "peggiore" ? "Dal contratto" : "Uguale nei due scenari") : scenario === "peggiore" ? "Peggiore" : "Target"}</dt>
                    <dd>
                      <Importo valore={valore.guadagno} decimali={0} segno />
                    </dd>
                    <dd className={stili.dettagli}>
                      Rendimento <Percentuale frazione={valore.rendimento.rendimento} decimali={1} />
                      {valore.mesi === null ? null : valore.mesi === 1 ? (
                        " in 1 mese"
                      ) : (
                        <>
                          {" "}
                          in <Numero valore={valore.mesi} decimali={0} /> mesi
                        </>
                      )}
                      {contratto && p.tassoAnnuo !== null ? (
                        <>
                          , al tasso annuo del contratto (<Percentuale frazione={p.tassoAnnuo} decimali={2} minimiDecimali={0} />)
                        </>
                      ) : annualizzato !== null ? (
                        <>
                          , annualizzato <Percentuale frazione={annualizzato} decimali={1} />
                        </>
                      ) : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ) : null}

          <div className={stili.legenda}>
            <p>
              Da ricevere secondo il calendario: <Importo valore={r.daRicevere} decimali={2} /> (rimborsi, interessi e utile non ancora pagati).
            </p>
            <p>
              {previsione?.fonte === "contratto"
                ? "Previsione dal contratto: interessi al tasso fisso per la durata, sul capitale. "
                : "Previsione dalle stime in vigore: guadagno di interessi e utile sul capitale versato. "}
              Sono stime, non promesse di rendimento. Sotto i tre mesi il rendimento non si porta all&apos;anno: direbbe poco.
            </p>
          </div>
        </Riquadro>

        {prestito ? (
          <Sezione
            titolo="Piano del prestito"
            descrizione="Dal motore dei conti: interessi alle date del contratto e capitale alla scadenza."
            azioni={
              pianoPronto && !conRate ? (
                <form action={generaFlussiAzione}>
                  <input type="hidden" name="id" value={p.id} />
                  <Pulsante type="submit" variante="secondario" icona="calendario">
                    Metti in calendario
                  </Pulsante>
                </form>
              ) : null
            }
          >
            {pianoPosizione.piano ? (
              <Tabella
                didascalia={`Piano del prestito: ${pianoPosizione.piano.righe.length} rate`}
                colonne={COLONNE_PIANO}
                righe={pianoPosizione.piano.righe}
                chiave={(riga) => String(riga.numero)}
                densa
                totali={{
                  interessi: <Importo valore={pianoPosizione.piano.totaleInteressi} decimali={2} />,
                  capitale: <Importo valore={pianoPosizione.piano.totaleCapitale} decimali={2} />,
                  totale: <Importo valore={pianoPosizione.piano.totale} decimali={2} />,
                }}
              />
            ) : (
              <Avviso
                tipo="info"
                titolo="Il piano non si può ancora calcolare"
                azioni={
                  <Pulsante href={`${base}/modifica`} variante="secondario" icona="matita">
                    Completa le condizioni
                  </Pulsante>
                }
              >
                {pianoPosizione.motivo ?? "Mancano dati del contratto."}
              </Avviso>
            )}
          </Sezione>
        ) : null}

        <Sezione
          titolo="Flussi in calendario"
          descrizione="Versamenti, rimborsi, interessi e utile: previsti e fatti. Un flusso si segna fatto quando il denaro passa davvero."
          azioni={
            <Pulsante href={`${base}/flussi/nuovo`} variante="secondario" icona="piu">
              Aggiungi un flusso
            </Pulsante>
          }
        >
          <Tabella
            didascalia={`Flussi della posizione di ${p.contattoNome} in ${p.operazioneCodice}`}
            colonne={colonneFlussi(oggi, !bozza, base, p.operazioneCodice)}
            righe={flussi}
            chiave={(f) => f.id}
            evidenzia={(f) => (f.dataEffettiva === null && f.dataPrevista < oggi ? "Scaduto" : null)}
            vuoto={
              <Vuoto
                titolo="Nessun flusso in calendario"
                compatto
                azione={
                  <Pulsante href={`${base}/flussi/nuovo`} variante="secondario" icona="piu">
                    Aggiungi un flusso
                  </Pulsante>
                }
              >
                {pianoPronto
                  ? "Per un prestito il calendario si fa dal piano: «Metti in calendario» qui sopra."
                  : "Aggiungi il versamento e, quando si conoscono, rimborsi e distribuzioni dell'utile."}
              </Vuoto>
            }
            nota={bozza ? <p className={stili.legenda}>Sulla bozza i flussi sono solo previsti: si segnano fatti dopo la firma.</p> : undefined}
          />
        </Sezione>

        <Storico utente={utente} tabella={["posizioni", "posizioni_note"]} rigaId={p.id} nomi={NOMI_STORICO} />
      </div>
    </>
  );
}
