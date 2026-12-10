# Gestionale di Ragoni Group

Il software interno con cui Ragoni Group gestisce l'attività immobiliare al posto dei fogli Google e
delle cartelle Drive: scouting sul mercato libero e alle aste, conti delle operazioni, cassa, soci e
investitori, Ragoni Renovation con i cantieri, documenti e fatture, più un'area riservata dove
investitori e clienti vedono solo ciò che li riguarda. Andrà su `app.ragonigroup.com`; il sito
pubblico (`ragonigroup.com`, cartella principale del repository) resta la vetrina e non dipende da qui.

Lo stato del lavoro, modulo per modulo, è in [docs/PROGRESSO.md](docs/PROGRESSO.md).

## Provarlo in due minuti, senza account

```bash
cd gestionale
npm install
npm run demo
```

Si apre su `http://localhost:3000` in **modalità dimostrativa**: un database Postgres in memoria
(PGlite, salvato in `.demo/`) con i dati inventati di tre operazioni (un'asta, un frazionamento sul
mercato libero, un cantiere Renovation) e un accesso finto. La pagina di accesso mostra le persone di
prova, la password e, per chi ha la seconda verifica, il codice a tempo del momento.

| Persona di prova | Ruolo | Che cosa vede |
|---|---|---|
| Aldo Esempio | amministratore | tutto, parametri e utenti compresi |
| Sara Esempio | socia | tutto il lavoro, senza parametri né utenti |
| Nico Nuovo Esempio | socio al primo accesso | la configurazione della seconda verifica |
| Tito Tecnico Finto | collaboratore (tecnico) | solo i cantieri assegnati |
| Dora Direttrice Finta | collaboratore (direttrice dei lavori) | solo i cantieri assegnati; approva i SAL |
| Ugo Impresa Finta (Edilizia Esempio Srl) | collaboratore (impresa) | i suoi lavori nei cantieri assegnati; presenta i SAL |
| Ivo Investitore Esempio, Ingrid Investor Example | investitori | solo le loro posizioni (Ingrid in inglese) |
| Chloe Client Example | cliente Renovation | solo il suo cantiere, in inglese |

`npm run demo -- --nuovo` ricomincia da un database pulito. La modalità dimostrativa si accende solo
con `GESTIONALE_DEMO=1` e il build di produzione si ferma se è attiva.

## Con Supabase vero

1. Copiare `.env.example` in `.env.local` e riempire i valori (i passi per ottenerli sono in
   [docs/DA_FARE_LUCA.md](docs/DA_FARE_LUCA.md)). Nel repository ci sono solo i nomi delle variabili.
2. Dalla cartella principale del repository: `npm run db:migra` applica le migrazioni di
   `supabase/migrations` (le stesse del sito: un solo progetto Supabase, in UE).
3. `npm run dev`, poi il primo amministratore come spiegato in DA_FARE_LUCA (l'accesso è solo su
   invito: non esiste una registrazione pubblica).

## Comandi (nella cartella `gestionale`)

```bash
npm run demo        # modalità dimostrativa su http://localhost:3000
npm run dev         # sviluppo con Supabase vero (.env.local)
npm run build       # build di produzione
npm run lint        # ESLint
npm run tipi        # controllo dei tipi (TypeScript strict)
npm run prova       # tutte le prove Vitest (unità e database)
npm run prova:conti # solo il motore dei conti
npm run prova:db    # solo le prove sul database (permessi per ruolo e tabella, regole, moduli)
npm run prova:e2e   # prove nel browser con Playwright
npm run controlla   # lint, tipi e prove insieme
```

Serve Node 22.12 o più recente.

## Come si prova

- **Conti al centesimo**: `src/conti` è TypeScript puro, senza dipendenze dal framework. Le prove
  rifanno a mano ogni voce del Calcolo ROI, del Preventivo e del Definitivo. Il caso di
  accettazione nel repository è inventato (`src/conti/prove/accettazione.esempio.json`); quello con
  i numeri veri del nostro Definitivo sta in `accettazione.locale.json`, escluso dal repository, e
  gira da solo se il file c'è.
