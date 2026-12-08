// Profilo e sicurezza.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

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

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Area investitori", file: "profilo.html", nome: "Profilo e sicurezza", fn: profiloPagina },
];
