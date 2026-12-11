# Area riservata e area investitori: piano e stato

Ramo `area-riservata`, creato da `main`. Se arriva «continua», si riparte dalla prima voce non spuntata, senza rifare le altre.

## Regole di lavoro (dal brief)

- Mai `main`, mai force push, mai il ramo `gestionale-v1`.
- Non si toccano `gestionale/`, `src/components/Piede.astro`, `vercel.json`.
- Si committano solo i file creati o modificati qui, uno per uno (mai `git add -A`).
- Nessun deploy, nessun dato vero.
- `npm run check` e `npm run build` restano verdi.

## Piano

### 1. Sul sito
- [x] `AREA_RISERVATA_URL` in `src/lib/config.ts`
- [x] `areaRiservata` in `src/lib/percorsi.ts` (`/area-riservata`, `/en/private-area`)
- [x] blocco `areaRiservata` in fondo a `it.ts` e `en.ts`
- [x] vista `src/viste/AreaRiservata.astro` e le due pagine
- [x] link «Accedi» in `Intestazione.astro` (schermo largo e menu del telefono)
- [x] `npm run check`, `npm run build`, prove nel browser

### 2. Prototipo dell'area investitori (`design/area-investitori/`)
- [x] caratteri in locale, foglio di stile, generatore delle pagine
- [x] accesso: email e password, codice, primo accesso da invito, password dimenticata
- [x] panoramica
- [x] le mie operazioni e le tre schede
- [x] movimenti, documenti
- [x] profilo e sicurezza, avvisi
- [x] stati: nessuna operazione, caricamento, errore
- [x] area cliente Ragoni Renovation (se resta tempo)
- [x] accessibilità con axe su tutte le pagine, tastiera

### 3. Specifica
- [x] `SPEC.md`, con `testi.json` e `TESTI.md`

### 4. Schermate
- [x] desktop e iPhone di ogni pagina in `schermate/`

### 5. Rifinitura del front end («deve sembrare un bellissimo software»)
Il sistema visivo scelto è in `sorgente/SISTEMA.md` (documento di lavoro per chi genera le pagine; alla fine confluisce in SPEC §2 e §5).
- [x] tre direzioni costruite sulla Panoramica e giudicate: vince «La linea di oggi», con innesti dalle altre due
- [x] fondamenta: gettoni chiari e scuri, caratteri, cornice desktop e iPhone, icone, componenti condivisi
- [ ] Panoramica sul nuovo sistema, poi critica (mestiere visivo, accessibilità, investitore) e correzioni
- [ ] le altre 22 schermate, per gruppi: accesso; operazioni; movimenti e documenti; profilo e avvisi; stati e area cliente
- [ ] revisione d'insieme: coerenza, indice, prova completa anche in scuro, schermate rigenerate
- [ ] SPEC.md e DECISIONI.md aggiornati, `npm run check` e `npm run build` verdi

## Stato

- 07/12/2026: ramo creato, piano scritto.
- 07/12/2026: parte 1 fatta. Pagine `/area-riservata` e `/en/private-area`, «Accedi» nel menu (schermo largo: link di testo tra lingue e «Parla con noi», separato da un filo; telefono: in fondo al foglio, prima di «English»). Le due pagine sono nelle prove axe di `npm run prova:browser` (tutte verdi). Pagine `noindex` e fuori dalla mappa del sito.
- 07/12/2026: parte 2 fatta. 23 schermate per lingua più l'indice, generate da `sorgente/genera.mjs`. `node design/area-investitori/sorgente/prova.cjs` (axe a 1440 e 390 px, niente scorrimento orizzontale, filtri, tastiera, menu senza JavaScript): tutto verde su 47 pagine. Decisioni 6-30 in DECISIONI.md.
- 07/12/2026: parti 3 e 4 fatte. `SPEC.md` (regole, fondamenta visive, calcolo di ogni numero, rotte proposte, schermata per schermata, accessibilità, cose da decidere); `testi.json` e `TESTI.md` (335 voci) generati da `genera.mjs`; 94 schermate in `schermate/` con `sorgente/schermate.cjs`. `npm run check` 0 errori, `npm run build` completo. Lavoro chiuso: resta solo ciò che è in SPEC §8.
- 08/12/2026: parte 5 avviata. Esplorate tre direzioni (A «La linea di oggi», B «Strumento», C «Atelier»); due giudici su tre scelgono A (8/10), C seconda. Scritto il sistema (`sorgente/SISTEMA.md`).
- 09-11/12/2026: fondamenta fatte (commit 7d8adb5): fogli di stile divisi per ruolo, cornice nuova desktop e iPhone, icone, componenti; prova verde su 47 pagine. La Panoramica si è fermata sul limite d'uso condiviso con le sessioni del gestionale: si riparte da lì.
