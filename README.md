# Sito di Ragoni Group

Il sito di `ragonigroup.com`: pagine statiche in italiano (`/`) e in inglese (`/en`), più un solo punto che gira sul server per ricevere i moduli. Senza analytics e senza cookie.

Che cosa manca per andare online è in fondo, sotto «Pubblicare su Vercel». Il gestionale, che vive in `gestionale/`, ha i suoi documenti in `gestionale/docs/`.

## Comandi

```bash
npm install          # la prima volta
npm run dev          # sito in locale su http://localhost:4321
npm run build        # build di produzione per Vercel (cartella .vercel/output)
npm run copia        # copia del sito che si apre con un doppio clic, senza server (cartella copia-locale)
npm run check        # controllo dei tipi
npm run db:prova     # prova le migrazioni su un Postgres in memoria (niente Docker, niente account)
npm run prova:moduli # prova i moduli dall'invio al salvataggio (serve `npm run dev` acceso)
npm run prova:browser # prova il sito in un browser vero, accessibilità compresa (serve `npm run dev` acceso)
npm run prova:copia  # prova la copia senza server (serve `npm run copia` fatto prima)
npm run prova:anteprima # prova i moduli delle anteprime senza database (serve `VERCEL_ENV=preview npm run build` fatto prima)
npm run db:migra     # applica le migrazioni al progetto Supabase di .env.local
```

Serve Node 22.12 o più recente. Le due prove nel browser hanno bisogno di Playwright: vedi `scripts/prove-browser/LEGGIMI.md`.

## Guardarlo senza installare nulla

`npm run copia` crea la cartella `copia-locale`: si apre `copia-locale/index.html` con un doppio clic e il sito si sfoglia dal disco, con i collegamenti che funzionano. I moduli mostrano la conferma ma non inviano nulla. `npm run copia -- --esempi` crea `copia-locale-esempi`, con gli immobili, il progetto e gli articoli di esempio.

Le due cartelle sono fuori dal repository e si rifanno a ogni modifica: non sono il sito da pubblicare.

## Com'è fatto

| Cosa | Con che cosa |
|---|---|
| Pagine | Astro 7, tutte generate al build |
| Moduli | `src/pages/api/richiesta.ts`, l'unica funzione sul server |
| Archivio delle richieste | Supabase (Postgres). In locale, senza Supabase: file `.dati/*.jsonl` |
| Contenuti | File Markdown in `src/content` (immobili, progetti, articoli) |
| Caratteri | Schibsted Grotesk (licenza OFL, uso commerciale libero) per tutto: marchio, titoli e testi. Servito dal sito stesso, senza chiamate a Google |
| Immagini | 12 immagini illustrative in `src/assets/immagini/`, elencate in `src/lib/immagini.ts`, ridimensionate al build |
| Aspetto | Un solo foglio di stile, `src/styles/global.css`: fondo bianco, titoli grandi, bottoni a pillola, riquadri arrotondati, sezioni scure per i servizi. Nessun attributo `style` nelle pagine: la Content Security Policy li blocca |
| Pubblicazione | Vercel, regione `fra1` (`vercel.json`) |

## Dove si cambia cosa

