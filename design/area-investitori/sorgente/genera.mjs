// Genera il prototipo dell'area riservata: pagine HTML statiche in it/ e en/, più l'indice.
// Uso, dalla cartella design/area-investitori:  node sorgente/genera.mjs
// Le pagine generate si aprono con un doppio clic, senza server e senza build.
// Dati in dati.mjs (inventati), testi in testi.mjs. Qui solo la struttura.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { testi } from "./testi.mjs";
import * as D from "./dati.mjs";

const RADICE = join(dirname(fileURLToPath(import.meta.url)), "..");
const LINGUE = ["it", "en"];
const NB = " ";

// ---------- Controllo: le due lingue hanno le stesse voci ----------

function chiavi(o, prefisso = "") {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? chiavi(v, prefisso + k + ".") : [prefisso + k],
  );
}
{
  const a = new Set(chiavi(testi.it));
  const b = new Set(chiavi(testi.en));
  const mancanti = [...a].filter((k) => !b.has(k)).concat([...b].filter((k) => !a.has(k)));
  if (mancanti.length) throw new Error("Voci diverse tra it ed en: " + mancanti.join(", "));
}

// ---------- Formati ----------

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const comp = (frase, valori) => frase.replace(/\{(\w+)\}/g, (_, k) => (valori[k] ?? ""));

function euro(n, l) {
  const s = new Intl.NumberFormat(l === "it" ? "it-IT" : "en-GB", { useGrouping: "always", maximumFractionDigits: 0 }).format(n);
  return l === "it" ? s + NB + "€" : "€" + s;
}

