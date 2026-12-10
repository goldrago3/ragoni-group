# Sicurezza del gestionale

Riferimento: **OWASP ASVS 5.0.0, livello 2** (comprende il livello 1): 253 requisiti.
Situazione al **10 dicembre 2026**, ramo `gestionale-v1`.
Revisione indipendente dello stesso giorno, fatta sul codice: otto requisiti e tre righe del brief
scendono da Fatto a Parziale; lacune nuove C23–C30 e K10–K11 nel §5.

Come leggere questo documento:

- I percorsi senza cartella iniziale sono dentro `gestionale/`. Le migrazioni stanno in
  `supabase/migrations/` alla radice del repository: «0004» vuol dire `supabase/migrations/0004_*.sql`.
- «DA_FARE n» è il punto n di `docs/DA_FARE_LUCA.md`; «D-0xx» è una scelta in `docs/DECISIONI.md`;
  «MODELLO_DATI» è `docs/MODELLO_DATI.md`.
- «C1», «K1» rimandano alle lacune del §5 (C nel codice, K nella configurazione).
- Stati:
  - **Fatto**: c'è, con un riferimento preciso che ho aperto e controllato; se c'è una prova la cito.
  - **Parziale**: c'è una parte; scrivo cosa manca.
  - **Da fare**: non c'è.
  - **Configurazione**: dipende da un'impostazione di Supabase o Vercel. Cito il punto di DA_FARE_LUCA
    o scrivo «manca in DA_FARE». Con «piattaforma» indico un comportamento del servizio che non si
    imposta: va solo controllato, come nel §7.
  - **Non applicabile**: la funzione non esiste nel gestionale; scrivo il motivo.

## 1. In breve

- Il gestionale è un'app Next.js 16 su Vercel (funzioni in `fra1`, Francoforte) con Supabase: Auth, Postgres, Storage. Il browser non parla mai con il database: tutto passa dal server.
- Si entra solo su invito, con email e password. Amministratori e soci devono usare anche un codice TOTP, e il database stesso nega loro i dati senza la seconda verifica (`aal2`). Per gli altri ruoli, che possono attivarla, il server decide se chiedere il codice con un dato del cookie che non è verificato: chi ha la password può saltarlo (C23).
- A ogni richiesta il server prende nel database il ruolo della persona: le policy RLS valgono sempre. Ogni tabella ha la RLS; una prova automatica controlla tutte le tabelle per 15 identità.
- Le pagine hanno una CSP con nonce, HSTS e `frame-ancestors 'none'`. I cookie di sessione sono HttpOnly, Secure e SameSite=Lax. Le modifiche che arrivano da un'altra origine sono rifiutate.
- Accesso: blocco dopo 5 errori in 15 minuti per email e dopo 30 tentativi per IP, con messaggi uguali per ogni errore. Blocco e limiti valgono solo nel modulo del gestionale: chi chiama Supabase Auth direttamente con la chiave pubblicabile trova solo i limiti di Supabase (K10, K11). Le pagine del recupero e dell'invito cambiano la password con qualunque sessione, senza quella attuale (C24).
- Codici fiscali, IBAN e dati dei documenti d'identità sono cifrati con AES-256-GCM.
- Il registro attività è in sola aggiunta, anche per il proprietario delle tabelle, con una catena di impronte SHA-256. Il proprietario può però spegnere il trigger e ricalcolare la catena, che non ha chiave (C27).
- I file stanno in un bucket privato, con link firmati da 1 a 10 minuti per aprirli ma di 2 ore per caricarli (C26), e tipo e dimensione controllati. Claude entra con token personali (MCP) che hanno i permessi della persona.
- ASVS: su 253 requisiti, **98 Fatto, 51 Parziale, 6 Da fare, 22 Configurazione, 76 Non applicabile** (dopo la revisione; prima 106 Fatto e 43 Parziale). Nessuna lacuna di gravità alta confermata; C23 lo diventerebbe se il controllo del §7, punto 16, fallisse.
- Le lacune più importanti (gravità media): `registra_evento` aperta a ogni utente, accesso diretto al database con la Data API di Supabase, TLS verso il database senza verifica se manca `DATABASE_CA_CERT`, sessioni che non scadono, MFA facoltativa per collaboratori, investitori e clienti, rotazione della chiave non completabile, password violate non controllate; dalla revisione, MFA degli altri ruoli decisa con dati del cookie non verificati (C23) e password cambiabile senza quella attuale (C24).
- Fuori perimetro: il sito pubblico (Astro, `src/` alla radice), salvo il database condiviso; la configurazione delle piattaforme (Supabase, Vercel, GitHub), che sta in DA_FARE_LUCA ed è qui solo citata.
- In costruzione, valutati per ciò che garantiscono le fondamenta: operazioni, cassa, rubrica, sopralluogo, pagine dell'area investitori, cruscotto, renovation, pagine documenti e fatture, area cliente, importazione, gestione del sito.

## 2. I requisiti del brief

| Requisito | Stato | Come e dove |
|---|---|---|
| CSP rigorosa con nonce | Fatto | `src/proxy.ts`: CSP nuova a ogni richiesta con nonce, `'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-src 'none'`, `upgrade-insecure-requests`. `'unsafe-eval'` e `'unsafe-inline'` solo in sviluppo. Nessuno `style={{…}}` fuori da `/kit`. La prova nel browser (`e2e/giro.ts`) gira con la CSP di sviluppo (C15); nonce da `randomUUID` (C11). Nessun `report-to`: le violazioni in produzione non si vedono (C30). |
| HSTS | Fatto | `next.config.ts`, per `/:path*`: `max-age=63072000; includeSubDomains; preload`. Iscrizione alla lista dei browser: DA_FARE 19. |
| frame-ancestors none | Fatto | `frame-ancestors 'none'` nella CSP (`src/proxy.ts`) e `X-Frame-Options: DENY` (`next.config.ts`). I file statici hanno solo il secondo (V3.4.6, C12). |
| Cookie sicuri e HttpOnly | Fatto | `OPZIONI_COOKIE` in `src/server/auth/supabase.ts` e riscrittura in `src/proxy.ts`: `httpOnly: true`, `secure` in produzione, `sameSite: "lax"`, `path: "/"`. Manca il prefisso `__Host-` (C10). |
| Protezione CSRF | Fatto | `src/proxy.ts` risponde 403 a ogni metodo diverso da GET, HEAD, OPTIONS con `Origin` assente o diverso (tranne `/api/mcp`, che usa un token Bearer). Cookie `SameSite=Lax`; uscita solo in POST (D-026). Nessuna prova automatica (C15). |
| Limiti di frequenza su accesso e API | Parziale | Accesso: 5 errori in 15 minuti per email, 30 tentativi per IP con `consuma_frequenza` (`src/server/auth/accesso.ts`, 0004). Recupero: 3 per email, 10 per IP. `/api/mcp`: 120 richieste al minuto per token valido, poi 429 (`mcp/`, prova `mcp/strumenti.test.ts`). Mancano limiti per i token MCP ben formati ma non validi (401 senza limite, una query ciascuno), per `/api/salute` e per le altre funzioni (C13); Supabase Auth chiamato direttamente ha solo i limiti di Supabase (K10, K11). |
| Messaggi d'errore uniformi | Fatto | `MESSAGGI` in `accesso.ts` (stesso messaggio per email sconosciuta e password sbagliata; prova `e2e/accesso.spec.ts`); errori del database tradotti in messaggi generici (`src/server/db/errori.ts`); pagine d'errore con solo un codice (`src/lib/errore-pagina.ts`); MCP: stesso 401 per token assente, sbagliato, scaduto o revocato. |
| Validazione con Zod lato server | Fatto | `leggiModulo` e `campiDa` (`src/server/moduli/azioni.ts`), campi comuni in `src/lib/moduli.ts` (prova `moduli.test.ts`), schemi dei moduli (es. `src/app/(interno)/cantieri/_lib/schemi.ts`), variabili d'ambiente in `src/server/ambiente.ts`. |
| Solo su invito, nessuna registrazione pubblica | Fatto | Nessuna pagina di registrazione. `accettaInvito` (`accesso.ts`) crea il profilo solo se c'è un invito valido per l'email della sessione (tabella `inviti`, 0004, scadenza 7 giorni). Senza profilo attivo non si vede niente (`ruolo_attivo()`). In Supabase la registrazione va spenta: DA_FARE 4. La pagina della password non controlla che la sessione venga dal link d'invito: con la registrazione accesa e senza conferma dell'email basterebbe registrarsi con l'email invitata (C24). |
| MFA TOTP obbligatoria per amministratori e soci, anche nelle policy (aal2) | Fatto | `ruolo_attivo()` ed `e_admin()` (0004) danno il ruolo ad amministratori e soci solo con `aal2`. `richiediUtente` (`src/server/contesto.ts`) manda a `/accesso/mfa` o `/accesso/verifica`. Prove: `admin_aal1` e `socio_aal1` in `test/db/permessi.test.ts`, `test/db/regole.test.ts`, `e2e/accesso.spec.ts`. TOTP attivo in Supabase: DA_FARE 4. Per collaboratori, investitori e clienti che l'hanno attivata il codice si salta (C23). |
| Sessioni lato server con @supabase/ssr | Fatto | `createServerClient` in `src/server/auth/supabase.ts` e `src/proxy.ts` (rinnovo a ogni richiesta, firma controllata con `getClaims()`). Token solo in cookie HttpOnly; il browser non usa Supabase. Durata senza limiti: C4, K2. Il cookie porta anche i dati dell'utente (fattori MFA compresi), che non sono firmati: oggi il server li usa per decidere se chiedere il codice (C23). |
| Blocco dopo tentativi falliti | Parziale | `accesso.ts`: dopo 5 errori in 15 minuti l'email è bloccata (evento `blocco_accesso`); password e codice contati a parte; limite per IP. Mancano: prova automatica e conteggio per email atomico (C15); un blocco per chi chiama Supabase Auth direttamente, che trova solo i limiti di Supabase (K10, K11). Gli errori di Supabase (429, 5xx) contano come password sbagliate e possono bloccare persone innocenti (C25). |
| Uscita da tutti i dispositivi | Parziale | `esciOvunque` (`signOut` globale in `supabase.ts`), pulsante nella pagina Sicurezza, prova `e2e/accesso.spec.ts`. Manca per investitori e clienti (area in costruzione); il token d'accesso già emesso resta valido fino alla scadenza (C8); i token MCP della persona restano validi (C28). |
| Ruoli e RLS su ogni tabella, controlli lato server, prova per tabella e ruolo | Fatto | RLS e grant uno per uno (0004 e seguenti); `richiedi*` in ogni azione del server. `test/db/permessi.test.ts` prova lettura, inserimento, modifica e cancellazione per ogni tabella e 15 identità, e fallisce se una tabella non è nella matrice o non ha la RLS. |
| Un investitore non vede mai i dati di un altro | Fatto | Policy RLS sul contatto della persona (`mio_contatto()`, 0004: «investitori e clienti vedono solo ciò che è loro»). Prove con `investitore` e `investitore2` in `permessi.test.ts` e `regole.test.ts`. Le pagine dell'area sono in costruzione: la garanzia sta nel database. |
| File in bucket privati, link firmati brevi, tipo e dimensione controllati | Parziale | Bucket `archivio` privato, 50 MB, tipi ammessi, nessuna policy di Storage per gli utenti (0010). Link firmati: 60 s per scaricare, 600 s per mostrare (`DURATA_LINK` in `src/server/archivio/index.ts`). Il link per caricare vale invece 2 ore: `createSignedUploadUrl` non ha un'opzione di durata e i 300 s di `DURATA_LINK.carica` valgono solo per la ricevuta, che `confermaCaricamento` accetta fino a 15 minuti (C26). Contenuto riconosciuto dai primi byte (`src/server/archivio/riconosci.ts`, prova `riconosci.test.ts`). Niente antivirus (C19). |
| Cifratura AES-256-GCM, chiave da variabile d'ambiente, rotazione documentata | Parziale | `src/server/cifratura.ts`: AES-256-GCM, IV casuale, dati aggiuntivi di contesto, chiavi con versione da `GESTIONALE_CHIAVI_CIFRATURA`. La usa `src/server/riservati.ts` per codice fiscale, IBAN e dati del documento d'identità (`contatti_riservati`, 0005). Prove in `cifratura.test.ts`. Rotazione nel §6, ma la ricifratura non ha un comando (C6); le scansioni dei documenti caricate come file non sono cifrate dal gestionale. |
| Registro attività in sola aggiunta anche per l'amministratore | Fatto | Trigger `registro_immutabile` che blocca modifiche, cancellazioni e truncate (0004); catena SHA-256 controllata da `verifica_registro()`. Prove in `regole.test.ts`, anche per il proprietario delle tabelle. Il proprietario però può spegnere il trigger (la prova stessa lo fa per controllare la catena) e ricalcolare la catena, che non ha chiave: manca un'ancora fuori dal database (C27). Attenzione: `registra_evento` è aperta a ogni utente autenticato (C1). |
| Token personali MCP con gli stessi permessi dei ruoli | Fatto | `mcp/token.ts`: token `rg_` + 32 byte casuali, in database solo lo SHA-256, scadenza al massimo 366 giorni. Diventa l'identità della persona (canale `mcp`, `aal2`), quindi valgono le stesse policy. Solo amministratori e soci attivi; i token di sola lettura non vedono gli strumenti che scrivono. Prove: `mcp/strumenti.test.ts`, `mcp/http.test.ts`. I token non si chiudono con «Esci da tutti i dispositivi», cambio password o azzeramento della MFA (C28). |
| Modalità dimostrativa che fa fallire il build di produzione | Fatto | `next.config.ts` lancia un errore con `GESTIONALE_DEMO=1` nelle fasi di build e avvio di produzione; `modalitaDemo()` (`src/server/ambiente.ts`) rifiuta `NODE_ENV=production`. |
| Nessun segreto nel repository | Fatto | Ricerca del 10/12/2026 con `git grep` (chiavi Supabase, JWT, chiavi private, chiavi AWS, URL Postgres con password): solo segnaposto, in `.env.example`, `docs/DA_FARE_LUCA.md` e in questo documento (ricerca rifatta nella revisione). `.gitignore` esclude `.env*` salvo `.env.example`, che ha solo i nomi. Nel CI manca una scansione automatica (C21). |
| GDPR: registro dei trattamenti e informative in BOZZA | Fatto | `src/app/(interno)/impostazioni/privacy/testi.ts`, mostrati in Impostazioni → Privacy sempre con il segno BOZZA. Revisione dell'avvocato: DA_FARE 12. |
| GDPR: tempi di conservazione | Parziale | `applica_conservazione()` (0010) ogni notte (`vercel.json`, `/api/conservazione`) o a mano («Applica adesso»): richieste chiuse e spam, iscritti disiscritti, tentativi oltre 90 giorni, contatori oltre 1 giorno. Valori d'esempio «da confermare con l'avvocato» (0011); nessuna regola per le altre tabelle né per il registro (D-045). |
| GDPR: esportazione e cancellazione dei dati di una persona | Fatto | `esporta_dati_contatto` (0010), `src/server/moduli/privacy.ts`, rotta `impostazioni/privacy/esporta` (solo amministratori), cancellazione completa o parziale. Prova `test/db/moduli/privacy.test.ts`. Utente di Auth e file si tolgono a mano: DA_FARE 22. |
| GDPR: backup e ripristino documentati | Parziale | Backup: DA_FARE 13. Ripristino: §6 di questo documento, mai provato (K7). |
| GDPR: dati in UE | Configurazione | Funzioni Vercel in `fra1` (`vercel.json`). Progetto Supabase in UE secondo il README: da verificare nel pannello (K8). Contratti DPA: DA_FARE 12. |
| GDPR: solo cookie tecnici | Fatto | Cookie di sessione `sb-…`, `flash` (avvisi, 60 secondi), `rg_demo_sessione` solo in demo. Non c'è un cookie della lingua: la lingua dell'area si salva nel profilo (`src/app/area/lingua/route.ts`). Nessuno strumento di analisi o tracciamento (ricerca nel codice). |
| CI con lint, tipi, prove, build e audit delle dipendenze | Fatto | `.github/workflows/controlli.yml` (radice): `npm ci`, lint, `tsc --noEmit`, Vitest, build, `npm audit --omit=dev --audit-level=high` bloccante; Playwright in un job a parte. |
| Prove di unità, di integrazione sui permessi ed e2e | Fatto | Unità con Vitest (es. `src/server/cifratura.test.ts`, `riconosci.test.ts`, `ruoli.test.ts`, `src/conti/*.test.ts`); integrazione con PGlite (`test/db/permessi.test.ts`, `regole.test.ts`, `test/db/moduli/*.test.ts`); e2e Playwright (`e2e/*.spec.ts`). Mancano prove per blocco e CSRF (C15). |

