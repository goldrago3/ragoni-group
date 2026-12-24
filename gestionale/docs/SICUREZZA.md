# Sicurezza del gestionale

Riferimento: **OWASP ASVS 5.0.0, livello 2** (comprende il livello 1): 253 requisiti.
Situazione all'**11 dicembre 2026**, ramo `gestionale-v1`.
Revisione indipendente dello stesso giorno, fatta sul codice: otto requisiti e tre righe del brief
scendono da Fatto a Parziale; lacune nuove C23–C30 e K10–K11 nel §5.
Poi il primo giro di correzioni, sempre il 10 dicembre (commit da `58fa00e` a `3e94de1`; scelte in
DECISIONI, D-049–D-051): chiuse C1, C3, C4, C7, C11, C12, C16, C17, C22 e C25, chiuse in parte C2,
C6, C9, C14, C15, C18 e C21, nuova C31. La sera, l'integrazione di rubrica e sopralluogo (`cd5bc94`,
migrazione 0035, D-052–D-054): V14.3.1 e V14.3.3 scendono da Fatto a Parziale, C13 e C26 sono chiuse
in parte, nuova C32. L'11 dicembre, area dell'investitore e cruscotto (`38086b6`, migrazione 0036)
e la loro integrazione (`ccac5f4`, senza migrazioni; D-055–D-057): V6.2.2 sale da Parziale a Fatto,
C18 si chiude ancora in parte, nuove C33, C34 e C35. Poi Ragoni Renovation e documenti, fatture e
scadenze (`f7ca9a6`, migrazioni 0039 e 0040) e la loro integrazione (migrazione 0041; D-058–D-060):
nessuno stato cambia, cambiano le righe; C6 si chiude ancora in parte, nuove C36 e C37. Ogni stato
cambiato l'ho ricontrollato sul codice; dove il codice non bastava ho lasciato lo stato di prima o
ho scritto Parziale.
Il 24 dicembre comincia il secondo giro di correzioni, dalla seconda verifica (`5982646`,
migrazione 0048, D-076): chiusa C23, chiusa in parte C8; V6.8.4 sale da Parziale a Fatto. Poi la
password scelta senza quella attuale (`e3a5782`, senza migrazioni, D-077): chiusa C24, V6.2.3 sale
da Parziale a Fatto; nuove C38 (le sessioni nate da un link dell'email) e K12 (un'impostazione di
Supabase). Poi le sessioni nate da un link (`73de7de`, D-078) e la sessione di prima all'accesso
(`cd93506`, D-079), senza migrazioni: chiuse C38 e C39, V6.4.3 sale da Parziale a Fatto; nuove C40
(attivare l'app di autenticazione non chiede di nuovo la password) e K13 (un'altra impostazione di
Supabase). Le altre lacune del secondo giro (C28, C31, C29, C30, C13, C40) sono ancora aperte.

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
- Il database risponde alle persone solo attraverso il server (0031, D-049): senza il claim `canale`, che mette solo il server, chi usa il proprio token di Supabase con la Data API non legge e non scrive niente, e non scrive eventi nel registro.
- Si entra solo su invito, con email e password. Amministratori e soci devono usare anche un codice TOTP, e il database stesso nega loro i dati senza la seconda verifica (`aal2`). Gli altri ruoli possono attivarla, e da quel momento il codice serve sempre: se la persona ha un'app di autenticazione lo dice Supabase Auth, non il cookie, e tra la password e il codice nemmeno il database le dà qualcosa (0048, D-076).
- A ogni richiesta il server prende nel database il ruolo della persona: le policy RLS valgono sempre. Ogni tabella ha la RLS e la policy `solo_dal_server`; una prova automatica controlla tutte le tabelle per 22 identità (sette con la sola password, con e senza l'app di autenticazione) e per un token di Supabase senza canale.
- Le pagine hanno una CSP con nonce, HSTS e `frame-ancestors 'none'`, che c'è anche sui file statici e sui rifiuti. I cookie di sessione sono HttpOnly, Secure e SameSite=Lax. Le modifiche che arrivano da un'altra origine sono rifiutate e lasciano una riga nei log.
- Le sessioni scadono dopo 60 minuti senza attività e comunque 12 ore dopo l'accesso. A ogni uscita, anche con la sessione già scaduta, il browser riceve `Clear-Site-Data` e toglie cache, cookie e memoria del sito; alla scadenza solo cache e cookie, perché le foto e le bozze del sopralluogo fatte senza rete restano a chi rientra (D-050, D-054).
- Accesso: blocco dopo 5 errori in 15 minuti per email, che le richieste in parallelo non scavalcano, e dopo 30 tentativi per IP, con messaggi uguali per ogni errore; se Supabase non risponde il tentativo non conta. Blocco e limiti valgono solo nel modulo del gestionale: chi chiama Supabase Auth direttamente con la chiave pubblicabile trova solo i limiti di Supabase (K10, K11). Senza la password attuale la password si sceglie solo nella sessione aperta da un link dell'email (invito o recupero), finché vale il permesso che il server scrive in quel momento, e poi si rientra con la password nuova (D-077). Nel gestionale si entra solo con una sessione nata dalla password: quella che il link di un'email apre serve a scegliere la password e a nient'altro, e chi rientra con la password chiude la sessione che il browser aveva prima (D-078, D-079).
- Password nuove: da 12 caratteri a 72 byte, non tra le 10.000 più usate, senza il nome dell'azienda, il nome della persona o la sua email (D-049).
- Codici fiscali, IBAN e dati dei documenti d'identità sono cifrati con AES-256-GCM; la chiave si cambia e i dati si ricifrano da Impostazioni → Chiavi di cifratura (§6).
- Il registro attività è in sola aggiunta, anche per il proprietario delle tabelle, con una catena di impronte SHA-256; gli eventi li scrive solo il server, anche codici sbagliati, token MCP rifiutati e pagine del ruolo sbagliato. Il proprietario può però spegnere il trigger e ricalcolare la catena, che non ha chiave (C27).
- I file stanno in un bucket privato, con link firmati da 1 a 10 minuti per aprirli ma di 2 ore per caricarli (C26), e tipo e dimensione controllati; i file mandati e mai confermati li toglie la pulizia notturna, dopo un giorno (0035). Le scansioni dei documenti d'identità le legge e le carica solo l'amministratore, e solo lui cancella documenti (0040). Claude entra con token personali (MCP) che hanno i permessi della persona.
- L'area dell'investitore (0036, D-055, D-057) mostra a ogni investitore solo le sue operazioni, i suoi movimenti, i suoi avvisi e i documenti segnati per lui: il contratto di un altro investitore della stessa operazione risponde 404 come un documento che non esiste. Le sue funzioni del database non danno niente senza il canale del server. Del codice fiscale l'area sa solo se c'è; dell'IBAN, se c'è e le ultime tre cifre. La richiesta dei propri dati vale una al giorno per persona. Investitori e clienti cambiano la password ed escono da tutti i dispositivi dal loro profilo.
- Ragoni Renovation e le fatture (0039, 0040, 0041; D-058–D-060): il cliente Renovation non legge la sua scheda di trattativa, e la nota interna delle fatture sta in una tabella che leggono solo gli interni. Il codice fiscale dei privati, per il file FatturaPA, lo legge solo l'amministratore. Il file si scarica controllato con lo schema ufficiale, come allegato e senza cache; l'invio allo SDI è ancora simulato. La ricerca globale trova anche offerte e incarichi, con i permessi di chi cerca. Esportazione e cancellazione dei dati di una persona coprono anche avvisi, note AI, offerte e incarichi.
- ASVS: su 253 requisiti, **118 Fatto, 37 Parziale, 4 Da fare, 18 Configurazione, 76 Non applicabile** (dopo la chiusura di C38 e C39, il 24 dicembre; dopo quella di C24, lo stesso giorno, erano 117 Fatto e 38 Parziale; dopo quella di C23 116 Fatto e 39 Parziale; dopo area dell'investitore e cruscotto, e uguali dopo Renovation e documenti, fatture e scadenze, erano 115 Fatto e 40 Parziale; dopo l'integrazione di rubrica e sopralluogo 114 e 41, dopo il primo giro di correzioni 116 e 39, prima 98 e 51). Nessuna lacuna di gravità alta confermata.
- Le lacune più importanti (gravità media), tutte aperte: MFA facoltativa per collaboratori, investitori e clienti (C5, da decidere: DA_FARE 21); password già violate non controllate finché Supabase non le controlla (K3); MFA sui pannelli di GitHub, Vercel e Supabase (K5); limiti di Supabase Auth per chi lo chiama direttamente (K10); password cambiabile senza quella attuale da chi chiama Supabase direttamente con il token di una sessione, finché l'impostazione non è accesa (K12; per le sessioni vecchie c'è anche K13, di gravità bassa). Le correzioni del primo giro e quelle del secondo sono nel §5.1.
- Fuori perimetro: il sito pubblico (Astro, `src/` alla radice), salvo il database condiviso; la configurazione delle piattaforme (Supabase, Vercel, GitHub), che sta in DA_FARE_LUCA ed è qui solo citata.
- Operazioni e cassa sono valutati per ciò che garantiscono le fondamenta. Rubrica e sopralluogo, chiusi dopo, anche per dati riservati, memoria del telefono, caricamenti e uscita (D-052–D-054). Area dell'investitore e cruscotto, chiusi l'11 dicembre, anche per isolamento tra investitori, risposte uguali per l'altrui e per l'inesistente, dati riservati del profilo, limite delle richieste dei dati e pagine d'errore (D-055–D-057). Ragoni Renovation e documenti, fatture e scadenze, chiusi l'11 dicembre, anche per scheda di trattativa e note interne fuori dalla vista del cliente, documenti d'identità solo per l'amministratore, file FatturaPA, ricerca globale e dati personali nell'esportazione e nella cancellazione (D-058–D-060). In costruzione, valutati solo per ciò che garantiscono le fondamenta: area del cliente, importazione, gestione del sito.

## 2. I requisiti del brief

| Requisito | Stato | Come e dove |
|---|---|---|
| CSP rigorosa con nonce | Fatto | `src/proxy.ts`: CSP nuova a ogni richiesta con un nonce di 16 byte casuali (`crypto.getRandomValues`), `'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-src 'none'`, `upgrade-insecure-requests`. `'unsafe-eval'` e `'unsafe-inline'` solo in sviluppo. Nessuno `style={{…}}` fuori da `/kit`. La CSP di produzione ha la sua prova (`src/proxy.test.ts`); la prova nel browser (`e2e/giro.ts`) gira ancora con la CSP di sviluppo (C15). Nessun `report-to`: le violazioni in produzione non si vedono (C30). |
| HSTS | Fatto | `next.config.ts`, per `/:path*`: `max-age=63072000; includeSubDomains; preload`. Iscrizione alla lista dei browser: DA_FARE 19. |
| frame-ancestors none | Fatto | `frame-ancestors 'none'` in ogni CSP del proxy (pagine, prefetch, 403) e, per i file statici che il proxy non vede, nella regola `SENZA_PROXY` di `next.config.ts`; in più `X-Frame-Options: DENY` ovunque. Prove: `src/proxy.test.ts`, `src/configurazione.test.ts`. |
| Cookie sicuri e HttpOnly | Fatto | `OPZIONI_COOKIE` in `src/server/auth/supabase.ts` e riscrittura in `src/proxy.ts`: `httpOnly: true`, `secure` in produzione, `sameSite: "lax"`, `path: "/"`; lo stesso per `rg_attivita`, il cookie firmato dell'ultima attività, e per `rg_permesso_password`, il permesso firmato di scegliere la password dopo un link dell'email (D-077). Manca il prefisso `__Host-` (C10). |
| Protezione CSRF | Fatto | `src/proxy.ts` risponde 403 a ogni metodo diverso da GET, HEAD, OPTIONS con `Origin` assente o diverso (tranne `/api/mcp`, che usa un token Bearer), con una riga nei log; l'intestazione del prefetch non salta più il controllo. Cookie `SameSite=Lax`; uscita solo in POST verso `/esci` (D-026, D-050). Prove in `src/proxy.test.ts`. |
| Limiti di frequenza su accesso e API | Parziale | Accesso: 5 errori in 15 minuti per email, contati sotto un lucchetto consultivo per email e fase, 30 tentativi per IP con `consuma_frequenza` (`src/server/auth/accesso.ts`, 0004; prova `test/db/accesso.test.ts`). Recupero: 3 per email, 10 per IP. `/api/mcp`: 120 richieste al minuto per token valido, poi 429 (`mcp/`, prova `mcp/strumenti.test.ts`). La richiesta dei propri dati dall'area: una al giorno per persona (0036). Mancano limiti per i token MCP ben formati ma non validi (401 senza limite, fino a quattro query ciascuno; si limita solo quanti ne vanno nel registro), per `/api/salute` e per le altre funzioni (C13); Supabase Auth chiamato direttamente ha solo i limiti di Supabase (K10, K11). |
| Messaggi d'errore uniformi | Fatto | `MESSAGGI` in `accesso.ts` (stesso messaggio per email sconosciuta e password sbagliata; prova `e2e/accesso.spec.ts`); errori del database tradotti in messaggi generici (`src/server/db/errori.ts`); pagine d'errore con solo un codice (`src/lib/errore-pagina.ts`); MCP: stesso 401 per token assente, sbagliato, scaduto o revocato. |
| Validazione con Zod lato server | Fatto | `leggiModulo` e `campiDa` (`src/server/moduli/azioni.ts`), campi comuni in `src/lib/moduli.ts` (prova `moduli.test.ts`), schemi dei moduli (es. `src/app/(interno)/cantieri/_lib/schemi.ts`), variabili d'ambiente in `src/server/ambiente.ts`. |
| Solo su invito, nessuna registrazione pubblica | Fatto | Nessuna pagina di registrazione. `accettaInvito` (`accesso.ts`) crea il profilo solo se c'è un invito valido per l'email della sessione (tabella `inviti`, 0004, scadenza 7 giorni). Senza profilo attivo non si vede niente (`ruolo_attivo()`). In Supabase la registrazione va spenta: DA_FARE 4. La password si sceglie solo nella sessione aperta dal link dell'invito, finché vale il permesso che il server scrive in quel momento, e solo per chi non ha ancora un profilo (`apriDaLink` in `accesso.ts`, `permesso-password.ts`, D-077; prove `test/db/accesso.test.ts`, `e2e/password.spec.ts`): una sessione nata in un altro modo non prende l'invito. |
| MFA TOTP obbligatoria per amministratori e soci, anche nelle policy (aal2) | Fatto | `ruolo_attivo()` ed `e_admin()` (0004, riscritte nella 0031 con il controllo del canale; `ruolo_attivo()` anche nella 0048) danno il ruolo ad amministratori e soci solo con `aal2`. `richiediUtente` (`src/server/contesto.ts`) manda a `/accesso/mfa` o `/accesso/verifica`. Prove: `admin_aal1` e `socio_aal1` in `test/db/permessi.test.ts`, `test/db/regole.test.ts`, `e2e/accesso.spec.ts`. TOTP attivo in Supabase: DA_FARE 4. Collaboratori, investitori e clienti che l'hanno attivata non la saltano: con la sola password il database dà loro il ruolo solo se il server dice che non hanno un'app (0048, D-076; prove `test/db/permessi.test.ts`, `test/db/sessioni.test.ts`, `e2e/accesso.spec.ts`). |
| Sessioni lato server con @supabase/ssr | Fatto | `createServerClient` in `src/server/auth/supabase.ts` e `src/proxy.ts` (rinnovo a ogni richiesta, firma controllata con `getClaims()`). Token solo in cookie HttpOnly; il browser non usa Supabase. Scadenza dopo 60 minuti senza attività e 12 ore dall'accesso, nel proxy e in `utenteCorrente` (`src/server/auth/scadenza.ts`, D-050). Il cookie porta anche i dati dell'utente (fattori MFA compresi), che non sono firmati: il server non li usa. Se la persona ha un'app di autenticazione lo dice il token firmato (`aal2`) oppure, con `aal1`, Supabase Auth interrogato con `getUser()` (D-076; prova `src/server/auth/supabase.test.ts`). |
| Blocco dopo tentativi falliti | Parziale | `accesso.ts`: dopo 5 errori in 15 minuti l'email è bloccata (evento `blocco_accesso`); password e codice contati a parte, sotto un lucchetto consultivo che le richieste in parallelo non scavalcano; limite per IP; i guasti di Supabase (rete, 429, 5xx) non contano (D-049). Prove: `test/db/accesso.test.ts`, `src/server/auth/supabase.test.ts`. Manca un blocco per chi chiama Supabase Auth direttamente, che trova solo i limiti di Supabase (K10, K11). |
| Uscita da tutti i dispositivi | Parziale | Pulsante nella pagina Sicurezza: POST `/esci` con `ovunque=1`, `signOut` globale (`esciOvunque` in `supabase.ts`) e `Clear-Site-Data` (prove `src/app/esci/route.test.ts`, `src/proxy.test.ts`, `e2e/accesso.spec.ts`, `e2e/uscita.spec.ts`). Investitori e clienti lo trovano in «Profilo e sicurezza» nell'area, dentro un dialogo di conferma (D-055). Il token d'accesso già emesso resta valido fino alla scadenza (C8); i token MCP della persona restano validi (C28); se Supabase non risponde, gli altri dispositivi restano dentro ma la pagina dice che sono usciti (C31); con la sessione già scaduta il pulsante pulisce questo dispositivo ma non chiude gli altri, e dopo l'accesso riporta a Sicurezza senza dire di ripetere (C31). |
| Ruoli e RLS su ogni tabella, controlli lato server, prova per tabella e ruolo | Fatto | RLS e grant uno per uno (0004 e seguenti), più la policy restrittiva `solo_dal_server` su ogni tabella (0031); `richiedi*` in ogni azione del server. `test/db/permessi.test.ts` prova lettura, inserimento, modifica e cancellazione per ogni tabella e 22 identità, più un token di Supabase senza canale che non vede niente, e fallisce se una tabella non è nella matrice, non ha la RLS o non ha `solo_dal_server`. |
| Un investitore non vede mai i dati di un altro | Fatto | Policy RLS sul contatto della persona (`mio_contatto()`, 0004: «investitori e clienti vedono solo ciò che è loro»). Prove con `investitore` e `investitore2` in `permessi.test.ts` e `regole.test.ts`. Le pagine dell'area ci sono (D-055) e leggono con l'identità della persona; le funzioni dell'area senza il canale non danno niente. Il documento di un'operazione legato a una persona lo vede solo lei (`documenti_investitore`, 0036): il contratto di un'altra investitrice della stessa operazione risponde 404 con lo stesso corpo di un documento inventato. Prove `test/db/moduli/area.test.ts`, `src/server/demo/area.test.ts`, `e2e/investitore.spec.ts`, `e2e/investitore-telefono.spec.ts`. Resta un caso: un documento personale caricato quando l'operazione non ha ancora posizioni vale per tutti i suoi investitori (C33). |
| File in bucket privati, link firmati brevi, tipo e dimensione controllati | Parziale | Bucket `archivio` privato, 50 MB, tipi ammessi, nessuna policy di Storage per gli utenti (0010). Link firmati: 60 s per scaricare, 600 s per mostrare (`DURATA_LINK` in `src/server/archivio/index.ts`). Il link per caricare vale invece 2 ore: `createSignedUploadUrl` non ha un'opzione di durata e i 300 s di `DURATA_LINK.carica` valgono solo per la ricevuta, che `confermaCaricamento` accetta fino a 15 minuti (C26). Contenuto riconosciuto dai primi byte (`src/server/archivio/riconosci.ts`, prova `riconosci.test.ts`). I file mandati con il link e mai confermati li toglie la pulizia notturna dopo un giorno (0035, `togliFileMaiConfermati` in `src/server/documenti.ts`, prova `test/db/moduli/documenti.test.ts`). Dalla 0040 i documenti d'identità li legge e li carica solo l'amministratore, e solo lui cancella documenti (policy restrittive `documenti_identita_solo_admin` e `documenti_cancellazione_solo_admin`); dall'archivio li toglie anche insieme, file compresi. Il file FatturaPA si scarica dalla rotta `fatture/[id]/xml`, rigenerato e controllato con lo schema a ogni richiesta, come allegato, con `no-store` e `nosniff` (D-059). Niente antivirus (C19). |
| Cifratura AES-256-GCM, chiave da variabile d'ambiente, rotazione documentata | Parziale | `src/server/cifratura.ts`: AES-256-GCM, IV casuale, dati aggiuntivi di contesto, chiavi con versione da `GESTIONALE_CHIAVI_CIFRATURA`. La usa `src/server/riservati.ts` per codice fiscale, IBAN e dati del documento d'identità (`contatti_riservati`, 0005). Prove in `cifratura.test.ts`. Rotazione nel §6, con la ricifratura da Impostazioni → Chiavi di cifratura (prova `test/db/moduli/riservati.test.ts`). Mancano la politica delle chiavi (chi le vede, ogni quanto si cambiano, cosa fare se escono) e una scelta sulle scansioni dei documenti caricate come file, che il gestionale non cifra; dalla 0040 le legge solo l'amministratore (C6). |
| Registro attività in sola aggiunta anche per l'amministratore | Fatto | Trigger `registro_immutabile` che blocca modifiche, cancellazioni e truncate (0004); catena SHA-256 controllata da `verifica_registro()`. Prove in `regole.test.ts`, anche per il proprietario delle tabelle. Gli eventi li scrive solo il server o il ruolo di servizio (`registra_evento`, 0031; prova in `permessi.test.ts`). Il proprietario però può spegnere il trigger (la prova stessa lo fa per controllare la catena) e ricalcolare la catena, che non ha chiave: manca un'ancora fuori dal database (C27). |
| Token personali MCP con gli stessi permessi dei ruoli | Fatto | `mcp/token.ts`: token `rg_` + 32 byte casuali, in database solo lo SHA-256, scadenza al massimo 366 giorni. Diventa l'identità della persona (canale `mcp`, `aal2`), quindi valgono le stesse policy. Solo amministratori e soci attivi; i token di sola lettura non vedono gli strumenti che scrivono. I token rifiutati vanno nel registro (`token_rifiutato`, con due tetti). Prove: `mcp/strumenti.test.ts`, `mcp/http.test.ts`. I token non si chiudono con «Esci da tutti i dispositivi», cambio password o azzeramento della MFA (C28). |
| Modalità dimostrativa che fa fallire il build di produzione | Fatto | `next.config.ts` lancia un errore con `GESTIONALE_DEMO=1` nelle fasi di build e avvio di produzione; `modalitaDemo()` (`src/server/ambiente.ts`) rifiuta `NODE_ENV=production`. |
| Nessun segreto nel repository | Fatto | Ricerca del 10/12/2026 con `git grep` (chiavi Supabase, JWT, chiavi private, chiavi AWS, URL Postgres con password): solo segnaposto, in `.env.example`, `docs/DA_FARE_LUCA.md` e in questo documento, più un indirizzo finto (`segreto-finto@db.esempio.test`) nelle prove `ambiente.test.ts` e `postgres.test.ts` (ricerca rifatta nella revisione e dopo il primo giro). `.gitignore` esclude `.env*` salvo `.env.example`, che ha solo i nomi. Nel CI manca una scansione automatica (C21). |
| GDPR: registro dei trattamenti e informative in BOZZA | Fatto | `src/app/(interno)/impostazioni/privacy/testi.ts`, mostrati in Impostazioni → Privacy sempre con il segno BOZZA. Revisione dell'avvocato: DA_FARE 12. |
| GDPR: tempi di conservazione | Parziale | `applica_conservazione()` (0010) ogni notte (`vercel.json`, `/api/conservazione`) o a mano («Applica adesso»): richieste chiuse e spam, iscritti disiscritti, tentativi oltre 90 giorni, contatori oltre 1 giorno; dalla 0035 anche i file dell'archivio mandati e mai confermati, dopo un giorno (`togliFileMaiConfermati`). Valori d'esempio «da confermare con l'avvocato» (0011); nessuna regola per le altre tabelle né per il registro (D-045). |
| GDPR: esportazione e cancellazione dei dati di una persona | Fatto | `esporta_dati_contatto` (0010, ultima versione nella 0041), `src/server/moduli/privacy.ts`, rotta `impostazioni/privacy/esporta` (solo amministratori), cancellazione completa o parziale (`cancella_dati_contatto`, ultima versione nella 0041). Dalla 0041 l'esportazione dà anche avvisi, note AI, stime delle posizioni e, per un cliente Renovation, offerte e incarichi; per un partner, i clienti che ha segnalato. La cancellazione toglie anche la nota interna delle sue fatture (`fatture_interne.note`), gli avvisi, le note AI su di lei e la scelta degli avvisi via email; con quella completa anche le note per il cliente di offerte e incarichi, e il vecchio nome non ritrova più le sue fatture nella ricerca. Un incarico Renovation non chiuso o un cantiere aperto di cui è committente rendono la cancellazione parziale, come le fatture recenti e le posizioni in corso. Documenti e file non si cancellano con i dati: la pagina della cancellazione dice che cosa si cancella e che cosa resta (`bilancio.ts`) e porta all'archivio della persona, dove l'amministratore li toglie insieme, file compresi (D-059, D-060). L'utente di Auth si toglie a mano: DA_FARE 22. Restano le note delle stime (C36) e, dopo la cancellazione completa, partita IVA e codice destinatario (C37). Prove: `test/db/moduli/privacy.test.ts` (anche la cancellazione completa e la ricerca per vecchio nome), `impostazioni/privacy/cancella/bilancio.test.ts`. Le richieste arrivano anche dall'area («Richiedi i tuoi dati»): un evento `richiesta_dati`, una al giorno per persona (0036). L'amministratore le trova nel registro con il comando «Richieste dei propri dati», con il termine di 30 giorni (`RichiesteDati`; prove `RichiesteDati.test.ts` e `valori.test.ts`); quali sono state evase non lo segna niente (C35). |
| GDPR: backup e ripristino documentati | Parziale | Backup: DA_FARE 13. Ripristino: §6 di questo documento, mai provato (K7). |
| GDPR: dati in UE | Configurazione | Funzioni Vercel in `fra1` (`vercel.json`). Progetto Supabase in UE secondo il README: da verificare nel pannello (K8). Contratti DPA: DA_FARE 12. |
| GDPR: solo cookie tecnici | Fatto | Cookie di sessione `sb-…`, `rg_attivita` (ultima attività, per la scadenza della sessione), `rg_permesso_password` (dopo un link d'invito o di recupero, al massimo un'ora, per scegliere la password), `flash` (avvisi, 60 secondi), `rg_demo_sessione` solo in demo. Non c'è un cookie della lingua: la lingua dell'area si salva nel profilo (`src/app/area/lingua/route.ts`). Nessuno strumento di analisi o tracciamento (ricerca nel codice). |
| CI con lint, tipi, prove, build e audit delle dipendenze | Fatto | `.github/workflows/controlli.yml` (radice): `npm ci`, distinta dei componenti (SBOM CycloneDX, artefatto `sbom-gestionale`), lint, `tsc --noEmit`, Vitest, build, `npm audit --omit=dev --audit-level=high` bloccante; Playwright in un job a parte. |
| Prove di unità, di integrazione sui permessi ed e2e | Fatto | Unità con Vitest (es. `src/server/cifratura.test.ts`, `riconosci.test.ts`, `ruoli.test.ts`, `src/proxy.test.ts`, `src/server/auth/password.test.ts`, `src/conti/*.test.ts`); integrazione con PGlite (`test/db/permessi.test.ts`, `regole.test.ts`, `accesso.test.ts`, `sessioni.test.ts`, `test/db/moduli/*.test.ts`); e2e Playwright (`e2e/*.spec.ts`). Blocco e controllo d'origine ora hanno le loro prove; quella del browser usa ancora la CSP di sviluppo (C15). |

