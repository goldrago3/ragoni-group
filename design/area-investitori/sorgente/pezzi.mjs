// Pezzi ricorrenti, usati da più pagine.

import { testi } from "./testi.mjs";
import * as D from "./dati.mjs";
import { NB, esc, comp, euro, MESI, MESI_BREVI, parti, maiuscola, dataLunga, dataBreve, mese, ora, quando, valoreData, nomeOp, opDa, somma, altra } from "./base.mjs";

export const etichettaStima = (l) => `<span class="etichetta">${esc(testi[l].comune.stima)}</span>`;

export function scenari(l, peggiore, target, sottoPeggiore = "", sottoTarget = "", date = false) {
  const c = testi[l].comune;
  const sotto = (s) => (s ? `<span class="scenari__sotto">${s}</span>` : "");
  return `<dl class="scenari${date ? " scenari--date" : ""}">
  <div><dt>${esc(c.peggiore)}</dt><dd>${peggiore}${sotto(sottoPeggiore)}</dd></div>
  <div><dt>${esc(c.target)}</dt><dd>${target}${sotto(sottoTarget)}</dd></div>
</dl>`;
}

/** Linea del tempo delle cinque tappe. compatte = solo i nomi al telefono (elenco operazioni). */
export function tappe(op, l, compatte = false) {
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

export function barra(r, p, l) {
  return `<div class="barra" aria-hidden="true"><span class="barra__fatto" style="width:${r}%"></span><span class="barra__previsto" style="left:${p}%"></span></div>`;
}

export function fatti(op, l) {
  const t = testi[l];
  return `<dl class="fatti">
  <div><dt>${esc(t.operazioni.tipo)}</dt><dd>${esc(t.tipi[op.tipo])}</dd></div>
  <div><dt>${esc(t.operazioni.formula)}</dt><dd>${esc(t.formule[op.formula])}<span class="piccolo">${esc(op.dettaglioFormula[l])}</span></dd></div>
  <div><dt>${esc(t.operazioni.capitale)}</dt><dd>${euro(op.capitale, l)}</dd></div>
  <div><dt>${esc(t.operazioni.stato)}</dt><dd>${esc(t.statoOperazione[op.stato])}</dd></div>
</dl>`;
}

export function rigaDocumento(doc, l, conOperazione = true) {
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

export function aggiornamenti(lista, l) {
  return `<ol class="aggiornamenti">
  ${lista.map((a) => `<li><time datetime="${a.data}">${dataLunga(a.data, l)}</time><p>${esc(a.testo[l])}</p></li>`).join("\n  ")}
</ol>`;
}

export function campo({ id, etichetta, tipo = "text", auto, nota, errore, valore, extra = "", sola = false }) {
  const descr = [nota ? `${id}-nota` : "", errore ? `${id}-errore` : ""].filter(Boolean).join(" ");
  return `<div class="campo">
      <label for="${id}">${esc(etichetta)}</label>
      <input id="${id}" name="${id}" type="${tipo}"${auto ? ` autocomplete="${auto}"` : ""}${valore ? ` value="${esc(valore)}"` : ""}${sola ? " readonly" : ""}${descr ? ` aria-describedby="${descr}"` : ""}${errore ? ' aria-invalid="true"' : ""}${extra}>
      ${nota ? `<p class="campo__nota" id="${id}-nota">${esc(nota)}</p>` : ""}${errore ? `<p class="campo__errore" id="${id}-errore">${esc(errore)}</p>` : ""}
    </div>`;
}