- **Permessi**: `test/db` applica tutte le migrazioni a un Postgres in memoria e prova, per ogni
  tabella e ogni ruolo, chi legge e chi scrive che cosa (`test/db/permessi.test.ts`), più le regole
  del dominio e le funzioni di ogni modulo. Un investitore non vede mai i dati di un altro, un
  collaboratore solo i suoi cantieri, e soci e amministratori che non hanno fatto la seconda verifica
  non leggono niente.
- **Nel browser**: `e2e/` prova l'accesso con la seconda verifica, la Pipeline, il SAL dall'impresa
  al direttore dei lavori e un giro di tutte le pagine da computer e da iPhone (stato, errori nel
  browser, violazioni della CSP, righe che escono dallo schermo, link annidati). Il server di prova
  parte da solo in modalità dimostrativa; `E2E_PORTA` sceglie la porta (predefinita 3100).
- **CI**: `.github/workflows/controlli.yml` fa lint, tipi, prove, build, audit delle dipendenze e
  le prove nel browser, per il sito e per il gestionale, a ogni push.

## Com'è fatto

| Cosa | Dove |
|---|---|
| Pagine del gruppo di lavoro | `src/app/(interno)`, una cartella per modulo |
| Area di investitori e clienti | `src/app/area`, in italiano e in inglese |
| Accesso, inviti, seconda verifica, uscita | `src/app/accedi`, `src/app/accesso`, `src/app/esci`, `src/server/auth` |
| Accesso ai dati | `src/server/db` (Postgres con la persona di chi chiede: valgono sempre le policy RLS) e `src/server/moduli` |
| Motore dei conti | `src/conti` (Calcolo ROI, Preventivo, Definitivo, offerta max, max veloce) |
| Fatture elettroniche | `src/server/fatturapa` (XML validato contro lo schema ufficiale) e `src/server/sdi` (invio dietro un'interfaccia, oggi finto) |
| File | Supabase Storage, bucket privati e link firmati brevi (`src/server/documenti.ts`, `src/server/archivio`) |
| Dati riservati | IBAN, codici fiscali e documenti d'identità cifrati con AES-256-GCM (`src/server/cifratura.ts`) |
| Componenti | `src/ui` (stessa identità del sito: nero e bianco, editoriale) |
| Server MCP | `mcp/` e `src/app/api/mcp` |
| Database | `../supabase/migrations` (dalla 0004), descritto in [docs/MODELLO_DATI.md](docs/MODELLO_DATI.md) |

## Server MCP: Claude che legge e scrive qui

Le routine di Claude che oggi scrivono sui fogli Google scriveranno nel gestionale attraverso il
server MCP su `https://app.ragonigroup.com/api/mcp`. Amministratore e soci creano i loro token
personali da **Impostazioni → Token** (anche di sola lettura); un token ha gli stessi permessi di chi
lo crea e si revoca in un clic. Strumenti: cerca immobile, scheda immobile, aggiungi annuncio da
link, aggiorna immobile, archivia con motivo, aggiungi nota AI (solo in coda, con data), calcola max
veloce, calcola ROI, registra movimento, scadenze della settimana. Nessuno strumento scrive le Note
mie, e il gestionale non chiama modelli di intelligenza artificiale a pagamento.

## Documenti

| Documento | A che cosa serve |
|---|---|
| [docs/PROGRESSO.md](docs/PROGRESSO.md) | il piano a checklist e il diario del lavoro |
| [docs/DA_FARE_LUCA.md](docs/DA_FARE_LUCA.md) | ciò che può fare solo Luca (account, chiavi, dominio, verifiche legali), in ordine di priorità e con i passi esatti |
| [docs/DECISIONI.md](docs/DECISIONI.md) | le scelte prese, con le alternative e il motivo |
| [docs/SICUREZZA.md](docs/SICUREZZA.md) | OWASP ASVS livello 2, punto per punto, e la rotazione delle chiavi |
| [docs/MODELLO_DATI.md](docs/MODELLO_DATI.md) | tabelle, ruoli e permessi, funzioni del database |
| [docs/SVILUPPO.md](docs/SVILUPPO.md) | come si scrive un modulo, con i modelli da copiare |

## Pubblicazione

Secondo progetto Vercel con cartella `gestionale`, regione `fra1`, dominio `app.ragonigroup.com`.
Nessun deploy è stato fatto: i passi sono in [docs/DA_FARE_LUCA.md](docs/DA_FARE_LUCA.md).
