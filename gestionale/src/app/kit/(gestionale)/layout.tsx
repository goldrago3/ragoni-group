// Le pagine modello del campionario (elenco, scheda, modulo) dentro il guscio vero.
// Le voci del menu portano ai moduli veri: qui si accende «Pipeline» perché le pagine ne sono il modello.
import type { ReactNode } from "react";
import { Avviso, Guscio } from "@/ui";
import { esciDiProva } from "../azioni";
import { UTENTE_DI_PROVA } from "../dati";
import { soloKit } from "../guardia";

const ALIAS = { "/kit/pipeline": "/mercato", "/kit/scheda": "/mercato", "/kit/modulo": "/mercato" };

export default function LayoutModelli({ children }: { children: ReactNode }) {
  soloKit();
  return (
    <Guscio
      utente={UTENTE_DI_PROVA}
      esci={esciDiProva}
      alias={ALIAS}
      ambiente="Campionario: dati inventati"
      avvisi={
        <Avviso variante="striscia" tipo="attenzione" titolo="Parametri di esempio.">
          I conti usano valori di prova, non quelli approvati dai soci.
        </Avviso>
      }
    >
      {children}
    </Guscio>
  );
}
