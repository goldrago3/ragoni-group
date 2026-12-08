// Prova del prototipo. Senza server: apre i file direttamente.
// Uso, dalla radice del repository:  node design/area-investitori/sorgente/prova.cjs
//
// Per ogni pagina, a 1440 px, su iPhone 13 e (se il foglio di stile ha il tema scuro) a 1440 px in tema scuro:
//   axe senza violazioni, niente scorrimento orizzontale, un solo h1, immagini caricate, link interni che esistono.
// Poi: filtri dei movimenti, primo Tab sul link «Vai al contenuto», navigazione del telefono senza JavaScript.
// I selettori legati al disegno delle pagine sono tutti in SELETTORI, qui sotto.
//
// Solo alcune pagine:  node design/area-investitori/sorgente/prova.cjs --solo movimenti,documenti
// (prende i file il cui nome comincia così, in tutte e due le lingue; le prove speciali girano solo se ci sono le loro pagine).

const { chromium, devices } = require("playwright");
const fs = require("fs");
const path = require("path");

const RADICE = path.join(__dirname, "..");
const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const argomento = process.argv.slice(2).join(" ").match(/--solo[= ]([\w,.-]+)/);
const SOLO = argomento ? argomento[1].split(",").filter(Boolean) : null;
const scelta = (pagina) => !SOLO || SOLO.some((s) => path.basename(pagina).startsWith(s));
const tutte = ["index.html", ...["it", "en"].flatMap((l) => fs.readdirSync(path.join(RADICE, l)).filter((f) => f.endsWith(".html")).map((f) => `${l}/${f}`))];
const pagine = tutte.filter(scelta);
const url = (p) => "file://" + path.join(RADICE, p);
const temaScuro = /prefers-color-scheme:\s*dark/.test(fs.readFileSync(path.join(RADICE, "stile.css"), "utf8"));

const SELETTORI = {
  // Righe della tabella dei movimenti, filtrabili; ognuna ha data-tipo e data-op.
  righeMovimenti: "tbody tr[data-tipo]",
  // Bottoni radio dei filtri: id="tipo-<valore>" e id="op-<valore>".
  filtroTipo: (v) => `#tipo-${v}`,
  filtroOp: (v) => `#op-${v}`,
  // Link «Vai al contenuto»: deve essere il primo elemento raggiungibile con Tab.
  salta: "a.salta",
};

let errori = 0;
function verifica(nome, ok, dettaglio = "") {
  if (!ok) {
    errori++;
    console.log(`NO  ${nome}${dettaglio ? ": " + dettaglio : ""}`);
  }
}

