// L'esito di un calcolo salvato in breve, per gli elenchi. Il max veloce non ha esito: è una
// stima da annuncio, non un Calcolo ROI. Un Calcolo ROI senza esito è «Incompleto».
import type { RigaCalcolo } from "@/server/moduli/conti";
import { EtichettaStato } from "@/ui";
import { NOMI_ESITI, TONI_ESITI } from "../tipi";

export function EsitoCalcolo({ riga }: { riga: Pick<RigaCalcolo, "tipo" | "esito"> }) {
  if (riga.tipo === "veloce") return <EtichettaStato tono="neutro">Stima veloce</EtichettaStato>;
  const esito = riga.esito ?? "incompleto";
  return <EtichettaStato tono={TONI_ESITI[esito]}>{NOMI_ESITI[esito]}</EtichettaStato>;
}