const MESI = {
  it: ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const MESI_BREVI = {
  it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};
const parti = (iso) => iso.slice(0, 10).split("-").map(Number);
const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** 30 aprile 2027 / 30 April 2027 */
function dataLunga(iso, l) {
  const [y, m, d] = parti(iso);
  return `${d}${NB}${MESI[l][m - 1]}${NB}${y}`;
}
/** 30/04/2027 / 30 Apr 2027 */
function dataBreve(iso, l) {
  const [y, m, d] = parti(iso);
  return l === "it" ? `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}` : `${d}${NB}${MESI_BREVI[l][m - 1]}${NB}${y}`;
}
/** aprile 2027 / April 2027 */
function mese(ym, l, breve = false) {
  const [y, m] = parti(ym + "-01");
  return `${(breve ? MESI_BREVI : MESI)[l][m - 1]}${NB}${y}`;
}
const ora = (iso) => iso.slice(11, 16);
const quando = (iso, l) => `${dataLunga(iso, l)}, ${ora(iso)}`;

/** Una data o un mese di una stima, nel formato giusto. */
function valoreData(v, l) {
  return v.length === 7 ? mese(v, l) : dataLunga(v, l);
}

const nomeOp = (op) => `${op.comune} - ${op.via}`;
const opDa = (id) => D.operazioni.find((o) => o.id === id);
const somma = (lista, f) => lista.reduce((t, x) => t + f(x), 0);

// ---------- Numeri della panoramica: tutti calcolati dai dati ----------

const aperte = D.operazioni.filter((o) => o.stato !== "chiusa");
const chiuse = D.operazioni.filter((o) => o.stato === "chiusa");
const capitaleOggi = somma(aperte, (o) => o.capitale);
const capitaleRientrato = somma(D.movimenti.filter((m) => m.tipo === "rimborso"), (m) => m.importo);
const incassati = somma(D.movimenti.filter((m) => m.tipo === "interessi" || m.tipo === "utile"), (m) => m.importo);
const totaleVersato = somma(D.movimenti.filter((m) => m.verso === "versato"), (m) => m.importo);
const totaleRicevuto = somma(D.movimenti.filter((m) => m.verso === "ricevuto"), (m) => m.importo);
/** Interessi e utili ancora attesi dalle operazioni aperte, nei due scenari. */
const vociReddito = ["interessiDaRicevere", "utile"];
const previsto = {
  peggiore: somma(aperte, (o) => somma(o.stima.filter((s) => vociReddito.includes(s.voce)), (s) => s.peggiore)),
  target: somma(aperte, (o) => somma(o.stima.filter((s) => vociReddito.includes(s.voce)), (s) => s.target)),
};
/** Prossimo incasso: per il prototipo è la seconda rata d'interessi di Quartu, fissata dal contratto. */
const prossimo = { op: "quartu", data: "2027-04-30", importo: 1400 };
const avvisiNuovi = D.avvisi.filter((a) => a.nuovo).length;

// ---------- Cornice delle pagine ----------

function testaHtml(l, titolo, radice = "../") {
  return `<!doctype html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(titolo)}</title>
<link rel="stylesheet" href="${radice}stile.css">
</head>`;
}

const altra = (l) => (l === "it" ? "en" : "it");

/** Le voci del menu dell'area investitori. */
function vociNav(l) {
  const n = testi[l].nav;
  return [
    ["panoramica", "index.html", n.panoramica],
    ["operazioni", "operazioni.html", n.operazioni],
    ["movimenti", "movimenti.html", n.movimenti],
    ["documenti", "documenti.html", n.documenti],
    ["avvisi", "avvisi.html", n.avvisi, true],
    ["profilo", "profilo.html", n.profilo],
  ];
}

function vociNavCliente(l) {
  const n = testi[l].cliente.nav;
  return [
    ["cantiere", "cliente.html", n.cantiere],
    ["pagamenti", "cliente-pagamenti.html", n.pagamenti],
  ];
}

/**
 * Pagina dell'area riservata con intestazione, menu e piede.
 * corrente: voce del menu attiva; esatta = false quando si è in una pagina figlia (scheda operazione).
 */
function paginaApp({ l, file, titolo, corrente, esatta = true, corpo, cliente = false, nuovi = avvisiNuovi, busy = false }) {
  const t = testi[l];
  const persona = cliente ? `${D.cliente.nome} ${D.cliente.cognome}` : `${D.investitore.nome} ${D.investitore.cognome}`;
  const voci = cliente ? vociNavCliente(l) : vociNav(l);
  const area = cliente ? "Ragoni Renovation" : t.area;
  const etichettaNav = cliente ? t.cliente.area : t.nav.etichetta;
  const home = cliente ? "cliente.html" : "index.html";
  const link = ([chiave, href, nome, conContatore]) => {
    const attuale = chiave === corrente ? (esatta ? ' aria-current="page"' : ' aria-current="true"') : "";
    const cont =
      conContatore && nuovi
        ? ` <span class="contatore" aria-hidden="true">${nuovi}</span><span class="solo-lettori">, ${esc(comp(t.nav.nuovi, { n: nuovi }))}</span>`
        : "";
    return `<a href="${href}"${attuale}>${esc(nome)}${cont}</a>`;
  };
  const titoloCompleto = `${titolo} | ${area}, Ragoni Group`;
  return `${testaHtml(l, titoloCompleto)}
<body>
<a class="salta" href="#contenuto">${esc(t.salta)}</a>
<header class="testa">
  <div class="testa__riga">
    <p class="testa__nome"><a class="marchio" href="${home}">RAGONI GROUP</a><span class="testa__area">${esc(area)}</span></p>
    <div class="testa__utente">
      <a href="../${altra(l)}/${file}" hreflang="${altra(l)}" lang="${altra(l)}">${esc(t.altraLingua)}</a>
      <span>${esc(persona)}</span>
      <a href="accesso.html">${esc(t.esci)}</a>
    </div>
    <details class="menu-app">
      <summary><span class="apri">${esc(t.menu)}</span><span class="chiudi">${esc(t.chiudi)}</span></summary>
      <nav class="foglio" aria-label="${esc(etichettaNav)}">
        <div class="foglio__voci">
          ${voci.map(link).join("\n          ")}
        </div>
        <div class="foglio__altro">
          <p class="grigio">${esc(persona)}</p>
          <a href="../${altra(l)}/${file}" hreflang="${altra(l)}" lang="${altra(l)}">${esc(t.altraLingua)}</a>
          <a href="accesso.html">${esc(t.esci)}</a>
        </div>
      </nav>
    </details>
  </div>
  <nav class="nav-app" aria-label="${esc(etichettaNav)}">
    ${voci.map(link).join("\n    ")}
  </nav>
</header>
<main id="contenuto" class="pagina"${busy ? ' aria-busy="true"' : ""}>
${corpo}
</main>
<footer class="piede-app">
  <p><a class="link" href="${t.contatti}">${esc(t.piede.domande)}</a></p>
  <p class="grigio">Ragoni Group, Cagliari. <a class="link" href="${t.privacy}">${esc(t.piede.privacy)}</a></p>
</footer>
</body>
</html>
`;
}

/** Pagine di accesso: intestazione essenziale, testo a sinistra, fotografia a destra su schermo largo. */
function paginaAccesso({ l, file, titolo, corpo }) {
  const t = testi[l];
  return `${testaHtml(l, `${titolo} | ${t.area}, Ragoni Group`)}
<body>
<a class="salta" href="#contenuto">${esc(t.salta)}</a>
<header class="testa testa--accesso">
  <div class="testa__riga">
    <p class="testa__nome"><a class="marchio" href="accesso.html">RAGONI GROUP</a><span class="testa__area">${esc(t.area)}</span></p>
    <a href="../${altra(l)}/${file}" hreflang="${altra(l)}" lang="${altra(l)}">${esc(t.altraLingua)}</a>
  </div>
</header>
<main id="contenuto" class="accesso">
  <div class="accesso__testo">
${corpo}
  </div>
  <div class="accesso__foto"><img src="../foto/accesso.jpg" alt="${esc(t.accesso.fotoAlt)}" width="1000" height="1400"></div>
</main>
</body>
</html>
`;
}

// ---------- Pezzi ricorrenti ----------

const etichettaStima = (l) => `<span class="etichetta">${esc(testi[l].comune.stima)}</span>`;

function scenari(l, peggiore, target, sottoPeggiore = "", sottoTarget = "", date = false) {
  const c = testi[l].comune;
  const sotto = (s) => (s ? `<span class="scenari__sotto">${s}</span>` : "");
  return `<dl class="scenari${date ? " scenari--date" : ""}">
  <div><dt>${esc(c.peggiore)}</dt><dd>${peggiore}${sotto(sottoPeggiore)}</dd></div>
  <div><dt>${esc(c.target)}</dt><dd>${target}${sotto(sottoTarget)}</dd></div>
</dl>`;
}

/** Linea del tempo delle cinque tappe. compatte = solo i nomi al telefono (elenco operazioni). */
function tappe(op, l, compatte = false) {
  const t = testi[l];
  const voci = D.TAPPE.map((chiave) => {
    const tappa = op.tappe[chiave];
    const indice = D.TAPPE.indexOf(chiave);
    const indiceStato = D.TAPPE.indexOf(op.stato);
    let classe, stato, data;
    if (indice < indiceStato || op.stato === "chiusa") {
      classe = "fatta";
      stato = t.comune.fatto;
      data = dataBreve(tappa.data, l);
    } else if (indice === indiceStato) {
      classe = "in-corso";
      stato = t.comune.inCorso;
      data = tappa.data ? (l === "it" ? `dal ${dataBreve(tappa.data, l)}` : `since ${dataBreve(tappa.data, l)}`) : "";
    } else {
      classe = "da-fare";
      stato = t.comune.daFare;
      const s = tappa.stima;
      data = s
        ? `${etichettaStima(l)}<br>${esc(t.comune.target)} ${mese(s.target, l, true)}<br>${esc(t.comune.peggiore.toLowerCase())} ${mese(s.peggiore, l, true)}`
        : "";
    }
    const corrente = classe === "in-corso" ? ' aria-current="step"' : "";
    return `<li class="${classe}"${corrente}><span class="tappe__nome">${esc(t.tappe[chiave])}<span class="solo-lettori">, ${esc(stato)}</span></span><span class="tappe__data">${data}</span></li>`;
  });
  return `<ol class="tappe${compatte ? " tappe--compatte" : ""}" aria-label="${esc(t.operazioni.tappe)}">
  ${voci.join("\n  ")}
</ol>`;
}

function barra(r, p, l) {
  return `<div class="barra" aria-hidden="true"><span class="barra__fatto" style="width:${r}%"></span><span class="barra__previsto" style="left:${p}%"></span></div>`;
}

function fatti(op, l) {
  const t = testi[l];
  return `<dl class="fatti">
  <div><dt>${esc(t.operazioni.tipo)}</dt><dd>${esc(t.tipi[op.tipo])}</dd></div>
  <div><dt>${esc(t.operazioni.formula)}</dt><dd>${esc(t.formule[op.formula])}<span class="piccolo">${esc(op.dettaglioFormula[l])}</span></dd></div>
  <div><dt>${esc(t.operazioni.capitale)}</dt><dd>${euro(op.capitale, l)}</dd></div>
  <div><dt>${esc(t.operazioni.stato)}</dt><dd>${esc(t.statoOperazione[op.stato])}</dd></div>
</dl>`;
}

function rigaDocumento(doc, l, conOperazione = true) {
  const t = testi[l];
  const op = doc.op ? opDa(doc.op) : null;
  const parti = [];
  if (conOperazione && op) parti.push(esc(nomeOp(op)));
  parti.push(dataBreve(doc.data, l));
  parti.push(esc(comp(t.comune.pdf, { kb: new Intl.NumberFormat(l === "it" ? "it-IT" : "en-GB").format(doc.kb) })));
  const bozza = doc.bozza ? `<span class="etichetta">${esc(t.comune.bozza)}</span>` : "";
  return `<li>
  <span class="documenti__nome">${esc(doc.nome[l])}</span>
  <span class="documenti__dati">${parti.join(", ")}${bozza}</span>
  <a class="link" href="#">${esc(t.comune.scarica)}<span class="solo-lettori"> ${esc(doc.nome[l])}${op && conOperazione ? ", " + esc(nomeOp(op)) : ""}</span></a>
</li>`;
}

function tabellaMovimenti(lista, l, { conOperazione = true, didascalia } = {}) {
  const t = testi[l];
  const m = t.movimenti;
  const righe = lista.map((mv) => {
    const op = opDa(mv.op);
    const v = mv.verso === "versato" ? euro(mv.importo, l) : "";
    const r = mv.verso === "ricevuto" ? euro(mv.importo, l) : "";
    return `<tr data-tipo="${mv.tipo}" data-op="${mv.op}">
      <td class="via-telefono">${dataBreve(mv.data, l)}</td>
      <td><span class="solo-telefono sotto" aria-hidden="true">${dataBreve(mv.data, l)}</span>${esc(m.tipi[mv.tipo])}${conOperazione ? `<span class="sotto">${esc(nomeOp(op))}</span>` : ""}</td>
      <td class="num">${v}</td>
      <td class="num">${r}</td>
    </tr>`;
  });
  return `<table class="tabella">
  <caption>${esc(didascalia ?? m.didascalia)}</caption>
  <thead><tr><th scope="col" class="via-telefono">${esc(m.colonne.data)}</th><th scope="col">${esc(m.colonne.movimento)}</th><th scope="col" class="num">${esc(m.colonne.versato)}</th><th scope="col" class="num">${esc(m.colonne.ricevuto)}</th></tr></thead>
  <tbody>
    ${righe.join("\n    ")}
  </tbody>
</table>`;
}

function aggiornamenti(lista, l) {
  return `<ol class="aggiornamenti">
  ${lista.map((a) => `<li><time datetime="${a.data}">${dataLunga(a.data, l)}</time><p>${esc(a.testo[l])}</p></li>`).join("\n  ")}
</ol>`;
}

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

// ---------- Pagine dell'area investitori ----------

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

function profiloPagina(l) {
  const t = testi[l];
  const p = t.profilo;
  const i = D.investitore;
  const riga = (dt, dd) => `<div><dt>${esc(dt)}</dt><dd>${dd}</dd></div>`;
  const dispositivi = i.dispositivi
    .map(
      (d) =>
        `<tr><th scope="row">${esc(d.nome[l])}${d.questo ? `<span class="sotto">${esc(p.dispositivi.questo)}</span>` : ""}</th><td>${esc(d.luogo)}</td><td class="num">${dataBreve(d.ultimo, l)}, ${ora(d.ultimo)}</td></tr>`,
    )
    .join("\n        ");
  const corpo = `<header class="pagina__testa">
  <h1 class="t1">${esc(p.titolo)}</h1>
</header>

<section class="sezione sezione--prima" aria-labelledby="dati">
  <h2 class="t2 sezione__titolo" id="dati">${esc(p.dati.titolo)}</h2>
  <div class="sezione__corpo">
    <dl class="dati">
      ${riga(p.dati.nome, esc(`${i.nome} ${i.cognome}`))}
      ${riga(p.dati.email, esc(i.email))}
      ${riga(p.dati.telefono, esc(i.telefono))}
      ${riga(p.dati.cf, esc(i.codiceFiscale))}
      ${riga(p.dati.indirizzo, esc(i.indirizzo[l]))}
    </dl>
    <p class="grigio piccolo">${esc(p.dati.nota)} <a class="link" href="${t.contatti}">${esc(t.accesso.scrivici)}</a></p>
  </div>
</section>

<section class="sezione" aria-labelledby="conto">
  <h2 class="t2 sezione__titolo" id="conto">${esc(p.conto.titolo)}</h2>
  <div class="sezione__corpo">
    <dl class="dati">
      ${riga(p.conto.iban, `<span aria-label="${esc(l === "it" ? "IBAN che finisce con 4 2 1" : "IBAN ending in 4 2 1")}">${esc(i.iban.mascherato)}</span>`)}
      ${riga(p.conto.intestatario, esc(i.iban.intestatario))}
      ${riga(p.conto.banca, esc(i.iban.banca))}
    </dl>
    <p class="grigio piccolo">${esc(p.conto.nota)}</p>
  </div>
</section>

<section class="sezione" aria-labelledby="sicurezza">
  <h2 class="t2 sezione__titolo" id="sicurezza">${esc(p.sicurezza.titolo)}</h2>
  <div class="sezione__corpo">
    <dl class="dati">
      ${riga(p.sicurezza.verifica, `${esc(comp(p.sicurezza.verificaValore, { data: dataLunga(i.verifica.dal, l) }))}<div class="azioni"><button class="bottone bottone--filo bottone--piccolo" type="button">${esc(p.sicurezza.cambiaApp)}</button></div>`)}
      ${riga(p.sicurezza.codici, `${esc(comp(p.sicurezza.codiciValore, { n: i.verifica.codiciValidi, tot: i.verifica.codiciTotali }))}<div class="azioni"><button class="bottone bottone--filo bottone--piccolo" type="button">${esc(p.sicurezza.nuoviCodici)}</button></div>`)}
      ${riga(p.sicurezza.password, `${esc(comp(p.sicurezza.passwordValore, { data: dataLunga(i.passwordCambiata, l) }))}<div class="azioni"><a class="bottone bottone--filo bottone--piccolo" href="password-nuova.html">${esc(p.sicurezza.cambiaPassword)}</a></div>`)}
    </dl>
  </div>
</section>

<section class="sezione" aria-labelledby="dispositivi">
  <h2 class="t2 sezione__titolo" id="dispositivi">${esc(p.dispositivi.titolo)}</h2>
  <div class="sezione__corpo">
    <table class="tabella">
      <caption class="solo-lettori">${esc(p.dispositivi.didascalia)}</caption>
      <thead><tr><th scope="col">${esc(p.dispositivi.colonne.dispositivo)}</th><th scope="col">${esc(p.dispositivi.colonne.luogo)}</th><th scope="col" class="num">${esc(p.dispositivi.colonne.ultimo)}</th></tr></thead>
      <tbody>
        ${dispositivi}
      </tbody>
    </table>
    <div class="azioni"><a class="bottone bottone--piccolo" href="accesso.html">${esc(p.dispositivi.esci)}</a></div>
    <p class="grigio piccolo">${esc(p.dispositivi.esciNota)}</p>
  </div>
</section>

<section class="sezione" aria-labelledby="lingua">
  <h2 class="t2 sezione__titolo" id="lingua">${esc(p.lingua.titolo)}</h2>
  <form class="sezione__corpo" action="profilo.html">
    <fieldset>
      <legend class="grigio piccolo" style="padding-bottom:10px">${esc(p.lingua.legenda)}</legend>
      <label class="scelta"><input type="radio" name="lingua" value="it"${l === "it" ? " checked" : ""}><span lang="it">Italiano</span></label>
      <label class="scelta"><input type="radio" name="lingua" value="en"${l === "en" ? " checked" : ""}><span lang="en">English</span></label>
    </fieldset>
    <button class="bottone bottone--filo bottone--piccolo" type="submit">${esc(t.comune.salva)}</button>
  </form>
</section>

<section class="sezione" aria-labelledby="tuoi-dati">
  <h2 class="t2 sezione__titolo" id="tuoi-dati">${esc(p.tuoiDati.titolo)}</h2>
  <div class="sezione__corpo">
    <p>${esc(p.tuoiDati.testo)}</p>
    <div class="azioni"><button class="bottone bottone--filo bottone--piccolo" type="button">${esc(p.tuoiDati.scarica)}</button></div>
  </div>
</section>`;
  return paginaApp({ l, file: "profilo.html", titolo: p.titoloPagina, corrente: "profilo", corpo });
}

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

// ---------- Stati ----------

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

// ---------- Accesso ----------

function campo({ id, etichetta, tipo = "text", auto, nota, errore, valore, extra = "", sola = false }) {
  const descr = [nota ? `${id}-nota` : "", errore ? `${id}-errore` : ""].filter(Boolean).join(" ");
  return `<div class="campo">
      <label for="${id}">${esc(etichetta)}</label>
      <input id="${id}" name="${id}" type="${tipo}"${auto ? ` autocomplete="${auto}"` : ""}${valore ? ` value="${esc(valore)}"` : ""}${sola ? " readonly" : ""}${descr ? ` aria-describedby="${descr}"` : ""}${errore ? ' aria-invalid="true"' : ""}${extra}>
      ${nota ? `<p class="campo__nota" id="${id}-nota">${esc(nota)}</p>` : ""}${errore ? `<p class="campo__errore" id="${id}-errore">${esc(errore)}</p>` : ""}
    </div>`;
}

function accessoPagina(l, conErrore = false) {
  const t = testi[l];
  const a = t.accesso;
  const corpo = `    <h1 class="t1">${esc(a.titolo)}</h1>
    <p class="grande">${esc(a.intro)}</p>
    ${conErrore ? `<p class="avviso-errore" role="alert">${esc(a.errore)}</p>` : ""}
    <form action="accesso-codice.html" method="get" novalidate>
      ${campo({ id: "email", etichetta: a.email, tipo: "email", auto: "username", valore: conErrore ? D.investitore.email : "", errore: conErrore ? a.erroreCampo : "" })}
      ${campo({ id: "password", etichetta: a.password, tipo: "password", auto: "current-password", errore: conErrore ? a.erroreCampo : "" })}
      <button class="bottone" type="submit">${esc(a.continua)}</button>
    </form>
    <div class="accesso__righe">
      <p><a class="link" href="password-dimenticata.html">${esc(a.dimenticata)}</a></p>
      <p>${esc(a.senzaAccesso)} <a class="link" href="${t.contatti}">${esc(a.scrivici)}</a></p>
    </div>`;
  return paginaAccesso({ l, file: conErrore ? "accesso-errore.html" : "accesso.html", titolo: a.titoloPagina, corpo });
}

function codicePagina(l) {
  const t = testi[l];
  const c = t.codice;
  const corpo = `    <h1 class="t1">${esc(c.titolo)}</h1>
    <p class="grande">${esc(c.testo)}</p>
    <form action="index.html" method="get">
      <div class="campo campo--codice">
        <label for="codice">${esc(c.campo)}</label>
        <input id="codice" name="codice" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" spellcheck="false">
      </div>
      <label class="spunta"><input type="checkbox" name="ricorda"><span>${esc(c.ricorda)}</span></label>
      <button class="bottone" type="submit">${esc(c.accedi)}</button>
    </form>
    <div class="accesso__righe">
      <p><a class="link" href="#">${esc(c.recupero)}</a></p>
      <p><a class="link" href="accesso.html">${esc(c.indietro)}</a></p>
    </div>`;
  return paginaAccesso({ l, file: "accesso-codice.html", titolo: c.titoloPagina, corpo });
}

function passaggi(l, n) {
  const t = testi[l].invito;
  return `<ol class="passaggi" aria-label="${esc(comp(t.passaggio, { n }))}">
      ${t.passaggi.map((p, i) => `<li${i + 1 === n ? ' aria-current="step"' : i + 1 < n ? ' class="fatto"' : ""}>${esc(p)}</li>`).join("\n      ")}
    </ol>`;
}

/** Un codice QR finto, solo per l'aspetto: 25 × 25 moduli con i tre riquadri d'angolo. */
function qrFinto(etichetta) {
  const N = 25;
  let seme = 7;
  const caso = () => ((seme = (seme * 16807) % 2147483647) / 2147483647);
  const pieni = [];
  const riquadro = (r, c) => r < 7 && c < 7;
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const inRiquadro = riquadro(r, c) || riquadro(r, N - 1 - c) || riquadro(N - 1 - r, c);
      if (inRiquadro) {
        const rr = r < 7 ? r : N - 1 - r;
        const cc = c < 7 ? c : N - 1 - c;
        const bordo = rr === 0 || rr === 6 || cc === 0 || cc === 6;
        const centro = rr >= 2 && rr <= 4 && cc >= 2 && cc <= 4;
        if (bordo || centro) pieni.push([r, c]);
      } else if (!(r < 8 && c < 8) && !(r < 8 && c > N - 9) && !(r > N - 9 && c < 8) && caso() > 0.52) pieni.push([r, c]);
    }
  return `<svg viewBox="0 0 ${N} ${N}" role="img" aria-label="${esc(etichetta)}" shape-rendering="crispEdges"><path d="${pieni.map(([r, c]) => `M${c} ${r}h1v1h-1z`).join("")}" fill="#000"/></svg>`;
}

