# Progresso del gestionale

Piano a checklist del gestionale di Ragoni Group (`app.ragonigroup.com`), con lo stato di ogni punto.
Si lavora sul branch `gestionale-v1`. Se la sessione si interrompe: si rilegge questo file e
[DECISIONI.md](DECISIONI.md) e si riparte dal primo punto aperto.

Legenda: `[x]` fatto e provato · `[~]` in corso o fatto in parte (la nota dice cosa manca) · `[ ]` da fare.

## Fase 0 · Avvio

- [x] Lettura del repository: README, migrazioni 0001-0003, `scripts/prova-db.mjs`, `scripts/migra.mjs`, `src/lib/server`, `src/lib/contenuti/it.ts`
- [x] Controllo della visibilità del repository: **pubblico** (vedi DA_FARE_LUCA.md, punto 1)
- [x] Branch `gestionale-v1` creato da `main`
- [x] Documenti di lavoro: PROGRESSO.md, DECISIONI.md, DA_FARE_LUCA.md

## Fase 1 · Fondamenta tecniche

- [x] Scheletro `gestionale/`: Next.js 16 (App Router), TypeScript strict, ESLint, Vitest; Playwright installato (configurazione e prove e2e nella Fase 3)
- [x] Emulazione minima di Supabase condivisa tra le prove del sito e del gestionale (`supabase/prove/supabase-minimo.sql`)
- [x] Database: migrazioni 0004-0012 (fondamenta, anagrafiche, mercato e aste, operazioni e cassa, Renovation e cantieri, fatture, viste e privacy, parametri, eventi), RLS su ogni tabella, registro in sola aggiunta con catena di impronte
- [x] Prove dei permessi: per ogni tabella e ogni ruolo chi legge e scrive cosa (`test/db/permessi.test.ts`), regole del dominio, ricerca, parametri
- [x] Accesso al database: identità dell'utente (ruolo `authenticated` + claims) e identità di servizio, su Postgres e su PGlite
- [x] Modalità dimostrativa: PGlite in `.demo/`, accesso finto, attiva solo con `GESTIONALE_DEMO=1` in sviluppo; il build si ferma se è attiva
- [x] Intestazioni di sicurezza: CSP con nonce (`src/proxy.ts`), HSTS, frame-ancestors none, cookie HttpOnly
- [x] Cifratura applicativa AES-256-GCM con rotazione delle chiavi (`src/server/cifratura.ts`)
- [x] Archivio dei file: bucket privato, link firmati brevi, tipo e dimensione controllati dal contenuto
- [x] Interfaccia: identità del sito, componenti (`src/ui`, guida `src/ui/LEGGIMI.md`, campionario in `/kit`), guscio con menu da computer e da telefono; 42 controlli nel browser verdi (computer e iPhone, axe)
- [x] Build ermetico (`turbopack.root` sulla cartella), schemi FatturaPA nel pacchetto delle fatture, `vercel.json` in `fra1`

## Fase 2 · Moduli in piedi

