// Numeri della panoramica: tutti calcolati dai dati, come dovrà fare il gestionale (SPEC §3.2).

import * as D from "./dati.mjs";
import { somma } from "./base.mjs";

export const aperte = D.operazioni.filter((o) => o.stato !== "chiusa");
export const chiuse = D.operazioni.filter((o) => o.stato === "chiusa");
export const capitaleOggi = somma(aperte, (o) => o.capitale);
export const capitaleRientrato = somma(D.movimenti.filter((m) => m.tipo === "rimborso"), (m) => m.importo);
export const incassati = somma(D.movimenti.filter((m) => m.tipo === "interessi" || m.tipo === "utile"), (m) => m.importo);
export const totaleVersato = somma(D.movimenti.filter((m) => m.verso === "versato"), (m) => m.importo);
export const totaleRicevuto = somma(D.movimenti.filter((m) => m.verso === "ricevuto"), (m) => m.importo);
/** Interessi e utili ancora attesi dalle operazioni aperte, nei due scenari. */
export const vociReddito = ["interessiDaRicevere", "utile"];
export const previsto = {
  peggiore: somma(aperte, (o) => somma(o.stima.filter((s) => vociReddito.includes(s.voce)), (s) => s.peggiore)),
  target: somma(aperte, (o) => somma(o.stima.filter((s) => vociReddito.includes(s.voce)), (s) => s.target)),
};
/** Prossimo incasso: per il prototipo è la seconda rata d'interessi di Quartu, fissata dal contratto. */
export const prossimo = { op: "quartu", data: "2027-04-30", importo: 1400 };
export const avvisiNuovi = D.avvisi.filter((a) => a.nuovo).length;
