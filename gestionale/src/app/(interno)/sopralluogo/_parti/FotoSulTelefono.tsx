"use client";
// Le foto rimaste sul telefono, in testa alla scelta del sopralluogo: scattate e non ancora
// caricate, perché la pagina si è chiusa prima o la rete non c'era. Stanno nella memoria del
// telefono di chi le ha scattate e salgono dalla pagina del loro sopralluogo: da qui ci si torna
// con un tocco, o le si toglie dopo una conferma se non servono più (sopralluogo eliminato, foto
// sbagliate). Quelle che questa scheda sta già caricando si contano soltanto: stanno salendo.
import { useEffect, useId, useState } from "react";
import { Avviso, Dialogo, Pulsante } from "@/ui";
import { fotoSulTelefono, type FotoRimaste } from "@/lib/sul-telefono";
import { togliFotoDelSopralluogo } from "../_lib/browser";
import { iscriviMotori, motoreAttivo } from "../_lib/registro";
import stili from "../sopralluogo.module.css";

interface Gruppo extends FotoRimaste {
  /** Un motore di questa scheda le sta caricando adesso. */
  inCaricamento: boolean;
}

function quali(gruppo: FotoRimaste): string {
  return `${gruppo.quante === 1 ? "1 foto" : `${gruppo.quante} foto`}${gruppo.etichetta ? ` di ${gruppo.etichetta}` : ""}`;
}

function Rimaste({ gruppo, togli }: { gruppo: Gruppo; togli: () => void }) {
  const modulo = useId();
  return (
    <li className={stili.rimasta}>
      <span>
        <strong>{quali(gruppo)}</strong> · {gruppo.inCaricamento ? "stanno salendo" : "da caricare"}
      </span>
      <span className={stili.comandiRimasta}>
        <Pulsante href={`/sopralluogo/${gruppo.sopralluogoId}#foto`} variante="secondario" dimensione="piccolo">
          {gruppo.inCaricamento ? "Guarda" : "Apri e carica"}
        </Pulsante>
        {gruppo.inCaricamento ? null : (
          <Dialogo
            titolo="Togliere le foto dal telefono?"
            descrizione="Non sono caricate: spariscono da questo telefono e non si recuperano."
            apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
            azioni={
              <Pulsante type="submit" form={modulo} variante="pericolo">
                Togli le foto
              </Pulsante>
            }
          >
            <form id={modulo} method="dialog" onSubmit={togli}>
              <p>{quali(gruppo)}.</p>
            </form>
          </Dialogo>
        )}
      </span>
    </li>
  );
}

export function FotoSulTelefono({ utenteId }: { utenteId: string }) {
  const [gruppi, setGruppi] = useState<readonly Gruppo[]>([]);
  // Cambia dopo «Togli»: si rilegge la memoria.
  const [giro, setGiro] = useState(0);

  useEffect(() => {
    let vivo = true;
    let attesa: number | null = null;
    const leggi = () => {
      attesa = null;
      void fotoSulTelefono(utenteId).then((rimaste) => {
        if (!vivo) return;
        setGruppi(rimaste.map((gruppo) => ({ ...gruppo, inCaricamento: (motoreAttivo(utenteId, gruppo.sopralluogoId)?.daCaricare() ?? 0) > 0 })));
      });
    };
    // Mentre una foto sale il motore cambia di continuo (l'avanzamento): si rilegge al più una volta al secondo.
    const presto = () => {
      attesa ??= window.setTimeout(leggi, 1_000);
    };
    leggi();
    const smetti = iscriviMotori(utenteId, presto);
    return () => {
      vivo = false;
      smetti();
      if (attesa !== null) window.clearTimeout(attesa);
    };
  }, [utenteId, giro]);

  if (gruppi.length === 0) return null;
  return (
    <Avviso tipo="attenzione" titolo="Foto non ancora caricate">
      <p>Sono solo su questo telefono e salgono dalla pagina del loro sopralluogo. Dopo due settimane si tolgono da sole.</p>
      <ul className={stili.rimaste}>
        {gruppi.map((gruppo) => (
          <Rimaste
            key={gruppo.sopralluogoId}
            gruppo={gruppo}
            togli={() => {
              motoreAttivo(utenteId, gruppo.sopralluogoId)?.togliFerme();
              void togliFotoDelSopralluogo(utenteId, gruppo.sopralluogoId)
                .catch(() => {})
                .finally(() => setGiro((prima) => prima + 1));
            }}
          />
        ))}
      </ul>
    </Avviso>
  );
}
