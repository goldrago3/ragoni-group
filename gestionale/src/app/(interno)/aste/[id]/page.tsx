// La pagina di un lotto: triage spiegato in parole, condizioni dell'asta, visita e prossima mossa,
// delegato e custode da chiamare, max e limite (con il ricalcolo del max veloce), esiti delle gare
// passate, Note mie, Note AI, documenti (l'avviso di vendita) e storico delle modifiche. Il
// comando principale cambia con il momento: registrare l'esito dopo la gara, promuovere un nuovo,
// riaprire un chiuso, modificare. Il codice dell'immobile porta alla sua scheda.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RIBASSI_MASSIMI } from "@/conti";
import { adesso, dataIso, formatoNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { gareDaRegistrare, schedaLotto, type EsitoRegistrato, type LottoConConti } from "@/server/moduli/aste";
import {
  Assente,
  Avviso,
  CampoImporto,
  Colonne,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStato,
  EtichettaStima,
  Fila,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  MenuAzioni,
  Percentuale,
  Pila,
  Pulsante,
  Riquadro,
  Sezione,
  SeparatoreAzioni,
  Superficie,
  Tabella,
  TESTO_STIMA,
  VoceAzione,
  type Briciola,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { NoteAi } from "../../_parti/NoteAi";
import { SezioneDocumenti } from "../../_parti/documenti/SezioneDocumenti";
import { Storico } from "../../_parti/Storico";
import { cambiaCensimentoAzione, eliminaEsitoAzione, ricalcolaMaxVeloceAzione } from "../azioni";
import { AvvisoParametri, LinkAvviso, PersoneLotto } from "../_parti/parti";
import {
  descriviTriage,
  inCorsa,
  NOMI_CENSIMENTO,
  NOMI_COSA_FATTA,
  NOMI_ESITO,
  NOMI_FONTE_MAX,
  NOMI_MODALITA,
  NOMI_OCCUPAZIONE,
  NOMI_PASSAGGIO,
  NOMI_STATO,
  NOMI_TRIAGE,
  ordinale,
  passaggiDa,
  rientroDi,
  testoProcedura,
} from "../_parti/regole";
import { NOMI_STORICO_LOTTO } from "../tipi";
import stili from "../aste.module.css";

export const metadata: Metadata = { title: "Lotto all'asta" };

/** Il triage in una o due frasi, con i numeri: perché è verde, giallo o grigio, e che cosa manca. */
function SpiegaTriage({ lotto, ribasso }: { lotto: LottoConConti; ribasso: number | null }) {
  const { triage } = lotto;
  const limite = <Importo valore={lotto.prezzoLimite} decimali={0} />;
  const minima = <Importo valore={lotto.offertaMinima} decimali={0} />;
  switch (triage.colore) {
    case "verde":
      return (
        <p className={stili.testo}>
          L&apos;offerta minima di {minima} è entro il nostro prezzo limite di {limite}: si può offrire già al {ordinale(lotto.esperimento)} esperimento.
        </p>
      );
    case "giallo":
      return (
        <p className={stili.testo}>
          Oggi l&apos;offerta minima di {minima} supera il prezzo limite di {limite}. Se l&apos;asta va deserta, con un ribasso del{" "}
          <Percentuale frazione={ribasso} decimali={2} minimiDecimali={0} /> la minima scende a{" "}
          <Importo valore={triage.offertaMinimaDopoUnRibasso} decimali={0} />: rientra al {ordinale(lotto.esperimento + 1)} esperimento.
        </p>
      );
    case "grigio": {
      const rientro = rientroDi(lotto);
      if (!rientro || triage.oltreIlMassimo) {
        return (
          <p className={stili.testo}>
            L&apos;offerta minima di {minima} è troppo lontana dal prezzo limite di {limite}: non rientra nemmeno dopo {RIBASSI_MASSIMI} aste deserte.
          </p>
        );
      }
      return (
        <p className={stili.testo}>
          L&apos;offerta minima di {minima} supera il prezzo limite di {limite}. Servono {rientro.ribassi} ribassi: al {ordinale(rientro.esperimento)}{" "}
          esperimento la minima sarebbe <Importo valore={rientro.offertaMinima} decimali={0} />. Da seguire in watchlist.
        </p>
      );
    }
    default:
      if (lotto.prezzoLimite === null) {
        return (
          <p className={stili.testo}>
            Manca il prezzo limite: con mq e zona il max veloce lo calcola da solo, oppure fai il Calcolo ROI dell&apos;immobile.
          </p>
        );
      }
      if (lotto.offertaMinima === null) {
        return <p className={stili.testo}>Manca l&apos;offerta minima: scrivi il prezzo base dell&apos;avviso con «Modifica».</p>;
      }
      return <p className={stili.testo}>Mancano i parametri delle aste (offerta minima e ribasso): il triage non si calcola.</p>;
  }
}

function colonneEsiti(lottoId: string): Colonna<EsitoRegistrato>[] {
  return [
    {
      chiave: "gara",
      titolo: "Gara",
      principale: true,
      cella: (e) => (
        <span className={stili.procedura}>
          <Data valore={e.dataAsta} />
          <span className={stili.dettaglio}>{ordinale(e.esperimento)} esperimento</span>
        </span>
      ),
    },
    {
      chiave: "esito",
      titolo: "Esito",
      telefono: "testa",
      cella: (e) => <EtichettaStato tono={NOMI_ESITO[e.esito].tono}>{NOMI_ESITO[e.esito].etichetta}</EtichettaStato>,
    },
    { chiave: "base", titolo: "Base", tipo: "numero", cella: (e) => <Importo valore={e.prezzoBase} decimali={0} /> },
    { chiave: "max", titolo: "Nostro max", tipo: "numero", cella: (e) => <Importo valore={e.nostroMax} decimali={0} /> },
    {
      chiave: "aggiudicazione",
      titolo: "Aggiudicazione",
      tipo: "numero",
      cella: (e) => (
        <span className={stili.minima}>
          <Importo valore={e.prezzoAggiudicazione} decimali={0} />
          {e.analisi.percentualeSullaBase !== null ? (
            <span className={stili.triageParola}>
              <Percentuale frazione={e.analisi.percentualeSullaBase} decimali={1} /> sulla base
            </span>
          ) : null}
        </span>
      ),
    },
    {
      chiave: "fatto",
      titolo: "Che cosa abbiamo fatto",
      etichetta: "Che cosa abbiamo fatto",
      cella: (e) => (
        <span className={stili.procedura}>
          <span>{NOMI_COSA_FATTA[e.cosaAbbiamoFatto]}</span>
          {e.note ? <span className={stili.dettaglio}>{e.note}</span> : null}
        </span>
      ),
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (e) => (
        <Dialogo
          titolo={`Togliere l'esito del ${ordinale(e.esperimento)} esperimento?`}
          descrizione="Serve solo per un esito registrato per sbaglio. Il lotto resta com'è adesso: date, base ed esperimento non tornano indietro."
          apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
          azioni={
            <Pulsante type="submit" form={`togli-esito-${e.id}`} variante="pericolo">
              Togli l&apos;esito
            </Pulsante>
          }
        >
          <form id={`togli-esito-${e.id}`} action={eliminaEsitoAzione}>
            <input type="hidden" name="esito" value={e.id} />
            <input type="hidden" name="lotto" value={lottoId} />
            <p>
              L&apos;esito del {e.dataAsta ? <Data valore={e.dataAsta} /> : null} ({NOMI_ESITO[e.esito].etichetta.toLowerCase()}) esce dall&apos;archivio e dalle
              statistiche.
            </p>
          </form>
        </Dialogo>
      ),
    },
  ];
}

/** Un comando del censimento come pulsante: un modulo con un'azione del server, anche senza JavaScript. */
function PulsantePassaggio({ lottoId, verso, etichetta, variante }: { lottoId: string; verso: string; etichetta: string; variante?: "secondario" }) {
  return (
    <form action={cambiaCensimentoAzione} className={stili.menuRiga}>
      <input type="hidden" name="lotto" value={lottoId} />
      <input type="hidden" name="torna" value={`/aste/${lottoId}`} />
      <Pulsante type="submit" name="verso" value={verso} variante={variante}>
        {etichetta}
      </Pulsante>
    </form>
  );
}

export default async function PaginaLotto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const scheda = await schedaLotto(utente, id);
  if (!scheda) notFound();
  const { lotto, esiti, parametri: conti, praticheUltimoVeloce } = scheda;
  const ora = adesso();
  const oggi = dataIso(ora);
  const ribasso = conti.aste?.ribasso ?? null;
  const aperto = lotto.censimento !== "chiuso" && lotto.censimento !== "scartato";
  // L'esito si registra solo per i lotti in corsa: un nuovo o uno scartato si promuove prima.
  const esitoRegistrabile = inCorsa(lotto.censimento);
  const garaPassata = gareDaRegistrare([lotto], ora).length > 0;
  const procedura = testoProcedura(lotto);
  const veloce = lotto.fonteMax === null || lotto.fonteMax === "veloce";
  const passaggi = passaggiDa(lotto.censimento);
  const voceTriage = NOMI_TRIAGE[lotto.triage.colore];
  const scadenza = (valore: string | null) => (aperto ? <DataRelativa valore={valore} tipo="scadenza" oggi={oggi} /> : <Data valore={valore} />);

  const elenco: Briciola =
    lotto.censimento === "promosso"
      ? { etichetta: "Lotti vivi", href: "/aste" }
      : lotto.censimento === "watchlist"
        ? { etichetta: "Watchlist", href: "/aste#watchlist" }
        : { etichetta: "Censimento", href: "/aste/censimento" };

  // Il comando principale del momento.
  const principale =
    lotto.censimento === "chiuso" ? (
      <PulsantePassaggio lottoId={lotto.id} verso="riapri" etichetta={NOMI_PASSAGGIO.riapri.comando} />
    ) : aperto && garaPassata ? (
      <Pulsante href={`/aste/${lotto.id}/esito`} icona="aste">
        Registra l&apos;esito
      </Pulsante>
    ) : lotto.censimento === "nuovo" ? (
      <PulsantePassaggio lottoId={lotto.id} verso="promosso" etichetta={NOMI_PASSAGGIO.promosso.comando} />
    ) : lotto.censimento === "scartato" ? (
      <PulsantePassaggio lottoId={lotto.id} verso="nuovo" etichetta={NOMI_PASSAGGIO.nuovo.comando} />
    ) : (
      <Pulsante href={`/aste/${lotto.id}/modifica`} icona="matita">
        Modifica
      </Pulsante>
    );

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Aste", href: "/aste" }, elenco]}
        sopratitolo={<NomeImmobile beneId={lotto.beneId} codice={lotto.codice} nome={lotto.nome} />}
        titolo={procedura ?? "Lotto all'asta"}
        sottotitolo={
          <Fila spazio="medio">
            <EtichettaStato tono={NOMI_CENSIMENTO[lotto.censimento].tono}>{NOMI_CENSIMENTO[lotto.censimento].etichetta}</EtichettaStato>
            <EtichettaStato tono={NOMI_STATO[lotto.stato].tono}>{NOMI_STATO[lotto.stato].etichetta}</EtichettaStato>
            <span>
              {ordinale(lotto.esperimento)} esperimento{lotto.tribunale ? ` · ${lotto.tribunale}` : ""}
            </span>
          </Fila>
        }
        azioni={
          <form action={cambiaCensimentoAzione} className={stili.menuRiga}>
            <input type="hidden" name="lotto" value={lotto.id} />
            <input type="hidden" name="torna" value={`/aste/${lotto.id}`} />
            <MenuAzioni etichetta="Altri comandi" allinea="destra">
              <VoceAzione href={`/aste/${lotto.id}/modifica`} icona="matita">
                Modifica
              </VoceAzione>
              {esitoRegistrabile ? (
                <VoceAzione href={`/aste/${lotto.id}/esito`} icona="aste">
                  Registra l&apos;esito della gara
                </VoceAzione>
              ) : null}
              <SeparatoreAzioni />
              {passaggi.map((passaggio) => (
                <VoceAzione key={passaggio} type="submit" name="verso" value={passaggio}>
                  {NOMI_PASSAGGIO[passaggio].comando}
                </VoceAzione>
              ))}
              <SeparatoreAzioni />
              <VoceAzione href={`/conti/nuovo?bene=${lotto.beneId}`} icona="cassa">
                Fai il Calcolo ROI
              </VoceAzione>
              <VoceAzione href={`/immobili/${lotto.beneId}`} icona="mercato">
                Scheda dell&apos;immobile
              </VoceAzione>
              {aperto ? (
                <>
                  <SeparatoreAzioni />
                  <VoceAzione href={`/aste/${lotto.id}/scarta`} pericolo>
                    Scarta…
                  </VoceAzione>
                </>
              ) : null}
            </MenuAzioni>
          </form>
        }
        azionePrincipale={principale}
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <AvvisoParametri parametri={conti} />

        {aperto && garaPassata ? (
          <Avviso
            tipo="attenzione"
            titolo="La gara è passata"
            azioni={
              <Pulsante href={`/aste/${lotto.id}/esito`} variante="secondario" dimensione="piccolo">
                Registra l&apos;esito
              </Pulsante>
            }
          >
            La gara del <Data valore={lotto.dataAsta} /> non ha ancora un esito: registralo, così il lotto passa all&apos;archivio o all&apos;esperimento dopo.
          </Avviso>
        ) : null}
        {lotto.censimento === "scartato" ? (
          <Avviso tipo="info" titolo="Lotto scartato">
            {lotto.motivoScarto ?? "Senza motivo."} Resta nel censimento: se cambia qualcosa, rimettilo tra i nuovi.
          </Avviso>
        ) : null}
        {lotto.censimento === "chiuso" ? (
          <Avviso tipo="info" titolo={`Lotto chiuso: ${NOMI_STATO[lotto.stato].etichetta.toLowerCase()}`}>
            Non è più tra i lotti vivi né nel calendario; l&apos;esito è nell&apos;archivio. Se la procedura riparte, riaprilo.
          </Avviso>
        ) : null}

        <GruppoKpi etichetta="Il lotto in numeri">
          <Kpi
            etichetta="Offerta minima"
            valore={<Importo valore={lotto.offertaMinima} decimali={0} />}
            tono={voceTriage.tono}
            giudizio={descriviTriage(lotto.triage, lotto)}
            nota={
              <>
                Base <Importo valore={lotto.prezzoBase} decimali={0} />
              </>
            }
          />
          <Kpi
            etichetta="Prezzo limite"
            valore={<Importo valore={lotto.prezzoLimite} decimali={0} />}
            nota={lotto.fonteMax ? `Dal ${NOMI_FONTE_MAX[lotto.fonteMax]}` : "Mancante"}
            stima
          />
          <Kpi
            etichetta="Offerta max"
            valore={<Importo valore={lotto.offertaMax} decimali={0} />}
            nota={lotto.fonteMax ? `Dal ${NOMI_FONTE_MAX[lotto.fonteMax]}` : "Mancante"}
            stima
          />
          <Kpi etichetta="Data dell'asta" valore={<Data valore={lotto.dataAsta} />} nota={lotto.dataAsta ? <DataRelativa valore={lotto.dataAsta} oggi={oggi} mostraData={false} /> : "Da fissare"} />
        </GruppoKpi>

        <Colonne schema="2-1">
          <Pila spazio="sezioni">
            <Sezione titolo="Triage" descrizione={`Offerta minima rispetto al nostro prezzo limite, con il ribasso dei parametri. ${TESTO_STIMA}.`}>
              <Pila spazio="stretto">
                {/* Nel suo blocco: dentro la Pila l'etichetta si allargherebbe a tutta la riga. */}
                <div>
                  <EtichettaStato tono={voceTriage.tono}>{descriviTriage(lotto.triage, lotto)}</EtichettaStato>
                </div>
                <SpiegaTriage lotto={lotto} ribasso={ribasso} />
              </Pila>
            </Sezione>

            <Sezione titolo="L'asta">
              <ElencoDati colonne={2}>
                <Dato termine="Procedura">{procedura ?? <Assente />}</Dato>
                <Dato termine="Tribunale">{lotto.tribunale ?? <Assente />}</Dato>
                <Dato termine="Esperimento">{ordinale(lotto.esperimento)}</Dato>
                <Dato termine="Modalità">{lotto.modalita ? NOMI_MODALITA[lotto.modalita] : <Assente />}</Dato>
                <Dato termine="Prezzo base" numero>
                  <Importo valore={lotto.prezzoBase} decimali={0} />
                </Dato>
                <Dato termine="Offerta minima" numero>
                  <Importo valore={lotto.offertaMinima} decimali={0} />
                </Dato>
                <Dato termine="Rilancio minimo" numero>
                  <Importo valore={lotto.rilancioMinimo} decimali={0} />
                </Dato>
                <Dato termine="Cauzione" numero>
                  <Percentuale frazione={lotto.cauzionePercentuale === null ? null : lotto.cauzionePercentuale / 100} decimali={2} minimiDecimali={0} />
                </Dato>
                <Dato termine="Termine per le offerte" nota={lotto.termineOfferte ? <Data valore={lotto.termineOfferte} formato="data-ora" /> : undefined}>
                  {scadenza(lotto.termineOfferte)}
                </Dato>
                <Dato termine="Data dell'asta" nota={lotto.dataAsta ? <Data valore={lotto.dataAsta} formato="data-ora" /> : undefined}>
                  {lotto.dataAsta ? <DataRelativa valore={lotto.dataAsta} oggi={oggi} /> : <Assente />}
                </Dato>
                <Dato termine="Avviso di vendita" largo>
                  <LinkAvviso link={lotto.link} />
                </Dato>
              </ElencoDati>
            </Sezione>

            <Sezione
              titolo="Esiti delle gare"
              descrizione="Le gare passate di questo lotto: vanno anche nell'archivio e nelle statistiche."
              azioni={
                esitoRegistrabile ? (
                  <Pulsante href={`/aste/${lotto.id}/esito`} variante="secondario" dimensione="piccolo" icona="piu">
                    Registra l&apos;esito
                  </Pulsante>
                ) : undefined
              }
            >
              <Tabella
                didascalia={`Esiti delle gare di ${lotto.codice}`}
                colonne={colonneEsiti(lotto.id)}
                righe={esiti}
                chiave={(e) => e.id}
                larga
                vuoto={<p className={stili.oppure}>Nessuna gara registrata: dopo la gara, registra com&apos;è finita.</p>}
              />
            </Sezione>

            <Sezione
              titolo="Note mie"
              descrizione={utente.eAdmin ? "Le scrivi solo tu, dal modulo del lotto; i soci le leggono." : "Le scrive l'amministratore; qui si leggono."}
              azioni={
                utente.eAdmin ? (
                  <Pulsante href={`/aste/${lotto.id}/modifica#campo-noteMie`} variante="filo" dimensione="piccolo" icona="matita">
                    Scrivi
                  </Pulsante>
                ) : undefined
              }
            >
              {lotto.noteMie ? <p className={stili.noteMie}>{lotto.noteMie}</p> : <Assente />}
            </Sezione>

            <NoteAi utente={utente} legame={{ beneId: lotto.beneId }} />
            <SezioneDocumenti
              utente={utente}
              legame={{ beneId: lotto.beneId }}
              percorso={`/aste/${lotto.id}`}
              titolo="Documenti dell'asta"
              tipoPredefinito="avviso_vendita"
            />
            <Storico utente={utente} tabella="lotti" rigaId={lotto.id} nomi={NOMI_STORICO_LOTTO} />
          </Pila>

          <Pila spazio="largo">
            <Riquadro titolo="Visita e prossima mossa">
              <ElencoDati>
                <Dato termine="Visita da chiedere entro">{lotto.visita ? <Data valore={lotto.visitaEntro} /> : scadenza(lotto.visitaEntro)}</Dato>
                <Dato termine="Visita fissata" nota={lotto.visita ? <Data valore={lotto.visita} formato="data-ora" /> : undefined}>
                  {lotto.visita ? <DataRelativa valore={lotto.visita} oggi={oggi} /> : <Assente />}
                </Dato>
                <Dato termine="Prossima mossa">{lotto.prossimaMossa ?? <Assente />}</Dato>
                <Dato termine="Quando">{scadenza(lotto.quando)}</Dato>
              </ElencoDati>
            </Riquadro>

            <Riquadro titolo="Delegato e custode">
              <PersoneLotto delegato={lotto.delegato} custode={lotto.custode} />
            </Riquadro>

            <Riquadro
              titolo="Max e limite"
              piede={
                <p className={stili.oppure}>
                  <EtichettaStima />
                  {conti.diEsempio.maxVeloce && lotto.fonteMax === "veloce" ? " · Calcolati con parametri di esempio." : null}
                </p>
              }
            >
              <Pila spazio="medio">
                <ElencoDati>
                  <Dato termine="Offerta max" numero>
                    <Importo valore={lotto.offertaMax} decimali={0} />
                  </Dato>
                  <Dato termine="Prezzo limite" numero>
                    <Importo valore={lotto.prezzoLimite} decimali={0} />
                  </Dato>
                  <Dato termine="Da dove vengono">{lotto.fonteMax ? NOMI_FONTE_MAX[lotto.fonteMax] : <Assente />}</Dato>
                  <Dato termine="Aggiornati il">
                    <Data valore={lotto.maxAggiornatoIl} />
                  </Dato>
                </ElencoDati>
                {veloce && lotto.mq !== null && lotto.zona ? (
                  <form action={ricalcolaMaxVeloceAzione} className={stili.ricalcolo}>
                    <input type="hidden" name="lotto" value={lotto.id} />
                    <CampoImporto
                      nome="pratiche"
                      etichetta="Tecnico e pratiche"
                      defaultValue={praticheUltimoVeloce === null ? "" : formatoNumero(praticheUltimoVeloce, { decimali: 2, minimiDecimali: 0 })}
                      aiuto="Vuoto: non indicate."
                      facoltativo
                    />
                    <Pulsante type="submit" variante="secondario">
                      Ricalcola il max veloce
                    </Pulsante>
                  </form>
                ) : veloce ? (
                  <p className={stili.oppure}>Per il max veloce servono mq e zona: aggiungili con «Modifica».</p>
                ) : (
                  <p className={stili.oppure}>Vengono dal {lotto.fonteMax ? NOMI_FONTE_MAX[lotto.fonteMax] : "Calcolo ROI"}: il max veloce non li sovrascrive.</p>
                )}
                <Pulsante href={`/conti/nuovo?bene=${lotto.beneId}`} variante="filo" icona="cassa">
                  Fai il Calcolo ROI
                </Pulsante>
              </Pila>
            </Riquadro>

            <Riquadro
              titolo="Immobile"
              piede={
                <Pulsante href={`/immobili/${lotto.beneId}`} variante="filo" icona="mercato">
                  Apri la scheda dell&apos;immobile
                </Pulsante>
              }
            >
              <ElencoDati>
                <Dato termine="Mq commerciali" numero>
                  <Superficie mq={lotto.mq} />
                </Dato>
                <Dato termine="€/mq alla minima" numero>
                  <Importo valore={lotto.euroMqMinima} alMq />
                </Dato>
                <Dato termine="Zona">{lotto.zona ?? <Assente />}</Dato>
                <Dato termine="Occupazione">{lotto.occupazione ? NOMI_OCCUPAZIONE[lotto.occupazione] : <Assente />}</Dato>
              </ElencoDati>
            </Riquadro>
          </Pila>
        </Colonne>
      </div>
    </>
  );
}
