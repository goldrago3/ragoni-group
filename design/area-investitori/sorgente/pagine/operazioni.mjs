// Le mie operazioni e la scheda di ogni operazione.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

function operazioniPagina(l) {
  const t = testi[l];
  const o = t.operazioni;
  const blocchi = D.operazioni.map((op) => {
    const lav = op.lavori;
    const lavori =
      op.stato === "lavori"
        ? `<div class="operazione__lavori">
    <p><strong>${esc(o.lavori)}:</strong> ${esc(comp(o.lavoriValore, { r: lav.realizzato, p: lav.previsto }))}</p>
    ${barra(lav.realizzato, lav.previsto, l)}
    <p style="margin-top:14px">${esc(o.prossima)}: ${esc(comp(o.prossimaValore, { cosa: lav.prossima[l], data: dataLunga(lav.prossimaData, l) }))}</p>
  </div>`
        : `<div class="operazione__lavori"><p><strong>${esc(o.lavori)}:</strong> ${esc(o.lavoriFiniti)}, ${dataBreve(op.tappe.lavori.fine, l)}</p></div>`;
    return `<article class="operazione" aria-labelledby="op-${op.id}">
  <div class="operazione__testa">
    <h2 class="t2" id="op-${op.id}"><a href="operazione-${op.id}.html">${esc(nomeOp(op))}</a></h2>
  </div>
  ${fatti(op, l)}
  ${tappe(op, l, true)}
  ${lavori}
  <p class="operazione__azione"><a class="bottone bottone--filo bottone--piccolo" href="operazione-${op.id}.html">${esc(o.apri)}<span class="solo-lettori">: ${esc(nomeOp(op))}</span></a></p>
</article>`;
  });
  const corpo = `<header class="pagina__testa">
  <h1 class="t1">${esc(o.titolo)}</h1>
  <p class="aggiornato">${esc(comp(t.comune.aggiornato, { data: quando(D.AGGIORNATO, l) }))}</p>
  <p class="intro grande">${esc(o.intro)}</p>
</header>
<div class="elenco-operazioni">
${blocchi.join("\n")}
</div>`;
  return paginaApp({ l, file: "operazioni.html", titolo: o.titoloPagina, corrente: "operazioni", corpo });
}

/** Il valore di una riga del «realizzato». */
function valoreRealizzato(r, l) {
  const t = testi[l];
  if (r.voce === "durata") return esc(comp(t.comune.mesi, { n: r.mesi }));
  if (r.voce === "unitaVendute") return l === "it" ? `${r.vendute} di ${r.totali}` : `${r.vendute} of ${r.totali}`;
  return euro(r.importo, l);
}

function valoreStima(s, v, l) {
  const t = testi[l];
  if (s.voce === "durata") return esc(comp(t.comune.mesi, { n: v }));
  if (typeof v === "string") return valoreData(v, l);
  return euro(v, l);
}

