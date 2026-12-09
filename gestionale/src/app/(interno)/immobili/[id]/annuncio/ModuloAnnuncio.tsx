"use client";
// Il modulo dell'annuncio dalla scheda: link, campi della Pipeline e contatto. Client solo per
// useActionState (errori e valori che tornano dal server); il controllo vero lo fa l'azione.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, GrigliaCampi, Gruppo, Pila, Pulsante, type Opzione } from "@/ui";
import { salvaAnnuncioAzione } from "../../../mercato/azioni";
import { CampiContatto, CampiPipeline } from "../../../mercato/CampiAnnuncio";
import { RiepilogoErrori } from "../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../_parti/valori";
import { NOMI_CAMPI_ANNUNCIO } from "../../../mercato/tipi";
import moduli from "../../../mercato/moduli.module.css";

export interface ModuloAnnuncioProps {
  beneId: string;
  /** I valori di partenza, scritti come li scrive una persona («250.000»). */
  iniziali: Readonly<Record<string, string>>;
  contatti: readonly Opzione[];
  /** Lo stato si sceglie qui solo in Pipeline: dall'Archivio si torna con «Rimetti in Pipeline». */
  conStato: boolean;
  /** true = l'immobile entra adesso in Pipeline. */
  nuovo: boolean;
}

export function ModuloAnnuncio({ beneId, iniziali, contatti, conStato, nuovo }: ModuloAnnuncioProps) {
  const [stato, invia, inAttesa] = useActionState(salvaAnnuncioAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};

  return (
    <form action={invia} noValidate className={moduli.modulo}>
      <input type="hidden" name="bene" value={beneId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_ANNUNCIO} />

      <Pila spazio="sezioni">
        <Gruppo legenda="Annuncio" descrizione="Il link si controlla: se è già di un altro immobile, te lo diciamo.">
          <GrigliaCampi>
            <Campo
              id={idCampo("link")}
              etichetta="Link dell'annuncio"
              nome="link"
              tipo="url"
              inputMode="url"
              defaultValue={valori.link}
              errore={errori.link}
              placeholder="https://"
              autoComplete="off"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
        <CampiPipeline valori={valori} errori={errori} conStato={conStato} />
        <CampiContatto valori={valori} errori={errori} contatti={contatti} />
      </Pila>

      <BarraAzioni nota="I campi lasciati vuoti si svuotano anche nella Pipeline.">
        <Pulsante href={`/immobili/${beneId}`} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : nuovo ? "Metti in Pipeline" : "Salva l'annuncio"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