- **Testi:** tutti in `src/lib/contenuti/it.ts` e `en.ts`, con le regole in testa al file. Il file inglese deve avere le stesse voci di quello italiano: se ne manca una, `npm run check` lo dice.
- **Dati societari, email, telefono:** `src/lib/config.ts`. Quelli vuoti non compaiono sul sito; nelle pagine legali resta un segnaposto finché non si compilano.
- **Testo sul fondatore:** `chiSiamo.fondatore` in `it.ts` e `en.ts`. Vuoto = non compare.
- **Collegamento all'area riservata:** `AREA_RISERVATA_ATTIVA` in `src/lib/config.ts`, da accendere quando il gestionale è online.
- **Indicizzazione:** `INDICIZZABILE` in `src/lib/config.ts`. Finché è `false` tutte le pagine sono `noindex` e `robots.txt` è chiuso.
- **Indirizzi delle pagine nelle due lingue:** `src/lib/percorsi.ts`.
- **Colori, carattere, margini, raggi:** `src/styles/global.css`. In cima al file ci sono le variabili: inchiostro, rosso, arancio, giallo, grigi, carattere, margini, spazio tra le sezioni, raggio degli angoli.
- **Cambiare carattere:** la variabile `--carattere` in cima a `src/styles/global.css`, più l'importazione e il precaricamento in `src/layouts/Base.astro`. Poi si rifanno `public/anteprima.jpg` e `public/favicon.svg`.
- **Marchio:** `src/components/Marchio.astro`, l'iniziale in un quadrato rosso e il nome scritto come testo. Le prove di monogramma del 03/12, disegnate in Cormorant Garamond, sono in `marchio/`.
- **Home:** `src/viste/Home.astro`. In ordine: titolo e casa finita (accanto, la pianta e la prima casa in vendita), case in vendita, la frase con la pianta che si divide (`src/components/Pianta.astro`), case in affitto, servizi, «Vendi a noi», domande frequenti (`home.domande` nei testi), richiamata.
- **Scheda di una casa:** `src/viste/ImmobileDettaglio.astro`. Le fotografie si aprono a tutto schermo (`src/scripts/visore.ts`); la scelta della soluzione cambia prezzo e messaggio (`src/scripts/soluzioni.ts`).
- **Prezzi dei servizi:** non si pubblicano. Sul sito non ci sono tariffe, percentuali né rendimenti promessi.
- **Accesso al gestionale:** la pagina `/founder`, fuori dal menu e dai motori di ricerca (`AREA_RISERVATA_ATTIVA` qui sopra).
- **Immagini delle pagine:** `src/lib/immagini.ts` dice quale file sta dove (apertura della home, testate dei servizi, chiusura). Vedi «Cambiare un'immagine» qui sotto.
- **Menu e piede:** `src/components/Intestazione.astro` e `Piede.astro`. Nel menu: In vendita, In affitto, Servizi, Chi siamo, e «Contatti» come bottone. «Progetti» e «Journal» compaiono nel piede da soli quando hanno almeno un contenuto pubblicato; finché sono vuoti le loro pagine restano fuori dai motori di ricerca e dalla mappa del sito.
- **Immagine di anteprima per WhatsApp e LinkedIn:** le schede di case e progetti e le pagine dei servizi si presentano con la loro fotografia, ritagliata a 1200 × 630 al build; tutte le altre pagine usano `public/anteprima.jpg` (vedi `scripts/anteprima-social/LEGGIMI.md`).
- **Titoli, descrizioni e dati per Google:** `src/layouts/Base.astro` e `src/lib/seo.ts`. Il titolo di una casa è «nome in vendita a città» e la descrizione comincia da zona, prezzo e metri quadri; un titolo più lungo di 62 caratteri perde da solo « | Ragoni Group». Nei dati strutturati di una casa c'è la città e mai la via, perché la pagina non la mostra. I testi stanno in `it.ts` e `en.ts` (`titoloPagina`, `descrizione`).
- **Icone:** l'originale è `public/favicon.svg`. `favicon.ico`, `apple-touch-icon.png` e `icona-512.png` ne sono copie per i browser e i telefoni che non leggono l'SVG: se cambia il marchio si rifanno tutte e tre.
- **Fotografie nitide:** le foto di case e progetti (elenchi, galleria della scheda, prima e dopo) passano da `src/components/FotoRitagliata.astro`, che al build le ritaglia sulla forma del riquadro. Una foto orizzontale in un riquadro verticale, lasciata intera, esce sgranata: il browser sceglie il file dalla larghezza del riquadro e poi lo ingrandisce per coprirne l'altezza. Dove il riquadro cambia forma con lo schermo (una casa sola in elenco, la prima foto della galleria) i ritagli sono due.
- **Larghezza delle fotografie:** ogni immagine dichiara quanto è larga a schermo (`sizes`), così il telefono scarica il file della misura giusta. Da 1440 px in su la pagina non cresce più e la misura è in pixel. Negli elenchi dipende da quante case ci sono (`quante` in `src/components/SchedaImmobile.astro`). Se cambia una griglia o un margine in `global.css`, `npm run prova:browser` dice quale fotografia non torna più.
- **Reindirizzamento da `www` e intestazioni di sicurezza:** `vercel.json`.

