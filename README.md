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
| Pubblicazione | Vercel, regione `fra1` (`vercel.json`) |

## Dove si cambia cosa

- **Testi:** tutti in `src/lib/contenuti/it.ts` e `en.ts`, con le regole in testa al file. Il file inglese deve avere le stesse voci di quello italiano: se ne manca una, `npm run check` lo dice.
- **Dati societari, email, telefono:** `src/lib/config.ts`. Quelli vuoti non compaiono sul sito; nelle pagine legali resta un segnaposto finché non si compilano.
- **Testo sul fondatore:** `chiSiamo.fondatore` in `it.ts` e `en.ts`. Vuoto = non compare.
- **Collegamento all'area riservata:** `AREA_RISERVATA_ATTIVA` in `src/lib/config.ts`, da accendere quando il gestionale è online.
- **Indicizzazione:** `INDICIZZABILE` in `src/lib/config.ts`. Finché è `false` tutte le pagine sono `noindex` e `robots.txt` è chiuso.
- **Indirizzi delle pagine nelle due lingue:** `src/lib/percorsi.ts`.
- **Colori, caratteri, griglia:** `src/styles/global.css`. In cima al file ci sono le variabili: nero, bianco, grigi, carattere e peso dei titoli, margini, spazio tra le sezioni.
- **Cambiare carattere:** le variabili `--titoli`, `--testi` e `--marchio` in cima a `src/styles/global.css`, più l'importazione in `src/layouts/Base.astro`. Poi si rifanno `public/anteprima.png` e `public/favicon.svg`.
- **Marchio:** è il nome in Schibsted Grotesk, scritto come testo (variabile `--marchio`). Le prove di monogramma del 03/12, disegnate in Cormorant Garamond, sono in `marchio/`.
- **Prezzi dei servizi:** la sezione «Prezzi» delle quattro pagine dei servizi è spenta. Si riaccende con `MOSTRA_PREZZI = true` in `src/lib/config.ts`; voci e importi sono in `src/lib/contenuti/it.ts` e `en.ts`.
- **Immagini delle pagine:** `src/lib/immagini.ts` dice quale file sta dove (apertura della home, testate dei servizi, chiusura). Vedi «Cambiare un'immagine» qui sotto.
- **Menu e piede:** `src/components/Intestazione.astro` e `Piede.astro`. «Progetti» e «Journal» compaiono da soli quando hanno almeno un contenuto pubblicato.
- **Immagini della galleria in home:** basta copiarle in `src/assets/galleria/` (istruzioni nel `LEGGIMI.md` della cartella). Finché la cartella è vuota la galleria mostra quattro delle immagini del sito.
- **Immagine di anteprima per WhatsApp e LinkedIn:** `public/anteprima.png`, vedi `scripts/anteprima-social/LEGGIMI.md`.
- **Reindirizzamento da `www` e intestazioni di sicurezza:** `vercel.json`.

## Cambiare un'immagine

Le immagini delle pagine sono 12, illustrative e generate al computer. Sul sito non hanno etichette né note.

1. Salva la nuova immagine in `src/assets/immagini/` con lo stesso nome di quella che sostituisce (per esempio `soggiorno.jpg`). Larghezza consigliata: almeno 2400 px.
2. In `src/lib/immagini.ts`, alla voce con quel nome, riscrivi il testo alternativo nelle due lingue.

Per immobili e progetti le immagini si indicano nel file Markdown (`copertina`, `foto`, `foto_prima`, `foto_dopo`). Lì `render: true` fa comparire l'etichetta «Render» sull'immagine: serve quando si vende o si mostra qualcosa che ancora non esiste.

## Aggiungere un immobile, un progetto, un articolo

Ogni cartella di `src/content` ha un file `_modello.md` con tutti i campi spiegati. Si copia, si toglie il trattino basso dal nome e si compila. Il nome del file diventa l'indirizzo della pagina.

