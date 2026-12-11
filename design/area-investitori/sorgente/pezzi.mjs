// Pezzi ricorrenti, usati da più pagine: il vocabolario comune di SISTEMA.md, sezione 5.
//
// Ogni funzione restituisce HTML. Le classi che non hanno bisogno di una funzione (bottoni, etichette,
// tabelle, scheletri, linea di oggi) sono descritte qui sotto e in stile/20-componenti.css.
//
// Classi senza funzione (vedi 20-componenti.css):
//   .bottone                 bottone principale, pieno nero; uno solo per schermata. 44 px (48 al telefono).
//   .bottone--filo           secondario: filo di 1 px.        .bottone--testo   terziario: un link.
//   .bottone--piccolo        resta per compatibilità: stessa altezza di 44 px, meno spazio ai lati.
//   .link                    link nel testo, sottolineato.
//   .etichetta               etichetta con filo di 1 px («Bozza…»); .etichetta--piena nera («Nuovo»);
//                            .etichetta--stima con il quadratino tratteggiato (usa etichettaStima()).
//   .contatore               quadratino nero con la cifra (usa contatore()).
//   .tabella                 tabella dei dati: .num allinea a destra; .tabella--impila al telefono fa di ogni
//                            riga un blocco (ogni <td> con data-etichetta="…" mostra la sua intestazione).
//   .scorre                  riquadro che scorre in orizzontale: dagli tabindex="0", role="region" e un aria-label.
//   .scheletro               barre di caricamento in --filo (mai carta): .scheletro--titolo, --riga, --testo.
//   .diviso                  la linea di oggi dentro la pagina (usa diviso()); .riga-oggi dentro una riga.
//   .sezione, .sezione__testa, .sezione__titolo, .sezione__corpo   sezioni della pagina.
//   .pagina__testa, .t1, .intro, .grande                          testa della pagina.

import { testi } from "./testi.mjs";
import * as D from "./dati.mjs";
import { NB, esc, comp, euro, dataLunga, dataBreve, mese, nomeOp, opDa } from "./base.mjs";
import { icona } from "./icone.mjs";

/* ------------------------------------------------------------------------------------------------
 * Etichetta «Stima»: filo di 1 px, 12 px, un quadratino tratteggiato prima della parola.
 * Ogni blocco di stime ne porta una, accanto al titolo.
 */
export const etichettaStima = (l) => `<span class="etichetta etichetta--stima">${esc(testi[l].comune.stima)}</span>`;

/* ------------------------------------------------------------------------------------------------
 * Contatore: quadratino nero con la cifra, nascosto ai lettori di schermo, che leggono il testo.
 *   n       la cifra            testo   per i lettori di schermo, es. «1 nuovo» (preceduto da una virgola)
 * Uso: avvisi non letti nel menu e nelle schede.
 */
export const contatore = (n, testo) =>
  `<span class="contatore" aria-hidden="true">${n}</span><span class="solo-lettori">, ${esc(testo)}</span>`;

/* ------------------------------------------------------------------------------------------------
 * Segno di uno scenario: due corsie corte, quella dello scenario tratteggiata (la legenda del cronoprogramma).
 *   chi   "peggiore" (corsia di sopra) o "target" (corsia di sotto). Sempre aria-hidden: il nome è scritto accanto.
 */
export const segno = (chi) => `<span class="segno segno--${chi}" aria-hidden="true"><i></i><i></i></span>`;

/* ------------------------------------------------------------------------------------------------
 * Coppia di scenari: «Scenario peggiore» prima (a sinistra), «Target» dopo, stesso corpo e stesso peso,
 * ognuno con il suo segno. I due valori stanno sulla stessa riga della griglia (subgrid): un'etichetta che va
 * a capo non abbassa il suo valore rispetto all'altro. Sotto i 300 px di contenitore si impilano.
 *   l                        lingua
 *   peggiore, target         HTML dei due valori (es. euro(4000, l), o una data)
 *   sottoPeggiore/Target     riga sotto il valore (una data, una nota), HTML; facoltative
 *   date = false             true quando i valori sono date: corpo più piccolo
 *   opzioni.addendi          [[nome, valorePeggiore, valoreTarget], …]: le parti per operazione, visibili
 *                            sotto ogni valore (es. [["Quartu Sant'Elena", "2.800 €", "2.800 €"], …])
 * Sempre dentro un pannello di stima (pannelloStima) o sulla carta di una linea di oggi.
 */
