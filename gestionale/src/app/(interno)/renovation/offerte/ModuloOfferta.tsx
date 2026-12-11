"use client";
// Data, validità, budget lavori e note di un'offerta in bozza. Le voci si cambiano dalla scheda:
// se cambia il budget, la scheda dice se la voce di project management va ricalcolata.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoData, CampoImporto, GrigliaCampi, Gruppo, Pila, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaOffertaAzione } from "../azioni";
import { NOMI_CAMPI_OFFERTA } from "../tipi";
import { AIUTO_NOTE_CLIENTE } from "../valori";
import stili from "../renovation.module.css";

export interface ModuloOffertaProps {
  offertaId: string;
  numero: string;
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloOfferta({ offertaId, numero, iniziali, annulla }: ModuloOffertaProps) {
  const [stato, invia, inAttesa] = useActionState(salvaOffertaAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="id" value={offertaId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_OFFERTA} />
      <Pila spazio="sezioni">
        <Gruppo legenda="Date" descrizione={`Il numero ${numero} resta: la data deve essere dello stesso anno.`}>
          <GrigliaCampi>
            <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={valori.data} errore={errori.data} required />
            <CampoData
              id={idCampo("validaFino")}
              etichetta="Valida fino al"
              nome="validaFino"
              defaultValue={valori.validaFino}
              errore={errori.validaFino}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
        <Gruppo legenda="Base del calcolo">
          <GrigliaCampi>
            <CampoImporto
              id={idCampo("budgetLavori")}
              etichetta="Budget lavori"
              nome="budgetLavori"
              larghezza="meta"
              defaultValue={valori.budgetLavori}
              errore={errori.budgetLavori}
              placeholder="150.000"
              aiuto="La base della fee di project management. Dopo un cambio, ricalcola la voce dalla scheda."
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
          {inAttesa ? "Salvataggio…" : "Salva l'offerta"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