Brief: 21 Fatto, 7 Parziale, 1 Configurazione. La revisione ha abbassato tre righe: limiti di frequenza, blocco dopo tentativi falliti, file.

## 3. ASVS 5.0.0 livello 2, il quadro

| Capitolo | Fatto | Parziale | Da fare | Configurazione | Non applicabile | Totale |
|---|---|---|---|---|---|---|
| V1 Codifica e sanificazione | 12 | 0 | 0 | 0 | 15 | 27 |
| V2 Validazione e logica di business | 6 | 5 | 0 | 0 | 0 | 11 |
| V3 Sicurezza del frontend web | 13 | 2 | 1 | 1 | 2 | 19 |
| V4 API e servizi web | 1 | 2 | 0 | 3 | 4 | 10 |
| V5 Gestione dei file | 7 | 0 | 2 | 0 | 0 | 9 |
| V6 Autenticazione | 12 | 12 | 0 | 4 | 7 | 35 |
| V7 Gestione delle sessioni | 4 | 6 | 2 | 3 | 3 | 18 |
| V8 Autorizzazione | 6 | 0 | 0 | 0 | 1 | 7 |
| V9 Token autonomi | 4 | 0 | 0 | 0 | 3 | 7 |
| V10 OAuth e OIDC | 0 | 0 | 0 | 0 | 29 | 29 |
| V11 Crittografia | 9 | 2 | 0 | 1 | 2 | 14 |
| V12 Comunicazioni sicure | 1 | 3 | 0 | 3 | 2 | 9 |
| V13 Configurazione | 5 | 3 | 0 | 5 | 0 | 13 |
| V14 Protezione dei dati | 4 | 5 | 0 | 0 | 0 | 9 |
| V15 Codifica e architettura sicure | 5 | 6 | 0 | 1 | 1 | 13 |
| V16 Registri ed errori | 9 | 5 | 1 | 1 | 0 | 16 |
| V17 WebRTC | 0 | 0 | 0 | 0 | 7 | 7 |
| **Totale** | **98** | **51** | **6** | **22** | **76** | **253** |

Dei 177 requisiti applicabili, 98 sono Fatto (circa il 55%; prima della revisione 106). I «Non applicabile» sono quasi tutti in
V10 (niente OAuth), V17 (niente WebRTC) e V1 (iniezioni in tecnologie che il gestionale non usa).

## 4. I requisiti, capitolo per capitolo

### V1 Codifica e sanificazione

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V1.1.1 | Decodificare l'input una sola volta, in forma canonica, solo quando serve | Fatto | Decodifica di Next.js; unica decodifica esplicita `comeCodice` in `src/app/(interno)/immobili/[id]/page.tsx`, con try/catch, e il risultato va in una query parametrizzata. |
| V1.1.2 | Codificare l'output come ultimo passo, per l'interprete che lo riceve | Fatto | React codifica al rendering (nessun `dangerouslySetInnerHTML`); `escapeXml` mentre si genera l'XML (`src/server/fatturapa/genera.ts`); SQL con parametri. |
| V1.2.1 | Codifica dell'output adatta al contesto (HTML, XML, intestazioni) | Fatto | JSX per l'HTML, `escapeXml` per l'XML, testo con `text/plain; charset=utf-8` (`rifiuta` in `src/proxy.ts`). |
| V1.2.2 | Codificare i dati non fidati quando si costruiscono URL | Fatto | Testi nelle query con `encodeURIComponent` o `URLSearchParams` (oltre 20 punti); link esterni con `normalizzaLink` (`src/lib/link.ts`, prova `link.test.ts`): solo http e https. |
| V1.2.3 | Codificare i dati quando si costruisce JavaScript o JSON | Fatto | Nessuno script scritto a mano: JSON con `Response.json` o `JSON.stringify`; dati alle pagine serializzati da React. |
| V1.2.4 | Query al database parametrizzate o protette dall'iniezione | Fatto | Tag `sql` con parametri `$n` (`src/server/db/sql.ts`); `sql.grezzo` solo con testo fisso, `sql.colonna` con un elenco ammesso. Controllati gli usi con interpolazione: valori costanti o tipizzati. |
| V1.2.5 | Protezione dall'iniezione di comandi di sistema | Non applicabile | Nessun comando di sistema (niente `child_process`). |
| V1.2.6 | Protezione dall'iniezione LDAP | Non applicabile | Niente LDAP. |
| V1.2.7 | Protezione dall'iniezione XPath | Non applicabile | Nessuna query XPath. |
| V1.2.8 | Processori LaTeX configurati in modo sicuro | Non applicabile | Niente LaTeX (i PDF li fa `pdf-lib`). |
| V1.2.9 | Caratteri speciali protetti nelle espressioni regolari | Non applicabile | Nessuna espressione regolare costruita con dati degli utenti (`new RegExp` solo su costanti). |
| V1.3.1 | HTML da editor visuali ripulito con una libreria sicura | Non applicabile | Nessun editor HTML: i testi sono testo semplice. |
| V1.3.2 | Niente eval né esecuzione dinamica di codice | Fatto | Nessun `eval`, `new Function`, `innerHTML` (ricerca nel codice); CSP di produzione senza `'unsafe-eval'` (`src/proxy.ts`). |
| V1.3.3 | Dati ripuliti prima dei contesti pericolosi (caratteri, lunghezza) | Fatto | `nomeFileSicuro` (`riconosci.ts`), `destinazioneSicura` per i rimandi (`src/server/ruoli.ts`, prova `ruoli.test.ts`), `normalizzaLink`. |
| V1.3.4 | SVG degli utenti validati o ripuliti | Fatto | Gli SVG non sono ammessi: tipi del bucket (0010) e riconoscimento del contenuto (`riconosci.ts`). Un SVG chiamato `.xml` passa come XML, ma si scarica sempre come allegato (`siMostra`) da un link sul dominio di Supabase, non del gestionale. |
| V1.3.5 | Markdown, CSS o XSL degli utenti ripuliti o disattivati | Non applicabile | Nessun contenuto di questo tipo viene interpretato. |
| V1.3.6 | Protezione da SSRF con elenco di protocolli, domini e porte | Non applicabile | Il server non scarica mai indirizzi degli utenti: `aggiungi_annuncio` (MCP) salva solo il link normalizzato. Gli unici `fetch` sono nel browser, verso link firmati. |
| V1.3.7 | Niente template costruiti da input non fidato | Non applicabile | Nessun motore di template con input degli utenti: pagine in JSX. |
| V1.3.8 | Query JNDI ripulite | Non applicabile | Tecnologia Java, non usata. |
| V1.3.9 | Contenuti ripuliti prima di memcache | Non applicabile | Niente memcache. |
| V1.3.10 | Stringhe di formato ripulite | Non applicabile | Nessuna stringa di formato con dati degli utenti. |
| V1.3.11 | Input ripulito prima dei sistemi di posta | Non applicabile | Il gestionale non manda posta: inviti e recupero li manda Supabase Auth con modelli fissi (DA_FARE 4); l'indirizzo passa da `z.email()`. |
| V1.4.1 | Stringhe e memoria sicure contro gli overflow | Non applicabile | JavaScript gestisce la memoria da solo. |
| V1.4.2 | Segno, intervallo e validazione contro gli overflow di interi | Fatto | Limiti negli schemi (`src/lib/moduli.ts`: importi da 0 a 1.000.000.000) e vincoli `check` nelle migrazioni. |
| V1.4.3 | Memoria e risorse rilasciate dopo l'uso | Fatto | Le connessioni tornano al pool in `finally` (`src/server/db/postgres.ts`); la memoria la libera il runtime. |
| V1.5.1 | Parser XML restrittivi (niente entità esterne) | Non applicabile | Il gestionale non legge XML di terzi: `xmllint-wasm` (`src/server/fatturapa/valida.ts`) valida solo l'XML che genera, in WebAssembly, senza rete. |
| V1.5.2 | Deserializzazione sicura di dati non fidati | Fatto | `JSON.parse` solo su dati firmati dal server con HMAC e controllati prima (ricevute in `documenti.ts`, permessi della demo in `archivio/index.ts`) o letti come `unknown` e poi controllati (avvisi, `src/ui/flash.ts`); le Server Actions le deserializzano Next.js e React, in versioni senza vulnerabilità note (`npm audit`, 10/12/2026). |

### V2 Validazione e logica di business

Regole di validazione (V2.1.1). Ogni azione del server legge il modulo con `leggiModulo` e uno schema
Zod (`src/server/moduli/azioni.ts`). I campi comuni sono in `src/lib/moduli.ts` (prova `moduli.test.ts`):
testo ripulito con lunghezza massima, importi da 0 a 1.000.000.000, percentuali, date ISO, scelte da un
elenco chiuso, identificativi uuid, link solo `http`/`https`, email. Ogni valore è tagliato a 20.000
caratteri prima della validazione. Il database ripete le regole principali con vincoli `check`.
Limiti (V2.1.3): accesso e MCP nel V6, file nel V5.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V2.1.1 | Documentate le regole di validazione dei dati | Fatto | Paragrafo qui sopra; le regole sono gli schemi citati. |
| V2.1.2 | Documentata la coerenza tra dati collegati | Parziale | Le regole esistono come vincoli (es. 0009: fattura «pagata» solo con la data di pagamento) ma manca un elenco scritto (C21). |
| V2.1.3 | Documentati i limiti di business, per utente e globali | Parziale | Scritti qui i limiti d'accesso, MCP e file; mancano limiti per esportazioni, PDF e caricamenti per persona (C13, C21). |
| V2.2.1 | Input validato con regole positive (elenchi, formati, intervalli) | Fatto | Schemi Zod (`src/lib/moduli.ts`, `cantieri/_lib/schemi.ts` e simili, con prove `*.test.ts`). |
| V2.2.2 | Validazione su un livello di servizio fidato | Fatto | La fanno le azioni del server e il database; il browser non è mai l'unico controllo. |
| V2.2.3 | Combinazioni di dati collegati ragionevoli | Fatto | Vincoli su più colonne, es. 0009: `check ((stato = 'pagata') = (pagata_il is not null))` e stati ammessi per le fatture passive. |
| V2.3.1 | Flussi nell'ordine previsto, senza saltare passi | Parziale | Accesso: prima la password, poi il codice (`richiediUtente`). Stati protetti da trigger: 0016 (operazione approvata), 0019 (niente ritorno in bozza), 0006 (archiviazione). Non per tutti i flussi; operazioni e cassa in costruzione. |
| V2.3.2 | Limiti di business applicati come documentato | Parziale | Applicati ad accesso, recupero e MCP; non alle altre funzioni (C13). |
| V2.3.3 | Transazioni: l'operazione riesce tutta o si annulla | Fatto | Ogni richiesta al database è una `transazione` con begin, commit e rollback (`src/server/db/postgres.ts`). |
| V2.3.4 | Blocchi per le risorse limitate | Fatto | `select … for update` sui SAL (0008), blocco consultivo sul registro (`scrivi_registro`, 0004), contatore atomico `consuma_frequenza` (0004). |
| V2.4.1 | Controlli contro le chiamate automatiche eccessive | Parziale | Limiti su accesso, recupero e `/api/mcp`; nessun limite su azioni del server, esportazioni, PDF e caricamenti (C13). |

