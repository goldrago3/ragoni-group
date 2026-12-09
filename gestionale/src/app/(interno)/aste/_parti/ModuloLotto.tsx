"use client";
// Il modulo completo di un lotto: nuovo (/aste/nuovo) e modifica (/aste/[id]/modifica). È client
// solo per useActionState: errori e valori tornano dal server, che rifà tutti i controlli. Il
// censimento si sceglie solo alla nascita (poi lo cambiano i comandi); lo stato solo sui lotti
// aperti (chiusi e scartati li decidono esito e scarto); le Note mie solo per l'amministratore.
// L'invio passa da una transizione (come nel Calcolo ROI): dopo un errore il modulo resta com'era,
// menu a tendina compresi, invece di tornare ai valori di partenza. Un lotto nuovo può andare su un
// immobile che c'è già: quello della pagina (?bene=…) o quello che il server trova uguale e senza
// lotto, proposto con una casella da spuntare prima di inviare di nuovo.
import { startTransition, useActionState, type FormEvent } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  Avviso,
  BarraAzioni,
  Campo,
  Casella,
  CampoData,
  CampoImporto,
  CampoNumero,
  GrigliaCampi,
  Gruppo,
  Percentuale,
  Pulsante,
  Selezione,
  type Opzione,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaLottoAzione } from "../azioni";
import { NOMI_CAMPI_LOTTO } from "../tipi";
import {
  CENSIMENTI_INIZIALI,
  MODALITA,
  NOMI_CENSIMENTO,
  NOMI_MODALITA,
  NOMI_OCCUPAZIONE,
  NOMI_STATO,
  OCCUPAZIONI,
  STATI_APERTI,
} from "./regole";
import stili from "../aste.module.css";

export interface ModuloLottoProps {
  /** null = lotto nuovo. */
  lottoId: string | null;
  /** I valori di partenza, già come testo dei campi (date e ore in ora di Roma). */
  iniziali: Readonly<Record<string, string>>;
  delegati: readonly Opzione[];
  custodi: readonly Opzione[];
  /** Le zone dei parametri del max veloce: suggerite nel campo, che resta libero. */
  zone: readonly string[];
  /** La frazione della base che fa l'offerta minima, dai parametri in vigore (null se mancano). */
  frazioneMinima: number | null;
  statoModificabile: boolean;
  eAdmin: boolean;
  annulla: string;
  /** Un lotto nuovo su un immobile che c'è già (/aste/nuovo?bene=…): il codice resta il suo. */
  immobile?: { id: string; codice: string } | null;
}

const ID_ZONE = "zone-max-veloce";

