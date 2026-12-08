// Documenti.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

function documentiPagina(l) {
  const t = testi[l];
  const d = t.documenti;
  const gruppi = ["contratti", "rendiconti", "ricevute", "riepilogo"]
    .map(
      (g) => `<section class="sezione${g === "contratti" ? " sezione--prima" : ""}" aria-labelledby="g-${g}">
  <h2 class="t2 sezione__titolo" id="g-${g}">${esc(d.gruppi[g])}</h2>
  <div class="sezione__corpo">
    ${g === "riepilogo" ? `<p class="grigio">${esc(d.riepilogoNota)}</p>` : ""}
    <ul class="documenti">
      ${D.documenti.filter((x) => x.gruppo === g).map((x) => rigaDocumento(x, l)).join("\n      ")}
    </ul>
  </div>
</section>`,
    )
    .join("\n\n");
  const corpo = `<header class="pagina__testa">
  <h1 class="t1">${esc(d.titolo)}</h1>
  <p class="intro grande">${esc(d.intro)}</p>
</header>
${gruppi}`;
  return paginaApp({ l, file: "documenti.html", titolo: d.titoloPagina, corrente: "documenti", corpo });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area investitori", file: "documenti.html", nome: "Documenti", fn: documentiPagina },
];