## Cambiare un'immagine

Le immagini delle pagine sono 12, illustrative e generate al computer. Sul sito non hanno etichette né note.

1. Salva la nuova immagine in `src/assets/immagini/` con lo stesso nome di quella che sostituisce (per esempio `soggiorno.jpg`). Larghezza consigliata: almeno 2400 px.
2. In `src/lib/immagini.ts`, alla voce con quel nome, riscrivi il testo alternativo nelle due lingue.

Per immobili e progetti le immagini si indicano nel file Markdown (`copertina`, `foto`, `foto_prima`, `foto_dopo`). Lì `render: true` fa comparire l'etichetta «Render» sull'immagine: serve quando si vende o si mostra qualcosa che ancora non esiste. Vanno bene orizzontali e verticali, almeno 2400 px sul lato lungo: più piccole, sugli schermi migliori restano un po' morbide (le 12 illustrative di oggi sono da 1536 px).

## Aggiungere un immobile, un progetto, un articolo

Ogni cartella di `src/content` ha un file `_modello.md` con tutti i campi spiegati (per gli articoli è in `journal/it/`). Si copia, si toglie il trattino basso dal nome e si compila. Il nome del file diventa l'indirizzo della pagina.

| Che cosa | Cartella | Indirizzo |
|---|---|---|
| Immobile | `src/content/immobili/` | `/immobili/<nome-file>` e `/en/properties/<nome-file>` |
| Progetto | `src/content/progetti/` | `/progetti/<nome-file>` e `/en/projects/<nome-file>` |
| Articolo in italiano | `src/content/journal/it/` | `/journal/<nome-file>` |
| Articolo in inglese | `src/content/journal/en/` | `/en/journal/<nome-file>` |

- `bozza: true` = si vede solo in locale e nelle anteprime di Vercel, con l'etichetta «Bozza», mai nel sito pubblicato.
- Un articolo in bozza mostra in cima la nota «Bozza da rivedere prima della pubblicazione», più quello che c'è scritto nel campo `da_controllare`. La nota la scrive la pagina: nel testo dell'articolo non va messa. La versione italiana e quella inglese si collegano tra loro con lo stesso valore in `chiave`.
- I file `esempio-…` hanno `esempio: true`: servono a vedere com'è fatta la pagina e si vedono solo in locale (`npm run dev` e `npm run copia -- --esempi`) e nelle anteprime di Vercel, con l'etichetta «Esempio». Nel sito pubblicato non compaiono mai. Si possono cancellare quando non servono più.
- Senza case il sito mostra «Oggi non abbiamo case in vendita» e l'iscrizione alla lista. Con la prima casa compaiono da soli le schede in home e in `/in-vendita` (o `/in-affitto`) e il riquadro accanto alla fotografia di apertura. Le case vendute restano in fondo all'elenco.
- Più modi di vendere la stessa casa (le unità di un frazionamento, due pacchetti di finitura) si scrivono in `soluzioni`: la scheda mostra «da …» e fa scegliere.

## I moduli

Quattro moduli, un solo indirizzo: `POST /api/richiesta`.

| Modulo | Dove | Che cosa salva |
|---|---|---|
| Richiamata | home e fondo di quasi tutte le pagine | nome, telefono, servizio di partenza |
| Contatto | Contatti e schede immobile | nome, email o telefono, messaggio |
| Vendi a noi | `/vendi-a-noi` | nome, telefono, indirizzo, stato e metri quadri dell'immobile |
| Lista immobili | `/in-vendita`, `/in-affitto` e la home quando non ci sono case | email, che cosa cerca, consenso |

