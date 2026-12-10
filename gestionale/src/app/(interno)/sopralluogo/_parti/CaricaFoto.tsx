"use client";
// La sezione Foto: si scatta (fotocamera posteriore, più foto di fila) o si scelgono dalla
// galleria del telefono, e sotto si vede la coda: anteprima, a che punto è ogni foto, la barra
// di tutta la coda. Le foto ferme per un errore si riprovano o si tolgono con un tocco.
import { useState, type ChangeEvent } from "react";
import { Avviso, BarraAvanzamento, CaricaFile, Icona, Pulsante } from "@/ui";
import { MASSIMO_FOTO_PER_VOLTA } from "../tipi";
import { avanzamentoTotale, conteggi, riepilogoCoda, testoStato } from "../_lib/coda";
import { useFotoSopralluogo } from "./ContestoFoto";
import stili from "../sopralluogo.module.css";

export function CaricaFoto({ etichetta = "Scatta le foto" }: { etichetta?: string }) {
  const { coda, inLinea, motore } = useFotoSopralluogo();
  // Cambia a ogni scelta: i campi file ripartono vuoti, pronti per le prossime foto.
  const [giro, setGiro] = useState(0);
  const [avviso, setAvviso] = useState<string | null>(null);
  const { daCaricare, caricate } = conteggi(coda);

  function scelte(evento: ChangeEvent<HTMLFormElement>) {
    const campo: unknown = evento.target;
    if (!(campo instanceof HTMLInputElement) || campo.type !== "file") return;
    const file = Array.from(campo.files ?? []);
    if (file.length === 0) return;
    const fuori = motore.aggiungi(file);
    setAvviso(fuori > 0 ? `${fuori === 1 ? "1 foto non aggiunta" : `${fuori} foto non aggiunte`}: al massimo ${MASSIMO_FOTO_PER_VOLTA} per volta. Sceglile di nuovo.` : null);
    setGiro((prima) => prima + 1);
  }

  return (
    <div className={stili.foto}>
      <form className={stili.sceltaFoto} onChange={scelte} onSubmit={(evento) => evento.preventDefault()}>
        <CaricaFile
          key={`scatta-${giro}`}
          nome="scatti"
          etichetta={etichetta}
          fotocamera
          multiplo
          accetta="image/*"
          aiuto="Partono una alla volta e ognuna si conferma: intanto puoi continuare a scattare."
        />
        <label className={stili.daGalleria}>
          <input key={`galleria-${giro}`} type="file" name="galleria" accept="image/*" multiple className="solo-lettori" />
          <Icona nome="carica" dimensione={18} />
          Scegli dalla galleria
        </label>
      </form>

      {avviso ? (
        <Avviso tipo="attenzione" variante="striscia">
          {avviso}
        </Avviso>
      ) : null}
      {!inLinea && daCaricare > 0 ? (
        <Avviso tipo="attenzione" variante="striscia" titolo="Senza rete">
          Le foto restano sul telefono e partono da sole appena torna la connessione.
        </Avviso>
      ) : null}

      {coda.length > 0 ? (
        <section className={stili.coda} aria-label="Foto in caricamento">
          <BarraAvanzamento
            etichetta="Caricamento"
            valore={avanzamentoTotale(coda)}
            testo={riepilogoCoda(coda) || `${caricate === 1 ? "1 foto caricata" : `${caricate} foto caricate`}`}
          />
          <ul className={stili.elencoCoda}>
            {coda.map((foto) => (
              <li key={foto.chiave} className={stili.fotoCoda} data-stato={foto.stato}>
                {foto.anteprima ? (
                  // eslint-disable-next-line @next/next/no-img-element -- anteprima locale (blob:) della foto ancora sul telefono: next/image non serve
                  <img src={foto.anteprima} alt="" width={56} height={56} className={stili.anteprima} />
                ) : (
                  <span className={stili.anteprima} aria-hidden="true" />
                )}
                <div className={stili.fotoTesto}>
                  <span className={stili.nomeFoto}>{foto.nome}</span>
                  <span className={stili.statoFoto}>{testoStato(foto)}</span>
                  {foto.stato === "invio" ? <progress className={stili.progresso} max={1} value={foto.avanzamento} aria-label={`Invio di ${foto.nome}`} /> : null}
                </div>
                <div className={stili.comandiFoto}>
                  {foto.stato === "errore" ? (
                    <Pulsante type="button" variante="secondario" onClick={() => motore.riprova(foto.chiave)} aria-label={`Riprova ${foto.nome}`}>
                      Riprova
                    </Pulsante>
                  ) : null}
                  {foto.stato === "errore" || foto.stato === "in_attesa" ? (
                    <Pulsante type="button" variante="filo" onClick={() => motore.togli(foto.chiave)} aria-label={`Togli ${foto.nome}`}>
                      Togli
                    </Pulsante>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <p className="solo-lettori" aria-live="polite">
            {riepilogoCoda(coda)}
          </p>
        </section>
      ) : null}
    </div>
  );
}
