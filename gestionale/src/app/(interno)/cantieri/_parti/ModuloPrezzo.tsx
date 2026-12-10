"use client";
// Un prezzo nuovo nel prezziario: lavorazione, unità, prezzo unitario IVA esclusa, impresa (o
// Prezzario regionale come riferimento), data. Non sovrascrive niente: ogni prezzo è una riga
// con la sua data, e lo storico mostra come cambia nel tempo.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoImporto, GrigliaCampi, Pulsante, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { FONTI_PREZZO, NOMI_FONTI_PREZZO } from "../_lib/nomi";
import { salvaPrezzoAzione } from "../azioni";
import { NOMI_CAMPI_PREZZO } from "../tipi";
import stili from "../cantieri.module.css";

const OPZIONI_FONTI: Opzione[] = FONTI_PREZZO.map((f) => ({ valore: f, etichetta: NOMI_FONTI_PREZZO[f] }));

export interface ModuloPrezzoProps {
  imprese: readonly Opzione[];
  categorie: readonly string[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloPrezzo({ imprese, categorie, iniziali, annulla }: ModuloPrezzoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaPrezzoAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      {v.cantiereId ? <input type="hidden" name="cantiereId" value={v.cantiereId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_PREZZO} />
      <GrigliaCampi>
        <Campo
          id={idCampo("lavorazione")}
          etichetta="Lavorazione"
          nome="lavorazione"
          defaultValue={v.lavorazione}
          errore={e.lavorazione}
          maxLength={300}
          placeholder="Es. Demolizione tramezzi in laterizio"
          aiuto="Con lo stesso nome e la stessa unità, il prezzo entra nello storico della lavorazione."
          required
        />
        <Campo
          id={idCampo("categoria")}
          etichetta="Categoria"
          nome="categoria"
          larghezza="meta"
          defaultValue={v.categoria}
          errore={e.categoria}
          maxLength={80}
          list="categorie-prezziario"
          autoComplete="off"
          placeholder="Es. Demolizioni"
          required
        />
        <Campo
          id={idCampo("unitaMisura")}
          etichetta="Unità di misura"
          nome="unitaMisura"
          larghezza="quarto"
          defaultValue={v.unitaMisura}
          errore={e.unitaMisura}
          maxLength={12}
          placeholder="mq"
          autoComplete="off"
          required
        />
        <CampoImporto
          id={idCampo("prezzoUnitario")}
          etichetta="Prezzo unitario"
          nome="prezzoUnitario"
          larghezza="quarto"
          defaultValue={v.prezzoUnitario}
          errore={e.prezzoUnitario}
          aiuto="IVA esclusa."
          required
        />
        <Selezione id={idCampo("fonte")} etichetta="Da dove viene" nome="fonte" larghezza="meta" opzioni={OPZIONI_FONTI} defaultValue={v.fonte ?? "preventivo"} errore={e.fonte} />
        <Selezione
          id={idCampo("impresaId")}
          etichetta="Impresa"
          nome="impresaId"
          larghezza="meta"
          vuota="Nessuna (Prezzario regionale)"
          opzioni={imprese}
          defaultValue={v.impresaId ?? ""}
          errore={e.impresaId}
          aiuto="Vuota solo per i prezzi del Prezzario regionale."
          facoltativo
        />
        <Campo
          id={idCampo("codiceRegionale")}
          etichetta="Codice del Prezzario regionale"
          nome="codiceRegionale"
          larghezza="meta"
          defaultValue={v.codiceRegionale}
          errore={e.codiceRegionale}
          maxLength={40}
          autoComplete="off"
          aiuto="Il riferimento della voce nel prezzario della Regione, se c'è."
          facoltativo
        />
        <CampoData id={idCampo("data")} etichetta="Data del prezzo" nome="data" defaultValue={v.data} errore={e.data} required />
        <AreaTesto id={idCampo("note")} etichetta="Note" nome="note" righe={2} defaultValue={v.note} errore={e.note} maxLength={500} facoltativo />
      </GrigliaCampi>
      <datalist id="categorie-prezziario">
        {categorie.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <BarraAzioni nota="I prezzi di prima restano: questo si aggiunge allo storico.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Registra il prezzo"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
