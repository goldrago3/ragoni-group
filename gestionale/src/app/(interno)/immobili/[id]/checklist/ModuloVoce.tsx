"use client";
// Il modulo di una voce della check list, nuova o da modificare: sezione (solo per le nuove),
// voce, stato, data, chi la fornisce, documento collegato, note. Client solo per useActionState.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, GrigliaCampi, Pila, Pulsante, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../../mercato/RiepilogoErrori";
import { idCampo } from "../../../mercato/tipi";
import { aggiungiVoceAzione, modificaVoceAzione } from "../../azioni";
import { NOMI_CAMPI_VOCE } from "../../tipi";
import { NOMI_SEZIONI, NOMI_STATI_VOCE, SEZIONI, STATI_VOCE, VOCI_TIPICHE } from "../../valori";
import moduli from "../../../mercato/moduli.module.css";

const OPZIONI_SEZIONI: Opzione[] = SEZIONI.map((s) => ({ valore: s, etichetta: NOMI_SEZIONI[s] }));
const OPZIONI_STATI: Opzione[] = STATI_VOCE.map((s) => ({ valore: s, etichetta: NOMI_STATI_VOCE[s] }));
// I suggerimenti mentre si scrive: le voci tipiche di tutte le sezioni, una volta sola.
const SUGGERIMENTI = [...new Set(SEZIONI.flatMap((s) => VOCI_TIPICHE[s]))];

export interface ModuloVoceProps {
  beneId: string;
  /** La voce da modificare; senza, il modulo crea una voce nuova. */
  idVoce?: string;
  iniziali: Readonly<Record<string, string>>;
  /** I documenti dell'immobile, da collegare alla voce. */
  documenti: readonly Opzione[];
}

export function ModuloVoce({ beneId, idVoce, iniziali, documenti }: ModuloVoceProps) {
  const [stato, invia, inAttesa] = useActionState(idVoce ? modificaVoceAzione : aggiungiVoceAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};

  return (
    <form action={invia} noValidate className={moduli.modulo}>
      <input type="hidden" name="bene" value={beneId} />
      {idVoce ? <input type="hidden" name="idVoce" value={idVoce} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_VOCE} />

      <Pila spazio="sezioni">
        <GrigliaCampi>
          {idVoce ? null : (
            <Selezione
              id={idCampo("sezione")}
              etichetta="Sezione"
              nome="sezione"
              larghezza="meta"
              vuota="Scegli la sezione"
              opzioni={OPZIONI_SEZIONI}
              defaultValue={v.sezione ?? ""}
              errore={e.sezione}
              required
            />
          )}
          <Campo
            id={idCampo("voce")}
            etichetta="Voce"
            nome="voce"
            larghezza={idVoce ? "piena" : "meta"}
            defaultValue={v.voce}
            errore={e.voce}
            maxLength={200}
            list="voci-tipiche"
            placeholder="Es. Visura catastale"
            autoComplete="off"
            required
          />
          <Selezione
            id={idCampo("stato")}
            etichetta="Stato"
            nome="stato"
            larghezza="terzo"
            opzioni={OPZIONI_STATI}
            defaultValue={v.stato ?? "da_chiedere"}
            errore={e.stato}
          />
          <CampoData
            id={idCampo("data")}
            etichetta="Data"
            nome="data"
            defaultValue={v.data}
            errore={e.data}
            aiuto="Quando è stata chiesta, ricevuta o verificata."
            facoltativo
          />
          <Campo
            id={idCampo("fornitore")}
            etichetta="Chi la fornisce"
            nome="fornitore"
            larghezza="terzo"
            defaultValue={v.fornitore}
            errore={e.fornitore}
            maxLength={80}
            placeholder="Es. venditore, tecnico, amministratore"
            facoltativo
          />
          <Selezione
            id={idCampo("documentoId")}
            etichetta="Documento collegato"
            nome="documentoId"
            vuota={documenti.length > 0 ? "Nessuno" : "Nessun documento caricato sulla scheda"}
            opzioni={documenti}
            defaultValue={v.documentoId ?? ""}
            errore={e.documentoId}
            aiuto="I documenti si caricano dalla scheda dell'immobile."
            facoltativo
          />
          <AreaTesto
            id={idCampo("note")}
            etichetta="Note"
            nome="note"
            righe={4}
            defaultValue={v.note}
            errore={e.note}
            maxLength={2000}
            facoltativo
          />
        </GrigliaCampi>
        <datalist id="voci-tipiche">
          {SUGGERIMENTI.map((voce) => (
            <option key={voce} value={voce} />
          ))}
        </datalist>
      </Pila>

      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href={`/immobili/${beneId}#checklist`} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : idVoce ? "Salva la voce" : "Aggiungi la voce"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
