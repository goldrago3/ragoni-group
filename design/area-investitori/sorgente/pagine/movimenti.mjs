// Movimenti, con i filtri.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

function movimentiPagina(l) {
  const t = testi[l];
  const m = t.movimenti;
  const scelta = (nome, valore, testo, attiva = false) =>
    `<label class="scelta-testo"><input type="radio" name="${nome}" id="${nome}-${valore}" value="${valore}"${attiva ? " checked" : ""}><span>${esc(testo)}</span></label>`;
  const corpo = `<header class="pagina__testa">
  <h1 class="t1">${esc(m.titolo)}</h1>
  <p class="aggiornato">${esc(comp(t.comune.aggiornato, { data: quando(D.AGGIORNATO, l) }))}</p>
  <p class="intro grande">${esc(m.intro)}</p>
</header>
<dl class="totali">
  <div><dt>${esc(m.totali.versato)}</dt><dd class="cifra">${euro(totaleVersato, l)}</dd></div>
  <div><dt>${esc(m.totali.ricevuto)}</dt><dd class="cifra">${euro(totaleRicevuto, l)}</dd></div>
</dl>
<div class="movimenti">
  <form class="filtri" style="margin-top:48px" aria-label="${esc(m.filtri)}">
    <fieldset>
      <legend>${esc(m.tipo)}</legend>
      <div class="scelte">
        ${scelta("tipo", "tutti", m.tutti, true)}
        ${Object.entries(m.tipiFiltro).map(([k, v]) => scelta("tipo", k, v)).join("\n        ")}
      </div>
    </fieldset>
    <fieldset>
      <legend>${esc(m.operazione)}</legend>
      <div class="scelte">
        ${scelta("op", "tutte", m.tutte, true)}
        ${D.operazioni.map((op) => scelta("op", op.id, op.comune)).join("\n        ")}
      </div>
    </fieldset>
  </form>
  <div style="margin-top:32px">
    ${tabellaMovimenti(D.movimenti, l)}
  </div>
  <p class="piccolo grigio" style="margin-top:16px">${esc(m.nota)}</p>
</div>`;
  return paginaApp({ l, file: "movimenti.html", titolo: m.titoloPagina, corrente: "movimenti", corpo });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area investitori", file: "movimenti.html", nome: "Movimenti, con i filtri", fn: movimentiPagina },
];