function invitoPagina(l, n) {
  const t = testi[l];
  const v = t.invito;
  let corpo;
  if (n === 1) {
    corpo = `    ${passaggi(l, 1)}
    <h1 class="t1">${esc(v.p1.titolo)}</h1>
    <p class="grande">${esc(comp(v.p1.intro, { nome: D.investitore.nome }))}</p>
    <form action="invito-verifica.html" method="get">
      ${campo({ id: "email", etichetta: v.p1.email, tipo: "email", auto: "username", valore: D.investitore.email, nota: v.p1.emailNota, sola: true })}
      ${campo({ id: "nuova", etichetta: v.p1.nuova, tipo: "password", auto: "new-password", nota: v.p1.regola, extra: ' minlength="12"' })}
      ${campo({ id: "ripeti", etichetta: v.p1.ripeti, tipo: "password", auto: "new-password", extra: ' minlength="12"' })}
      <button class="bottone" type="submit">${esc(v.p1.continua)}</button>
    </form>`;
  } else if (n === 2) {
    corpo = `    ${passaggi(l, 2)}
    <h1 class="t1">${esc(v.p2.titolo)}</h1>
    <p class="grande">${esc(v.p2.intro)}</p>
    <ol class="passi-qr">
      ${v.p2.passi.map((p) => `<li><span>${esc(p)}</span></li>`).join("\n      ")}
    </ol>
    <div class="qr">
      ${qrFinto(v.p2.qrAlt)}
      <div><p class="piccolo grigio">${esc(v.p2.chiave)}</p><p class="chiave">RGNI 7Q4K M2XD 9TPA</p></div>
    </div>
    <form action="invito-codici.html" method="get">
      <div class="campo campo--codice">
        <label for="codice">${esc(v.p2.campo)}</label>
        <input id="codice" name="codice" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" spellcheck="false">
      </div>
      <button class="bottone" type="submit">${esc(v.p2.attiva)}</button>
    </form>`;
  } else {
    corpo = `    ${passaggi(l, 3)}
    <h1 class="t1">${esc(v.p3.titolo)}</h1>
    <p class="grande">${esc(v.p3.intro)}</p>
    <h2 class="solo-lettori">${esc(v.p3.codici)}</h2>
    <ul class="codici">
      ${D.codiciRecupero.map((c) => `<li>${c}</li>`).join("\n      ")}
    </ul>
    <div class="azioni"><button class="bottone bottone--filo bottone--piccolo" type="button">${esc(v.p3.scarica)}</button></div>
    <form action="index.html" method="get">
      <label class="spunta"><input type="checkbox" name="salvati" required><span>${esc(v.p3.salvati)}</span></label>
      <button class="bottone" type="submit">${esc(v.p3.entra)}</button>
    </form>
    <p class="piccolo grigio">${esc(v.p3.nota)}</p>`;
  }
  const file = ["invito.html", "invito-verifica.html", "invito-codici.html"][n - 1];
  return paginaAccesso({ l, file, titolo: `${v.titoloPagina}, ${comp(v.passaggio, { n }).toLowerCase()}`, corpo });
}