Brief: 21 Fatto, 7 Parziale, 1 Configurazione: gli stati non cambiano con il primo giro di correzioni, cambiano le righe. La revisione aveva abbassato tre righe: limiti di frequenza, blocco dopo tentativi falliti, file. Nemmeno l'integrazione di rubrica e sopralluogo cambia gli stati: aggiorna le righe dell'uscita da tutti i dispositivi, dei file e dei tempi di conservazione. Area dell'investitore e cruscotto nemmeno: aggiornano le righe dei limiti di frequenza, dell'uscita da tutti i dispositivi, dell'isolamento tra investitori e dell'esportazione dei dati. Nemmeno Renovation e documenti, fatture e scadenze: aggiornano le righe dei file, della cifratura e dell'esportazione e cancellazione dei dati.

## 3. ASVS 5.0.0 livello 2, il quadro

| Capitolo | Fatto | Parziale | Da fare | Configurazione | Non applicabile | Totale |
|---|---|---|---|---|---|---|
| V1 Codifica e sanificazione | 12 | 0 | 0 | 0 | 15 | 27 |
| V2 Validazione e logica di business | 6 | 5 | 0 | 0 | 0 | 11 |
| V3 Sicurezza del frontend web | 14 | 1 | 1 | 1 | 2 | 19 |
| V4 API e servizi web | 2 | 1 | 0 | 3 | 4 | 10 |
| V5 Gestione dei file | 7 | 0 | 2 | 0 | 0 | 9 |
| V6 Autenticazione | 19 | 7 | 0 | 2 | 7 | 35 |
| V7 Gestione delle sessioni | 8 | 5 | 1 | 1 | 3 | 18 |
| V8 Autorizzazione | 6 | 0 | 0 | 0 | 1 | 7 |
| V9 Token autonomi | 4 | 0 | 0 | 0 | 3 | 7 |
| V10 OAuth e OIDC | 0 | 0 | 0 | 0 | 29 | 29 |
| V11 Crittografia | 10 | 1 | 0 | 1 | 2 | 14 |
| V12 Comunicazioni sicure | 4 | 0 | 0 | 3 | 2 | 9 |
| V13 Configurazione | 5 | 3 | 0 | 5 | 0 | 13 |
| V14 Protezione dei dati | 3 | 6 | 0 | 0 | 0 | 9 |
| V15 Codifica e architettura sicure | 7 | 4 | 0 | 1 | 1 | 13 |
| V16 Registri ed errori | 11 | 4 | 0 | 1 | 0 | 16 |
| V17 WebRTC | 0 | 0 | 0 | 0 | 7 | 7 |
| **Totale** | **118** | **37** | **4** | **18** | **76** | **253** |

Dei 177 requisiti applicabili, 118 sono Fatto (circa il 67%; prima della chiusura di C38 erano 117,
prima di quella di C24 116, prima di quella di C23 115, dopo l'integrazione di rubrica e sopralluogo
114, dopo il primo giro di correzioni 116, dopo la revisione 98, prima 106). I «Non applicabile»
sono quasi tutti in V10 (niente OAuth), V17 (niente WebRTC) e V1 (iniezioni in tecnologie che il
gestionale non usa).

Cambiati con il primo giro di correzioni (22 requisiti): a Fatto V3.4.6, V4.1.3, V6.1.2, V6.2.4,
V6.2.8, V6.2.11, V7.1.1, V7.3.1, V7.3.2, V7.4.4, V11.5.1, V12.3.1, V12.3.2, V12.3.4, V14.3.1,
V15.1.2, V15.3.6, V16.3.1, V16.5.3; a Parziale V6.2.12 (era Configurazione) e V16.3.2 (era Da fare);
uno scende, V6.2.9, da Fatto a Parziale (72 byte). Restano Parziale, anche se il giro li ha toccati,
V6.3.1, V16.3.3 e V16.4.2: il motivo è nella loro riga.

Cambiati con il secondo giro di correzioni, fin qui (C23, D-076; C24, D-077; C38, D-078; C39,
D-079): a Fatto V6.8.4, V6.2.3 e V6.4.3. Restano Parziale, con la riga aggiornata, V6.3.3 (la
seconda verifica è ancora facoltativa per tre ruoli, C5), V6.3.4 (Supabase Auth chiamato
direttamente: K10, K11, K12), V7.5.1 (la prima app di autenticazione si attiva senza riscrivere la
password, C40; e K12), V16.3.2 (i rifiuti del database, C9), V7.4.3 (i token MCP, C28) e V7.4.1 (C8,
chiusa in parte). V7.2.4 era già Fatto per i token nuovi: ora l'accesso chiude anche la sessione di
prima (C39).

Cambiati con l'integrazione di rubrica e sopralluogo (2 requisiti): V14.3.1 e V14.3.3 da Fatto a
Parziale. Alla scadenza della sessione il browser tiene la memoria del sito, per non perdere le foto
e le bozze del sopralluogo fatte senza rete (D-054): sono dati personali che restano sul telefono
fino a 14 giorni.

Cambiati con area dell'investitore e cruscotto (1 requisito): V6.2.2 da Parziale a Fatto, perché
investitori e clienti cambiano la password da «Profilo e sicurezza» (D-055). Restano allo stato di
prima, con prove o lacune nuove nella loro riga: V2.2.3, V2.4.1, V3.4.3, V3.5.3, V7.5.2, V8.2.1,
V8.2.2, V8.2.3, V8.3.1, V8.4.1, V14.2.4, V16.1.1, V16.2.5 e V16.5.1. Il cruscotto non cambia nessuno
stato: legge con i permessi di chi lo apre e a chi non è interno non mostra niente (D-056).

Cambiati con Ragoni Renovation e documenti, fatture e scadenze (0 requisiti; 0039, 0040 e 0041,
D-058–D-060). Restano allo stato di prima, con prove o lacune nuove nella loro riga: V2.2.3, V2.3.1,
V2.3.4, V4.1.1, V5.4.2, V8.1.1, V8.1.2, V8.2.2, V8.2.3, V8.3.1, V14.2.2, V14.2.4 e V16.2.5, più la
tabella della classificazione di V14. V14.2.4 resta Parziale: i documenti d'identità ora li legge
solo l'amministratore, ma il gestionale non li cifra (C6).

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
| V2.2.2 | Validazione su un livello di servizio fidato | Fatto | La fanno le azioni del server e il database; il browser non è mai l'unico controllo. Dalla 0031 il database non risponde a chi lo chiama con il proprio token senza passare dal server (policy `solo_dal_server`). |
| V2.2.3 | Combinazioni di dati collegati ragionevoli | Fatto | Vincoli su più colonne, es. 0009: `check ((stato = 'pagata') = (pagata_il is not null))` e stati ammessi per le fatture passive. Documenti di un'operazione: contratto, ricevuta ed estratto conto visibili agli investitori vanno legati a una persona con una posizione nell'operazione; una persona senza posizione è rifiutata (`erroreInvestitore`, applicato da `caricaDocumentoAzione` e `preparaCaricamentoAzione`; prove `src/app/(interno)/_parti/documenti/valori.test.ts` e `azioni.test.ts`). Fatture: decimali di importi, quantità e aliquote uguali alle scale del database (2, 3 e 2), con l'errore sul campo; righe e testata tornano al centesimo (`fatture/_lib/totali.ts`, `controllaDatiFattura` in `src/server/moduli/fatture.ts`; 0040). Renovation: un'offerta ha una sola voce di project management, e il programma investitori va in un'offerta a sé (`controllaVoci`, prove in `test/db/moduli/renovation.test.ts`). |
| V2.3.1 | Flussi nell'ordine previsto, senza saltare passi | Parziale | Accesso: prima la password, poi il codice (`richiediUtente`). Stati protetti da trigger: 0016 (operazione approvata), 0019 (niente ritorno in bozza), 0006 (archiviazione). Renovation: l'incarico nasce solo da un'offerta accettata, uno per offerta (`incarichi_offerta_unica`, 0039), e un incarico firmato non torna in bozza (`passaggiIncarico`, D-058). Fatture: il numero solo all'emissione; in una scartata numero, società e data non cambiano (D-059). Non per tutti i flussi; operazioni e cassa in costruzione. |
| V2.3.2 | Limiti di business applicati come documentato | Parziale | Applicati ad accesso, recupero e MCP; non alle altre funzioni (C13). |
| V2.3.3 | Transazioni: l'operazione riesce tutta o si annulla | Fatto | Ogni richiesta al database è una `transazione` con begin, commit e rollback (`src/server/db/postgres.ts`). |
| V2.3.4 | Blocchi per le risorse limitate | Fatto | `select … for update` sui SAL (0008), blocco consultivo sul registro (`scrivi_registro`, 0004), contatore atomico `consuma_frequenza` (0004), lucchetto consultivo per email e fase sui tentativi d'accesso (`pg_advisory_xact_lock` in `accesso.ts`, prova `test/db/accesso.test.ts`). Fatture: un solo invio allo SDI alla volta, con il segno `fatture.sdi_invio_dal` messo da un update condizionato e valido 10 minuti, e il progressivo d'invio dalla sequenza `fatture_progressivi_sdi` (0040, D-059). Renovation: `for update` su offerte, incarichi e tranche (`src/server/moduli/renovation.ts`). |
| V2.4.1 | Controlli contro le chiamate automatiche eccessive | Parziale | Limiti su accesso, recupero, `/api/mcp` e, dall'area, sulla richiesta dei propri dati: una al giorno per persona, con il contatore tenuto dal ruolo di servizio (`richiediMieiDati` in `src/server/moduli/area.ts`; prova «la richiesta dei propri dati resta nel registro come evento, senza email; una al giorno per persona» in `test/db/moduli/area.test.ts`). Nessun limite sulle altre azioni del server, esportazioni, PDF e caricamenti (C13). |

### V3 Sicurezza del frontend web

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V3.2.1 | Il browser non interpreta i contenuti nel contesto sbagliato | Fatto | `X-Content-Type-Options: nosniff` e `Cross-Origin-Resource-Policy: same-origin` (`next.config.ts`); nel browser si aprono solo PDF e immagini (`siMostra` in `riconosci.ts`), il resto si scarica. |
| V3.2.2 | Il testo si mostra come testo, non come HTML | Fatto | React codifica il testo; nessun `dangerouslySetInnerHTML` né `innerHTML`. |
| V3.3.1 | Cookie con Secure e prefisso `__Secure-` o `__Host-` | Parziale | `secure: true` in produzione (`OPZIONI_COOKIE` in `supabase.ts`, `src/proxy.ts`); i nomi non hanno il prefisso (`sb-<ref>-auth-token`) (C10). |
| V3.3.2 | SameSite adatto allo scopo del cookie | Fatto | `sameSite: "lax"` per la sessione (`supabase.ts`) e per gli avvisi (`src/ui/flash.ts`). |
| V3.3.3 | Prefisso `__Host-` salvo cookie da condividere | Da fare | C10. |
| V3.3.4 | HttpOnly sui cookie che gli script non devono leggere | Fatto | `httpOnly: true` per la sessione, per `rg_attivita` (`supabase.ts`, `proxy.ts`) e per `rg_permesso_password` (`apriDaLink` in `accesso.ts`; prove `test/db/accesso.test.ts`, `e2e/password.spec.ts`). Il cookie `flash` non è HttpOnly ma porta solo il testo di un avviso (`flash.ts`). |
| V3.4.1 | HSTS su tutte le risposte, almeno un anno | Fatto | `next.config.ts`, per `/:path*`, due anni con `includeSubDomains` e `preload`. Lista preload: DA_FARE 19. Da controllare sui 403 del proxy (§7). |
| V3.4.2 | CORS con origine fissa o da un elenco | Non applicabile | Nessuna risposta CORS (nessun `Access-Control-Allow-Origin` nel codice): nessun'altra origine legge le risposte. |
| V3.4.3 | CSP che limita script e risorse, con `object-src` e `base-uri` | Fatto | `src/proxy.ts`: nonce, `'strict-dynamic'`, `object-src 'none'`, `base-uri 'none'`; niente `unsafe-*` in produzione (prova con `NODE_ENV=production` in `src/proxy.test.ts`). Controllo nel browser: `e2e/giro.ts`, ancora con la CSP di sviluppo (C15). Senza `report-to` né `report-uri` (C30). Le parti nuove dell'area e dei documenti non hanno stili in linea: lo controllano `src/ui/area/AreaGuscio.test.ts`, `ModuloDocumento.test.ts` e `VerificaArea.test.ts`. |
| V3.4.4 | `X-Content-Type-Options: nosniff` su tutte le risposte | Fatto | `next.config.ts`, per `/:path*`. |
| V3.4.5 | Referrer-Policy contro le fughe verso terzi | Fatto | `Referrer-Policy: same-origin` (`next.config.ts`); `no-referrer` nel rimando ai file (`src/app/(interno)/documenti/[id]/apri/route.ts`). |
| V3.4.6 | `frame-ancestors` della CSP su ogni risposta | Fatto | Pagine e API: CSP del proxy. Prefetch (GET e HEAD con `next-router-prefetch`): `frame-ancestors 'none'` (`CSP_SENZA_PAGINA`). 403 del proxy: `default-src 'none'; frame-ancestors 'none'` (`rifiuta`). File statici esclusi dal matcher: regola `SENZA_PROXY` di `next.config.ts`, che vale solo per loro. Prove: `src/proxy.test.ts`, `src/configurazione.test.ts`; conferma su Vercel con curl (DA_FARE 7, passo 5). |
| V3.5.1 | Difesa CSRF se non ci si affida al preflight | Fatto | Il proxy risponde 403 ai metodi che modificano con `Origin` assente o diverso (`src/proxy.ts`); cookie `SameSite=Lax`; Next.js controlla l'origine delle Server Actions. Prove: «controllo dell'origine» in `src/proxy.test.ts`. |
| V3.5.2 | Se ci si affida al preflight, nessuna richiesta che lo eviti | Fatto | Nessuna eccezione per chi scrive: il prefetch salta CSP e sessione solo in lettura (GET e HEAD), e una POST con l'intestazione del prefetch passa da tutti i controlli (prova in `src/proxy.test.ts`). L'unica rotta senza controllo d'origine, `/api/mcp`, non usa cookie ma un token Bearer. |
| V3.5.3 | Funzioni sensibili con POST, PUT, PATCH o DELETE | Fatto | Modifiche con Server Actions (POST); uscita solo POST (`src/app/esci/route.ts`, D-026). Le rotte GET leggono soltanto (l'apertura di un documento scrive solo l'evento `file_scaricato` nel registro) o cambiano la lingua dell'area, con `Sec-Fetch-Site` (prova `src/app/area/lingua/route.test.ts`: da un altro sito non scrive niente, e il ritorno è un percorso). |
| V3.5.4 | Applicazioni diverse su nomi host diversi | Configurazione | Gestionale su `app.ragonigroup.com`, separato dal sito (DA_FARE 4 e 7). |
| V3.5.5 | postMessage: scartare messaggi da origini non fidate | Non applicabile | Nessun uso di `postMessage`. |
| V3.7.1 | Solo tecnologie lato client supportate e sicure | Fatto | React 19.3.1 e Next.js 16.5.1 (`package.json`), nessun plugin del browser; `npm audit` senza vulnerabilità il 10/12/2026. |
| V3.7.2 | Rimandi automatici verso altri domini solo con avviso | Fatto | Dopo l'accesso si torna solo a percorsi interni (`destinazioneSicura`, `ruoli.test.ts`); l'unico rimando esterno va ai link firmati del proprio Storage. |

### V4 API e servizi web

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V4.1.1 | Content-Type giusto, con charset, su ogni risposta con corpo | Fatto | Pagine `text/html; charset=utf-8` (Next.js); testo con `text/plain; charset=utf-8` (`proxy.ts`, `documenti/[id]/apri`, `api/conservazione`, `api/archivio`); JSON con `Response.json` o `application/json` (`mcp/http.ts`); il file FatturaPA con `application/xml; charset=utf-8` e `nosniff` (`fatture/[id]/xml`). |
| V4.1.2 | Da HTTP a HTTPS si rimandano solo le pagine, non le API | Parziale | Vercel rimanda tutto a HTTPS, anche `/api/mcp` (piattaforma, non si cambia). Compensazioni: HSTS e indirizzo MCP solo `https://` (DA_FARE 17). |
| V4.1.3 | Intestazioni messe da intermediari non sovrascrivibili | Fatto | Il proxy toglie sempre dalle richieste del browser `x-nonce`, `x-percorso` e `content-security-policy` (`INTESTAZIONI_INTERNE`), anche nel prefetch, e le riscrive lui (prove in `src/proxy.test.ts`); `x-real-ip` lo scrive Vercel (piattaforma, V15.3.4). |
| V4.2.1 | Confini dei messaggi HTTP coerenti (niente request smuggling) | Configurazione | Piattaforma: bilanciatori e server sono di Vercel; nessun proxy nostro. |
| V4.3.1 | GraphQL: limiti di profondità, quantità o costo | Configurazione | Il gestionale non usa GraphQL, ma Supabase può esporlo con `pg_graphql`. Dalla 0031 chi lo chiama con il proprio token non legge né scrive dati (come con la Data API), ma l'introspezione mostrerebbe ancora tabelle e colonne: l'estensione va spenta (DA_FARE 3, passo 6; K1). |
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
  `src/server/archivio/riconosci.ts`), ripetute dopo il caricamento diretto (`confermaCaricamento`
  in `src/server/documenti.ts`): se non va, il file si toglie subito, ma solo se non è già di una
  scheda (D-054).
- Dimensioni: fino a 4 MB attraverso il server (`serverActions.bodySizeLimit` in `next.config.ts`);
  da 4 a 50 MB direttamente in Storage (le foto del diario già oltre 3,5 MB, quelle del sopralluogo
  sempre, anche piccole: D-053), con un link firmato che vale 2 ore (non 5 minuti: C26) e una
  ricevuta HMAC che `confermaCaricamento` accetta fino a 15 minuti; limite del bucket 52.428.800
  byte. Per controllarlo, alla conferma il server legge tutto il file in memoria (C26). Corpo delle
  richieste MCP: 256 KB.
- File mandati e mai confermati: li toglie la pulizia notturna quando hanno più di un giorno, al
  massimo 200 per notte (`file_mai_confermati`, 0035, e `togliFileMaiConfermati` in
  `src/server/documenti.ts`; prova `test/db/moduli/documenti.test.ts`).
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
| V5.4.2 | Nomi dei file nelle risposte codificati (RFC 6266) | Fatto | Nome ripulito da `nomeFileSicuro`; nella rotta dimostrativa `Content-Disposition` secondo RFC 6266 (`src/app/api/archivio/[token]/route.ts`). Il nome del file FatturaPA lo costruisce il server (paese, partita IVA e progressivo: solo lettere, cifre e «_»), mai dal testo dell'utente (`fatture/[id]/xml`, `src/server/fatturapa/prepara.ts`). |
| V5.4.3 | File da fonti non fidate controllati da un antivirus | Da fare | Nessun antivirus (C19). |