- **Controlli:** li fa il server (`src/lib/server/richieste.ts`). Quelli nel browser servono solo a evitare un viaggio a vuoto.
- **Anti-spam:** un campo-trappola invisibile, il limite di 5 invii in 10 minuti dalla stessa provenienza, e il segno «sospetta» sulle richieste inviate a meno di un secondo e mezzo dalla comparsa del modulo (vengono salvate lo stesso: una richiesta vera non si perde).
- **Indirizzo IP:** non viene salvato. Si salva un'impronta non reversibile, che serve solo al limite di invii.
- **Senza JavaScript:** i moduli funzionano lo stesso e portano alla pagina «Richiesta ricevuta».
- **Se Supabase non è configurato in produzione:** il modulo risponde con un errore visibile. Una richiesta non viene mai persa in silenzio.
- **Sulle anteprime di Vercel senza Supabase** (solo dall'indirizzo `*.vercel.app`): il modulo risponde come quello vero, così si può provare, ma non salva niente e lo scrive sotto la conferma. Su un dominio vero questo non succede mai. Lo controlla `npm run prova:anteprima`.
- **Avviso quando arriva una richiesta:** facoltativo, con un webhook (`NOTIFICA_WEBHOOK_URL`) o una mail tramite Resend. Senza uno dei due le richieste restano nel database e bisogna andarle a guardare.

## Supabase

Le migrazioni sono in `supabase/migrations`, numerate, con queste convenzioni: nomi in italiano, RLS su ogni tabella, permessi tolti a tutti e ridati uno per uno, scritture solo dal server con la chiave segreta.

| File | Che cosa crea |
|---|---|
| `0001_richieste.sql` | `amministratori`, `richieste`, `iscritti`, la funzione `e_admin()` |
| `0002_immobili_progetti.sql` | `immobili`, `progetti` e le loro foto, per il giorno in cui si gestiranno da un pannello |
| `0003_archivio_foto.sql` | il bucket pubblico `foto` |

Per collegare un progetto Supabase:

1. Crea il progetto (regione in Unione Europea).
2. Copia `.env.example` in `.env.local` e compila `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_DB_PASSWORD`.
3. `npm run db:migra -- --stato` per vedere che cosa verrebbe applicato, poi `npm run db:migra`.
4. Le richieste si leggono dalla dashboard di Supabase, tabella `richieste`. La colonna `stato` serve a segnarle come contattate o chiuse.

Chi visita il sito non può leggere né scrivere le richieste: lo controlla `npm run db:prova`.

## Pubblicare su Vercel

Il progetto Vercel è già collegato alla repository GitHub: ogni push fa un nuovo build.

- `main` è il ramo che va online.
- Le modifiche si fanno su un ramo a parte: Vercel lo costruisce a ogni push su un indirizzo di anteprima, con le case di esempio. Quando l'anteprima va bene, il ramo si unisce a `main`.
- Finché non c'è un dominio, tutti gli indirizzi `vercel.app` chiedono l'accesso a Vercel: il sito non è pubblico.

Che cosa manca per andare online:

1. Il progetto Supabase per i moduli (vedi sopra).
2. Nelle variabili del progetto Vercel: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (oppure collega Supabase a Vercel, che crea `SUPABASE_SECRET_KEY`: il sito legge entrambi i nomi) e `RICHIESTE_SALE` con un testo casuale lungo.
3. Compra il dominio `ragonigroup.com` (il 23/12/2026 era libero, come `ragonigroup.it`) e collegalo al progetto. `www` reindirizza da solo alla radice.
4. Compila ragione sociale, P.IVA, sede ed email in `src/lib/config.ts` e fai rivedere all'avvocato la privacy e i testi dei servizi (ricerca di immobili per conto di clienti e investimenti).
5. `INDICIZZABILE = true` in `src/lib/config.ts`. Se manca un dato obbligatorio il build si ferma e dice quale.

Due variabili servono solo alle anteprime e non vanno mai impostate su Vercel: `PUBLIC_COPIA_LOCALE` (moduli finti e noindex), `PUBLIC_MOSTRA_ESEMPI` (contenuti di esempio e bozze). Le imposta da solo `npm run copia`.