export function scenari(l, peggiore, target, sottoPeggiore = "", sottoTarget = "", date = false, opzioni = {}) {
  const c = testi[l].comune;
  const { addendi = [] } = opzioni;
  const sotto = (s) => (s ? `<span class="scenari__sotto">${s}</span>` : "");
  const parti = (i) =>
    addendi.length
      ? `<span class="addendi">${addendi.map((a) => `<span><span>${esc(a[0])}</span><span>${a[i]}</span></span>`).join("")}</span>`
      : "";
  return `<dl class="scenari${date ? " scenari--date" : ""}${addendi.length ? " scenari--addendi" : ""}">
  <div><dt>${segno("peggiore")}${esc(c.peggiore)}</dt><dd><span class="scenari__valore">${peggiore}</span>${sotto(sottoPeggiore)}${parti(1)}</dd></div>
  <div><dt>${segno("target")}${esc(c.target)}</dt><dd><span class="scenari__valore">${target}</span>${sotto(sottoTarget)}${parti(2)}</dd></div>
</dl>`;
}

/* ------------------------------------------------------------------------------------------------
 * Pannello di stima: fondo carta, titolo con l'etichetta «Stima», la coppia di scenari, una spiegazione breve.
 * Mai un valore futuro da solo, mai sul bianco. Dentro la colonna carta di una linea di oggi il fondo
 * è già carta: il pannello perde il riquadro e resta solo la struttura.
 *   l
 *   titolo            testo del titolo
 *   livello = 2       2 = <h2> (sezione della pagina), 3 = <h3> (dentro una sezione)
 *   id                id del titolo: la <section> lo usa in aria-labelledby
 *   testo             spiegazione sotto il titolo (HTML), facoltativa
 *   corpo             HTML: di solito scenari(...) o una .tabella-stima
 *   nota              frase sotto, es. perché i due valori coincidono («fissati dal contratto»), HTML
 *   classe            classe in più
 */
export function pannelloStima({ l, titolo, livello = 2, id, testo = "", corpo = "", nota = "", classe = "" }) {
  const h = `h${livello}`;
  return `<section class="stima${classe ? " " + classe : ""}"${id ? ` aria-labelledby="${id}"` : ""}>
  <div class="stima__testa"><${h}${id ? ` id="${id}"` : ""}>${esc(titolo)}</${h}>${etichettaStima(l)}</div>
  ${testo ? `<p class="stima__testo">${testo}</p>` : ""}
  ${corpo}
  ${nota ? `<p class="stima__nota">${nota}</p>` : ""}
</section>`;
}

/* ------------------------------------------------------------------------------------------------
 * Forbice: una stima su una scala orizzontale. Banda tratteggiata tra scenario peggiore e target, segni di
 * 2 px agli estremi; la scala va da 0 al primo valore tondo sopra il più grande valore mostrato, scritta
 * ai due capi. Se i due valori coincidono (fissati dal contratto) niente banda: un segno solo e la frase.
 * Per un'operazione chiusa, sotto la banda (sul bianco) il segno del realizzato sulla stessa scala.
 *   l
 *   peggiore, target   numeri (euro)
 *   realizzato         numero, facoltativo: il valore realizzato di un'operazione chiusa
 *   scala              fondo scala, facoltativo (per mettere più forbici sulla stessa scala)
 *   nota               frase sotto la forbice, HTML (es. «tra lo scenario peggiore e il target, in 13 mesi…»)
 * La banda è aria-hidden: i valori vanno scritti accanto in testo (di solito con scenari()).
 */
