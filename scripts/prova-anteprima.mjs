// Prova dei moduli sulle anteprime di Vercel senza database, sulla funzione costruita per Vercel.
// Su un'anteprima (*.vercel.app) il modulo risponde come quello vero, non salva niente e lo dice.
// Su un dominio vero, o in produzione, una richiesta che non si può salvare resta un errore.
//
// Uso: VERCEL_ENV=preview npm run build && npm run prova:anteprima
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ingresso = path.join(process.cwd(), ".vercel/output/functions/_render.func/.vercel/output/server/entry.mjs");
if (!existsSync(ingresso)) {
  console.error("Manca la build: prima `npm run build`.");
  process.exit(1);
}

// La prova riguarda il sito senza database: le variabili di Supabase, se ci sono, si tolgono.
for (const nome of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ARCHIVIO_LOCALE"]) {
  delete process.env[nome];
}
process.env.VERCEL_ENV = "preview";

const gestore = (await import(pathToFileURL(ingresso).href)).default;
// Gli errori attesi finiscono nel registro del server: qui farebbero solo rumore.
console.error = () => {};

let falliti = 0;
function verifica(nome, condizione, dettaglio = "") {
  console.log(`${condizione ? "  ok      " : "  FALLITA "} ${nome}${condizione ? "" : `  ${dettaglio}`}`);
  if (!condizione) falliti += 1;
}

async function invia(host, dati, { intestazioni = {}, senzaJavaScript = false, senzaIndirizzo = false } = {}) {
  const headers = {
    "content-type": senzaJavaScript ? "application/x-www-form-urlencoded" : "application/json",
    accept: senzaJavaScript ? "text/html" : "application/json",
    host,
    ...(senzaIndirizzo ? {} : { "x-forwarded-for": "203.0.113.7" }),
    ...intestazioni,
  };
  const body = senzaJavaScript ? new URLSearchParams(dati).toString() : JSON.stringify(dati);
  const risposta = await gestore.fetch(new Request(`https://${host}/api/richiesta`, { method: "POST", headers, body }));
  const testo = await risposta.text();
  let corpo = {};
  try {
    corpo = JSON.parse(testo);
  } catch {
    // risposta in HTML
  }
  return { stato: risposta.status, corpo, testo };
}

const ANTEPRIMA = "ragoni-group-git-ramo-squadra.vercel.app";
const DOMINIO = "ragonigroup.com";
const buona = { tipo: "richiamata", lingua: "it", nome: "Prova Uno", telefono: "+39 070 000000", pagina: "/" };

console.log("Prova dei moduli sulle anteprime senza database");

let r = await invia(ANTEPRIMA, buona);
verifica("anteprima, richiesta valida: ok con la nota", r.stato === 200 && r.corpo.ok === true && r.corpo.prova === true && /non è stata salvata/.test(r.corpo.nota ?? ""), JSON.stringify(r));

r = await invia(ANTEPRIMA, { ...buona, lingua: "en" });
verifica("anteprima, in inglese: nota in inglese", r.stato === 200 && /was not saved/.test(r.corpo.nota ?? ""), JSON.stringify(r));

r = await invia(ANTEPRIMA, { tipo: "richiamata", nome: "Prova", telefono: "" });
verifica("anteprima, senza telefono: errore sul campo", r.stato === 422 && r.corpo.campi?.telefono === "telefono", JSON.stringify(r));

r = await invia(ANTEPRIMA, { tipo: "lista", lingua: "it", email: "prova@esempio.it", cerco: "vendita", consenso: "on" });
verifica("anteprima, iscrizione alla lista: ok con la nota", r.stato === 200 && r.corpo.prova === true, JSON.stringify(r));

r = await invia(ANTEPRIMA, buona, { senzaJavaScript: true });
verifica("anteprima, senza JavaScript: pagina con la nota", r.stato === 200 && /Anteprima: il modulo funziona/.test(r.testo), JSON.stringify(r));

r = await invia(ANTEPRIMA, buona, { senzaIndirizzo: true });
verifica("anteprima, richiesta senza indirizzo di rete: risponde lo stesso", r.stato === 200 && r.corpo.prova === true, JSON.stringify(r));

r = await invia(DOMINIO, buona);
verifica("anteprima aperta da un dominio vero: errore, niente finta", r.stato === 503 && r.corpo.errore === "non_configurato", JSON.stringify(r));

r = await invia(ANTEPRIMA, buona, { intestazioni: { "x-forwarded-host": DOMINIO } });
verifica("anteprima inoltrata da un dominio vero: errore", r.stato === 503, JSON.stringify(r));

r = await invia("finto-vercel.app", buona);
verifica("indirizzo che somiglia a vercel.app: errore", r.stato === 503, JSON.stringify(r));

r = await invia("vercel.app.esempio.it", buona);
verifica("vercel.app in mezzo all'indirizzo: errore", r.stato === 503, JSON.stringify(r));

r = await invia(DOMINIO, buona, { senzaIndirizzo: true });
verifica("dominio vero, senza indirizzo di rete: errore pulito, non un 500", r.stato === 503, JSON.stringify(r));

process.env.VERCEL_ENV = "production";
r = await invia("ragoni-group.vercel.app", buona);
verifica("produzione su vercel.app: errore", r.stato === 503 && r.corpo.errore === "non_configurato", JSON.stringify(r));

r = await invia(DOMINIO, buona);
verifica("produzione sul dominio: errore", r.stato === 503 && r.corpo.errore === "non_configurato", JSON.stringify(r));

delete process.env.VERCEL_ENV;
r = await invia(ANTEPRIMA, buona);
verifica("senza VERCEL_ENV: errore", r.stato === 503, JSON.stringify(r));

console.log(falliti === 0 ? "\nTutto a posto." : `\n${falliti} prove fallite.`);
process.exit(falliti === 0 ? 0 : 1);
