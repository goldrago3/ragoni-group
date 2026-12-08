// Cornice delle pagine: intestazione, menu, piede; pagine di accesso.

import { testi } from "./testi.mjs";
import * as D from "./dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "./base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "./calcoli.mjs";

export function testaHtml(l, titolo, radice = "../") {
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

/** Le voci del menu dell'area investitori. */
export function vociNav(l) {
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

export function vociNavCliente(l) {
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
export function paginaApp({ l, file, titolo, corrente, esatta = true, corpo, cliente = false, nuovi = avvisiNuovi, busy = false }) {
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
export function paginaAccesso({ l, file, titolo, corpo }) {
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
