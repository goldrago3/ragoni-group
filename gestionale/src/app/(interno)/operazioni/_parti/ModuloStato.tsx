"use client";
// Il passaggio di stato: chiede solo i dati che servono a quel passaggio (offerta, preliminare,
// rogito, chiusura o motivo dell'abbandono). I controlli veri (gate chiusi, prospetto approvato,
// passaggi ammessi) li rifà il server.
import { useActionState } from "react";
import { formatoEuro } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoData, CampoImporto, GrigliaCampi, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { cambiaStatoAzione } from "../azioni";
import { NOMI_CAMPI_STATO } from "../tipi";
import { comandoPassaggio, type StatoOperazione } from "../valori";

export function ModuloStato({
  operazioneId,
  da,
  verso,
  iniziali,
  annulla,
  offertaMax = null,
}: {
  operazioneId: string;
  da: StatoOperazione;
  verso: StatoOperazione;
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
  /** L'offerta massima del Calcolo ROI: si ricorda accanto all'importo offerto. */
  offertaMax?: number | null;
}) {
  const [stato, invia, inAttesa] = useActionState(cambiaStatoAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const comando = comandoPassaggio(da, verso);
  return (
    <form action={invia} noValidate>
      <input type="hidden" name="id" value={operazioneId} />
      <input type="hidden" name="verso" value={verso} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_STATO} />
      <GrigliaCampi>
        {verso === "offerta_fatta" ? (
          <>
            <CampoData id={idCampo("dataOfferta")} etichetta="Data dell'offerta" nome="dataOfferta" defaultValue={valori.dataOfferta} errore={errori.dataOfferta} required />
            <CampoImporto
              id={idCampo("importoOfferta")}
              etichetta="Importo offerto"
              nome="importoOfferta"
              larghezza="terzo"
              defaultValue={valori.importoOfferta}
              errore={errori.importoOfferta}
              aiuto={offertaMax !== null ? `Offerta massima del Calcolo ROI: ${formatoEuro(offertaMax, { decimali: 0 })}.` : "Offerta massima del Calcolo ROI mancante."}
              required
            />
          </>
        ) : null}
        {verso === "accettata" ? (
          <CampoData
            id={idCampo("dataPreliminare")}
            etichetta="Data del preliminare"
            nome="dataPreliminare"
            defaultValue={valori.dataPreliminare}
            errore={errori.dataPreliminare}
            aiuto="Se non è ancora firmato lascialo vuoto: lo scrivi poi nei dati."
            facoltativo
          />
        ) : null}
        {verso === "acquistata" ? (
          <>
            <CampoData id={idCampo("dataAcquisto")} etichetta="Data del rogito" nome="dataAcquisto" defaultValue={valori.dataAcquisto} errore={errori.dataAcquisto} required />
            <CampoImporto
              id={idCampo("prezzoAcquisto")}
              etichetta="Prezzo d'acquisto"
              nome="prezzoAcquisto"
              larghezza="terzo"
              defaultValue={valori.prezzoAcquisto}
              errore={errori.prezzoAcquisto}
              aiuto="Il prezzo del rogito, senza imposte e spese."
              required
            />
          </>
        ) : null}
        {verso === "chiusa" ? (
          <CampoData
            id={idCampo("dataChiusura")}
            etichetta="Data di chiusura"
            nome="dataChiusura"
            defaultValue={valori.dataChiusura}
            errore={errori.dataChiusura}
            aiuto="Vuota: oggi."
            facoltativo
          />
        ) : null}
        {verso === "abbandonata" ? (
          <AreaTesto
            id={idCampo("motivo")}
            etichetta="Perché si abbandona"
            nome="motivo"
            righe={3}
            maxLength={500}
            defaultValue={valori.motivo}
            errore={errori.motivo}
            aiuto="Per esempio: «offerta rifiutata», «difformità non sanabile». Resta nelle note con la data."
            required
          />
        ) : null}
      </GrigliaCampi>
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" variante={verso === "abbandonata" ? "pericolo" : "principale"} disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : comando}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