(async () => {
  const browser = await chromium.launch();

  const contesti = [
    ["1440", { viewport: { width: 1440, height: 900 } }],
    ["iPhone", { ...devices["iPhone 13"] }],
  ];
  if (temaScuro) contesti.push(["1440 scuro", { viewport: { width: 1440, height: 900 }, colorScheme: "dark" }]);

  for (const [nome, opzioni] of contesti) {
    const ctx = await browser.newContext(opzioni);
    const p = await ctx.newPage();
    for (const pagina of pagine) {
      await p.goto(url(pagina));
      await p.evaluate(() => document.fonts.ready);
      await p.evaluate(axe);
      const esito = await p.evaluate(async () =>
        (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] })).violations.map(
          (v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].html.slice(0, 120)}`,
        ),
      );
      verifica(`axe ${nome} ${pagina}`, esito.length === 0, esito.join(" || "));
      const largo = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      verifica(`scorrimento orizzontale ${nome} ${pagina}`, largo <= 0, `${largo}px in più`);
      if (nome !== "1440") continue;
      // Controlli che non dipendono dalla larghezza: una volta sola.
      const h1 = await p.$$eval("h1", (h) => h.length);
      verifica(`un solo h1 ${pagina}`, h1 === 1, `${h1} h1`);
      const rotte = await p.$$eval("img", (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute("src")));
      verifica(`immagini ${pagina}`, rotte.length === 0, rotte.join(", "));
      const link = await p.$$eval("a[href]", (a) => a.map((x) => x.getAttribute("href")));
      const cartella = path.dirname(path.join(RADICE, pagina));
      const mancanti = [...new Set(link)]
        .filter((h) => !/^(https?:|mailto:|tel:|#)/.test(h))
        .map((h) => h.split("#")[0].split("?")[0])
        .filter((h) => h && !fs.existsSync(path.join(cartella, h)));
      verifica(`link interni ${pagina}`, mancanti.length === 0, mancanti.join(", "));
    }
    await ctx.close();
  }

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();

  // Filtri dei movimenti: solo CSS. 6 movimenti: 3 versamenti, di cui 1 a Cagliari; Cagliari ne ha 3 in tutto.
  for (const l of ["it", "en"].filter((l) => pagine.includes(`${l}/movimenti.html`))) {
    await p.goto(url(`${l}/movimenti.html`));
    const visibili = () => p.$$eval(SELETTORI.righeMovimenti, (r) => r.filter((x) => x.getClientRects().length > 0).length);
    verifica(`movimenti ${l}: tutti`, (await visibili()) === 6, `${await visibili()}`);
    await p.check(SELETTORI.filtroTipo("versamento"), { force: true });
    verifica(`movimenti ${l}: versamenti`, (await visibili()) === 3, `${await visibili()}`);
    await p.check(SELETTORI.filtroOp("cagliari"), { force: true });
    verifica(`movimenti ${l}: versamenti di Cagliari`, (await visibili()) === 1, `${await visibili()}`);
    await p.check(SELETTORI.filtroTipo("tutti"), { force: true });
    verifica(`movimenti ${l}: tutto Cagliari`, (await visibili()) === 3, `${await visibili()}`);
    // Da tastiera: le frecce cambiano filtro.
    await p.focus(SELETTORI.filtroTipo("tutti"));
    await p.keyboard.press("ArrowRight");
    verifica(`movimenti ${l}: frecce`, await p.isChecked(SELETTORI.filtroTipo("versamento")));
  }

  // Tastiera: il primo Tab porta al link «Vai al contenuto», che diventa visibile.
  for (const pagina of ["it/index.html", "it/accesso.html", "it/cliente.html"].filter((x) => pagine.includes(x))) {
    await p.goto(url(pagina));
    await p.keyboard.press("Tab");
    const primo = await p.evaluate((sel) => {
      const a = document.activeElement;
      const r = a.getBoundingClientRect();
      return { giusto: a.matches(sel), visibile: r.width > 1 && r.height > 1 && r.top >= 0 && r.bottom <= innerHeight };
    }, SELETTORI.salta);
    verifica(`tastiera: salta al contenuto ${pagina}`, primo.giusto && primo.visibile, JSON.stringify(primo));
  }

  // Telefono, senza JavaScript: dalla panoramica si arriva a Movimenti, Documenti e Profilo
  // (subito, o dopo aver aperto un menu <details> dell'intestazione).
  const tel = await browser.newContext({ ...devices["iPhone 13"], javaScriptEnabled: false });
  const t = await tel.newPage();
  for (const destinazione of pagine.includes("it/index.html") ? ["movimenti.html", "documenti.html", "profilo.html", "avvisi.html", "operazioni.html"] : []) {
    await t.goto(url("it/index.html"));
    const sel = `a[href="${destinazione}"]`;
    const visibile = async () => (await t.$$eval(sel, (a) => a.some((x) => x.getClientRects().length > 0 && getComputedStyle(x).visibility !== "hidden"))) === true;
    let ok = await visibile();
    if (!ok) {
      const menu = await t.$("header details > summary, nav details > summary, body > details > summary");
      if (menu) {
        await menu.click();
        ok = await visibile();
      }
    }
    verifica(`telefono: si raggiunge ${destinazione}`, ok);
  }
  await tel.close();

  await browser.close();
  console.log(errori ? `\n${errori} problemi.` : `Tutto a posto: ${pagine.length} pagine, ${contesti.map((c) => c[0]).join(", ")}.`);
  process.exit(errori ? 1 : 0);
})();