function dimenticataPagina(l) {
  const t = testi[l];
  const d = t.dimenticata;
  const corpo = `    <h1 class="t1">${esc(d.titolo)}</h1>
    <p class="grande">${esc(d.testo)}</p>
    <form action="password-inviata.html" method="get">
      ${campo({ id: "email", etichetta: d.email, tipo: "email", auto: "username" })}
      <button class="bottone" type="submit">${esc(d.manda)}</button>
    </form>
    <div class="accesso__righe"><p><a class="link" href="accesso.html">${esc(d.torna)}</a></p></div>`;
  return paginaAccesso({ l, file: "password-dimenticata.html", titolo: d.titoloPagina, corpo });
}

function inviataPagina(l) {
  const t = testi[l];
  const d = t.inviata;
  const corpo = `    <h1 class="t1">${esc(d.titolo)}</h1>
    <p class="grande">${comp(esc(d.testo), { email: `<strong>${esc(D.investitore.email)}</strong>` })}</p>
    <p>${esc(d.spam)} <a class="link" href="password-dimenticata.html">${esc(d.ancora)}</a>.</p>
    <div class="accesso__righe"><p><a class="link" href="accesso.html">${esc(d.torna)}</a></p></div>`;
  return paginaAccesso({ l, file: "password-inviata.html", titolo: d.titoloPagina, corpo });
}

