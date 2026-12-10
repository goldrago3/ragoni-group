"use client";
// I dati dell'operazione: struttura, tipo, durata, offerta, preliminare, rogito e note. Lo stato
// non si cambia qui ma con i passaggi (che controllano gate e requisiti); la data di chiusura si
// corregge solo a operazione chiusa.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoData, CampoImporto, CampoNumero, GrigliaCampi, Gruppo, Pila, Pulsante, Scelta, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { modificaOperazioneAzione } from "../azioni";
import { NOMI_CAMPI_DATI } from "../tipi";
import { DESCRIZIONI_STRUTTURE, dopoAcquisto, NOMI_STRUTTURE, NOMI_TIPI, STRUTTURE, TIPI_OPERAZIONE, type StatoOperazione } from "../valori";

const OPZIONI_STRUTTURE = STRUTTURE.map((s) => ({ valore: s, etichetta: NOMI_STRUTTURE[s], descrizione: DESCRIZIONI_STRUTTURE[s] }));
const OPZIONI_TIPI = TIPI_OPERAZIONE.map((t) => ({ valore: t, etichetta: NOMI_TIPI[t] }));

export function ModuloDati({
  operazioneId,
  stato: statoOperazione,
  iniziali,
  annulla,
}: {
  operazioneId: string;
  stato: StatoOperazione;
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}) {
  const [stato, invia, inAttesa] = useActionState(modificaOperazioneAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  // Dopo l'acquisto data del rogito e prezzo sono fatti: si correggono, non si svuotano (lo controlla
  // anche il server). Con la cessione del preliminare non si compra e restano facoltativi.
  const rogitoFatto = dopoAcquisto(statoOperazione) && valori.struttura !== "cessione_preliminare";
  return (
    <form action={invia} noValidate>
      <input type="hidden" name="id" value={operazioneId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_DATI} />
      <Pila spazio="sezioni">
        <div id={idCampo("struttura")}>
          <Scelta legenda="Struttura" nome="struttura" opzioni={OPZIONI_STRUTTURE} valore={valori.struttura} errore={errori.struttura} obbligatorio />
        </div>
        <Gruppo legenda="Che operazione è">
          <GrigliaCampi>
            <Selezione
              id={idCampo("tipo")}
              etichetta="Tipo di operazione"
              nome="tipo"
              larghezza="meta"
              vuota="Da decidere"
              opzioni={OPZIONI_TIPI}
              defaultValue={valori.tipo ?? ""}
              errore={errori.tipo}
              facoltativo
            />
            <CampoNumero
              id={idCampo("durataPrevistaMesi")}
              etichetta="Durata prevista"
              nome="durataPrevistaMesi"
              larghezza="quarto"
              suffisso="mesi"
              decimali={false}
              defaultValue={valori.durataPrevistaMesi}
              errore={errori.durataPrevistaMesi}
              aiuto="Dall'acquisto all'ultima vendita."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
        <Gruppo legenda="Offerta" descrizione="Per un'asta: l'offerta presentata.">
          <GrigliaCampi>
            <CampoData id={idCampo("dataOfferta")} etichetta="Data dell'offerta" nome="dataOfferta" defaultValue={valori.dataOfferta} errore={errori.dataOfferta} facoltativo />
            <CampoImporto
              id={idCampo("importoOfferta")}
              etichetta="Importo offerto"
              nome="importoOfferta"
              larghezza="terzo"
              defaultValue={valori.importoOfferta}
              errore={errori.importoOfferta}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
        <Gruppo
          legenda="Preliminare e rogito"
          descrizione={rogitoFatto ? "L'immobile è comprato: data del rogito e prezzo si correggono, non si cancellano." : undefined}
        >
          <GrigliaCampi>
            <CampoData
              id={idCampo("dataPreliminare")}
              etichetta="Data del preliminare"
              nome="dataPreliminare"
              defaultValue={valori.dataPreliminare}
              errore={errori.dataPreliminare}
              facoltativo
            />
            <CampoData
              id={idCampo("dataAcquisto")}
              etichetta="Data del rogito"
              nome="dataAcquisto"
              defaultValue={valori.dataAcquisto}
              errore={errori.dataAcquisto}
              facoltativo={!rogitoFatto}
            />
            <CampoImporto
              id={idCampo("prezzoAcquisto")}
              etichetta="Prezzo d'acquisto"
              nome="prezzoAcquisto"
              larghezza="terzo"
              defaultValue={valori.prezzoAcquisto}
              errore={errori.prezzoAcquisto}
              aiuto="Il prezzo del rogito, senza imposte e spese."
              facoltativo={!rogitoFatto}
            />
            {statoOperazione === "chiusa" ? (
              <CampoData
                id={idCampo("dataChiusura")}
                etichetta="Data di chiusura"
                nome="dataChiusura"
                defaultValue={valori.dataChiusura}
                errore={errori.dataChiusura}
                aiuto="Il giorno in cui l'operazione si è chiusa: di solito l'ultimo rogito di vendita."
                required
              />
            ) : null}
          </GrigliaCampi>
        </Gruppo>
        <AreaTesto id={idCampo("note")} etichetta="Note" nome="note" righe={5} maxLength={8000} defaultValue={valori.note} errore={errori.note} facoltativo />
      </Pila>
      <BarraAzioni nota="Lo stato si cambia con «Cambia stato», che controlla gate e date.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva i dati"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
