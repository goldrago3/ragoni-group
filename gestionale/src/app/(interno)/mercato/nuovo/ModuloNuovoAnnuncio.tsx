"use client";
// Il modulo «Nuovo annuncio»: client solo per useActionState (errori, valori e doppione che
// tornano dal server). Il controllo vero, doppioni compresi, lo fa l'azione sul server.
import { useActionState } from "react";
import { BarraAzioni, Campo, CampoNumero, GrigliaCampi, Gruppo, Pila, Pulsante, Selezione, type Opzione } from "@/ui";
import { TIPOLOGIE, NOMI_TIPOLOGIE } from "../../immobili/valori";
import { creaAnnuncioAzione } from "../azioni";
import { CampiContatto, CampiPipeline, CampoNoteMie } from "../CampiAnnuncio";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { NOMI_CAMPI_ANNUNCIO, STATO_NUOVO_ANNUNCIO } from "../tipi";
import { NOMI_OCCUPAZIONI, OCCUPAZIONI } from "../valori";
import stili from "../moduli.module.css";

const OPZIONI_TIPOLOGIE: Opzione[] = TIPOLOGIE.map((t) => ({ valore: t, etichetta: NOMI_TIPOLOGIE[t] }));
const OPZIONI_OCCUPAZIONI: Opzione[] = OCCUPAZIONI.map((o) => ({ valore: o, etichetta: NOMI_OCCUPAZIONI[o] }));

export interface ModuloNuovoAnnuncioProps {
  contatti: readonly Opzione[];
  /** Per i suggerimenti mentre si scrive: lo stesso comune scritto sempre allo stesso modo. */
  comuni: readonly string[];
  zone: readonly string[];
  /** Solo l'amministratore vede il campo Note mie. */
  eAdmin: boolean;
}

export function ModuloNuovoAnnuncio({ contatti, comuni, zone, eAdmin }: ModuloNuovoAnnuncioProps) {
  const [stato, invia, inAttesa] = useActionState(creaAnnuncioAzione, STATO_NUOVO_ANNUNCIO);
  const valori = stato.valori ?? {};
  const errori = stato.errori ?? {};
  const doppione = stato.doppione;

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori
        stato={stato}
        nomi={NOMI_CAMPI_ANNUNCIO}
        tipo={doppione ? "attenzione" : "errore"}
        azioni={
          doppione ? (
            <Pulsante href={`/immobili/${doppione.beneId}`} variante="secondario" icona="destra" iconaDopo>
              {doppione.archiviato ? `Apri ${doppione.codice} (è nell'Archivio)` : `Apri la scheda di ${doppione.codice}`}
            </Pulsante>
          ) : undefined
        }
      />

      <Pila spazio="sezioni">
        <Gruppo legenda="Annuncio" descrizione="Con il link si controlla subito se l'immobile c'è già, anche se l'indirizzo è scritto diverso.">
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

        <Gruppo legenda="Dove si trova" descrizione="Comune, via e civico fanno il nome dell'immobile: «Comune - Via civico (zona)».">
          <GrigliaCampi>
            <Campo
              id={idCampo("comune")}
              etichetta="Comune"
              nome="comune"
              larghezza="meta"
              defaultValue={valori.comune}
              errore={errori.comune}
              maxLength={80}
              list="elenco-comuni"
              autoComplete="off"
              required
            />
            <Campo
              id={idCampo("zona")}
              etichetta="Zona"
              nome="zona"
              larghezza="meta"
              defaultValue={valori.zona}
              errore={errori.zona}
              maxLength={60}
              list="elenco-zone"
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("via")}
              etichetta="Via"
              nome="via"
              larghezza="meta"
              defaultValue={valori.via}
              errore={errori.via}
              maxLength={120}
              placeholder="Es. Via delle Prove"
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("civico")}
              etichetta="Civico"
              nome="civico"
              larghezza="quarto"
              defaultValue={valori.civico}
              errore={errori.civico}
              maxLength={20}
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("interno")}
              etichetta="Interno"
              nome="interno"
              larghezza="quarto"
              defaultValue={valori.interno}
              errore={errori.interno}
              maxLength={40}
              aiuto="Scala, piano o interno."
              autoComplete="off"
              facoltativo
            />
          </GrigliaCampi>
          <datalist id="elenco-comuni">
            {comuni.map((nome) => (
              <option key={nome} value={nome} />
            ))}
          </datalist>
          <datalist id="elenco-zone">
            {zone.map((nome) => (
              <option key={nome} value={nome} />
            ))}
          </datalist>
        </Gruppo>

        <Gruppo legenda="Com'è" descrizione="Bastano i dati dell'annuncio: il resto si completa dalla scheda.">
          <GrigliaCampi>
            <Selezione
              id={idCampo("tipologia")}
              etichetta="Tipologia"
              nome="tipologia"
              larghezza="terzo"
              vuota="Non indicata"
              opzioni={OPZIONI_TIPOLOGIE}
              defaultValue={valori.tipologia ?? ""}
              errore={errori.tipologia}
              facoltativo
            />
            <CampoNumero
              id={idCampo("mq")}
              etichetta="Superficie commerciale"
              nome="mq"
              larghezza="terzo"
              suffisso="m²"
              defaultValue={valori.mq}
              errore={errori.mq}
              placeholder="90"
              facoltativo
            />
            <Selezione
              id={idCampo("occupazione")}
              etichetta="Occupazione"
              nome="occupazione"
              larghezza="terzo"
              vuota="Non indicata"
              opzioni={OPZIONI_OCCUPAZIONI}
              defaultValue={valori.occupazione ?? ""}
              errore={errori.occupazione}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <CampiPipeline valori={valori} errori={errori} conStato />
        <CampiContatto valori={valori} errori={errori} contatti={contatti} />
        {eAdmin ? <CampoNoteMie valori={valori} errori={errori} /> : null}
      </Pila>

      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href="/mercato" variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Controllo e salvataggio…" : "Aggiungi alla Pipeline"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