function scheda(op, l) {
  const t = testi[l];
  const s = t.scheda;
  const chiusa = op.stato === "chiusa";
  const realizzato = op.realizzato
    .map(
      (r) =>
        `<li class="${["durata", "unitaVendute"].includes(r.voce) ? "" : ""}"><span class="registro__voce">${esc(t.voci[r.voce])}</span>${r.data ? `<span class="registro__nota">${dataLunga(r.data, l)}</span>` : ""}<span class="cifra">${valoreRealizzato(r, l)}</span></li>`,
    )
    .join("\n        ");
  const vociStima = chiusa ? op.stimaAvvio : op.stima;
  const righeStima = vociStima
    .map(
      (v) =>
        `<tr><th scope="row">${esc(t.voci[v.voce])}</th><td>${valoreStima(v, v.peggiore, l)}</td><td>${valoreStima(v, v.target, l)}</td></tr>`,
    )
    .join("\n          ");
  const lav = op.lavori;
  const lavori =
    op.stato === "lavori"
      ? `<p class="grande">${esc(comp(s.lavoriTesto, { r: lav.realizzato, p: lav.previsto }))}</p>
    ${barra(lav.realizzato, lav.previsto, l)}
    <p>${esc(comp(s.prossima, { cosa: lav.prossima[l].toLowerCase(), data: dataLunga(lav.prossimaData, l) }))}</p>`
      : `<p class="grande">${esc(t.operazioni.lavoriFiniti)}, ${dataLunga(op.tappe.lavori.fine, l)}.</p>`;
  const foto = ["prima", "durante", "dopo"]
    .map((fase) => {
      const nome = op.foto[fase];
      return nome
        ? `<figure><img src="../foto/${nome}.jpg" alt="${esc(t.fotoAlt[nome])}" width="1200" height="800" loading="lazy"><figcaption>${esc(s[fase])}</figcaption></figure>`
        : `<figure><div class="foto-mancante">${esc(s.dopoNonAncora)}</div><figcaption>${esc(s[fase])}</figcaption></figure>`;
    })
    .join("\n      ");
  const unita = op.unita
    .map((u) => {
      const prezzo = u.prezzo ? (u.stato === "venduta" ? euro(u.prezzo, l) : esc(comp(s.prezzoRichiesto, { prezzo: euro(u.prezzo, l) }))) : "";
      return `<tr><th scope="row">${esc(u.nome[l])}</th><td class="num">${u.mq}${NB}m²</td><td class="num">${prezzo}</td><td class="num">${u.data ? dataBreve(u.data, l) : ""}</td><td>${esc(s.statiUnita[u.stato])}</td></tr>`;
    })
    .join("\n        ");
  const documenti = D.documenti.filter((d) => d.op === op.id).map((d) => rigaDocumento(d, l, false)).join("\n      ");
  const movimenti = D.movimenti.filter((m) => m.op === op.id);
  const corpo = `<a class="torna" href="operazioni.html">${esc(s.torna)}</a>
<header class="scheda-testa">
  <h1 class="t1">${esc(nomeOp(op))}</h1>
  <p class="grande">${esc(op.descrizione[l])}</p>
  ${fatti(op, l)}
  ${tappe(op, l)}
</header>

<section class="sezione" aria-labelledby="numeri">
  <h2 class="t2 sezione__titolo" id="numeri">${esc(s.numeri)}</h2>
  <div class="sezione__corpo colonne-numeri">
    <div class="realizzato">
      <h3>${esc(s.realizzato)}</h3>
      <ul class="registro registro--testo">
        ${realizzato}
      </ul>
      ${chiusa ? `<p class="esito" style="margin-top:20px">${esc(op.esito[l])}</p>` : ""}
    </div>
    <div class="stima">
      <div class="stima__testa"><h3>${esc(chiusa ? s.stimaAvvio : s.stima)}</h3>${etichettaStima(l)}</div>
      <table class="tabella-stima">
        <thead><tr><th scope="col"><span class="solo-lettori">${esc(l === "it" ? "Voce" : "Item")}</span></th><th scope="col">${esc(t.comune.peggiore)}</th><th scope="col">${esc(t.comune.target)}</th></tr></thead>
        <tbody>
          ${righeStima}
        </tbody>
      </table>
      ${op.notaStima ? `<p class="stima__nota">${esc(op.notaStima[l])}</p>` : ""}
    </div>
  </div>
</section>

<section class="sezione" aria-labelledby="lavori">
  <h2 class="t2 sezione__titolo" id="lavori">${esc(s.lavori)}</h2>
  <div class="sezione__corpo">
    ${lavori}
    <h3 class="t3" style="margin-top:40px">${esc(s.aggiornamenti)}</h3>
    ${aggiornamenti(op.aggiornamenti, l)}
  </div>
</section>

<section class="sezione" aria-labelledby="foto">
  <h2 class="t2 sezione__titolo" id="foto">${esc(s.foto)}</h2>
  <div class="sezione__corpo foto-fasi">
      ${foto}
  </div>
</section>

<section class="sezione" aria-labelledby="unita">
  <h2 class="t2 sezione__titolo" id="unita">${esc(s.unita)}</h2>
  <div class="sezione__corpo scorre" tabindex="0">
    <table class="tabella">
      <thead><tr><th scope="col">${esc(s.colonne.unita)}</th><th scope="col" class="num">${esc(s.colonne.mq)}</th><th scope="col" class="num">${esc(s.colonne.prezzo)}</th><th scope="col" class="num">${esc(s.colonne.data)}</th><th scope="col">${esc(s.colonne.stato)}</th></tr></thead>
      <tbody>
        ${unita}
      </tbody>
    </table>
  </div>
</section>

<section class="sezione" aria-labelledby="documenti">
  <h2 class="t2 sezione__titolo" id="documenti">${esc(s.documenti)}</h2>
  <div class="sezione__corpo">
    <ul class="documenti">
      ${documenti}
    </ul>
  </div>
</section>

<section class="sezione" aria-labelledby="movimenti">
  <h2 class="t2 sezione__titolo" id="movimenti">${esc(s.movimenti)}</h2>
  <div class="sezione__corpo">
    ${tabellaMovimenti(movimenti, l, { conOperazione: false, didascalia: s.movimenti })}
  </div>
</section>`;
  return paginaApp({ l, file: `operazione-${op.id}.html`, titolo: nomeOp(op), corrente: "operazioni", esatta: false, corpo });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area investitori", file: "operazioni.html", nome: "Le mie operazioni", fn: operazioniPagina },
  ...D.operazioni.map((op) => ({
    gruppo: "Area investitori",
    file: `operazione-${op.id}.html`,
    nome: `Scheda: ${nomeOp(op)} (${testi.it.statoOperazione[op.stato].toLowerCase()})`,
    fn: (l) => scheda(op, l),
  })),
];
