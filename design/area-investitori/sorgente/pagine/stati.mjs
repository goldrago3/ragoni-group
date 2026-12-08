// Stati: nessuna operazione, caricamento, errore.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

function vuotoPagina(l) {
  const t = testi[l];
  const v = t.stati.vuoto;
  const corpo = `<div class="stato-pagina">
  <h1 class="t1">${esc(v.titolo)}</h1>
  <p class="grande">${esc(v.testo)}</p>
  <p><a class="link" href="${t.contatti}">${esc(v.domande)}</a></p>
</div>`;
  return paginaApp({ l, file: "vuoto.html", titolo: v.titoloPagina, corrente: "panoramica", corpo, nuovi: 0 });
}

function caricamentoPagina(l) {
  const t = testi[l];
  const c = t.stati.caricamento;
  const corpo = `<h1 class="solo-lettori">${esc(c.titoloPagina)}</h1>
<p class="caricamento__testo" role="status">${esc(c.testo)}</p>
<div aria-hidden="true">
  <span class="scheletro scheletro--titolo" style="margin-top:24px"></span>
  <div style="margin-top:56px">
    <span class="scheletro scheletro--riga"></span>
    <span class="scheletro scheletro--riga"></span>
    <span class="scheletro scheletro--riga"></span>
    <span class="scheletro scheletro--riga"></span>
  </div>
</div>`;
  return paginaApp({ l, file: "caricamento.html", titolo: c.titoloPagina, corrente: "panoramica", corpo, busy: true });
}

function errorePagina(l) {
  const t = testi[l];
  const e = t.stati.errore;
  const corpo = `<div class="stato-pagina" role="alert">
  <h1 class="t1">${esc(e.titolo)}</h1>
  <p class="grande">${esc(e.testo)}</p>
  <div class="azioni"><a class="bottone" href="index.html">${esc(e.riprova)}</a><a class="link" href="${t.contatti}">${esc(e.scrivici)}</a></div>
  <p class="grigio piccolo">${esc(comp(e.ultimo, { data: quando("2026-12-06T18:40", l) }))}</p>
</div>`;
  return paginaApp({ l, file: "errore.html", titolo: e.titoloPagina, corrente: "panoramica", corpo });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Stati", file: "vuoto.html", nome: "Nessuna operazione ancora", fn: vuotoPagina },
  { gruppo: "Stati", file: "caricamento.html", nome: "Caricamento", fn: caricamentoPagina },
  { gruppo: "Stati", file: "errore.html", nome: "Errore", fn: errorePagina },
];
