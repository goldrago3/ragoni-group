"use client";
// Il modulo «Dati dell'immobile»: dove si trova, com'è, il catasto, il link, offerta max e prezzo
// limite. Client solo per useActionState; il controllo vero (doppioni compresi) è sul server.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, CampoImporto, CampoNumero, GrigliaCampi, Gruppo, Pila, Pulsante, Selezione, type Opzione } from "@/ui";
import { NOMI_OCCUPAZIONI, OCCUPAZIONI } from "../../../mercato/valori";
import { RiepilogoErrori } from "../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../_parti/valori";
import { modificaImmobileAzione } from "../../azioni";
import { NOMI_CAMPI_IMMOBILE } from "../../tipi";
import { NOMI_TIPOLOGIE, TIPOLOGIE } from "../../valori";
import moduli from "../../../mercato/moduli.module.css";

const OPZIONI_TIPOLOGIE: Opzione[] = TIPOLOGIE.map((t) => ({ valore: t, etichetta: NOMI_TIPOLOGIE[t] }));
const OPZIONI_OCCUPAZIONI: Opzione[] = OCCUPAZIONI.map((o) => ({ valore: o, etichetta: NOMI_OCCUPAZIONI[o] }));

export interface ModuloImmobileProps {
  beneId: string;
  /** I valori di partenza, scritti come li scrive una persona («90», «210.000»). */
  iniziali: Readonly<Record<string, string>>;
}