1. [x] Fondamenta: inviti, ruoli, MFA, sessioni, blocco dopo tentativi falliti, uscita ovunque, recupero, ricerca globale (`/cerca`), pagina Sicurezza, parametri con storico e registro nel database; Impostazioni: parametri a versioni con il confronto, utenti e inviti, token MCP, registro con la verifica d'integrità e il filtro per riga, privacy (76 prove)
2. [x] Conti delle operazioni: motore del Calcolo ROI, max veloce, cessione del preliminare, aste, Renovation, ripartizione, cassa, investitori in `src/conti`, con il test di accettazione al centesimo · in corso: pagine `/conti` · motore rivisto e corretto (535 prove verdi su conti, FatturaPA e SDI) · pagine fatte: elenco dei calcoli, nuovo calcolo con anteprima dal vivo, risultato per scenario, versioni e Definitivo, Max veloce (100 prove)
3. [x] Mercato libero: Pipeline con evidenza e colori sul prezzo, Chiamate per contatto, Archivio con «rimetti in Pipeline», nuovo annuncio con doppioni (stessa regola dello strumento MCP, `src/server/annunci.ts`), scheda immobile con Note mie solo per l'amministratore e check list documentale (107 prove)
4. [x] Aste: Lotti vivi con triage e watchlist, Censimento con promozione, Archivio esiti con statistiche e «il nostro max avrebbe vinto», calendario di termini, visite e gare, inserimento rapido, esiti con ribasso (formule nel motore, `@/conti/aste.ts`) (76 prove)
5. [x] Operazioni: tabellone per stato, scheda con i 5 gate (aperto, chiuso, condizione sospensiva, con chi e quando), check list, Calcolo ROI collegato, previsti contro realizzati, libro cassa, cronoprogramma, vendita unità per unità, prospetto di ripartizione in versioni con approvazione protetta nel database (0016) e stampa (77 prove)
6. [x] Cassa: movimenti con effetto in banca, salvadanai per persona e per operazione, «chi ha messo cosa», quadratura con la banca, estratti conto CSV con anteprima e abbinamento ai movimenti (82 prove)
7. [x] Soci e investitori: posizioni nelle tre formule con firma e stime all'avvio, stime successive con storico, calendario di rimborsi e distribuzioni, rendiconto per persona e per operazione con simulazione della ripartizione, vista di gruppo senza paniere, riepilogo annuale in PDF in italiano e inglese; note interne in tabelle che l'investitore non legge (D-041)
8. [~] Ragoni Renovation e cantieri · Cantieri fatto: computo, preventivi a confronto, prezziario con storico, SAL con approvazione del direttore dei lavori, varianti, pagamenti, diario con foto, cronoprogramma, margine e scostamenti in tempo reale; esterni con i soli campi che servono (migrazione 0020) · in corso: Renovation nella coppia 7
9. [~] Documenti e fatture: XML FatturaPA validato contro lo schema ufficiale e invio SDI finto fatti (`src/server/fatturapa`, `src/server/sdi`) · in corso: pagine di archivio, fatture e scadenzario
10. [x] Rubrica con storico dei contatti, collegamenti e dati riservati: ricerca e doppioni con la stessa regola di annunci e server MCP, storico in ora italiana, «Dove compare» dagli altri moduli e collegamenti scritti a mano con ruolo e nota, dati riservati cifrati che legge solo l'amministratore (i soci sanno solo se ci sono), filtri per persona su mercato e aste, cancellazione privacy anche delle note dei collegamenti (migrazioni 0033 e 0035; 50 prove)
11. [x] Cruscotto: scadenze a 7 o 30 giorni con le scadute a parte, offerte aperte di mercato e aste, pipeline e lotti vivi per stato, cassa con l'ultima quadratura, capitale libero e impegnato, cantieri attivi, ROI e ROE previsti e realizzati, esiti delle aste; costruito, rivisto e corretto (38086b6), integrato senza cambiamenti (ccac5f4), senza migrazione (D-056, D-057)
12. [x] Modalità sopralluogo da telefono: scelta dell'immobile e inizio davanti alla porta, «Scatta foto» con le foto che salgono una alla volta e ripartono da sole quando torna la rete, check list rapida, «Chi c'era», taccuino salvato anche senza rete, fine con giudizio e riepilogo con la galleria; nella scheda immobile «In corso» e l'orario della visita; avviso prima di «Esci» se restano foto o bozze sul telefono, «N foto in caricamento» nelle altre pagine (migrazioni 0034 e 0035; 94 prove)
13. [~] Importazione da Google Sheets ed Excel, con un preset per foglio · in corso
14. [~] Sito pubblico: richieste e iscritti, immobili e progetti · in corso
15. [~] Area riservata di investitori e clienti, in italiano e in inglese: guscio, lingua, accesso e menu (rotte e parole della specifica del ramo `area-riservata`, D-030) fatti; area dell'investitore fatta e integrata (panoramica, operazioni, movimenti, documenti, avvisi, profilo; migrazione 0036, 38086b6 e ccac5f4, D-055 e D-057) · in corso: area del cliente di Ragoni Renovation (coppia 8). Design visivo: quando sul ramo `area-riservata` la parte 5 è chiusa (oggi no)
16. [x] Server MCP con token personali (`mcp/`, `/api/mcp`): i nove strumenti del brief, con i permessi della persona
17. [x] GDPR: esportazione, cancellazione e conservazione nel database (migrazioni 0010 e 0024), pagina Privacy con registro dei trattamenti e informative in BOZZA, pulizia di conservazione ogni notte (`/api/conservazione`), registro attività senza i dati personali che la cancellazione toglie (D-045)

## Fase 3 · Insieme