### V6 Autenticazione

Vie d'accesso (V6.1.3, V6.3.4). La revisione ha aggiunto la via 8, che mancava:

1. Browser: email e password con Supabase Auth, poi codice TOTP (obbligatorio per amministratori e
   soci; gli altri ruoli scelgono se attivarlo, e a chi l'ha attivato serve sempre), poi cookie di
   sessione HttpOnly (`src/server/auth/`). È la sola via che apre una sessione di lavoro:
   `utenteCorrente` accetta solo le sessioni nate dalla password (D-078), e un accesso riuscito
   chiude la sessione che il browser aveva prima (D-079).
2. Invito: link dell'email di Supabase con `token_hash`, pagina con pulsante in POST (D-024). Il
   pulsante apre la sessione e scrive il permesso di scegliere la password: un cookie HttpOnly
   firmato, legato a quella sessione, che vale un'ora (`apriDaLink` in `accesso.ts`,
   `permesso-password.ts`, D-077). `accettaInvito` chiede il permesso, crea il profilo solo se c'è un
   invito valido per quell'email e solo a chi non ne ha già uno, poi chiude tutte le sessioni: si
   entra con email e password, dalla via 1.
3. Recupero password: link dell'email, pulsante in POST, permesso di un quarto d'ora legato alla
   sessione aperta dal link; solo per chi ha un profilo attivo. Se la MFA è attiva serve prima il
   codice (`scegliPassword`); «MFA attiva» lo dice Supabase Auth, non il cookie (D-076). Salvata la
   password si esce da tutti i dispositivi e si rientra dalla via 1. La sessione aperta dal link,
   qui come nell'invito, non è un accesso: `utenteCorrente` non le dà una persona, quindi né pagine
   né dati, nemmeno dopo il codice. Serve a scegliere la password, a scrivere il codice prima di
   sceglierla e a uscire (D-078).
4. Token MCP personale (`Authorization: Bearer rg_…`) su `/api/mcp`, solo amministratori e soci.
5. Cron di Vercel su `/api/conservazione` con `CRON_SECRET` (confronto a tempo costante,
   `src/server/cron.ts`): non è una persona, usa l'identità di servizio.
6. `/api/salute`: pubblica, risponde solo con lo stato.
7. Modalità dimostrativa (cookie `rg_demo_sessione`): solo in sviluppo; build e avvio di produzione
   la rifiutano.
8. Supabase chiamato direttamente, senza il gestionale: Supabase Auth (password, codici, recupero) con
   la sola chiave pubblicabile, e la Data API con il token della persona. Per i dati la via è chiusa
   dalla 0031: senza il claim `canale` la policy `solo_dal_server` e le funzioni dei ruoli non danno
   niente (prova «token di Supabase senza canale» in `permessi.test.ts`). Per Supabase Auth no: lì non
   valgono blocco, limiti per IP e controlli del server, solo i limiti di Supabase. Il gestionale non
   usa questa via; oggi la chiave pubblicabile sta solo sul server, ma Supabase non la considera
   segreta (C2, K10, K11). Una sessione aperta lì senza password, per esempio con un link magico,
   nel gestionale non entra: nel suo token manca il metodo `password` (D-078).

Difese contro i tentativi (V6.1.1), in `src/server/auth/accesso.ts` (D-017, D-049): 5 errori in 15
minuti per email, contati a parte per password e codice, poi blocco ed evento `blocco_accesso`. Il
tentativo si prenota sotto un lucchetto consultivo per email e fase (`pg_advisory_xact_lock`), così le
richieste in parallelo non superano il limite; anche l'attivazione della seconda verifica si blocca al
quinto codice sbagliato. 30 tentativi per IP nella finestra, con il contatore atomico
`consuma_frequenza` (0004); recupero password: 3 richieste per email, sotto lo stesso lucchetto, e 10
per IP; email e IP salvati solo come impronte HMAC; messaggi uguali per ogni errore; ogni codice
sbagliato va nel registro (`mfa_negata`). Prove: `test/db/accesso.test.ts`. MCP: 120 richieste al
minuto per token valido; i token non validi non hanno un limite (C13), solo i due tetti agli eventi
`token_rifiutato` nel registro. Supabase Auth ha in più i suoi limiti per IP, ma per chi passa dal
gestionale vede sempre gli indirizzi di Vercel: se un attacco li esaurisce, l'accesso si ferma per
tutti. Quegli errori (429, come 5xx e rete) non contano come tentativi falliti (`GuastoSupabase` in
`src/server/auth/supabase.ts`, prova `supabase.test.ts`): la persona vede la pagina d'errore generica
e nessuna email resta bloccata. Chi chiama Supabase Auth direttamente (via 8) trova solo quei limiti
(K10).

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V6.1.1 | Documentato come limiti e anti-automazione proteggono le credenziali | Fatto | Paragrafo «Difese contro i tentativi» e D-017. |
| V6.1.2 | Elenco documentato di parole di contesto vietate nelle password | Fatto | `PAROLE_DEL_CONTESTO` in `src/server/auth/password.ts`: ragonigroup, ragoni, gestionale, renovation; in più i pezzi di almeno 4 lettere del nome e del cognome della persona e la parte dell'email prima della @ (D-049). |
| V6.1.3 | Tutte le vie d'accesso documentate con i loro controlli | Fatto | Paragrafo «Vie d'accesso», completato nella revisione con la via 8. |
| V6.2.1 | Password di almeno 8 caratteri (meglio 15) | Fatto | Minimo 12 caratteri, contati come li vede una persona (`controllaPassword` in `src/server/auth/password.ts`, prova `password.test.ts`), e 12 in Supabase Auth (DA_FARE 4). |
| V6.2.2 | L'utente può cambiare la password | Fatto | Amministratori, soci e collaboratori dalla pagina Sicurezza; investitori e clienti da «Profilo e sicurezza» nell'area («Cambia password», `cambiaPasswordAzione` in `src/app/area/_parti/azioni.ts`; D-055). Tutti con `cambiaPasswordDaDentro` (`src/server/auth/accesso.ts`), che chiede la password attuale e chiude le altre sessioni; prova `test/db/accesso.test.ts`. L'azione dell'area non ha ancora una prova sua. |
| V6.2.3 | Il cambio chiede la password attuale e quella nuova | Fatto | `cambiaPasswordDaDentro` verifica quella attuale (`verificaPassword` in `supabase.ts`), conta i tentativi e la manda a Supabase insieme a quella nuova (`current_password`). Senza quella attuale la password si sceglie solo dopo un link dell'email, che non è un cambio ma un recupero o un invito: nella sessione aperta dal link e finché vale il suo permesso (`scegliPassword`, `accettaInvito`, `permesso-password.ts`; D-077). Prove: `test/db/accesso.test.ts`, `src/server/auth/permesso-password.test.ts`, `e2e/password.spec.ts`. Chi chiama Supabase Auth direttamente con il token di una sessione (via 8) trova la stessa regola solo quando nel progetto è accesa «Require current password when updating» (K12, DA_FARE 4, passo 1). |
| V6.2.4 | Password confrontate con almeno le 3000 più comuni | Fatto | Le 10.000 più usate con almeno 12 caratteri, da SecLists (`src/server/auth/password-comuni.ts`, generato da `gestionale/scripts/genera-password-comuni.mjs`), confrontate senza guardare maiuscole e minuscole (`controllaPassword`, prova `password.test.ts`; D-049). Vale per invito, recupero e cambio da Sicurezza. |
| V6.2.5 | Nessuna regola sulla composizione dei caratteri | Fatto | `controllaPassword` chiede solo lunghezza (da 12 caratteri a 72 byte), caratteri non tutti uguali, niente password comuni né parole del contesto; in Supabase «Password Requirements» senza caratteri obbligatori (DA_FARE 4). |
| V6.2.6 | Campi password con type=password | Fatto | `src/app/accesso/ModuloAccesso.tsx`, `ModuloPassword.tsx`, `src/app/(interno)/sicurezza/ModuloCambioPassword.tsx`. |
| V6.2.7 | Incolla e gestori di password permessi | Fatto | Nessun blocco dell'incolla; `autoComplete` `username`, `current-password`, `new-password`. |
| V6.2.8 | Password verificata esattamente come ricevuta | Fatto | Il gestionale non la ripulisce né la trasforma (niente `trim`); le password nuove oltre i 72 byte, che bcrypt di Supabase non leggerebbe per intero, sono rifiutate con un messaggio invece di essere tagliate (`MASSIMO_BYTE` in `password.ts`; campi con `maxLength` 72, prova `src/app/accesso/campi-password.test.ts`). |
| V6.2.9 | Ammesse password di almeno 64 caratteri | Parziale | 64 caratteri semplici sì (fino a 72 byte, `controllaPassword`); ma con molte lettere accentate, simboli o emoji, che contano per due byte o più, 64 caratteri superano i 72 byte e la password è rifiutata. È il limite di bcrypt in Supabase Auth (D-049). |
| V6.2.10 | Nessun cambio periodico obbligatorio | Fatto | Nessuna scadenza delle password nel codice. |
| V6.2.11 | L'elenco di parole di contesto è applicato | Fatto | `controllaPassword` rifiuta le parole del contesto anche con accenti o maiuscole, il nome della persona preso dal profilo o dall'invito e la sua email, nell'invito, nel recupero e nel cambio da Sicurezza (prove `password.test.ts` e «regole della password nuova con i dati della persona» in `test/db/accesso.test.ts`). |
| V6.2.12 | Password confrontate con quelle violate | Parziale | Il gestionale rifiuta le 10.000 più usate (V6.2.4), che sono anche tra le più violate; il confronto con tutte le password uscite da violazioni note lo fa Supabase con «Prevent use of leaked passwords» (piano Pro: DA_FARE 4, passo 1; K3). |
| V6.3.1 | Difese da credential stuffing e forza bruta | Parziale | Limiti per email e per IP nel gestionale, conto per email sotto lucchetto e guasti di Supabase che non contano (paragrafo sopra, prove in `test/db/accesso.test.ts`). Ma Supabase Auth, che controlla password e codici, si raggiunge anche direttamente con la chiave pubblicabile, e lì valgono solo i limiti di Supabase per IP (via 8, C2, K10, K11). |
| V6.3.2 | Nessun account predefinito | Fatto | Il primo amministratore lo crea Luca (DA_FARE 8); gli utenti dimostrativi esistono solo in demo. |
| V6.3.3 | MFA, o combinazione equivalente, per accedere | Parziale | Obbligatoria per amministratori e soci, anche nel database (`ruolo_attivo()`, `e_admin()` in 0004); facoltativa per collaboratori, investitori e clienti (C5). A chi di loro l'ha attivata il codice serve sempre, anche per il database: con la sola password `ruolo_attivo()` non dà il ruolo (0048, D-076; prove `test/db/permessi.test.ts`, `test/db/sessioni.test.ts`, `e2e/accesso.spec.ts`). |
| V6.3.4 | Nessuna via d'accesso non documentata | Parziale | Paragrafo «Vie d'accesso», dove mancava la via 8 (Supabase chiamato direttamente), ora aggiunta; demo bloccata da `next.config.ts` e `modalitaDemo()`. Per i dati la via 8 è chiusa dalla 0031, ma i controlli non sono uguali su tutte le vie: Supabase Auth chiamato direttamente non ha blocco né limiti del gestionale (K10, K11) e, finché l'impostazione non è accesa, cambia la password senza quella attuale (K12). Il link di un'email non è più una via per entrare: la sessione che apre serve solo a scegliere la password, e un link magico chiesto a Supabase direttamente nel gestionale non apre niente (C38 chiusa, D-078; prove `test/db/sessioni.test.ts`, `e2e/password.spec.ts`). |
| V6.4.1 | Password iniziali e codici d'attivazione casuali e con scadenza | Fatto | Nessuna password iniziale: l'invito è un link di Supabase e la persona sceglie la password; l'invito del gestionale scade dopo 7 giorni (`inviti`, 0004). |
| V6.4.2 | Niente suggerimenti di password né domande segrete | Fatto | Non esistono. |
| V6.4.3 | Recupero password sicuro, che non salta la MFA | Fatto | Il link si apre con un pulsante (D-024) e dà, solo alla sessione che apre, il permesso di scegliere la password per un quarto d'ora (`apriDaLink`, `permesso-password.ts`). `scegliPassword` chiede il permesso e, se la MFA è attiva, il codice (`aal2`); poi chiude tutte le sessioni e si rientra con la password nuova (D-077). La sessione del link non serve ad altro: nel gestionale non entra, nemmeno dopo il codice, e non attiva un'app di autenticazione (`conPassword`, `utenteCorrente`; D-078). Recupero limitato per email e IP. «MFA attiva» è un dato verificato: lo dice Supabase Auth, non il cookie (D-076). L'invito non cambia più la password a chi ha già un profilo. Prove: `test/db/accesso.test.ts`, `test/db/sessioni.test.ts`, `e2e/password.spec.ts` (anche il recupero di chi ha l'app). Con la MFA attiva anche Supabase rifiuta il cambio di password senza `aal2`: letto nel codice di Supabase Auth, da provare su staging (§7, punti 17 e 25). Un recupero lasciato a metà lascia su Supabase una sessione che il gestionale non accetta ma che lì vale finché non scade: la limitano K13 e K2. |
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
| V6.8.4 | Forza dell'autenticazione verificata | Fatto | Livello `aal` letto dal token verificato in `leggiSessione`; `aal2` richiesto da `richiediUtente` e dalle funzioni del database (0004). Se a collaboratori, investitori e clienti serve l'`aal2` lo decide `mfaAttiva`, che con `aal1` viene dai fattori confermati che Supabase Auth dà per quel token (`getUser()`), mai dal cookie; il database fa valere la stessa regola con il claim `seconda_verifica`, che scrive solo il server (0048, D-076). Prove: `src/server/auth/supabase.test.ts`, `test/db/permessi.test.ts`, `test/db/sessioni.test.ts`. |

### V7 Gestione delle sessioni

Durata delle sessioni (V7.1.1, V7.1.2; D-050, valori da confermare in DA_FARE 21): si esce da soli
dopo 60 minuti senza attività e comunque 12 ore dopo l'accesso, per tutti i ruoli
(`INATTIVITA_MASSIMA_SECONDI` e `DURATA_MASSIMA_SECONDI` in `src/server/auth/scadenza.ts`). L'ora
dell'accesso è il momento più vecchio del claim `amr` nel token verificato; l'ultima attività sta nel
cookie HttpOnly `rg_attivita`, legato alla sessione, firmato con HMAC-SHA-256 e `GESTIONALE_SEGRETO`
e riscritto al massimo una volta al minuto. Se il cookie manca o la firma non vale, conta come nessuna
attività dopo l'accesso; se manca il segreto, la sessione si chiude. Il controllo lo fa il proxy a ogni
richiesta (uscita locale da Supabase, cookie tolti, `Clear-Site-Data`, rimando a
`/accesso?motivo=scaduta`) e di nuovo `utenteCorrente` (`src/server/contesto.ts`). Prove:
`src/server/auth/scadenza.test.ts`, `src/proxy.test.ts`, `test/db/sessioni.test.ts`. Il token
d'accesso (JWT) dura quanto impostato in Supabase (predefinito 1 ora) e il proxy lo rinnova con il
refresh token; time-box e timeout d'inattività di Supabase restano un secondo livello facoltativo
(DA_FARE 4, passo 7; K2). Sessioni contemporanee: nessun limite, una persona può essere dentro dal
telefono e dal computer insieme; la domanda se basti una sessione alla volta è in DA_FARE 21. Una
sessione finisce con «Esci» (quella), «Esci da tutti i dispositivi» (tutte), cambio della password da
Sicurezza (le altre), password scelta dopo il link di recupero o d'invito (tutte, anche quella aperta
dal link: D-077), azzeramento della MFA (tutte), disattivazione dell'utente (blocco alla richiesta
successiva) e con la scadenza. Un accesso riuscito chiude la sessione che quel browser aveva prima
(D-079), e la sessione di un link rimasta senza permesso si chiude al primo passo dell'accesso che
prova (D-078). Restano validi i token MCP, che si chiudono solo revocandoli o sospendendo la
persona (C28).

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V7.1.1 | Documentati timeout d'inattività e durata massima, adatti al rischio | Fatto | Paragrafo qui sopra e D-050: 60 minuti d'inattività, quanto NIST SP 800-63B-4 indica per l'AAL2, e 12 ore al massimo, la metà delle 24 che indica. |
| V7.1.2 | Documentate le sessioni contemporanee ammesse | Da fare | Oggi illimitate, senza una scelta scritta: la domanda è in DA_FARE 21. |
| V7.1.3 | Documentati i sistemi federati che creano sessioni | Non applicabile | Nessun SSO né federazione. |
| V7.2.1 | Token verificati da un servizio fidato | Fatto | Verifica solo sul server: `src/proxy.ts` e `leggiSessione` con `getClaims()`. |
| V7.2.2 | Token dinamici, non chiavi statiche | Fatto | Token di Supabase per ogni sessione; token MCP personali, revocabili, con scadenza (`token_mcp`, 0004). |
| V7.2.3 | Token di riferimento unici e casuali, almeno 128 bit | Configurazione | Piattaforma: i refresh token li genera Supabase (entropia da confermare). I token MCP hanno 32 byte casuali (`mcp/token.ts`). |
| V7.2.4 | Token nuovo a ogni autenticazione, e quello di prima chiuso | Fatto | Supabase emette token nuovi all'accesso e dopo il codice; `@supabase/ssr` sostituisce i cookie (`supabase.ts`). Dopo un accesso riuscito la sessione che il browser aveva prima (lasciata tra la password e il codice, o aperta da un link) si chiude su Supabase, con il suo token (`accedi`, D-079). Prove: `src/server/auth/supabase.test.ts`, `e2e/accesso.spec.ts`; contro Supabase vero, §7, punto 25. |
| V7.3.1 | Timeout d'inattività con nuova autenticazione | Fatto | Dopo 60 minuti senza attività la sessione si chiude e si rientra con password e, se attiva, codice (`valutaSessione` in `scadenza.ts`, usata dal proxy e da `utenteCorrente`). Prove: «dopo 60 minuti senza attività» in `src/proxy.test.ts` e `test/db/sessioni.test.ts`. In Supabase, secondo livello facoltativo (DA_FARE 4, passo 7). |
| V7.3.2 | Durata massima assoluta della sessione | Fatto | 12 ore dall'accesso, anche con attività recente; l'ora dell'accesso viene da `amr`, firmato da Supabase (`oraAccessoDaAmr` in `scadenza.ts`); un token senza `amr` o senza `session_id` chiude la sessione. Prove: «12 ore» in `src/proxy.test.ts` e `test/db/sessioni.test.ts`. In Supabase, «Time-box» facoltativo (DA_FARE 4, passo 7). |
| V7.4.1 | Dopo l'uscita la sessione non è più usabile | Parziale | L'uscita revoca il refresh token e cancella i cookie (`supabase.ts`). Per le sessioni con la sola password (`aal1`) il server chiede l'utente a Supabase a ogni lettura della sessione, e una sessione che Supabase non riconosce più non vale (D-076; prova `src/server/auth/supabase.test.ts`; contro Supabase vero, §7, punto 12). Con `aal2` il token d'accesso già emesso resta valido fino alla scadenza se le chiavi JWT sono asimmetriche (C8). |
| V7.4.2 | Account disattivato o cancellato: sessioni terminate | Fatto | `profili.attivo` controllato a ogni richiesta (`utenteCorrente` in `src/server/contesto.ts`) e nel database (`ruolo_attivo()`, 0004); token MCP revocati alla sospensione (D-043). Prova: identità `disattivato` in `test/db/permessi.test.ts`. |
| V7.4.3 | Dopo il cambio di un fattore, si possono chiudere le altre sessioni | Parziale | Il cambio della password da Sicurezza chiude le altre sessioni da solo (`esciAltrove` in `accesso.ts`); la password scelta dopo il recupero o l'invito le chiude tutte (`esciOvunque`, D-077; prove `test/db/accesso.test.ts`, `e2e/password.spec.ts`); l'azzeramento della MFA le chiude tutte (D-025). In tutti questi casi i token MCP restano validi (C28). |
| V7.4.4 | Uscita facile e visibile su ogni pagina autenticata | Fatto | «Esci» nei gusci (`src/ui/guscio/Guscio.tsx`, `src/ui/navigazione.ts`, `src/ui/area/navigazione.ts`), in `/accesso/verifica` e in `/accesso/mfa`, dove mancava: sempre un modulo POST verso `/esci` (D-050). |
| V7.4.5 | Gli amministratori chiudono le sessioni di un utente o di tutti | Parziale | Disattivare un utente lo blocca subito; azzerare la sua MFA chiude le sue sessioni. Manca un comando apposito, per uno o per tutti (C18). |
| V7.5.1 | Nuova autenticazione completa prima di cambiare dati d'accesso | Parziale | Il cambio password dalla pagina Sicurezza chiede quella attuale; l'email non si cambia da soli; la MFA la azzera solo l'amministratore. Chi ha già un'app non ne aggiunge una seconda con la sola password: lo rifiutano `iniziaAttivazione` e `confermaAttivazione` (`src/server/auth/accesso.ts`), non solo la pagina, con `mfaAttiva` verificato (D-076; prova `test/db/accesso.test.ts`). Senza quella attuale la password si sceglie solo nella sessione aperta da un link dell'email, con il suo permesso (D-077), e quella sessione non attiva un'app né cambia la password da Sicurezza (D-078; prova `test/db/accesso.test.ts`). Ma chi è entrato con la password attiva la sua prima app senza riscriverla, anche ore dopo l'accesso (C40). E chi chiama Supabase direttamente cambia la password senza quella attuale finché l'impostazione non è accesa (K12). |
| V7.5.2 | L'utente vede e chiude le sessioni attive | Parziale | «Esci da tutti i dispositivi» (pagina Sicurezza, POST `/esci` con `ovunque=1`; prove `src/app/esci/route.test.ts`, `e2e/accesso.spec.ts`); manca l'elenco delle sessioni; anche investitori e clienti, da «Profilo e sicurezza» (`ModuloUscita` verso POST `/esci` con `ovunque=1`, in un dialogo di conferma; D-055); «Esci da tutti i dispositivi» non chiude i token MCP (C28) e, se Supabase non risponde, lascia aperte le altre sessioni dicendo il contrario; con la sessione già scaduta pulisce solo questo dispositivo e dopo l'accesso riporta a Sicurezza, senza dire di ripeterlo (C31). |
| V7.6.1 | Durata delle sessioni tra applicazione e provider come documentato | Non applicabile | Nessuna federazione. |
| V7.6.2 | Nuove sessioni solo con consenso o azione esplicita | Non applicabile | Nessun SSO che apra sessioni da solo: ogni accesso parte dal modulo. |

