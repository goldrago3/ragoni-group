# Revisione indipendente del gestionale · progresso

Revisore esterno sul ramo `revisione-gestionale` (creato da `origin/gestionale-v1`). Non correggo il
codice: scrivo rilievi in [RAPPORTO.md](RAPPORTO.md) e prove che falliscono in
`gestionale/test/revisione/` (si lanciano con
`npx vitest run --config test/revisione/vitest.config.ts` dalla cartella `gestionale`).

Se la sessione si interrompe: si rilegge questo file e si riparte dal primo punto aperto.
A ogni ripresa: `git fetch origin gestionale-v1` e, se è andato avanti, si rivede anche il nuovo.

Legenda: `[x]` fatto · `[~]` in corso · `[ ]` da fare.

## Stato del ramo rivisto

| Quando | Commit di `gestionale-v1` | Note |
|---|---|---|
| 09/12/2026 11:16 | `daf86c7` | Migrazioni 0004-0012, 0019, 0020. Suite di base: 992 verdi, 1 rossa (`test/db/moduli/aste.test.ts:208`), 1 saltata |
| 09/12/2026 16:32 | `c6a1ad6` | Unito nel ramo di revisione. Nessuna migrazione nuova; cambiano conti, FatturaPA, moduli conti e immobili. Suite: 1031 verdi, la stessa 1 rossa, 1 saltata |

## Piano

1. [~] Permessi del database (0004 in poi): policy RLS, grant, funzioni security definer, registro in sola aggiunta; prove che provano ad aggirarli
2. [ ] Accesso: inviti, seconda verifica (aal2), sessioni, blocco, recupero, modalità dimostrativa in produzione
3. [ ] Server MCP: token, permessi uguali ai ruoli, Note mie, limiti e registro
4. [ ] Superficie: CSP e nonce, cookie, CSRF, limiti di frequenza; validazione e messaggi d'errore; caricamento file e link firmati; cifratura e chiavi; segreti e `npm audit`
5. [ ] Motore dei conti: test di accettazione rifatto a mano, casi limite
6. [ ] Fattura elettronica: XML contro lo schema, campi obbligatori, forfettario
7. [ ] Privacy: esportazione e cancellazione, conservazione, log senza dati personali
8. [ ] Prova d'uso con Playwright in modalità dimostrativa, computer e telefono
9. [ ] RAPPORTO.md finale in ordine di gravità, con le cinque righe in testa

## Revisori al lavoro (per riprendere)

Tre gruppi di revisori indipendenti, ognuno con un verificatore avversario che prova a smontarne i
rilievi. Ogni revisore scrive i suoi appunti in `revisione/lavoro/<area>.md` appena dimostra un
rilievo e le prove in `gestionale/test/revisione/<area>.test.ts`; i verdetti dei verificatori vanno
in `revisione/lavoro/<area>-verifica.md`. Se la sessione si ferma, si riparte da quei file: le aree
con appunti ma senza verifica vanno verificate, quelle senza appunti rifatte.

| Gruppo | Aree | Esecuzione |
|---|---|---|
| Permessi del database | db-fondamenta, db-anagrafiche, db-soldi, db-cantieri, db-fatture-privacy | `wf_e2251f3f-214` |
| Conti e fatture | conti-accettazione, conti-limiti, fatturapa | `wf_3db60988-e75` |
| Accesso e superficie | accesso, mcp, superficie, input-file, privacy, prova-uso | `wf_b0efd55e-bfa` |

**Da ricordare a fine revisione:** `next dev` avviato dalla prova d'uso riscrive da solo
`gestionale/tsconfig.json` (aggiunge `.next/rev-uso/…`). Non è un rilievo e non va nel ramo: è nascosto a git
con `git update-index --assume-unchanged gestionale/tsconfig.json`. Quando la prova d'uso è finita:
`git update-index --no-assume-unchanged gestionale/tsconfig.json && git checkout -- gestionale/tsconfig.json`.

## Fatto finora

- Ramo creato, upstream staccato (nessun push possibile su `gestionale-v1` per sbaglio).
- Dipendenze installate, suite di base eseguita (vedi tabella).
- Configurazione delle prove di revisione: `gestionale/test/revisione/vitest.config.ts`.
- Inventario dal catalogo del database dopo tutte le migrazioni (funzioni, grant, policy, trigger, bucket):
  nessuna funzione security definer eseguibile da `anon`; tutte hanno `search_path` fisso; le due viste
  hanno `security_invoker`. Da qui partono i controlli del punto 1.

## Diario

- 09/12/2026 · Primo tentativo interrotto dal limite di utilizzo prima di qualsiasi push: ripartito da zero.
- 09/12/2026 11:30 · Lanciati i revisori del punto 1: fermati subito dal limite di utilizzo (5 ore). Ripresi alle 16:30 dopo aver unito `gestionale-v1` (`c6a1ad6`).
