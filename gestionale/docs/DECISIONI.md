# Decisioni

Ogni scelta aperta presa durante il lavoro: la scelta, le alternative considerate, il motivo.
Le decisioni di architettura date nel brief (Next.js in `gestionale/`, stesso progetto Supabase,
Auth solo su invito con MFA, conti in TypeScript puro, server MCP) non si riaprono e non sono qui.

## D-001 · Branch di lavoro

- **Scelta:** tutto il lavoro va sul branch `gestionale-v1`, creato da `main`.
- **Alternative:** il branch di sessione `claude/gracious-tesla-olu8sf` proposto dall'ambiente.
- **Motivo:** è l'istruzione esplicita del brief. `main` non si tocca.

## D-002 · Repository pubblico: parametri economici di esempio

- **Scelta:** il repository è pubblico, quindi nel codice, nei dati dimostrativi, nelle prove e nei documenti
  i parametri economici del brief (provvigioni, soglie di ROI e ROE, soglia lavori, imposta sull'utile,
  listino di Ragoni Renovation, costanti del max veloce) sono sostituiti da **valori di esempio**, segnati
  come tali. I valori veri si inseriscono dal gestionale (Impostazioni → Parametri), con lo storico.
  Il test di accettazione con i numeri veri del Definitivo gira da un file locale che non va nel
  repository (`gestionale/src/conti/prove/accettazione.locale.json`, escluso da `.gitignore`).
- **Alternative:** scrivere i valori veri (vietato dal brief se il repository è pubblico); non avere il
  test di accettazione vero (perderebbe il controllo sul template).
- **Motivo:** il brief lo chiede; la struttura delle formule non è riservata, i numeri sì.
  Le aliquote di legge (registro 9%, prima casa 2%, ipotecaria e catastale fisse, minimo 1.000 €,
  coefficienti catastali) non sono parametri di Ragoni Group: restano, come parametri con data di validità.

## D-003 · Accesso ai dati: SQL diretto con l'identità dell'utente

- **Scelta:** il server del gestionale parla con Postgres via SQL (driver `pg`). Ogni richiesta gira in una
  transazione con `set local role authenticated` e i claims del JWT dell'utente in `request.jwt.claims`:
  le policy RLS valgono esattamente come per le chiamate di Supabase. Le operazioni di sistema (tentativi
  di accesso, contatori, inviti) usano il ruolo `service_role`, solo dal server. In modalità dimostrativa
  e nelle prove lo stesso codice gira su PGlite.
- **Alternative:** `supabase-js` con il token dell'utente (PostgREST); un ORM (Drizzle, Kysely).
- **Motivo:** un solo percorso per produzione, demo e prove, con le stesse policy; query di riepilogo e di
  ricerca senza moltiplicare funzioni RPC; nessuna dipendenza in più. Supabase Auth e Storage restano
  quelli di Supabase (via `@supabase/ssr` e `supabase-js` lato server).

## D-004 · Gli immobili del gestionale si chiamano `beni`

- **Scelta:** la tabella degli immobili seguiti dal gestionale (pipeline, aste, operazioni, cantieri dei
  clienti) si chiama `beni`. La tabella `immobili` della migrazione 0002 resta quella degli annunci del sito.
- **Alternative:** riusare `immobili` (ha campi obbligatori da annuncio: slug, titolo, contratto, sintesi);
  rinominarla (il brief chiede di gestire le tabelle esistenti).
- **Motivo:** sono due cose diverse: un bene che valutiamo o compriamo, un annuncio che pubblichiamo.
  Un'unità in vendita di un'operazione può avere il suo annuncio nella tabella `immobili`.
