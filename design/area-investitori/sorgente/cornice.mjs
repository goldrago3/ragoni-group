// Cornice delle pagine: l'applicazione (barra laterale, striscia in alto, piede; al telefono barra in alto,
// foglio del conto e barra delle schede) e le pagine di accesso. Vedi SISTEMA.md, sezione 4.
//
// Struttura di una pagina dell'area (paginaApp):
//
//   <a class="salta">                         primo elemento raggiungibile con Tab
//   <div class="app">
//     <header class="lato">                   barra laterale da 1180 px; sotto, barra in alto (56 px)
//       <a class="marchio">                   RAGONI GROUP + nome dell'area
//       <details class="conto">               solo sotto 1180 px: la sigla apre il foglio del conto
//       <nav class="nav">                     voci; sotto 1180 px diventa la barra delle schede in basso
//       <div class="persona">                 solo da 1180 px: persona, lingua, Esci
//     <div class="colonna [colonna--oggi]">   colonna del contenuto, contenitore per le container query
//       <main id="contenuto">
//         <div class="striscia">              titolo della pagina e «Dati aggiornati al» (+ legenda sulla carta)
//         <div class="pagina">corpo</div>     il corpo della pagina, scritto dal modulo della pagina
//       <footer class="piede">

import { testi } from "./testi.mjs";
import * as D from "./dati.mjs";
import { esc, comp, quando, altra } from "./base.mjs";
import { avvisiNuovi } from "./calcoli.mjs";
import { icona } from "./icone.mjs";
import { passiOperazione, contatore, etichettaStima } from "./pezzi.mjs";

export function testaHtml(l, titolo, radice = "../") {
  return `<!doctype html>
<html lang="${l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>${esc(titolo)}</title>
<link rel="stylesheet" href="${radice}stile.css">
</head>`;
}

/** Le voci del menu dell'area investitori: [chiave, file, nome, con contatore, icona, nome breve per la scheda]. */
export function vociNav(l) {
  const n = testi[l].nav;
  return [
    ["panoramica", "index.html", n.panoramica, false, "panoramica"],
    ["operazioni", "operazioni.html", n.operazioni, false, "operazioni", n.operazioniBreve],
    ["movimenti", "movimenti.html", n.movimenti, false, "movimenti"],
    ["documenti", "documenti.html", n.documenti, false, "documenti"],
    ["avvisi", "avvisi.html", n.avvisi, true, "avvisi"],
    ["profilo", "profilo.html", n.profilo, false, "profilo"],
  ];
}

export function vociNavCliente(l) {
  const n = testi[l].cliente.nav;
  return [
    ["cantiere", "cliente.html", n.cantiere, false, "cantiere"],
    ["pagamenti", "cliente-pagamenti.html", n.pagamenti, false, "pagamenti"],
  ];
}

/**
 * Cambio di lingua come controllo segmentato: «Italiano | English», sempre in quest'ordine,
 * ognuno nella sua lingua. La lingua corrente è piena (aria-current); l'altra è un link allo stesso file
 * nell'altra cartella, con lang e hreflang.
 */
export function lingue(l, file) {
  const voce = (ll, nome) =>
    ll === l
      ? `<span class="segmenti__voce" aria-current="true" lang="${ll}">${nome}</span>`
      : `<a class="segmenti__voce" href="../${ll}/${file}" hreflang="${ll}" lang="${ll}">${nome}</a>`;
  return `<div class="segmenti segmenti--lingue" role="group" aria-label="${esc(testi[l].linguaEtichetta)}">${voce("it", "Italiano")}${voce("en", "English")}</div>`;
}

const sigla = (nome, cognome) => `${nome[0]}${cognome[0]}`.toUpperCase();

/**
 * Pagina dell'area riservata (investitore, o cliente Ragoni Renovation con cliente: true).
 *
 * Parametri di sempre:
 *   l, file          lingua e nome del file (serve al cambio di lingua e a riconoscere la scheda operazione corrente)
 *   titolo           titolo della pagina: in <title> e nella striscia in alto
 *   corrente         chiave della voce di menu attiva (vociNav / vociNavCliente)
 *   esatta = true    false nelle pagine figlie (scheda operazione): la voce madre ha aria-current="true"
 *   corpo            HTML del corpo, dentro <div class="pagina">
 *   cliente = false  area cliente Ragoni Renovation
 *   nuovi            avvisi non letti (contatore su Avvisi); 0 = nessun contatore
 *   busy = false     aria-busy su <main> (pagina in caricamento)
 * Opzioni nuove:
 *   aggiornato = true   «Dati aggiornati al …» nella striscia (false dove non ha senso)
 *   oggi = false        pagina con la linea di oggi: da 1180 px la colonna a destra della linea è carta
 *                       dalla striscia al piede, e la striscia porta la legenda delle stime sopra la carta.
 *                       true = posizione della linea predefinita (colonna delle stime di 440 px, almeno il 40%);
 *                       una stringa = un'espressione CSS di lunghezza, misurata dal bordo sinistro della colonna,
 *                       dove 100cqw è la larghezza della colonna (es. "calc(var(--margine) + 312px + (100cqw -
 *                       2 * var(--margine) - 312px) * 23.194 / 42)"). Finisce in --oggi sulla colonna; la cornice
 *                       la calcola in --x-oggi (pixel), che i discendenti usano per allinearsi alla linea.
 *   classe = ""         classe in più su .colonna, per agganciare lo stile della pagina
 *   genitore            [href, nome] della pagina madre, mostrata nella striscia prima del titolo;
 *                       se manca e esatta è false, è la voce di menu corrente
 */