export function ModuloImmobile({ beneId, iniziali }: ModuloImmobileProps) {
  const [stato, invia, inAttesa] = useActionState(modificaImmobileAzione, STATO_VUOTO);
  const v = stato.valori ?? iniziali;
  const e = stato.errori ?? {};

  return (
    <form action={invia} noValidate className={moduli.modulo}>
      <input type="hidden" name="bene" value={beneId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_IMMOBILE} />

      <Pila spazio="sezioni">
        <Gruppo legenda="Dove si trova" descrizione="Comune, via, civico, interno e zona fanno il nome dell'immobile: cambiandoli cambia il nome.">
          <GrigliaCampi>
            <Campo id={idCampo("comune")} etichetta="Comune" nome="comune" larghezza="meta" defaultValue={v.comune} errore={e.comune} maxLength={80} autoComplete="off" required />
            <Campo id={idCampo("zona")} etichetta="Zona" nome="zona" larghezza="meta" defaultValue={v.zona} errore={e.zona} maxLength={60} autoComplete="off" facoltativo />
            <Campo id={idCampo("via")} etichetta="Via" nome="via" larghezza="meta" defaultValue={v.via} errore={e.via} maxLength={120} autoComplete="off" facoltativo />
            <Campo id={idCampo("civico")} etichetta="Civico" nome="civico" larghezza="quarto" defaultValue={v.civico} errore={e.civico} maxLength={20} autoComplete="off" facoltativo />
            <Campo
              id={idCampo("interno")}
              etichetta="Interno"
              nome="interno"
              larghezza="quarto"
              defaultValue={v.interno}
              errore={e.interno}
              maxLength={40}
              aiuto="Scala, piano o interno."
              autoComplete="off"
              facoltativo
            />
            <Campo id={idCampo("provincia")} etichetta="Provincia" nome="provincia" larghezza="meta" defaultValue={v.provincia} errore={e.provincia} maxLength={40} autoComplete="off" facoltativo />
            <Campo
              id={idCampo("cap")}
              etichetta="CAP"
              nome="cap"
              larghezza="quarto"
              inputMode="numeric"
              defaultValue={v.cap}
              errore={e.cap}
              maxLength={5}
              autoComplete="off"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Com'è" descrizione="Superfici in metri quadri: commerciale (quella degli annunci), netta, lorda, balconi e giardino.">
          <GrigliaCampi>
            <Selezione
              id={idCampo("tipologia")}
              etichetta="Tipologia"
              nome="tipologia"
              larghezza="terzo"
              vuota="Non indicata"
              opzioni={OPZIONI_TIPOLOGIE}
              defaultValue={v.tipologia ?? ""}
              errore={e.tipologia}
              facoltativo
            />
            <Campo id={idCampo("piano")} etichetta="Piano" nome="piano" larghezza="terzo" defaultValue={v.piano} errore={e.piano} maxLength={40} placeholder="Es. 2, terra, attico" facoltativo />
            <CampoNumero
              id={idCampo("unitaIniziali")}
              etichetta="Unità"
              nome="unitaIniziali"
              larghezza="terzo"
              decimali={false}
              defaultValue={v.unitaIniziali}
              errore={e.unitaIniziali}
              aiuto="Quante unità ci sono oggi."
              facoltativo
            />
            <CampoNumero id={idCampo("mqCommerciali")} etichetta="Superficie commerciale" nome="mqCommerciali" larghezza="terzo" suffisso="m²" defaultValue={v.mqCommerciali} errore={e.mqCommerciali} facoltativo />
            <CampoNumero id={idCampo("mqNetti")} etichetta="Superficie netta" nome="mqNetti" larghezza="terzo" suffisso="m²" defaultValue={v.mqNetti} errore={e.mqNetti} facoltativo />
            <CampoNumero id={idCampo("mqLordi")} etichetta="Superficie lorda" nome="mqLordi" larghezza="terzo" suffisso="m²" defaultValue={v.mqLordi} errore={e.mqLordi} facoltativo />
            <CampoNumero id={idCampo("mqBalconi")} etichetta="Balconi" nome="mqBalconi" larghezza="terzo" suffisso="m²" defaultValue={v.mqBalconi} errore={e.mqBalconi} facoltativo />
            <CampoNumero id={idCampo("mqGiardino")} etichetta="Giardino" nome="mqGiardino" larghezza="terzo" suffisso="m²" defaultValue={v.mqGiardino} errore={e.mqGiardino} facoltativo />
            <Selezione
              id={idCampo("occupazione")}
              etichetta="Occupazione"
              nome="occupazione"
              larghezza="terzo"
              vuota="Non indicata"
              opzioni={OPZIONI_OCCUPAZIONI}
              defaultValue={v.occupazione ?? ""}
              errore={e.occupazione}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Catasto" descrizione="Dalla visura catastale.">
          <GrigliaCampi>
            <Campo id={idCampo("foglio")} etichetta="Foglio" nome="foglio" larghezza="quarto" defaultValue={v.foglio} errore={e.foglio} maxLength={20} autoComplete="off" facoltativo />
            <Campo id={idCampo("particella")} etichetta="Particella" nome="particella" larghezza="quarto" defaultValue={v.particella} errore={e.particella} maxLength={20} autoComplete="off" facoltativo />
            <Campo id={idCampo("subalterno")} etichetta="Subalterno" nome="subalterno" larghezza="quarto" defaultValue={v.subalterno} errore={e.subalterno} maxLength={40} autoComplete="off" facoltativo />
            <Campo
              id={idCampo("categoriaCatastale")}
              etichetta="Categoria catastale"
              nome="categoriaCatastale"
              larghezza="quarto"
              defaultValue={v.categoriaCatastale}
              errore={e.categoriaCatastale}
              maxLength={8}
              placeholder="A/2"
              autoComplete="off"
              facoltativo
            />
            <CampoImporto id={idCampo("rendita")} etichetta="Rendita catastale" nome="rendita" larghezza="terzo" defaultValue={v.rendita} errore={e.rendita} placeholder="800,00" facoltativo />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Annuncio" descrizione="Il link si controlla: se è già di un altro immobile, te lo diciamo.">
          <GrigliaCampi>
            <Campo id={idCampo("link")} etichetta="Link" nome="link" tipo="url" inputMode="url" defaultValue={v.link} errore={e.link} placeholder="https://" autoComplete="off" facoltativo />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo
          legenda="Offerta max e prezzo limite"
          descrizione="Di solito li scrive il calcolo. Se li cambi qui diventano «scritti a mano», fino al prossimo calcolo."
        >
          <GrigliaCampi>
            <CampoImporto id={idCampo("offertaMax")} etichetta="Offerta max" nome="offertaMax" larghezza="terzo" decimali={false} defaultValue={v.offertaMax} errore={e.offertaMax} facoltativo />
            <CampoImporto
              id={idCampo("prezzoLimite")}
              etichetta="Prezzo limite"
              nome="prezzoLimite"
              larghezza="terzo"
              decimali={false}
              defaultValue={v.prezzoLimite}
              errore={e.prezzoLimite}
              aiuto="Non sotto l'offerta max."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni nota="I campi lasciati vuoti si svuotano.">
        <Pulsante href={`/immobili/${beneId}`} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva i dati"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
