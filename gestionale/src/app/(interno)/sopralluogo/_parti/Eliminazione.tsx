// Eliminare il sopralluogo, dopo una conferma: note, check list rapida e ore si perdono; le foto
// restano tra i documenti dell'immobile (il legame col sopralluogo si toglie da solo).
import { Dialogo, Pulsante } from "@/ui";
import { eliminaAzione } from "../azioni";
import { quanteFoto } from "../valori";
import stili from "../sopralluogo.module.css";

export function Eliminazione({ sopralluogoId, codice, foto }: { sopralluogoId: string; codice: string; foto: number }) {
  const modulo = `elimina-${sopralluogoId}`;
  return (
    <div className={stili.pericolo}>
      <Dialogo
        titolo="Eliminare il sopralluogo?"
        descrizione="Note, check list rapida, ore e «Chi c'era» si perdono: non si recuperano."
        apri={{ etichetta: "Elimina il sopralluogo", variante: "filo" }}
        azioni={
          <Pulsante type="submit" form={modulo} variante="pericolo">
            Elimina
          </Pulsante>
        }
      >
        <form id={modulo} action={eliminaAzione}>
          <input type="hidden" name="sopralluogo" value={sopralluogoId} />
          <p>
            {foto > 0
              ? `${quanteFoto(foto)}: ${foto === 1 ? "resta" : "restano"} tra i documenti dell'immobile ${codice}.`
              : "Il sopralluogo non ha foto."}{" "}
            Le foto ancora in caricamento da questo telefono si fermano.
          </p>
        </form>
      </Dialogo>
    </div>
  );
}
