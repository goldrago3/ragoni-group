// Genera il prototipo dell'area riservata: pagine HTML statiche in it/ e en/, l'indice, stile.css, testi.json e TESTI.md.
// Uso, dalla cartella design/area-investitori:
//   node sorgente/genera.mjs                       tutto
//   node sorgente/genera.mjs --solo movimenti,documenti   solo le pagine di quei moduli (e stile.css)
// Le pagine generate si aprono con un doppio clic, senza server e senza build.
//
// Dove sta che cosa:
//   dati.mjs        dati inventati          testi.mjs + testi/   testi, italiano e inglese
//   base.mjs        formati e aiuti          calcoli.mjs          numeri della panoramica
//   cornice.mjs     intestazione, menu, piede, pagine di accesso
//   pezzi.mjs       componenti condivisi     pagine/*.mjs         una pagina o un gruppo di pagine per modulo
//   stile/*.css     il foglio di stile, a pezzi: qui vengono uniti in ../stile.css, in ordine di nome

import { mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { testi } from "./testi.mjs";
import { esc } from "./base.mjs";
import { testaHtml } from "./cornice.mjs";

const SORGENTE = dirname(fileURLToPath(import.meta.url));
const RADICE = join(SORGENTE, "..");
const LINGUE = ["it", "en"];

/** I moduli delle pagine, nell'ordine dell'indice. */
const MODULI = ["accesso", "panoramica", "operazioni", "movimenti", "documenti", "profilo", "avvisi", "stati", "cliente"];

const argomento = process.argv.slice(2).join(" ").match(/--solo[= ]([\w,-]+)/);
const SOLO = argomento ? argomento[1].split(",").filter(Boolean) : null;
if (SOLO) {
  const ignoti = SOLO.filter((m) => !MODULI.includes(m));
  if (ignoti.length) throw new Error(`Moduli sconosciuti: ${ignoti.join(", ")}. Moduli: ${MODULI.join(", ")}`);
}
let problemi = 0;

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
  if (mancanti.length) {
    console.error("Voci diverse tra it ed en: " + mancanti.join(", "));
    problemi++;
  }
}

// ---------- Pagine: ogni modulo per conto suo, così un errore in uno non ferma gli altri ----------

const SCHERMATE = [];
for (const nome of SOLO ?? MODULI) {
  try {
    const modulo = await import(`./pagine/${nome}.mjs`);
    for (const s of modulo.schermate) SCHERMATE.push({ ...s, modulo: nome });
  } catch (errore) {
    console.error(`Modulo ${nome}: ${errore.stack ?? errore}`);
    problemi++;
  }
}
for (const l of LINGUE) {
  mkdirSync(join(RADICE, l), { recursive: true });
  for (const s of SCHERMATE) {
    try {
      writeFileSync(join(RADICE, l, s.file), s.fn(l));
    } catch (errore) {
      console.error(`${l}/${s.file} (${s.modulo}): ${errore.stack ?? errore}`);
      problemi++;
    }
  }
}
console.log(`Pagine scritte: ${SCHERMATE.length} per lingua${SOLO ? ` (solo ${SOLO.join(", ")})` : ""}.`);

// ---------- Foglio di stile: i pezzi di sorgente/stile/ uniti in stile.css ----------

{
  const cartella = join(SORGENTE, "stile");
  if (existsSync(cartella)) {
    const pezzi = readdirSync(cartella).filter((f) => f.endsWith(".css")).sort();
    const testa = "/* Generato da sorgente/genera.mjs unendo i file di sorgente/stile/, in ordine di nome: non modificarlo qui. */\n";
    writeFileSync(join(RADICE, "stile.css"), testa + pezzi.map((f) => `\n/* ===== ${f} ===== */\n\n` + readFileSync(join(cartella, f), "utf8")).join(""));
    console.log(`Stile: ${pezzi.length} file uniti in stile.css.`);
  }
}

// ---------- Indice del prototipo (solo quando si genera tutto) ----------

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

if (!SOLO) {
  writeFileSync(join(RADICE, "index.html"), indice());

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
}

if (problemi) {
  console.error(`${problemi} problemi: guarda sopra.`);
  process.exitCode = 1;
}
