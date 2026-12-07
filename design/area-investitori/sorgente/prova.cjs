// Prova del prototipo: accessibilità con axe a 1440 e 390 px, niente scorrimento orizzontale al telefono,
// filtri dei movimenti, tastiera e menu del telefono. Senza server: apre i file direttamente.
// Uso, dalla radice del repository:  node design/area-investitori/sorgente/prova.cjs

const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

const RADICE = path.join(__dirname, "..");
const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const pagine = ["index.html", ...["it", "en"].flatMap((l) => fs.readdirSync(path.join(RADICE, l)).filter((f) => f.endsWith(".html")).map((f) => `${l}/${f}`))];
const url = (p) => "file://" + path.join(RADICE, p);

let errori = 0;
function verifica(nome, ok, dettaglio = "") {
  if (!ok) {
    errori++;
    console.log(`NO  ${nome}${dettaglio ? ": " + dettaglio : ""}`);
  }
}

(async () => {
  const browser = await chromium.launch();

  // Accessibilità e larghezza, su schermo largo e su iPhone.
  for (const [nome, opzioni] of [
    ["1440", { viewport: { width: 1440, height: 900 } }],
    ["390", { ...devices["iPhone 13"] }],
  ]) {
    const ctx = await browser.newContext(opzioni);
    const p = await ctx.newPage();
    for (const pagina of pagine) {
      await p.goto(url(pagina));
      await p.evaluate(axe);
      const esito = await p.evaluate(async () =>
        (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })).violations.map(
          (v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].html.slice(0, 100)}`,
        ),
      );
      verifica(`axe ${nome}px ${pagina}`, esito.length === 0, esito.join(" || "));
      const largo = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      verifica(`scorrimento orizzontale ${nome}px ${pagina}`, largo <= 0, `${largo}px in più`);
    }
    await ctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();

  // Filtri dei movimenti: solo CSS.
  for (const l of ["it", "en"]) {
    await p.goto(url(`${l}/movimenti.html`));
    const visibili = () => p.$$eval(".movimenti tbody tr", (r) => r.filter((x) => getComputedStyle(x).display !== "none").length);
    verifica(`movimenti ${l}: tutti`, (await visibili()) === 6);
    await p.check("#tipo-versamento", { force: true });
    verifica(`movimenti ${l}: versamenti`, (await visibili()) === 3);
    await p.check("#op-cagliari", { force: true });
    verifica(`movimenti ${l}: versamenti di Cagliari`, (await visibili()) === 1);
    await p.check("#tipo-tutti", { force: true });
    verifica(`movimenti ${l}: tutto Cagliari`, (await visibili()) === 3);
    // Da tastiera: le frecce cambiano filtro.
    await p.focus("#tipo-tutti");
    await p.keyboard.press("ArrowRight");
    verifica(`movimenti ${l}: frecce`, await p.isChecked("#tipo-versamento"));
  }

  // Tastiera: il primo Tab porta al link «Vai al contenuto», visibile.
  await p.goto(url("it/index.html"));
  await p.keyboard.press("Tab");
  const primo = await p.evaluate(() => ({ classe: document.activeElement.className, visibile: document.activeElement.getBoundingClientRect().top >= 0 }));
  verifica("tastiera: salta al contenuto", primo.classe === "salta" && primo.visibile);

  // Telefono: il menu si apre senza JavaScript e mostra le voci.
  const tel = await browser.newContext({ ...devices["iPhone 13"], javaScriptEnabled: false });
  const t = await tel.newPage();
  await t.goto(url("it/index.html"));
  await t.click(".menu-app summary");
  verifica("telefono: menu aperto", await t.isVisible(".foglio__voci a[href='movimenti.html']"));
  await tel.close();

  await browser.close();
  console.log(errori ? `\n${errori} problemi.` : `Tutto a posto: ${pagine.length} pagine, due larghezze.`);
  process.exit(errori ? 1 : 0);
})();
