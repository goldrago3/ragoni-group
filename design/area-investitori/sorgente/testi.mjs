// Tutti i testi dell'area riservata, italiano e inglese, uniti dai file in testi/ (uno per modulo).
// Per cambiare un testo si modifica il file del suo modulo; le chiavi sono le stesse nelle due lingue.
// Regole: si parla di «le tue operazioni», mai di fondo o portafoglio; nessun invito a investire
// di più; ogni cifra futura è una «stima», con lo scenario peggiore accanto al target.
// {nome} e simili sono segnaposto riempiti dal generatore.

import * as base from "./testi/base.mjs";
import * as accesso from "./testi/accesso.mjs";
import * as panoramica from "./testi/panoramica.mjs";
import * as operazioni from "./testi/operazioni.mjs";
import * as movimenti from "./testi/movimenti.mjs";
import * as documenti from "./testi/documenti.mjs";
import * as profilo from "./testi/profilo.mjs";
import * as avvisi from "./testi/avvisi.mjs";
import * as stati from "./testi/stati.mjs";
import * as cliente from "./testi/cliente.mjs";

const parti = [base, accesso, panoramica, operazioni, movimenti, documenti, profilo, avvisi, stati, cliente];

export const testi = {
  it: Object.assign({}, ...parti.map((p) => p.it)),
  en: Object.assign({}, ...parti.map((p) => p.en)),
};