export function scalaTonda(v) {
  if (v <= 0) return 1;
  const ordine = 10 ** Math.floor(Math.log10(v));
  for (const passo of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (passo * ordine > v) return passo * ordine;
  return 10 * ordine;
}

export function forbice({ l, peggiore, target, realizzato, scala, nota = "" }) {
  const max = scala ?? scalaTonda(Math.max(peggiore, target, realizzato ?? 0));
  const pc = (v) => `${Math.round((v / max) * 10000) / 100}%`;
  const da = Math.min(peggiore, target);
  const a = Math.max(peggiore, target);
  const punto = da === a;
  const fatto =
    realizzato == null
      ? ""
      : `<div class="forbice__fatto${realizzato / max > 0.6 ? " forbice__fatto--destra" : ""}" style="--r:${pc(realizzato)}"><span class="forbice__testo">${esc(testi[l].comune.realizzato)} ${euro(realizzato, l)}</span></div>`;
  return `<div class="forbice${punto ? " forbice--punto" : ""}">
  <div class="forbice__scala" aria-hidden="true" style="--da:${pc(da)};--a:${pc(a)}"><span class="forbice__banda"></span><span class="forbice__capo">${euro(0, l)}</span><span class="forbice__capo">${euro(max, l)}</span></div>${fatto ? "\n  " + fatto : ""}${nota ? `\n  <p class="forbice__nota">${nota}</p>` : ""}
</div>`;
}

/* ------------------------------------------------------------------------------------------------
 * Glifo delle tappe: quadratini di 8 px, fatti pieni, quello in corso pieno a metà, i futuri vuoti.
 * Ha sempre un testo per i lettori di schermo. Prende il colore del testo: dentro un blocco nero diventa bianco.
 *   glifoPassi(totale, fatti, inCorso, testo)   generico (es. i 3 passi del primo accesso)
 *   passiOperazione(op, l, { testo = true })     le 5 tappe di un'operazione, con «, In cantiere, fase 2 di 5»
 *                                                (testo: false quando lo stato è già scritto accanto)
 * Uso: accanto a ogni operazione (menu, elenchi, righe, scheda), e per i passi dell'invito.
 */
export function glifoPassi(totale, fatti, inCorso, testo) {
  const q = Array.from({ length: totale }, (_, i) => `<i${i < fatti ? ' class="f"' : i === fatti && inCorso ? ' class="c"' : ""}></i>`);
  return `<span class="passi"><span class="passi__q" aria-hidden="true">${q.join("")}</span>${testo ? `<span class="solo-lettori">${esc(testo)}</span>` : ""}</span>`;
}

export function passiOperazione(op, l, { testo: conTesto = true } = {}) {
  const t = testi[l];
  const indice = D.TAPPE.indexOf(op.stato);
  const chiusa = op.stato === "chiusa";
  const n = chiusa ? D.TAPPE.length : indice + 1;
  const testo = `, ${t.statoOperazione[op.stato]}, ${comp(t.comune.fase, { n, tot: D.TAPPE.length })}`;
  return glifoPassi(D.TAPPE.length, chiusa ? D.TAPPE.length : indice, !chiusa, conTesto ? testo : "");
}

/* ------------------------------------------------------------------------------------------------
 * Linea del tempo delle cinque tappe (scheda operazione, elenco operazioni).
 * Tappe fatte e in corso sul bianco (barra piena, mezza); tappe future sulla carta, con «Stima» e le due date,
 * scenario peggiore prima. compatte = true: al telefono restano i nomi (le date sono nella scheda).
 */
export function tappe(op, l, compatte = false) {
  const t = testi[l];
  const indiceStato = D.TAPPE.indexOf(op.stato);
  const voci = D.TAPPE.map((chiave, indice) => {
    const tappa = op.tappe[chiave];
    let classe, stato, data;
    if (indice < indiceStato || op.stato === "chiusa") {
      classe = "fatta";
      stato = t.comune.fatto;
      data = tappa.data ? dataBreve(tappa.data, l) : "";
    } else if (indice === indiceStato) {
      classe = "in-corso";
      stato = t.comune.inCorso;
      data = tappa.data ? (l === "it" ? `dal ${dataBreve(tappa.data, l)}` : `since ${dataBreve(tappa.data, l)}`) : "";
    } else {
      classe = "da-fare";
      stato = t.comune.daFare;
      const s = tappa.stima;
      data = s
        ? `${etichettaStima(l)}<span class="tappe__stima"><span>${esc(t.comune.peggiore)} ${mese(s.peggiore, l, true)}</span><span>${esc(t.comune.target)} ${mese(s.target, l, true)}</span></span>`
        : "";
    }
    const corrente = classe === "in-corso" ? ' aria-current="step"' : "";
    return `<li class="${classe}"${corrente}><span class="tappe__nome">${esc(t.tappe[chiave])}<span class="solo-lettori">, ${esc(stato)}</span></span><span class="tappe__data">${data}</span></li>`;
  });
  return `<ol class="tappe${compatte ? " tappe--compatte" : ""}" aria-label="${esc(t.operazioni.tappe)}">
  ${voci.join("\n  ")}
</ol>`;
}

/* ------------------------------------------------------------------------------------------------
 * Avanzamento lavori: parte fatta piena, una tacca sul previsto a oggi. aria-hidden: i valori vanno
 * scritti in testo accanto (es. «55% fatto, 62% previsto a oggi»).
 *   r   percentuale realizzata      p   percentuale prevista a oggi
 */
export function barra(r, p, l) {
  return `<div class="barra" aria-hidden="true"><span class="barra__fatto" style="width:${r}%"></span><span class="barra__previsto" style="left:${p}%"></span></div>`;
}

/* ------------------------------------------------------------------------------------------------
 * Fatti di un'operazione: tipo, formula (con il dettaglio del contratto), capitale, stato con il glifo.
 * Quattro colonne sotto un filo nero; due al telefono.
 */
export function fatti(op, l) {
  const t = testi[l];
  return `<dl class="fatti">
  <div><dt>${esc(t.operazioni.tipo)}</dt><dd>${esc(t.tipi[op.tipo])}</dd></div>
  <div><dt>${esc(t.operazioni.formula)}</dt><dd>${esc(t.formule[op.formula])}<span class="piccolo">${esc(op.dettaglioFormula[l])}</span></dd></div>
  <div><dt>${esc(t.operazioni.capitale)}</dt><dd>${euro(op.capitale, l)}</dd></div>
  <div><dt>${esc(t.operazioni.stato)}</dt><dd class="fatti__stato">${passiOperazione(op, l, { testo: false })}${esc(t.statoOperazione[op.stato])}</dd></div>
</dl>`;
}

/* ------------------------------------------------------------------------------------------------
 * Registro: righe come un estratto conto. Voce e nota grigia a sinistra, cifra in Bodoni a destra;
 * filo nero sopra, fili chiari tra le righe.
 *   righe       [{ voce, nota, cifra }], HTML
 *   colonne     true: da 1180 px quattro colonne sotto un solo filo nero (cifre chiave), al telefono 2 x 2
 *   classe      classe in più
 * Le pagine vecchie scrivono a mano <ul class="registro"><li>…</li></ul> con le stesse classi.
 */
export function registro(righe, { colonne = false, classe = "" } = {}) {
  return `<ul class="registro${colonne ? " registro--colonne" : ""}${classe ? " " + classe : ""}">
  ${righe
    .map(
      (r) =>
        `<li><span class="registro__voce">${r.voce}</span><span class="cifra">${r.cifra}</span>${r.nota ? `<span class="registro__nota">${r.nota}</span>` : ""}</li>`,
    )
    .join("\n  ")}
</ul>`;
}

/* ------------------------------------------------------------------------------------------------
 * Linea di oggi dentro la pagina. Da 1180 px: due colonne; quella di destra cade esattamente a destra della
 * linea di oggi della cornice (paginaApp con oggi: true), sulla carta. Sotto 1180 px la linea diventa
 * orizzontale: dopo i fatti si apre una fascia carta a tutta larghezza con la frase «Da oggi in avanti sono
 * stime…» e le stime seguono sulla carta.
 *   l, fatti, stime    HTML delle due parti
 *   banda = true       la frase della fascia (solo sotto 1180 px; sopra c'è la legenda nella striscia)
 * Dentro una riga (un'operazione in un elenco) usare invece .riga-oggi > .riga-oggi__fatti + .riga-oggi__stime:
 * la parte delle stime ha il fondo carta e il filo nero di 2 px a sinistra (sopra, al telefono).
 */
export function diviso(l, fatti, stime, { banda = true } = {}) {
  return `<div class="diviso">
  <div class="diviso__fatti">
${fatti}
  </div>
  <div class="diviso__stime">
    ${banda ? `<p class="diviso__banda">${etichettaStima(l)}<span>${esc(testi[l].comune.bandaOggi)}</span></p>` : ""}
${stime}
  </div>
</div>`;
}

/* ------------------------------------------------------------------------------------------------
 * Controllo segmentato: radio in una riga di segmenti (filo di 1 px, segmento scelto pieno nero, 44 px).
 * Le frecce spostano la scelta (è un gruppo di radio). Solo dove filtrare o cambiare è reale (Movimenti).
 *   nome         name dei radio; gli id sono "<nome>-<valore>"
 *   legenda      testo della <legend>
 *   scelte       [[valore, testo], …]
 *   scelto       valore scelto all'inizio (di norma il primo)
 * Per il cambio di lingua (link, non radio) la cornice usa le stesse classi: .segmenti > .segmenti__voce.
 */
export function segmenti({ nome, legenda, scelte, scelto = scelte[0][0] }) {
  return `<fieldset class="segmenti-campo">
  <legend>${esc(legenda)}</legend>
  <div class="segmenti">
    ${scelte
      .map(
        ([v, testo]) =>
          `<label class="segmenti__voce"><input type="radio" name="${nome}" id="${nome}-${v}" value="${v}"${v === scelto ? " checked" : ""}><span>${esc(testo)}</span></label>`,
      )
      .join("\n    ")}
  </div>
</fieldset>`;
}

/* ------------------------------------------------------------------------------------------------
 * Fotografia di una fase: in grigi (mai specchiata, mai inventata), 3:2, didascalia sotto.
 * Senza foto (fase non ancora fatta): una cornice carta con «Stima» e i mesi previsti.
 *   src, alt, didascalia    per la foto vera (src relativo, es. "../foto/quartu-prima.jpg")
 *   mancante                HTML del testo della cornice vuota (es. «Dopo i lavori: tra 8 e 14 mesi»)
 *   l                       serve all'etichetta «Stima» della cornice vuota
 */
export function fotoFase({ l, src, alt = "", didascalia = "", mancante = "" }) {
  const dentro = src
    ? `<img src="${src}" alt="${esc(alt)}" width="900" height="600" loading="lazy">`
    : `<div class="foto__vuota">${etichettaStima(l)}<span>${mancante}</span></div>`;
  return `<figure class="foto${src ? "" : " foto--mancante"}">${dentro}${didascalia ? `<figcaption>${esc(didascalia)}</figcaption>` : ""}</figure>`;
}

/* ------------------------------------------------------------------------------------------------
 * Riga di un documento: icona, nome, (operazione,) data, PDF e peso, «Bozza…» se serve, e «Scarica».
 * Va dentro <ul class="documenti">. Il link dice ai lettori di schermo quale documento scarica.
 */
export function rigaDocumento(doc, l, conOperazione = true) {
  const t = testi[l];
  const op = doc.op ? opDa(doc.op) : null;
  const parti = [];
  if (conOperazione && op) parti.push(esc(nomeOp(op)));
  parti.push(dataBreve(doc.data, l));
  parti.push(esc(comp(t.comune.pdf, { kb: new Intl.NumberFormat(l === "it" ? "it-IT" : "en-GB").format(doc.kb) })));
  const bozza = doc.bozza ? `<span class="etichetta">${esc(t.comune.bozza)}</span>` : "";
  return `<li>
  ${icona("documenti", { classe: "documenti__ico" })}
  <span class="documenti__nome">${esc(doc.nome[l])}</span>
  <span class="documenti__dati">${parti.join(", ")}${bozza}</span>
  <a class="bottone bottone--testo documenti__scarica" href="#">${icona("scarica", { px: 16 })}${esc(t.comune.scarica)}<span class="solo-lettori"> ${esc(doc.nome[l])}${op && conOperazione ? ", " + esc(nomeOp(op)) : ""}</span></a>
</li>`;
}

/* ------------------------------------------------------------------------------------------------
 * Tabella dei movimenti: data, movimento (e operazione), versato, ricevuto. Righe con data-tipo e data-op
 * per i filtri di Movimenti. Al telefono la data va sopra il movimento (.solo-telefono / .via-telefono).
 *   lista                 movimenti
 *   conOperazione = true  nome dell'operazione sotto il movimento
 *   didascalia            testo della <caption> (di norma movimenti.didascalia)
 */
export function tabellaMovimenti(lista, l, { conOperazione = true, didascalia } = {}) {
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

/* ------------------------------------------------------------------------------------------------
 * Aggiornamenti dal cantiere: data, (operazione,) testo. Un aggiornamento non letto ha l'etichetta piena
 * «Nuovo» e un filo nero di 4 px a sinistra.
 *   lista     [{ data, testo: {it, en}, op?, nuovo? }]
 *   opzioni   { conOperazione = false, nuovo: testo dell'etichetta (di norma avvisi.nuovo) }
 */
export function aggiornamenti(lista, l, { conOperazione = false, nuovo = l === "it" ? "Nuovo" : "New" } = {}) {
  return `<ol class="aggiornamenti">
  ${lista
    .map((a) => {
      const op = conOperazione && a.op ? opDa(a.op) : null;
      return `<li${a.nuovo ? ' class="nuovo"' : ""}><p class="aggiornamenti__quando"><time datetime="${a.data}">${dataLunga(a.data, l)}</time>${op ? `<span>${esc(op.comune)}</span>` : ""}${a.nuovo ? `<span class="etichetta etichetta--piena">${esc(nuovo)}</span>` : ""}</p><p>${esc(a.testo[l])}</p></li>`;
    })
    .join("\n  ")}
</ol>`;
}

/* ------------------------------------------------------------------------------------------------
 * Campo: etichetta sopra, riquadro di 1 px (48 px), filo di 2 px al fuoco; nota ed errore sotto, collegati
 * con aria-describedby; aria-invalid quando c'è l'errore. Il codice a 6 cifre: classe .campo--codice sul
 * contenitore (Bodoni grande, spaziato), scritta a mano dalla pagina.
 *   id, etichetta, tipo, auto (autocomplete), nota, errore, valore, extra (attributi in più), sola (readonly)
 */
export function campo({ id, etichetta, tipo = "text", auto, nota, errore, valore, extra = "", sola = false }) {
  const descr = [nota ? `${id}-nota` : "", errore ? `${id}-errore` : ""].filter(Boolean).join(" ");
  return `<div class="campo">
      <label for="${id}">${esc(etichetta)}</label>
      <input id="${id}" name="${id}" type="${tipo}"${auto ? ` autocomplete="${auto}"` : ""}${valore ? ` value="${esc(valore)}"` : ""}${sola ? " readonly" : ""}${descr ? ` aria-describedby="${descr}"` : ""}${errore ? ' aria-invalid="true"' : ""}${extra}>
      ${nota ? `<p class="campo__nota" id="${id}-nota">${esc(nota)}</p>` : ""}${errore ? `<p class="campo__errore" id="${id}-errore">${esc(errore)}</p>` : ""}
    </div>`;
}

export { NB };