function nuovaPasswordPagina(l) {
  const t = testi[l];
  const d = t.nuovaPassword;
  const corpo = `    <h1 class="t1">${esc(d.titolo)}</h1>
    <p class="grande">${esc(d.testo)}</p>
    <form action="accesso-codice.html" method="get">
      ${campo({ id: "nuova", etichetta: t.invito.p1.nuova, tipo: "password", auto: "new-password", nota: t.invito.p1.regola, extra: ' minlength="12"' })}
      ${campo({ id: "ripeti", etichetta: t.invito.p1.ripeti, tipo: "password", auto: "new-password", extra: ' minlength="12"' })}
      <button class="bottone" type="submit">${esc(d.salva)}</button>
    </form>`;
  return paginaAccesso({ l, file: "password-nuova.html", titolo: d.titoloPagina, corpo });
}

// ---------- Area cliente Ragoni Renovation ----------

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

// ---------- Elenco delle schermate e indice ----------

export const SCHERMATE = [
  { gruppo: "Accesso", file: "accesso.html", nome: "Accedi: email e password", fn: (l) => accessoPagina(l) },
  { gruppo: "Accesso", file: "accesso-errore.html", nome: "Accedi: credenziali sbagliate", fn: (l) => accessoPagina(l, true) },
  { gruppo: "Accesso", file: "accesso-codice.html", nome: "Codice di verifica a 6 cifre", fn: codicePagina },
  { gruppo: "Accesso", file: "invito.html", nome: "Primo accesso 1 di 3: la password", fn: (l) => invitoPagina(l, 1) },
  { gruppo: "Accesso", file: "invito-verifica.html", nome: "Primo accesso 2 di 3: verifica in due passaggi", fn: (l) => invitoPagina(l, 2) },
  { gruppo: "Accesso", file: "invito-codici.html", nome: "Primo accesso 3 di 3: codici di recupero", fn: (l) => invitoPagina(l, 3) },
  { gruppo: "Accesso", file: "password-dimenticata.html", nome: "Password dimenticata", fn: dimenticataPagina },
  { gruppo: "Accesso", file: "password-inviata.html", nome: "Password dimenticata: email mandata", fn: inviataPagina },
  { gruppo: "Accesso", file: "password-nuova.html", nome: "Nuova password, dal link dell’email", fn: nuovaPasswordPagina },
  { gruppo: "Area investitori", file: "index.html", nome: "Panoramica", fn: panoramica },
  { gruppo: "Area investitori", file: "operazioni.html", nome: "Le mie operazioni", fn: operazioniPagina },
  ...D.operazioni.map((op) => ({
    gruppo: "Area investitori",
    file: `operazione-${op.id}.html`,
    nome: `Scheda: ${nomeOp(op)} (${testi.it.statoOperazione[op.stato].toLowerCase()})`,
    fn: (l) => scheda(op, l),
  })),
  { gruppo: "Area investitori", file: "movimenti.html", nome: "Movimenti, con i filtri", fn: movimentiPagina },
  { gruppo: "Area investitori", file: "documenti.html", nome: "Documenti", fn: documentiPagina },
  { gruppo: "Area investitori", file: "profilo.html", nome: "Profilo e sicurezza", fn: profiloPagina },
  { gruppo: "Area investitori", file: "avvisi.html", nome: "Avvisi", fn: avvisiPagina },
  { gruppo: "Stati", file: "vuoto.html", nome: "Nessuna operazione ancora", fn: vuotoPagina },
  { gruppo: "Stati", file: "caricamento.html", nome: "Caricamento", fn: caricamentoPagina },
  { gruppo: "Stati", file: "errore.html", nome: "Errore", fn: errorePagina },
  { gruppo: "Area cliente Ragoni Renovation", file: "cliente.html", nome: "Il cantiere: avanzamento, spesa, SAL", fn: clientePagina },
  { gruppo: "Area cliente Ragoni Renovation", file: "cliente-pagamenti.html", nome: "Pagamenti alle imprese e documenti", fn: clientePagamentiPagina },
];

