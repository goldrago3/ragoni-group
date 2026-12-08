// Area cliente Ragoni Renovation.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

function clientePagina(l) {
  const t = testi[l];
  const c = t.cliente;
  const k = D.cliente;
  const totale = k.budget.preventivo + k.budget.varianti;
  const fasi = k.fasi
    .map((f) => {
      const classe = f.stato === "fatta" ? "fatta" : f.stato === "inCorso" ? "in-corso" : "da-fare";
      const stato = f.stato === "fatta" ? t.comune.fatto : f.stato === "inCorso" ? t.comune.inCorso : t.comune.daFare;
      return `<li class="${classe}"${f.stato === "inCorso" ? ' aria-current="step"' : ""}><span class="nome">${esc(f.nome[l])}<span class="solo-lettori">, ${esc(stato)}</span></span><span class="grigio">${f.data ? dataBreve(f.data, l) : f.stato === "inCorso" ? esc(t.comune.inCorso) : ""}</span></li>`;
    })
    .join("\n      ");
  const sal = k.sal
    .map(
      (s) =>
        `<tr><th scope="row">${s.n}</th><td>${esc(s.periodo[l])}<span class="sotto">${esc(s.impresa)}</span></td><td class="num">${euro(s.importo, l)}</td><td>${esc(c.sal.stati[s.stato])}${s.stato === "daApprovare" ? `<span class="sotto"><a class="link" href="#">${esc(c.sal.approva)}<span class="solo-lettori"> SAL ${s.n}</span></a></span>` : ""}</td></tr>`,
    )
    .join("\n        ");
  const corpo = `<section class="apertura" aria-labelledby="enunciato">
  <p class="aggiornato">${esc(`${k.comune} - ${k.via}`)}. ${esc(k.descrizione[l])}. ${esc(comp(t.comune.aggiornato, { data: quando(D.AGGIORNATO, l) }))}</p>
  <h1 class="enunciato" id="enunciato">${esc(comp(c.enunciato, { r: k.lavori.realizzato, p: k.lavori.previsto }))}</h1>
  <p class="grande">${esc(c.sotto)}</p>
</section>

<section class="sezione" aria-labelledby="avanzamento">
  <h2 class="t2 sezione__titolo" id="avanzamento">${esc(c.avanzamento)}</h2>
  <div class="sezione__corpo">
    <ol class="fasi" aria-label="${esc(c.fasi)}">
      ${fasi}
    </ol>
    <div>
      <p>${esc(comp(t.operazioni.lavoriValore, { r: k.lavori.realizzato, p: k.lavori.previsto }))}</p>
      ${barra(k.lavori.realizzato, k.lavori.previsto, l)}
      <p style="margin-top:14px">${esc(t.operazioni.prossima)}: ${esc(comp(t.operazioni.prossimaValore, { cosa: k.lavori.prossima[l], data: dataLunga(k.lavori.prossimaData, l) }))}</p>
    </div>
    <div class="stima">
      <div class="stima__testa"><h3>${esc(c.consegna)}</h3>${etichettaStima(l)}</div>
      <p class="stima__testo">${esc(c.consegnaTesto)}</p>
      ${scenari(l, dataLunga(k.consegna.peggiore, l), dataLunga(k.consegna.target, l), "", "", true)}
    </div>
  </div>
</section>

<section class="sezione" aria-labelledby="spesa">
  <h2 class="t2 sezione__titolo" id="spesa">${esc(c.budget.titolo)}</h2>
  <ul class="sezione__corpo registro registro--testo">
    <li><span class="registro__voce">${esc(c.budget.preventivo)}</span><span class="cifra">${euro(k.budget.preventivo, l)}</span></li>
    <li><span class="registro__voce">${esc(c.budget.varianti)}</span><span class="cifra">${euro(k.budget.varianti, l)}</span></li>
    <li><span class="registro__voce">${esc(c.budget.totale)}</span><span class="cifra">${euro(totale, l)}</span></li>
    <li><span class="registro__voce">${esc(c.budget.pagato)}</span><span class="cifra">${euro(k.budget.pagato, l)}</span></li>
    <li><span class="registro__voce">${esc(c.budget.resta)}</span><span class="cifra">${euro(totale - k.budget.pagato, l)}</span></li>
  </ul>
</section>

<section class="sezione" aria-labelledby="sal">
  <h2 class="t2 sezione__titolo" id="sal">${esc(c.sal.titolo)}</h2>
  <div class="sezione__corpo">
    <p class="grigio">${esc(c.sal.testo)}</p>
    <table class="tabella">
      <caption class="solo-lettori">${esc(c.sal.didascalia)}</caption>
      <thead><tr><th scope="col">${esc(c.sal.colonne.n)}</th><th scope="col">${esc(c.sal.colonne.periodo)}</th><th scope="col" class="num">${esc(c.sal.colonne.importo)}</th><th scope="col">${esc(c.sal.colonne.stato)}</th></tr></thead>
      <tbody>
        ${sal}
      </tbody>
    </table>
  </div>
</section>

<section class="sezione" aria-labelledby="cantiere">
  <h2 class="t2 sezione__titolo" id="cantiere">${esc(t.scheda.aggiornamenti)}</h2>
  <div class="sezione__corpo">
    ${aggiornamenti(k.aggiornamenti, l)}
  </div>
</section>`;
  return paginaApp({ l, file: "cliente.html", titolo: c.titoloPagina, corrente: "cantiere", corpo, cliente: true });
}

