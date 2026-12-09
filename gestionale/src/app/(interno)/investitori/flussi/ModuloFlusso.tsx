"use client";
// Il modulo di un flusso: nuovo nel calendario di una posizione (anche già fatto, se la posizione
// è firmata) oppure il previsto di un flusso ancora da fare. Client per useActionState e per
// mostrare data e importo veri solo quando «Già fatto» è spuntato.
import { useActionState, useState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, BarraAzioni, CampoData, CampoImporto, Casella, GrigliaCampi, Gruppo, Pila, Pulsante, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaFlussoAzione } from "../azioni";
import { NOMI_CAMPI_FLUSSO } from "../tipi";
import { NOMI_TIPI_FLUSSO, type TipoFlusso } from "../valori";
import stili from "../investitori.module.css";

export interface ModuloFlussoProps {
  /** Flusso nuovo: la posizione. */
  posizioneId?: string;
  /** Flusso da modificare (ancora da fare). */
  flussoId?: string;
  /** I tipi che hanno senso per la formula della posizione. */
  tipi: readonly TipoFlusso[];
  /** Si può segnare già fatto: flusso nuovo su una posizione firmata. */
  conFatto: boolean;
  iniziali: Readonly<Record<string, string>>;
  oggi: string;
  annulla: string;
}

export function ModuloFlusso({ posizioneId, flussoId, tipi, conFatto, iniziali, oggi, annulla }: ModuloFlussoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaFlussoAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const [fatto, setFatto] = useState(valori.fatto === "on");
  const modifica = flussoId !== undefined;

  return (
    <form action={invia} noValidate className={stili.modulo}>
      {flussoId ? <input type="hidden" name="id" value={flussoId} /> : null}
      {posizioneId ? <input type="hidden" name="posizione" value={posizioneId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_FLUSSO} />

      <Pila spazio="sezioni">
        <Gruppo legenda={modifica ? "Previsto" : "Flusso"} descrizione="Il tipo dice da che parte va il denaro: il versamento entra, rimborsi, interessi e utile vanno alla persona.">
          <GrigliaCampi>
            <Selezione
              id={idCampo("tipo")}
              etichetta="Tipo"
              nome="tipo"
              larghezza="meta"
              vuota={tipi.length > 1 ? "Scegli il tipo" : undefined}
              opzioni={tipi.map((tipo) => ({ valore: tipo, etichetta: NOMI_TIPI_FLUSSO[tipo] }))}
              defaultValue={valori.tipo ?? ""}
              errore={errori.tipo}
              required
            />
            <CampoData
              id={idCampo("dataPrevista")}
              etichetta="Data prevista"
              nome="dataPrevista"
              larghezza="quarto"
              defaultValue={valori.dataPrevista}
              errore={errori.dataPrevista}
              required
            />
            <CampoImporto
              id={idCampo("importoPrevisto")}
              etichetta="Importo previsto"
              nome="importoPrevisto"
              larghezza="quarto"
              defaultValue={valori.importoPrevisto}
              errore={errori.importoPrevisto}
              placeholder="1.500"
              required
            />
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note"
              nome="note"
              righe={2}
              maxLength={500}
              defaultValue={valori.note}
              errore={errori.note}
              aiuto="Per chi lavora nel gestionale: la persona non le vede."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        {conFatto ? (
          <Gruppo legenda="Già fatto?" descrizione="Se il denaro è già passato, segnalo qui con data e importo veri.">
            <GrigliaCampi>
              <Casella
                id={idCampo("fatto")}
                etichetta="Già fatto"
                nome="fatto"
                defaultChecked={fatto}
                onChange={(evento) => setFatto(evento.currentTarget.checked)}
              />
              {fatto ? (
                <>
                  <CampoData
                    id={idCampo("dataEffettiva")}
                    etichetta="Data effettiva"
                    nome="dataEffettiva"
                    larghezza="meta"
                    max={oggi}
                    defaultValue={valori.dataEffettiva}
                    errore={errori.dataEffettiva}
                    required
                  />
                  <CampoImporto
                    id={idCampo("importoEffettivo")}
                    etichetta="Importo effettivo"
                    nome="importoEffettivo"
                    larghezza="meta"
                    defaultValue={valori.importoEffettivo}
                    errore={errori.importoEffettivo}
                    aiuto="Vuoto: quello previsto."
                    facoltativo
                  />
                </>
              ) : null}
            </GrigliaCampi>
          </Gruppo>
        ) : null}
      </Pila>

      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : modifica ? "Salva il previsto" : "Aggiungi al calendario"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