### V8 Autorizzazione

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V8.1.1 | Documentate le regole per funzione e per dato | Fatto | MODELLO_DATI §2 (ruoli; §2.2 matrice tabella × ruolo; §2.3 collaboratori). Le migrazioni 0039, 0040 e 0041 (Renovation, documenti e fatture, integrazione) sono in MODELLO_DATI §2.2, §4, §5, §6 e §9. |
| V8.1.2 | Documentate le regole per campo, in lettura e scrittura | Fatto | MODELLO_DATI §2.4 (ruoli di Postgres e grant) e §4 (tabelle); D-041 (tabelle riservate); 0030 (colonne riservate degli immobili). La nota interna e il messaggio dello SDI delle fatture stanno in una tabella a parte, `fatture_interne` (0040, D-059). |
| V8.2.1 | Funzioni solo con permesso esplicito | Fatto | Ogni azione del server dei moduli costruiti chiama `richiediUtente`, `richiediInterno` o `richiediAdmin` (`src/server/contesto.ts`; contate una per una); grant per ruolo nel database. Prova: `test/db/permessi.test.ts`. La visibilità agli investitori la decidono solo gli interni: nel diario `salvaVoceDiario` ignora il valore di un collaboratore e le policy della 0036 lo rifiutano (42501; prova «il collaboratore non rende una voce visibile agli investitori: né dal gestionale né dal database» in `test/db/moduli/cantieri.test.ts`). L'elenco degli investitori di un'operazione (`investitoriOperazione`) risponde solo agli interni (prova in `test/db/moduli/condivisi.test.ts`). |
| V8.2.2 | Dati solo per gli elementi permessi (niente IDOR) | Fatto | RLS su ogni tabella; prove `test/db/permessi.test.ts` (22 identità) e `test/db/regole.test.ts` (un investitore non vede un altro, un cliente solo il suo cantiere). Tra investitori della stessa operazione: `documenti_investitore` della 0036, provata nel gruppo «isolamento: l'uno non vede niente dell'altra, nemmeno passando i suoi id» di `test/db/moduli/area.test.ts` e sui dati dimostrativi in `src/server/demo/area.test.ts`. Un documento di un'operazione legato a una persona lo vede solo lei; il caricamento non accetta più per sbaglio un documento personale senza persona, tranne quando l'operazione non ha ancora nessuna posizione (C33). `investitoriOperazione` risponde solo agli interni nel codice, non solo per la RLS: la prova in `test/db/moduli/condivisi.test.ts` usa l'identità dell'amministratore con un ruolo esterno e riceve un elenco vuoto. Nel browser (`e2e/investitore.spec.ts`, `e2e/investitore-telefono.spec.ts`) il contratto di un'altra investitrice risponde 404 con lo stesso corpo di un id inventato, e un'operazione altrui «Pagina non trovata», come una che non esiste. Archivio: un collaboratore vede solo i documenti dei suoi cantieri (RLS), e un documento di un altro cantiere risponde come uno inventato, per la pagina e per il file (`e2e/archivio.spec.ts`). La ricerca globale (0041) cerca con i permessi di chi cerca: collaboratori, investitori, clienti ed estranei non trovano offerte, incarichi, fatture e documenti che non vedono (`test/db/ricerca.test.ts`). Le policy del cliente Renovation su offerte e incarichi passano da `mio_cliente_renovation()` (0039): il cliente legge le sue offerte inviate e i suoi incarichi firmati, mai le bozze né quelli di un altro (`test/db/moduli/renovation.test.ts`). |
| V8.2.3 | Campi solo con permesso esplicito | Fatto | Grant per colonna, viste `security_invoker`, dati riservati in tabelle a parte (`contatti_riservati` in 0005, colonne riservate in 0030). Prova: «colonne riservate» in `permessi.test.ts`. Dei dati riservati della rubrica i soci sanno solo se ci sono (`riservati_presenti`, 0035), con la sua riga in `FUNZIONI` e la prova in `test/db/moduli/rubrica.test.ts`. All'area arrivano solo il fatto che codice fiscale e IBAN ci sono e le ultime tre cifre dell'IBAN (`area_mio_profilo`, 0036; prova «i dati personali si leggono; codice fiscale e IBAN solo come «registrato», con le ultime tre cifre» in `test/db/moduli/area.test.ts`). L'area dell'investitore mostra il prezzo di vendita o quello di listino, mai il prezzo atteso interno (`area_operazioni`, 0036). Le note delle stime e gli aggiornamenti dal cantiere sono testo libero: i dati dimostrativi non contengono prezzi attesi interni (prova in `src/server/demo/area.test.ts`); per i dati veri vale la regola per chi scrive (GUIDA, C34). Nota interna e messaggio dello SDI in `fatture_interne`, solo per gli interni (0040): il cliente legge le sue fatture emesse ma non la nota. La scheda di trattativa Renovation (`clienti_renovation`) la leggono solo gli interni (0039). Il codice fiscale dei privati lo legge solo l'amministratore, per scaricare o inviare il file FatturaPA, e quel file non va nell'archivio (D-059). |
| V8.3.1 | Regole applicate su un livello fidato | Fatto | Server e database; il browser non decide niente e non parla con il database. Dalla 0031 il database non risponde a chi lo chiama con il proprio token senza passare dal server (`canale_valido()`, policy `solo_dal_server`; prova in `permessi.test.ts`). Le funzioni `security definer` dell'area (`area_operazioni`, `area_mio_profilo`, `imposta_miei_avvisi_email`, 0036) senza il canale non danno niente: prova «anche chiamando direttamente le funzioni del database non ci sono righe «da investitore»» in `test/db/moduli/area.test.ts`, più le loro righe in `FUNZIONI` di `permessi.test.ts`. La scelta della persona di un documento si controlla nell'azione del server, non solo nel modulo del browser. Il tipo «Identità» si rifiuta nell'azione del server (`ERRORE_IDENTITA` in `src/app/(interno)/_parti/documenti`), oltre che con la policy restrittiva della 0040; il committente di `/cantieri/nuovo?cliente=` si accetta solo tra le scelte del modulo; le regole su stati e importi di Renovation e fatture stanno nel server, con le righe bloccate (D-058, D-059). |
| V8.4.1 | Multi-tenant: nessuna operazione su tenant altrui | Non applicabile | Un solo titolare. La separazione tra investitori e tra clienti c'è ed è provata (`regole.test.ts`; per l'area dell'investitore `test/db/moduli/area.test.ts`). |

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
| Ultima attività della sessione (cookie `rg_attivita`) | HMAC-SHA-256 legato alla sessione, confronto a tempo costante | `GESTIONALE_SEGRETO` | `src/server/auth/scadenza.ts`, `src/proxy.ts` |
| Permesso di scegliere la password dopo un link (cookie `rg_permesso_password`) | HMAC-SHA-256 su tipo di link, persona, sessione e scadenza, confronto a tempo costante | `GESTIONALE_SEGRETO` | `src/server/auth/permesso-password.ts`, `apriDaLink` in `src/server/auth/accesso.ts` |
| Token MCP | 32 byte casuali, in database solo SHA-256 | nessuna | `mcp/token.ts`, `token_mcp` (0004) |
| Catena del registro | SHA-256 | nessuna | `scrivi_registro`, `verifica_registro` (0004) |
| Segreto del cron | confronto a tempo costante | `CRON_SECRET` | `src/server/cron.ts` |
| Nonce della CSP | 16 byte da `crypto.getRandomValues` (128 bit), in base64 | nessuna | `src/proxy.ts` |
| Sessioni | JWT firmati da Supabase, verificati con `getClaims()` | chiavi del progetto Supabase | `src/server/auth/supabase.ts` |
| Password | bcrypt (Supabase Auth); scrypt in demo | nessuna | Supabase; `src/server/demo/password.ts` |
| Seconda verifica | TOTP RFC 6238 (HMAC-SHA-1, 30 s, 6 cifre) | segreto per persona, in Supabase | Supabase; demo `src/server/auth/totp.ts` |
| Link dei file | firmati da Supabase Storage: 60 s per scaricare, 600 s per mostrare, 2 ore per caricare (C26) | chiavi di Supabase | `src/server/archivio/index.ts` |
| Cookie della demo (con l'ora dell'accesso) | HMAC-SHA-256 | `GESTIONALE_SEGRETO` o il segreto fisso della demo (`SEGRETO_DIMOSTRATIVO`) | `src/server/auth/demo.ts`, `scadenza.ts` (solo sviluppo) |
| Trasporto | TLS; verso il database solo la CA di Supabase, sempre verificata in produzione | certificati di Vercel e Supabase; `DATABASE_CA_CERT` (gestionale), `SUPABASE_CA_CERT_FILE` (`npm run db:migra`) | `src/server/db/postgres.ts`, `scripts/db.mjs` |

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V11.1.1 | Politica di gestione delle chiavi e del loro ciclo di vita | Parziale | Generazione e copia fuori da Vercel (DA_FARE 6); rotazione nel §6, con la ricifratura da Impostazioni → Chiavi di cifratura e i casi in cui farla subito; chi vede i segreti lo scrive Luca nel gestore di password (DA_FARE 6, «Chi entra nei pannelli»; K5). Manca una cadenza decisa per la rotazione (C6). |
| V11.1.2 | Inventario di chiavi, algoritmi e certificati | Fatto | Tabella qui sopra. |
| V11.2.1 | Implementazioni crittografiche riconosciute | Fatto | `node:crypto` (OpenSSL), WebCrypto in `@supabase/auth-js`, funzioni di Postgres; nessun algoritmo scritto a mano (il TOTP della demo usa l'HMAC di `node:crypto`). |
| V11.2.2 | Agilità: algoritmi e chiavi sostituibili | Fatto | Testo cifrato con versione (`v<n>:…`), colonna `chiave_versione`, funzione `ricifra` (`cifratura.ts`; prova di rotazione in `cifratura.test.ts`). |
| V11.2.3 | Almeno 128 bit di sicurezza | Fatto | AES-256, SHA-256, HMAC-SHA-256, token da 256 bit. Il nonce CSP non è una chiave (V11.5.1). |
| V11.3.1 | Niente modalità insicure (ECB) né padding deboli | Fatto | Solo AES-GCM (`cifratura.ts`). |
| V11.3.2 | Solo cifrari e modalità approvati | Fatto | `aes-256-gcm` con IV casuale da 12 byte (`cifratura.ts`). |
| V11.3.3 | Dati cifrati protetti dalle modifiche | Fatto | Tag GCM e dati aggiuntivi di contesto; prove «dato alterato» e «dato copiato su un'altra riga» in `cifratura.test.ts`. |
| V11.4.1 | Solo funzioni di hash approvate | Fatto | SHA-256; SHA-1 solo dentro l'HMAC del TOTP (RFC 6238) e per i segreti fissi della demo (`src/server/demo/utenti.ts`); niente MD5. |
| V11.4.2 | Password conservate con una funzione lenta approvata | Configurazione | Piattaforma: le conserva Supabase Auth (bcrypt); il gestionale non le salva. In demo scrypt con sale. |
| V11.4.3 | Hash resistenti alle collisioni per firme e integrità | Fatto | SHA-256 nella catena del registro (0004); HMAC-SHA-256 per ricevute e impronte. |
| V11.4.4 | Chiavi derivate da password con funzioni lente | Non applicabile | Nessuna chiave derivata da password: sono valori casuali (`openssl rand`, DA_FARE 6). |
| V11.5.1 | Valori non indovinabili da un generatore sicuro, almeno 128 bit | Fatto | `randomBytes` per token e IV; nonce CSP di 16 byte da `crypto.getRandomValues` (`nuovoNonce` in `src/proxy.ts`, prova «il nonce: 16 byte casuali» in `src/proxy.test.ts`). |
| V11.6.1 | Algoritmi approvati per generare chiavi e firme | Non applicabile | Il gestionale non genera chiavi asimmetriche né firme: le chiavi JWT sono di Supabase; le chiavi simmetriche si generano con `openssl rand` (DA_FARE 6). |

### V12 Comunicazioni sicure

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V12.1.1 | Solo TLS 1.2 e 1.3 | Configurazione | Piattaforma: TLS di Vercel (browser) e di Supabase (API e database). Controllo nel §7. |
| V12.1.2 | Solo suite di cifratura raccomandate | Configurazione | Piattaforma, come sopra. |
| V12.1.3 | Certificati client mTLS verificati | Non applicabile | Niente mTLS. |
| V12.2.1 | TLS per tutto il traffico esterno, senza ripiego in chiaro | Fatto | HSTS (`next.config.ts`) e `upgrade-insecure-requests` nella CSP di produzione (`src/proxy.ts`). |
| V12.2.2 | Certificati pubblicamente fidati | Configurazione | Certificato di Vercel per `app.ragonigroup.com` (DA_FARE 7). |
| V12.3.1 | TLS su tutte le connessioni in entrata e in uscita | Fatto | Database con TLS (`opzioniTls` in `src/server/db/postgres.ts`): in produzione sempre verificato, e un `DATABASE_URL` con parametri che toccano il TLS (`sslmode` e simili) è rifiutato. In produzione `controllaAmbiente` (`src/server/ambiente.ts`) vuole `DATABASE_CA_CERT` e `NEXT_PUBLIC_SUPABASE_URL` in `https://` (prove `ambiente.test.ts`, `postgres.test.ts`). |
| V12.3.2 | Il client TLS verifica il certificato del server | Fatto | In produzione `DATABASE_CA_CERT` è obbligatorio e la connessione al database verifica sempre il server (`rejectUnauthorized: true`); senza certificato il gestionale non si collega. Anche `npm run db:migra` verifica il pooler con la CA di Supabase (`scripts/db.mjs`) e senza certificato si ferma prima di mandare la password. Le chiamate HTTPS a Supabase lo verificano (Node). Solo in sviluppo, senza certificato, la connessione resta cifrata ma non verificata (Supabase locale). |
| V12.3.3 | TLS tra servizi HTTP interni | Non applicabile | Nessun servizio interno: il server parla solo con Supabase, in HTTPS. |
| V12.3.4 | Certificati fidati tra servizi interni, con CA specifiche | Fatto | Verso il database ci si fida solo della CA di Supabase (`DATABASE_CA_CERT`, DA_FARE 5; per le migrazioni `SUPABASE_CA_CERT_FILE`, DA_FARE 3), non dell'elenco generale delle CA; in produzione i parametri TLS nell'indirizzo (`sslmode`, `sslrootcert` e simili) sono rifiutati, perché passerebbero sopra queste opzioni (D-049). |

### V13 Configurazione

Con chi parla il gestionale (V13.1.1):

- Browser e gestionale: HTTPS su Vercel (`app.ragonigroup.com`, funzioni in `fra1`).
- Gestionale e Postgres di Supabase: pooler sulla porta 6543, utente `gestionale_server`, TLS
  verificato con la CA di Supabase (D-003, D-049, DA_FARE 5).
- Migrazioni (`npm run db:migra`, dal computer di chi le applica) e Postgres di Supabase: pooler di
  sessione sulla porta 5432, TLS verificato con la stessa CA (`scripts/db.mjs`, DA_FARE 3).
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
| V13.2.2 | Minimo privilegio tra i componenti | Parziale | `gestionale_server` da solo non legge niente e prende il ruolo della persona (D-003), ma può prendere anche `service_role`, che salta la RLS; usato in pochi punti (`servizio(` in `accesso.ts`, `contesto.ts` per il limite degli eventi di permesso negato, `documenti.ts` per la pulizia dei file mai confermati e, prima di togliere un file, per sapere se è di una scheda, `api/conservazione`, autenticazione MCP, `api/salute`, demo) (C20). |
| V13.2.3 | Nessuna credenziale predefinita | Fatto | Segreti obbligatori da variabili d'ambiente (schema in `ambiente.ts`); il segreto fisso della demo vale solo in demo. |
| V13.2.4 | Elenco ammesso delle risorse esterne | Fatto | Il server parla solo con Supabase (indirizzo da configurazione); nessuna richiesta verso indirizzi degli utenti; nel browser la CSP ammette solo `'self'` e Supabase. |
| V13.2.5 | Server con elenco ammesso delle destinazioni in uscita | Parziale | Nessun filtro di rete in uscita sulle funzioni Vercel; compensato dal codice, che non chiama indirizzi scelti dagli utenti. |
| V13.3.1 | Segreti in un sistema di gestione dei segreti | Configurazione | Variabili d'ambiente di Vercel e copia nel gestore di password (DA_FARE 5, 6, 7). |
| V13.3.2 | Accesso ai segreti con minimo privilegio | Configurazione | Chi entra nei pannelli di Vercel, Supabase e GitHub, con l'MFA, e l'elenco di chi vede i segreti: DA_FARE 6, «Chi entra nei pannelli» (K5). |
| V13.4.1 | Nessun metadato del controllo versione pubblicato | Configurazione | Piattaforma: Vercel pubblica solo il risultato del build. Controllo nel §7. |
| V13.4.2 | Modalità di debug spente in produzione | Fatto | Demo bloccata (`next.config.ts`, `modalitaDemo()`); campionario `src/app/kit/` spento in produzione (`kitAttivo()`, salvo `GESTIONALE_KIT=1`, K9). |
| V13.4.3 | Nessun elenco delle cartelle | Configurazione | Piattaforma: né Next.js né Vercel elencano le cartelle. Controllo nel §7. |
| V13.4.4 | Metodo TRACE non supportato | Configurazione | Piattaforma (Vercel). Controllo nel §7. |
| V13.4.5 | Documentazione e monitoraggio non esposti | Fatto | `/api/salute` risponde solo con lo stato e `no-store`; nessuna documentazione delle API pubblicata; elenco degli strumenti MCP solo con un token valido. |

### V14 Protezione dei dati

Classificazione applicata dal codice (V14.1.1, V14.1.2):

| Livello | Dati | Protezione |
|---|---|---|
| Riservati cifrati | Codice fiscale, IBAN, dati del documento d'identità (`contatti_riservati`) | AES-256-GCM; solo amministratori con MFA (policy `contatti_riservati_admin`, 0005); ogni lettura registrata (`esportazione_dati`, «lettura dati riservati», `riservati.ts`); i soci sanno solo se ci sono (`riservati_presenti`, 0035) |
| Riservati interni | Offerta massima, prezzo limite, Note mie (0030); registro attività; nota interna e messaggio dello SDI delle fatture (`fatture_interne`, 0040); scheda di trattativa dei clienti Renovation (0039) | Solo amministratori e soci con MFA; le Note mie non escono dal canale MCP; la nota delle fatture e la scheda di trattativa non le legge il cliente |
| Personali | Nomi, recapiti e indirizzi in rubrica, storico dei contatti e note dei collegamenti; «Chi c'era» e foto del sopralluogo; documenti caricati, comprese le scansioni dei documenti d'identità; note AI sulle persone | RLS per ruolo; scansioni dei documenti d'identità solo per l'amministratore (0040); bucket privato; mascherati «***» nel registro (0024, 0033, 0034; il testo delle note AI dalla 0041); esportabili e cancellabili (privacy); sul telefono foto e bozze del sopralluogo non inviate, legate alla persona, per 14 e 7 giorni (V14.3.3) |
| Credenziali | Password e segreti TOTP (solo in Supabase), token MCP (solo SHA-256), segreti d'ambiente (Vercel) | Mai nel database del gestionale in chiaro; mai nei registri |
| Conservazione | Vedi §2, riga «tempi di conservazione» | Valori d'esempio da confermare (0011, DA_FARE 12) |

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V14.1.1 | Dati sensibili identificati e classificati | Fatto | Tabella qui sopra, presa da migrazioni e codice. |
| V14.1.2 | Requisiti di protezione per ogni livello | Parziale | Scritti nella tabella; i tempi di conservazione sono d'esempio, «da confermare con l'avvocato» (0011, DA_FARE 12). |
| V14.2.1 | Dati sensibili nel corpo o nelle intestazioni, non nell'URL | Fatto | Moduli in POST; `token_hash` degli inviti mandato con un pulsante in POST (D-024); token MCP nell'intestazione `Authorization`. Eccezioni di breve durata: link delle email di Supabase e link firmati di Storage (quelli per caricare valgono 2 ore, C26). La ricerca globale mette i termini nell'URL (`/cerca?q=`, `src/app/(interno)/cerca/page.tsx`), quindi nei log di Vercel: nomi e indirizzi, non credenziali. |
| V14.2.2 | Niente dati sensibili nelle cache dei server | Parziale | `cache-control: no-store` su `apri`, `conservazione`, `salute`, MCP, il file FatturaPA (`fatture/[id]/xml`) e, dal proxy, su ogni risposta che scrive cookie di sessione; le pagine si affidano al comportamento di Next.js per le pagine dinamiche, da controllare (§7, C14). |
| V14.2.3 | Niente dati sensibili a terzi, come i tracciatori | Fatto | Nessuno strumento di analisi o tracciamento (ricerca nel codice); la CSP blocca script di terzi. |
| V14.2.4 | Controlli sui dati sensibili secondo il livello | Parziale | Cifratura, RLS e mascheramento ci sono; le scansioni dei documenti d'identità non sono cifrate dal gestionale, solo da Supabase sui suoi dischi (C6, DA_FARE 6), ma dalla 0040 le legge e le carica solo l'amministratore (prima anche i soci); conservazione solo per richieste, iscritti, tentativi e contatori (0010) e, dalla 0035, per i file mandati e mai confermati (`togliFileMaiConfermati`, prova `test/db/moduli/documenti.test.ts`). Le richieste dei propri dati dall'area restano nel registro senza uno stato «evasa» (C35). |
| V14.3.1 | Dati tolti dal browser all'uscita (Clear-Site-Data) | Parziale | `Clear-Site-Data: "cache", "cookies", "storage"` nella risposta di POST `/esci`, anche con «Esci da tutti i dispositivi» e anche con la sessione già scaduta o chiusa da un'altra scheda: allora risponde il proxy (`uscitaSenzaSessione` in `src/proxy.ts`), con un 303 verso `/accesso?esito=uscito` (con `ovunque=1` verso `/accesso?motivo=scaduta&da=%2Fsicurezza`). I cookie di sessione li toglie comunque il server. «cookies» vale per tutto `ragonigroup.com`, per scelta (D-050, da confermare in DA_FARE 21). Su un telefono condiviso l'uscita cancella anche il lavoro non inviato delle altre persone, e il dialogo prima di uscire lo dice (D-054). Parziale perché, quando il proxy chiude una sessione scaduta senza che la persona abbia chiesto di uscire, manda solo `"cache", "cookies"`: foto e bozze del sopralluogo non inviate restano sul telefono per chi rientra (V14.3.3, D-054), e i caricamenti già partiti restano accesi nella scheda (C32). Prove: `src/app/esci/route.test.ts`, `src/proxy.test.ts`; nel browser `e2e/uscita.spec.ts` ed `e2e/uscita-telefono.spec.ts`. |
| V14.3.2 | Intestazioni anti-cache sui dati sensibili | Parziale | Come V14.2.2. |
| V14.3.3 | Niente dati sensibili nella memoria del browser, salvo i token | Parziale | Le fondamenta non usano localStorage, sessionStorage o IndexedDB. Cookie: sessione (HttpOnly; con i token contiene anche i dati dell'utente di Supabase, come email e fattori MFA), `rg_attivita` (solo un orario firmato), `rg_permesso_password` (tipo di link, scadenza e firma, al massimo per un'ora) e `flash`. Non c'è un cookie della lingua: si salva nel profilo. Eccezione, il sopralluogo dal telefono, per lavorare senza rete: IndexedDB «ragoni-sopralluogo» con le sole foto non ancora confermate, legate a chi le ha scattate, tolte alla conferma o dopo 14 giorni; localStorage «ragoni:sopralluogo:<persona>:<sopralluogo>» con i soli campi del taccuino non salvati (note, «Chi c'era», voci della check list), per 7 giorni (`src/lib/sul-telefono.ts`, D-053). Le cancella «Esci», anche a sessione scaduta, che prima avvisa se chi esce ne ha; la scadenza della sessione no, per scelta (V14.3.1, D-054). Parziale perché sono dati personali che restano sul telefono fino a 14 giorni. Prove: `src/lib/sul-telefono.test.ts`, `src/app/(interno)/sopralluogo/_lib/bozza.test.ts`, `e2e/uscita.spec.ts`. |

