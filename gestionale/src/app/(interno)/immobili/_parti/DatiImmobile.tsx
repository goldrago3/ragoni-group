// I dati dell'immobile sulla scheda: dove si trova, com'è (superfici, unità, piano), i dati
// catastali, l'occupazione e il link. Si modificano dalla pagina «Dati dell'immobile».
import type { Bene } from "@/server/moduli/immobili";
import { Assente, Data, Dato, ElencoDati, EtichettaStima, Importo, Numero, Pulsante, Sezione, Superficie } from "@/ui";
import { collegamentoEsterno, nomeDi, NOMI_OCCUPAZIONI, sitoDi } from "../../mercato/valori";
import { maxStimato, NOMI_CANALI, NOMI_FONTI_MAX, NOMI_TIPOLOGIE } from "../valori";

/** «Foglio 12, particella 345, sub 6»: solo le parti scritte. */
export function datiCatastali(bene: Pick<Bene, "foglio" | "particella" | "subalterno">): string | null {
  const parti = [
    bene.foglio ? `foglio ${bene.foglio}` : null,
    bene.particella ? `particella ${bene.particella}` : null,
    bene.subalterno ? `sub ${bene.subalterno}` : null,
  ].filter((parte): parte is string => parte !== null);
  if (parti.length === 0) return null;
  const testo = parti.join(", ");
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

/** Le superfici intere senza decimali («90 m²»), le altre al centimetro quadro. */
function decimaliMq(mq: number | null): number {
  return mq !== null && !Number.isInteger(mq) ? 2 : 0;
}

export function DatiImmobile({ bene }: { bene: Bene }) {
  const indirizzo = [bene.via, bene.civico].filter(Boolean).join(" ");
  const link = collegamentoEsterno(bene.link);
  const catasto = datiCatastali(bene);
  const fonte = nomeDi(NOMI_FONTI_MAX, bene.fonteMax);
  // Venuti da un calcolo sono stime (come nei numeri in testa alla scheda); scritti a mano no.
  const stimati = maxStimato(bene.fonteMax) && (bene.offertaMax !== null || bene.prezzoLimite !== null);
  const notaMax =
    fonte || stimati ? (
      <>
        {fonte ? (
          <>
            {fonte.charAt(0).toUpperCase() + fonte.slice(1)}
            {bene.maxAggiornatoIl ? (
              <>
                , il <Data valore={bene.maxAggiornatoIl} />
              </>
            ) : null}
          </>
        ) : null}
        {fonte && stimati ? " " : null}
        {stimati ? <EtichettaStima /> : null}
      </>
    ) : undefined;

  return (
    <Sezione
      titolo="Dati dell'immobile"
      azioni={
        <Pulsante href={`/immobili/${bene.id}/modifica`} variante="filo" icona="matita">
          Modifica
        </Pulsante>
      }
    >
      <ElencoDati colonne={2}>
        <Dato termine="Comune">
          {bene.comune}
          {bene.provincia ? ` (${bene.provincia})` : null}
        </Dato>
        <Dato termine="Indirizzo" nota={[bene.interno, bene.cap ? `CAP ${bene.cap}` : null].filter(Boolean).join(" · ") || undefined}>
          {indirizzo || <Assente />}
        </Dato>
        <Dato termine="Zona">{bene.zona ?? <Assente />}</Dato>
        <Dato termine="Tipologia">{nomeDi(NOMI_TIPOLOGIE, bene.tipologia) ?? <Assente />}</Dato>
        <Dato termine="Piano">{bene.piano ?? <Assente />}</Dato>
        <Dato termine="Unità" numero>
          <Numero valore={bene.unitaIniziali} />
        </Dato>
        <Dato termine="Superficie commerciale" numero>
          <Superficie mq={bene.mqCommerciali} decimali={decimaliMq(bene.mqCommerciali)} />
        </Dato>
        <Dato termine="Superficie netta" numero>
          <Superficie mq={bene.mqNetti} decimali={decimaliMq(bene.mqNetti)} />
        </Dato>
        <Dato termine="Superficie lorda" numero>
          <Superficie mq={bene.mqLordi} decimali={decimaliMq(bene.mqLordi)} />
        </Dato>
        <Dato termine="Balconi" numero>
          <Superficie mq={bene.mqBalconi} decimali={decimaliMq(bene.mqBalconi)} />
        </Dato>
        <Dato termine="Giardino" numero>
          <Superficie mq={bene.mqGiardino} decimali={decimaliMq(bene.mqGiardino)} />
        </Dato>
        <Dato termine="Occupazione">{nomeDi(NOMI_OCCUPAZIONI, bene.occupazione) ?? <Assente />}</Dato>
        <Dato termine="Dati catastali">{catasto ?? <Assente />}</Dato>
        <Dato termine="Categoria catastale">{bene.categoriaCatastale ?? <Assente />}</Dato>
        <Dato termine="Rendita catastale" numero>
          <Importo valore={bene.rendita} decimali={2} />
        </Dato>
        <Dato termine="Link">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer">
              {sitoDi(link)}
              <span className="solo-lettori"> (si apre in un&apos;altra finestra)</span>
            </a>
          ) : (
            <Assente />
          )}
        </Dato>
        <Dato termine="Canale">{nomeDi(NOMI_CANALI, bene.canale) ?? <Assente />}</Dato>
        <Dato termine="Offerta max e prezzo limite" nota={notaMax}>
          <Importo valore={bene.offertaMax} decimali={0} /> / <Importo valore={bene.prezzoLimite} decimali={0} />
        </Dato>
      </ElencoDati>
    </Sezione>
  );
}