### V3 Sicurezza del frontend web

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V3.2.1 | Il browser non interpreta i contenuti nel contesto sbagliato | Fatto | `X-Content-Type-Options: nosniff` e `Cross-Origin-Resource-Policy: same-origin` (`next.config.ts`); nel browser si aprono solo PDF e immagini (`siMostra` in `riconosci.ts`), il resto si scarica. |
| V3.2.2 | Il testo si mostra come testo, non come HTML | Fatto | React codifica il testo; nessun `dangerouslySetInnerHTML` né `innerHTML`. |
| V3.3.1 | Cookie con Secure e prefisso `__Secure-` o `__Host-` | Parziale | `secure: true` in produzione (`OPZIONI_COOKIE` in `supabase.ts`, `src/proxy.ts`); i nomi non hanno il prefisso (`sb-<ref>-auth-token`) (C10). |
| V3.3.2 | SameSite adatto allo scopo del cookie | Fatto | `sameSite: "lax"` per la sessione (`supabase.ts`) e per gli avvisi (`src/ui/flash.ts`). |
| V3.3.3 | Prefisso `__Host-` salvo cookie da condividere | Da fare | C10. |
| V3.3.4 | HttpOnly sui cookie che gli script non devono leggere | Fatto | `httpOnly: true` per la sessione (`supabase.ts`, `proxy.ts`). Il cookie `flash` non è HttpOnly ma porta solo il testo di un avviso (`flash.ts`). |
| V3.4.1 | HSTS su tutte le risposte, almeno un anno | Fatto | `next.config.ts`, per `/:path*`, due anni con `includeSubDomains` e `preload`. Lista preload: DA_FARE 19. Da controllare sui 403 del proxy (§7). |
| V3.4.2 | CORS con origine fissa o da un elenco | Non applicabile | Nessuna risposta CORS (nessun `Access-Control-Allow-Origin` nel codice): nessun'altra origine legge le risposte. |
| V3.4.3 | CSP che limita script e risorse, con `object-src` e `base-uri` | Fatto | `src/proxy.ts`: nonce, `'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`; niente `unsafe-*` in produzione. Controllo nel browser: `e2e/giro.ts` (con la CSP di sviluppo, C15). Senza `report-to` né `report-uri` (C30). |
| V3.4.4 | `X-Content-Type-Options: nosniff` su tutte le risposte | Fatto | `next.config.ts`, per `/:path*`. |
| V3.4.5 | Referrer-Policy contro le fughe verso terzi | Fatto | `Referrer-Policy: same-origin` (`next.config.ts`); `no-referrer` nel rimando ai file (`src/app/(interno)/documenti/[id]/apri/route.ts`). |
| V3.4.6 | `frame-ancestors` della CSP su ogni risposta | Parziale | Presente su pagine e API che passano dal proxy; file statici, 403 del proxy e richieste di prefetch hanno solo `X-Frame-Options: DENY` (C12). |
| V3.5.1 | Difesa CSRF se non ci si affida al preflight | Fatto | Il proxy risponde 403 ai metodi che modificano con `Origin` diverso (`src/proxy.ts`); cookie `SameSite=Lax`; Next.js controlla l'origine delle Server Actions. Nessuna prova automatica (C15). |
| V3.5.2 | Se ci si affida al preflight, nessuna richiesta che lo eviti | Fatto | L'unica eccezione al controllo d'origine (intestazioni di prefetch, `matcher` in `proxy.ts`) da un'altra origine fa scattare il preflight, che fallisce perché non c'è CORS. |
| V3.5.3 | Funzioni sensibili con POST, PUT, PATCH o DELETE | Fatto | Modifiche con Server Actions (POST); uscita solo POST (`src/app/esci/route.ts`, D-026). Le rotte GET leggono soltanto (l'apertura di un documento scrive solo l'evento `file_scaricato` nel registro) o cambiano la lingua dell'area, con `Sec-Fetch-Site`. |
| V3.5.4 | Applicazioni diverse su nomi host diversi | Configurazione | Gestionale su `app.ragonigroup.com`, separato dal sito (DA_FARE 4 e 7). |
| V3.5.5 | postMessage: scartare messaggi da origini non fidate | Non applicabile | Nessun uso di `postMessage`. |
| V3.7.1 | Solo tecnologie lato client supportate e sicure | Fatto | React 19.3.1 e Next.js 16.5.1 (`package.json`), nessun plugin del browser; `npm audit` senza vulnerabilità il 10/12/2026. |
| V3.7.2 | Rimandi automatici verso altri domini solo con avviso | Fatto | Dopo l'accesso si torna solo a percorsi interni (`destinazioneSicura`, `ruoli.test.ts`); l'unico rimando esterno va ai link firmati del proprio Storage. |

### V4 API e servizi web

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V4.1.1 | Content-Type giusto, con charset, su ogni risposta con corpo | Fatto | Pagine `text/html; charset=utf-8` (Next.js); testo con `text/plain; charset=utf-8` (`proxy.ts`, `documenti/[id]/apri`, `api/conservazione`, `api/archivio`); JSON con `Response.json` o `application/json` (`mcp/http.ts`). |
| V4.1.2 | Da HTTP a HTTPS si rimandano solo le pagine, non le API | Parziale | Vercel rimanda tutto a HTTPS, anche `/api/mcp` (piattaforma, non si cambia). Compensazioni: HSTS e indirizzo MCP solo `https://` (DA_FARE 17). |
| V4.1.3 | Intestazioni messe da intermediari non sovrascrivibili | Parziale | `x-nonce` e `x-percorso` li riscrive sempre il proxy, tranne nelle richieste di prefetch che lo saltano (effetto solo su chi le manda, C12); `x-real-ip` lo scrive Vercel (piattaforma). |
| V4.2.1 | Confini dei messaggi HTTP coerenti (niente request smuggling) | Configurazione | Piattaforma: bilanciatori e server sono di Vercel; nessun proxy nostro. |
| V4.3.1 | GraphQL: limiti di profondità, quantità o costo | Configurazione | Il gestionale non usa GraphQL, ma Supabase può esporlo con la Data API: da spegnere, manca in DA_FARE (K1). |
| V4.3.2 | GraphQL: introspezione spenta in produzione | Configurazione | Come V4.3.1 (K1). |
| V4.4.1 | WebSocket solo su TLS | Non applicabile | Nessun WebSocket (niente Realtime). |
| V4.4.2 | WebSocket: controllo dell'origine | Non applicabile | Nessun WebSocket. |
| V4.4.3 | WebSocket: token dedicati se manca la sessione standard | Non applicabile | Nessun WebSocket. |
| V4.4.4 | WebSocket: token ottenuti dalla sessione autenticata | Non applicabile | Nessun WebSocket. |

### V5 Gestione dei file

Regole sui file (V5.1.1), dal codice:

- Tipi ammessi nel bucket `archivio` (0010, `allowed_mime_types`): PDF, JPEG, PNG, WebP, HEIC, DOCX,
  XLSX, XML, CSV, TXT. Niente SVG, niente eseguibili.
- Contenuto: firma dei primi byte e coerenza con l'estensione (`estensioneCoerente` in
  `src/server/archivio/riconosci.ts`), ripetute dopo il caricamento diretto (`confermaCaricamento` in
  `src/server/documenti.ts`, che cancella il file se non va).
- Dimensioni: fino a 4 MB attraverso il server (`serverActions.bodySizeLimit` in `next.config.ts`); da
  4 a 50 MB direttamente in Storage, con un link firmato che vale 2 ore (non 5 minuti: C26) e una
  ricevuta HMAC che `confermaCaricamento` accetta fino a 15 minuti; limite del bucket 52.428.800 byte.
  Per controllarlo, alla conferma il server legge tutto il file in memoria (C26). Corpo delle richieste
  MCP: 256 KB.
- Dimensione decompressa: DOCX e XLSX si conservano, non si aprono. L'importazione Excel (in
  costruzione) dovrà fissare un limite.
- Nomi e percorsi: `ambito/id/uuid/nome-ripulito` (`percorsoDocumento` in `src/server/archivio/index.ts`).
- Si aprono nel browser solo PDF, JPEG, PNG e WebP (`siMostra`); il resto si scarica come allegato.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V5.1.1 | Documentati tipi, estensioni e dimensioni per ogni caricamento | Fatto | Paragrafo qui sopra. |
| V5.2.1 | Solo file di dimensione gestibile | Fatto | 4 MB attraverso il server (`next.config.ts`), 50 MB nel bucket (0010), 256 KB per `/api/mcp`. La conferma dei caricamenti diretti legge fino a 50 MB in memoria: regge, ma va alleggerita (C26). |
| V5.2.2 | Estensione coerente con il contenuto | Fatto | `riconosci.ts` (prova `riconosci.test.ts`) e `confermaCaricamento` in `documenti.ts`. |
| V5.2.3 | File compressi: limite sulla dimensione decompressa e sul numero di file | Da fare | Oggi nessun file compresso viene aperto. In costruzione: l'importazione Excel (`read-excel-file`) dovrà avere questi limiti (C19). |
| V5.3.1 | File caricati mai eseguiti come codice sul server | Fatto | I file stanno in Supabase Storage (bucket privato), mai sul server del gestionale. |
| V5.3.2 | Percorsi generati dal server, non dal nome dell'utente | Fatto | Cartella con uuid generato dal server (`randomUUID` in `documenti.ts`) e nome ripulito (`percorsoDocumento`). |
| V5.4.1 | Nome dell'utente validato o ignorato; nome indicato nella risposta | Fatto | `nomeFileSicuro` (`riconosci.ts`); il link firmato porta l'opzione `download` con il nome ripulito (`archivio/index.ts`). |
| V5.4.2 | Nomi dei file nelle risposte codificati (RFC 6266) | Fatto | Nome ripulito da `nomeFileSicuro`; nella rotta dimostrativa `Content-Disposition` secondo RFC 6266 (`src/app/api/archivio/[token]/route.ts`). |
| V5.4.3 | File da fonti non fidate controllati da un antivirus | Da fare | Nessun antivirus (C19). |

### V6 Autenticazione

Vie d'accesso (V6.1.3, V6.3.4). La revisione ha aggiunto la via 8, che mancava:

1. Browser: email e password con Supabase Auth, poi codice TOTP (obbligatorio per amministratori e
   soci, facoltativo per gli altri ruoli), poi cookie di sessione HttpOnly (`src/server/auth/`).
2. Invito: link dell'email di Supabase con `token_hash`, pagina con pulsante in POST (D-024), scelta
   della password, profilo creato solo se c'è un invito valido per quell'email (`accettaInvito`). La
   pagina della password accetta però qualunque sessione e cambia la password anche a chi ha già un
   profilo, senza codice e senza chiudere le altre sessioni (C24).
3. Recupero password: link dell'email; se la MFA è attiva serve prima il codice (`scegliPassword`);
   poi si chiudono le altre sessioni. Anche questa pagina accetta qualunque sessione, non solo quella
   nata dal link (C24), e «MFA attiva» si legge dal cookie non verificato (C23).
4. Token MCP personale (`Authorization: Bearer rg_…`) su `/api/mcp`, solo amministratori e soci.
5. Cron di Vercel su `/api/conservazione` con `CRON_SECRET` (confronto a tempo costante,
   `src/server/cron.ts`): non è una persona, usa l'identità di servizio.
6. `/api/salute`: pubblica, risponde solo con lo stato.
7. Modalità dimostrativa (cookie `rg_demo_sessione`): solo in sviluppo; build e avvio di produzione
   la rifiutano.
8. Supabase chiamato direttamente, senza il gestionale: Supabase Auth (password, codici, recupero) con
   la sola chiave pubblicabile, e la Data API anche con il token della persona. Qui non valgono blocco,
   limiti per IP e controlli del server: solo i limiti di Supabase e, per i dati, RLS e grant. Il
   gestionale non usa questa via; oggi la chiave pubblicabile sta solo sul server, ma Supabase non la
   considera segreta (C2, K1, K10, K11).