| Che cosa | Cartella | Indirizzo |
|---|---|---|
| Immobile | `src/content/immobili/` | `/immobili/<nome-file>` e `/en/properties/<nome-file>` |
| Progetto | `src/content/progetti/` | `/progetti/<nome-file>` e `/en/projects/<nome-file>` |
| Articolo in italiano | `src/content/journal/it/` | `/journal/<nome-file>` |
| Articolo in inglese | `src/content/journal/en/` | `/en/journal/<nome-file>` |

- `bozza: true` = si vede solo con `npm run dev`, mai nel sito pubblicato.
- I file `esempio-…` hanno `esempio: true`: servono a vedere com'è fatta la pagina e si vedono solo in locale (`npm run dev` e `npm run copia -- --esempi`), con l'etichetta «Esempio». Si possono cancellare quando non servono più.
- Senza immobili il sito mostra «Oggi non abbiamo immobili sul mercato» e l'iscrizione alla lista. Con il primo immobile compaiono da soli elenco, filtri e schede in home.

## I moduli

Quattro moduli, un solo indirizzo: `POST /api/richiesta`.

| Modulo | Dove | Che cosa salva |
|---|---|---|
| Richiamata | home e fondo di quasi tutte le pagine | nome, telefono, servizio di partenza |
| Contatto | Contatti e schede immobile | nome, email o telefono, messaggio |
| Vendi a noi | `/vendi-a-noi` | nome, telefono, indirizzo, stato e metri quadri dell'immobile |
| Lista immobili | `/immobili` | email, che cosa cerca, consenso |

- **Controlli:** li fa il server (`src/lib/server/richieste.ts`). Quelli nel browser servono solo a evitare un viaggio a vuoto.
- **Anti-spam:** un campo-trappola invisibile, il limite di 5 invii in 10 minuti dalla stessa provenienza, e il segno «sospetta» sulle richieste inviate a meno di un secondo e mezzo dalla comparsa del modulo (vengono salvate lo stesso: una richiesta vera non si perde).
- **Indirizzo IP:** non viene salvato. Si salva un'impronta non reversibile, che serve solo al limite di invii.
- **Senza JavaScript:** i moduli funzionano lo stesso e portano alla pagina «Richiesta ricevuta».
- **Se Supabase non è configurato in produzione:** il modulo risponde con un errore visibile. Una richiesta non viene mai persa in silenzio.
- **Avviso quando arriva una richiesta:** facoltativo, con un webhook (`NOTIFICA_WEBHOOK_URL`) o una mail tramite Resend. Senza uno dei due le richieste restano nel database e bisogna andarle a guardare.

## Supabase

Le migrazioni sono in `supabase/migrations`, numerate, con le stesse convenzioni dell'app Assimate: nomi in italiano, RLS su ogni tabella, permessi tolti a tutti e ridati uno per uno, scritture solo dal server con la chiave segreta.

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
- Le modifiche si fanno sul ramo `anteprima`: Vercel lo costruisce a ogni push su un indirizzo di anteprima. Quando l'anteprima va bene, `anteprima` si unisce a `main`.
- Finché non c'è un dominio, tutti gli indirizzi `vercel.app` chiedono l'accesso a Vercel: il sito non è pubblico.

Che cosa manca per andare online:

1. Il progetto Supabase per i moduli (vedi sopra).
2. Nelle variabili del progetto Vercel: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (oppure collega Supabase a Vercel, che crea `SUPABASE_SECRET_KEY`: il sito legge entrambi i nomi) e `RICHIESTE_SALE` con un testo casuale lungo.
3. Compra il dominio `ragonigroup.com` (il 23/12/2026 era libero, come `ragonigroup.it`) e collegalo al progetto. `www` reindirizza da solo alla radice.
4. Compila ragione sociale, P.IVA, sede ed email in `src/lib/config.ts` e fai rivedere all'avvocato privacy e «Casa chiavi in mano».
5. `INDICIZZABILE = true` in `src/lib/config.ts`. Se manca un dato obbligatorio il build si ferma e dice quale.

Due variabili servono solo alle anteprime e non vanno mai impostate su Vercel: `PUBLIC_COPIA_LOCALE` (moduli finti e noindex), `PUBLIC_MOSTRA_ESEMPI` (contenuti di esempio e bozze). Le imposta da solo `npm run copia`.
