"use client";
// I dati di un incarico in bozza o attivo: firma, base del calcolo (budget approvato o prezzo di
// vendita), scalati e fee concordata, cantiere e contratto del cliente, note per il cliente. La fee
// di listino la ricalcola il server; le tranche non cambiano da sole.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  BarraAzioni,
  CampoData,
  CampoImporto,
  GrigliaCampi,
  Gruppo,
  Pila,
  Pulsante,
  Selezione,
  type GruppoOpzioni,
  type Opzione,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaIncaricoAzione } from "../azioni";
import { NOMI_CAMPI_INCARICO } from "../tipi";
import { AIUTO_NOTE_CLIENTE, type ServizioIncarico } from "../valori";
import stili from "../renovation.module.css";

export interface ModuloIncaricoProps {
  incaricoId: string;
  servizio: ServizioIncarico;
  firmato: boolean;
  cantieri: readonly Opzione[];
  documenti: readonly (Opzione | GruppoOpzioni)[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloIncarico({ incaricoId, servizio, firmato, cantieri, documenti, iniziali, annulla }: ModuloIncaricoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaIncaricoAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const projectManagement = servizio === "project_management";
  const programma = servizio === "programma_investitori";

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="id" value={incaricoId} />
      {/* La fee di prima: se cambia, il messaggio ricorda di rifare le tranche. */}
      <input type="hidden" name="feePrima" value={iniziali.feeConcordata ?? ""} />
      {projectManagement ? null : <input type="hidden" name="budgetLavori" value={valori.budgetLavori ?? ""} />}
      {programma ? null : <input type="hidden" name="prezzoVendita" value={valori.prezzoVendita ?? ""} />}
      {projectManagement ? null : <input type="hidden" name="scomputo" value={valori.scomputo ?? ""} />}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_INCARICO} />
      <Pila spazio="sezioni">
        <Gruppo legenda="Firma">
          <GrigliaCampi>
            <CampoData
              id={idCampo("dataFirma")}
              etichetta="Data della firma"
              nome="dataFirma"
              larghezza="meta"
              defaultValue={valori.dataFirma}
              errore={errori.dataFirma}
              aiuto={firmato ? undefined : "In bozza si scrive anche con il comando «Segna come firmato»."}
              facoltativo={!firmato}
              required={firmato}
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Fee" descrizione="Importi IVA esclusa. La fee di listino si ricalcola da sola, con il listino in vigore alla firma.">
          <GrigliaCampi>
            {projectManagement ? (
              <CampoImporto
                id={idCampo("budgetLavori")}
                etichetta="Budget lavori approvato"
                nome="budgetLavori"
                larghezza="meta"
                defaultValue={valori.budgetLavori}
                errore={errori.budgetLavori}
                placeholder="150.000"
                aiuto="La fee di project management si calcola a scaglioni su questo importo."
                facoltativo
              />
            ) : null}
            {programma ? (
              <CampoImporto
                id={idCampo("prezzoVendita")}
                etichetta="Prezzo di vendita finale"
                nome="prezzoVendita"
                larghezza="meta"
                defaultValue={valori.prezzoVendita}
                errore={errori.prezzoVendita}
                placeholder="300.000"
                aiuto="La fee del programma investitori è una sua percentuale."
                facoltativo
              />
            ) : null}
            {projectManagement ? (
              <CampoImporto
                id={idCampo("scomputo")}
                etichetta="Scalati"
                nome="scomputo"
                larghezza="meta"
                defaultValue={valori.scomputo}
                errore={errori.scomputo}
                placeholder="0"
                aiuto="Advisory e pacchetto pagati in offerte di prima, che si tolgono dalla fee. Quelli di questa offerta sono già nella fee concordata."
                facoltativo
              />
            ) : null}
            <CampoImporto
              id={idCampo("feeConcordata")}
              etichetta="Fee concordata"
              nome="feeConcordata"
              larghezza="meta"
              defaultValue={valori.feeConcordata}
              errore={errori.feeConcordata}
              placeholder="10.000"
              aiuto="Quella del contratto, con tutte le voci dell'offerta: le tranche si fanno su questa. Se cambia, rifai le tranche dalla scheda."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Collegamenti" descrizione="Solo i cantieri e i documenti di questo cliente.">
          <GrigliaCampi>
            <Selezione
              id={idCampo("cantiereId")}
              etichetta="Cantiere"
              nome="cantiereId"
              larghezza="meta"
              vuota={cantieri.length > 0 ? "Nessun cantiere" : "Il cliente non ha cantieri"}
              opzioni={cantieri}
              defaultValue={valori.cantiereId ?? ""}
              errore={errori.cantiereId}
              facoltativo
            />
            <Selezione
              id={idCampo("contrattoId")}
              etichetta="Contratto"
              nome="contrattoId"
              larghezza="meta"
              vuota={documenti.length > 0 ? "Nessun contratto" : "Il cliente non ha documenti"}
              opzioni={documenti}
              defaultValue={valori.contrattoId ?? ""}
              errore={errori.contrattoId}
              aiuto="Il documento firmato, caricato nella scheda del cliente."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Note per il cliente">
          <GrigliaCampi>
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note"
              nome="note"
              righe={4}
              defaultValue={valori.note}
              errore={errori.note}
              aiuto={AIUTO_NOTE_CLIENTE}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva l'incarico"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
