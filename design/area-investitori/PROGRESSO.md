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
- [ ] `AREA_RISERVATA_URL` in `src/lib/config.ts`
- [ ] `areaRiservata` in `src/lib/percorsi.ts` (`/area-riservata`, `/en/private-area`)
- [ ] blocco `areaRiservata` in fondo a `it.ts` e `en.ts`
- [ ] vista `src/viste/AreaRiservata.astro` e le due pagine
- [ ] link «Accedi» in `Intestazione.astro` (schermo largo e menu del telefono)
- [ ] `npm run check`, `npm run build`, prove nel browser

### 2. Prototipo dell'area investitori (`design/area-investitori/`)
- [ ] caratteri in locale, foglio di stile, generatore delle pagine
- [ ] accesso: email e password, codice, primo accesso da invito, password dimenticata
- [ ] panoramica
- [ ] le mie operazioni e le tre schede
- [ ] movimenti, documenti
- [ ] profilo e sicurezza, avvisi
- [ ] stati: nessuna operazione, caricamento, errore
- [ ] area cliente Ragoni Renovation (se resta tempo)
- [ ] accessibilità con axe su tutte le pagine, tastiera

### 3. Specifica
- [ ] `SPEC.md`, con `testi.json` e `TESTI.md`

### 4. Schermate
- [ ] desktop e iPhone di ogni pagina in `schermate/`

## Stato

- 07/12/2026: ramo creato, piano scritto.
