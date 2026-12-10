"use client";
// «Segna un contatto»: la voce dello storico scritta subito dopo la telefonata, dal telefono.
// Di norma servono due tocchi e una riga: che cosa (chiamata già scelta) e che cosa vi siete
// detti; data, ora e immobile stanno sotto, chiusi (vuoto = adesso). Dopo il salvataggio il
// modulo si svuota da solo e la voce compare in cima all'elenco.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, Avviso, CampoData, Pulsante, Scelta, Selezione, type GruppoOpzioni } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { aggiungiVoceAzione } from "../azioni";
import { NOMI_CAMPI_STORICO } from "../tipi";
import { NOMI_TIPI_STORICO, TIPI_STORICO } from "../valori";
import stili from "../rubrica.module.css";

const OPZIONI_TIPI = TIPI_STORICO.map((t) => ({ valore: t, etichetta: NOMI_TIPI_STORICO[t] }));

export interface ModuloStoricoProps {
  contattoId: string;
  /** Immobili, operazioni e cantieri da scegliere, raggruppati. */
  riferimenti: readonly GruppoOpzioni[];
}

export function ModuloStorico({ contattoId, riferimenti }: ModuloStoricoProps) {
  const [stato, invia, inAttesa] = useActionState(aggiungiVoceAzione, STATO_VUOTO);
  const valori = stato.valori ?? {};
  const errori = stato.errori ?? {};
  const altroAperto = Boolean(errori.quando || errori.riferimento || valori.quando || valori.riferimento);

  return (
    <form action={invia} noValidate className={stili.moduloBreve} aria-label="Segna un contatto nello storico">
      <input type="hidden" name="contatto" value={contattoId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_STORICO} />
      {stato.ok && stato.conferma ? (
        <Avviso tipo="successo" ruolo="status" titolo={stato.conferma} className={stili.conferma} />
      ) : null}
      <Scelta legenda="Che cosa" nome="tipo" opzioni={OPZIONI_TIPI} valore={valori.tipo ?? "chiamata"} errore={errori.tipo} inRiga obbligatorio />
      <AreaTesto
        id={idCampo("testo")}
        etichetta="Che cosa vi siete detti"
        nome="testo"
        righe={3}
        defaultValue={valori.testo}
        errore={errori.testo}
        maxLength={4000}
        placeholder="Es. Richiamare lunedì: aspetta la planimetria."
        required
      />
      <details className={stili.dettagli} open={altroAperto}>
        <summary className={stili.dettagliTitolo}>Data, ora e immobile (facoltativi)</summary>
        <div className={stili.dettagliCorpo}>
          <CampoData
            id={idCampo("quando")}
            etichetta="Quando"
            nome="quando"
            conOra
            larghezza="meta"
            defaultValue={valori.quando}
            errore={errori.quando}
            aiuto="Vuoto = adesso. Per un contatto di qualche giorno fa."
            facoltativo
          />
          <Selezione
            id={idCampo("riferimento")}
            etichetta="Riguarda"
            nome="riferimento"
            vuota="Niente in particolare"
            opzioni={riferimenti}
            defaultValue={valori.riferimento ?? ""}
            errore={errori.riferimento}
            aiuto="L'immobile, l'operazione o il cantiere di cui avete parlato."
            facoltativo
          />
        </div>
      </details>
      <div>
        <Pulsante type="submit" icona="piu" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Aggiungi allo storico"}
        </Pulsante>
      </div>
    </form>
  );
}
