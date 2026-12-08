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
- [~] Interfaccia: identità del sito, componenti (`src/ui`, campionario in `/kit`), guscio con menu da computer e da telefono · in corso: rifinitura dei componenti

## Fase 2 · Moduli in piedi

1. [~] Fondamenta: inviti, ruoli, MFA, sessioni, blocco dopo tentativi falliti, uscita ovunque, recupero, ricerca globale (`/cerca`), pagina Sicurezza, parametri con storico e registro nel database · in corso: pagine di Impostazioni (parametri, utenti e inviti, token, registro, privacy)
2. [~] Conti delle operazioni: motore del Calcolo ROI, max veloce, cessione del preliminare, aste, Renovation, ripartizione, cassa, investitori in `src/conti`, con il test di accettazione al centesimo · in corso: pagine `/conti`
3. [~] Mercato libero: Pipeline, Chiamate, Archivio, scheda immobile con check list documentale · in corso
4. [~] Aste: Lotti vivi, Censimento, Archivio esiti, calendario · in corso
5. [~] Operazioni: scheda con i gate, check list, calcolo collegato, libro cassa, cronoprogramma, vendita per unità, ripartizione · in corso
6. [~] Cassa: movimenti, salvadanai, quadratura, importazione degli estratti conto · in corso
7. [~] Soci e investitori: capitale per operazione (tre formule), calendario, rendiconti, riepilogo annuale PDF · in corso
8. [~] Ragoni Renovation e cantieri · in corso (due moduli: Renovation e Cantieri)
9. [~] Documenti e fatture: XML FatturaPA validato contro lo schema ufficiale e invio SDI finto fatti (`src/server/fatturapa`, `src/server/sdi`) · in corso: pagine di archivio, fatture e scadenzario
10. [~] Rubrica con storico dei contatti, collegamenti e dati riservati · in corso
11. [~] Cruscotto · in corso
12. [~] Modalità sopralluogo da telefono · in corso
13. [~] Importazione da Google Sheets ed Excel, con un preset per foglio · in corso
14. [~] Sito pubblico: richieste e iscritti, immobili e progetti · in corso
15. [~] Area riservata di investitori e clienti, in italiano e in inglese: guscio, lingua e accesso fatti · in corso: pagine
16. [x] Server MCP con token personali (`mcp/`, `/api/mcp`): i nove strumenti del brief, con i permessi della persona
17. [~] GDPR: esportazione, cancellazione e conservazione nel database (migrazione 0010) · in corso: pagina Privacy, registro dei trattamenti e informative in bozza

## Fase 3 · Insieme

- [~] Dati dimostrativi: tre operazioni (un'asta, un frazionamento sul mercato libero, un cantiere Renovation) che attraversano tutti i moduli · in corso
- [ ] Prove e2e con Playwright: accesso con MFA, investitore, Pipeline, SAL
- [ ] Schermate da desktop e da telefono in `docs/schermate`
- [ ] CI su GitHub Actions per sito e gestionale
- [ ] Sito: link «Area riservata» nel piede, HSTS in `vercel.json`
- [ ] Documenti: README, SICUREZZA.md (ASVS livello 2), MODELLO_DATI.md, GUIDA.md

## Fase 4 · Revisione e profondità

- [ ] Giro completo di revisione: sicurezza, prove, uso da telefono
- [ ] Profondità ai moduli, in ordine di valore

## Diario

- 07/12/2026 · Avvio: lettura del repository, branch, piano.
- 07/12/2026 · Database 0004-0010 con prove dei permessi; accesso ai dati; configurazione, cifratura, CSP.
- 07/12/2026 · Motore dei conti con test di accettazione; FatturaPA con schema ufficiale; server MCP; componenti.
- 08/12/2026 · Pagine di accesso, seconda verifica, inviti, recupero, Sicurezza, ricerca, guscio e area.
- 08/12/2026 · Pezzi condivisi dei moduli; costruzione dei 16 moduli in tre flussi paralleli, ciascuno con revisore indipendente.