export function paginaApp({
  l,
  file,
  titolo,
  corrente,
  esatta = true,
  corpo,
  cliente = false,
  nuovi = avvisiNuovi,
  busy = false,
  aggiornato = true,
  oggi = false,
  classe = "",
  genitore,
}) {
  const t = testi[l];
  const chi = cliente ? D.cliente : D.investitore;
  const persona = `${chi.nome} ${chi.cognome}`;
  const voci = cliente ? vociNavCliente(l) : vociNav(l);
  const area = cliente ? "Ragoni Renovation" : t.area;
  const etichettaNav = cliente ? t.cliente.area : t.nav.etichetta;
  const home = cliente ? "cliente.html" : "index.html";
  const secondaRiga = cliente ? t.cliente.area : chi.email;
  // L'email va a capo dopo la chiocciola, non a metà di una parola.
  const rigaHtml = esc(secondaRiga).replace("@", "@<wbr>");

  // Il contatore degli avvisi: quadratino visibile, testo per i lettori di schermo.
  const conta = (conContatore) => (conContatore && nuovi ? contatore(nuovi, comp(t.nav.nuovi, { n: nuovi })) : "");

  // Le operazioni sotto «Le mie operazioni» (prima le aperte), ognuna con il suo glifo delle cinque tappe.
  const operazioni = cliente
    ? ""
    : `
        <ul class="nav__operazioni">
          ${[...D.operazioni.filter((op) => op.stato !== "chiusa"), ...D.operazioni.filter((op) => op.stato === "chiusa")]
            .map((op) => {
              const qui = file === `operazione-${op.id}.html`;
              return `<li><a class="nav__op" href="operazione-${op.id}.html"${qui ? ' aria-current="page"' : ""}><span class="nav__op-nome">${esc(op.comune)}</span>${passiOperazione(op, l)}</a></li>`;
            })
            .join("\n          ")}
        </ul>`;

  const voce = ([chiave, href, nome, conContatore, ico, breve]) => {
    const figlia = chiave === "operazioni" && !cliente && D.operazioni.some((op) => file === `operazione-${op.id}.html`);
    const attuale = chiave === corrente ? (esatta && !figlia ? ' aria-current="page"' : ' aria-current="true"') : "";
    const testoNome = breve
      ? `<span class="solo-largo">${esc(nome)}</span><span class="solo-stretto">${esc(breve)}</span>`
      : esc(nome);
    return `<li class="nav__voce nav__voce--${chiave}"><a class="nav__link" href="${href}"${attuale}>${icona(ico)}<span class="nav__nome">${testoNome}</span>${conta(conContatore)}</a>${chiave === "operazioni" ? operazioni : ""}</li>`;
  };

  // Striscia in alto: (pagina madre >) titolo, poi la data dei dati; con oggi, la legenda sulla carta.
  const madre = genitore ?? (esatta ? null : (() => {
    const v = voci.find((x) => x[0] === corrente);
    return v ? [v[1], v[2]] : null;
  })());
  const percorso = madre
    ? `<a class="striscia__madre" href="${madre[0]}">${icona("sinistra", { px: 16, classe: "solo-stretto" })}${esc(madre[1])}</a>${icona("destra", { px: 16, classe: "striscia__sep solo-largo" })}`
    : "";
  const quandoTesto = aggiornato ? `<p class="striscia__quando">${esc(comp(t.comune.aggiornato, { data: quando(D.AGGIORNATO, l) }))}</p>` : "";
  const legenda = oggi
    ? `<div class="striscia__stima">${etichettaStima(l)}<p>${esc(t.comune.legendaOggi)}</p></div>`
    : "";
  const striscia = `<div class="striscia${oggi ? " striscia--oggi" : ""}">
    <div class="striscia__fatto">
      <p class="striscia__dove">${percorso}<span class="striscia__titolo">${esc(titolo)}</span></p>
      ${quandoTesto}
    </div>${legenda ? "\n    " + legenda : ""}
  </div>`;

  const classiColonna = ["colonna", oggi ? "colonna--oggi" : "", classe].filter(Boolean).join(" ");
  const stileColonna = typeof oggi === "string" ? ` style="--oggi: ${esc(oggi)}"` : "";
  const titoloCompleto = `${titolo} | ${area}, Ragoni Group`;

  return `${testaHtml(l, titoloCompleto)}
<body class="corpo-app${cliente ? " corpo-app--cliente" : ""}">
<a class="salta" href="#contenuto">${esc(t.salta)}</a>
<div class="app">
  <header class="lato">
    <a class="marchio" href="${home}"><span class="marchio__nome">RAGONI GROUP</span><span class="marchio__area">${esc(area)}</span></a>
    <details class="conto">
      <summary class="conto__apri"><span class="sigla sigla--piena" aria-hidden="true">${sigla(chi.nome, chi.cognome)}</span><span class="solo-lettori">${esc(t.conto)}, ${esc(persona)}</span></summary>
      <div class="conto__foglio">
        <p class="conto__chi"><span class="conto__nome">${esc(persona)}</span><span class="conto__riga">${rigaHtml}</span></p>
        ${cliente ? "" : `<a class="conto__voce" href="profilo.html"${corrente === "profilo" ? ' aria-current="page"' : ""}>${icona("profilo")}${esc(t.nav.profilo)}</a>`}
        <div class="conto__lingua">${lingue(l, file)}</div>
        <a class="conto__voce" href="accesso.html">${icona("esci")}${esc(t.esci)}</a>
      </div>
    </details>
    <nav class="nav" aria-label="${esc(etichettaNav)}">
      <ul class="nav__voci nav__voci--${voci.length}">
        ${voci.map(voce).join("\n        ")}
      </ul>
    </nav>
    <div class="persona">
      <p class="persona__chi"><span class="sigla" aria-hidden="true">${sigla(chi.nome, chi.cognome)}</span><span class="persona__testo"><span class="persona__nome">${esc(persona)}</span><span class="persona__riga">${rigaHtml}</span></span></p>
      ${lingue(l, file)}
      <a class="persona__esci" href="accesso.html">${icona("esci")}${esc(t.esci)}</a>
    </div>
  </header>
  <div class="${classiColonna}"${stileColonna}>
    <main id="contenuto" class="principale"${busy ? ' aria-busy="true"' : ""}>
  ${striscia}
      <div class="pagina">
${corpo}
      </div>
    </main>
    <footer class="piede">
      <p><a class="link" href="${t.contatti}">${esc(t.piede.domande)}</a></p>
      <p class="piede__firma">Ragoni Group, Cagliari. <a class="link" href="${t.privacy}">${esc(t.piede.privacy)}</a></p>
    </footer>
  </div>
</div>
</body>
</html>
`;
}

