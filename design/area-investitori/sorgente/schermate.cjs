// Schermate di ogni pagina del prototipo, desktop (1440 px) e iPhone 13, in design/area-investitori/schermate/.
// Uso, dalla radice del repository:  node design/area-investitori/sorgente/schermate.cjs
// PNG a tavolozza ridotta: il prototipo è in bianco, nero e grigi, e le fotografie restano leggibili.

const { chromium, devices } = require("playwright");
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const RADICE = path.join(__dirname, "..");
const USCITA = path.join(RADICE, "schermate");
fs.mkdirSync(USCITA, { recursive: true });

const pagine = ["index.html", ...["it", "en"].flatMap((l) => fs.readdirSync(path.join(RADICE, l)).filter((f) => f.endsWith(".html")).map((f) => `${l}/${f}`))];

(async () => {
  const browser = await chromium.launch();
  for (const [nome, opzioni] of [
    ["desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
    ["iphone", { ...devices["iPhone 13"] }],
  ]) {
    const ctx = await browser.newContext(opzioni);
    const p = await ctx.newPage();
    for (const pagina of pagine) {
      await p.goto("file://" + path.join(RADICE, pagina));
      await p.evaluate(() => document.fonts.ready);
      const grezza = await p.screenshot({ fullPage: true, animations: "disabled" });
      const file = `${pagina.replace("/", "-").replace(".html", "")}-${nome}.png`;
      await sharp(grezza).png({ palette: true, colours: 128, compressionLevel: 9 }).toFile(path.join(USCITA, file));
    }
    await ctx.close();
  }
  await browser.close();
  console.log(`Schermate: ${pagine.length * 2} in ${path.relative(process.cwd(), USCITA)}`);
})();
