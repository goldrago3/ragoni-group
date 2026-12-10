"use client";
// Il modulo della nuova operazione: l'immobile è già scelto, si decidono struttura, tipo e durata
// prevista. Il resto (offerta, preliminare, rogito) arriva con i passaggi di stato.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoNumero, GrigliaCampi, Gruppo, Pila, Pulsante, Scelta, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { creaOperazioneAzione } from "../azioni";
import { NOMI_CAMPI_NUOVA } from "../tipi";
import { DESCRIZIONI_STRUTTURE, NOMI_STRUTTURE, NOMI_TIPI, STRUTTURE, TIPI_OPERAZIONE } from "../valori";

const OPZIONI_STRUTTURE = STRUTTURE.map((s) => ({ valore: s, etichetta: NOMI_STRUTTURE[s], descrizione: DESCRIZIONI_STRUTTURE[s] }));
const OPZIONI_TIPI = TIPI_OPERAZIONE.map((t) => ({ valore: t, etichetta: NOMI_TIPI[t] }));

export function ModuloNuova({ beneId, iniziali, annulla }: { beneId: string; iniziali: Readonly<Record<string, string>>; annulla: string }) {
  const [stato, invia, inAttesa] = useActionState(creaOperazioneAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} noValidate>
      <input type="hidden" name="bene" value={beneId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_NUOVA} />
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
              placeholder="18"
              aiuto="Dall'acquisto all'ultima vendita."
              facoltativo
            />
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note"
              nome="note"
              righe={3}
              maxLength={8000}
              defaultValue={valori.note}
              errore={errori.note}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>
      <BarraAzioni nota="Nasce «Da offrire», con i cinque gate aperti.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Apertura…" : "Apri l'operazione"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