/**
 * Pagine di accesso: stessi gettoni e marchio, nessun menu.
 * Da 1180 px il modulo sta in una colonna calma sul bianco e la fotografia della scala (in grigi) occupa
 * la colonna di destra a tutta altezza; sotto, niente fotografia e campi a tutta larghezza.
 *   l, file, titolo, corpo   come sempre; corpo va dentro <div class="accesso__testo">
 *   foto = true              false per una pagina di accesso senza fotografia
 */
export function paginaAccesso({ l, file, titolo, corpo, foto = true }) {
  const t = testi[l];
  return `${testaHtml(l, `${titolo} | ${t.area}, Ragoni Group`)}
<body class="corpo-accesso${foto ? "" : " corpo-accesso--senza-foto"}">
<a class="salta" href="#contenuto">${esc(t.salta)}</a>
<div class="accesso-cornice">
  <header class="accesso-testa">
    <a class="marchio" href="accesso.html"><span class="marchio__nome">RAGONI GROUP</span><span class="marchio__area">${esc(t.area)}</span></a>
    ${lingue(l, file)}
  </header>
  <main id="contenuto" class="accesso">
    <div class="accesso__testo">
${corpo}
    </div>${foto ? `\n    <div class="accesso__foto"><img src="../foto/accesso.jpg" alt="${esc(t.accesso.fotoAlt)}" width="1000" height="1400"></div>` : ""}
  </main>
  <footer class="accesso-piede">
    <p>Ragoni Group, Cagliari. <a class="link" href="${t.privacy}">${esc(t.piede.privacy)}</a></p>
  </footer>
</div>
</body>
</html>
`;
}
