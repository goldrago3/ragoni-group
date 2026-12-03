// Costruisce una copia del sito che si apre con un doppio clic, senza server: cartella copia-locale/.
//
//   npm run copia                        stato reale del sito (senza esempi)
//   npm run copia -- --esempi            con immobili, progetti e articoli di esempio
//   npm run copia -- --in=cartella       scrive in un'altra cartella
//
// Nella copia i collegamenti sono relativi, i moduli mostrano la conferma senza inviare
// nulla e in basso a sinistra c'è «Aa» per provare i caratteri dei titoli.
// Non è il sito da pubblicare: per quello c'è `npm run build`.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const radice = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argomenti = process.argv.slice(2);
const conEsempi = argomenti.includes("--esempi");
const destinazione = resolve(radice, argomenti.find((a) => a.startsWith("--in="))?.slice(5) ?? (conEsempi ? "copia-locale-esempi" : "copia-locale"));
const costruito = join(radice, ".vercel", "output", "static");

const build = spawnSync("npx", ["astro", "build"], {
  cwd: radice,
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...process.env,
    PUBLIC_COPIA_LOCALE: "1",
    PUBLIC_PROVA_CARATTERI: "1",
    PUBLIC_MOSTRA_ESEMPI: conEsempi ? "1" : "",
  },
});
if (build.status !== 0) {
  console.error("Il build non è riuscito.");
  process.exit(1);
}

rmSync(destinazione, { recursive: true, force: true });
cpSync(costruito, destinazione, { recursive: true });
for (const inutile of ["robots.txt", "sitemap-index.xml", "sitemap-0.xml"]) {
  rmSync(join(destinazione, inutile), { force: true });
}
// Questo build non deve restare al posto di quello vero.
rmSync(join(radice, ".vercel", "output"), { recursive: true, force: true });
rmSync(join(radice, "dist"), { recursive: true, force: true });

function elenca(cartella) {
  return readdirSync(cartella).flatMap((nome) => {
    const percorso = join(cartella, nome);
    return statSync(percorso).isDirectory() ? elenca(percorso) : [percorso];
  });
}

/** `/aste#x` → `../aste/index.html#x`, `/_astro/a.css` → `../_astro/a.css`. */
function relativo(indirizzo, prefisso) {
  const taglio = indirizzo.search(/[?#]/);
  const percorso = taglio === -1 ? indirizzo : indirizzo.slice(0, taglio);
  const coda = taglio === -1 ? "" : indirizzo.slice(taglio);
  if (percorso === "/api/richiesta") return indirizzo;
  const pulito = percorso.replace(/^\/+/, "").replace(/\/$/, "");
  if (pulito === "") return `${prefisso}index.html${coda}`;
  const ultimo = pulito.split("/").pop() ?? "";
  return ultimo.includes(".") ? `${prefisso}${pulito}${coda}` : `${prefisso}${pulito}/index.html${coda}`;
}

let pagine = 0;
for (const file of elenca(destinazione)) {
  if (file.endsWith(".css")) {
    // I fogli di stile stanno in _astro, accanto ai caratteri che richiamano.
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("url(/_astro/", "url("));
    continue;
  }
  if (!file.endsWith(".html")) continue;
  const livelli = relative(destinazione, dirname(file)).split(/[\\/]/).filter(Boolean).length;
  const prefisso = livelli === 0 ? "./" : "../".repeat(livelli);
  const html = readFileSync(file, "utf8")
    .replace(/\b(href|src|action|poster)="(\/[^"/][^"]*|\/)"/g, (_, attributo, indirizzo) => `${attributo}="${relativo(indirizzo, prefisso)}"`)
    .replace(/\bsrcset="([^"]+)"/g, (_, elenco) => {
      const voci = elenco.split(",").map((voce) => {
        const [indirizzo, ...resto] = voce.trim().split(/\s+/);
        return [indirizzo.startsWith("/") ? relativo(indirizzo, prefisso) : indirizzo, ...resto].join(" ");
      });
      return `srcset="${voci.join(", ")}"`;
    });
  writeFileSync(file, html);
  pagine += 1;
}

if (!existsSync(join(destinazione, "index.html"))) {
  console.error("Manca index.html nella copia: qualcosa è andato storto.");
  process.exit(1);
}
console.log(`Copia pronta: ${pagine} pagine in ${relative(radice, destinazione) || "."}${conEsempi ? " (con gli esempi)" : ""}.`);
console.log("Si apre con un doppio clic su index.html.");
