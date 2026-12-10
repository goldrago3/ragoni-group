"use client";
// La sezione Foto: si scatta (fotocamera posteriore, più foto di fila) o si scelgono dalla
// galleria del telefono, e sotto si vede la coda: anteprima, a che punto è ogni foto, la barra
// di tutta la coda. Le foto caricate restano in elenco finché la galleria non le mostra. Le
// foto ferme per un rifiuto si riprovano (anche tutte insieme) o si tolgono dopo una conferma:
// una foto fatta con la fotocamera di solito non finisce nella galleria del telefono, e tolta
// da qui non si recupera.
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Avviso, BarraAvanzamento, CaricaFile, Dialogo, Icona, Pulsante } from "@/ui";
import { MASSIMO_FOTO_PER_VOLTA } from "../tipi";
import { avanzamentoTotale, avvisoScelta, conteggi, riepilogoCoda, testoStato } from "../_lib/coda";
import { useFotoSopralluogo } from "./ContestoFoto";
import stili from "../sopralluogo.module.css";

/** «Togli», con la conferma: la foto non è caricata e sparisce dal telefono. */
function TogliFoto({ nome, togli }: { nome: string; togli: () => void }) {
  const modulo = useId();
  return (
    <Dialogo
      titolo="Togliere la foto?"
      descrizione="Non è ancora caricata: sparisce da questo telefono e non si recupera."
      apri={{ etichetta: "Togli", variante: "filo" }}
      azioni={
        <Pulsante type="submit" form={modulo} variante="pericolo">
          Togli la foto
        </Pulsante>
      }
    >
      {/* method="dialog": confermando, la finestra si chiude da sola. */}
      <form id={modulo} method="dialog" onSubmit={togli}>
        <p className={stili.nomeFoto}>{nome}</p>
      </form>
    </Dialogo>
  );
}

export function CaricaFoto({ etichetta = "Scatta le foto" }: { etichetta?: string }) {
  const { coda, inLinea, motore } = useFotoSopralluogo();
  // Cambia a ogni scelta: i campi file ripartono vuoti, pronti per le prossime foto.
  const [giro, setGiro] = useState(0);
  const [avviso, setAvviso] = useState<string | null>(null);
  const { daCaricare, caricate, inErrore } = conteggi(coda);
  const modulo = useRef<HTMLFormElement>(null);

  // Foto scelte prima che la pagina fosse pronta (connessione lenta): sono nei campi e nessuno le
  // ha ancora prese. Appena la pagina è pronta vanno in coda.
  useEffect(() => {
    const campi = Array.from(modulo.current?.querySelectorAll<HTMLInputElement>('input[type="file"]') ?? []);
    const file = campi.flatMap((campo) => Array.from(campo.files ?? []));
    if (file.length === 0) return;
    for (const campo of campi) campo.value = "";
    motore.aggiungi(file);
  }, [motore]);

  function scelte(evento: ChangeEvent<HTMLFormElement>) {
    const campo: unknown = evento.target;
    if (!(campo instanceof HTMLInputElement) || campo.type !== "file") return;
    const file = Array.from(campo.files ?? []);
    // Il campo si svuota subito: nessuna foto si prende due volte.
    campo.value = "";
    if (file.length === 0) return;
    const { oltre, nonFoto } = motore.aggiungi(file);
    setAvviso(avvisoScelta(oltre, nonFoto, MASSIMO_FOTO_PER_VOLTA));
    setGiro((prima) => prima + 1);
  }

  return (
    <div className={stili.foto}>
      <form ref={modulo} className={stili.sceltaFoto} onChange={scelte} onSubmit={(evento) => evento.preventDefault()}>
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
      <noscript>
        <p className={stili.senzaScript}>Le foto partono con JavaScript: attivalo nel browser e ricarica la pagina.</p>
      </noscript>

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
          {inErrore > 1 ? (
            <div className={stili.comandiCoda}>
              <Pulsante type="button" variante="secondario" onClick={() => motore.riprovaTutte()}>
                {`Riprova le ${inErrore} foto ferme`}
              </Pulsante>
            </div>
          ) : null}
          <ul className={stili.elencoCoda}>
            {coda.map((foto) => (
              <li key={foto.chiave} className={stili.fotoCoda} data-stato={foto.stato}>
                {foto.anteprima ? (
                  // eslint-disable-next-line @next/next/no-img-element -- anteprima locale (blob:) della foto ancora sul telefono: next/image non serve
                  <img src={foto.anteprima} alt="" width={56} height={56} loading="lazy" decoding="async" className={stili.anteprima} />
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
                  {foto.stato === "errore" || foto.stato === "in_attesa" ? <TogliFoto nome={foto.nome} togli={() => motore.togli(foto.chiave)} /> : null}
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
