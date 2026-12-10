"use client";
// «Collega a un immobile, un'operazione o un cantiere»: il legame scritto a mano, con il ruolo
// (proposto dalle categorie della persona: un agente come agente, un'impresa come impresa).
// I legami che vengono dai dati (annunci, lotti, posizioni, SAL…) non si scrivono qui: si vedono
// sotto, e si cambiano nel loro modulo.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { Avviso, Campo, GrigliaCampi, Pulsante, Selezione, type GruppoOpzioni } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { aggiungiCollegamentoAzione } from "../azioni";
import { NOMI_CAMPI_COLLEGAMENTO } from "../tipi";
import { NOMI_RUOLI_COLLEGAMENTO, RUOLI_COLLEGAMENTO, type RuoloCollegamento } from "../valori";
import stili from "../rubrica.module.css";

const OPZIONI_RUOLI = RUOLI_COLLEGAMENTO.map((r) => ({ valore: r, etichetta: NOMI_RUOLI_COLLEGAMENTO[r] }));

export interface ModuloCollegamentoProps {
  contattoId: string;
  riferimenti: readonly GruppoOpzioni[];
  /** Il ruolo proposto (dalle categorie della persona); vuoto = da scegliere. */
  ruolo?: RuoloCollegamento;
}

export function ModuloCollegamento({ contattoId, riferimenti, ruolo }: ModuloCollegamentoProps) {
  const [stato, invia, inAttesa] = useActionState(aggiungiCollegamentoAzione, STATO_VUOTO);
  const valori = stato.valori ?? {};
  const errori = stato.errori ?? {};

  return (
    <form action={invia} noValidate className={stili.moduloBreve} aria-label="Nuovo collegamento">
      <input type="hidden" name="contatto" value={contattoId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_COLLEGAMENTO} />
      {stato.ok && stato.conferma ? <Avviso tipo="successo" ruolo="status" titolo={stato.conferma} className={stili.conferma} /> : null}
      <GrigliaCampi>
        <Selezione
          id={idCampo("riferimento")}
          etichetta="Immobile, operazione o cantiere"
          nome="riferimento"
          vuota="Scegli…"
          opzioni={riferimenti}
          defaultValue={valori.riferimento ?? ""}
          errore={errori.riferimento}
          required
        />
        <Selezione
          id={idCampo("ruolo")}
          etichetta="Ruolo"
          nome="ruolo"
          larghezza="meta"
          vuota="Scegli…"
          opzioni={OPZIONI_RUOLI}
          defaultValue={valori.ruolo ?? ruolo ?? ""}
          errore={errori.ruolo}
          required
        />
        <Campo
          id={idCampo("note")}
          etichetta="Nota"
          nome="note"
          larghezza="meta"
          defaultValue={valori.note}
          errore={errori.note}
          maxLength={1000}
          placeholder="Es. segue la vendita per conto del proprietario"
          autoComplete="off"
          facoltativo
        />
      </GrigliaCampi>
      <div>
        <Pulsante type="submit" variante="secondario" icona="piu" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Collega"}
        </Pulsante>
      </div>
    </form>
  );
}
