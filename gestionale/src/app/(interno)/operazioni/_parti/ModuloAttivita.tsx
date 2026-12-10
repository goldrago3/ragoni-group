"use client";
// Un'attività del cronoprogramma: titolo, fase, inizio e fine, avanzamento, stato e responsabile.
// Un'attività fatta è al 100% (lo rifà il server).
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, Campo, CampoData, CampoNumero, GrigliaCampi, Pulsante, Selezione, type GruppoOpzioni } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaAttivitaAzione } from "../azioni";
import { NOMI_CAMPI_ATTIVITA } from "../tipi";
import { NOMI_STATI_ATTIVITA, STATI_ATTIVITA } from "../valori";

const OPZIONI_STATI = STATI_ATTIVITA.map((s) => ({ valore: s, etichetta: NOMI_STATI_ATTIVITA[s] }));

export function ModuloAttivita({
  operazioneId,
  attivitaId,
  contatti,
  iniziali,
  annulla,
}: {
  operazioneId: string;
  attivitaId?: string;
  contatti: readonly GruppoOpzioni[];
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}) {
  const [stato, invia, inAttesa] = useActionState(salvaAttivitaAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  return (
    <form action={invia} noValidate>
      <input type="hidden" name="id" value={operazioneId} />
      {attivitaId ? <input type="hidden" name="attivita" value={attivitaId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_ATTIVITA} />
      <GrigliaCampi>
        <Campo
          id={idCampo("titolo")}
          etichetta="Attività"
          nome="titolo"
          larghezza="due-terzi"
          maxLength={160}
          defaultValue={valori.titolo}
          errore={errori.titolo}
          placeholder="Pratica di frazionamento"
          required
        />
        <Campo id={idCampo("fase")} etichetta="Fase" nome="fase" larghezza="terzo" maxLength={80} defaultValue={valori.fase} errore={errori.fase} placeholder="Pratiche" facoltativo />
        <CampoData id={idCampo("inizio")} etichetta="Inizio" nome="inizio" defaultValue={valori.inizio} errore={errori.inizio} facoltativo />
        <CampoData id={idCampo("fine")} etichetta="Fine" nome="fine" defaultValue={valori.fine} errore={errori.fine} facoltativo />
        <CampoNumero
          id={idCampo("completamento")}
          etichetta="Avanzamento"
          nome="completamento"
          larghezza="terzo"
          suffisso="%"
          decimali={false}
          defaultValue={valori.completamento}
          errore={errori.completamento}
          aiuto="Da 0 a 100."
          facoltativo
        />
        <Selezione
          id={idCampo("stato")}
          etichetta="Stato"
          nome="stato"
          larghezza="terzo"
          opzioni={OPZIONI_STATI}
          defaultValue={valori.stato ?? "da_fare"}
          errore={errori.stato}
          required
        />
        <Selezione
          id={idCampo("responsabileId")}
          etichetta="Responsabile"
          nome="responsabileId"
          larghezza="due-terzi"
          vuota="Nessuno"
          opzioni={contatti}
          defaultValue={valori.responsabileId ?? ""}
          errore={errori.responsabileId}
          facoltativo
        />
        <AreaTesto id={idCampo("note")} etichetta="Note" nome="note" righe={3} maxLength={2000} defaultValue={valori.note} errore={errori.note} facoltativo />
      </GrigliaCampi>
      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : attivitaId ? "Salva l'attività" : "Aggiungi l'attività"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
