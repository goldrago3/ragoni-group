// Prova del sito che legge la vetrina dal gestionale (src/lib/vetrina.ts), senza un Supabase vero:
// un finto Supabase in HTTPS su localhost (certificato fatto al volo) risponde come PostgREST e
// come il bucket «foto», poi si fa il build e si guardano le pagine uscite.
//
// Controlla: l'immobile e il progetto pubblicati diventano pagine con i loro dati e il testo; le
// foto arrivano dal bucket e Astro ne fa le versioni ridotte; la chiave usata è quella pubblica
// (mai la segreta) e la richiesta chiede solo le schede pubblicate.
//
// Uso: npm run prova:vetrina
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:https";
import os from "node:os";
import path from "node:path";

const radice = process.cwd();
const tmp = await mkdtemp(path.join(os.tmpdir(), "prova-vetrina-"));
const chiave = path.join(tmp, "chiave.pem");
const certificato = path.join(tmp, "cert.pem");
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", chiave, "-out", certificato, "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });

const foto = await readFile(path.join(radice, "src/assets/immagini/cucina.jpg"));
const IMMOBILE = "1b9f6c9e-0000-4000-8000-000000000001";
const PROGETTO = "1b9f6c9e-0000-4000-8000-000000000002";
const FOTO = (n) => `1b9f6c9e-0000-4000-8000-00000000010${n}`;
const immobili = [
  {
    id: IMMOBILE, slug: "bilocale-prova-gestionale", pubblicato: true, titolo: "Bilocale dal gestionale", titolo_en: null,
    contratto: "vendita", stato: "disponibile", citta: "Cagliari", zona: "Stampace", indirizzo: null, tipo: "appartamento",
    mq: 58.5, locali: 2, bagni: 1, piano: null, classe_energetica: null, prezzo: 149000,
    sintesi: "Sintesi scritta nel gestionale.", sintesi_en: null, testo: "Testo **scritto** nel gestionale.", testo_en: null,
    pubblicato_il: "2026-12-20T10:00:00+00:00", creato_il: "2026-12-20T10:00:00+00:00", aggiornato_il: "2026-12-20T10:00:00+00:00",
    foto: [
      { percorso: `immobili/${IMMOBILE}/${FOTO(2)}.jpg`, alt: "Seconda foto", alt_en: null, posizione: 1 },
      { percorso: `immobili/${IMMOBILE}/${FOTO(1)}.jpg`, alt: "Cucina dal gestionale", alt_en: "Kitchen", posizione: 0 },
    ],
  },
];
const progetti = [
  {
    id: PROGETTO, slug: "progetto-prova-gestionale", pubblicato: true, titolo: "Frazionamento dal gestionale", titolo_en: null,
    citta: "Quartu", intervento: "frazionamento", mq: 110, durata_mesi: 5, anno: 2026, unita_prima: 1, unita_dopo: 2,
    sintesi: "Da uno a due, scritto nel gestionale.", sintesi_en: null, testo: null, testo_en: null,
    creato_il: "2026-12-20T10:00:00+00:00", aggiornato_il: "2026-12-20T10:00:00+00:00",
    foto: [
      { percorso: `progetti/${PROGETTO}/${FOTO(3)}.jpg`, alt: "", alt_en: null, posizione: 0, momento: "prima" },
      { percorso: `progetti/${PROGETTO}/${FOTO(4)}.jpg`, alt: "", alt_en: null, posizione: 1, momento: "dopo" },
    ],
  },
];

const richieste = [];
const server = createServer({ key: await readFile(chiave), cert: await readFile(certificato) }, (req, res) => {
  const url = new URL(req.url, "https://localhost");
  richieste.push({ percorso: url.pathname, query: url.searchParams.toString(), apikey: req.headers.apikey });
  if (url.pathname === "/rest/v1/immobili" || url.pathname === "/rest/v1/progetti") {
    const righe = url.pathname.endsWith("immobili") ? immobili : progetti;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(url.searchParams.get("pubblicato") === "eq.true" ? righe : []));
    return;
  }
  if (url.pathname.startsWith("/storage/v1/object/public/foto/")) {
    res.writeHead(200, { "content-type": "image/jpeg", "content-length": foto.length });
    res.end(foto);
    return;
  }
  res.writeHead(404).end();
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const porta = server.address().port;

let falliti = 0;
function verifica(nome, condizione, dettaglio = "") {
  console.log(`${condizione ? "  ok      " : "  FALLITA "} ${nome}${condizione ? "" : `  ${dettaglio}`}`);
  if (!condizione) falliti += 1;
}

const uscita = path.join(tmp, "dist");
const codice = await new Promise((ok) => {
  const build = spawn("npx", ["astro", "build", "--outDir", uscita], {
    cwd: radice,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      SUPABASE_URL: `https://localhost:${porta}`,
      SUPABASE_PUBLISHABLE_KEY: "chiave-pubblica-di-prova",
      SUPABASE_SECRET_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      NODE_EXTRA_CA_CERTS: certificato,
      NODE_OPTIONS: (process.env.NODE_OPTIONS ?? "").replace("--use-openssl-ca", ""),
    },
  });
  let log = "";
  build.stdout.on("data", (d) => (log += d));
  build.stderr.on("data", (d) => (log += d));
  build.on("close", (c) => {
    if (c !== 0) console.log(log.split("\n").slice(-30).join("\n"));
    ok(c);
  });
});
server.close();
verifica("il build finisce", codice === 0, `codice ${codice}`);

async function pagina(...parti) {
  for (const candidato of [path.join(uscita, "client", ...parti) + ".html", path.join(uscita, "client", ...parti, "index.html"), path.join(uscita, ...parti, "index.html")]) {
    try {
      return await readFile(candidato, "utf8");
    } catch {}
  }
  return "";
}

if (codice === 0) {
  const scheda = await pagina("immobili", "bilocale-prova-gestionale");
  verifica("pagina dell'immobile", scheda.includes("Bilocale dal gestionale"));
  verifica("testo in Markdown reso", scheda.includes("<strong>scritto</strong>"));
  verifica("foto nell'ordine giusto (la prima è la cucina)", scheda.indexOf("Cucina dal gestionale") > -1 && scheda.indexOf("Cucina dal gestionale") < scheda.indexOf("Seconda foto"));
  verifica("foto ridotte da Astro (/_astro/)", /src="\/_astro\/[^"]+\.webp"/.test(scheda), "nessuna immagine in /_astro/");
  const elenco = await pagina("in-vendita");
  verifica("l'immobile è nell'elenco", elenco.includes("/immobili/bilocale-prova-gestionale"));
  const progetto = await pagina("progetti", "progetto-prova-gestionale");
  verifica("pagina del progetto", progetto.includes("Frazionamento dal gestionale"));
  verifica("foto prima e dopo del progetto", (progetto.match(/src="\/_astro\/[^"]+\.webp"/g) ?? []).length >= 2);
  const inglese = await pagina("en", "properties", "bilocale-prova-gestionale");
  verifica("pagina inglese dell'immobile", inglese.includes("Bilocale dal gestionale"));
}
const rest = richieste.filter((r) => r.percorso.startsWith("/rest/"));
verifica("chieste solo le schede pubblicate", rest.length === 2 && rest.every((r) => r.query.includes("pubblicato=eq.true")));
verifica("usata la chiave pubblica", rest.every((r) => r.apikey === "chiave-pubblica-di-prova"));

await rm(tmp, { recursive: true, force: true });
console.log(falliti === 0 ? "\nTutto a posto." : `\n${falliti} controlli falliti.`);
process.exit(falliti === 0 ? 0 : 1);