### V15 Codifica e architettura sicure

Funzioni pesanti (V15.1.3): verifica di password e codici (Supabase, con i limiti del V6); PDF con
`pdf-lib` (riepiloghi); validazione dell'XML FatturaPA con `xmllint-wasm` in un worker, caricato solo
quando serve; caricamenti fino a 50 MB, che vanno direttamente in Storage ma alla conferma il server
rilegge interi in memoria (C26);
esportazione privacy (solo amministratori); server MCP (120 richieste al minuto, 256 KB per richiesta);
pulizia di conservazione (una volta al giorno; dalla 0035 anche i file mai confermati, al massimo 200
per notte). Il pool ha al massimo 4 connessioni per istanza
(`postgres.ts`). PDF, XML ed esportazioni non hanno un limite di frequenza (C13).

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V15.1.1 | Tempi di correzione delle dipendenze vulnerabili documentati | Parziale | Il CI blocca le vulnerabilità alte e critiche (`npm audit --omit=dev --audit-level=high` in `controlli.yml`); mancano tempi scritti per le altre (C21). |
| V15.1.2 | Inventario delle librerie (SBOM) | Fatto | A ogni esecuzione di «Controlli» il CI costruisce la distinta CycloneDX da `package-lock.json` (`npm sbom`), artefatto `sbom-gestionale` tenuto 90 giorni (`controlli.yml`, D-050); i pacchetti vengono dal registro npm con le versioni e le impronte fissate in `package-lock.json`. Mancano una trentina di pacchetti di sviluppo arrivati solo come dipendenze «peer» (vite, rolldown, lightningcss e i loro binari per ogni sistema), che non vanno in produzione. |
| V15.1.3 | Documentate le funzioni pesanti e come proteggerle | Parziale | Paragrafo qui sopra; per PDF, XML ed esportazioni manca una protezione dedicata. |
| V15.2.1 | Nessun componente oltre i tempi di correzione | Fatto | `npm audit --omit=dev --audit-level=high`: 0 vulnerabilità il 10/12/2026; blocco nel CI. |
| V15.2.2 | Difese per le funzioni pesanti | Parziale | Limiti su accesso, MCP, corpo delle richieste e file; niente limiti su PDF, esportazioni, azioni e token MCP non validi (C13); la conferma dei caricamenti legge tutto il file in memoria (C26). |
| V15.2.3 | In produzione solo le funzioni necessarie | Fatto | Demo bloccata, `/kit` spento, `api/archivio` risponde 404 fuori dalla demo, prove fuori dalle rotte. |
| V15.3.1 | Restituiti solo i campi necessari | Parziale | Le query elencano le colonne; sette `select *` o `r.*` (sottoquery con colonne già scelte, registro, esportazione privacy). Non ho controllato file per file cosa arriva ai componenti del browser. |
| V15.3.2 | Il backend non segue redirect verso URL esterni | Non applicabile | Il server non chiama URL esterni, solo il proprio progetto Supabase. |
| V15.3.3 | Protezione dal mass assignment | Fatto | Ogni azione valida con uno schema solo i campi previsti; colonne da elenchi chiusi (`sql.colonna`). |
| V15.3.4 | IP originale preso da campi fidati | Configurazione | Piattaforma: `x-real-ip` lo scrive Vercel e il codice lo legge per primo (`accesso.ts`). Da rivedere se si lascia Vercel. |
| V15.3.5 | Tipi corretti e confronti stretti | Fatto | TypeScript `strict` e `noUncheckedIndexedAccess` (`tsconfig.json`), Zod; `==` solo per il confronto con `null`. |
| V15.3.6 | Codice protetto dal prototype pollution | Fatto | `campiDa` (`src/server/moduli/azioni.ts`) raccoglie i campi in un oggetto senza prototipo (`Object.create(null)`) e scarta `__proto__`, `constructor` e `prototype` (prova `src/server/moduli/azioni.test.ts`, D-049). |
| V15.3.7 | Difese dalla HTTP parameter pollution | Fatto | `campiDa` raccoglie i valori ripetuti in un array, che gli schemi dei campi singoli rifiutano; le azioni leggono solo il corpo del modulo. |

### V16 Registri ed errori

Cosa si registra (V16.1.1):