- [~] Dati dimostrativi: tre operazioni (un'asta, un frazionamento sul mercato libero, un cantiere Renovation) che attraversano tutti i moduli, con prove (`src/server/demo/dati.test.ts`) · da estendere alle tabelle nuove dei moduli quando sono chiusi
- [~] Prove e2e con Playwright: accesso con MFA, Pipeline, SAL, giro delle pagine dal computer e dal telefono, che parte da ogni voce del menu, da `/cerca` e da `/sicurezza` e segue i link finché non resta nessuna pagina da aprire (tetto di 400 pagine per giro; senza errori del browser, link annidati né scorrimento di lato), uscita con una bozza lasciata sul telefono, anche a sessione scaduta; area dell'investitore dal computer (`e2e/investitore.spec.ts`, 10 prove) e dal telefono (`e2e/investitore-telefono.spec.ts`, 2 prove); ultima corsa completa (11/12): 30 prove, 26 dal computer e 4 dal telefono, tutte verdi dopo la correzione del cambio di lingua · da fare: il cliente (con la sua area) e le pagine dei moduli ancora fuori dal giro (`NON_ANCORA`)
- [ ] Schermate da desktop e da telefono in `docs/schermate`
- [x] CI su GitHub Actions per sito e gestionale (`.github/workflows/controlli.yml`): primo giro verde su tutti e tre i lavori
- [x] Sito: link «Area riservata» nel piede, HSTS in `vercel.json`; `AREA_RISERVATA_URL` identica al ramo `area-riservata` (D-031)
- [~] Documenti: DA_FARE_LUCA.md completo (25 passi), MODELLO_DATI.md (le 60 tabelle delle fondamenta, 0001-0012, controllate in automatico contro il database, più quello che aggiungono i moduli chiusi, fino all'area dell'investitore), SVILUPPO.md (come si scrive un modulo), README.md del gestionale, SICUREZZA.md (ASVS 5.0.0 livello 2: i 253 requisiti uno per uno, verificati da un revisore; lacune in correzione), GUIDA.md iniziata (cruscotto e area dell'investitore) · da fare: le sezioni di GUIDA.md degli altri moduli, alla fine del lavoro

## Fase 4 · Revisione e profondità

- [ ] Giro completo di revisione: sicurezza, prove, uso da telefono
- [ ] Profondità ai moduli, in ordine di valore

## Diario

- 07/12/2026 · Avvio: lettura del repository, branch, piano.
- 07/12/2026 · Database 0004-0010 con prove dei permessi; accesso ai dati; configurazione, cifratura, CSP.
- 07/12/2026 · Motore dei conti con test di accettazione; FatturaPA con schema ufficiale; server MCP; componenti.
- 08/12/2026 · Pagine di accesso, seconda verifica, inviti, recupero, Sicurezza, ricerca, guscio e area.
- 08/12/2026 · Pezzi condivisi dei moduli; costruzione dei 16 moduli in tre flussi paralleli, ciascuno con revisore indipendente.
- 09/12/2026 · Limite di utilizzo raggiunto nella notte: i flussi dei moduli si erano fermati prima di scrivere. Ripresi alle 6 in tre gruppi per valore, con l'area investitori allineata alla specifica del ramo `area-riservata` (D-030, D-033, D-034).
- 09/12/2026 · Dati dimostrativi con prove; componenti rifiniti; build ermetico e alias `/accedi`; CI verde su GitHub Actions; DA_FARE_LUCA completo. Il ramo del revisore indipendente (`revisione-gestionale`) non esiste ancora: si controlla a ogni gruppo chiuso.
- 09/12/2026 · Correzioni del revisore su conti e FatturaPA completate (scaglione d'esempio a 350.000, parametri malformati come controlli e non eccezioni, niente scenari falsi senza prezzo). Ogni finestra di utilizzo di 5 ore, condivisa con le altre sessioni, si esauriva in 20-50 minuti perché ogni agente rileggeva da capo circa 350 KB di sorgenti: scritte SVILUPPO.md e MODELLO_DATI.md, che gli agenti leggono al loro posto, e moduli ripartiti a coppie (D-035). Alle 21 partono conti e mercato.
- 09/12/2026 · Calcolo ROI e Mercato libero costruiti, rivisti (nessun problema importante) e corretti; parti comuni delle pagine e regole degli annunci condivise col server MCP. Verifica su una copia pulita senza i moduli a metà: tipi, lint e build verdi. Partono aste e investitori.
- 10/12/2026 · Aste e Soci e investitori costruiti, rivisti (un problema importante, posizioni contate due volte, corretto) e corretti. Nell'integrazione, valutazioni e note interne spostate in tabelle che collaboratori, clienti e investitori non leggono (D-041, migrazioni 0019 e 0030); formule del ribasso nel motore. Verifica su una copia pulita: tipi, lint e build verdi, 1401 prove. Decisioni dei quattro moduli in DECISIONI.md (D-036-D-042). Partono impostazioni e cantieri. Il rapporto del revisore indipendente è ancora vuoto; la parte 5 dell'area riservata è ancora aperta.
- 10/12/2026 · Impostazioni e Cantieri costruiti, rivisti e corretti (coppia 3; la finestra delle 21 si era esaurita alle 0.52, ripresa alle 2). Nell'integrazione: i file finti della demo nell'archivio locale, un link annidato nei Pagamenti, giro delle pagine con impostazioni e cantieri (137 pagine, computer e telefono), prova nel browser del SAL; migrazione 0024 (registro senza dati personali, cancellazione più completa, D-045), pulizia di conservazione ogni notte. Tutto il gestionale compila: la CI gira di nuovo ed è verde. Parte la coppia 4 (operazioni e cassa).
- 10/12/2026 · Operazioni e Cassa costruiti, rivisti e corretti (coppia 4; la finestra settimanale si era esaurita alle 7, ripresa alle 10). Problemi importanti corretti prima dell'integrazione: ordinamento delle tabelle da una lista chiusa, contatto perso modificando un movimento, previsti che mescolavano uscite ed entrate. Nell'integrazione: collegamenti tra operazioni, cassa, immobili e ripartizioni, indice sulle righe degli estratti (0032), decisioni D-046-D-048, giro delle pagine con operazioni e cassa (150 pagine). SICUREZZA.md scritto su ASVS 5.0 livello 2 e verificato da un secondo agente: 98 punti fatti, 51 parziali, 6 da fare. Parte il primo giro di correzioni di sicurezza (canale delle richieste, policy «solo dal server», sessioni a tempo, password comuni) e la coppia 5 (rubrica e sopralluogo). Il rapporto del revisore indipendente è ancora vuoto; la parte 5 dell'area riservata è ancora aperta.
- 10/12/2026 · Sera. Limite di utilizzo dalle 17:25 alle 20:00. Documenti del primo giro di sicurezza chiusi (06549cd): dei requisiti ASVS 116 fatti, 39 parziali, 4 da fare. Rubrica e Sopralluogo costruiti, rivisti e corretti (c4ab7f2): tre problemi importanti del sopralluogo corretti prima dell'integrazione (foto nella memoria del telefono legate a chi le scatta, caricamento che non si ferma più cambiando pagina, «Togli» con conferma). Poi integrati con il resto del gestionale (cd5bc94, migrazione 0035, D-052-D-054): i soci sanno solo se i dati riservati ci sono; alla scadenza foto e bozze restano sul telefono, «Esci» le cancella dopo un avviso; i file caricati e mai confermati si tolgono ogni notte; filtri per persona su mercato e aste. In SICUREZZA.md V14.3.1 e V14.3.3 tornano parziali per la memoria del telefono (114 fatti, 41 parziali). Tutte le prove verdi: tipi, lint, 2104 prove Vitest, db:prova, build, 17 prove e2e su computer e telefono. Il secondo giro di sicurezza (C13, C23, C24, C28-C31) è rimandato a dopo gli ultimi moduli, come chiede il brief: prima tutti i moduli in piedi (D-054). Parte la coppia area dell'investitore e cruscotto.
- 11/12/2026 · Mattina: limite di utilizzo dalle 03:30 alle 06:00; documenti della coppia 5 chiusi (358bc13); area dell'investitore e cruscotto costruiti, rivisti e corretti (38086b6) con tipi, lint, 2242 prove Vitest, db:prova e build verdi; integrazione della coppia 6 (ccac5f4) con revisione e correzione (6 rilievi, tutti corretti), nessuna migrazione: tipi, lint, db:prova e build verdi, nel browser 29 prove su 30 (quella dell'area in inglese ha trovato un difetto nel ritorno dal cambio di lingua); dopo la correzione verdi le 12 prove dell'investitore nel browser e 2317 prove Vitest; coppia 7 (Renovation e documenti) avviata in un worktree separato; il ramo area-riservata ha ancora la parte 5 aperta e il rapporto del revisore indipendente non ha rilievi (controllati alle 06:20).