Difese contro i tentativi (V6.1.1), in `src/server/auth/accesso.ts` (D-017): 5 errori in 15 minuti per
email, contati a parte per password e codice, poi blocco ed evento `blocco_accesso`; 30 tentativi per
IP nella finestra, con il contatore atomico `consuma_frequenza` (0004); recupero password: 3 richieste
per email e 10 per IP; email e IP salvati solo come impronte HMAC; messaggi uguali per ogni errore.
MCP: 120 richieste al minuto per token valido; i token non validi non hanno limite (C13). Supabase Auth
ha in più i suoi limiti per IP, ma per chi passa dal gestionale vede sempre gli indirizzi di Vercel: se
un attacco li esaurisce, l'accesso si ferma per tutti, e oggi quegli errori contano come password
sbagliate (C25). Chi chiama Supabase Auth direttamente (via 8) trova solo quei limiti (K10).

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V6.1.1 | Documentato come limiti e anti-automazione proteggono le credenziali | Fatto | Paragrafo «Difese contro i tentativi» e D-017. |
| V6.1.2 | Elenco documentato di parole di contesto vietate nelle password | Parziale | Vietata solo la parte dell'email prima della @ (`controllaPassword` in `accesso.ts`); manca un elenco (C7). |
| V6.1.3 | Tutte le vie d'accesso documentate con i loro controlli | Fatto | Paragrafo «Vie d'accesso», completato nella revisione con la via 8. |
| V6.2.1 | Password di almeno 8 caratteri (meglio 15) | Fatto | Minimo 12 (`controllaPassword`) e 12 in Supabase Auth (DA_FARE 4). |
| V6.2.2 | L'utente può cambiare la password | Parziale | Amministratori, soci e collaboratori dalla pagina Sicurezza (`cambiaPasswordDaDentro`); investitori e clienti solo con «password dimenticata»: area in costruzione (C18). |
| V6.2.3 | Il cambio chiede la password attuale e quella nuova | Parziale | `cambiaPasswordDaDentro` verifica quella attuale (`verificaPassword` in `supabase.ts`) e conta i tentativi. Ma `/accesso/nuova-password/scegli` (`scegliPassword`) e `/accesso/invito/password` (`accettaInvito`) cambiano la password con qualunque sessione, senza quella attuale: chi ruba una sessione cambia la password e chiude le altre (C24). |
| V6.2.4 | Password confrontate con almeno le 3000 più comuni | Configurazione | Il codice non lo fa; Supabase lo fa con «leaked password protection»: manca in DA_FARE (K3, C7). |
| V6.2.5 | Nessuna regola sulla composizione dei caratteri | Fatto | `controllaPassword` chiede solo lunghezza, caratteri non tutti uguali, niente parte dell'email. |
| V6.2.6 | Campi password con type=password | Fatto | `src/app/accesso/ModuloAccesso.tsx`, `ModuloPassword.tsx`, `src/app/(interno)/sicurezza/ModuloCambioPassword.tsx`. |
| V6.2.7 | Incolla e gestori di password permessi | Fatto | Nessun blocco dell'incolla; `autoComplete` `username`, `current-password`, `new-password`. |
| V6.2.8 | Password verificata esattamente come ricevuta | Parziale | Il gestionale non la ripulisce (niente `trim`); `testo(dati, "password", 200)` in `src/app/accesso/azioni.ts` la taglia a 200 caratteri, senza effetto perché le password ammesse arrivano a 128. bcrypt di Supabase considera al massimo 72 byte: da chiarire (C17). |
| V6.2.9 | Ammesse password di almeno 64 caratteri | Fatto | Fino a 128 (`controllaPassword`); 64 caratteri semplici stanno nei 72 byte di bcrypt. |
| V6.2.10 | Nessun cambio periodico obbligatorio | Fatto | Nessuna scadenza delle password nel codice. |
| V6.2.11 | L'elenco di parole di contesto è applicato | Parziale | Solo la parte locale dell'email (C7). |
| V6.2.12 | Password confrontate con quelle violate | Configurazione | Come V6.2.4: manca in DA_FARE (K3). |
| V6.3.1 | Difese da credential stuffing e forza bruta | Parziale | Limiti per email e per IP nel gestionale (paragrafo sopra). Ma Supabase Auth, che controlla password e codici, si raggiunge anche direttamente con la chiave pubblicabile, e lì valgono solo i limiti di Supabase per IP (via 8, C2, K10, K11); conteggio per email non atomico e nessuna prova automatica (C15). |
| V6.3.2 | Nessun account predefinito | Fatto | Il primo amministratore lo crea Luca (DA_FARE 8); gli utenti dimostrativi esistono solo in demo. |
| V6.3.3 | MFA, o combinazione equivalente, per accedere | Parziale | Obbligatoria per amministratori e soci, anche nel database (`ruolo_attivo()`, `e_admin()` in 0004); facoltativa per collaboratori, investitori e clienti (C5). Per loro, anche quando l'hanno attivata, il codice si salta togliendo i fattori dal cookie (C23). |
| V6.3.4 | Nessuna via d'accesso non documentata | Parziale | Paragrafo «Vie d'accesso», dove mancava la via 8 (Supabase chiamato direttamente), ora aggiunta; demo bloccata da `next.config.ts` e `modalitaDemo()`. I controlli non sono uguali su tutte le vie: la via 8 non ha blocco né limiti del gestionale (K10, K11); recupero e invito cambiano la password con qualunque sessione (C24). |
| V6.4.1 | Password iniziali e codici d'attivazione casuali e con scadenza | Fatto | Nessuna password iniziale: l'invito è un link di Supabase e la persona sceglie la password; l'invito del gestionale scade dopo 7 giorni (`inviti`, 0004). |
| V6.4.2 | Niente suggerimenti di password né domande segrete | Fatto | Non esistono. |
| V6.4.3 | Recupero password sicuro, che non salta la MFA | Parziale | `scegliPassword` chiede il codice (`aal2`) se la MFA è attiva, poi `esciAltrove()` (`accesso.ts`); recupero limitato per email e IP. Ma «MFA attiva» viene dai dati del cookie, non verificati: togliendo i fattori il controllo del gestionale si salta (C23). Resta quello di Supabase, che con la MFA attiva dovrebbe rifiutare il cambio di password senza `aal2`: da provare (§7, punto 17). |
| V6.4.4 | Fattore perso: identità verificata come all'iscrizione | Parziale | L'amministratore azzera la seconda verifica (D-025, `azzeraSecondaVerifica`, evento `mfa_azzerata`); manca la procedura scritta per riconoscere chi chiede (C21). |
| V6.5.1 | TOTP e codici usabili una sola volta | Parziale | In produzione decide Supabase Auth: riuso entro i 30 secondi non verificato (dubbio). In demo il riuso è rifiutato (`ultimo_passo` in `src/server/auth/demo.ts`). |
| V6.5.2 | Codici di recupero deboli conservati con hash | Non applicabile | Nessun codice di recupero (scelta D-025). |
| V6.5.3 | Segreti TOTP da un generatore sicuro | Configurazione | Piattaforma: li genera Supabase Auth. In demo `randomBytes(20)` (`src/server/auth/totp.ts`). |
| V6.5.4 | Codici di recupero e fuori banda con almeno 20 bit | Non applicabile | Nessun codice di recupero né fuori banda. |
| V6.5.5 | Durata definita per codici e TOTP | Configurazione | Piattaforma: TOTP di 30 secondi in Supabase. In demo 30 secondi con un passo di tolleranza (`totp.ts`, prova `totp.test.ts`). |
| V6.6.1 | OTP via telefono o SMS solo se ammessi | Non applicabile | Niente SMS né telefono: solo TOTP (DA_FARE 4). |
| V6.6.2 | Richieste fuori banda legate alla richiesta d'origine | Non applicabile | Nessuna autenticazione fuori banda. |
| V6.6.3 | Codici fuori banda protetti dalla forza bruta | Non applicabile | Nessuna autenticazione fuori banda. |
| V6.8.1 | Con più provider d'identità, nessuna identità contraffatta | Non applicabile | Un solo provider: Supabase Auth con email e password. |
| V6.8.2 | Firma delle asserzioni (JWT, SAML) sempre verificata | Fatto | `leggiSessione` usa `getClaims()` (`supabase.ts`), che verifica la firma o chiede al server Auth. |
| V6.8.3 | Asserzioni SAML usate una sola volta | Non applicabile | Niente SAML. |
| V6.8.4 | Forza dell'autenticazione verificata | Parziale | Livello `aal` letto dal token verificato in `leggiSessione`; `aal2` richiesto da `richiediUtente` e dalle funzioni del database (0004). Ma se a collaboratori, investitori e clienti serva l'`aal2` lo decide `mfaAttiva`, che `getAuthenticatorAssuranceLevel()` senza token calcola dai fattori scritti nel cookie (C23). |

### V7 Gestione delle sessioni

Durata delle sessioni oggi (V7.1.1, V7.1.2): il gestionale non fissa né un tempo d'inattività né una
durata massima. Una sessione vale finché la persona esce, cambia password o viene disattivata. Il token
d'accesso (JWT) dura quanto impostato in Supabase (predefinito 1 ora) e il proxy lo rinnova con il
refresh token. Sessioni contemporanee: nessun limite. Una sessione finisce con «Esci» (quella),
«Esci da tutti i dispositivi» (tutte), cambio o recupero password (le altre), azzeramento della MFA
(tutte), disattivazione dell'utente (blocco alla richiesta successiva). Restano validi i token MCP,
che si chiudono solo revocandoli o sospendendo la persona (C28); la password scelta dalla pagina
d'invito non chiude le altre sessioni (C24). Valori da decidere: C4, K2.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V7.1.1 | Documentati timeout d'inattività e durata massima, adatti al rischio | Da fare | Il paragrafo descrive la situazione: i limiti non ci sono e vanno decisi (C4, K2). |
| V7.1.2 | Documentate le sessioni contemporanee ammesse | Da fare | Oggi illimitate, senza una scelta scritta (K2). |
| V7.1.3 | Documentati i sistemi federati che creano sessioni | Non applicabile | Nessun SSO né federazione. |
| V7.2.1 | Token verificati da un servizio fidato | Fatto | Verifica solo sul server: `src/proxy.ts` e `leggiSessione` con `getClaims()`. |
| V7.2.2 | Token dinamici, non chiavi statiche | Fatto | Token di Supabase per ogni sessione; token MCP personali, revocabili, con scadenza (`token_mcp`, 0004). |
| V7.2.3 | Token di riferimento unici e casuali, almeno 128 bit | Configurazione | Piattaforma: i refresh token li genera Supabase (entropia da confermare). I token MCP hanno 32 byte casuali (`mcp/token.ts`). |
| V7.2.4 | Token nuovo a ogni autenticazione | Fatto | Supabase emette token nuovi all'accesso e dopo il codice; `@supabase/ssr` sostituisce i cookie (`supabase.ts`). |
| V7.3.1 | Timeout d'inattività con nuova autenticazione | Configurazione | Supabase Auth → Sessions, «inactivity timeout» (piano Pro), oppure nel codice (C4): manca in DA_FARE (K2). |
| V7.3.2 | Durata massima assoluta della sessione | Configurazione | Supabase Auth → Sessions, «time-box» (piano Pro), oppure nel codice (C4): manca in DA_FARE (K2). |
| V7.4.1 | Dopo l'uscita la sessione non è più usabile | Parziale | L'uscita revoca il refresh token e cancella i cookie (`supabase.ts`); il token d'accesso già emesso resta valido fino alla scadenza se le chiavi JWT sono asimmetriche (C8). |
| V7.4.2 | Account disattivato o cancellato: sessioni terminate | Fatto | `profili.attivo` controllato a ogni richiesta (`utenteCorrente` in `src/server/contesto.ts`) e nel database (`ruolo_attivo()`, 0004); token MCP revocati alla sospensione (D-043). Prova: identità `disattivato` in `test/db/permessi.test.ts`. |
| V7.4.3 | Dopo il cambio di un fattore, si possono chiudere le altre sessioni | Parziale | Cambio e recupero password chiudono le altre sessioni da soli (`esciAltrove` in `accesso.ts`); l'azzeramento della MFA le chiude tutte (D-025). Non lo fa il cambio di password da `accettaInvito` (C24), e in tutti questi casi i token MCP restano validi (C28). |
| V7.4.4 | Uscita facile e visibile su ogni pagina autenticata | Parziale | «Esci» nei gusci (`src/ui/guscio/Guscio.tsx`, `src/ui/navigazione.ts`, `src/ui/area/navigazione.ts`) e in `/accesso/verifica`; manca in `/accesso/mfa` (C18). |
| V7.4.5 | Gli amministratori chiudono le sessioni di un utente o di tutti | Parziale | Disattivare un utente lo blocca subito; azzerare la sua MFA chiude le sue sessioni. Manca un comando apposito, per uno o per tutti (C18). |
| V7.5.1 | Nuova autenticazione completa prima di cambiare dati d'accesso | Parziale | Il cambio password dalla pagina Sicurezza chiede quella attuale; l'email non si cambia da soli; la MFA la azzera solo l'amministratore. Ma recupero e invito cambiano la password con qualunque sessione (C24); e il divieto di aggiungere una seconda app sta solo nella pagina `src/app/accesso/mfa/page.tsx`, che lo decide con `mfaAttiva` (C23), non nell'azione `passoMfa` (`src/app/accesso/azioni.ts`): resta il controllo di Supabase, che chiede `aal2` per un fattore in più, da provare (§7, punto 16). |
| V7.5.2 | L'utente vede e chiude le sessioni attive | Parziale | «Esci da tutti i dispositivi» (pagina Sicurezza, prova `e2e/accesso.spec.ts`); manca l'elenco delle sessioni; investitori e clienti in costruzione (C18); «Esci da tutti i dispositivi» non chiude i token MCP (C28). |
| V7.6.1 | Durata delle sessioni tra applicazione e provider come documentato | Non applicabile | Nessuna federazione. |
| V7.6.2 | Nuove sessioni solo con consenso o azione esplicita | Non applicabile | Nessun SSO che apra sessioni da solo: ogni accesso parte dal modulo. |

### V8 Autorizzazione

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V8.1.1 | Documentate le regole per funzione e per dato | Fatto | MODELLO_DATI §2 (ruoli; §2.2 matrice tabella × ruolo; §2.3 collaboratori). |
| V8.1.2 | Documentate le regole per campo, in lettura e scrittura | Fatto | MODELLO_DATI §2.4 (ruoli di Postgres e grant) e §4 (tabelle); D-041 (tabelle riservate); 0030 (colonne riservate degli immobili). |
| V8.2.1 | Funzioni solo con permesso esplicito | Fatto | Ogni azione del server dei moduli costruiti chiama `richiediUtente`, `richiediInterno` o `richiediAdmin` (`src/server/contesto.ts`; contate una per una); grant per ruolo nel database. Prova: `test/db/permessi.test.ts`. |
| V8.2.2 | Dati solo per gli elementi permessi (niente IDOR) | Fatto | RLS su ogni tabella; prove `test/db/permessi.test.ts` (15 identità) e `test/db/regole.test.ts` (un investitore non vede un altro, un cliente solo il suo cantiere). |
| V8.2.3 | Campi solo con permesso esplicito | Fatto | Grant per colonna, viste `security_invoker`, dati riservati in tabelle a parte (`contatti_riservati` in 0005, colonne riservate in 0030). Prova: «colonne riservate» in `permessi.test.ts`. |
| V8.3.1 | Regole applicate su un livello fidato | Fatto | Server e database; il browser non decide niente e non parla con il database. |
| V8.4.1 | Multi-tenant: nessuna operazione su tenant altrui | Non applicabile | Un solo titolare. La separazione tra investitori e tra clienti c'è ed è provata (`regole.test.ts`). |

