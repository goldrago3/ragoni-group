// Formati e piccoli aiuti condivisi da tutte le pagine.

import * as D from "./dati.mjs";

export const NB = "\u00a0";

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const comp = (frase, valori) => frase.replace(/\{(\w+)\}/g, (_, k) => (valori[k] ?? ""));

export function euro(n, l) {
  const s = new Intl.NumberFormat(l === "it" ? "it-IT" : "en-GB", { useGrouping: "always", maximumFractionDigits: 0 }).format(n);
  return l === "it" ? s + NB + "€" : "€" + s;
}

export const MESI = {
  it: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
export const MESI_BREVI = {
  it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};
export const parti = (iso) => iso.slice(0, 10).split("-").map(Number);
export const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** 30 aprile 2027 / 30 April 2027 */
export function dataLunga(iso, l) {
  const [y, m, d] = parti(iso);
  return `${d}${NB}${MESI[l][m - 1]}${NB}${y}`;
}
/** 30/04/2027 / 30 Apr 2027 */
export function dataBreve(iso, l) {
  const [y, m, d] = parti(iso);
  return l === "it" ? `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}` : `${d}${NB}${MESI_BREVI[l][m - 1]}${NB}${y}`;
}
/** aprile 2027 / April 2027 */
export function mese(ym, l, breve = false) {
  const [y, m] = parti(ym + "-01");
  return `${(breve ? MESI_BREVI : MESI)[l][m - 1]}${NB}${y}`;
}
export const ora = (iso) => iso.slice(11, 16);
export const quando = (iso, l) => `${dataLunga(iso, l)}, ${ora(iso)}`;

/** Una data o un mese di una stima, nel formato giusto. */
export function valoreData(v, l) {
  return v.length === 7 ? mese(v, l) : dataLunga(v, l);
}

export const nomeOp = (op) => `${op.comune} - ${op.via}`;
export const opDa = (id) => D.operazioni.find((o) => o.id === id);
export const somma = (lista, f) => lista.reduce((t, x) => t + f(x), 0);

export const altra = (l) => (l === "it" ? "en" : "it");
