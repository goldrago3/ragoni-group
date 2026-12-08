// Accesso: email e password, codice, primo accesso da invito, password dimenticata.

import { testi } from "../testi.mjs";
import * as D from "../dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "../base.mjs";
import { aperte, chiuse, capitaleOggi, capitaleRientrato, incassati, totaleVersato, totaleRicevuto, vociReddito, previsto, prossimo, avvisiNuovi } from "../calcoli.mjs";
import { testaHtml, vociNav, vociNavCliente, paginaApp, paginaAccesso } from "../cornice.mjs";
import { etichettaStima, scenari, tappe, barra, fatti, rigaDocumento, tabellaMovimenti, aggiornamenti, campo } from "../pezzi.mjs";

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

/** Le schermate di questo modulo, nell'ordine dell'indice. */
export const schermate = [
  { gruppo: "Accesso", file: "accesso.html", nome: "Accedi: email e password", fn: (l) => accessoPagina(l) },
  { gruppo: "Accesso", file: "accesso-errore.html", nome: "Accedi: credenziali sbagliate", fn: (l) => accessoPagina(l, true) },
  { gruppo: "Accesso", file: "accesso-codice.html", nome: "Codice di verifica a 6 cifre", fn: codicePagina },
  { gruppo: "Accesso", file: "invito.html", nome: "Primo accesso 1 di 3: la password", fn: (l) => invitoPagina(l, 1) },
  { gruppo: "Accesso", file: "invito-verifica.html", nome: "Primo accesso 2 di 3: verifica in due passaggi", fn: (l) => invitoPagina(l, 2) },
  { gruppo: "Accesso", file: "invito-codici.html", nome: "Primo accesso 3 di 3: codici di recupero", fn: (l) => invitoPagina(l, 3) },
  { gruppo: "Accesso", file: "password-dimenticata.html", nome: "Password dimenticata", fn: dimenticataPagina },
  { gruppo: "Accesso", file: "password-inviata.html", nome: "Password dimenticata: email mandata", fn: inviataPagina },
  { gruppo: "Accesso", file: "password-nuova.html", nome: "Nuova password, dal link dell’email", fn: nuovaPasswordPagina },
];
