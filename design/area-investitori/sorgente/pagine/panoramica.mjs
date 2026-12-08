// Panoramica: la pagina d'arrivo dell'investitore, con il grafico versato e rientrato.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

// ---------- Grafico versato e rientrato ----------

function grafico(l) {
  const t = testi[l].panoramica.grafico;
  const inizio = [2025, 3];
  const fine = [2026, 12];
  const mesi = [];
  for (let [y, m] = inizio; y < fine[0] || (y === fine[0] && m <= fine[1]); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
    mesi.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  const cumulato = (verso) =>
    mesi.map((ym) => somma(D.movimenti.filter((mv) => mv.verso === verso && mv.data.slice(0, 7) <= ym), (mv) => mv.importo));
  const versato = cumulato("versato");
  const rientrato = cumulato("ricevuto");
  const MAX = 150000;
  const W = 1000;
  const H = 300;
  const x = (i) => (i / (mesi.length - 1)) * W;
  const y = (v) => H - (v / MAX) * H;
  const scalini = (serie) => {
    let d = `M0 ${y(serie[0])}`;
    for (let i = 1; i < serie.length; i++) d += ` H${x(i).toFixed(1)} V${y(serie[i]).toFixed(1)}`;
    return d;
  };
  const altezza = "clamp(200px, 22vw, 280px)";
  const griglia = [0, 50000, 100000, 150000];
  const etichetteY = griglia
    .map((v) => `<span class="grafico__y" style="top: calc(${(1 - v / MAX).toFixed(4)} * ${altezza})">${euro(v, l)}</span>`)
    .join("");
  const etichetteX = mesi
    .map((ym, i) => [ym, i])
    .filter(([ym]) => ["03", "09"].includes(ym.slice(5)) || ym === mesi[mesi.length - 1])
    .map(
      ([ym, i]) =>
        `<span class="grafico__x${i === mesi.length - 1 ? " grafico__x--ultima" : ym.slice(5) === "09" ? " grafico__x--secondaria" : ""}" style="left: calc(72px + (100% - 72px) * ${(i / (mesi.length - 1)).toFixed(4)})">${mese(ym, l, true)}</span>`,
    )
    .join("");
  const ultimo = mesi.length - 1;
  const serie = `<span class="grafico__serie" style="top: calc(${(y(versato[ultimo]) / H).toFixed(4)} * ${altezza} - 14px)">${esc(t.versato)} ${euro(versato[ultimo], l)}</span><span class="grafico__serie grafico__serie--rientrato" style="top: calc(${(y(rientrato[ultimo]) / H).toFixed(4)} * ${altezza} - 14px)">${esc(t.rientrato)} ${euro(rientrato[ultimo], l)}</span>`;
  const linee = griglia
    .map((v) => `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? "#000" : "#d6d6d6"}" stroke-width="1" vector-effect="non-scaling-stroke"/>`)
    .join("");
  // Tabella dei dati: solo i mesi in cui qualcosa è cambiato, più oggi.
  const cambi = mesi.filter((ym, i) => i === 0 || i === ultimo || versato[i] !== versato[i - 1] || rientrato[i] !== rientrato[i - 1]);
  const righe = cambi
    .map((ym) => {
      const i = mesi.indexOf(ym);
      return `<tr><th scope="row">${maiuscola(mese(ym, l))}</th><td class="num">${euro(versato[i], l)}</td><td class="num">${euro(rientrato[i], l)}</td></tr>`;
    })
    .join("");
  return `<figure>
  <figcaption class="grigio">${esc(t.testo)}</figcaption>
  <div class="grafico">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      ${linee}
      <path d="${scalini(rientrato)}" fill="none" stroke="#000" stroke-width="2" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>
      <path d="${scalini(versato)}" fill="none" stroke="#000" stroke-width="3" vector-effect="non-scaling-stroke"/>
    </svg>
    ${etichetteY}${etichetteX}${serie}
  </div>
  <p class="legenda" aria-hidden="true"><span><i></i>${esc(t.versato)}</span><span><i class="tratteggio"></i>${esc(t.rientrato)}</span></p>
  <details class="dati-grafico">
    <summary>${esc(t.dati)}</summary>
    <table class="tabella">
      <thead><tr><th scope="col">${esc(t.mese)}</th><th scope="col" class="num">${esc(t.versato)}</th><th scope="col" class="num">${esc(t.rientrato)}</th></tr></thead>
      <tbody>${righe}</tbody>
    </table>
  </details>
</figure>`;
}

function panoramica(l) {
  const t = testi[l];
  const p = t.panoramica;
  const c = p.cifre;
  const qp = opDa(prossimo.op);
  const righeOp = D.operazioni
    .map(
      (op) => `<li><a href="operazione-${op.id}.html">
    <span class="t3">${esc(nomeOp(op))}</span>
    <span class="destra">${esc(t.statoOperazione[op.stato])}</span>
    <span class="grigio piccolo">${esc(t.tipi[op.tipo])}, ${esc(t.formule[op.formula].toLowerCase())}</span>
    <span class="destra piccolo">${euro(op.capitale, l)}</span>
  </a></li>`,
    )
    .join("\n  ");
  const corpo = `<section class="apertura" aria-labelledby="enunciato">
  <p class="aggiornato">${esc(comp(p.saluto, { nome: D.investitore.nome, cognome: D.investitore.cognome }))}. ${esc(comp(t.comune.aggiornato, { data: quando(D.AGGIORNATO, l) }))}</p>
  <h1 class="enunciato" id="enunciato">${comp(esc(p.enunciato), { capitale: euro(capitaleOggi, l), n: t.numeri[aperte.length] })}</h1>
  <p class="grande">${comp(esc(p.sotto), { rientrato: euro(capitaleRientrato, l), incassati: euro(incassati, l) })}</p>
</section>

<section class="sezione" aria-labelledby="sintesi">
  <h2 class="t2 sezione__titolo" id="sintesi">${esc(c.titolo)}</h2>
  <ul class="sezione__corpo registro">
    <li><span class="registro__voce">${esc(c.investito)}</span><span class="registro__nota">${esc(c.investitoNota)}</span><span class="cifra">${euro(capitaleOggi, l)}</span></li>
    <li><span class="registro__voce">${esc(c.rientrato)}</span><span class="registro__nota">${esc(c.rientratoNota)}</span><span class="cifra">${euro(capitaleRientrato, l)}</span></li>
    <li><span class="registro__voce">${esc(c.incassati)}</span><span class="registro__nota">${esc(c.incassatiNota)}</span><span class="cifra">${euro(incassati, l)}</span></li>
    <li><span class="registro__voce">${esc(c.operazioni)}</span><span class="cifra">${esc(comp(c.operazioniValore, { attive: aperte.length, chiuse: chiuse.length }))}</span></li>
  </ul>
</section>

<section class="sezione" aria-labelledby="previsto">
  <h2 class="t2 sezione__titolo" id="previsto">${esc(p.previstoSezione)}</h2>
  <div class="sezione__corpo coppia">
    <div class="stima">
      <div class="stima__testa"><h3>${esc(p.previsto.titolo)}</h3>${etichettaStima(l)}</div>
      <p class="stima__testo">${esc(p.previsto.testo)}</p>
      ${scenari(l, euro(previsto.peggiore, l), euro(previsto.target, l))}
    </div>
    <div class="stima">
      <div class="stima__testa"><h3>${esc(p.prossimo.titolo)}</h3>${etichettaStima(l)}</div>
      <p class="stima__testo">${esc(p.prossimo.cosa)}, <a class="link" href="operazione-${qp.id}.html">${esc(nomeOp(qp))}</a>.</p>
      ${scenari(l, euro(prossimo.importo, l), euro(prossimo.importo, l), dataLunga(prossimo.data, l), dataLunga(prossimo.data, l))}
      <p class="stima__nota">${esc(p.prossimo.uguali)}</p>
    </div>
  </div>
</section>

<section class="sezione" aria-labelledby="grafico">
  <h2 class="t2 sezione__titolo" id="grafico">${esc(p.grafico.titolo)}</h2>
  <div class="sezione__corpo">
    ${grafico(l)}
  </div>
</section>

<section class="sezione" aria-labelledby="lista">
  <h2 class="t2 sezione__titolo" id="lista">${esc(p.operazioni.titolo)}</h2>
  <div class="sezione__corpo">
    <ul class="righe-operazioni">
  ${righeOp}
    </ul>
    <p><a class="link" href="operazioni.html">${esc(p.operazioni.tutte)}</a></p>
  </div>
</section>`;
  return paginaApp({ l, file: "index.html", titolo: p.titoloPagina, corrente: "panoramica", corpo });
}

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area investitori", file: "index.html", nome: "Panoramica", fn: panoramica },
];
