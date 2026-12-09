// Le Note mie sulla scheda: le leggono amministratore e soci, le scrive solo l'amministratore
// (il comando «Modifica» c'è solo per lui; il database respinge comunque gli altri).
import { Pulsante, Riquadro } from "@/ui";
import stili from "../scheda.module.css";

export function NoteMie({ beneId, testo, eAdmin }: { beneId: string; testo: string | null; eAdmin: boolean }) {
  return (
    <Riquadro
      titolo="Note mie"
      azioni={
        eAdmin ? (
          <Pulsante href={`/immobili/${beneId}/note`} variante="filo" dimensione="piccolo" icona="matita">
            {testo ? "Modifica" : "Scrivi"}
            <span className="solo-lettori"> le Note mie</span>
          </Pulsante>
        ) : undefined
      }
      piede={
        <span className="piccolo grigio">
          {eAdmin ? "Le scrivi solo tu: Claude e le automazioni scrivono nelle Note AI." : "Le scrive solo l'amministratore."}
        </span>
      }
    >
      {testo ? <p className={stili.testoLibero}>{testo}</p> : <p className="grigio piccolo">Nessuna nota.</p>}
    </Riquadro>
  );
}
