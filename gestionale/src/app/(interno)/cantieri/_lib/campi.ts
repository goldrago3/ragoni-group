// Dai valori letti dal database ai campi dei moduli. I numeri vanno con la virgola, come li
// scrive una persona (li rilegge leggiNumero); le righe del SAL portano contratto e avanzamento
// già dichiarato di ogni lavorazione. Funzioni pure, provate in campi.test.ts.
import type { BaseVoceSal, VoceSal } from "@/server/moduli/cantieri";
import type { RigaSalIniziale } from "../_parti/ModuliSal";

/** Un numero nel campo di un modulo: «1250,5». Mancante = campo vuoto, mai zero. */
export function inCampo(valore: number | null | undefined): string {
  return valore === null || valore === undefined || !Number.isFinite(valore) ? "" : String(valore).replace(".", ",");
}

/**
 * Le righe del modulo di un SAL: una per lavorazione del computo (con l'avanzamento già scritto
 * in questo SAL, se c'è), poi le voci di questo SAL fuori dal computo. Con il contratto l'importo
 * matura dall'avanzamento e non si scrive; senza contratto si scrive l'importo.
 */
export function righeSal(base: readonly BaseVoceSal[], voci: readonly VoceSal[] = []): RigaSalIniziale[] {
  const delComputo = new Set(base.map((b) => b.computo_voce_id));
  return [
    ...base.map((b) => ({
      computoVoceId: b.computo_voce_id,
      categoria: b.categoria,
      descrizione: b.descrizione,
      unitaMisura: b.unita_misura,
      contratto: b.contratto,
      precedente: b.precedente,
      percentuale: inCampo(b.attuale),
      importoVoce: b.contratto === null ? inCampo(b.importo_attuale) : "",
    })),
    ...voci
      .filter((v) => v.computo_voce_id === null || !delComputo.has(v.computo_voce_id))
      .map((v) => ({ descrizione: v.descrizione, contratto: null, precedente: null, percentuale: "", importoVoce: inCampo(v.importo) })),
  ];
}
