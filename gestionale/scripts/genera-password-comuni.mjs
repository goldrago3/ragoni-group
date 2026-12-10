// Genera src/server/auth/password-comuni.ts: le password più usate che rispettano la regola dei
// 12 caratteri, dalla più frequente, per rifiutarle come password nuove (ASVS V6.2.4, V6.2.12).
//
// L'elenco di partenza è un dato pubblico, da scaricare a parte (il file non entra nel
// repository: 8,5 MB). Uso, nella cartella gestionale:
//
//   curl --fail --create-dirs -o /tmp/elenco/xato-net-10-million-passwords-1000000.txt \
//     https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt
//   node scripts/genera-password-comuni.mjs /tmp/elenco/xato-net-10-million-passwords-1000000.txt
//
// Lo script scrive nel modulo lo SHA-256 del file letto: se è diverso da quello di prima, l'elenco
// di SecLists è cambiato e conviene guardare le differenze prima di salvarle.
//
// Dal file si tengono, nell'ordine in cui sono (dalla più usata), le righe con almeno 12
// caratteri e al massimo 72 byte (le altre il gestionale le rifiuta già per la lunghezza), in
// minuscolo e senza doppioni, fino a QUANTE. Il file letto è trattato solo come testo: niente
// viene eseguito.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const QUANTE = 10_000;
const MINIMO_CARATTERI = 12;
const MASSIMO_BYTE = 72;
const FONTE =
  "https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt";
const DESTINAZIONE = path.join(import.meta.dirname, "..", "src", "server", "auth", "password-comuni.ts");
// La licenza di SecLists (il file LICENSE del repository), da riportare intera con i dati.
const LICENZA = `MIT License

Copyright (c) 2018 Daniel Miessler

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

const file = process.argv[2];
if (!file) {
  console.error("Uso: node scripts/genera-password-comuni.mjs <percorso dell'elenco scaricato>");
  process.exit(1);
}

const contenuto = readFileSync(file);
const impronta = createHash("sha256").update(contenuto).digest("hex");
const scelte = [];
const viste = new Set();
for (const riga of contenuto.toString("utf8").split("\n")) {
  const password = riga.replace(/\r$/, "").toLowerCase();
  // Caratteri di controllo: righe rovinate, e nel modulo generato non devono comparire.
  if (/\p{Cc}/u.test(password)) continue;
  // Caratteri contati come in controllaPassword: un'emoji è uno, non due.
  if (Array.from(password).length < MINIMO_CARATTERI || Buffer.byteLength(password, "utf8") > MASSIMO_BYTE) continue;
  if (viste.has(password)) continue;
  viste.add(password);
  scelte.push(password);
  if (scelte.length === QUANTE) break;
}
if (scelte.length < QUANTE) {
  console.error(`Nell'elenco ci sono solo ${scelte.length} password adatte: ne servono ${QUANTE}.`);
  process.exit(1);
}

// In un template literal solo tre cose vanno protette: la barra rovescia, l'apice inverso e «${».
const protetta = (password) => password.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");
const oggi = new Date().toISOString().slice(0, 10);

const modulo = `// GENERATO da scripts/genera-password-comuni.mjs il ${oggi}: non modificare a mano.
//
// Le ${QUANTE.toLocaleString("it-IT")} password più usate con almeno ${MINIMO_CARATTERI} caratteri (e al massimo ${MASSIMO_BYTE} byte),
// in minuscolo, dalla più frequente. Il gestionale non le accetta come password nuove
// (controllaPassword in password.ts; ASVS V6.2.4 e V6.2.12).
//
// Fonte: SecLists, Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt
//   ${FONTE}
//   (il milione di password più frequenti dei dieci milioni pubblicati da Mark Burnett nel 2015),
//   SHA-256 del file usato: ${impronta}.
// Licenza: MIT, Copyright (c) 2018 Daniel Miessler (https://github.com/danielmiessler/SecLists),
// riportata qui sotto come chiede.
// Come si rigenera: le istruzioni in testa a scripts/genera-password-comuni.mjs.
//
${LICENZA.split("\n").map((riga) => (riga ? `//   ${riga}` : "//")).join("\n")}

/** Una password per riga. */
export const PASSWORD_COMUNI = \`
${scelte.map(protetta).join("\n")}
\`;

let insieme: Set<string> | undefined;

/** true se la password, senza distinguere maiuscole e minuscole, è nell'elenco. */
export function passwordComune(password: string): boolean {
  // Il Set si costruisce una volta sola, al primo controllo.
  insieme ??= new Set(PASSWORD_COMUNI.split("\\n").filter(Boolean));
  return insieme.has(password.toLowerCase());
}
`;

writeFileSync(DESTINAZIONE, modulo, "utf8");
console.log(`Scritte ${scelte.length} password in ${path.relative(process.cwd(), DESTINAZIONE)} (file d'origine: SHA-256 ${impronta}).`);