function indice() {
  const gruppi = [...new Set(SCHERMATE.map((s) => s.gruppo))];
  const blocchi = gruppi
    .map(
      (g) => `<section>
    <h2 class="t2">${esc(g)}</h2>
    <ul>
      ${SCHERMATE.filter((s) => s.gruppo === g)
        .map(
          (s) =>
            `<li><a class="link" href="it/${s.file}">${esc(s.nome)}</a><span class="lingue-voce"><a class="link" href="it/${s.file}" hreflang="it" aria-label="${esc(s.nome)}, italiano">IT</a><a class="link" href="en/${s.file}" hreflang="en" aria-label="${esc(s.nome)}, inglese">EN</a></span></li>`,
        )
        .join("\n      ")}
    </ul>
  </section>`,
    )
    .join("\n  ");
  return `${testaHtml("it", "Area riservata: prototipo | Ragoni Group", "")}
<body>
<header class="testa testa--accesso">
  <div class="testa__riga">
    <p class="testa__nome"><span class="marchio">RAGONI GROUP</span><span class="testa__area">Area riservata, prototipo</span></p>
  </div>
</header>
<main class="pagina">
  <header class="pagina__testa">
    <h1 class="t1">Area riservata: il prototipo</h1>
    <p class="intro grande">Tutte le schermate dell’area investitori e dell’area cliente, in italiano e in inglese. Si naviga anche dentro le pagine: l’accesso porta al codice, il codice alla panoramica. I dati sono inventati, con nomi palesemente finti; oggi, nel prototipo, è il 7 dicembre 2026.</p>
    <p class="intro">Ciò che è stima sta su fondo grigio chiaro con l’etichetta «Stima», sempre con lo scenario peggiore accanto al target. Ciò che è realizzato sta sul bianco. Le specifiche per il gestionale sono in <code>SPEC.md</code>.</p>
  </header>
  <div class="indice">
  ${blocchi}
  </div>
</main>
</body>
</html>
`;
}

