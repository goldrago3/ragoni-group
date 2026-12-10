"use client";
// «Esci» che non fa perdere il lavoro del sopralluogo. L'uscita (/esci) fa cancellare al browser
// la memoria del sito (Clear-Site-Data «storage») e con lei le foto non ancora caricate e le
// bozze del taccuino non salvate. Prima di uscire la pagina le conta (src/lib/sul-telefono.ts)
// e, se chi esce ne ha, chiede conferma: «Aspetta» chiude il dialogo, «Esci lo stesso» esce.
// Senza lavoro in sospeso si esce subito, come prima; senza JavaScript il modulo va a /esci
// come sempre (il server non vede la memoria del telefono, quindi non c'è niente da contare).
// Se il conteggio non riesce si avvisa lo stesso («non si sa», lavoroDaAvvisare). Il dialogo dice
// anche, sempre, che su un telefono condiviso si cancella il lavoro non inviato delle altre
// persone: la pagina non lo legge (non è suo), ma «storage» butta la memoria del sito per intero.
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AVVISO_TELEFONO_CONDIVISO,
  consiglioUscita,
  descriviSopralluogo,
  fraseUscita,
  lavoroDaAvvisare,
  titoloUscita,
  type LavoroSulTelefono,
} from "@/lib/sul-telefono";
import { FinestraDialogo } from "../Dialogo";
import { Pulsante } from "../Pulsante";
import type { AzioneEsci } from "./condivisi";
import stili from "./Guscio.module.css";

export interface ModuloUscitaProps {
  /** Dove va l'uscita: un indirizzo (il modulo fa POST lì) oppure una Server Action. */
  esci: AzioneEsci;
  /** Chi esce: si conta il suo lavoro in sospeso sul telefono. Senza, si esce subito. */
  utenteId?: string;
  /** Esce da tutti i dispositivi (ovunque=1 per /esci). */
  ovunque?: boolean;
  className?: string;
  /** Il pulsante che esce (type="submit"). */
  children: ReactNode;
}

export function ModuloUscita({ esci, utenteId, ovunque, className, children }: ModuloUscitaProps) {
  const modulo = useRef<HTMLFormElement>(null);
  const finestra = useRef<HTMLDialogElement>(null);
  // L'invio deciso (niente in sospeso, o «Esci lo stesso») passa senza contare di nuovo.
  const decisa = useRef(false);
  const inConteggio = useRef(false);
  const [lavoro, setLavoro] = useState<LavoroSulTelefono | null>(null);

  useEffect(() => {
    if (lavoro && !finestra.current?.open) finestra.current?.showModal();
  }, [lavoro]);

  function esciAdesso() {
    const form = modulo.current;
    if (!form) return;
    decisa.current = true;
    finestra.current?.close();
    // requestSubmit passa da onSubmit e dall'azione di React; submit() solo dove manca (iOS 15).
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.submit();
  }

  function invia(evento: FormEvent<HTMLFormElement>) {
    if (decisa.current) {
      decisa.current = false;
      return;
    }
    if (!utenteId) return;
    evento.preventDefault();
    if (inConteggio.current) return;
    inConteggio.current = true;
    void lavoroDaAvvisare(utenteId).then(
      (trovato) => {
        inConteggio.current = false;
        if (trovato) setLavoro(trovato);
        else esciAdesso();
      },
      () => {
        // lavoroDaAvvisare non rifiuta; se succedesse, «Esci» non deve restare fermo fino al
        // ricaricamento della pagina: si esce, come senza JavaScript.
        inConteggio.current = false;
        esciAdesso();
      },
    );
  }

  return (
    <>
      <form ref={modulo} action={esci} method={typeof esci === "string" ? "post" : undefined} onSubmit={invia} className={className}>
        {ovunque ? <input type="hidden" name="ovunque" value="1" /> : null}
        {children}
      </form>
      {/* Fuori dal modulo e dal menu che lo contiene (la tendina, il pannello del telefono): il
          dialogo si vede anche se quelli si chiudono. */}
      {lavoro
        ? createPortal(
            <FinestraDialogo
              ref={finestra}
              titolo={titoloUscita(lavoro)}
              descrizione={fraseUscita(lavoro)}
              annulla="Aspetta"
              onClose={() => setLavoro(null)}
              azioni={
                <Pulsante variante="pericolo" onClick={esciAdesso}>
                  Esci lo stesso
                </Pulsante>
              }
            >
              {lavoro.sopralluoghi.length > 0 ? (
                <>
                  <p>{consiglioUscita(lavoro)}</p>
                  <ul className={stili.inSospeso}>
                    {lavoro.sopralluoghi.map((sopralluogo) => {
                      const { titolo, dettaglio } = descriviSopralluogo(sopralluogo);
                      return (
                        <li key={sopralluogo.sopralluogoId}>
                          <Link href={`/sopralluogo/${sopralluogo.sopralluogoId}`} onClick={() => finestra.current?.close()}>
                            {titolo}
                          </Link>
                          : {dettaglio}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}
              <p className="piccolo grigio">{AVVISO_TELEFONO_CONDIVISO}</p>
            </FinestraDialogo>,
            document.body,
          )
        : null}
    </>
  );
}
