# Immagini della galleria in home

Copia qui le immagini (`.jpg`, `.png`, `.webp`, `.avif`): compaiono nella galleria della home in ordine di nome, quindi conviene chiamarle `01-…`, `02-…`.

- Larghezza consigliata: almeno 2400 px sul lato lungo. Il sito le ridimensiona da solo.
- Finché la cartella è vuota, la home mostra quattro immagini prese da `src/assets/immagini/` (l'elenco è `GALLERIA_PREDEFINITA` in `src/lib/immagini.ts`). Con la prima immagine copiata qui, la galleria mostra solo quelle di questa cartella.
- Con una sola immagine spariscono le frecce e l'anteprima a sinistra.

Il testo alternativo (per chi usa un lettore di schermo e per i motori di ricerca) e l'etichetta «Render» si scrivono in `descrizioni.json`, con il nome del file come chiave:

```json
{
  "01-soggiorno.jpg": {
    "alt_it": "Soggiorno con cucina a vista dopo la ristrutturazione",
    "alt_en": "Living room with open kitchen after the renovation",
    "render": true
  }
}
```

`"render": true` fa comparire la parola «Render» nell'angolo dell'immagine. È facoltativo.
