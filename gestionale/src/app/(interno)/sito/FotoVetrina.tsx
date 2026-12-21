// Le foto di una scheda della vetrina: la prima è la copertina sul sito. Per ognuna la
// descrizione per chi non vede l'immagine (anche in inglese), lo spostamento e «Togli».
import type { FotoVetrina as Foto } from "@/server/moduli/foto-vetrina";
import { AreaTesto, Campo, Dialogo, EtichettaStato, Pulsante, Selezione, Vuoto } from "@/ui";
import { correggiFotoVetrinaAzione, spostaFotoVetrinaAzione, togliFotoVetrinaAzione } from "./azioni-foto";
import { CaricaFotoVetrina } from "./CaricaFotoVetrina";
import { NOMI_MOMENTI } from "./valori";
import stili from "./sito.module.css";

const MOMENTI_OPZIONI = (Object.keys(NOMI_MOMENTI) as (keyof typeof NOMI_MOMENTI)[]).map((valore) => ({ valore, etichetta: NOMI_MOMENTI[valore] }));

function Nascosti({ tabella, scheda, foto }: { tabella: string; scheda: string; foto: string }) {
  return (
    <>
      <input type="hidden" name="tabella" value={tabella} />
      <input type="hidden" name="scheda" value={scheda} />
      <input type="hidden" name="foto" value={foto} />
    </>
  );
}

export function FotoVetrina({ tabella, scheda, foto }: { tabella: "immobili" | "progetti"; scheda: string; foto: Foto[] }) {
  return (
    <div className={stili.foto} id="foto">
      <CaricaFotoVetrina tabella={tabella} scheda={scheda} />
      {foto.length === 0 ? (
        <Vuoto titolo="Ancora nessuna foto">Sul sito, al posto delle foto, compare un riquadro grigio. La prima foto che carichi diventa la copertina.</Vuoto>
      ) : (
        <ol className={stili.elencoFoto}>
          {foto.map((f, i) => {
            const modulo = `togli-${f.id}`;
            return (
              <li key={f.id} className={stili.schedaFoto}>
                <div className={stili.anteprima}>
                  {/* Un'anteprima e basta: le misure le decide il sito quando la pubblica. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.indirizzo} alt={f.alt || `Foto ${i + 1}`} loading="lazy" />
                  {i === 0 ? <EtichettaStato tono="positivo">Copertina</EtichettaStato> : null}
                  {f.momento && f.momento !== "galleria" ? <EtichettaStato tono="neutro">{NOMI_MOMENTI[f.momento]}</EtichettaStato> : null}
                </div>
                <form action={correggiFotoVetrinaAzione} className={stili.descrizioneFoto}>
                  <Nascosti tabella={tabella} scheda={scheda} foto={f.id} />
                  <AreaTesto nome="alt" etichetta="Che cosa si vede" righe={2} maxLength={200} defaultValue={f.alt} aiuto="Per chi non vede l'immagine e per Google: «Soggiorno con due finestre sul cortile»." />
                  <Campo nome="altEn" etichetta="In inglese" facoltativo maxLength={200} defaultValue={f.alt_en ?? ""} />
                  {tabella === "progetti" ? <Selezione nome="momento" etichetta="Momento" opzioni={MOMENTI_OPZIONI} defaultValue={f.momento ?? "galleria"} /> : null}
                  <Pulsante type="submit" variante="secondario" dimensione="piccolo">
                    Salva la descrizione
                  </Pulsante>
                </form>
                <div className={stili.comandiFoto}>
                  <form action={spostaFotoVetrinaAzione}>
                    <Nascosti tabella={tabella} scheda={scheda} foto={f.id} />
                    <input type="hidden" name="verso" value="prima" />
                    <Pulsante type="submit" variante="filo" dimensione="piccolo" disabled={i === 0} aria-label={`Sposta la foto ${i + 1} prima`}>
                      Prima
                    </Pulsante>
                  </form>
                  <form action={spostaFotoVetrinaAzione}>
                    <Nascosti tabella={tabella} scheda={scheda} foto={f.id} />
                    <input type="hidden" name="verso" value="dopo" />
                    <Pulsante type="submit" variante="filo" dimensione="piccolo" disabled={i === foto.length - 1} aria-label={`Sposta la foto ${i + 1} dopo`}>
                      Dopo
                    </Pulsante>
                  </form>
                  <Dialogo
                    titolo="Togliere la foto?"
                    descrizione="Sparisce dalla scheda e dal sito. Non si recupera: per rimetterla va caricata di nuovo."
                    apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
                    azioni={
                      <Pulsante type="submit" form={modulo} variante="pericolo">
                        Togli la foto
                      </Pulsante>
                    }
                  >
                    <form id={modulo} action={togliFotoVetrinaAzione}>
                      <Nascosti tabella={tabella} scheda={scheda} foto={f.id} />
                    </form>
                  </Dialogo>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
