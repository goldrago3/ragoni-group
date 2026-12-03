// Prova dell'endpoint dei moduli, dall'invio al salvataggio.
// Serve il sito acceso in locale (`npm run dev`) e SENZA variabili di Supabase:
// le richieste finiscono in .dati/, che questo script svuota all'inizio.
//
// Uso: npm run prova:moduli            (http://127.0.0.1:4321)
//      npm run prova:moduli -- http://localhost:4321
import { readFile, rm } from "node:fs/promises";
import path from "node:path";

const base = process.argv[2] ?? "http://127.0.0.1:4321";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
  console.error("Questa prova gira solo in locale.");
  process.exit(1);
}

const cartella = path.join(process.cwd(), ".dati");
await rm(cartella, { recursive: true, force: true });

let falliti = 0;
function verifica(nome, condizione, dettaglio = "") {
  console.log(`${condizione ? "  ok      " : "  FALLITA "} ${nome}${condizione ? "" : `  ${dettaglio}`}`);
  if (!condizione) falliti += 1;
}

async function invia(dati) {
  const risposta = await fetch(`${base}/api/richiesta`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", origin: base },
    body: JSON.stringify(dati),
  });
  return { stato: risposta.status, corpo: await risposta.json().catch(() => ({})) };
}

async function righe(nome) {
  try {
    return (await readFile(path.join(cartella, nome), "utf8")).split("\n").filter(Boolean).map((riga) => JSON.parse(riga));
  } catch {
    return [];
  }
}

console.log(`Prova dei moduli su ${base}`);

let r = await invia({ tipo: "richiamata", lingua: "it", nome: "Prova Uno", telefono: "+39 070 000000", pagina: "/" });
verifica("richiamata valida", r.stato === 200 && r.corpo.ok === true, JSON.stringify(r));

r = await invia({ tipo: "richiamata", nome: "Prova", telefono: "" });
verifica("richiamata senza telefono: errore sul campo", r.stato === 422 && r.corpo.campi?.telefono === "telefono", JSON.stringify(r));

r = await invia({ tipo: "richiamata", nome: "", telefono: "12" });
verifica("richiamata vuota: due errori", r.stato === 422 && r.corpo.campi?.nome === "nome" && r.corpo.campi?.telefono === "telefono", JSON.stringify(r));

r = await invia({ tipo: "contatto", nome: "Prova Due", messaggio: "Buongiorno", email: "", telefono: "" });
verifica("contatto senza recapito: errore «recapito»", r.stato === 422 && r.corpo.campi?.email === "recapito", JSON.stringify(r));

r = await invia({ tipo: "contatto", lingua: "en", nome: "Prova Due", email: "Prova@Esempio.IT", messaggio: "Buongiorno", interesse: "aste", immobile: "esempio-bilocale-cagliari" });
verifica("contatto valido con email", r.stato === 200 && r.corpo.ok === true, JSON.stringify(r));

r = await invia({ tipo: "vendita", nome: "Prova Tre", telefono: "3330000000", indirizzo: "Via di prova 1, Cagliari", stato_immobile: "abitabile", mq: "abc" });
verifica("vendita con metri quadri non validi", r.stato === 422 && r.corpo.campi?.mq === "mq", JSON.stringify(r));

r = await invia({ tipo: "vendita", nome: "Prova Tre", telefono: "3330000000", indirizzo: "Via di prova 1, Cagliari", stato_immobile: "abitabile", mq: "85,5", ts: String(Date.now()) });
verifica("vendita valida (85,5 m², inviata troppo in fretta)", r.stato === 200 && r.corpo.ok === true, JSON.stringify(r));

r = await invia({ tipo: "lista", email: "lista@esempio.it", cerco: "affitto" });
verifica("lista senza consenso", r.stato === 422 && r.corpo.campi?.consenso === "consenso", JSON.stringify(r));

r = await invia({ tipo: "lista", email: "Lista@Esempio.it", cerco: "affitto", consenso: "si" });
verifica("lista valida", r.stato === 200 && r.corpo.ok === true, JSON.stringify(r));

r = await invia({ tipo: "richiamata", nome: "Robot", telefono: "070000000", sito_web: "http://spam.example" });
verifica("campo-trappola compilato: risponde ok", r.stato === 200 && r.corpo.ok === true, JSON.stringify(r));

r = await invia({ tipo: "altro", nome: "Prova" });
verifica("tipo sconosciuto", r.stato === 400, JSON.stringify(r));

// Modulo inviato senza JavaScript: il server porta alla pagina «Grazie».
const senzaJs = await fetch(`${base}/api/richiesta`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", origin: base },
  body: new URLSearchParams({ tipo: "richiamata", lingua: "en", nome: "Prova Quattro", telefono: "070 111111" }),
  redirect: "manual",
});
verifica("senza JavaScript: 303 verso /en/thank-you", senzaJs.status === 303 && senzaJs.headers.get("location") === "/en/thank-you", `${senzaJs.status} ${senzaJs.headers.get("location")}`);

const richieste = await righe("richieste.jsonl");
const iscritti = await righe("iscritti.jsonl");
verifica("salvate 4 richieste", richieste.length === 4, `trovate ${richieste.length}`);
verifica("il robot non è stato salvato", !richieste.some((riga) => riga.nome === "Robot"));
verifica("email in minuscolo", richieste.some((riga) => riga.email === "prova@esempio.it") && iscritti[0]?.email === "lista@esempio.it");
verifica("metri quadri come numero", richieste.some((riga) => riga.mq === 85.5));
verifica("l'invio troppo veloce è segnato come sospetto", richieste.find((riga) => riga.tipo === "vendita")?.sospetta === true);
verifica("lingua e immobile salvati", richieste.some((riga) => riga.lingua === "en" && riga.immobile_slug === "esempio-bilocale-cagliari"));
verifica("l'indirizzo IP non è salvato in chiaro", richieste.every((riga) => /^[0-9a-f]{32}$/.test(riga.ip_impronta ?? "")));
verifica("salvato 1 iscritto", iscritti.length === 1, `trovati ${iscritti.length}`);

// Limite: 5 invii in 10 minuti dalla stessa impronta. Ne sono già passati 5.
r = await invia({ tipo: "richiamata", nome: "Prova Sei", telefono: "070 222222" });
verifica("sesto invio: troppe richieste", r.stato === 429 && r.corpo.errore === "troppe", JSON.stringify(r));

await rm(cartella, { recursive: true, force: true });
console.log(falliti === 0 ? "\nTutto a posto." : `\n${falliti} prove fallite.`);
process.exit(falliti === 0 ? 0 : 1);
