// Schermate di ogni pagina del prototipo, desktop (1440 px) e iPhone 13, in design/area-investitori/schermate/.
// Uso, dalla radice del repository:  node design/area-investitori/sorgente/schermate.cjs
// PNG a tavolozza ridotta: il prototipo è in bianco, nero e grigi, e le fotografie restano leggibili.
//
// Opzioni, per lavorare su poche pagine:
//   --solo index,movimenti   solo i file il cui nome comincia così (in tutte e due le lingue)
//   --uscita /percorso       un'altra cartella al posto di schermate/
//   --piega                  solo la prima schermata (senza scorrere), non la pagina intera
//   --scuro                  anche in tema scuro (file con -scuro nel nome), se il foglio di stile lo prevede

const { chromium, devices } = require("playwright");
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const RADICE = path.join(__dirname, "..");
const opzione = (nome) => process.argv.slice(2).join(" ").match(new RegExp(`--${nome}[= ]([^ ]+)`))?.[1];
const bandiera = (nome) => process.argv.includes(`--${nome}`);
const SOLO = opzione("solo")?.split(",").filter(Boolean);
const USCITA = path.resolve(opzione("uscita") ?? path.join(RADICE, "schermate"));
const PIEGA = bandiera("piega");
const SCURO = bandiera("scuro") && /prefers-color-scheme:\s*dark/.test(fs.readFileSync(path.join(RADICE, "stile.css"), "utf8"));
fs.mkdirSync(USCITA, { recursive: true });

const pagine = ["index.html", ...["it", "en"].flatMap((l) => fs.readdirSync(path.join(RADICE, l)).filter((f) => f.endsWith(".html")).map((f) => `${l}/${f}`))].filter(
  (p) => !SOLO || SOLO.some((s) => path.basename(p).startsWith(s)),
);

(async () => {
  const browser = await chromium.launch();
  const contesti = [
    ["desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
    ["iphone", { ...devices["iPhone 13"] }],
  ];
  if (SCURO) contesti.push(["desktop-scuro", { ...contesti[0][1], colorScheme: "dark" }], ["iphone-scuro", { ...contesti[1][1], colorScheme: "dark" }]);
  for (const [nome, opzioni] of contesti) {
    const ctx = await browser.newContext(opzioni);
    const p = await ctx.newPage();
    for (const pagina of pagine) {
      await p.goto("file://" + path.join(RADICE, pagina));
      await p.evaluate(() => document.fonts.ready);
      // Pagina intera: la finestra si allunga quanto la pagina, così ciò che è fisso (barra delle schede, barra laterale)
      // finisce dove lo vede chi scorre, e non a metà dell'immagine.
      const finestra = p.viewportSize();
      if (!PIEGA) {
        const alta = await p.evaluate(() => Math.ceil(document.documentElement.scrollHeight));
        if (alta > finestra.height) await p.setViewportSize({ width: finestra.width, height: alta });
      }
      const grezza = await p.screenshot({ fullPage: !PIEGA, animations: "disabled" });
      await p.setViewportSize(finestra);
      const file = `${pagina.replace("/", "-").replace(".html", "")}-${nome}${PIEGA ? "-piega" : ""}.png`;
      await sharp(grezza).png({ palette: true, colours: 128, compressionLevel: 9 }).toFile(path.join(USCITA, file));
    }
    await ctx.close();
  }
  await browser.close();
  console.log(`Schermate: ${pagine.length * contesti.length} in ${path.relative(process.cwd(), USCITA) || "."}`);
})();
