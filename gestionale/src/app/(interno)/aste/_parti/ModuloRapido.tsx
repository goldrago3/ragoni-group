"use client";
// L'inserimento rapido del censimento: link dell'avviso, indirizzo, mq, base, esperimento e date.
// Mentre si scrive, accanto: offerta minima (base per la frazione dei parametri), € al mq alla
// minima, max e limite veloci (calcolaMaxVeloce del motore, lavori al massimo e senza provvigione
// d'acquisto, come li salva il server) e il triage. Nessun numero è scritto qui: frazioni e
// parametri arrivano dalla pagina, il server rifà tutto al salvataggio.
import { startTransition, useActionState, useMemo, useState, type FormEvent } from "react";
import { calcolaMaxVeloce, euroMqAllaMinima, triageAsta, type ParametriMaxVeloce } from "@/conti";
import { leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  BarraAzioni,
  Campo,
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
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { inserisciRapidoAzione } from "../azioni";
import { NOMI_CAMPI_RAPIDO } from "../tipi";
import { descriviTriage, NOMI_TRIAGE, offertaMinimaDaBase, ordinale, rientroDi } from "./regole";
import stili from "../aste.module.css";

export interface ModuloRapidoProps {
  /** Offerta minima come frazione della base, dai parametri in vigore (null se mancano). */
  frazioneMinima: number | null;
  /** Ribasso a ogni asta deserta, dai parametri in vigore (null se mancano). */
  ribasso: number | null;
  maxVeloce: ParametriMaxVeloce | null;
  /** Parametri ancora di esempio: si dice accanto ai numeri. */
  diEsempio: boolean;
}

const ID_ZONE = "zone-rapido";

/** Un numero scritto all'italiana; vuoto o scritto male = mancante (poi lo dice il server). */
function numero(testo: string): number | null {
  return testo.trim() === "" ? null : leggiNumero(testo);
}

export function ModuloRapido({ frazioneMinima, ribasso, maxVeloce, diEsempio }: ModuloRapidoProps) {
  const [stato, invia, inAttesa] = useActionState(inserisciRapidoAzione, STATO_VUOTO);
  const [base, setBase] = useState("");
  const [mq, setMq] = useState("");
  const [zona, setZona] = useState("");
  const [pratiche, setPratiche] = useState("");
  const [esperimento, setEsperimento] = useState("1");
  const errore = (nome: string) => stato.errori?.[nome];
  const valore = (nome: string) => stato.valori?.[nome] ?? "";

  const zone = useMemo(
    () => (maxVeloce ? Object.keys(maxVeloce.uscitePerZona).sort((a, b) => a.localeCompare(b, "it")) : []),
    [maxVeloce],
  );

  const conti = useMemo(() => {
    const minima = offertaMinimaDaBase(numero(base), frazioneMinima);
    const superficie = numero(mq);
    const veloce =
      maxVeloce && superficie !== null && zona.trim() !== ""
        ? calcolaMaxVeloce({ mq: superficie, zona: zona.trim(), pratiche: numero(pratiche), senzaProvvigioneAcquisto: true }, maxVeloce)
        : null;
    const prudente = veloce?.conLavoriMassimi ?? null;
    const prezzoLimite = prudente?.prezzoLimite ?? null;
    // Senza il ribasso dei parametri niente triage: mai un ribasso inventato (come sul server).
    const triage = triageAsta({ offertaMinima: ribasso !== null ? minima : null, prezzoLimite, ribasso });
    const numeroEsperimento = numero(esperimento);
    const rientro =
      numeroEsperimento !== null && Number.isInteger(numeroEsperimento) && numeroEsperimento > 0
        ? rientroDi({ esperimento: numeroEsperimento, offertaMinima: minima, triage }, ribasso)
        : null;
    return {
      minima,
      euroMq: euroMqAllaMinima(minima, superficie),
      prezzoMax: prudente?.prezzoMax ?? null,
      prezzoLimite,
      triage,
      rientro,
      problemi: veloce ? veloce.controlli.filter((c) => c.livello === "errore").map((c) => c.messaggio) : [],
      senzaVeloce: superficie === null || zona.trim() === "",
    };
  }, [base, mq, zona, pratiche, esperimento, frazioneMinima, ribasso, maxVeloce]);

  function alInvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  const voceTriage = NOMI_TRIAGE[conti.triage.colore];

  return (
    <form action={invia} onSubmit={alInvio} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_RAPIDO} />
      <datalist id={ID_ZONE}>
        {zone.map((nome) => (
          <option key={nome} value={nome} />
        ))}
      </datalist>
      <div className={stili.conVolo}>
        <div className={stili.modulo}>
          <Gruppo legenda="Dall'avviso" descrizione="Il lotto entra tra i nuovi, da studiare: il resto si completa dalla sua pagina.">
            <GrigliaCampi>
              <Campo
                id={idCampo("link")}
                nome="link"
                etichetta="Link dell'avviso"
                tipo="url"
                inputMode="url"
                defaultValue={valore("link")}
                errore={errore("link")}
                maxLength={2000}
                facoltativo
                larghezza="piena"
              />
              <Campo id={idCampo("comune")} nome="comune" etichetta="Comune" defaultValue={valore("comune")} errore={errore("comune")} maxLength={80} larghezza="meta" />
              <Campo id={idCampo("via")} nome="via" etichetta="Via" defaultValue={valore("via")} errore={errore("via")} maxLength={120} larghezza="meta" />
              <Campo id={idCampo("civico")} nome="civico" etichetta="Civico" defaultValue={valore("civico")} errore={errore("civico")} maxLength={20} facoltativo larghezza="quarto" />
              <Campo
                id={idCampo("zona")}
                nome="zona"
                etichetta="Zona"
                list={ID_ZONE}
                value={zona}
                onChange={(evento) => setZona(evento.target.value)}
                errore={errore("zona")}
                maxLength={60}
                aiuto="Una zona dei parametri: serve al max veloce."
                facoltativo
                larghezza="meta"
              />
              <CampoNumero
                id={idCampo("mq")}
                nome="mq"
                etichetta="Mq commerciali"
                suffisso="m²"
                value={mq}
                onChange={(evento) => setMq(evento.target.value)}
                errore={errore("mq")}
                facoltativo
                larghezza="quarto"
              />
              <CampoImporto
                id={idCampo("prezzoBase")}
                nome="prezzoBase"
                etichetta="Prezzo base"
                value={base}
                onChange={(evento) => setBase(evento.target.value)}
                errore={errore("prezzoBase")}
                larghezza="terzo"
              />
              <CampoNumero
                id={idCampo("esperimento")}
                nome="esperimento"
                etichetta="Esperimento"
                decimali={false}
                value={esperimento}
                onChange={(evento) => setEsperimento(evento.target.value)}
                errore={errore("esperimento")}
                larghezza="quarto"
              />
              <CampoData
                id={idCampo("termineOfferte")}
                nome="termineOfferte"
                etichetta="Termine per le offerte"
                conOra
                defaultValue={valore("termineOfferte")}
                errore={errore("termineOfferte")}
                facoltativo
                larghezza="meta"
              />
              <CampoData
                id={idCampo("dataAsta")}
                nome="dataAsta"
                etichetta="Data dell'asta"
                conOra
                defaultValue={valore("dataAsta")}
                errore={errore("dataAsta")}
                facoltativo
                larghezza="meta"
              />
              <CampoImporto
                id={idCampo("pratiche")}
                nome="pratiche"
                etichetta="Tecnico e pratiche"
                value={pratiche}
                onChange={(evento) => setPratiche(evento.target.value)}
                errore={errore("pratiche")}
                aiuto="Vuoto: non indicate (il max veloce lo segnala)."
                facoltativo
                larghezza="terzo"
              />
            </GrigliaCampi>
          </Gruppo>
        </div>

        <aside className={stili.volo} aria-live="polite" aria-label="Conti al volo">
          <h3 className={stili.voloTitolo}>Conti al volo</h3>
          <ElencoDati>
            <Dato
              termine="Offerta minima"
              numero
              nota={
                frazioneMinima !== null ? (
                  <>
                    Il <Percentuale frazione={frazioneMinima} decimali={2} minimiDecimali={0} /> della base
                  </>
                ) : (
                  "Mancano i parametri delle aste"
                )
              }
            >
              <Importo valore={conti.minima} decimali={0} />
            </Dato>
            <Dato termine="€/mq alla minima" numero>
              <Importo valore={conti.euroMq} alMq />
            </Dato>
            <Dato termine="Max veloce" numero nota="Lavori al massimo, senza provvigione d'acquisto">
              <Importo valore={conti.prezzoMax} decimali={0} />
            </Dato>
            <Dato termine="Prezzo limite" numero>
              <Importo valore={conti.prezzoLimite} decimali={0} />
            </Dato>
            <Dato termine="Triage">
              <EtichettaStato tono={voceTriage.tono}>{descriviTriage(conti.triage, { offertaMinima: conti.minima, prezzoLimite: conti.prezzoLimite })}</EtichettaStato>
            </Dato>
            {conti.rientro && conti.rientro.ribassi > 0 ? (
              <Dato termine="Rientro">
                Al {ordinale(conti.rientro.esperimento)} esperimento, minima <Importo valore={conti.rientro.offertaMinima} decimali={0} />
              </Dato>
            ) : null}
          </ElencoDati>
          {conti.senzaVeloce ? <p className={stili.voloNota}>Con mq e zona si calcolano max e limite veloci.</p> : null}
          {conti.problemi.length > 0 ? (
            <ul className={stili.elenco}>
              {conti.problemi.map((messaggio) => (
                <li key={messaggio} className={stili.voloNota}>
                  {messaggio}
                </li>
              ))}
            </ul>
          ) : null}
          <p className={stili.voloNota}>
            <EtichettaStima />
            {diEsempio ? " · Parametri di esempio: i numeri non sono ancora quelli veri." : null}
          </p>
        </aside>
      </div>

      <BarraAzioni nota="Il server rifà i conti con i parametri in vigore al salvataggio.">
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Aggiungi al censimento"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