### V9 Token autonomi

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V9.1.1 | Token accettati solo dopo la verifica della firma | Fatto | `getClaims()` (`supabase.ts`): verifica con WebCrypto o, per HS256, chiede al server Auth (`@supabase/auth-js`). |
| V9.1.2 | Solo algoritmi di un elenco ammesso | Fatto | `getAlgorithm` di `@supabase/auth-js` accetta solo RS256 ed ES256; senza algoritmo o con HS* decide il server Auth. |
| V9.1.3 | Chiavi di verifica da fonti fidate e preconfigurate | Fatto | Chiavi dal JWKS del progetto (`fetchJwk` per `kid`, indirizzo da `NEXT_PUBLIC_SUPABASE_URL`); nessuna chiave presa dal token. |
| V9.2.1 | Token accettato solo nel periodo di validità | Fatto | `validateExp` in `@supabase/auth-js`; la sessione scaduta si rinnova prima della verifica. |
| V9.2.2 | Token del tipo e dello scopo giusti | Non applicabile | Un solo tipo di token firmato (token d'accesso di Supabase), letto solo dal server. |
| V9.2.3 | Token destinati a questo servizio (audience) | Non applicabile | Un solo emittente e un solo destinatario: il progetto Supabase del gestionale. |
| V9.2.4 | Stessa chiave per più destinatari: audience nel token | Non applicabile | Il gestionale non emette token firmati propri. |

### V10 OAuth e OIDC

Il gestionale non usa OAuth né OpenID Connect, né come client né come server. Supabase Auth è usato con
email e password; Claude entra con token personali (V6, V8). Per questo tutto il capitolo è non
applicabile.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V10.1.1 | Token mandati solo ai componenti che ne hanno bisogno | Non applicabile | Niente OAuth. (I token di Supabase stanno in cookie HttpOnly e li usa solo il server.) |
| V10.1.2 | Il client accetta solo valori della propria richiesta d'autorizzazione | Non applicabile | Niente OAuth. |
| V10.2.1 | Client protetto da CSRF nel code flow (PKCE, state) | Non applicabile | Niente OAuth. |
| V10.2.2 | Difesa dal mix-up tra server d'autorizzazione | Non applicabile | Niente OAuth. |
| V10.3.1 | Il resource server accetta solo token destinati a sé | Non applicabile | Niente OAuth. |
| V10.3.2 | Decisioni basate sui claim d'autorizzazione delegata | Non applicabile | Niente OAuth. |
| V10.3.3 | Utente identificato da claim non riassegnabili | Non applicabile | Niente OAuth. |
| V10.3.4 | Forza e recentezza dell'autenticazione controllate nel token | Non applicabile | Niente OAuth (per le sessioni vedi V6.8.4). |
| V10.4.1 | Redirect URI confrontati esattamente con un elenco | Non applicabile | Niente server OAuth. |
| V10.4.2 | Codice d'autorizzazione usabile una sola volta | Non applicabile | Niente server OAuth. |
| V10.4.3 | Codice d'autorizzazione di breve durata | Non applicabile | Niente server OAuth. |
| V10.4.4 | Ogni client usa solo i grant che gli servono | Non applicabile | Niente server OAuth. |
| V10.4.5 | Protezione dal riuso dei refresh token per client pubblici | Non applicabile | Niente server OAuth. |
| V10.4.6 | PKCE nel code grant | Non applicabile | Niente server OAuth. |
| V10.4.7 | Registrazione dinamica dei client protetta | Non applicabile | Niente server OAuth. |
| V10.4.8 | Refresh token con scadenza assoluta | Non applicabile | Niente server OAuth (per le sessioni vedi V7.3.2). |
| V10.4.9 | Refresh token revocabili dall'utente | Non applicabile | Niente server OAuth. |
| V10.4.10 | Client confidenziale autenticato nelle chiamate dirette | Non applicabile | Niente server OAuth. |
| V10.4.11 | Al client solo gli scope necessari | Non applicabile | Niente server OAuth. |
| V10.5.1 | Protezione dal riuso dell'ID Token (nonce) | Non applicabile | Niente OIDC. |
| V10.5.2 | Utente identificato dal claim `sub` dell'ID Token | Non applicabile | Niente OIDC. |
| V10.5.3 | Rifiuto di server che ne imitano altri | Non applicabile | Niente OIDC. |
| V10.5.4 | ID Token destinato a questo client (`aud`) | Non applicabile | Niente OIDC. |
| V10.5.5 | Logout back-channel protetto | Non applicabile | Niente OIDC. |
| V10.6.1 | Il provider ammette solo response mode sicuri | Non applicabile | Niente OpenID Provider. |
| V10.6.2 | Il provider protegge dal logout forzato | Non applicabile | Niente OpenID Provider. |
| V10.7.1 | Consenso dell'utente a ogni richiesta d'autorizzazione | Non applicabile | Niente server OAuth. |
| V10.7.2 | Informazioni chiare nella richiesta di consenso | Non applicabile | Niente server OAuth. |
| V10.7.3 | L'utente rivede, modifica e revoca i consensi | Non applicabile | Niente server OAuth. |

### V11 Crittografia

Inventario crittografico (V11.1.2):

| Uso | Algoritmo | Chiave o segreto | Dove |
|---|---|---|---|
| Codice fiscale, IBAN, dati del documento d'identità | AES-256-GCM, IV casuale di 12 byte, dati aggiuntivi di contesto | `GESTIONALE_CHIAVI_CIFRATURA` (con versione) | `src/server/cifratura.ts`, `src/server/riservati.ts`, `contatti_riservati` (0005) |
| Impronte di email e IP nei tentativi d'accesso | HMAC-SHA-256 | `GESTIONALE_SEGRETO` | `improntaDi` in `src/server/auth/accesso.ts` |
| Ricevute dei caricamenti diretti | HMAC-SHA-256 | `GESTIONALE_SEGRETO` | `src/server/documenti.ts` |
| Token MCP | 32 byte casuali, in database solo SHA-256 | nessuna | `mcp/token.ts`, `token_mcp` (0004) |
| Catena del registro | SHA-256 | nessuna | `scrivi_registro`, `verifica_registro` (0004) |
| Segreto del cron | confronto a tempo costante | `CRON_SECRET` | `src/server/cron.ts` |
| Nonce della CSP | `randomUUID` (122 bit casuali) | nessuna | `src/proxy.ts` |
| Sessioni | JWT firmati da Supabase, verificati con `getClaims()` | chiavi del progetto Supabase | `src/server/auth/supabase.ts` |
| Password | bcrypt (Supabase Auth); scrypt in demo | nessuna | Supabase; `src/server/demo/password.ts` |
| Seconda verifica | TOTP RFC 6238 (HMAC-SHA-1, 30 s, 6 cifre) | segreto per persona, in Supabase | Supabase; demo `src/server/auth/totp.ts` |
| Link dei file | firmati da Supabase Storage: 60 s per scaricare, 600 s per mostrare, 2 ore per caricare (C26) | chiavi di Supabase | `src/server/archivio/index.ts` |
| Cookie della demo | HMAC | segreto fisso della demo | `src/server/auth/demo.ts` (solo sviluppo) |
| Trasporto | TLS | certificati di Vercel e Supabase; `DATABASE_CA_CERT` | `src/server/db/postgres.ts` |

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V11.1.1 | Politica di gestione delle chiavi e del loro ciclo di vita | Parziale | Generazione e copia fuori da Vercel (DA_FARE 6), rotazione nel §6. Mancano chi può vedere le chiavi, la cadenza della rotazione, cosa fare se una chiave esce; la ricifratura non si può lanciare (C6). |
| V11.1.2 | Inventario di chiavi, algoritmi e certificati | Fatto | Tabella qui sopra. |
| V11.2.1 | Implementazioni crittografiche riconosciute | Fatto | `node:crypto` (OpenSSL), WebCrypto in `@supabase/auth-js`, funzioni di Postgres; nessun algoritmo scritto a mano (il TOTP della demo usa l'HMAC di `node:crypto`). |
| V11.2.2 | Agilità: algoritmi e chiavi sostituibili | Fatto | Testo cifrato con versione (`v<n>:…`), colonna `chiave_versione`, funzione `ricifra` (`cifratura.ts`; prova di rotazione in `cifratura.test.ts`). |
| V11.2.3 | Almeno 128 bit di sicurezza | Fatto | AES-256, SHA-256, HMAC-SHA-256, token da 256 bit. Il nonce CSP non è una chiave (V11.5.1). |
| V11.3.1 | Niente modalità insicure (ECB) né padding deboli | Fatto | Solo AES-GCM (`cifratura.ts`). |
| V11.3.2 | Solo cifrari e modalità approvati | Fatto | `aes-256-gcm` con IV casuale da 12 byte (`cifratura.ts`). |
| V11.3.3 | Dati cifrati protetti dalle modifiche | Fatto | Tag GCM e dati aggiuntivi di contesto; prove «dato alterato» e «riga copiata» in `cifratura.test.ts`. |
| V11.4.1 | Solo funzioni di hash approvate | Fatto | SHA-256; SHA-1 solo dentro l'HMAC del TOTP (RFC 6238) e per i segreti fissi della demo (`src/server/demo/utenti.ts`); niente MD5. |
| V11.4.2 | Password conservate con una funzione lenta approvata | Configurazione | Piattaforma: le conserva Supabase Auth (bcrypt); il gestionale non le salva. In demo scrypt con sale. |
| V11.4.3 | Hash resistenti alle collisioni per firme e integrità | Fatto | SHA-256 nella catena del registro (0004); HMAC-SHA-256 per ricevute e impronte. |
| V11.4.4 | Chiavi derivate da password con funzioni lente | Non applicabile | Nessuna chiave derivata da password: sono valori casuali (`openssl rand`, DA_FARE 6). |
| V11.5.1 | Valori non indovinabili da un generatore sicuro, almeno 128 bit | Parziale | `randomBytes` per token e IV; il nonce CSP viene da `randomUUID`, 122 bit casuali (C11). |
| V11.6.1 | Algoritmi approvati per generare chiavi e firme | Non applicabile | Il gestionale non genera chiavi asimmetriche né firme: le chiavi JWT sono di Supabase; le chiavi simmetriche si generano con `openssl rand` (DA_FARE 6). |

### V12 Comunicazioni sicure

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V12.1.1 | Solo TLS 1.2 e 1.3 | Configurazione | Piattaforma: TLS di Vercel (browser) e di Supabase (API e database). Controllo nel §7. |
| V12.1.2 | Solo suite di cifratura raccomandate | Configurazione | Piattaforma, come sopra. |
| V12.1.3 | Certificati client mTLS verificati | Non applicabile | Niente mTLS. |
| V12.2.1 | TLS per tutto il traffico esterno, senza ripiego in chiaro | Fatto | HSTS (`next.config.ts`) e `upgrade-insecure-requests` nella CSP di produzione (`src/proxy.ts`). |
| V12.2.2 | Certificati pubblicamente fidati | Configurazione | Certificato di Vercel per `app.ragonigroup.com` (DA_FARE 7). |
| V12.3.1 | TLS su tutte le connessioni in entrata e in uscita | Parziale | Database sempre con TLS (`ssl` in `postgres.ts`); Supabase via HTTPS, ma `z.url()` in `ambiente.ts` accetterebbe anche `http://` (C22). |
| V12.3.2 | Il client TLS verifica il certificato del server | Parziale | Verso il database il certificato si verifica solo con `DATABASE_CA_CERT`; senza, `rejectUnauthorized: false` (C3). Le chiamate HTTPS a Supabase lo verificano (Node). |
| V12.3.3 | TLS tra servizi HTTP interni | Non applicabile | Nessun servizio interno: il server parla solo con Supabase, in HTTPS. |
| V12.3.4 | Certificati fidati tra servizi interni, con CA specifiche | Parziale | Il database usa la CA di Supabase: va fidata solo quella con `DATABASE_CA_CERT` (DA_FARE 5), che il codice tratta come facoltativa (C3). |

### V13 Configurazione

Con chi parla il gestionale (V13.1.1):

- Browser e gestionale: HTTPS su Vercel (`app.ragonigroup.com`, funzioni in `fra1`).
- Gestionale e Postgres di Supabase: pooler sulla porta 6543, utente `gestionale_server`, TLS (D-003,
  DA_FARE 5).
- Gestionale e Supabase Auth: HTTPS, chiave pubblicabile e cookie della persona; chiave segreta per
  inviti, azzeramento della MFA, cancellazione di utenti.
- Gestionale e Supabase Storage: HTTPS con la chiave segreta; il browser scarica e carica solo con link
  firmati (CSP: `connect-src`, `img-src`, `media-src` verso Supabase).
- Vercel Cron e `/api/conservazione`: ogni notte alle 3:17 UTC, con `CRON_SECRET` (`vercel.json`).
- Client MCP (Claude) e `/api/mcp`: token personale (DA_FARE 17).
- Supabase Auth e server di posta (SMTP) per inviti e recupero (DA_FARE 4).
- Nient'altro: il server non chiama altri indirizzi; l'invio vero allo SDI non è collegato (DA_FARE 11).

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V13.1.1 | Documentate tutte le comunicazioni, anche verso servizi esterni | Fatto | Paragrafo qui sopra. |
| V13.2.1 | Comunicazioni tra componenti con account di servizio o credenziali brevi | Parziale | Credenziali statiche: password di `gestionale_server`, chiave segreta di Supabase, `CRON_SECRET`; nessuna rotazione periodica (C20). |
| V13.2.2 | Minimo privilegio tra i componenti | Parziale | `gestionale_server` da solo non legge niente e prende il ruolo della persona (D-003), ma può prendere anche `service_role`, che salta la RLS; usato in pochi punti (`servizio(` in `accesso.ts`, `api/conservazione`, autenticazione MCP, `api/salute`, demo) (C20). |
| V13.2.3 | Nessuna credenziale predefinita | Fatto | Segreti obbligatori da variabili d'ambiente (schema in `ambiente.ts`); il segreto fisso della demo vale solo in demo. |
| V13.2.4 | Elenco ammesso delle risorse esterne | Fatto | Il server parla solo con Supabase (indirizzo da configurazione); nessuna richiesta verso indirizzi degli utenti; nel browser la CSP ammette solo `'self'` e Supabase. |
| V13.2.5 | Server con elenco ammesso delle destinazioni in uscita | Parziale | Nessun filtro di rete in uscita sulle funzioni Vercel; compensato dal codice, che non chiama indirizzi scelti dagli utenti. |
| V13.3.1 | Segreti in un sistema di gestione dei segreti | Configurazione | Variabili d'ambiente di Vercel e copia nel gestore di password (DA_FARE 5, 6, 7). |
| V13.3.2 | Accesso ai segreti con minimo privilegio | Configurazione | Chi entra nei pannelli di Vercel, Supabase e GitHub, e con quale MFA: manca in DA_FARE (K5). |
| V13.4.1 | Nessun metadato del controllo versione pubblicato | Configurazione | Piattaforma: Vercel pubblica solo il risultato del build. Controllo nel §7. |
| V13.4.2 | Modalità di debug spente in produzione | Fatto | Demo bloccata (`next.config.ts`, `modalitaDemo()`); campionario `src/app/kit/` spento in produzione (`kitAttivo()`, salvo `GESTIONALE_KIT=1`, K9). |
| V13.4.3 | Nessun elenco delle cartelle | Configurazione | Piattaforma: né Next.js né Vercel elencano le cartelle. Controllo nel §7. |
| V13.4.4 | Metodo TRACE non supportato | Configurazione | Piattaforma (Vercel). Controllo nel §7. |
| V13.4.5 | Documentazione e monitoraggio non esposti | Fatto | `/api/salute` risponde solo con lo stato e `no-store`; nessuna documentazione delle API pubblicata; elenco degli strumenti MCP solo con un token valido. |

### V14 Protezione dei dati

Classificazione applicata dal codice (V14.1.1, V14.1.2):

| Livello | Dati | Protezione |
|---|---|---|
| Riservati cifrati | Codice fiscale, IBAN, dati del documento d'identità (`contatti_riservati`) | AES-256-GCM; solo amministratori con MFA (policy `contatti_riservati_admin`, 0005); ogni lettura registrata (`esportazione_dati`, «lettura dati riservati», `riservati.ts`) |
| Riservati interni | Offerta massima, prezzo limite, Note mie (0030); registro attività | Solo amministratori e soci con MFA; le Note mie non escono dal canale MCP |
| Personali | Nomi, recapiti e indirizzi in rubrica; documenti caricati, comprese le scansioni dei documenti d'identità | RLS per ruolo; bucket privato; mascherati «***» nel registro (0024); esportabili e cancellabili (privacy) |
| Credenziali | Password e segreti TOTP (solo in Supabase), token MCP (solo SHA-256), segreti d'ambiente (Vercel) | Mai nel database del gestionale in chiaro; mai nei registri |
| Conservazione | Vedi §2, riga «tempi di conservazione» | Valori d'esempio da confermare (0011, DA_FARE 12) |

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V14.1.1 | Dati sensibili identificati e classificati | Fatto | Tabella qui sopra, presa da migrazioni e codice. |
| V14.1.2 | Requisiti di protezione per ogni livello | Parziale | Scritti nella tabella; i tempi di conservazione sono d'esempio, «da confermare con l'avvocato» (0011, DA_FARE 12). |
| V14.2.1 | Dati sensibili nel corpo o nelle intestazioni, non nell'URL | Fatto | Moduli in POST; `token_hash` degli inviti mandato con un pulsante in POST (D-024); token MCP nell'intestazione `Authorization`. Eccezioni di breve durata: link delle email di Supabase e link firmati di Storage (quelli per caricare valgono 2 ore, C26). La ricerca globale mette i termini nell'URL (`/cerca?q=`, `src/app/(interno)/cerca/page.tsx`), quindi nei log di Vercel: nomi e indirizzi, non credenziali. |
| V14.2.2 | Niente dati sensibili nelle cache dei server | Parziale | `cache-control: no-store` su `apri`, `conservazione`, `salute`, MCP; le pagine si affidano al comportamento di Next.js per le pagine dinamiche, da controllare (§7, C14). |
| V14.2.3 | Niente dati sensibili a terzi, come i tracciatori | Fatto | Nessuno strumento di analisi o tracciamento (ricerca nel codice); la CSP blocca script di terzi. |
| V14.2.4 | Controlli sui dati sensibili secondo il livello | Parziale | Cifratura, RLS e mascheramento ci sono; le scansioni dei documenti d'identità non sono cifrate dal gestionale (C6); conservazione solo per richieste, iscritti, tentativi e contatori (0010). |
| V14.3.1 | Dati tolti dal browser all'uscita (Clear-Site-Data) | Parziale | L'uscita cancella i cookie di sessione; manca `Clear-Site-Data` (C14). Il gestionale non usa la memoria del browser. |
| V14.3.2 | Intestazioni anti-cache sui dati sensibili | Parziale | Come V14.2.2. |
| V14.3.3 | Niente dati sensibili nella memoria del browser, salvo i token | Fatto | Nessun uso di localStorage, sessionStorage o IndexedDB; cookie: sessione (HttpOnly; con i token contiene anche i dati dell'utente di Supabase, come email e fattori MFA) e `flash`. Non c'è un cookie della lingua: si salva nel profilo. |

### V15 Codifica e architettura sicure

Funzioni pesanti (V15.1.3): verifica di password e codici (Supabase, con i limiti del V6); PDF con
`pdf-lib` (riepiloghi); validazione dell'XML FatturaPA con `xmllint-wasm` in un worker, caricato solo
quando serve; caricamenti fino a 50 MB, che vanno direttamente in Storage ma alla conferma il server
rilegge interi in memoria (C26);
esportazione privacy (solo amministratori); server MCP (120 richieste al minuto, 256 KB per richiesta);
pulizia di conservazione (una volta al giorno). Il pool ha al massimo 4 connessioni per istanza
(`postgres.ts`). PDF, XML ed esportazioni non hanno un limite di frequenza (C13).

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V15.1.1 | Tempi di correzione delle dipendenze vulnerabili documentati | Parziale | Il CI blocca le vulnerabilità alte e critiche (`npm audit --omit=dev --audit-level=high` in `controlli.yml`); mancano tempi scritti per le altre (C21). |
| V15.1.2 | Inventario delle librerie (SBOM) | Parziale | `package-lock.json` elenca tutte le versioni; mancano un SBOM e l'indicazione dei componenti più rischiosi (C21). |
| V15.1.3 | Documentate le funzioni pesanti e come proteggerle | Parziale | Paragrafo qui sopra; per PDF, XML ed esportazioni manca una protezione dedicata. |
| V15.2.1 | Nessun componente oltre i tempi di correzione | Fatto | `npm audit --omit=dev --audit-level=high`: 0 vulnerabilità il 10/12/2026; blocco nel CI. |
| V15.2.2 | Difese per le funzioni pesanti | Parziale | Limiti su accesso, MCP, corpo delle richieste e file; niente limiti su PDF, esportazioni, azioni e token MCP non validi (C13); la conferma dei caricamenti legge tutto il file in memoria (C26). |
| V15.2.3 | In produzione solo le funzioni necessarie | Fatto | Demo bloccata, `/kit` spento, `api/archivio` risponde 404 fuori dalla demo, prove fuori dalle rotte. |
| V15.3.1 | Restituiti solo i campi necessari | Parziale | Le query elencano le colonne; sette `select *` o `r.*` (sottoquery con colonne già scelte, registro, esportazione privacy). Non ho controllato file per file cosa arriva ai componenti del browser. |
| V15.3.2 | Il backend non segue redirect verso URL esterni | Non applicabile | Il server non chiama URL esterni, solo il proprio progetto Supabase. |
| V15.3.3 | Protezione dal mass assignment | Fatto | Ogni azione valida con uno schema solo i campi previsti; colonne da elenchi chiusi (`sql.colonna`). |
| V15.3.4 | IP originale preso da campi fidati | Configurazione | Piattaforma: `x-real-ip` lo scrive Vercel e il codice lo legge per primo (`accesso.ts`). Da rivedere se si lascia Vercel. |
| V15.3.5 | Tipi corretti e confronti stretti | Fatto | TypeScript `strict` e `noUncheckedIndexedAccess` (`tsconfig.json`), Zod; `==` solo per il confronto con `null`. |
| V15.3.6 | Codice protetto dal prototype pollution | Parziale | `campiDa` (`src/server/moduli/azioni.ts`) mette chiavi scelte dall'utente in un oggetto `{}`; effetto pratico non trovato (C16). |
| V15.3.7 | Difese dalla HTTP parameter pollution | Fatto | `campiDa` raccoglie i valori ripetuti in un array, che gli schemi dei campi singoli rifiutano; le azioni leggono solo il corpo del modulo. |

### V16 Registri ed errori

Cosa si registra (V16.1.1):

- **Registro attività** (`public.registro`, 0004; MODELLO_DATI §4.1): ogni inserimento, modifica e
  cancellazione delle tabelle con il trigger `registra_modifica` (colonne personali mascherate «***»,
  0024, D-045), più gli eventi ammessi da `registra_evento` (accesso, accesso negato, uscita, uscita
  ovunque, MFA attivata e verificata, password cambiata, inviti, token creati e revocati, esportazione e
  cancellazione dati, file scaricato, importazione, blocco, MFA azzerata). Colonne: `quando`,
  `utente_id`, `ruolo`, `canale` (web, mcp, sistema), `tabella`, `riga_id`, `azione`, `evento`, `prima`,
  `dopo`, `impronta`. Lo leggono solo amministratori e soci con MFA. Non si cancella mai (domanda aperta
  all'avvocato, DA_FARE 12).
- **Tentativi d'accesso** (`tentativi_accesso`): impronte HMAC di email e IP, fase ed esito; solo
  `service_role`; cancellati dopo 90 giorni.
- **Log dell'applicazione**: `console.error` con solo codice SQLSTATE e nome del vincolo
  (`src/server/db/errori.ts`), solo il nome dell'errore per le azioni (`messaggioDa` in
  `src/server/moduli/azioni.ts`) ed errori del server, nei log di Vercel (durata secondo il piano).
- **Log di Supabase** (Auth, Postgres, API): gestiti dalla piattaforma.
- Mai registrati: password, codici, token, contenuti dei file, dati cifrati in chiaro.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V16.1.1 | Inventario dei registri | Fatto | Paragrafo qui sopra. |
| V16.2.1 | Ogni voce con quando, dove, chi e cosa | Fatto | Colonne del registro (0004). Niente indirizzo IP, per scelta. |
| V16.2.2 | Orologi sincronizzati, orari in UTC o con fuso | Fatto | `quando timestamptz default clock_timestamp()` dal database (0004). |
| V16.2.3 | Registri scritti solo dove documentato | Fatto | Registro nel database e log di Vercel, come sopra. |
| V16.2.4 | Registri leggibili e correlabili | Fatto | Tabella SQL con colonne fisse e dettagli JSON; pagina del registro per amministratori e soci. |
| V16.2.5 | Dati sensibili registrati secondo il loro livello | Fatto | Mascheramento «***» (`registra_modifica`, 0004 e 0024; D-045); `console.error` solo con codici (`errori.ts`). Prova in `regole.test.ts`. |
| V16.3.1 | Registrate le operazioni d'autenticazione riuscite e fallite | Parziale | Eventi d'accesso, uscita, MFA e blocco; ogni tentativo in `tentativi_accesso`. Non vanno nel registro i singoli codici sbagliati né i token MCP rifiutati (C9). |
| V16.3.2 | Registrati i tentativi negati dalle autorizzazioni | Da fare | Né i rimandi di `richiedi*`, né i rifiuti della RLS, né i 403 del proxy lasciano traccia (C9). |
| V16.3.3 | Registrati gli eventi di sicurezza e i tentativi d'aggirarli | Parziale | Eventi documentati sì; origine rifiutata, token non valido e firma di sessione non valida no (C9, C29); le violazioni della CSP non arrivano da nessuna parte (C30). |
| V16.3.4 | Registrati errori inattesi e guasti dei controlli | Parziale | `console.error` in `db/errori.ts`; gli errori del server finiscono nei log di Vercel. Ma `messaggioDa` (`src/server/moduli/azioni.ts`) registra solo il nome dell'errore, gli errori di Storage e di Auth diventano un `Error` generico senza la causa, e una sessione con firma non valida (`leggiSessione`) non lascia traccia (C29). |
| V16.4.1 | Dati codificati nei registri (niente log injection) | Fatto | Valori in colonne e JSON, mai concatenati in righe di testo. |
| V16.4.2 | Registri protetti da accesso e modifiche non autorizzati | Parziale | Sola aggiunta anche per il proprietario (`registro_immutabile`, 0004), lettura solo amministratori e soci con MFA, catena verificabile; prove in `regole.test.ts`. Ma ogni utente autenticato può aggiungere eventi con `registra_evento` (C1), e il proprietario del database può spegnere il trigger e ricalcolare la catena, che non ha chiave (C27). |
| V16.4.3 | Registri mandati a un sistema separato | Configurazione | Nessun invio fuori dal database: manca in DA_FARE (K6). |
| V16.5.1 | Messaggio generico per errori inattesi | Fatto | `errori.ts`, `MESSAGGI` in `accesso.ts`, `src/app/global-error.tsx`, `src/app/(interno)/error.tsx` (solo un codice, `src/lib/errore-pagina.ts`). |
| V16.5.2 | Funzionamento sicuro se un servizio esterno non risponde | Fatto | Errori di database e Supabase diventano un messaggio generico e la transazione si annulla; l'accesso fallisce chiuso. Effetto da correggere: un errore di Supabase Auth (429, 5xx) conta come password sbagliata e può bloccare l'email (C25). |
| V16.5.3 | Fallimento sicuro, mai «aperto» | Parziale | Quasi ovunque si fallisce chiusi; eccezione: senza `DATABASE_CA_CERT` la connessione al database parte senza verificare il certificato (C3). |

### V17 WebRTC

Il gestionale non usa WebRTC: niente audio, video o chiamate in tempo reale.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V17.1.1 | TURN solo verso indirizzi IP non riservati | Non applicabile | Niente WebRTC. |
| V17.2.1 | Chiave del certificato DTLS gestita secondo la politica | Non applicabile | Niente WebRTC. |
| V17.2.2 | Media server con suite DTLS approvate | Non applicabile | Niente WebRTC. |
| V17.2.3 | Autenticazione SRTP verificata sul media server | Non applicabile | Niente WebRTC. |
| V17.2.4 | Media server resistente a pacchetti SRTP malformati | Non applicabile | Niente WebRTC. |
| V17.3.1 | Server di segnalazione resistente alle inondazioni | Non applicabile | Niente WebRTC. |
| V17.3.2 | Server di segnalazione resistente a messaggi malformati | Non applicabile | Niente WebRTC. |

## 5. Lacune e piano

Nessuna correzione è stata fatta nel codice con questo documento: qui c'è solo il piano. C23–C30 e
K10–K11 vengono dalla revisione del 10/12/2026; C23 e C24, di gravità media, sono messe dopo C7.

### 5.1 Nel codice, in ordine di rischio

| N. | Gravità | Problema | Cosa fare e dove | ASVS |
|---|---|---|---|---|
| C1 | media | `registra_evento` si può eseguire da ogni utente autenticato (`grant … to authenticated` in 0004 e 0012). Chi ha un account può chiamarla direttamente con il proprio token (Data API di Supabase) e scrivere eventi finti a proprio nome, per esempio `cancellazione_dati`, fino a 4000 byte l'uno, nel registro che non si cancella più. Ogni scrittura prende il blocco del registro, quindi tante chiamate rallentano tutti. | Nuova migrazione: in `registra_evento` rifiutare le chiamate senza il claim `canale`, che mette solo il server (D-003), e limitare la frequenza per persona; in alternativa revocare a `authenticated` e scrivere gli eventi con l'identità di servizio da `src/server/auth/accesso.ts`. Prova in `test/db/regole.test.ts`. | V16.4.2 |
| C2 | media | Il database accetta richieste dirette con il token Supabase della persona (Data API e GraphQL): valgono RLS, grant e vincoli, ma non gli schemi Zod né i controlli del server. Il gestionale non usa questa via. Con la stessa chiave pubblicabile si chiama anche Supabase Auth: i tentativi di password e di codice fatti lì non passano dal blocco né dal limite per IP del gestionale (via 8 del V6). Oggi la chiave sta solo sul server, ma Supabase non la considera segreta. | Nuova migrazione: `ruolo_attivo()` ed `e_admin()` (0004) restituiscono `null`/`false` se manca il claim `canale`, così le richieste dirette non vedono niente; identità «token Supabase senza canale» in `permessi.test.ts`. Configurazione: K1, K10, K11. | V8.3.1, V2.2.2, V4.3.1, V6.3.1, V6.3.4 |
| C3 | media | Senza `DATABASE_CA_CERT` la connessione al database è cifrata ma non verifica il certificato (`rejectUnauthorized: false` in `src/server/db/postgres.ts`): chi sta sulla rete tra Vercel e Supabase potrebbe leggere password e dati. | In produzione rendere obbligatorio `DATABASE_CA_CERT` (`src/server/ambiente.ts`) e fermare l'avvio se manca (`postgres.ts`). Configurazione: DA_FARE 5, punto 3 (K4). | V12.3.2, V12.3.4, V16.5.3 |
| C4 | media | Le sessioni non scadono: chi trova un computer o un telefono con il gestionale aperto entra senza limiti di tempo. | Decidere e scrivere qui i valori (per esempio quelli di NIST SP 800-63B per AAL2: 30 minuti d'inattività, 12 ore al massimo). Nel codice: in `src/proxy.ts` confrontare l'ora dell'accesso della sessione e un cookie d'ultima attività, poi uscire. Oppure K2. | V7.1.1, V7.3.1, V7.3.2 |
| C5 | media | MFA facoltativa per collaboratori, investitori e clienti: con la sola password vedono cantieri, documenti e posizioni d'investimento. | Scelta da fare con Luca: seconda verifica obbligatoria per tutti (`richiediUtente` in `src/server/contesto.ts` e `ruolo_attivo()` in una nuova migrazione), oppure motivazione e compensazioni scritte qui. In tutti e due i casi, a chi l'ha attivata il codice va chiesto in base a dati verificati, non al cookie (C23). | V6.3.3 |
| C6 | media | La rotazione della chiave non si può completare: `ricifraTutto` (`src/server/riservati.ts`) non la chiama nessuna pagina né comando. Le scansioni dei documenti d'identità caricate come file non sono cifrate dal gestionale, mentre DA_FARE 6 dice che la chiave cifra i «documenti d'identità». | Azione in Impostazioni, solo amministratore con MFA e con evento nel registro, che lancia `ricifraTutto` e mostra le righe per `chiave_versione`; prova in `test/db`. Per le scansioni: cifrarle prima del caricamento, oppure accettare la cifratura a riposo di Supabase e correggere il testo di DA_FARE 6. | V11.1.1, V14.2.4 |
| C7 | media | Password comuni o già violate accettate; tra le parole vietate c'è solo l'email. | K3; oppure, in `controllaPassword` (`src/server/auth/accesso.ts`), un elenco delle password più comuni (almeno 3000) e delle parole di contesto (ragoni, ragonigroup, gestionale, renovation, nome e cognome della persona). | V6.2.4, V6.2.12, V6.1.2, V6.2.11 |
| C23 | media | `mfaAttiva` (`leggiSessione` in `src/server/auth/supabase.ts`) viene da `getAuthenticatorAssuranceLevel()` chiamata senza token: `@supabase/auth-js` 2.120 conta allora i fattori in `session.user.factors`, cioè nei dati dell'utente scritti nel cookie, che non sono firmati (lo è solo il token d'accesso, controllato da `getClaims()`). Chi ha la password di un collaboratore, investitore o cliente che ha attivato la MFA entra, toglie i fattori dal proprio cookie e passa senza codice: `richiediUtente` non lo manda a `/accesso/verifica` e il database non chiede `aal2` a questi ruoli. Lo stesso dato decide se `scegliPassword` chiede il codice e se `/accesso/mfa` lascia aggiungere un'altra app: per amministratori e soci restano il database e i controlli di Supabase, da provare (§7, punti 16 e 17); se Supabase lasciasse aggiungere l'app, la gravità sarebbe alta. | Calcolare `mfaAttiva` da dati verificati: `getAuthenticatorAssuranceLevel(token)` con il token già verificato (chiede l'utente a Supabase), oppure una colonna `profili.seconda_verifica` scritta da `confermaAttivazione` e azzerata da `azzeraSecondaVerifica`, letta da `richiediUtente` e, con una nuova migrazione, da `ruolo_attivo()`, così vale anche nel database. Stesso controllo in `passoMfa`. Prove: identità «investitore con MFA a `aal1`» in `test/db/permessi.test.ts`; e2e con il cookie modificato. | V6.3.3, V6.4.3, V6.8.4, V7.5.1 |
| C24 | media | La password si cambia senza quella attuale da qualunque sessione. `scegliPassword` (`/accesso/nuova-password/scegli`) e `accettaInvito` (`/accesso/invito/password`) chiedono solo che ci sia una sessione, non che venga dal link dell'email. `accettaInvito` cambia la password anche a chi ha già un profilo e nessun invito (`if (!invito && !esistente)`), senza chiedere il codice e senza `esciAltrove()`. Chi ruba una sessione, o trova un computer aperto, cambia la password e lascia fuori la persona; con `scegliPassword` chiude anche le sue altre sessioni. Con la registrazione accesa in Supabase e senza conferma dell'email, chi si registra con l'email di un invito in attesa prenderebbe l'invito. | Accettare le due azioni solo subito dopo il link: cookie HttpOnly firmato con `GESTIONALE_SEGRETO`, legato all'utente e valido 15 minuti, scritto da `apriRecupero` e `apriInvito` (`src/app/accesso/azioni.ts`) dopo `apriDaLink`, e controllato in `scegliPassword` e `accettaInvito` (non nelle pagine: le Server Actions si chiamano anche da fuori); oppure metodo e ora nel claim `amr` del token verificato. In `accettaInvito`, se il profilo esiste già, niente cambio di password; dopo ogni cambio `esciAltrove()`. Prove e2e per le due azioni con una sessione normale. | V6.2.3, V6.3.4, V7.4.3, V7.5.1 |
| C8 | bassa | Dopo «Esci» il token d'accesso già emesso vale fino alla scadenza (1 ora con le impostazioni predefinite) se il progetto usa chiavi JWT asimmetriche, perché `getClaims()` lo verifica senza chiedere a Supabase. Serve un cookie rubato prima dell'uscita. | Controllare che la sessione del token esista ancora (`getUser()` nelle operazioni sensibili, o una funzione `security definer` su `auth.sessions`), oppure accorciare la durata dei JWT (K2). | V7.4.1 |
| C9 | bassa | Il registro non riceve autorizzazioni negate (`richiedi*`, RLS, 403 del proxy), singoli codici TOTP sbagliati, token MCP rifiutati. | Eventi nuovi (es. `permesso_negato`, `origine_rifiutata`, `token_rifiutato`) con un limite di frequenza; per i 403 del proxy almeno una riga nei log. | V16.3.1, V16.3.2, V16.3.3 |
| C10 | bassa | Cookie di sessione senza prefisso `__Host-`: un sottodominio compromesso potrebbe impostare cookie per il gestionale. | `cookieOptions.name` con prefisso `__Host-` in `createServerClient` (`src/server/auth/supabase.ts`, `src/proxy.ts`); al cambio tutti escono una volta. | V3.3.1, V3.3.3 |
| C11 | bassa | Nonce della CSP da `randomUUID`: 122 bit casuali (`src/proxy.ts`). | 16 byte da `crypto.getRandomValues` (o `randomBytes`) in base64. | V11.5.1 |
| C12 | bassa | Le richieste con intestazione di prefetch saltano il proxy (`matcher` in `src/proxy.ts`): niente CSP, controllo d'origine e rinnovo della sessione. `frame-ancestors` manca sui file statici e sui 403 del proxy. | Limitare l'eccezione alle GET (controllo del metodo dentro il proxy); aggiungere `Content-Security-Policy: frame-ancestors 'none'` per `/:path*` in `next.config.ts`. | V3.4.6, V4.1.3 |
| C13 | bassa | Nessun limite di frequenza su azioni del server, PDF, esportazioni e caricamenti; i file caricati direttamente e mai confermati restano nel bucket. | Limite per persona con `consuma_frequenza` nelle azioni pesanti; pulizia notturna dei file senza documento più vecchi di un giorno. | V2.4.1, V2.3.2, V15.2.2 |
| C14 | bassa | All'uscita manca `Clear-Site-Data`; il `no-store` delle pagine dipende da Next.js. | `Clear-Site-Data: "cache", "cookies", "storage"` nella risposta di `src/app/esci/route.ts`; se il §7 mostra pagine senza `no-store`, metterlo nel proxy. | V14.3.1, V14.3.2, V14.2.2 |
| C15 | bassa | Mancano prove automatiche per il blocco dopo 5 errori e per il controllo d'origine; la prova della CSP nel browser usa la CSP di sviluppo (`playwright.config.ts` avvia `next dev` in demo). Il conteggio degli errori per email non è atomico. | Prove Vitest per `accesso.ts` (blocco) e `src/proxy.ts` (403 e CSP con `NODE_ENV=production`); conteggio per email con `consuma_frequenza`. | V6.3.1, V3.5.1, V3.4.3 |
| C16 | bassa | `campiDa` (`src/server/moduli/azioni.ts`) usa un oggetto `{}` con chiavi scelte dall'utente: un campo `__proto__` ripetuto cambia il prototipo di quell'oggetto. | `Object.create(null)` o `Map`, e scartare `__proto__`, `constructor`, `prototype`. | V15.3.6 |
| C17 | bassa | Il gestionale ammette password fino a 128 caratteri; bcrypt di Supabase considera al massimo 72 byte. | Limite di 72 byte UTF-8 in `controllaPassword`, oppure verifica del comportamento di Supabase. | V6.2.8 |
| C18 | bassa | Manca «Esci» in `/accesso/mfa`; manca l'elenco delle sessioni; l'amministratore non ha un comando per chiudere le sessioni di una persona o di tutti; investitori e clienti non hanno cambio password né «Esci da tutti i dispositivi» (in costruzione). | Pulsante in `src/app/accesso/mfa/page.tsx`; funzione `security definer`, solo amministratore, che chiude le sessioni in `auth.sessions`; pagina profilo nell'area. | V7.4.4, V7.4.5, V7.5.2, V6.2.2 |
| C19 | bassa | Nessun antivirus sui file; l'importazione Excel (in costruzione) dovrà limitare dimensione decompressa e righe. | Scansione con un servizio in UE o rischio accettato per iscritto (i file li scaricano persone interne); limiti prima di aprire i file in `read-excel-file`. | V5.4.3, V5.2.3 |
| C20 | bassa | `gestionale_server` può prendere `service_role` (salta la RLS) e le credenziali tra componenti sono statiche. | Un ruolo Postgres dedicato con soli i grant che servono (tentativi, contatori, profili, inviti, token) al posto di `service_role`; rotazione come nel §6. | V13.2.1, V13.2.2 |
| C21 | bassa | Documenti mancanti: verifica dell'identità prima di azzerare la MFA, regole sui dati combinati, limiti di business, tempi di correzione delle dipendenze, SBOM; nessuna scansione dei segreti nel CI. | Aggiungerli qui o in DECISIONI; `npm sbom` nel CI; scansione dei segreti (gitleaks o quella di GitHub). | V6.4.4, V2.1.2, V2.1.3, V15.1.1, V15.1.2 |
| C22 | bassa | `NEXT_PUBLIC_SUPABASE_URL` accetta anche `http://` (`z.url()` in `src/server/ambiente.ts`). | In produzione solo `https://`. | V12.3.1 |
| C25 | bassa | `accedi` (`src/server/auth/supabase.ts`) restituisce `{ ok: false }` per qualunque errore di Supabase Auth, anche 429 e 5xx, e `accesso.ts` lo conta come password sbagliata. I limiti per IP di Supabase vedono gli indirizzi di Vercel, uguali per tutti: chi li esaurisce ferma l'accesso a tutti e fa bloccare per 15 minuti le email di chi riprova. | Distinguere il codice d'errore (conta solo `invalid_credentials`) e rispondere «servizio non disponibile, riprova tra poco»; una riga di log per i 429. | V6.3.1, V16.5.2 |
| C26 | bassa | Il link firmato per caricare vale 2 ore (`createSignedUploadUrl` in `src/server/archivio/index.ts` non ha un'opzione di durata), non i 300 s di `DURATA_LINK.carica`, e la ricevuta vale 15 minuti (`p.scade + 600_000` in `src/server/documenti.ts`), non 10. Se la conferma rifiuta e cancella il file, lo stesso link può caricarne un altro, che resta nel bucket senza documento e senza controlli. `confermaCaricamento` legge tutto il file (fino a 50 MB) in memoria per controllarne il contenuto. | Leggere solo la parte che serve al riconoscimento (per esempio un link firmato e l'intestazione `Range`); pulizia notturna dei file senza documento (C13), che copre anche i caricamenti tardivi; durate vere scritte nel V5. | V5.2.1, V15.2.2 |
| C27 | bassa | Il registro è in sola aggiunta per i ruoli dell'applicazione, ma il proprietario del database può spegnere `registro_immutabile` (`regole.test.ts` lo fa per provare la catena), cambiare righe e ricalcolare la catena, perché l'impronta SHA-256 non ha chiave: `verifica_registro()` non se ne accorgerebbe. | Un'ancora fuori dal database: il cron notturno (`/api/conservazione`) scrive nei log di Vercel l'ultima impronta e il numero di righe, oppure la copia separata di K6; in alternativa un HMAC con un segreto che il database non conosce. | V16.4.2, V16.4.3 |
| C28 | bassa | «Esci da tutti i dispositivi» (`esciOvunque`), cambio e recupero password e azzeramento della MFA (`azzeraSecondaVerifica`) non toccano i token MCP, che valgono fino a 366 giorni: chi ne ha copiato uno continua a usarlo. Li chiudono solo la revoca a mano e la sospensione (`src/server/moduli/impostazioni.ts`). | Revocare i token MCP della persona in `esciOvunque` (o chiedere se farlo), dopo ogni cambio di password e in `azzeraSecondaVerifica`, con evento nel registro. | V7.4.3, V7.5.2 |
| C29 | bassa | Log poveri: `messaggioDa` (`src/server/moduli/azioni.ts`) scrive solo il nome dell'errore; gli errori di Storage e di Auth diventano un `Error` generico e la causa si perde; una sessione con firma non valida (`leggiSessione`) torna `null` senza traccia. Un guasto o un attacco non si ricostruiscono dai log di Vercel. | Una funzione di log comune con codice, nome, origine (Storage, Auth, database) e id della richiesta, senza dati personali; una riga di log per firma non valida, 403 del proxy e 429. | V16.3.4, V16.3.3 |
| C30 | bassa | La CSP non ha `report-to` né `report-uri` (`src/proxy.ts`): una violazione in produzione (script bloccato, tentativo di XSS) non arriva a nessuno, e la prova nel browser usa la CSP di sviluppo (C15). | `report-to` verso una rotta `/api/csp` che scrive una riga di log con un limite di frequenza; per provare una modifica, prima `Content-Security-Policy-Report-Only`. | V3.4.3, V16.3.3 |

### 5.2 Configurazione di Luca

| N. | Gravità | Cosa fare | DA_FARE_LUCA |
|---|---|---|---|
| K1 | media | Spegnere la Data API di Supabase (o togliere `public` dagli schemi esposti): spegne anche GraphQL. Il gestionale non la usa. | manca |
| K2 | media | Durata delle sessioni: Authentication → Sessions (time-box e inactivity timeout, piano Pro) e durata dei JWT; decidere anche quante sessioni per persona. | manca |
| K3 | media | Attivare «leaked password protection» in Supabase Auth (piano Pro). | manca |
| K4 | media | Impostare `DATABASE_CA_CERT` in Vercel. | punto 5, passo 3 |
| K5 | media | MFA sugli account GitHub, Vercel e Supabase; elenco scritto di chi vede i segreti. | manca |
| K6 | bassa | Log drain di Vercel o copia periodica del registro in un posto separato. | manca |
| K7 | bassa | Provare il ripristino su staging, con la procedura del §6. | manca (il punto 13 copre i backup) |
| K8 | bassa | Verificare nel pannello che il progetto Supabase sia in una regione UE. | manca |
| K9 | bassa | Non impostare `GESTIONALE_KIT` in produzione. | manca (il punto 7 non lo cita) |
| K10 | media | Supabase → Authentication → Rate Limits: controllare i limiti per accessi e verifiche dei codici, che sono l'unica difesa per chi chiama Supabase Auth direttamente (via 8 del V6), e sceglierli bassi ma non tanto da fermare il gestionale, che arriva sempre dagli indirizzi di Vercel (C25). | manca |
| K11 | bassa | Trattare la chiave pubblicabile come riservata: solo nelle variabili del server, mai in codice del browser. Il punto 15 la porta nel build del sito: controllare che non finisca nelle pagine pubblicate. Se esce, crearne una nuova e revocare la vecchia. | manca (il punto 15 la usa) |

Già in DA_FARE_LUCA, prima del lancio: 1 (repository privato), 3 (migrazioni), 4 (registrazione
spenta, password minima 12, modelli d'invito e recupero, TOTP, SMTP), 5 (utente del database e
certificato), 6 (segreti e copia della chiave), 7 (progetto Vercel, dominio, niente demo, cron), 8
(primo amministratore), 12 (avvocato e DPA), 13 (backup). Dopo: 17 (Claude), 19 (HSTS preload), 20
(protezione dei rami), 22 (dopo una cancellazione).

### 5.3 Per i moduli in costruzione

- Ogni tabella nuova deve entrare nella matrice di `test/db/permessi.test.ts`: la prova fallisce se
  manca o se non ha la RLS. È la garanzia principale delle fondamenta.
- Ogni azione nuova deve chiamare `richiedi*` e leggere il modulo con `leggiModulo` e uno schema Zod.
- Le colonne personali nuove vanno aggiunte al mascheramento del registro (come 0024).
- `sql.grezzo` solo con testo fisso.
- Importazione: limiti su dimensione decompressa e numero di righe (C19).
- Area investitori e clienti: cambio password e «Esci da tutti i dispositivi» (C18).
- Ogni decisione di sicurezza (ruolo, MFA, permessi) si prende da dati verificati, cioè dai claim del
  token o dal database; mai dai dati dell'utente salvati nel cookie (C23).

## 6. Rotazione della chiave di cifratura

Dove era descritta: commento in testa a `src/server/cifratura.ts` (quattro passi) e funzione
`ricifraTutto` in `src/server/riservati.ts`; DA_FARE 6 rimanda qui.

Cosa è cifrato: solo `codice_fiscale_cifrato`, `iban_cifrato` e `documento_cifrato` di
`contatti_riservati` (0005). La colonna `chiave_versione` dice con quale chiave.

La variabile ha la forma `GESTIONALE_CHIAVI_CIFRATURA=1:<32 byte in base64>,2:<32 byte in base64>`. Il
gestionale cifra con il numero più alto (`versioneAttuale = Math.max(...)` in `cifratura.ts`) e legge
con tutte le chiavi presenti.

Passi:

1. Genera la chiave nuova sul tuo computer: `openssl rand -base64 32`.
2. Salvane una copia fuori da Vercel, accanto alla vecchia (DA_FARE 6).
3. Vercel → progetto del gestionale → Settings → Environment Variables →
   `GESTIONALE_CHIAVI_CIFRATURA`: aggiungi la nuova con il numero successivo, senza togliere la
   vecchia, per esempio `1:VECCHIA,2:NUOVA`. Rifai il deploy: le variabili valgono dal deploy
   successivo.
4. Da qui i dati nuovi o modificati usano la chiave 2; i vecchi si leggono ancora con la 1.
5. Ricifra i dati vecchi: `ricifraTutto` riscrive ogni riga con la chiave attuale. **Oggi nessuna
   pagina la chiama: questo passo richiede prima la correzione C6.**
6. Controlla nell'editor SQL di Supabase:
   `select chiave_versione, count(*) from public.contatti_riservati group by 1;`
   Deve restare solo la versione nuova.
7. Togli la vecchia (`2:NUOVA`) e rifai il deploy solo quando il controllo del passo 6 è a posto e
   nessuna copia di sicurezza che tieni contiene più dati cifrati con la vecchia (7 giorni con i backup
   del piano Pro; per le copie fatte a mano, finché le conservi). Fino ad allora la vecchia resta nel
   gestore di password.
8. Staging e produzione hanno chiavi diverse (DA_FARE 6): la rotazione si fa per ciascuno.

Quando: subito se la chiave può essere uscita (persona che lascia l'azienda e aveva accesso ai
pannelli, chiave vista o copiata, incidente di Vercel). Una cadenza fissa non è stata decisa (V11.1.1).

Gli altri segreti:

- `GESTIONALE_SEGRETO`: si cambia in Vercel e si rifà il deploy. Le firme e le impronte fatte con il
  valore vecchio non valgono più: ricevute dei caricamenti in corso (fino a 15 minuti) e impronte dei
  tentativi d'accesso, che ripartono da zero.
- `CRON_SECRET`: si cambia in Vercel; Vercel lo manda da solo al cron.
- Password di `gestionale_server`: `alter role gestionale_server with password '…';` nell'editor SQL,
  poi il nuovo `DATABASE_URL` in Vercel (DA_FARE 5).
- Chiave segreta di Supabase (`SUPABASE_SECRET_KEY`): se ne crea una nuova nel pannello di Supabase, la
  si mette in Vercel, poi si revoca la vecchia.

### Copie di sicurezza e ripristino

Backup: DA_FARE 13 (piano Pro con backup giornalieri tenuti 7 giorni, oppure `pg_dump` settimanale
cifrato e tenuto in UE; i file del bucket a parte).

Ripristino. **Procedura scritta qui, mai provata (K7).**

1. Piano Pro: Supabase → Database → Backups → scegli il giorno → ripristina. Il progetto resta fermo
   durante il ripristino e si perde quello che è stato scritto dopo il backup.
2. Copia fatta a mano: decifra il file (`gpg --decrypt`) su un computer sicuro e caricalo con l'utente
   `postgres` in un progetto vuoto nella stessa regione UE, seguendo la guida di Supabase per il
   ripristino da `pg_dump`. Se il progetto è nuovo, rifai i punti 5, 6 e 7 di DA_FARE_LUCA con gli
   stessi valori di `GESTIONALE_CHIAVI_CIFRATURA` (tutte le versioni presenti nella copia) e di
   `GESTIONALE_SEGRETO`.
3. Ricarica i file del bucket `archivio` dalla loro copia, con gli stessi percorsi.
4. Controlli: verifica della catena del registro (`verifica_registro()`, usata dalla pagina del
   registro, `src/server/moduli/impostazioni.ts`); apertura di una scheda con dati riservati (prova che
   la chiave è giusta); accesso di un amministratore con il codice.
5. Una copia vecchia può riportare i dati di persone cancellate dopo la data della copia: ripeti quelle
   cancellazioni (eventi `cancellazione_dati` nel registro; DA_FARE 22) e lancia la pulizia di
   conservazione (Impostazioni → Privacy → «Applica adesso»).

## 7. Come si verifica

### Prove automatiche

```bash
cd gestionale
npm ci
npm run lint && npm run tipi && npm run prova     # tutte le prove Vitest, database compreso (PGlite)
npm run prova:db                                   # permessi, regole e moduli del database
npx vitest run test/db/permessi.test.ts test/db/regole.test.ts test/db/moduli/privacy.test.ts
npx vitest run src/server/cifratura.test.ts src/server/archivio/riconosci.test.ts \
  src/server/ruoli.test.ts src/server/cron.test.ts src/server/auth/totp.test.ts src/lib/link.test.ts mcp
npm audit --omit=dev --audit-level=high            # atteso: 0 vulnerabilità alte o critiche
npm run prova:e2e                                  # Playwright; nel CI è «Gestionale nel browser»
```

Segreti nel repository (atteso: solo i segnaposto di `.env.example`, `docs/DA_FARE_LUCA.md` e di questo
documento, come nella ricerca del 10/12/2026 rifatta nella revisione):

```bash
git grep -nE 'sb_secret_|eyJhbGciOi[A-Za-z0-9_-]{20,}|BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|postgres(ql)?://[^:@/ ]+:[^@/ ]+@'
```

### Controlli a mano dopo il rilascio

1. Intestazioni di una pagina: `curl -sI https://app.ragonigroup.com/accesso`. Attesi:
   `content-security-policy` con `nonce-`, `'strict-dynamic'` e `frame-ancestors 'none'`, senza
   `unsafe-eval` né `unsafe-inline`; `strict-transport-security: max-age=63072000; includeSubDomains; preload`;
   `x-content-type-options: nosniff`; `x-frame-options: DENY`; `referrer-policy: same-origin`;
   `cache-control` con `no-store`. Ripeti: il nonce deve cambiare a ogni richiesta.
2. Richiesta da un'altra origine:
   `curl -s -D - -o /dev/null -X POST -H 'Origin: https://esempio.it' https://app.ragonigroup.com/esci`.
   Atteso `403`; controlla che anche qui ci siano HSTS e `nosniff`.
3. `curl -s -o /dev/null -w '%{http_code}\n' -X TRACE https://app.ragonigroup.com/`: mai 200.
4. `curl -s -o /dev/null -w '%{http_code}\n' https://app.ragonigroup.com/.git/config`: rimando ad
   `/accesso` o 404, mai 200 con contenuto.
5. `curl -s https://app.ragonigroup.com/api/salute`: solo `{"stato":"ok"}`.
6. `curl -s -o /dev/null -w '%{http_code}\n' https://app.ragonigroup.com/api/conservazione`: 404.
7. `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Authorization: Bearer rg_falso' https://app.ragonigroup.com/api/mcp`:
   401. Con GET: 405.
8. TLS: `nmap --script ssl-enum-ciphers -p 443 app.ragonigroup.com` (o SSL Labs): solo TLS 1.2 e 1.3.
9. Nel browser (strumenti per sviluppatori → cookie): `sb-…-auth-token` con HttpOnly, Secure,
   SameSite=Lax.
10. Con un utente di prova: 5 password sbagliate danno sempre lo stesso messaggio e poi il blocco per
    15 minuti; nel registro c'è `blocco_accesso`.
11. Un socio senza seconda verifica finisce su `/accesso/mfa`; un amministratore senza codice non vede
    dati.
12. Copia il cookie di sessione, esci, riusalo con curl: oggi funziona fino alla scadenza del token
    (C8); dopo la correzione deve fallire.
13. Data API (K1):
    `curl -s -o /dev/null -w '%{http_code}\n' "https://<ref>.supabase.co/rest/v1/profili?select=id" -H "apikey: <chiave pubblicabile>"`.
    Dopo K1 la Data API non deve rispondere con dati, neanche con il token di una persona.
14. Registro: verifica della catena dalla pagina del registro (`verifica_registro()`).
15. Pannello di Supabase: impostazioni di DA_FARE 4, regione UE (K8), backup attivi (DA_FARE 13).
16. MFA dal cookie (C23): con un investitore di prova che ha attivato la MFA, accedi con la password e
    fermati su `/accesso/verifica`; decodifica il cookie `sb-…-auth-token` (dopo `base64-`, a volte
    diviso in `.0` e `.1`), togli `factors` dai dati dell'utente, ricodificalo e apri `/area`. Oggi
    entra senza codice; dopo la correzione deve tornare a `/accesso/verifica`. Con un socio, nello
    stesso modo, `/accesso/mfa` non deve riuscire ad aggiungere un'altra app: Supabase deve
    rispondere con un errore di `aal2`.
17. Password senza quella attuale (C24): da una sessione normale apri `/accesso/nuova-password/scegli`
    e `/accesso/invito/password` e salva una password. Oggi la cambia; dopo la correzione deve
    rifiutare. Con la MFA attiva e i fattori tolti dal cookie (punto 16), Supabase deve rifiutare il
    cambio senza `aal2`.
18. Caricamento diretto (C26): prepara un caricamento, aspetta 20 minuti e manda il file con il link
    firmato. Oggi Storage lo accetta (il link vale 2 ore), la conferma è rifiutata e il file resta nel
    bucket senza documento; dopo la correzione non deve restare.
