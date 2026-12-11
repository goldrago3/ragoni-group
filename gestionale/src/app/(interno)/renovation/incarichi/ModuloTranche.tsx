"use client";
// Una tranche nuova o da correggere: quando si paga, quanto (IVA esclusa) e la scadenza. Una tranche
// già fatturata o incassata tiene il suo importo; la frazione della fee la calcola il server.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, CampoData, CampoImporto, GrigliaCampi, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaTrancheAzione } from "../azioni";
import { NOMI_CAMPI_TRANCHE } from "../tipi";
import stili from "../renovation.module.css";

export interface ModuloTrancheProps {
  incaricoId: string;
  /** C'è in modifica. */
  trancheId?: string;
  /** Fatturata o incassata: l'importo non cambia. */
  importoBloccato?: boolean;
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloTranche({ incaricoId, trancheId, importoBloccato = false, iniziali, annulla }: ModuloTrancheProps) {
  const [stato, invia, inAttesa] = useActionState(salvaTrancheAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};

  return (
    <form action={invia} noValidate className={stili.moduloStretto}>
      <input type="hidden" name="incaricoId" value={incaricoId} />
      {trancheId ? <input type="hidden" name="trancheId" value={trancheId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_TRANCHE} />
      <GrigliaCampi>
        <Campo
          id={idCampo("descrizione")}
          etichetta="Quando si paga"
          nome="descrizione"
          defaultValue={valori.descrizione}
          errore={errori.descrizione}
          placeholder="Alla firma"
          aiuto="Come la legge il cliente: «Alla firma», «A metà dei lavori», «Alla fine dei lavori»."
          required
        />
        <CampoImporto
          id={idCampo("importo")}
          etichetta="Importo"
          nome="importo"
          larghezza="meta"
          defaultValue={valori.importo}
          errore={errori.importo}
          placeholder="3.000"
          aiuto={importoBloccato ? "La tranche è già fatturata: l'importo non cambia. Riportala da fatturare per correggerlo." : "IVA esclusa."}
          readOnly={importoBloccato}
          required
        />
        <CampoData
          id={idCampo("scadenza")}
          etichetta="Scadenza"
          nome="scadenza"
          larghezza="meta"
          defaultValue={valori.scadenza}
          errore={errori.scadenza}
          aiuto="Serve anche per il compenso del partner."
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : trancheId ? "Salva la tranche" : "Aggiungi la tranche"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
