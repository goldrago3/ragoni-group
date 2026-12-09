"use client";
// «Segna come fatto» un flusso: data e importo veri (di norma oggi e l'importo previsto, ma il
// bonifico può arrivare un altro giorno o per un'altra cifra). Client solo per useActionState.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, CampoData, CampoImporto, GrigliaCampi, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { segnaFattoAzione } from "../azioni";
import { NOMI_CAMPI_FATTO } from "../tipi";
import stili from "../investitori.module.css";

export interface ModuloFattoProps {
  flussoId: string;
  /** «Pagato», «Ricevuto», «Trattenuto». */
  comando: string;
  iniziali: Readonly<Record<string, string>>;
  oggi: string;
}

export function ModuloFatto({ flussoId, comando, iniziali, oggi }: ModuloFattoProps) {
  const [stato, invia, inAttesa] = useActionState(segnaFattoAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="id" value={flussoId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_FATTO} />
      <GrigliaCampi>
        <CampoData id={idCampo("data")} etichetta="Data" nome="data" larghezza="meta" max={oggi} defaultValue={valori.data} errore={errori.data} required />
        <CampoImporto
          id={idCampo("importo")}
          etichetta="Importo"
          nome="importo"
          larghezza="meta"
          defaultValue={valori.importo}
          errore={errori.importo}
          required
        />
      </GrigliaCampi>
      <BarraAzioni nota="La data non può essere nel futuro: si segna quando il denaro è passato davvero.">
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : `Segna «${comando}»`}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
