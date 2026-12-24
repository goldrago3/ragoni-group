# Prove nel browser

Due controlli che aprono il sito in un browser vero (Chromium, con Playwright).

| Comando | Che cosa controlla | Che cosa serve |
|---|---|---|
| `npm run prova:browser` | Apertura della home, case, pianta, domande, scheda di una casa, moduli, cambio lingua, menu del telefono, niente scorrimento di lato a 5 larghezze; larghezza dichiarata delle fotografie uguale a quella che serve, a 7 larghezze su 10 pagine; niente scritto dopo la chiusura della pagina; nel journal la nota della bozza fuori dal testo e gli articoli collegati nelle due lingue; accessibilità (axe) su 16 pagine a 1440 e 390 px | `npm run dev` acceso |
| `npm run prova:copia` | La copia senza server: caratteri, immagini, navigazione, moduli, collegamenti interni | `npm run copia` fatto prima |

Playwright non è tra le dipendenze del progetto, perché scarica un browser intero. Dove non c'è già:

```bash
npm install --no-save playwright
```

```bash
npx playwright install chromium
```

`prova:browser` salva qualche schermata in `scripts/prove-browser/schermate/` (fuori dal repository). Un altro indirizzo si passa così: `SITO=http://localhost:3000 npm run prova:browser`.

`prova:copia` accetta un'altra cartella: `npm run prova:copia -- copia-locale-esempi`.