- **Registro attività** (`public.registro`, 0004; MODELLO_DATI §4.1): ogni inserimento, modifica e
  cancellazione delle tabelle con il trigger `registra_modifica` (colonne personali mascherate «***»,
  0024, D-045), più i 22 eventi ammessi da `registra_evento` (0031 e 0036): accesso (con il metodo,
  quando la sessione nasce da un link d'invito o di recupero: D-077), accesso negato, uscita,
  uscita ovunque, MFA attivata e verificata, password cambiata, inviti, token creati e revocati,
  esportazione e cancellazione dati, file scaricato, importazione, blocco, MFA azzerata e, dal primo
  giro di correzioni, `chiavi_ricifrate`, `mfa_negata` (ogni codice sbagliato), `token_rifiutato`
  (token MCP rifiutati: gli sconosciuti al massimo 20 l'ora in tutto, gli altri uno ogni 10 minuti per
  token) e `permesso_negato` (pagina o azione del ruolo sbagliato, con il solo percorso, una volta ogni
  10 minuti per persona; dal 24/12 anche la password chiesta senza il permesso del link, con percorso
  e motivo e un tetto suo, D-077, e la sessione nata da un link che chiede una pagina o un passo di
  chi è entrato con la password, con un altro tetto suo, D-078) e, dalla 0036, `richiesta_dati` (la richiesta dei propri dati dall'area, una
  al giorno per persona). Gli eventi li scrive solo il server o il ruolo di servizio. Colonne: `quando`,
  `utente_id`, `ruolo`, `canale` (web, mcp, sistema), `tabella`, `riga_id`, `azione`, `evento`, `prima`,
  `dopo`, `impronta`. Lo leggono solo amministratori e soci con MFA. Non si cancella mai (domanda aperta
  all'avvocato, DA_FARE 12).
- **Tentativi d'accesso** (`tentativi_accesso`): impronte HMAC di email e IP, fase ed esito; solo
  `service_role`; cancellati dopo 90 giorni.
- **Log dell'applicazione**: `console.error` con solo codice SQLSTATE e nome del vincolo
  (`src/server/db/errori.ts`), solo il nome dell'errore per le azioni (`messaggioDa` in
  `src/server/moduli/azioni.ts`), `console.warn` con metodo e percorso per i 403 del proxy (origine non
  ammessa) ed errori del server, nei log di Vercel (durata secondo il piano).
- **Log di Supabase** (Auth, Postgres, API): gestiti dalla piattaforma.
- Mai registrati: password, codici, token, contenuti dei file, dati cifrati in chiaro.

| ID | Requisito | Stato | Come e dove |
|---|---|---|---|
| V16.1.1 | Inventario dei registri | Fatto | Paragrafo qui sopra. |
| V16.2.1 | Ogni voce con quando, dove, chi e cosa | Fatto | Colonne del registro (0004). Niente indirizzo IP, per scelta. |
| V16.2.2 | Orologi sincronizzati, orari in UTC o con fuso | Fatto | `quando timestamptz default clock_timestamp()` dal database (0004). |
| V16.2.3 | Registri scritti solo dove documentato | Fatto | Registro nel database e log di Vercel, come sopra. |
| V16.2.4 | Registri leggibili e correlabili | Fatto | Tabella SQL con colonne fisse e dettagli JSON; pagina del registro per amministratori e soci. |
| V16.2.5 | Dati sensibili registrati secondo il loro livello | Fatto | Mascheramento «***» (`registra_modifica`, 0004 e 0024; D-045); `console.error` solo con codici (`errori.ts`). Prova in `regole.test.ts`. La nota interna delle fatture entra come «***» (0040); dalla 0041 anche il testo delle note AI e le note di offerte e incarichi (prove in `test/db/moduli/privacy.test.ts`). Le righe del registro scritte prima della 0041 restano come sono: nel gestionale vero non dovrebbero essercene, perché la 0039 e la 0041 si applicano insieme e le note AI arrivano con il server MCP, dopo il lancio. La nota delle stime entra ancora in chiaro (C36). Se il layout dell'area non riesce a contare gli avvisi, nel log va solo il nome dell'errore. |
| V16.3.1 | Registrate le operazioni d'autenticazione riuscite e fallite | Fatto | Eventi d'accesso, uscita, MFA e blocco; ogni codice sbagliato (`mfa_negata`) e i token MCP rifiutati (`token_rifiutato`, con i due tetti); ogni tentativo anche in `tentativi_accesso`. Prove: `test/db/accesso.test.ts`, `mcp/strumenti.test.ts`. I guasti di Supabase non lasciano `accesso_negato` (D-049). Dal 24/12 anche la sessione aperta da un link d'invito o di recupero lascia `accesso`, con il metodo, e quella chiusa subito (recupero di chi è sospeso o non ha un profilo, invito di chi ne ha già uno) lascia `accesso_negato` (`apriDaLink`, D-077). Una sessione aperta da un link chiesto a Supabase direttamente non passa da `apriDaLink`: resta nel registro quando chiede una pagina, con `permesso_negato` (V16.3.2, D-078). Un link non valido o scaduto non lascia una riga (C13). |
| V16.3.2 | Registrati i tentativi negati dalle autorizzazioni | Parziale | Le pagine e le azioni del ruolo sbagliato (`richiedi*`) scrivono `permesso_negato` (`src/server/contesto.ts`, prova `test/db/sessioni.test.ts`); lo scrive anche la password chiesta senza il permesso del link, con il motivo (`rifiutaPassword` in `src/server/auth/accesso.ts`, D-077; prova `test/db/accesso.test.ts`), e la sessione nata da un link che chiede una pagina o un passo di chi è entrato con la password, con il motivo «sessione nata da un link» e al massimo una riga ogni 10 minuti per persona (`segnaSessioneDaLink`, D-078; prove `test/db/sessioni.test.ts`, `test/db/accesso.test.ts`); i 403 del proxy una riga nei log. Ma un rifiuto del database (errore 42501 di grant o RLS) diventa il messaggio «Non hai il permesso» senza traccia: `traduciErrore` (`src/server/db/errori.ts`) scrive nei log solo gli errori non previsti (C9). Le righe che la RLS nasconde non sono rifiuti e non si registrano. |
| V16.3.3 | Registrati gli eventi di sicurezza e i tentativi d'aggirarli | Parziale | Eventi documentati sì, e ora anche origine rifiutata (log), token rifiutati e permessi negati (registro). Firma di sessione non valida no (C29); le violazioni della CSP non arrivano da nessuna parte (C30). |
| V16.3.4 | Registrati errori inattesi e guasti dei controlli | Parziale | `console.error` in `db/errori.ts`; gli errori del server finiscono nei log di Vercel. Ma `messaggioDa` (`src/server/moduli/azioni.ts`) registra solo il nome dell'errore, gli errori di Storage e di Auth diventano un `Error` generico senza la causa (salvo i guasti di Supabase Auth nell'accesso, che diventano `GuastoSupabase` con l'operazione e lo stato HTTP), e una sessione con firma non valida (`leggiSessione`) non lascia traccia (C29). |
| V16.4.1 | Dati codificati nei registri (niente log injection) | Fatto | Valori in colonne e JSON, mai concatenati in righe di testo. |
| V16.4.2 | Registri protetti da accesso e modifiche non autorizzati | Parziale | Sola aggiunta anche per il proprietario (`registro_immutabile`, 0004), lettura solo amministratori e soci con MFA, catena verificabile; prove in `regole.test.ts`. Gli eventi li aggiunge solo il server: `registra_evento` senza canale né ruolo di servizio risponde 42501 (0031, C1 chiusa). Resta che il proprietario del database può spegnere il trigger e ricalcolare la catena, che non ha chiave (C27). |
| V16.4.3 | Registri mandati a un sistema separato | Configurazione | Nessun invio fuori dal database: manca in DA_FARE (K6). |
| V16.5.1 | Messaggio generico per errori inattesi | Fatto | `errori.ts`, `MESSAGGI` in `accesso.ts`, `src/app/global-error.tsx`, `src/app/(interno)/error.tsx` (solo un codice, `src/lib/errore-pagina.ts`). Nell'area: `src/app/area/error.tsx`, nella lingua della persona e con solo il codice dell'errore (prova `src/app/area/error.test.ts`), e `src/app/area/not-found.tsx` dentro l'area. |
| V16.5.2 | Funzionamento sicuro se un servizio esterno non risponde | Fatto | Errori di database e Supabase diventano un messaggio generico e la transazione si annulla; l'accesso fallisce chiuso. Un guasto di Supabase Auth (rete, 429, 5xx) non conta più come password sbagliata: il tentativo si toglie e la persona vede «Riprova tra poco» (`GuastoSupabase`, D-049; C25 chiusa). Eccezione nota: «Esci da tutti i dispositivi» non controlla l'esito di Supabase (C31). |
| V16.5.3 | Fallimento sicuro, mai «aperto» | Fatto | In produzione senza `DATABASE_CA_CERT` il gestionale non si collega al database (C3 chiusa); senza `GESTIONALE_SEGRETO` chiude le sessioni invece di lasciarle aperte; una sessione senza `amr` si chiude (D-050). Prove: `postgres.test.ts`, `ambiente.test.ts`, `src/proxy.test.ts`. |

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

Il primo giro di correzioni (10/12/2026, commit da `58fa00e` a `3e94de1`, D-049–D-051) ha chiuso
dieci lacune e una parte di altre sette. Le chiuse sono nella seconda tabella del §5.1, con i
commit; quelle chiuse in parte restano nella prima, con quello che è fatto e quello che manca.
C23–C30 e K10–K11 vengono dalla revisione del 10/12/2026, C31 dal correttore del primo giro. C23,
C24, C28, C30, C13 e C29, con C31, sono rimandate al secondo giro (D-051), che si fa dopo gli ultimi
moduli (D-054). L'integrazione di rubrica e sopralluogo (`cd5bc94`, D-054) ha chiuso in parte C13 e
C26, con la pulizia notturna dei file mai confermati. C32 è nuova: l'ha segnalata chi ha integrato
i due moduli, come rischio rimasto, ed è confermata sul codice. L'area dell'investitore (`38086b6`)
chiude un'altra parte di C18. C33, C34 e C35 sono nuove: vengono dall'integrazione di area e
cruscotto (`ccac5f4`, D-057), come rischi rimasti, e sono confermate sul codice. Documenti, fatture
e scadenze (0040, D-059) chiudono un'altra parte di C6: le scansioni dei documenti d'identità le
legge solo l'amministratore. C36 e C37 sono nuove: sono i limiti rimasti della cancellazione dei
dati dopo l'integrazione di Renovation e documenti (0041, D-060), confermati sul codice.
Il secondo giro è cominciato il 24/12/2026 dalla seconda verifica (`5982646`, migrazione 0048,
D-076): C23 è chiusa ed è nella terza tabella del §5.1; C8 è chiusa in parte, per le sessioni con
la sola password. Poi la password scelta senza quella attuale (`e3a5782`, D-077): C24 è chiusa.
C38 e K12 sono nuove: le ho trovate chiudendo C24 e le ho confermate leggendo il codice di
Supabase Auth (il progetto pubblico `supabase/auth`); non sono provate contro un progetto vero.
Poi le sessioni nate da un link (`73de7de`, D-078): C38 è chiusa. Chiudendola ho trovato C39,
piccola: all'accesso la sessione che il browser aveva prima restava aperta su Supabase. L'ho chiusa
subito (`cd93506`, D-079). Sono nuove C40 (attivare la prima app di autenticazione non chiede di
nuovo la password) e K13 (l'impostazione «Secure password change» di Supabase): anche queste lette
nel codice di Supabase Auth e non provate contro un progetto vero. I controlli a mano sono nel §7,
punto 25.

### 5.1 Nel codice, in ordine di rischio

Aperte, o chiuse solo in parte:

| N. | Gravità | Problema | Cosa fare e dove | ASVS |
|---|---|---|---|---|
| C5 | media | MFA facoltativa per collaboratori, investitori e clienti: con la sola password vedono cantieri, documenti e posizioni d'investimento. | Scelta di Luca, chiesta in DA_FARE 21 (D-051): seconda verifica obbligatoria per tutti (`richiediUtente` in `src/server/contesto.ts` e `ruolo_attivo()` in una nuova migrazione), oppure motivazione e compensazioni scritte qui. A chi l'ha attivata il codice si chiede già sempre, con dati verificati e anche nel database (C23, chiusa: 0048, D-076). Se la scelta è «obbligatoria per tutti», in `ruolo_attivo()` si toglie il ramo di chi dice `assente`, in una migrazione nuova che parte dalla 0048. | V6.3.3 |
| C2 | media | **Chiusa in parte.** Fatto (`58fa00e`, migrazione 0031): il database non risponde più a chi usa il proprio token di Supabase senza passare dal server, né con la Data API né con GraphQL: policy restrittiva `solo_dal_server` su ogni tabella, `ruolo_attivo()` ed `e_admin()` null e false senza il claim `canale` (prova «token di Supabase senza canale» in `permessi.test.ts`, D-049). Resta: con la stessa chiave pubblicabile si chiama Supabase Auth, e i tentativi di password e di codice fatti lì non passano dal blocco né dal limite per IP del gestionale (via 8 del V6). | Nel codice niente: è configurazione, K10 (limiti di Supabase Auth) e K11 (chiave pubblicabile solo sul server). | V6.3.1, V6.3.4 |
| C6 | bassa (era media) | **Chiusa in parte.** Fatto (`13cc060`): la rotazione si completa da Impostazioni → Chiavi di cifratura, solo per l'amministratore con MFA: righe per versione di chiave, «Ricifra con la chiave attiva» in una sola transazione, evento `chiavi_ricifrate` (prova `test/db/moduli/riservati.test.ts`; §6, D-050). Fatto (0040, D-059): i documenti d'identità li leggono e li caricano solo gli amministratori, come i dati cifrati (policy restrittiva `documenti_identita_solo_admin`; anche il codice non propone il tipo agli altri). Resta: le scansioni dei documenti d'identità caricate come file non sono cifrate dal gestionale, solo da Supabase sui suoi dischi (DA_FARE 6 ora lo dice); manca una cadenza decisa per la rotazione. | Per le scansioni: cifrarle prima del caricamento, oppure accettare la cifratura a riposo di Supabase scrivendo qui il motivo. La cadenza va decisa e scritta nel §6. | V11.1.1, V14.2.4 |
| C8 | bassa | **Chiusa in parte.** Fatto (`5982646`, D-076): per le sessioni con la sola password (`aal1`: chi non ha un'app di autenticazione, e chiunque tra la password e il codice) il server chiede l'utente a Supabase a ogni lettura della sessione, e una sessione che Supabase non riconosce più non vale (prova `src/server/auth/supabase.test.ts`; contro Supabase vero, §7, punto 12). Resta: con `aal2` il token d'accesso già emesso vale fino alla scadenza (1 ora con le impostazioni predefinite) se il progetto usa chiavi JWT asimmetriche, perché `getClaims()` lo verifica senza chiedere a Supabase. Serve un cookie rubato prima dell'uscita. | Per le sessioni `aal2`: controllare che la sessione del token esista ancora (`getUser()` nelle operazioni sensibili, o una funzione `security definer` su `auth.sessions`), oppure accorciare la durata dei JWT (K2). | V7.4.1 |
| C9 | bassa | **Chiusa in parte.** Fatto (`c9f2fb1`, `fa66879`, `1389e85`): nel registro `mfa_negata` per ogni codice sbagliato, `token_rifiutato` per i token MCP rifiutati (gli sconosciuti al massimo 20 l'ora in tutto, gli altri uno ogni 10 minuti per token) e `permesso_negato` per pagine e azioni del ruolo sbagliato (solo il percorso, una volta ogni 10 minuti per persona); i 403 del proxy lasciano una riga nei log (`c1e80d9`). Resta: un rifiuto del database (errore 42501 di grant o RLS) diventa «Non hai il permesso» senza traccia, perché `traduciErrore` (`src/server/db/errori.ts`) scrive nei log solo gli errori non previsti. | Una riga di log per i 42501 in `errori.ts` (codice, tabella o funzione se si sa, niente dati personali), oppure un evento con un tetto per persona come `permesso_negato`. | V16.3.2 |
| C10 | bassa | Cookie di sessione senza prefisso `__Host-`: un sottodominio compromesso potrebbe impostare cookie per il gestionale. | `cookieOptions.name` con prefisso `__Host-` in `createServerClient` (`src/server/auth/supabase.ts`, `src/proxy.ts`); al cambio tutti escono una volta. | V3.3.1, V3.3.3 |
| C13 | bassa | **Chiusa in parte.** Fatto (`cd5bc94`, 0035): i file caricati direttamente e mai confermati non restano nel bucket. Ogni notte `/api/conservazione` toglie quelli più vecchi di un giorno, senza scheda e senza righe nel registro, al massimo 200 per notte (`file_mai_confermati`, eseguibile solo dal ruolo di servizio; `togliFileMaiConfermati` in `src/server/documenti.ts`; prove `test/db/moduli/documenti.test.ts` e `src/app/api/conservazione/route.test.ts`; D-054). Resta: nessun limite di frequenza su azioni del server, PDF, esportazioni, caricamenti e token MCP ben formati ma non validi (di questi si limita solo quanti vanno nel registro); la conferma dei link d'invito e di recupero (`apriDaLink` in `src/server/auth/accesso.ts`) non ha un limite per IP, e un link non valido non lascia traccia. | Secondo giro (D-051), dopo gli ultimi moduli (D-054). Limite per persona con `consuma_frequenza` nelle azioni pesanti; limite per IP in `apriDaLink`, con una riga nel registro quando scatta. | V2.4.1, V2.3.2, V15.2.2 |
| C14 | bassa | **Chiusa in parte.** Fatto (`c1e80d9`, `1389e85`, `cd5bc94`): `Clear-Site-Data: "cache", "cookies", "storage"` su POST `/esci`, anche da tutti i dispositivi e anche con la sessione già scaduta (lo risponde il proxy); alla scadenza della sessione, senza «Esci», solo `"cache", "cookies"`, per non perdere il lavoro del sopralluogo fatto senza rete (D-054); `no-store` dal proxy sulle risposte che scrivono cookie di sessione (prove `src/app/esci/route.test.ts`, `src/proxy.test.ts`, `e2e/uscita.spec.ts`). Resta: il `no-store` delle pagine dipende da Next.js. | Se il controllo del §7 (punto 1) mostra pagine interne senza `no-store`, metterlo nel proxy. | V14.2.2, V14.3.2 |
| C15 | bassa | **Chiusa in parte.** Fatto: conto degli errori per email sotto un lucchetto consultivo (`77769f4`) e la sua prova (`326fb98`, `test/db/accesso.test.ts`); prove Vitest del controllo d'origine e della CSP di produzione (`c1e80d9`, `src/proxy.test.ts`). Resta: la prova nel browser usa ancora la CSP di sviluppo (`playwright.config.ts` avvia `next dev` in demo). | Far girare almeno `e2e/giro.ts` contro un build di produzione (`next build` e `next start`) con un database di prova; fino ad allora il controllo a mano del §7, punto 1. | V3.4.3 |
| C18 | bassa | **Chiusa in parte.** Fatto (`c1e80d9`): «Esci» anche in `/accesso/mfa`. Fatto (area, `38086b6`): cambio della password e «Esci da tutti i dispositivi» per investitori e clienti in «Profilo e sicurezza». Resta: manca l'elenco delle sessioni, e l'amministratore non ha un comando per chiudere le sessioni di una persona o di tutti. | Funzione `security definer`, solo amministratore, che chiude le sessioni in `auth.sessions`; l'elenco delle sessioni nella pagina Sicurezza e nel profilo dell'area. | V7.4.5, V7.5.2 |
| C19 | bassa | Nessun antivirus sui file; l'importazione Excel (in costruzione) dovrà limitare dimensione decompressa e righe. | Scansione con un servizio in UE o rischio accettato per iscritto (i file li scaricano persone interne); limiti prima di aprire i file in `read-excel-file`. | V5.4.3, V5.2.3 |
| C20 | bassa | `gestionale_server` può prendere `service_role` (salta la RLS) e le credenziali tra componenti sono statiche. | Un ruolo Postgres dedicato con soli i grant che servono (tentativi, contatori, profili, inviti, token; esecuzione di `file_mai_confermati`, lettura di `documenti.percorso` e del registro per tabella e riga) al posto di `service_role`; rotazione come nel §6. | V13.2.1, V13.2.2 |
| C21 | bassa | **Chiusa in parte.** Fatto (`d521b17`): distinta dei componenti (SBOM CycloneDX) a ogni esecuzione del CI, artefatto `sbom-gestionale`. Resta: nessuna scansione dei segreti nel CI; mancano i documenti sulla verifica dell'identità prima di azzerare la MFA, sulle regole dei dati combinati, sui limiti di business e sui tempi di correzione delle dipendenze. | Aggiungerli qui o in DECISIONI; scansione dei segreti (gitleaks o quella di GitHub). | V6.4.4, V2.1.2, V2.1.3, V15.1.1 |
| C26 | bassa | **Chiusa in parte.** Fatto (`cd5bc94`, 0035): un file mandato con il link e mai confermato, anche dopo una conferma rifiutata o arrivata tardi, lo toglie la pulizia notturna dopo un giorno (C13); una conferma rifiutata toglie subito il file solo se non è di nessuna scheda, e una conferma ripetuta non lo toglie più (`fileDiUnaScheda`, D-054). Resta: il link firmato per caricare vale 2 ore (`createSignedUploadUrl` in `src/server/archivio/index.ts` non ha un'opzione di durata), non i 300 s di `DURATA_LINK.carica`, e la ricevuta vale 15 minuti (`p.scade` più `MARGINE_CONFERMA` in `src/server/documenti.ts`), non 10; fino alla pulizia lo stesso link può caricare un altro file, che resta nel bucket senza documento e senza controlli; `confermaCaricamento` legge tutto il file (fino a 50 MB) in memoria per controllarne il contenuto. | Leggere solo la parte che serve al riconoscimento (per esempio un link firmato e l'intestazione `Range`); durate vere scritte nel V5. | V5.2.1, V15.2.2 |
| C27 | bassa | Il registro è in sola aggiunta per i ruoli dell'applicazione, ma il proprietario del database può spegnere `registro_immutabile` (`regole.test.ts` lo fa per provare la catena), cambiare righe e ricalcolare la catena, perché l'impronta SHA-256 non ha chiave: `verifica_registro()` non se ne accorgerebbe. | Un'ancora fuori dal database: il cron notturno (`/api/conservazione`) scrive nei log di Vercel l'ultima impronta e il numero di righe, oppure la copia separata di K6; in alternativa un HMAC con un segreto che il database non conosce. | V16.4.2, V16.4.3 |
| C28 | bassa | «Esci da tutti i dispositivi» (`esciOvunque`), cambio e recupero password e azzeramento della MFA (`azzeraSecondaVerifica`) non toccano i token MCP, che valgono fino a 366 giorni: chi ne ha copiato uno continua a usarlo. Li chiudono solo la revoca a mano e la sospensione (`src/server/moduli/impostazioni.ts`). | Secondo giro (D-051), con C31. Revocare i token MCP della persona in `esciOvunque` (o chiedere se farlo), dopo ogni cambio di password e in `azzeraSecondaVerifica`, con evento nel registro. | V7.4.3, V7.5.2 |
| C29 | bassa | Log poveri: `messaggioDa` (`src/server/moduli/azioni.ts`) scrive solo il nome dell'errore; gli errori di Storage e di Auth diventano un `Error` generico e la causa si perde (salvo i guasti di Supabase Auth nell'accesso, che diventano `GuastoSupabase` con l'operazione e lo stato HTTP); una sessione con firma non valida (`leggiSessione`) torna `null` senza traccia. Un guasto o un attacco non si ricostruiscono dai log di Vercel. | Secondo giro (D-051). Una funzione di log comune con codice, nome, origine (Storage, Auth, database) e id della richiesta, senza dati personali; una riga di log per firma non valida e per i rifiuti del database (C9). I 403 del proxy hanno già la loro riga (`c1e80d9`). | V16.3.4, V16.3.3 |
| C30 | bassa | La CSP non ha `report-to` né `report-uri` (`src/proxy.ts`): una violazione in produzione (script bloccato, tentativo di XSS) non arriva a nessuno, e la prova nel browser usa la CSP di sviluppo (C15). | Secondo giro (D-051). `report-to` verso una rotta `/api/csp` che scrive una riga di log con un limite di frequenza; per provare una modifica, prima `Content-Security-Policy-Report-Only`. | V3.4.3, V16.3.3 |
| C31 | bassa | `esciOvunque` (`src/server/auth/supabase.ts`) non guarda l'esito di `signOut({ scope: "global" })`. Se in quel momento Supabase non risponde, le sessioni sugli altri dispositivi restano aperte ma la pagina dice «uscito da tutti i dispositivi»; sul dispositivo in uso `Clear-Site-Data` toglie lo stesso i cookie. Trovata dal correttore del primo giro (D-051). Con la sessione già scaduta, «Esci da tutti i dispositivi» pulisce questo dispositivo ma non chiude le altre sessioni (`chiudiSessione` in `src/proxy.ts` esce solo da qui); dopo l'accesso si torna a Sicurezza, senza un messaggio che dica di ripetere l'uscita (D-054). | Secondo giro (D-051), con C28. `fermaSeGuasto` anche in `esciOvunque` e, su `/esci` con `ovunque=1`, ritorno a `/sicurezza` con un messaggio d'errore; prove in `supabase.test.ts` e `src/app/esci/route.test.ts`. A sessione scaduta, con `ovunque=1`, `signOut` globale anche in `chiudiSessione` finché Supabase accetta la sessione, oppure il messaggio in Sicurezza dopo l'accesso. Anche `scegliPassword` e `accettaInvito` chiamano `esciOvunque` dopo aver salvato la password (D-077): quando segnalerà il guasto, lì va preso, perché la password è già cambiata. | V7.5.2, V7.4.1 |
| C32 | bassa | I caricamenti delle foto del sopralluogo vivono quanto la scheda del browser (`src/app/(interno)/sopralluogo/_lib/registro.ts`), e la rete che torna li fa ripartire tutti, di qualunque persona. Se la sessione scade e un altro interno entra dalla stessa scheda senza ricaricarla, le foto della prima persona rimaste in coda salgono a nome della seconda: `preparaFotoAzione` (`src/app/(interno)/sopralluogo/azioni.ts`) chiede solo che chi carica sia interno, non che la foto sia sua. Servono lo stesso telefono e la stessa scheda; le foto le vedono comunque solo gli interni. Segnalata come rischio rimasto da chi ha integrato i due moduli (c'era già prima dell'integrazione) e confermata leggendo il codice; non provata nel browser. | `preparaFotoAzione` riceve l'id della persona scritto nella foto e rifiuta se non è quella della sessione, oppure `registro.ts` ferma e scarta i caricamenti quando cambia la persona del guscio; prova nel motore e controllo a mano del §7, punto 21. | V14.3.1 |
| C33 | bassa | Un contratto, una ricevuta o un estratto conto di un'operazione, visibile agli investitori, caricato quando l'operazione non ha ancora nessuna posizione (nemmeno in bozza) resta senza persona: la scelta «Di quale investitore è» non compare (`ModuloDocumento`) e `erroreInvestitore` chiede la persona solo se ci sono investitori. Lo vedono allora tutti gli investitori che entrano dopo. Lo stesso per i documenti caricati prima della regola (D-057). In `ccac5f4` non c'è un comando per cambiare la visibilità di un documento o cancellarlo. | Chiedere la persona per i tipi personali anche senza investitori, oppure non lasciarli visibili finché non c'è una posizione (`src/app/(interno)/_parti/documenti/valori.ts`); la stessa regola nella modifica dei documenti dell'archivio, all'integrazione della coppia 7. Fino ad allora il controllo a mano di DA_FARE 24 e la regola in GUIDA (creare la posizione prima di caricare il contratto). | V8.2.2 |
| C34 | bassa | Le note delle stime e gli aggiornamenti dal cantiere segnati per gli investitori sono testo libero che l'investitore legge: nessun controllo impedisce di scriverci il prezzo atteso interno o un altro dato interno. La prova controlla solo i testi dimostrativi (`src/server/demo/area.test.ts`). | Per ora una regola per chi scrive (GUIDA, «Cosa non scrivere nei testi che l'investitore legge»). Se serve, un avviso nel modulo quando il testo contiene una cifra uguale a un prezzo atteso dell'operazione. | V8.2.3 |
| C35 | bassa | Le richieste dei propri dati dall'area (`richiesta_dati`) restano nel registro, ma niente segna quali sono state evase e quando: il termine di un mese (GDPR, art. 12) si controlla a mano, e Impostazioni › Privacy, «Ultime richieste», elenca solo esportazioni e cancellazioni. Il contatore che torna libero se l'evento non si scrive non ha una prova. | Un evento o uno stato «evasa» con la data, e le richieste dell'area nell'elenco di Privacy; una prova del contatore che torna libero (`richiediMieiDati` in `src/server/moduli/area.ts`). Fino ad allora il comando «Richieste dei propri dati» del registro e GUIDA. | V14.2.4 |
| C36 | bassa | Le note delle stime delle posizioni (`stime_posizioni.nota`, 0019) non le toglie nessuna cancellazione dei dati: il trigger `proteggi_stima_posizione` non lascia modificare né cancellare una stima finché c'è la sua posizione, e la posizione resta per i conti. Nel registro la nota entra in chiaro (`registra_modifica()` senza colonne nascoste). È testo libero che l'investitore legge (C34): di solito parla dell'operazione, ma può parlare di lui. L'esportazione la dà (0041). | Con una migrazione nuova: nel ramo completo di `cancella_dati_contatto` portare a null le note delle stime della persona (il trigger lo deve permettere solo lì) e nascondere `nota` nel registro, con una prova in `test/db/moduli/privacy.test.ts`. Fino ad allora: nelle note delle stime si scrive dell'operazione, mai della persona. | V14.2.4 |
| C37 | bassa | Dopo la cancellazione completa restano nella scheda partita IVA e codice destinatario, e nel registro restano leggibili: `cancella_dati_contatto` (0041) non li tocca, e la pagina li presenta come dati pubblici d'impresa (`bilancio.ts`). Per una persona fisica con partita IVA sono comunque dati suoi. | Confermare con l'avvocato (DA_FARE 12) che possono restare; altrimenti portarli a null nel ramo completo, con una migrazione nuova e la sua prova. | V14.2.4 |
| C40 | bassa | Attivare la prima app di autenticazione non chiede di nuovo la password. Chi è entrato con la password apre `/accesso/mfa` dalla pagina Sicurezza o dal profilo dell'area in qualunque momento della sessione, anche ore dopo l'accesso: chi trova un computer aperto, o ha in mano una sessione non sua, ci mette la propria app, e da quel momento il codice lo ha solo lui. La password non la conosce, e la persona si fa azzerare la seconda verifica dall'amministratore: ma intanto resta fuori. Vale per collaboratori, investitori e clienti senza app; amministratori e soci la attivano al primo accesso, e chi ne ha già una non ne aggiunge un'altra (D-076). Dalla sessione di un link non si può più (D-078). Trovata chiudendo C38. | Secondo giro, dopo C13. `iniziaAttivazione` e `confermaAttivazione` (`src/server/auth/accesso.ts`) accettano solo una sessione in cui la password è stata scritta da poco: l'ora sta accanto al metodo `password` nel claim `amr` del token firmato. Altrimenti chiedono di rientrare e riportano a `/accesso/mfa`. Prove in `test/db/accesso.test.ts` e nel browser. | V7.5.1 |

Chiuse nel primo giro di correzioni:

| N. | Gravità | Problema | Come è stata chiusa | Commit | ASVS |
|---|---|---|---|---|---|
| C1 | media | `registra_evento` si poteva eseguire da ogni utente autenticato con il proprio token: eventi finti nel registro, che non si cancella, e il blocco del registro tenuto occupato. | Nella 0031 `registra_evento` controlla per primo il claim `canale` o il ruolo di servizio, prima del nome dell'evento e del blocco; senza risponde 42501. Una sola definizione, con 21 eventi. Prova in `permessi.test.ts` (D-049). | `58fa00e`, `fa66879` | V16.4.2 |
| C3 | media | Senza `DATABASE_CA_CERT` la connessione al database non verificava il certificato. | In produzione `DATABASE_CA_CERT` obbligatorio (`ambiente.ts`), `rejectUnauthorized: true` con la sola CA di Supabase e `DATABASE_URL` con parametri TLS rifiutato (`postgres.ts`); anche `npm run db:migra` verifica il certificato (`scripts/db.mjs`). Prove: `ambiente.test.ts`, `postgres.test.ts`, `scripts/prova-db.mjs` (D-049). | `ac0bed2`, `efcdb0d` | V12.3.2, V12.3.4, V16.5.3 |
| C4 | media | Le sessioni non scadevano. | 60 minuti d'inattività e 12 ore dall'accesso, nel proxy e in `utenteCorrente` (`src/server/auth/scadenza.ts`); prove `scadenza.test.ts`, `src/proxy.test.ts`, `test/db/sessioni.test.ts` (D-050). Valori da confermare: DA_FARE 21. | `c1e80d9`, `f463aff` | V7.1.1, V7.3.1, V7.3.2 |
| C7 | media | Password comuni accettate; tra le parole vietate c'era solo l'email. | Rifiutate le 10.000 password più usate, le parole del contesto, il nome della persona e la sua email (`src/server/auth/password.ts`); prove `password.test.ts`, `test/db/accesso.test.ts` (D-049). Il confronto con le password già violate resta a Supabase (K3). | `ccaf3ca`, `77769f4` | V6.2.4, V6.1.2, V6.2.11 |
| C11 | bassa | Nonce della CSP da `randomUUID` (122 bit casuali). | 16 byte da `crypto.getRandomValues`, in base64 (`src/proxy.ts`, prova `proxy.test.ts`). | `c1e80d9` | V11.5.1 |
| C12 | bassa | Le richieste con l'intestazione di prefetch saltavano il proxy con qualunque metodo; `frame-ancestors` mancava su file statici e 403. | Eccezione del prefetch solo per GET e HEAD, decisa dentro il proxy; intestazioni interne sempre tolte; `frame-ancestors 'none'` sul prefetch, sui 403 e, con la regola `SENZA_PROXY` di `next.config.ts`, sui file statici. Prove: `src/proxy.test.ts`, `src/configurazione.test.ts` (D-050). | `c1e80d9`, `f463aff` | V3.4.6, V4.1.3 |
| C16 | bassa | `campiDa` metteva chiavi scelte dall'utente in un oggetto `{}`. | Oggetto senza prototipo (`Object.create(null)`) e scartati `__proto__`, `constructor`, `prototype`; prova `azioni.test.ts` (D-049). | `06ffa74` | V15.3.6 |
| C17 | bassa | Password ammesse fino a 128 caratteri, mentre bcrypt di Supabase ne legge al massimo 72 byte. | Rifiutate oltre i 72 byte (`password.ts`); campi della password nuova con `maxLength` 72 (prova `campi-password.test.ts`, D-049). | `ccaf3ca`, `1389e85` | V6.2.8 |
| C22 | bassa | `NEXT_PUBLIC_SUPABASE_URL` accettava anche `http://`. | In produzione solo `https://` (`controllaAmbiente`, prova `ambiente.test.ts`). | `ac0bed2` | V12.3.1 |
| C25 | bassa | Gli errori di Supabase Auth (429, 5xx) contavano come password sbagliate e potevano bloccare le email di tutti. | Rete, risposte senza stato, 429 e 5xx diventano `GuastoSupabase` (`supabase.ts`): il tentativo prenotato si toglie, niente `accesso_negato` né `mfa_negata`, la persona vede la pagina d'errore generica. Prove: `supabase.test.ts`, `test/db/accesso.test.ts` (D-049). | `326fb98` | V6.3.1, V16.5.2 |

Chiuse nel secondo giro di correzioni:

| N. | Gravità | Problema | Come è stata chiusa | Commit | ASVS |
|---|---|---|---|---|---|
| C23 | media | Se una persona aveva un'app di autenticazione il server lo leggeva dai fattori scritti nel cookie, che non sono firmati (`getAuthenticatorAssuranceLevel()` senza token). Chi aveva la password di un collaboratore, investitore o cliente con l'app attiva toglieva i fattori dal cookie ed entrava senza codice: `richiediUtente` non lo mandava a `/accesso/verifica` e il database non chiedeva `aal2` a questi ruoli. Lo stesso dato decideva se il recupero della password chiedeva il codice e se si poteva aggiungere un'altra app. | Nel server `leggiSessione` (`src/server/auth/supabase.ts`) prende il dato dal token firmato (`aal2`) o, con `aal1`, da Supabase Auth (`getUser()`): il cookie non si legge più. Nel database `ruolo_attivo()` dà il ruolo con la sola password solo se il claim `seconda_verifica`, che scrive il server, dice `assente` (0048): senza il claim, niente. `iniziaAttivazione` e `confermaAttivazione` rifiutano chi ha già un'app; l'uscita riesce anche con Supabase fermo. Prove: `supabase.test.ts`, `permessi.test.ts` (22 identità; senza la 0048 falliscono 44 prove), `accesso.test.ts`, `sessioni.test.ts`, `test/db/moduli/area.test.ts`, `e2e/accesso.spec.ts` (D-076). Resta il controllo a mano con il cookie modificato, contro Supabase vero (§7, punto 16). | `5982646` | V6.3.3, V6.4.3, V6.8.4, V7.5.1 |
| C24 | media | La password si cambiava senza quella attuale da qualunque sessione. `scegliPassword` (`/accesso/nuova-password/scegli`) e `accettaInvito` (`/accesso/invito/password`) chiedevano solo che ci fosse una sessione, non che venisse dal link dell'email, e `accettaInvito` cambiava la password anche a chi aveva già un profilo, senza codice e senza chiudere le altre sessioni. Chi rubava una sessione, o trovava un computer aperto, cambiava la password e lasciava fuori la persona. | Il link dell'email apre la sessione e, solo per quella, il server scrive un permesso: un cookie HttpOnly firmato con `GESTIONALE_SEGRETO`, legato al tipo di link, alla persona e all'id della sessione, valido 15 minuti dopo il recupero e un'ora dopo l'invito, con la scadenza dentro la firma (`apriDaLink` in `src/server/auth/accesso.ts`, `src/server/auth/permesso-password.ts`). Lo chiedono le due azioni, non solo le pagine, e il rifiuto scrive `permesso_negato`. Chi ha già un profilo non cambia la password dall'invito; il recupero è per chi ha un profilo attivo. Salvata la password il permesso si toglie, si esce da tutti i dispositivi e si rientra con quella nuova. Il cambio da Sicurezza manda a Supabase anche la password attuale. Prove: `permesso-password.test.ts`, `test/db/accesso.test.ts`, `supabase.test.ts`, `src/proxy.test.ts`, `e2e/password.spec.ts` (D-077). Restano K12 (l'impostazione di Supabase, per chi lo chiama direttamente) e il controllo a mano contro Supabase vero (§7, punto 17); C38 (le sessioni nate da un link) è chiusa nella riga qui sotto. | `e3a5782` | V6.2.3, V6.3.4, V6.4.3, V7.4.3, V7.5.1 |
| C38 | bassa | Una sessione aperta da un link dell'email valeva come una nata dalla password. Il link di recupero apre una sessione `aal1`: a collaboratori, investitori e clienti senza app di autenticazione dava subito il gestionale, senza password, senza passare dal blocco dei tentativi e senza scegliere una password nuova; da quella sessione si attivava anche un'app di autenticazione. Lo stesso con un link magico chiesto a Supabase direttamente (via 8 del V6). Serviva la casella di posta della persona. Per amministratori e soci non c'era: senza il codice il database non dà loro niente. | `SessioneAccesso.conPassword` dice se la sessione è nata dalla password, dal claim `amr` del token firmato (`conPasswordDaAmr` in `src/server/auth/scadenza.ts`; senza claim, o con un'altra forma, no). `utenteCorrente` (`src/server/contesto.ts`) dà una persona solo a quelle: pagine, azioni e identità per il database passano da lì, senza migrazioni. La sessione di un link sceglie la password con il suo permesso, scrive il codice prima di sceglierla (solo nel recupero, e dopo torna alla scelta) ed esce; non attiva un'app e non cambia la password da Sicurezza. Senza permesso si chiude al primo passo dell'accesso che prova; chi chiede una pagina va all'accesso, e nel registro resta `permesso_negato` con il motivo. Prove: `scadenza.test.ts`, `supabase.test.ts`, `test/db/sessioni.test.ts` (senza il controllo in `utenteCorrente` ne falliscono 5), `test/db/accesso.test.ts`, `e2e/password.spec.ts` (D-078). Restano K13, C40 e il controllo a mano contro Supabase vero (§7, punto 25). | `73de7de` | V6.3.4, V6.4.3, V7.5.1, V16.3.2 |
| C39 | bassa | All'accesso la sessione che il browser aveva prima restava aperta su Supabase: i cookie passavano a quella nuova, ma chi aveva copiato quelli di prima continuava a usarli. Contava per le sessioni lasciate a metà, tra la password e il codice o dopo un link di recupero: nel gestionale non davano niente, su Supabase valevano ancora. Trovata chiudendo C38. | Dopo una password giusta `accedi` (`src/server/auth/supabase.ts`) chiude su Supabase la sessione di prima, con il suo token, e solo quella (`scope` `local`): gli altri dispositivi restano dentro. Con una password sbagliata o un guasto resta com'è, così chi sbaglia a metà di un recupero non lo perde. Se la chiusura non riesce l'accesso vale lo stesso, e nei log resta solo lo stato della risposta. In demo si chiude la riga della sessione di prima. Prove: `supabase.test.ts`, `e2e/accesso.spec.ts` (D-079). Non si chiude da qui la sessione lasciata in un browser che non torna: K13 e K2. Controllo a mano contro Supabase vero: §7, punto 25. | `cd93506` | V7.2.4 |

### 5.2 Configurazione di Luca

| N. | Gravità | Cosa fare | DA_FARE_LUCA |
|---|---|---|---|
| K1 | bassa (era media) | Spegnere l'estensione `pg_graphql` (Database → Extensions): né il gestionale né il sito usano GraphQL. La Data API resta accesa, perché il sito la usa con la chiave segreta; dalla 0031 né la Data API né GraphQL danno dati a chi usa il proprio token, ma GraphQL mostrerebbe ancora tabelle e colonne. | punto 3, passo 6 |
| K2 | bassa (era media) | Facoltativo, un secondo livello: Authentication → Sessions, time-box 12 ore e inactivity timeout 2 ore (piano Pro). La scadenza la fa già il gestionale (C4 chiusa), ma solo per le sessioni che il gestionale vede: con il time-box Supabase chiude da sé anche le altre, come quella di un recupero lasciato a metà in un browser che non torna (D-078, D-079). Quante sessioni per persona: da decidere. La durata dei JWT resta quella predefinita (1 ora): accorciarla riduce C8. | punto 4, passo 7; punto 21 (la durata dei JWT manca) |
| K3 | media | Attivare «Prevent use of leaked passwords» in Supabase Auth (piano Pro): è l'unico controllo sulle password già uscite da violazioni, anche per chi cambia la password chiamando Supabase direttamente. Il gestionale controlla solo le 10.000 più comuni. | punto 4, passo 1 |
| K4 | bassa (era media) | Impostare `DATABASE_CA_CERT` in Vercel, per Production e per Preview, e il certificato per le migrazioni (`SUPABASE_CA_CERT_FILE`). Senza, gestionale e migrazioni si fermano invece di collegarsi senza verifica: resta un passo necessario, non più un rischio. | punto 3, passi 1-2; punto 5, passo 3; punto 7, passo 3 |
| K5 | media | MFA sugli account GitHub, Vercel e Supabase; elenco scritto di chi vede i segreti. | punto 6, «Chi entra nei pannelli» |
| K6 | bassa | Log drain di Vercel o copia periodica del registro in un posto separato. | manca |
| K7 | bassa | Provare il ripristino su staging, con la procedura del §6. | manca (il punto 13 copre i backup) |
| K8 | bassa | Verificare nel pannello che il progetto Supabase sia in una regione UE. | manca |
| K9 | bassa | Non impostare `GESTIONALE_KIT` in produzione. | manca (il punto 7 non lo cita) |
| K10 | media | Supabase → Authentication → Rate Limits: controllare i limiti per accessi e verifiche dei codici, che sono l'unica difesa per chi chiama Supabase Auth direttamente (via 8 del V6), e sceglierli bassi ma non tanto da fermare il gestionale, che arriva sempre dagli indirizzi di Vercel. Se scattano, il gestionale non conta il tentativo (C25 chiusa). | punto 4, passo 6 |
| K11 | bassa | Trattare la chiave pubblicabile come riservata: solo nelle variabili del server, mai in codice del browser. Il punto 15 la porta nel build del sito: controllare che non finisca nelle pagine pubblicate. Se esce, crearne una nuova e revocare la vecchia. | manca (il punto 15 la usa) |
| K12 | media | Supabase → Authentication → Sign In / Providers → Email: accendere «Require current password when updating» (c'è anche nel piano gratuito). Il gestionale chiede già la password attuale e la manda a Supabase (C24 chiusa, D-077); ma finché l'impostazione è spenta, chi ha in mano il token di una sessione e chiama Supabase Auth direttamente (via 8 del V6) cambia la password senza quella attuale. Invito e recupero non cambiano: Supabase non la chiede a chi non ha ancora una password né alla sessione aperta da un link (letto nel codice di Supabase Auth; da provare su staging, §7, punto 17). | punto 4, passo 1 |
| K13 | bassa | Supabase → Authentication → Sign In / Providers → Email: accendere «Secure password change» (nella documentazione di Supabase: «Require reauthentication when changing password»). Con l'impostazione accesa, a una sessione nata più di 24 ore prima Supabase chiede un codice mandato per email prima di cambiare la password. Nel gestionale non cambia niente: una sessione dura al massimo 12 ore, e dopo un link la password si sceglie entro un'ora. Mette un limite a chi usa direttamente su Supabase (via 8 del V6) una sessione che il gestionale non accetta o non vede più, come quella di un recupero lasciato a metà: dopo 24 ore da lì la password non si cambia senza la casella di posta. Nelle prime 24 ore resta K12, che però alla sessione di un link la password attuale non la chiede: quel tempo lo accorciano solo il time-box e il timeout d'inattività di K2. Letto nel codice di Supabase Auth; da provare su staging (§7, punto 25). | punto 4, passo 1 |

Già in DA_FARE_LUCA, prima del lancio: 1 (repository privato), 3 (certificato per le migrazioni,
controllo che dalla 0031 in poi nessuna sia già applicata, in una stesura vecchia o con il nome di
prima della 0035, migrazioni, Security Advisor, `pg_graphql` spento, prova della cancellazione dei
dati di una persona, file dell'archivio visti dalla pulizia notturna), 4 (registrazione spenta,
password minima 12 senza caratteri obbligatori, password violate, password attuale per cambiarla,
conferma via email dalle sessioni più vecchie di 24 ore, durata dei link, modelli d'invito e
recupero, TOTP, SMTP, limiti di frequenza, sessioni di Supabase facoltative), 5 (utente del
database, indirizzo senza parametri TLS, certificato obbligatorio), 6 (segreti, copia e rotazione
della chiave, MFA sui pannelli), 7 (progetto Vercel con le variabili anche per Preview, dominio,
controllo delle intestazioni e del primo caricamento di una foto, niente demo, cron), 8 (primo
amministratore), 12 (avvocato e DPA, anche per foto e «Chi c'era» del sopralluogo e per il telefono
condiviso), 13 (backup). Dopo: 16 (distinta dei componenti), 17 (Claude), 19 (HSTS preload), 20
(protezione dei rami), 21 (scelte da confermare: durata delle sessioni, cookie del dominio, seconda
verifica per tutti, foto e bozze all'uscita e alla scadenza, dati riservati e scansioni dei
documenti per i soci; prova del sopralluogo su un iPhone e un Android veri), 22 (dopo una
cancellazione).

### 5.3 Per i moduli in costruzione

- Ogni tabella nuova deve entrare nella matrice di `test/db/permessi.test.ts`: la prova fallisce se
  manca, se non ha la RLS o se non ha la policy restrittiva `solo_dal_server` (la riga da copiare è in
  testa alla 0031). È la garanzia principale delle fondamenta.
- Ogni funzione nuova eseguibile da `authenticated` ha la sua voce in `FUNZIONI` di
  `test/db/permessi.test.ts` e, senza il claim `canale`, risponde null, false, nessuna riga o 42501
  (le funzioni pure calcolano solo dagli argomenti, senza leggere dati). Risponde così anche con la
  sola password a chi ha un'app di autenticazione, e quando il server non dice niente della seconda
  verifica (0048): le sole due che rispondono anche senza ruolo, `canale_valido()` e
  `registra_evento`, stanno nell'elenco `ANCHE_SENZA_RUOLO` della prova, con il motivo.
  Chi ridefinisce `ruolo_attivo()` parte dalla versione della 0048 e ne tiene il controllo del canale
  e quello della seconda verifica (D-049, D-076); chi ridefinisce `e_admin()` parte dalla 0031 e chi
  ridefinisce `registra_evento` dall'ultima (0036), e ne tengono il controllo del canale.
- Una policy nuova decide con le funzioni dei ruoli (`e_interno()`, `e_collaboratore()`,
  `e_investitore()`, `e_cliente()`, `mio_contatto()`, `vede_cantiere()` e le altre), che passano
  tutte da `ruolo_attivo()`; mai con `auth.uid()` da solo, che c'è anche per chi ha un'app di
  autenticazione e non ha ancora scritto il codice. L'unica che lo fa è `profili_lettura`, per il
  proprio profilo: serve a sapere dove mandare la persona.
- Un evento nuovo del registro si aggiunge all'elenco dell'ultima `registra_evento` (0036: 22 eventi,
  l'ultimo `richiesta_dati`), in una migrazione nuova, e il suo nome va in `NOMI_EVENTI`
  (`src/app/(interno)/impostazioni/_parti/valori.ts`): senza nome il filtro del registro lo scarta, e
  la prova di `valori.test.ts` lo segnala.
- Ogni azione nuova deve chiamare `richiedi*` e leggere il modulo con `leggiModulo` e uno schema Zod.
- Le colonne personali nuove vanno aggiunte al mascheramento del registro (come 0024, 0033, 0034 e
  0041).
- Una tabella nuova con dati di una persona entra in `esporta_dati_contatto` e, se serve, in
  `cancella_dati_contatto`: l'ultima versione di tutte e due è nella 0041. Un obbligo nuovo (un
  contratto o un lavoro in corso con la persona) va in `cancella_dati_contatto` e, con la stessa
  regola, in `obblighiDa` (`src/server/moduli/privacy.ts`); la pagina della cancellazione lo dice
  (`bilancio.ts`).
- Chi ridefinisce `ricerca_globale` parte dalla 0047 (che riparte dalla 0041 e cambia solo le parole
  del dettaglio, D-074) e la tiene `security_invoker`, con le colonne nello stesso ordine. Un testo
  di ricerca che copia il nome di una persona si rifà quando la cancellazione completa cambia il
  nome, come quello delle fatture nella 0041. Le parole del dettaglio sono quelle del gestionale:
  chi aggiunge un canale, uno stato, una categoria o un tipo di documento le aggiunge anche alla
  vista, e la prova in `test/db/ricerca.test.ts` lo segnala.
- Una rotta nuova che valida il file FatturaPA sta sotto `/fatture`, oppure va aggiunta a
  `outputFileTracingIncludes` (`next.config.ts`) e alla prova in `src/configurazione.test.ts`.
- `sql.grezzo` solo con testo fisso.
- Un rimando dopo un modulo POST che non passa da una Server Action usa `rimandoInterno`
  (`src/server/rimando.ts`): nella Location solo il percorso.
- Importazione: limiti su dimensione decompressa e numero di righe (C19).
- Un documento di un'operazione visibile agli investitori passa dalla regola della persona
  (`erroreInvestitore`, D-057): chi aggiunge un modo nuovo di caricare un documento, o di cambiarne
  la visibilità, la tiene, nel server (C33).
- Nei testi liberi che l'investitore legge (note delle stime, voci del diario per gli investitori)
  non va mai il prezzo atteso interno né un'altra cifra interna (C34).
- Ogni decisione di sicurezza (ruolo, MFA, permessi) si prende da dati verificati, cioè dai claim del
  token, dal database o da una risposta di Supabase Auth a quel token; mai dai dati dell'utente
  salvati nel cookie (C23, D-076). In pratica: niente `getSession().user` e niente
  `mfa.getAuthenticatorAssuranceLevel()` senza token. Chi costruisce un'identità
  (`IdentitaUtente`, `src/server/db/tipi.ts`) dice `mfaAttiva` da un dato verificato: il tipo lo
  pretende, e senza quel dato il database chiude.
- Senza la password attuale la password si sceglie in due soli passi, `scegliPassword` e
  `accettaInvito`, e solo con il permesso che `apriDaLink` scrive per la sessione aperta dal link
  (`permessoDaLink` in `src/server/auth/accesso.ts`, D-077). Un passo nuovo che cambia un dato
  d'accesso (password, email, seconda verifica) chiede la password attuale o quel permesso
  nell'azione, non solo nella pagina: le Server Actions si chiamano anche da fuori. L'id della
  sessione appena aperta si legge dal token che Supabase dà in risposta a quella richiesta
  (`sessioneDelToken` in `src/server/auth/supabase.ts`): è l'unico posto dove un token di Supabase
  si legge senza verificarne la firma, perché non arriva dal browser.
- Nel gestionale lavora solo una sessione nata dalla password: lo dice `SessioneAccesso.conPassword`,
  dal claim `amr` del token firmato, e lo applica `utenteCorrente`, da cui passano pagine, azioni e
  identità per il database (D-078). Un passo nuovo dell'accesso che legge la sessione da sé, con
  `leggiSessione()`, decide per prima cosa che cosa fare di una sessione nata da un link: di norma
  la rifiuta, con `segnaSessioneDaLink`, e la chiude se non le serve più. `conPasswordDaAmr` non si
  allarga a un altro metodo (un accesso con un fornitore esterno, una passkey, un link magico
  voluto) senza una decisione scritta: oggi un metodo che Supabase aggiunge resta fuori da solo.
  `getSession()` si usa in un solo punto, `tokenInUso` in `src/server/auth/supabase.ts`, per dire a
  Supabase quale sessione chiudere dopo un accesso riuscito (D-079): del cookie prende il token e
  nient'altro.
- Dati nella memoria del browser: il sopralluogo tiene sul telefono le foto non ancora confermate
  (14 giorni) e le bozze del taccuino (7 giorni), legate a chi le ha fatte. Le cancella «Esci»,
  anche a sessione scaduta; la scadenza no (V14.3.1, V14.3.3, D-054). Un modulo nuovo che usa la
  memoria del browser segue le stesse regole: solo ciò che serve, con una scadenza, legato alla
  persona e contato in `lavoroSulTelefono` (`src/lib/sul-telefono.ts`), perché l'avviso prima di
  «Esci» lo veda.
- Un caricamento diretto nuovo passa da `preparaCaricamento` e `confermaCaricamento`
  (`src/server/documenti.ts`), con il percorso di `percorsoDocumento`: è quello che la pulizia
  notturna riconosce per togliere i file mai confermati (0035).
- Righe d'esempio sempre di fantasia (D-075): in prove, commenti, testi d'aiuto e documenti non
  entrano immobili, lotti, procedure, persone, agenzie, telefoni o importi presi da un foglio.
  `src/riservatezza.test.ts` ferma i collegamenti alla pagina di un annuncio o di un lotto su un
  portale; il resto lo guarda chi scrive.

## 6. Rotazione della chiave di cifratura

Dove: pagina Impostazioni → **Chiavi di cifratura** (`src/app/(interno)/impostazioni/chiavi/`), solo
per l'amministratore con la seconda verifica, che conta le righe per chiave e lancia la ricifratura
(`statoChiavi` e `ricifraTutto` in `src/server/riservati.ts`; prova `test/db/moduli/riservati.test.ts`;
D-050). Il commento in testa a `src/server/cifratura.ts` riassume i passi; DA_FARE 6 rimanda qui.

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
4. Da qui i dati nuovi o modificati usano la chiave 2; i vecchi si leggono ancora con la 1. Apri
   Impostazioni → Chiavi di cifratura: «Chiave attiva» deve dire 2 e, nella tabella «Righe per
   chiave», la 1 risulta «Da ricifrare» e la 2 «Attiva». Se la pagina dice «Le chiavi di cifratura
   non si leggono», la variabile è scritta male; se una versione risulta «Manca sul server», sul
   server manca una chiave che cifra ancora dei dati. In tutti e due i casi correggi la variabile e
   rifai il deploy prima di andare avanti.
5. Ricifra i dati vecchi: nella stessa pagina, sezione «Rotazione», premi «Ricifra con la chiave
   attiva» e conferma con «Ricifra» (il pulsante c'è solo se ci sono righe da ricifrare). Il server
   riscrive tutte le righe con la chiave attiva in una sola transazione: se una riga non si apre non
   cambia niente e la pagina lo dice («Ricifratura annullata, nessun dato è cambiato…»); se nel
   frattempo la chiave attiva è cambiata, si ferma. Alla fine la pagina dice «Ricifrate N righe con la
   chiave versione 2.» e nel registro resta l'evento `chiavi_ricifrate`, con il numero di righe e la
   versione.
6. Controlla nella stessa pagina: «Righe da ricifrare» a 0 e la chiave 1 «Non usata: si può togliere».
   Lo stesso conto, se vuoi, nell'editor SQL di Supabase:
   `select chiave_versione, count(*) from public.contatti_riservati group by 1;`
   Deve restare solo la versione nuova.
7. Togli la vecchia (la variabile diventa `2:NUOVA`) e rifai il deploy solo quando il controllo del
   passo 6 è a posto e nessuna copia di sicurezza che tieni contiene più dati cifrati con la vecchia (7
   giorni con i backup del piano Pro; per le copie fatte a mano, finché le conservi). Fino ad allora la
   vecchia resta nel gestore di password.
8. Staging e produzione hanno chiavi diverse (DA_FARE 6): la rotazione si fa per ciascuno.

Quando: subito se la chiave può essere uscita (persona che lascia l'azienda e aveva accesso ai
pannelli, chiave vista o copiata, incidente di Vercel). Una cadenza fissa non è stata decisa (V11.1.1,
C6).

Gli altri segreti:

- `GESTIONALE_SEGRETO`: si cambia in Vercel e si rifà il deploy. Le firme e le impronte fatte con il
  valore vecchio non valgono più: ricevute dei caricamenti in corso (fino a 15 minuti), impronte dei
  tentativi d'accesso, che ripartono da zero, e cookie dell'ultima attività: chi è entrato da più di 60
  minuti deve rientrare (D-050). Senza `GESTIONALE_SEGRETO` il gestionale chiude ogni sessione.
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
   registro, `src/server/moduli/impostazioni.ts`); Impostazioni → Chiavi di cifratura senza versioni
   «Manca sul server» e apertura di una scheda con dati riservati (prova che le chiavi sono giuste);
   accesso di un amministratore con il codice.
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
npx vitest run test/db/permessi.test.ts test/db/regole.test.ts test/db/accesso.test.ts \
  test/db/sessioni.test.ts test/db/moduli/privacy.test.ts test/db/moduli/riservati.test.ts
npx vitest run src/proxy.test.ts src/configurazione.test.ts src/app/esci/route.test.ts \
  src/app/accesso/campi-password.test.ts src/server/auth src/server/ambiente.test.ts \
  src/server/db/postgres.test.ts src/server/moduli/azioni.test.ts src/server/rimando.test.ts
npx vitest run src/server/cifratura.test.ts src/server/archivio/riconosci.test.ts \
  src/server/ruoli.test.ts src/server/cron.test.ts src/lib/link.test.ts mcp
npx vitest run test/db/moduli/documenti.test.ts test/db/moduli/rubrica.test.ts \
  src/app/api/conservazione/route.test.ts src/lib/sul-telefono.test.ts \
  "src/app/(interno)/sopralluogo/_lib"
npx vitest run test/db/moduli/area.test.ts test/db/moduli/condivisi.test.ts \
  test/db/moduli/cruscotto.test.ts src/server/demo/area.test.ts src/app/area src/ui/area \
  "src/app/(interno)/_parti/documenti" "src/app/(interno)/_cruscotto"
npx vitest run test/db/moduli/renovation.test.ts test/db/moduli/fatture.test.ts \
  test/db/moduli/archivio-documenti.test.ts test/db/ricerca.test.ts src/server/demo/dati.test.ts \
  "src/app/(interno)/renovation" "src/app/(interno)/fatture" "src/app/(interno)/documenti" \
  "src/app/(interno)/scadenze" "src/app/(interno)/impostazioni/privacy" src/server/fatturapa
npm audit --omit=dev --audit-level=high            # atteso: 0 vulnerabilità alte o critiche
npm run prova:e2e                                  # Playwright; nel CI è «Gestionale nel browser»
cd .. && npm run db:prova                          # anche la connessione verificata di db:migra
```

Cosa provano le prove nuove del primo giro: `permessi.test.ts` (token di Supabase senza canale,
`solo_dal_server` su ogni tabella, catalogo `FUNZIONI`, `registra_evento`); `accesso.test.ts` (blocco,
lucchetto, limite per IP, regole della password con i dati della persona); `sessioni.test.ts` e
`scadenza.test.ts` (scadenza, `permesso_negato`); `src/proxy.test.ts` (controllo d'origine, prefetch,
CSP di produzione, nonce, scadenza, pagine dei link); `configurazione.test.ts` (CSP dei file statici);
`esci/route.test.ts` (uscita e `Clear-Site-Data`); `password.test.ts`, `campi-password.test.ts`;
`supabase.test.ts` (guasti); `ambiente.test.ts` e `postgres.test.ts` (TLS in produzione);
`azioni.test.ts` (prototipo); `riservati.test.ts` (chiavi e ricifratura); `mcp/strumenti.test.ts`
(i due tetti di `token_rifiutato`).

Cosa provano le prove nuove dell'integrazione di rubrica e sopralluogo (`cd5bc94`):
`src/proxy.test.ts` (sei prove su «Esci» con la sessione già scaduta o chiusa da un'altra scheda:
"storage", uscita locale, cookie tolti, destinazioni, nessun "storage" con GET, 403 da un'altra
origine senza pulizia); `documenti.test.ts` (conferma ripetuta, anche dopo la scadenza; due conferme
insieme; permesso perso tra due conferme; file che non passa i controlli; pulizia dei file mai
confermati, chiesta solo dal servizio); `conservazione/route.test.ts` (cinque prove: senza segreto
404, file tolti accanto all'esito, archivio che non risponde senza 500 e senza percorsi nei log,
database che fallisce); `sul-telefono.test.ts` (foto e bozze di chi esce, scadenze, avviso prima di
«Esci» anche quando la memoria non risponde, indicatore del guscio); `bozza.test.ts` (il recupero
delle bozze e il conteggio prima di «Esci» vedono le stesse); `rubrica.test.ts`
(`riservati_presenti` per ogni ruolo, a `aal1`, senza canale, e 42501 per `anon`); nel browser
`e2e/uscita.spec.ts` (quattro prove dal computer) ed `e2e/uscita-telefono.spec.ts` (una dal
telefono).

Cosa provano le prove nuove di area dell'investitore e cruscotto (`38086b6`, `ccac5f4`; a `ccac5f4`
le prove Vitest sono 2317 in 124 file): `test/db/moduli/area.test.ts` (isolamento tra due
investitori anche passando gli id dell'altra, documenti di un'operazione legati alla persona, mai i
documenti d'identità né le bozze, avvisi che si leggono e si segnano solo propri, dati riservati del
profilo solo come presenza, una richiesta dei propri dati al giorno, funzioni dell'area vuote per
gli altri ruoli e senza canale); `src/server/demo/area.test.ts` (dati dimostrativi dell'area, niente
prezzi attesi interni nei testi che l'investitore legge); `test/db/moduli/condivisi.test.ts`
(`investitoriOperazione` solo per gli interni, anche nel codice); `test/db/moduli/cantieri.test.ts`
(il collaboratore non segna una voce del diario per gli investitori); `valori.test.ts`,
`azioni.test.ts` e `ModuloDocumento.test.ts` dei documenti (la regola della persona, nel server
prima del link firmato, e i valori rimessi dopo un errore); `src/app/area/error.test.ts` e
`layout.test.ts` (pagina d'errore con il solo codice, numero degli avvisi);
`src/app/area/lingua/route.test.ts` (il cambio della lingua torna con un percorso, e da un altro
sito non scrive niente); le prove del cruscotto (`src/app/(interno)/_cruscotto/valori.test.ts`,
`sezioni.test.ts`, `test/db/moduli/cruscotto.test.ts`: chi non è interno non legge niente). Nel
browser `e2e/investitore.spec.ts` (10 prove dal computer: anche lo stesso 404 per il contratto di
un'altra investitrice e per un documento inventato, e le pagine interne che rimandano all'area) ed
`e2e/investitore-telefono.spec.ts` (2 prove dal telefono); il giro delle pagine (`e2e/giro.ts`)
parte ora da ogni voce del menu, fino a 400 pagine. Corsa completa all'integrazione: 30 prove nel
browser (26 dal computer, 4 dal telefono), 29 verdi al primo giro; quella dell'area in inglese ha
trovato il rimando assoluto del cambio di lingua e, dopo la correzione, è passata con le altre 11
prove dell'investitore.

Cosa provano le prove nuove di Ragoni Renovation e di documenti, fatture e scadenze (`f7ca9a6`) e
della loro integrazione (0041; alla fine le prove Vitest sono 2527 in 139 file, tutte verdi):
`test/db/moduli/renovation.test.ts` (chi è escluso non legge e non scrive niente del modulo; il
cliente legge solo le sue offerte inviate e i suoi incarichi firmati; la guardia sugli interni anche
nel codice; un incarico per offerta; un incarico firmato non torna in bozza e, con tranche
fatturate, non si cancella; le regole delle voci); `test/db/moduli/fatture.test.ts` (la nota interna
non la legge il cliente; decimali; numero all'emissione; file valido per lo schema; scarto con
progressivo nuovo e società e data ferme; un solo invio alla volta, anche se le ricevute non
arrivano; il codice fiscale dei privati solo per l'amministratore; scadenzario per settimane,
scadute e somme nel database); `test/db/moduli/archivio-documenti.test.ts` (il socio non vede i
documenti d'identità, il collaboratore solo i suoi cantieri, chi non vede un documento non sa che
c'è, cancellazione solo dell'amministratore con la traccia nel registro); `test/db/ricerca.test.ts`
(offerte, incarichi e fatture solo per chi li vede); `test/db/moduli/privacy.test.ts` (esportazione
con offerte, incarichi, stime e segnalati; cancellazione parziale con un incarico o un cantiere in
corso; cancellazione completa senza nota delle fatture, avvisi, note AI e note di offerte e
incarichi, e il vecchio nome che non trova più niente; il testo delle note AI «***» nel registro);
`test/db/moduli/condivisi.test.ts` (il filtro dei documenti d'identità nel codice, con l'identità
dell'amministratore senza `eAdmin`); `src/configurazione.test.ts` (lo schema FatturaPA nel pacchetto
di tutte le rotte sotto `/fatture`, con il picomatch di Next);
`impostazioni/privacy/cancella/bilancio.test.ts` (la pagina dice quello che fa la funzione);
`src/server/demo/dati.test.ts` (dati dimostrativi dei due moduli e id fissi);
`mcp/strumenti.test.ts` (le scadenze della settimana come la pagina). Nel browser
`e2e/renovation.spec.ts` (offerta dal listino, inviata e accettata, incarico con le tranche, foglio
da stampare), `e2e/fatture.spec.ts` (emissione con il numero, file XML, invio allo SDI simulato; una
fattura ricevuta e scaduta tra le scadute dello scadenzario) ed `e2e/archivio.spec.ts` (il
collaboratore ha «Archivio» nel menu e vede solo il suo cantiere; un documento di un altro cantiere
dà lo stesso 404 di uno inventato). Il giro delle pagine apre ora anche `/renovation`, `/documenti`,
`/fatture` e `/scadenze`; restano fuori `/importa` e `/sito`, e il file `/fatture/[id]/xml`, che si
scarica.

Cosa provano le prove nuove del secondo giro, per la seconda verifica (`5982646`, 0048, D-076; le
prove Vitest sono 2735 in 150 file, tutte verdi): `src/server/auth/supabase.test.ts` (con `aal2` nel
token nessuna richiesta in più; con `aal1` decide la risposta di Supabase a `getUser()`: fattore
confermato, fattore a metà, nessun fattore; i fattori scritti nel cookie non si leggono, nemmeno
quando dicono il contrario; un guasto di Supabase resta un guasto; sessione non più riconosciuta,
utente che non c'è più o diverso da quello del token: nessuna sessione; `accedi` legge i fattori
dalla risposta di quell'accesso); `test/db/permessi.test.ts` (sette identità con la sola password
nella matrice: tre senza app, che vedono come il loro ruolo, tre con l'app e una senza il claim, che
non vedono niente; per ogni funzione di `FUNZIONI` niente a `aal1` con l'app attiva o senza il
claim, e la controprova per gli esterni senza app; l'elenco `ANCHE_SENZA_RUOLO` corrisponde al
catalogo; senza la 0048 falliscono 44 prove); `test/db/accesso.test.ts` (chi ha già un'app non ne
comincia e non ne conferma un'altra, senza che il codice sia provato né scritto un evento; «Esci» ed
«Esci da tutti i dispositivi» riescono con Supabase fermo, e un errore che non è un guasto non si
nasconde); `test/db/sessioni.test.ts` (l'investitore con l'app, con la sola password, legge il suo
profilo e nient'altro, e `richiediUtente` lo manda al codice; dopo il codice legge le sue posizioni;
l'investitrice senza app legge le sue con la sola password); `test/db/moduli/area.test.ts` (prima
del codice l'area non dà nessuna cifra, nemmeno chiamando le funzioni del database). Nel browser
`e2e/accesso.spec.ts`: tra la password e il codice `/area`, `/area/documenti` e `/accesso/mfa`
rimandano al codice. Le persone di prova dei moduli entrano ora come in produzione: chi non ha
un'app, con la sola password.

Per la password scelta senza quella attuale (`e3a5782`, D-077; le prove Vitest sono 2764 in 151
file, tutte verdi): `src/server/auth/permesso-password.test.ts` (il permesso vale solo per la
sessione, la persona e il tipo di link per cui è nato; la scadenza è dentro la firma; con un altro
segreto, ritoccato o malformato non vale); `test/db/accesso.test.ts` (il link scrive il permesso,
HttpOnly e con la sua durata, e l'accesso nel registro con il metodo; link non valido, vuoto o
troppo lungo; recupero rifiutato a chi è sospeso o non ha un profilo e invito a chi ne ha già uno,
con la sessione chiusa; una sessione normale non sceglie la password da nessuna delle due azioni, e
il rifiuto resta nel registro una volta; permessi di un'altra sessione, di un'altra persona,
dell'altro tipo, scaduti o ritoccati; dopo il recupero la password è cambiata, il permesso consumato
e si è fuori da tutti i dispositivi; con l'app prima il codice, e il permesso vale ancora; l'invito
crea il profilo, e chi ne ha già uno non cambia la password nemmeno con un invito in attesa);
`src/server/auth/supabase.test.ts` (la conferma del link dà la persona e l'id della sessione letti
dalla risposta di Supabase, e senza id la sessione si chiude; il cambio da Sicurezza manda anche la
password attuale, quello dopo un link no); `src/proxy.test.ts` (alla scadenza della sessione il
proxy toglie anche il permesso). Nel browser `e2e/password.spec.ts`: con una sessione normale le due
pagine rimandano al link scaduto e la sessione resta; l'invito porta alla scelta della password e
poi all'accesso con email e password; senza il cookie del permesso la password non cambia nemmeno
con la pagina già aperta; dopo il recupero l'altro dispositivo è fuori, la password di prima non
vale più e quella nuova sì.

Per le sessioni nate da un link (`73de7de`, D-078; le prove Vitest sono 2783 in 151 file, tutte
verdi): `src/server/auth/scadenza.test.ts` e `src/server/auth/supabase.test.ts` (la sessione è nata
dalla password solo se tra i metodi di `amr` c'è `password`, anche dopo il codice dell'app e in
qualunque ordine; il link di un'email, un altro nome, un claim che manca o di un'altra forma, no);
`test/db/sessioni.test.ts` (chi non ha un'app: con la password c'è, con il link no, nemmeno dopo il
codice; una sessione che non dice com'è nata vale come una nata da un link; pagine e azioni mandano
all'accesso, e il tentativo resta nel registro una volta ogni 10 minuti per persona; senza
sessione, o con una scaduta, nessuna riga; togliendo il controllo da `utenteCorrente` falliscono 5
prove); `test/db/accesso.test.ts` (la sessione di un link non attiva un'app, nemmeno a metà del
recupero, e a Supabase non si chiede niente; non cambia la password da Sicurezza nemmeno con quella
attuale giusta; il permesso è della sessione nata dal link, e una nata dalla password non lo ha
nemmeno con lo stesso id; durante il recupero il codice si prova solo con il permesso, conta per il
blocco e dopo si torna a scegliere la password; senza permesso, scaduto o dell'invito, il codice
non si prova e la sessione si chiude; uscire si può, da questo dispositivo e da tutti). Nel browser
`e2e/password.spec.ts`: dopo il link di recupero `/cantieri`, `/sicurezza` e `/accesso/mfa` portano
all'accesso, e la scelta della password si apre; chi è entrato con la password attiva l'app; chi ha
l'app, nel recupero, scrive prima il codice, sceglie la password e nel gestionale entra solo dopo,
con la password nuova e il codice.

Per la sessione di prima all'accesso (`cd93506`, D-079; le prove Vitest sono 2792 in 151 file, tutte
verdi): `src/server/auth/supabase.test.ts` (dopo un accesso riuscito si chiude la sessione che il
browser aveva, con il suo token e `scope` `local`, dopo l'accesso e non prima; con una password
sbagliata o un guasto resta com'è; senza una sessione di prima, o con un cookie senza token, non si
chiude niente; se la chiusura non riesce l'accesso vale lo stesso, e nei log non finiscono né il
token né l'email; i dati dell'utente scritti nel cookie non si leggono). Nel browser
`e2e/accesso.spec.ts`: un'investitrice si ferma tra la password e il codice; con i cookie copiati
la pagina del codice si apre ancora dopo una password sbagliata, e non più dopo un accesso
riuscito. Prove nel browser: tutte e 45, su computer e telefono, dopo C38; dopo C39 le 29 di
accesso, password, uscita e area dell'investitore, su computer. Le altre le rifà il CI a ogni invio.

Segreti nel repository (atteso: solo i segnaposto di `.env.example`, `docs/DA_FARE_LUCA.md` e di questo
documento, più l'indirizzo finto `postgres://utente:segreto-finto@db.esempio.test…` delle prove
`src/server/ambiente.test.ts` e `src/server/db/postgres.test.ts`, come nella ricerca del 10/12/2026
rifatta dopo il primo giro di correzioni):

```bash
git grep -nE 'sb_secret_|eyJhbGciOi[A-Za-z0-9_-]{20,}|BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|postgres(ql)?://[^:@/ ]+:[^@/ ]+@'
```

### Controlli a mano dopo il rilascio

1. Intestazioni di una pagina: `curl -sI https://app.ragonigroup.com/accesso`. Attesi:
   `content-security-policy` con `nonce-`, `'strict-dynamic'` e `frame-ancestors 'none'`, senza
   `unsafe-eval` né `unsafe-inline`; `strict-transport-security: max-age=63072000; includeSubDomains; preload`;
   `x-content-type-options: nosniff`; `x-frame-options: DENY`; `referrer-policy: same-origin`;
   `cache-control` con `no-store`. Ripeti: il nonce deve cambiare a ogni richiesta. Su un file
   statico (`/_next/static/…`, il comando è in DA_FARE 7, passo 5): `content-security-policy:
   frame-ancestors 'none'`.
2. Richiesta da un'altra origine:
   `curl -s -D - -o /dev/null -X POST -H 'Origin: https://esempio.it' https://app.ragonigroup.com/esci`.
   Atteso `403` con `content-security-policy: default-src 'none'; frame-ancestors 'none'`; controlla
   che anche qui ci siano HSTS e `nosniff`. Nei log di Vercel c'è la riga «proxy: 403, origine non
   ammessa: POST /esci».
3. `curl -s -o /dev/null -w '%{http_code}\n' -X TRACE https://app.ragonigroup.com/`: mai 200.
4. `curl -s -o /dev/null -w '%{http_code}\n' https://app.ragonigroup.com/.git/config`: rimando ad
   `/accesso` o 404, mai 200 con contenuto.
5. `curl -s https://app.ragonigroup.com/api/salute`: solo `{"stato":"ok"}`.
6. `curl -s -o /dev/null -w '%{http_code}\n' https://app.ragonigroup.com/api/conservazione`: 404.
7. `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Authorization: Bearer rg_falso' https://app.ragonigroup.com/api/mcp`:
   401. Con GET: 405.
8. TLS: `nmap --script ssl-enum-ciphers -p 443 app.ragonigroup.com` (o SSL Labs): solo TLS 1.2 e 1.3.
9. Nel browser (strumenti per sviluppatori → cookie): `sb-…-auth-token` e `rg_attivita` con
   HttpOnly, Secure, SameSite=Lax; lo stesso `rg_permesso_password`, che c'è solo dopo aver aperto
   un link d'invito o di recupero (punto 17).
10. Con un utente di prova: le prime 4 password sbagliate danno sempre «Email o password non
    corretti.», la quinta «Troppi tentativi. Riprova tra 15 minuti.» e da lì l'email resta bloccata
    finché i cinque errori non escono dalla finestra di 15 minuti; nel registro ci sono 5
    `accesso_negato` e un `blocco_accesso` con fase `password`. Lo stesso con 5 codici sbagliati
    sulla seconda verifica: 5 `mfa_negata`, poi `blocco_accesso` con fase `mfa` e l'uscita. Un guasto
    di Supabase non conta come tentativo (pagina «Qualcosa non ha funzionato», nessun
    `accesso_negato`): a mano non si prova, lo provano `supabase.test.ts` e `test/db/accesso.test.ts`.
11. Un socio senza seconda verifica finisce su `/accesso/mfa`; un amministratore senza codice non vede
    dati.
12. Copia il cookie di sessione, esci, riusalo con curl. Con una sessione con la sola password (un
    collaboratore di prova senza app di autenticazione) deve fallire subito, con il rimando ad
    `/accesso` (D-076). Con una sessione `aal2` oggi funziona fino alla scadenza del token (C8); dopo
    la correzione deve fallire.
13. Data API dopo la 0031: con un utente di prova entrato nel gestionale, prendi il token d'accesso
    dal cookie `sb-…-auth-token` (decodificato come al punto 16) e prova
    `curl -s "https://<ref>.supabase.co/rest/v1/profili?select=id" -H "apikey: <chiave pubblicabile>" -H "Authorization: Bearer <token>"`.
    Atteso `[]`: senza il server, con il solo token della persona, non si legge niente. Dopo K1
    (`pg_graphql` spento) `https://<ref>.supabase.co/graphql/v1` non deve rispondere con lo schema.
14. Registro: verifica della catena dalla pagina del registro (`verifica_registro()`).
15. Pannello di Supabase: impostazioni di DA_FARE 4, regione UE (K8), backup attivi (DA_FARE 13).
16. MFA dal cookie (C23, chiusa: D-076), una volta, su staging: con un investitore di prova che ha
    attivato la MFA, accedi con la password e fermati su `/accesso/verifica`; decodifica il cookie
    `sb-…-auth-token` (dopo `base64-`, a volte diviso in `.0` e `.1`), togli `factors` dai dati
    dell'utente, ricodificalo e apri `/area`. Atteso: torna a `/accesso/verifica`. Con lo stesso
    cookie `/accesso/mfa` non propone un'altra app: rimanda al codice. Con un socio, nello stesso
    modo, lo stesso rimando. Poi, con un investitore di prova senza app: entra con la sola password
    e vede la sua area (se non vede niente, la 0048 è stata applicata prima di aggiornare il
    gestionale: DA_FARE 3).
17. Password senza quella attuale (C24, chiusa: D-077), una volta, su staging, contro Supabase vero.
    1. Da una sessione normale apri `/accesso/nuova-password/scegli` e `/accesso/invito/password`:
       tutte e due rimandano alla pagina del link con «non è valido o è scaduto», e la sessione
       resta aperta.
    2. Chiedi il recupero per un collaboratore di prova, apri il link dall'email e premi
       «Continua»: tra i cookie c'è `rg_permesso_password` (HttpOnly, Secure, SameSite=Lax, 15
       minuti). Salva la password: arrivi all'accesso con «Password cambiata. Entra con quella
       nuova.», un altro dispositivo dove eri dentro è fuori, e nel registro ci sono `accesso` con
       metodo `recupero` e `password_cambiata`.
    3. Ripeti il recupero ma, prima di salvare, cancella il cookie `rg_permesso_password`: la
       password non cambia, torni alla pagina del link e nel registro c'è `permesso_negato`.
    4. Invita una persona di prova: dopo «Salva la password» arriva all'accesso ed entra con email
       e password. Il link già usato non si riapre.
    5. Con la MFA attiva, dopo il link di recupero `/accesso/nuova-password/scegli` chiede prima il
       codice, anche con i fattori tolti dal cookie (punto 16), e dopo il codice si apre ancora;
       chiamando Supabase direttamente deve essere Supabase a rifiutare il cambio senza `aal2`.
    6. Dopo aver acceso «Require current password when updating» (K12, DA_FARE 4, passo 1): il
       cambio da Sicurezza funziona con la password attuale giusta; invito e recupero funzionano
       ancora; e con il token di una sessione normale
       `curl -s -X PUT "https://<ref>.supabase.co/auth/v1/user" -H "apikey: <chiave pubblicabile>" -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"password":"<una password nuova>"}'`
       risponde 400, non con l'utente aggiornato. Usa un utente di prova: se l'impostazione è
       spenta, quel comando la password la cambia davvero.
18. Caricamento diretto (C26): prepara un caricamento, aspetta 20 minuti e manda il file con il link
    firmato. Oggi Storage lo accetta (il link vale 2 ore) e la conferma è rifiutata. Il file resta
    nel bucket senza documento fino alla pulizia notturna, che lo toglie quando ha più di un giorno:
    entro due notti non deve esserci più (Supabase → Storage → `archivio`), e nei log di Vercel non
    deve esserci la riga «[conservazione] file mai confermati non tolti».
19. «Esci» (strumenti per sviluppatori → Network, con «Preserve log» acceso): la risposta di
    `POST /esci` è un `303` verso `/accesso?esito=uscito`, con `clear-site-data: "cache", "cookies",
    "storage"`. Dopo, nella scheda Application non restano cookie `sb-…` né `rg_attivita`, né foto e
    bozze del sopralluogo (IndexedDB «ragoni-sopralluogo», localStorage «ragoni:sopralluogo:…»). Con
    «Esci da tutti i dispositivi» (pagina Sicurezza) l'esito è `uscito-ovunque` e nel registro c'è
    `uscita_ovunque`. Con una bozza del sopralluogo non salvata, prima di uscire compare il dialogo,
    con «Aspetta», «Esci lo stesso» e la frase sul telefono condiviso.
20. Scadenza della sessione: entra, lascia il gestionale fermo per più di 60 minuti e poi apri una
    pagina interna. Atteso il rimando a `/accesso?motivo=scaduta` (con `&da=` e la pagina chiesta),
    l'avviso «Sessione scaduta: entra di nuovo» e, sulla risposta che ha chiuso la sessione,
    `clear-site-data: "cache", "cookies"` senza `"storage"`: una bozza del sopralluogo resta. Dopo
    12 ore dall'accesso succede lo stesso anche a chi lavora senza pause. Poi entra, lascia di nuovo
    il gestionale fermo per più di 60 minuti e premi «Esci» (con una bozza, «Esci lo stesso»): atteso
    un `303` verso `/accesso?esito=uscito` con `clear-site-data: "cache", "cookies", "storage"`, e la
    bozza non c'è più.
21. Due persone sulla stessa scheda (C32), una volta, su staging: il primo interno, con il telefono
    in modalità aereo, scatta una foto in un sopralluogo di prova e, senza ricaricare la pagina,
    aspetta che la sessione scada; poi toglie la modalità aereo e, quando la scheda porta
    all'accesso, un secondo interno entra da lì, sempre senza ricaricare né chiudere la scheda.
    Oggi la foto può salire a nome del secondo (Documenti dell'immobile, e nel registro
    l'inserimento è del secondo); dopo la correzione deve restare ferma finché non rientra il primo.
22. Area dell'investitore, una volta, su staging, con due investitori di prova nella stessa
    operazione: dalla scheda dell'operazione (Documenti) carica un contratto «Visibile agli
    investitori dell'operazione» legato al primo. Il secondo non lo vede in Documenti, e
    l'indirizzo `/documenti/<id>/apri` gli risponde come un id inventato (404). Prova poi a caricare
    un contratto visibile senza scegliere la persona: deve rifiutare con «Scegli di quale
    investitore è…». Nel profilo del primo, codice fiscale e IBAN compaiono solo come «Registrato» e
    «•••• 123». Premi due volte «Richiedi i tuoi dati»: la stessa conferma, e nel registro un solo
    `richiesta_dati`.
23. Fatture, una volta, su staging o sull'anteprima di Vercel: da una fattura emessa di prova
    tocca «Scarica il file XML». Atteso un file `IT…_…xml` scaricato, con `content-type:
    application/xml; charset=utf-8`, `content-disposition: attachment`, `cache-control: no-store` e
    `x-content-type-options: nosniff`. Se invece si torna alla scheda con un errore, controlla che
    lo schema FatturaPA sia nel pacchetto (`outputFileTracingIncludes` in `next.config.ts`): in
    produzione, senza lo schema, il controllo si ferma con un errore e il file non si scarica. Con
    un socio, una fattura a un privato senza partita IVA non mostra né il link né «Invia». Un
    collaboratore che apre `/fatture` non entra.
24. Archivio, una volta, su staging: con un collaboratore assegnato a un cantiere, «Archivio» c'è
    nel menu e mostra solo i documenti di quel cantiere; l'indirizzo di un documento di un altro
    cantiere risponde «Pagina non trovata», e il suo `/apri` 404. Con un socio, il tipo
    «Identità» non c'è tra quelli da caricare e un documento d'identità non compare.
25. Sessioni nate da un link e sessione di prima (C38 e C39, chiuse: D-078, D-079), una volta, su
    staging, contro Supabase vero.
    1. Recupero senza app di autenticazione: chiedi il recupero per un collaboratore di prova, apri
       il link dall'email, premi «Continua» e, senza scegliere la password, apri `/cantieri`.
       Atteso: la pagina dell'accesso, non il gestionale; nel registro `accesso` con metodo
       `recupero` e `permesso_negato` con il motivo «sessione nata da un link». Tornando a
       `/accesso/nuova-password/scegli` entro il quarto d'ora la password si sceglie ancora.
    2. Recupero con l'app: dopo «Continua» arriva la pagina del codice; dopo il codice la scelta
       della password, e `/cantieri` (o `/area`) porta ancora all'accesso. Salvata la password si
       entra con quella nuova e con il codice.
    3. Il claim `amr` nel token vero: decodifica il cookie `sb-…-auth-token` come al punto 16,
       prendi `access_token` e leggine la parte centrale (è un JWT), dopo un accesso normale e dopo
       un link di recupero. Attesi: nel primo il metodo `password`, anche dopo il codice dell'app e
       dopo un'ora di lavoro, quando il token è stato rinnovato; nel secondo `otp`, senza
       `password`. Se dopo un accesso normale `password` non c'è, nel gestionale non entra
       nessuno: fermati e non andare in produzione.
    4. Sessione di prima (C39): con un investitore di prova che ha l'app, accedi e fermati alla
       pagina del codice; copia i cookie del gestionale (`sb-…` e `rg_attivita`) in un altro
       browser e apri lì `/accesso/verifica`: si vede la pagina del codice. Nel primo torna a
       `/accesso` e riscrivi email e password. Nel secondo ricarica: atteso il rimando a
       `/accesso?errore=sessione`.
    5. Dopo aver acceso «Secure password change» (K13, DA_FARE 4, passo 1): il cambio da
       Sicurezza, un invito e un recupero funzionano come prima.
