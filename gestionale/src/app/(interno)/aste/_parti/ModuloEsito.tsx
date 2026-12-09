"use client";
// L'esito della gara di un lotto vivo o in watchlist. Si mostrano solo i campi che servono:
// il prezzo di aggiudicazione se è aggiudicata, come prosegue se non lo è, la nostra offerta se
// l'abbiamo fatta. Accanto, che cosa succede dopo: la percentuale sulla base e il confronto col
// nostro max (analizzaEsitoAsta del motore), oppure il nuovo esperimento con base ribassata,
// offerta minima e triage, con le frazioni dei parametri in vigore. Le proposte vengono da
// prossimoEsperimento, la stessa funzione che usa il server, che poi rifà tutto.
import { startTransition, useActionState, useMemo, useState, type FormEvent } from "react";
import { analizzaEsitoAsta, triageAsta } from "@/conti";
import { leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  BarraAzioni,
  CampoData,
  CampoImporto,
  CampoNumero,
  Dato,
  ElencoDati,
  EtichettaStato,
  EtichettaStima,
  GrigliaCampi,
  Gruppo,
  Importo,
  Percentuale,
  Pulsante,
  Scelta,
  Selezione,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { registraEsitoAzione } from "../azioni";
import { NOMI_CAMPI_ESITO } from "../tipi";
import {
  COSE_FATTE,
  descriviTriage,
  ESITI,
  ESITI_AGGIUDICATI,
  ESITI_RINVIO,
  NOMI_COSA_FATTA,
  NOMI_ESITO,
  NOMI_TRIAGE,
  nomeSeguito,
  ordinale,
  prossimoEsperimento,
  SEGUITI,
  type EsitoGara,
  type Seguito,
} from "./regole";
import stili from "../aste.module.css";

export interface LottoDellEsito {
  id: string;
  esperimento: number;
  prezzoBase: number | null;
  offertaMinima: number | null;
  offertaMax: number | null;
  prezzoLimite: number | null;
  mq: number | null;
}

export interface ModuloEsitoProps {
  lotto: LottoDellEsito;
  /** La data della gara per il campo (AAAA-MM-GG, giorno di Roma); vuota se il lotto non l'aveva. */
  dataGara: string;
  /** Dove sta il lotto adesso (vivi o watchlist): di norma ci resta, se l'asta non è aggiudicata. */
  dove: Exclude<Seguito, "chiudi">;
  /** Offerta minima come frazione della base e ribasso, dai parametri in vigore (null se mancano). */
  frazioneMinima: number | null;
  ribasso: number | null;
  annulla: string;
}

const DESCRIZIONI_ESITO: Record<EsitoGara, string> = {
  aggiudicato_noi: "Il lotto si chiude: l'immobile è nostro.",
  aggiudicato_altri: "Il lotto si chiude; resta l'esito per le statistiche.",
  deserta: "Nessuna offerta valida: si passa all'esperimento dopo, col ribasso.",
  rinviata: "La gara si terrà un altro giorno: stesso esperimento.",
  sospesa: "La procedura è sospesa: stesso esperimento quando riparte.",
};

function eEsito(valore: string): valore is EsitoGara {
  return (ESITI as readonly string[]).includes(valore);
}

function eSeguito(valore: string): valore is Seguito {
  return (SEGUITI as readonly string[]).includes(valore);
}

/** Un numero scritto all'italiana; vuoto o scritto male = mancante (poi lo dice il server). */
function numero(testo: string): number | null {
  return testo.trim() === "" ? null : leggiNumero(testo);
}

export function ModuloEsito({ lotto, dataGara, dove, frazioneMinima, ribasso, annulla }: ModuloEsitoProps) {
  const [stato, invia, inAttesa] = useActionState(registraEsitoAzione, STATO_VUOTO);
  const [esito, setEsito] = useState<EsitoGara | null>(null);
  const [seguito, setSeguito] = useState<Seguito>(dove);
  const [cosa, setCosa] = useState("");
  const [aggiudicazione, setAggiudicazione] = useState("");
  const [nuovaBase, setNuovaBase] = useState("");
  const [nuovaMinima, setNuovaMinima] = useState("");
  const errore = (nome: string) => stato.errori?.[nome];

  const aggiudicata = esito !== null && ESITI_AGGIUDICATI.includes(esito);
  const rinvio = esito !== null && ESITI_RINVIO.includes(esito);
  const prosegue = esito !== null && !aggiudicata && seguito !== "chiudi";
  const conOfferta = cosa === "offerta" || cosa === "gara";

  // Che cosa mette il server se i campi restano vuoti: base ribassata dopo una deserta (senza base,
  // la minima di oggi ribassata), le stesse dopo un rinvio.
  const proposta = prossimoEsperimento({ rinvio, base: lotto.prezzoBase, minima: lotto.offertaMinima, frazioneMinima, ribasso });
  const baseScritta = numero(nuovaBase) !== null;

  const dopo = useMemo(() => {
    const { base, minima } = prossimoEsperimento({
      rinvio,
      base: lotto.prezzoBase,
      minima: lotto.offertaMinima,
      nuovaBase: numero(nuovaBase),
      nuovaMinima: numero(nuovaMinima),
      frazioneMinima,
      ribasso,
    });
    const triage = triageAsta({ offertaMinima: ribasso !== null ? minima : null, prezzoLimite: lotto.prezzoLimite, ribasso });
    const analisi = analizzaEsitoAsta({
      base: lotto.prezzoBase,
      offertaMinima: lotto.offertaMinima,
      nostroMax: lotto.offertaMax,
      aggiudicazione: numero(aggiudicazione),
      mq: lotto.mq,
      deserta: false,
    });
    return { base, minima, triage, analisi };
  }, [nuovaBase, nuovaMinima, aggiudicazione, rinvio, frazioneMinima, ribasso, lotto]);

  function alInvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  const esperimentoDopo = rinvio ? lotto.esperimento : lotto.esperimento + 1;

  return (
    <form action={invia} onSubmit={alInvio} noValidate className={stili.modulo}>
      <input type="hidden" name="lotto" value={lotto.id} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_ESITO} />
      <div className={stili.conVolo}>
        <div className={stili.modulo}>
          <Gruppo legenda="La gara">
            <GrigliaCampi>
              <CampoData
                id={idCampo("dataAsta")}
                nome="dataAsta"
                etichetta="Data della gara"
                defaultValue={stato.valori?.dataAsta ?? dataGara}
                errore={errore("dataAsta")}
                larghezza="meta"
              />
            </GrigliaCampi>
            <div
              id={idCampo("esito")}
              onChange={(evento) => {
                const scelto = (evento.target as HTMLInputElement).value;
                if (eEsito(scelto)) setEsito(scelto);
              }}
            >
              <Scelta
                legenda="Com'è finita"
                nome="esito"
                valore={stato.valori?.esito}
                opzioni={ESITI.map((e) => ({ valore: e, etichetta: NOMI_ESITO[e].etichetta, descrizione: DESCRIZIONI_ESITO[e] }))}
                errore={errore("esito")}
                obbligatorio
              />
            </div>
            <GrigliaCampi>
              <Selezione
                id={idCampo("cosaAbbiamoFatto")}
                nome="cosaAbbiamoFatto"
                etichetta="Che cosa abbiamo fatto"
                opzioni={COSE_FATTE.map((c) => ({ valore: c, etichetta: NOMI_COSA_FATTA[c] }))}
                vuota="Scegli"
                defaultValue={stato.valori?.cosaAbbiamoFatto ?? ""}
                onChange={(evento) => setCosa(evento.target.value)}
                errore={errore("cosaAbbiamoFatto")}
                larghezza="meta"
              />
              {conOfferta ? (
                <CampoImporto
                  id={idCampo("nostraOfferta")}
                  nome="nostraOfferta"
                  etichetta="La nostra offerta"
                  defaultValue={stato.valori?.nostraOfferta ?? ""}
                  errore={errore("nostraOfferta")}
                  aiuto="L'offerta depositata o l'ultimo rilancio."
                  larghezza="meta"
                />
              ) : null}
              {aggiudicata ? (
                <>
                  <CampoImporto
                    id={idCampo("prezzoAggiudicazione")}
                    nome="prezzoAggiudicazione"
                    etichetta="Prezzo di aggiudicazione"
                    value={aggiudicazione}
                    onChange={(evento) => setAggiudicazione(evento.target.value)}
                    errore={errore("prezzoAggiudicazione")}
                    larghezza="meta"
                  />
                  <CampoNumero
                    id={idCampo("offerenti")}
                    nome="offerenti"
                    etichetta="Offerenti"
                    decimali={false}
                    defaultValue={stato.valori?.offerenti ?? ""}
                    errore={errore("offerenti")}
                    facoltativo
                    larghezza="quarto"
                  />
                </>
              ) : null}
            </GrigliaCampi>
            <AreaTesto
              id={idCampo("note")}
              nome="note"
              etichetta="Note"
              righe={3}
              defaultValue={stato.valori?.note ?? ""}
              errore={errore("note")}
              maxLength={2000}
              aiuto="Che cosa è successo in gara, chi c'era, perché ci siamo fermati."
              facoltativo
            />
          </Gruppo>

          {esito !== null && !aggiudicata ? (
            <Gruppo
              legenda="Come prosegue il lotto"
              descrizione={rinvio ? "Stesso esperimento: cambiano le date." : `Il ${ordinale(lotto.esperimento + 1)} esperimento, con la base ribassata.`}
            >
              <div
                id={idCampo("seguito")}
                onChange={(evento) => {
                  const scelto = (evento.target as HTMLInputElement).value;
                  if (eSeguito(scelto)) setSeguito(scelto);
                }}
              >
                <Scelta
                  legenda="Dove va"
                  nome="seguito"
                  valore={seguito}
                  opzioni={SEGUITI.map((s) => ({ valore: s, etichetta: nomeSeguito(s, dove) }))}
                  errore={errore("seguito")}
                  obbligatorio
                />
              </div>
              {prosegue ? (
                <GrigliaCampi>
                  <CampoImporto
                    id={idCampo("nuovaBase")}
                    nome="nuovaBase"
                    etichetta="Nuovo prezzo base"
                    value={nuovaBase}
                    onChange={(evento) => setNuovaBase(evento.target.value)}
                    errore={errore("nuovaBase")}
                    aiuto={
                      proposta.base !== null ? (
                        <>
                          Vuoto: <Importo valore={proposta.base} decimali={0} />
                          {rinvio ? ", come adesso." : ", ribassata coi parametri in vigore."}
                        </>
                      ) : (
                        "Come nel nuovo avviso."
                      )
                    }
                    facoltativo
                    larghezza="meta"
                  />
                  <CampoImporto
                    id={idCampo("nuovaOffertaMinima")}
                    nome="nuovaOffertaMinima"
                    etichetta="Nuova offerta minima"
                    value={nuovaMinima}
                    onChange={(evento) => setNuovaMinima(evento.target.value)}
                    errore={errore("nuovaOffertaMinima")}
                    aiuto={
                      baseScritta ? (
                        "Vuoto: si calcola dalla base con i parametri in vigore."
                      ) : proposta.minima !== null ? (
                        <>
                          Vuoto: <Importo valore={proposta.minima} decimali={0} />
                          {rinvio ? ", come adesso." : lotto.prezzoBase === null ? ", la minima di oggi ribassata coi parametri in vigore." : "."}
                        </>
                      ) : (
                        "Come nel nuovo avviso."
                      )
                    }
                    facoltativo
                    larghezza="meta"
                  />
                  <CampoData
                    id={idCampo("nuovoTermine")}
                    nome="nuovoTermine"
                    etichetta="Nuovo termine per le offerte"
                    conOra
                    defaultValue={stato.valori?.nuovoTermine ?? ""}
                    errore={errore("nuovoTermine")}
                    facoltativo
                    larghezza="meta"
                  />
                  <CampoData
                    id={idCampo("nuovaDataAsta")}
                    nome="nuovaDataAsta"
                    etichetta="Nuova data dell'asta"
                    conOra
                    defaultValue={stato.valori?.nuovaDataAsta ?? ""}
                    errore={errore("nuovaDataAsta")}
                    aiuto="Vuote se non sono ancora fissate: il lotto resta senza date."
                    facoltativo
                    larghezza="meta"
                  />
                </GrigliaCampi>
              ) : null}
            </Gruppo>
          ) : null}
        </div>

        <aside className={stili.volo} aria-live="polite" aria-label="Che cosa succede dopo">
          <h3 className={stili.voloTitolo}>Che cosa succede dopo</h3>
          {esito === null ? <p className={stili.voloNota}>Scegli com&apos;è finita la gara.</p> : null}
          {aggiudicata ? (
            <>
              <p className={stili.voloNota}>Il lotto si chiude e l&apos;esito va nell&apos;archivio.</p>
              <ElencoDati>
                <Dato termine="Sulla base" numero>
                  <Percentuale frazione={dopo.analisi.percentualeSullaBase} decimali={1} />
                </Dato>
                <Dato termine="€/mq" numero>
                  <Importo valore={dopo.analisi.euroMq} alMq />
                </Dato>
                <Dato termine="Nostro max" numero>
                  <Importo valore={lotto.offertaMax} decimali={0} />
                </Dato>
                <Dato
                  termine="Al nostro max"
                  numero
                  nota={
                    dopo.analisi.nostroMaxAvrebbeVinto === null
                      ? null
                      : dopo.analisi.nostroMaxAvrebbeVinto
                        ? "Il nostro max avrebbe vinto"
                        : "Il nostro max non sarebbe bastato"
                  }
                >
                  <Importo valore={dopo.analisi.mancavaAlNostroMax} decimali={0} segno />
                </Dato>
              </ElencoDati>
              <p className={stili.voloNota}>
                <EtichettaStima />
              </p>
            </>
          ) : null}
          {esito !== null && !aggiudicata && seguito === "chiudi" ? (
            <p className={stili.voloNota}>Il lotto si chiude: l&apos;esito resta nell&apos;archivio e il lotto esce da vivi e watchlist.</p>
          ) : null}
          {prosegue ? (
            <>
              <p className={stili.voloNota}>
                {rinvio ? "Resta" : "Passa"} al {ordinale(esperimentoDopo)} esperimento, {seguito === "watchlist" ? "in watchlist" : "tra i lotti vivi"}.
              </p>
              <ElencoDati>
                <Dato termine="Prezzo base" numero>
                  <Importo valore={dopo.base} decimali={0} />
                </Dato>
                <Dato termine="Offerta minima" numero>
                  <Importo valore={dopo.minima} decimali={0} />
                </Dato>
                <Dato termine="Prezzo limite" numero>
                  <Importo valore={lotto.prezzoLimite} decimali={0} />
                </Dato>
                <Dato termine="Triage">
                  <EtichettaStato tono={NOMI_TRIAGE[dopo.triage.colore].tono}>
                    {descriviTriage(dopo.triage, { offertaMinima: dopo.minima, prezzoLimite: lotto.prezzoLimite })}
                  </EtichettaStato>
                </Dato>
              </ElencoDati>
              <p className={stili.voloNota}>
                <EtichettaStima />
              </p>
            </>
          ) : null}
        </aside>
      </div>

      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Registra l'esito"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
