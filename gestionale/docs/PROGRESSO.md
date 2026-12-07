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

- [ ] Scheletro `gestionale/`: Next.js (App Router), TypeScript strict, ESLint, Vitest, Playwright
- [ ] Emulazione minima di Supabase condivisa tra le prove del sito e del gestionale
- [ ] Accesso al database: identità dell'utente (ruolo `authenticated` + claims) e identità di servizio, su Postgres e su PGlite
- [ ] Modalità dimostrativa: PGlite, accesso finto, attiva solo con `GESTIONALE_DEMO=1` in sviluppo; il build fallisce se è attiva
- [ ] Intestazioni di sicurezza: CSP con nonce, HSTS, frame-ancestors none
- [ ] Interfaccia: identità del sito, componenti di base, guscio con menu (desktop e telefono)

## Fase 2 · Moduli in piedi

1. [ ] Fondamenta: inviti, ruoli, MFA, impostazioni e parametri con storico, registro attività, ricerca globale
2. [ ] Conti delle operazioni: motore del Calcolo ROI, Preventivo e Definitivo, test di accettazione
3. [ ] Mercato libero: Pipeline, Chiamate, Archivio
4. [ ] Aste: Lotti vivi, Censimento, Archivio esiti, calendario
5. [ ] Operazioni: scheda con i gate, check list documentale, calcolo collegato, libro cassa, cronoprogramma, vendita per unità, ripartizione
6. [ ] Cassa: movimenti, salvadanai, quadratura, importazione degli estratti conto
7. [ ] Soci e investitori: anagrafiche cifrate, capitale per operazione (tre formule), calendario, rendiconti, riepilogo annuale PDF
8. [ ] Ragoni Renovation e cantieri: clienti, offerte, listino, incarichi e fee; imprese, preventivi, computo, prezziario; SAL, varianti, pagamenti; diario, cronoprogramma, margine e scostamenti
9. [ ] Documenti e fatture: archivio, fatture attive e passive, scadenzario, XML FatturaPA validato, invio SDI finto
10. [ ] Rubrica con storico dei contatti e collegamenti
11. [ ] Cruscotto
12. [ ] Modalità sopralluogo da telefono
13. [ ] Importazione da Google Sheets ed Excel, con un preset per foglio
14. [ ] Sito pubblico: richieste e iscritti, immobili e progetti
15. [ ] Area riservata di investitori e clienti, in italiano e in inglese
16. [ ] Server MCP con token personali
17. [ ] GDPR: registro dei trattamenti, informative in bozza, conservazione, esportazione e cancellazione

## Fase 3 · Insieme

- [ ] Dati dimostrativi: tre operazioni (un'asta, un frazionamento sul mercato libero, un cantiere Renovation) che attraversano tutti i moduli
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
