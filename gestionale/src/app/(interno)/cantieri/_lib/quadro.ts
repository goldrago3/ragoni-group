// Dai dati del cantiere, come li legge il server, agli ingressi dei conti puri (margine.ts e
// confronto.ts). Sta qui, e non nelle pagine, perché la stessa traduzione la usano la scheda e le
// prove sul database: nessuna pagina rifà i conti a modo suo.
import type { Cantiere, DatiRiepilogo } from "@/server/moduli/cantieri";
import { confrontaPreventivi, type Confronto } from "./confronto";
import { calcolaMargine, type DatiMargine, type Margine } from "./margine";

export type DatiConto = Pick<DatiRiepilogo, "computo" | "preventivi" | "vociPreventivi" | "varianti" | "sal" | "vociSal" | "pagamenti">;
export type DateCantiere = Pick<Cantiere, "budget_lavori" | "inizio_effettivo" | "inizio_previsto" | "fine_prevista">;

export function datiMargine(cantiere: DateCantiere, dati: DatiConto, oggi: string): DatiMargine {
  return {
    budget: cantiere.budget_lavori,
    computo: dati.computo.map((v) => ({ id: v.id, importo: v.importo, prezzoRiferimento: v.prezzo_riferimento })),
    preventivi: dati.preventivi.map((p) => ({ id: p.id, stato: p.stato, importo: p.importo })),
    vociPreventivi: dati.vociPreventivi.map((v) => ({ preventivoId: v.preventivo_id, computoVoceId: v.computo_voce_id, importo: v.importo })),
    varianti: dati.varianti.map((v) => ({ stato: v.stato, importo: v.importo })),
    sal: dati.sal.map((s) => ({ id: s.id, stato: s.stato, importo: s.importo, ritenuta: s.ritenuta })),
    vociSal: dati.vociSal.map((v) => ({ salId: v.sal_id, computoVoceId: v.computo_voce_id, importo: v.importo, percentuale: v.percentuale })),
    pagamenti: dati.pagamenti.map((p) => ({ salId: p.sal_id, stato: p.stato, importo: p.importo })),
    inizio: cantiere.inizio_effettivo ?? cantiere.inizio_previsto,
    fine: cantiere.fine_prevista,
    oggi,
  };
}

/** Il quadro economico del cantiere, oggi. */
export function margineCantiere(cantiere: DateCantiere, dati: DatiConto, oggi: string): Margine {
  return calcolaMargine(datiMargine(cantiere, dati, oggi));
}

/** I preventivi arrivati affiancati voce per voce del computo. */
export function confrontoCantiere(dati: Pick<DatiRiepilogo, "computo" | "preventivi" | "vociPreventivi">): Confronto {
  return confrontaPreventivi(
    dati.computo.map((v) => ({ id: v.id, quantita: v.quantita, importo: v.prezzo_riferimento === null ? null : v.importo })),
    dati.preventivi.map((p) => ({ id: p.id, stato: p.stato, importo: p.importo })),
    dati.vociPreventivi.map((v) => ({
      preventivoId: v.preventivo_id,
      computoVoceId: v.computo_voce_id,
      quantita: v.quantita,
      prezzoUnitario: v.prezzo_unitario,
      importo: v.importo,
    })),
  );
}
