// Icone dell'area riservata: SVG in linea (da file:// un <use href="file.svg#id"> non funziona).
//
// Un solo disegno per tutte: griglia di 24 px, tratto di 1,5 px, estremi quadrati, angoli vivi
// (stroke-linecap="square", stroke-linejoin="miter"), come il resto dell'interfaccia.
// Si mostrano a 20 px nella barra laterale e a 24 px nella barra delle schede.
// Sono sempre aria-hidden: il significato sta nel testo accanto.
//
// Le parti con class="riempi" sono vuote di norma e si riempiono quando la voce è quella corrente
// (variante piena della scheda attiva al telefono): vedi .nav__link[aria-current] .riempi in 10-cornice.css.
// Le parti con class="ingrossa" passano a 3 px nello stesso caso.
//
// Uso:  icona("documenti")                → 20 px
//       icona("scarica", { px: 16 })      → 16 px
//       icona("esci", { classe: "x" })    → con una classe in più

const DISEGNI = {
  // Panoramica: un riquadro tagliato dalla linea di oggi; pieno, la parte dei fatti.
  panoramica: `<path class="riempi" d="M3.75 4.75h10.5v14.5H3.75z" stroke="none"/><path d="M3.75 4.75h16.5v14.5H3.75z"/><path d="M14.25 4.75v14.5"/>`,
  // Le mie operazioni: tre barre sfalsate, come il cronoprogramma.
  operazioni: `<path class="ingrossa" d="M3.75 6.75h8M7.75 12h8.5M11.75 17.25h8.5"/>`,
  // Movimenti: versato e ricevuto, una freccia per verso.
  movimenti: `<path d="M8 4.25v15.5M4.75 7.5 8 4.25l3.25 3.25M16 19.75V4.25M12.75 16.5 16 19.75l3.25-3.25"/>`,
  // Documenti: foglio con l'angolo piegato.
  documenti: `<path class="riempi" d="M5.25 3.75h8.5l5 5v11.5H5.25z"/><path d="M13.75 3.75v5h5"/>`,
  // Avvisi: campanello.
  avvisi: `<path class="riempi" d="M5.25 17.25h13.5l-1.75-2.5v-4.5a5 5 0 0 0-10 0v4.5z"/><path d="M9.75 20.25h4.5"/>`,
  // Profilo e sicurezza: persona.
  profilo: `<circle class="riempi" cx="12" cy="8.25" r="3.75"/><path class="riempi" d="M4.75 20.25c0-4 3.25-6.5 7.25-6.5s7.25 2.5 7.25 6.5z"/>`,
  // Esci: porta aperta e freccia verso fuori.
  esci: `<path d="M10.25 4.25H4.75v15.5h5.5M10.5 12h9.25M16.5 8.75 19.75 12l-3.25 3.25"/>`,
  // Area cliente, Il cantiere: casa.
  cantiere: `<path class="riempi" d="M3.75 10.25 12 3.75l8.25 6.5v10H3.75z"/><path d="M9.75 20.25v-6h4.5v6"/>`,
  // Area cliente, Pagamenti e documenti: banconota.
  pagamenti: `<path class="riempi" d="M2.75 6.25h18.5v11.5H2.75z"/><circle cx="12" cy="12" r="2.75"/>`,
  // Azioni.
  scarica: `<path d="M12 3.75v11M7.75 10.75 12 15l4.25-4.25M4.25 15.75v4.5h15.5v-4.5"/>`,
  piu: `<path d="M12 5.25v13.5M5.25 12h13.5"/>`,
  meno: `<path d="M5.25 12h13.5"/>`,
  destra: `<path d="M9.25 5.75 15.5 12l-6.25 6.25"/>`,
  sinistra: `<path d="M14.75 5.75 8.5 12l6.25 6.25"/>`,
  spunta: `<path d="M4.75 12.5 9.5 17.25l9.75-9.75"/>`,
};

export const NOMI_ICONE = Object.keys(DISEGNI);

/** Un'icona come SVG in linea, aria-hidden. */
export function icona(nome, { px = 20, classe = "" } = {}) {
  const d = DISEGNI[nome];
  if (!d) throw new Error(`Icona sconosciuta: ${nome}. Icone: ${NOMI_ICONE.join(", ")}`);
  return `<svg class="ico ico--${nome}${classe ? " " + classe : ""}" viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">${d}</svg>`;
}