// ---------- Scrittura ----------

for (const l of LINGUE) {
  mkdirSync(join(RADICE, l), { recursive: true });
  for (const s of SCHERMATE) writeFileSync(join(RADICE, l, s.file), s.fn(l));
}
writeFileSync(join(RADICE, "index.html"), indice());
console.log(`Pagine scritte: ${SCHERMATE.length} per lingua, più l’indice.`);

// ---------- Testi per il gestionale: testi.json (da importare) e TESTI.md (da leggere) ----------

writeFileSync(join(RADICE, "testi.json"), JSON.stringify(testi, null, 2) + "\n");
{
  const righe = [];
  const visita = (it, en, chiave) => {
    if (Array.isArray(it)) {
      it.forEach((v, i) => visita(v, en[i], `${chiave}[${i}]`));
    } else if (it && typeof it === "object") {
      for (const k of Object.keys(it)) visita(it[k], en[k], chiave ? `${chiave}.${k}` : k);
    } else {
      const cella = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
      righe.push(`| \`${chiave}\` | ${cella(it)} | ${cella(en)} |`);
    }
  };
  visita(testi.it, testi.en, "");
  writeFileSync(
    join(RADICE, "TESTI.md"),
    `# Testi dell'area riservata, italiano e inglese

Generato da \`sorgente/genera.mjs\` a partire da \`sorgente/testi.mjs\`: non modificarlo a mano. Le stesse voci sono in \`testi.json\`, pronte da importare nel gestionale.
Le parentesi graffe (\`{nome}\`) sono i valori da inserire. Le chiavi sono citate in \`SPEC.md\`.

| Chiave | Italiano | English |
| --- | --- | --- |
${righe.join("\n")}
`,
  );
  console.log(`Testi: ${righe.length} voci in testi.json e TESTI.md.`);
}
