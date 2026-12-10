"use client";
// Un gate: aperto, chiuso o condizione sospensiva (che vuole la condizione scritta nelle note),
// chi se ne occupa e le note. Chi l'ha chiuso e quando lo scrive il database.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, GrigliaCampi, Pila, Pulsante, Scelta, Selezione, type GruppoOpzioni } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { aggiornaGateAzione } from "../azioni";
import { NOMI_CAMPI_GATE } from "../tipi";
import { DESCRIZIONI_STATI_GATE, NOMI_STATI_GATE, STATI_GATE, type Gate } from "../valori";

const OPZIONI_STATI = STATI_GATE.map((s) => ({ valore: s, etichetta: NOMI_STATI_GATE[s], descrizione: DESCRIZIONI_STATI_GATE[s] }));

export function ModuloGate({
  operazioneId,
  gate,
  contatti,
  iniziali,
  annulla,
}: {
  operazioneId: string;
  gate: Gate;
  contatti: readonly GruppoOpzioni[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}) {
  const [stato, invia, inAttesa] = useActionState(aggiornaGateAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} noValidate>
      <input type="hidden" name="id" value={operazioneId} />
      <input type="hidden" name="gate" value={gate} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_GATE} />
      <Pila spazio="sezioni">
        <div id={idCampo("stato")}>
          <Scelta legenda="Stato del gate" nome="stato" opzioni={OPZIONI_STATI} valore={valori.stato} errore={errori.stato} obbligatorio />
        </div>
        <GrigliaCampi>
          <Selezione
            id={idCampo("responsabileId")}
            etichetta="Chi lo chiude"
            nome="responsabileId"
            larghezza="meta"
            vuota="Nessuno"
            opzioni={contatti}
            defaultValue={valori.responsabileId ?? ""}
            errore={errori.responsabileId}
            aiuto="Il tecnico, il notaio o chi segue la verifica: dalla rubrica."
            facoltativo
          />
          <AreaTesto
            id={idCampo("note")}
            etichetta="Note"
            nome="note"
            righe={4}
            maxLength={2000}
            defaultValue={valori.note}
            errore={errori.note}
            aiuto="Che cosa si è verificato, con quali documenti. Per una condizione sospensiva: quale condizione e fino a quando vale."
            facoltativo
          />
        </GrigliaCampi>
      </Pila>
      <BarraAzioni nota="Chi chiude il gate e quando lo registra il sistema.">
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva il gate"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
