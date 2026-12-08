// Avvisi.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

function avvisiPagina(l) {
  const t = testi[l];
  const a = t.avvisi;
  const voci = D.avvisi
    .map((av) => {
      const op = opDa(av.op);
      return `<li${av.nuovo ? ' class="nuovo"' : ""}>
    <time datetime="${av.data}">${dataLunga(av.data, l)}</time>
    <p class="avvisi__tipo">${av.nuovo ? `<span class="etichetta" style="margin-right:10px">${esc(a.nuovo)}</span>` : ""}${esc(a.tipi[av.tipo])}</p>
    <p>${esc(av.testo[l])}</p>
    <p class="avvisi__op"><a class="link" href="operazione-${op.id}.html">${esc(nomeOp(op))}</a></p>
  </li>`;
    })
    .join("\n  ");
  const corpo = `<header class="pagina__testa">
  <h1 class="t1">${esc(a.titolo)}</h1>
  <p class="intro grande">${esc(a.intro)}</p>
  <div class="azioni"><button class="bottone bottone--filo bottone--piccolo" type="button">${esc(a.segna)}</button></div>
</header>
<ul class="avvisi">
  ${voci}
</ul>

<section class="sezione" aria-labelledby="email">
  <h2 class="t2 sezione__titolo" id="email">${esc(a.email.titolo)}</h2>
  <form class="sezione__corpo" action="avvisi.html">
    <fieldset>
      <legend class="grigio piccolo" style="padding-bottom:10px">${esc(a.email.legenda)}</legend>
      ${Object.entries(a.tipi).map(([k, v]) => `<label class="spunta" style="min-height:40px"><input type="checkbox" name="email-${k}" checked><span>${esc(v)}</span></label>`).join("\n      ")}
    </fieldset>
    <button class="bottone bottone--filo bottone--piccolo" type="submit">${esc(t.comune.salva)}</button>
  </form>
</section>`;
  return paginaApp({ l, file: "avvisi.html", titolo: a.titoloPagina, corrente: "avvisi", corpo });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area investitori", file: "avvisi.html", nome: "Avvisi", fn: avvisiPagina },
];