function clientePagamentiPagina(l) {
  const t = testi[l];
  const c = t.cliente;
  const p = c.pagamenti;
  const k = D.cliente;
  const righe = [...k.pagamenti]
    .sort((a, b) => b.data.localeCompare(a.data))
    .map(
      (x) =>
        `<tr><td class="via-telefono">${dataBreve(x.data, l)}</td><td><span class="solo-telefono sotto" aria-hidden="true">${dataBreve(x.data, l)}</span>${esc(x.causale[l])}<span class="sotto">${esc(x.impresa)}</span></td><td class="num">${euro(x.importo, l)}</td><td>${esc(p.stati[x.stato])}</td></tr>`,
    )
    .join("\n        ");
  const corpo = `<header class="pagina__testa">
  <h1 class="t1">${esc(p.titolo)}</h1>
  <p class="aggiornato">${esc(comp(t.comune.aggiornato, { data: quando(D.AGGIORNATO, l) }))}</p>
  <p class="intro grande">${esc(p.testo)}</p>
</header>
<table class="tabella">
  <caption class="solo-lettori">${esc(p.didascalia)}</caption>
  <thead><tr><th scope="col" class="via-telefono">${esc(p.colonne.data)}</th><th scope="col">${esc(p.colonne.causale)}</th><th scope="col" class="num">${esc(p.colonne.importo)}</th><th scope="col">${esc(p.colonne.stato)}</th></tr></thead>
  <tbody>
        ${righe}
  </tbody>
</table>

<section class="sezione" aria-labelledby="documenti">
  <h2 class="t2 sezione__titolo" id="documenti">${esc(p.documenti)}</h2>
  <div class="sezione__corpo">
    <ul class="documenti">
      ${k.documenti.map((d) => rigaDocumento(d, l, false)).join("\n      ")}
    </ul>
  </div>
</section>`;
  return paginaApp({ l, file: "cliente-pagamenti.html", titolo: p.titoloPagina, corrente: "pagamenti", corpo, cliente: true });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area cliente Ragoni Renovation", file: "cliente.html", nome: "Il cantiere: avanzamento, spesa, SAL", fn: clientePagina },
  { gruppo: "Area cliente Ragoni Renovation", file: "cliente-pagamenti.html", nome: "Pagamenti alle imprese e documenti", fn: clientePagamentiPagina },
];