export function ModuloLotto({
  lottoId,
  iniziali,
  delegati,
  custodi,
  zone,
  frazioneMinima,
  statoModificabile,
  eAdmin,
  annulla,
  immobile = null,
}: ModuloLottoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaLottoAzione, STATO_VUOTO);
  const valore = (nome: string) => stato.valori?.[nome] ?? iniziali[nome] ?? "";
  const errore = (nome: string) => stato.errori?.[nome];
  const opzioni = <T extends string>(valori: readonly T[], nomi: Record<T, string | { etichetta: string }>) =>
    valori.map((v) => {
      const nome = nomi[v];
      return { valore: v, etichetta: typeof nome === "string" ? nome : nome.etichetta };
    });
  // Il server ha trovato lo stesso immobile senza lotto: si propone di aggiungergli questo.
  const abbinabile =
    !lottoId && !immobile && stato.valori?.abbinaBene && stato.valori.abbinaCodice
      ? { id: stato.valori.abbinaBene, codice: stato.valori.abbinaCodice }
      : null;

  function alInvio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  return (
    <form action={invia} onSubmit={alInvio} noValidate className={stili.modulo}>
      {lottoId ? <input type="hidden" name="lotto" value={lottoId} /> : null}
      {immobile ? <input type="hidden" name="bene" value={immobile.id} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_LOTTO} />
      {abbinabile ? (
        // Una casella e non un secondo pulsante: Invio in un campo resta «Aggiungi il lotto», mai l'abbinamento.
        // I due campi nascosti tengono la proposta (e la spunta) se poi torna sbagliato un altro campo;
        // il server non si fida di loro: abbina solo l'immobile della casella, se lo vede e non ha un lotto.
        <Avviso tipo="attenzione" titolo={`Aggiungere il lotto a ${abbinabile.codice}?`}>
          <p>
            Se è lo stesso immobile, spunta la casella e aggiungi il lotto: resta un immobile solo, con il suo codice, e i campi
            lasciati vuoti non cancellano i suoi dati. Se è un altro immobile, correggi l&apos;indirizzo o il link.
          </p>
          <input type="hidden" name="abbinaBene" value={abbinabile.id} />
          <input type="hidden" name="abbinaCodice" value={abbinabile.codice} />
          <Casella
            key={abbinabile.id}
            nome="bene"
            valore={abbinabile.id}
            defaultChecked={stato.valori?.bene === abbinabile.id}
            etichetta={`Sì, è lo stesso immobile: aggiungi il lotto a ${abbinabile.codice}`}
          />
        </Avviso>
      ) : null}
      <datalist id={ID_ZONE}>
        {zone.map((zona) => (
          <option key={zona} value={zona} />
        ))}
      </datalist>

      <Gruppo legenda="Avviso e immobile" descrizione="Comune, via e civico fanno il nome dell'immobile: «Comune - Via civico (zona)».">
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
            aiuto="La pagina della procedura o il PDF dell'avviso: con il link si riconosce un lotto già inserito."
            facoltativo
            larghezza="piena"
          />
          <Campo id={idCampo("comune")} nome="comune" etichetta="Comune" defaultValue={valore("comune")} errore={errore("comune")} maxLength={80} larghezza="meta" />
          <Campo id={idCampo("via")} nome="via" etichetta="Via" defaultValue={valore("via")} errore={errore("via")} maxLength={120} larghezza="meta" />
          <Campo id={idCampo("civico")} nome="civico" etichetta="Civico" defaultValue={valore("civico")} errore={errore("civico")} maxLength={20} facoltativo larghezza="quarto" />
          <Campo
            id={idCampo("interno")}
            nome="interno"
            etichetta="Scala, piano o interno"
            defaultValue={valore("interno")}
            errore={errore("interno")}
            maxLength={40}
            facoltativo
            larghezza="quarto"
          />
          <Campo
            id={idCampo("zona")}
            nome="zona"
            etichetta="Zona"
            list={ID_ZONE}
            defaultValue={valore("zona")}
            errore={errore("zona")}
            maxLength={60}
            aiuto="Una zona dei parametri serve al max veloce."
            facoltativo
            larghezza="meta"
          />
          <CampoNumero id={idCampo("mq")} nome="mq" etichetta="Mq commerciali" suffisso="m²" defaultValue={valore("mq")} errore={errore("mq")} facoltativo larghezza="quarto" />
          <Selezione
            id={idCampo("occupazione")}
            nome="occupazione"
            etichetta="Occupazione"
            opzioni={opzioni(OCCUPAZIONI, NOMI_OCCUPAZIONE)}
            vuota="Non so"
            defaultValue={valore("occupazione")}
            errore={errore("occupazione")}
            facoltativo
            larghezza="quarto"
          />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo legenda="Procedura" descrizione="Tribunale, RGE e lotto riconoscono la procedura: due lotti con gli stessi non si possono inserire.">
        <GrigliaCampi>
          <Campo id={idCampo("tribunale")} nome="tribunale" etichetta="Tribunale" defaultValue={valore("tribunale")} errore={errore("tribunale")} maxLength={80} facoltativo larghezza="meta" />
          <Campo
            id={idCampo("rge")}
            nome="rge"
            etichetta="RGE"
            defaultValue={valore("rge")}
            errore={errore("rge")}
            maxLength={40}
            aiuto="Per esempio 123/2024."
            facoltativo
            larghezza="quarto"
          />
          <Campo id={idCampo("numeroLotto")} nome="numeroLotto" etichetta="Lotto" defaultValue={valore("numeroLotto")} errore={errore("numeroLotto")} maxLength={20} facoltativo larghezza="quarto" />
          <Selezione
            id={idCampo("delegatoId")}
            nome="delegatoId"
            etichetta="Delegato"
            opzioni={delegati}
            vuota="Nessuno o uno nuovo"
            defaultValue={valore("delegatoId")}
            errore={errore("delegatoId")}
            facoltativo
            larghezza="meta"
          />
          <Campo
            id={idCampo("nuovoDelegato")}
            nome="nuovoDelegato"
            etichetta="Oppure un delegato nuovo"
            defaultValue={valore("nuovoDelegato")}
            errore={errore("nuovoDelegato")}
            maxLength={160}
            aiuto="Nome e cognome: entra nella rubrica."
            facoltativo
            larghezza="meta"
          />
          <Selezione
            id={idCampo("custodeId")}
            nome="custodeId"
            etichetta="Custode"
            opzioni={custodi}
            vuota="Nessuno o uno nuovo"
            defaultValue={valore("custodeId")}
            errore={errore("custodeId")}
            facoltativo
            larghezza="meta"
          />
          <Campo
            id={idCampo("nuovoCustode")}
            nome="nuovoCustode"
            etichetta="Oppure un custode nuovo"
            defaultValue={valore("nuovoCustode")}
            errore={errore("nuovoCustode")}
            maxLength={160}
            aiuto="Il telefono si aggiunge poi dalla rubrica."
            facoltativo
            larghezza="meta"
          />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo legenda="Asta" descrizione="Come nell'avviso di vendita.">
        <GrigliaCampi>
          <CampoNumero
            id={idCampo("esperimento")}
            nome="esperimento"
            etichetta="Esperimento"
            decimali={false}
            defaultValue={valore("esperimento")}
            errore={errore("esperimento")}
            aiuto="1 per la prima asta."
            larghezza="quarto"
          />
          <CampoImporto id={idCampo("prezzoBase")} nome="prezzoBase" etichetta="Prezzo base" defaultValue={valore("prezzoBase")} errore={errore("prezzoBase")} facoltativo larghezza="terzo" />
          <CampoImporto
            id={idCampo("offertaMinima")}
            nome="offertaMinima"
            etichetta="Offerta minima"
            defaultValue={valore("offertaMinima")}
            errore={errore("offertaMinima")}
            aiuto={
              frazioneMinima !== null ? (
                <>
                  Vuota: il <Percentuale frazione={frazioneMinima} decimali={2} minimiDecimali={0} /> della base, dai parametri in vigore.
                </>
              ) : (
                "Vuota: si calcola dalla base quando ci sono i parametri delle aste."
              )
            }
            facoltativo
            larghezza="terzo"
          />
          <CampoImporto
            id={idCampo("rilancioMinimo")}
            nome="rilancioMinimo"
            etichetta="Rilancio minimo"
            defaultValue={valore("rilancioMinimo")}
            errore={errore("rilancioMinimo")}
            facoltativo
            larghezza="quarto"
          />
          <CampoNumero
            id={idCampo("cauzione")}
            nome="cauzione"
            etichetta="Cauzione"
            suffisso="%"
            defaultValue={valore("cauzione")}
            errore={errore("cauzione")}
            aiuto="Della nostra offerta, per esempio 10."
            facoltativo
            larghezza="quarto"
          />
          <Selezione
            id={idCampo("modalita")}
            nome="modalita"
            etichetta="Modalità"
            opzioni={opzioni(MODALITA, NOMI_MODALITA)}
            vuota="Non indicata"
            defaultValue={valore("modalita")}
            errore={errore("modalita")}
            facoltativo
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
        </GrigliaCampi>
      </Gruppo>

      <Gruppo legenda="Visita">
        <GrigliaCampi>
          <CampoData
            id={idCampo("visitaEntro")}
            nome="visitaEntro"
            etichetta="Visita da chiedere entro"
            defaultValue={valore("visitaEntro")}
            errore={errore("visitaEntro")}
            aiuto="L'ultimo giorno per chiederla al custode."
            facoltativo
            larghezza="meta"
          />
          <CampoData
            id={idCampo("visita")}
            nome="visita"
            etichetta="Visita fissata"
            conOra
            defaultValue={valore("visita")}
            errore={errore("visita")}
            facoltativo
            larghezza="meta"
          />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo legenda="Come lo seguiamo">
        <GrigliaCampi>
          {lottoId ? null : (
            <Selezione
              id={idCampo("censimento")}
              nome="censimento"
              etichetta="Dove va"
              opzioni={CENSIMENTI_INIZIALI.map((c) => ({
                valore: c,
                etichetta: c === "promosso" ? "Tra i lotti vivi" : c === "watchlist" ? "In watchlist" : `${NOMI_CENSIMENTO[c].etichetta}, da studiare`,
              }))}
              defaultValue={valore("censimento")}
              errore={errore("censimento")}
              larghezza="meta"
            />
          )}
          {statoModificabile ? (
            <Selezione
              id={idCampo("stato")}
              nome="stato"
              etichetta="Stato"
              opzioni={STATI_APERTI.map((s) => ({ valore: s, etichetta: NOMI_STATO[s].etichetta }))}
              defaultValue={valore("stato")}
              errore={errore("stato")}
              larghezza="meta"
            />
          ) : null}
          <Campo
            id={idCampo("prossimaMossa")}
            nome="prossimaMossa"
            etichetta="Prossima mossa"
            defaultValue={valore("prossimaMossa")}
            errore={errore("prossimaMossa")}
            maxLength={300}
            aiuto="Per esempio: chiedere la visita al custode."
            facoltativo
            larghezza="due-terzi"
          />
          <CampoData id={idCampo("quando")} nome="quando" etichetta="Quando" defaultValue={valore("quando")} errore={errore("quando")} facoltativo larghezza="terzo" />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo
        legenda="Max veloce"
        descrizione="Con mq e zona il max veloce si calcola da solo, con i parametri in vigore e senza provvigione d'acquisto. Max e limite del Calcolo ROI non si toccano."
      >
        <GrigliaCampi>
          <CampoImporto
            id={idCampo("pratiche")}
            nome="pratiche"
            etichetta="Tecnico e pratiche"
            defaultValue={valore("pratiche")}
            errore={errore("pratiche")}
            aiuto="La stima per questo lotto. Vuoto: non indicate."
            facoltativo
            larghezza="terzo"
          />
        </GrigliaCampi>
      </Gruppo>

      {eAdmin ? (
        <Gruppo
          legenda="Note mie"
          descrizione={
            immobile || abbinabile
              ? "Le scrivi solo tu; i soci le leggono. Si aggiungono in fondo a quelle che l'immobile ha già."
              : "Le scrivi solo tu; i soci le leggono."
          }
        >
          <AreaTesto
            id={idCampo("noteMie")}
            nome="noteMie"
            etichetta="Note mie"
            righe={5}
            defaultValue={valore("noteMie")}
            errore={errore("noteMie")}
            maxLength={8000}
            facoltativo
          />
        </Gruppo>
      ) : null}

      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : lottoId ? "Salva il lotto" : immobile ? `Aggiungi il lotto a ${immobile.codice}` : "Aggiungi il lotto"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
