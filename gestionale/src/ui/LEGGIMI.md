# Interfaccia del gestionale

Il sistema di componenti di app.ragonigroup.com. Tutto si importa da `@/ui`:

```tsx
import { IntestazionePagina, Sezione, Tabella, Importo, type Colonna } from "@/ui";
import { MessaggioFlash, scriviFlash } from "@/ui/server"; // solo lato server: legge e scrive cookie
```

Il campionario è `/kit`: ogni componente con dati inventati, più tre pagine modello da copiare
(`/kit/pipeline`, `/kit/scheda`, `/kit/modulo`) e l'area riservata (`/kit/area`,
`/kit/area?lingua=en&ruolo=cliente`). Esiste solo in sviluppo; in produzione risponde «non
trovata», a meno di `GESTIONALE_KIT=1`. Con `GESTIONALE_DEMO=1` il proxy chiede la sessione di
prova anche per `/kit`.

Prima di scrivere una pagina nuova, si parte da una pagina modello: cambiano dati e colonne,
restano struttura e componenti.

## L'aspetto

La struttura è quella di un software di lavoro moderno: barra laterale con le icone, intestazione
fissa con la ricerca, pannelli bianchi su un fondo color pietra, numeri grandi. La pelle è quella di
Ragoni Group, la stessa del sito pubblico (DECISIONI.md, D-070). Variabili e classi globali stanno in
`base.css`, e le regole sono scritte anche in testa a quel file.

- **Un carattere solo: Mona Sans** variabile, più largo nei titoli e nei numeri grandi (`--titoli`,
  `--largo`). Nei testi le dieci cifre arrivano da Hanken Grotesk («Cifre Ragoni», via
  `unicode-range`): sono tutte larghe uguali e hanno lo zero pulito, così le colonne di importi si
  allineano. Nei titoli non si chiede mai `tabular-nums`: tornerebbe lo zero barrato di Mona Sans.
- **Il rosso cementina** (`--cementina`) sta in un posto solo: la barra laterale e la tessera del
  marchio. Nel contenuto non colora niente.
- **Verde, ambra e rosso** dicono solo gli esiti (passa, da guardare, sotto target o scaduto), sempre
  con un segno e una parola accanto al colore.
- **Il giallo** (`--giallo-tenue`) vuol dire «qui scrivi tu», come le celle gialle dei fogli di
  calcolo: si usa solo nei moduli dei conti.
- **Un pulsante principale per schermata**, color inchiostro (`--nero`).
- **Pannelli**: bianchi, angoli di 18 px (`--raggio-pannello`), bordo leggero e ombra leggera
  (`--ombra-2`), sul fondo `--sfondo`. Dentro un pannello le schede hanno 12 px (`--raggio-scheda`), i
  comandi 10 px (`--raggio-controllo`), le etichette sono pillole. Un pannello dentro un altro
  pannello si appiattisce da solo (`[data-pannello]`): niente scatole nelle scatole.
- **Fondi dentro i pannelli**: la carta (`--carta`) per righe evidenziate, passaggio del mouse e
  intestazioni; la pietra (`--pietra`) per etichette spente e segnaposto.
- **Niente** etichette tutte in maiuscolo, niente caratteri a spaziatura fissa, niente frecce nei
  pulsanti e nei link, niente righe di dati unite da puntini: una cosa per riga, in parole.

Scala dei caratteri (variabili `--t-*` e classi globali di `base.css`):

| Classe o variabile | Uso |
| --- | --- |
| `titolo-1`, `--t-pagina` | titolo della pagina, da 26 a 34 px (lo mette `IntestazionePagina`) |
| `titolo-2` | titolo fuori dai pannelli, da 20 a 24 px |
| `titolo-3`, `--t-sezione` | titolo di un pannello, 19 px (lo mette `Sezione`) |
| `--t-numero` | il numero di un indicatore, da 28 a 36 px (lo mette `Kpi`) |
| `--t-base`, `--t-tabella` | testo 15 px, tabelle 14 px |
| `prosa` | testo lungo, righe di 68 caratteri al massimo |
| `piccolo`, `grigio` | testo secondario: 13 px, grigio |
| `cifre` | cifre allineate fuori dai componenti dei numeri |
| `solo-lettori` | testo per i lettori di schermo, nascosto alla vista |

I campi restano a 16 px (`--t-campo`): sotto, Safari su iPhone ingrandisce la pagina. Sul telefono ogni
comando è alto almeno 44 px (`--tocco`).

I numeri non si scrivono a mano: `Importo`, `Percentuale`, `Numero`, `Superficie`, `Data` e
`DataRelativa` usano `src/lib/formato.ts` (italiano, fuso di Roma, meno tipografico «−», cifre
tabellari). Un valore che manca diventa «—», letto «non disponibile».

## Le regole

### Niente stile in linea

La CSP ha un nonce per richiesta e non ammette stili in linea: un attributo `style` viene
bloccato dal browser. Quindi:

- mai `style={{ ... }}`, mai CSS-in-JS a runtime, mai `next/image` con `fill` (scrive `style`);
- ESLint rifiuta la prop `style` sugli elementi;
- le misure che cambiano coi dati vanno negli **attributi SVG** (`<rect width="62%">`, come in
  `grafici.tsx`), in `<progress>`/`<meter>`, oppure in un attributo `data-*` con la regola nel CSS;
- gli stili stanno in `base.css` (variabili e classi globali) e nei CSS Modules accanto ai componenti.

I CSS Modules vogliono una classe locale in ogni selettore (`.contenitore[data-x] tbody`, non
`[data-x] tbody`). Per agire su `html` si scrive `:global(html):has(.guscio)`.

### Componenti server, client solo se serve

Pagine e componenti sono componenti server. `"use client"` solo per uno stato del browser che il
server non può avere. In `src/ui` sono client soltanto: `Dialogo` (apre `<dialog>`), `CaricaFile`
(mostra i file scelti), `PannelloFiltri` e `DimenticaFlash` (interni a `Filtri` e a
`MessaggioFlash`), e nei gusci il menu, il pannello del telefono, gli aiuti da tastiera e il
cambio lingua. Tutto il resto, gusci compresi, si disegna sul server.

Nelle pagine, un componente client serve di solito per due cose: un modulo con gli errori dal
server (`useActionState`, vedi `/kit/modulo/ModuloImmobile.tsx`) e un comando che cambia qualcosa
senza ricaricare. Non serve per formattare, per leggere `searchParams`, per filtri, ordinamento,
schede e pagine: sono collegamenti e moduli GET, funzionano senza JavaScript e l'indirizzo dice
sempre che cosa si sta guardando (si può condividere e tornare indietro).

Il componente client sta in un file suo, il più piccolo possibile; la pagina resta server e gli passa i dati.

### Testi

Tutto in italiano, frasi brevi. Il pulsante dice che cosa succede («Salva immobile», non «Invia»)
e la conferma usa la stessa parola («Immobile salvato»). Gli errori dicono che cosa non va e come
rimediare («Scrivi il prezzo in euro, per esempio 185.000»), senza scuse. Uno stato vuoto dice
che cosa fare («I lotti si aggiungono dal censimento delle aste») e offre il comando.

### Accessibilità

- Ogni campo ha la sua etichetta vera (i componenti dei moduli la mettono); il segnaposto non basta.
- Il fuoco si vede sempre: non si toglie `outline` senza mettere altro.
- Tabelle con didascalia e intestazioni `scope` (le mette `Tabella`).
- Uno stato non si affida al solo colore: c'è sempre un segno di forma diversa e una parola.
- Sul telefono i comandi sono alti almeno 44 px (`--tocco`); le aree sicure dell'iPhone si
  rispettano con `env(safe-area-inset-*)`.
- Le animazioni si spengono con `prefers-reduced-motion` (in `base.css`).
- Le barre fisse dichiarano quanto coprono (`--sopra-fisso`, `--sotto-fisso`): ancore e fuoco
  della tastiera si fermano sotto la barra in alto e sopra quella in basso.

## La palette semantica

Cinque toni dicono come sta un valore. Si usano **solo per testo, filetti e piccoli segni**, mai
per campiture o fondi; i grafici usano il colore solo quando c'è un giudizio.

| Tono | Colore | Segno | Parola | Quando |
| --- | --- | --- | --- | --- |
| `positivo` | verde `#1e6b3c` (6,5:1) | cerchio pieno | in target | reggono i conti, acquistato, pagata |
| `attenzione` | ambra `#9a5b00` (5,4:1) | rombo | borderline | tra obiettivo e limite, scade entro 7 giorni |
| `negativo` | rosso `#b42318` (6,6:1) | triangolo | fuori target | oltre il limite, errore, scaduto, scartata da SDI |
| `spento` | grigio `#5c5c5c` (6,7:1) | cerchio vuoto | non disponibile | archiviato, deserta, chiuso senza esito |
| `neutro` | nero | quadrato | (nessuna) | in corso, nessun giudizio |

I contrasti sono sul bianco; sulla carta restano sopra 4,5:1. Il grigio chiaro `#d6d6d6` (1,5:1)
serve solo per filetti e bordi decorativi: mai testo, mai il contorno di un campo.

Il tono non si sceglie a occhio: viene dai conti.

```tsx
// Prezzi: più basso è meglio. Obiettivo = prezzo max, limite = prezzo oltre il quale non regge.
// Se max o limite non sono ancora fissati, niente soglie: il numero resta nero.
const soglie = max !== null && limite !== null ? { obiettivo: max, limite, meglio: "basso" as const } : undefined;
<Importo valore={prezzo} decimali={0} soglie={soglie} />
// ROI e margini: più alto è meglio. Limite = ROI minimo.
<Percentuale frazione={roi} decimali={1} soglie={{ obiettivo: 0.25, limite: 0.15, meglio: "alto" }} />
// Scadenze: rombo entro il preavviso, triangolo se passate.
<DataRelativa valore={lotto.dataAsta} tipo="scadenza" />
// Altrove: tonoDaSoglie(valore, soglie) e tonoScadenza(giorni) danno il tono da passare a Kpi o EtichettaStato.
<Kpi etichetta="ROI annualizzato" valore={<Percentuale frazione={roi} />} tono={tonoDaSoglie(roi, soglieRoi)} giudizio="sotto il minimo del 15%" />
```

Gli stati dei flussi (pipeline, aste, fatture) usano `EtichettaStato`: testo nero e segno
colorato. Due etichette fisse: `EtichettaStima` («Stima, da validare col commercialista») su ogni
calcolo fiscale, `EtichettaBozza` sui documenti non definitivi. Senza soglie non si giudica:
niente colore, niente segno.

## I gusci

### Gestionale: `Guscio`

Va nel layout del gruppo di pagine interne, con l'utente della sessione:

```tsx
// src/app/(gestionale)/layout.tsx (schema: utente e avvisi vengono dalla sessione e dai parametri)
export default async function Layout({ children }: { children: ReactNode }) {
  const utente = await utenteDellaSessione(); // { nome: "Giulia Serra", ruolo: "amministratore" }
  const avvisi = parametriDiEsempio ? <Avviso variante="striscia" tipo="attenzione" titolo="Parametri di esempio.">…</Avviso> : null;
  return (
    <Guscio utente={utente} avvisi={avvisi} esci={esci}>
      {children}
    </Guscio>
  );
}
```

`esci` è un indirizzo che riceve un POST oppure una Server Action (di norma `/esci`). Il guscio
del campionario è in `src/app/kit/(gestionale)/layout.tsx`.

- Schermo largo (da 1024 px): barra laterale color cementina con le icone e le sezioni, intestazione
  fissa con la ricerca globale (tasto `/`, va a `/cerca?q=`) e il menu dell'utente.
- Tablet (700–1023 px): barra in alto con la ricerca e «Menu», che apre il menu in un pannello
  (un `<dialog>`: tiene il fuoco, si chiude con Esc e cambiando pagina).
- Telefono (sotto 700 px): barra in alto con «Cerca» e «Menu» (il pannello prende lo schermo),
  barra rapida in basso con le voci più usate del ruolo; l'`azionePrincipale` della pagina resta
  fissa sopra la barra rapida, a portata di pollice.

Il menu viene da `navigazione.ts`: `NAVIGAZIONE` elenca sezioni e voci con i ruoli che le vedono,
`vociPerRuolo(ruolo)` filtra, `vociRapide(ruolo)` dà la barra del telefono. Una voce nuova si
aggiunge lì, con il suo indirizzo e i ruoli. Le pagine sotto una voce si accendono da sole
(«/mercato/ML-031» accende la pipeline, `/mercato`); a una pagina fuori da ogni voce si assegna
la voce con `alias`: `{ "/cerca": "/" }`.

`avvisi` è per le strisce che valgono per tutte le pagine (parametri provvisori, manutenzione);
`ambiente` scrive una riga in fondo al menu («Dimostrazione: dati finti»).

### Area riservata: `AreaGuscio`

Per investitori e clienti di Ragoni Renovation: una colonna centrata, menu corto (in alto sul
computer, in basso sul telefono), italiano e inglese.

```tsx
<AreaGuscio persona={{ nome: "Paolo Deiana", ruolo: "investitore" }} lingua={lingua} esci={esci}>
  <IntestazionePagina titolo={testi.titolo} sottotitolo={testi.sottotitolo} />
  …
</AreaGuscio>
```

Le parole del guscio stanno in `area/dizionario.ts`; quelle della pagina in un oggetto
`{ it: {…}, en: {…} } as const satisfies Record<Lingua, Record<string, string>>`, così le due
lingue hanno per forza le stesse chiavi. Ai componenti dei numeri e a `Kpi` si passa `lingua`:
cifre, date e parole dei toni seguono la lingua della pagina.

## Com'è fatta una pagina

```tsx
<IntestazionePagina
  briciole={[{ etichetta: "Mercato libero" }, { etichetta: "Pipeline", href: "/mercato" }]}
  sopratitolo={<EtichettaStato tono="attenzione">In trattativa</EtichettaStato>}
  titolo="Via Esempio 12"
  sottotitolo="Cagliari, Marina. Trilocale, 85 m², piano 2°."
  azioni={<Pulsante href="…" variante="secondario">Modifica</Pulsante>}
  azionePrincipale={<Pulsante href="…" icona="piu">Registra offerta</Pulsante>}
>
  <Schede etichetta="Sezioni della scheda" attiva={…} schede={[…]} />
</IntestazionePagina>
<Pila spazio="sezioni">
  <MessaggioFlash parametri={parametri} messaggi={MESSAGGI} />
  <GruppoKpi>…</GruppoKpi>
  <Colonne schema="2-1">
    <Sezione titolo="Dati dell'immobile">…</Sezione>
    <Riquadro titolo="Prossime scadenze">…</Riquadro>
  </Colonne>
</Pila>
```

- Un solo comando principale per pagina (`azionePrincipale`); gli altri secondari o in `MenuAzioni`.
  Le azioni distruttive chiedono conferma in un `Dialogo`, con il comando in `variante="pericolo"`.
- `Colonne`: `2-1` contenuto e colonna laterale, `1-2`, `1-1`, `1-1-1`, `3-2`; sul telefono una sotto
  l'altra. Con `stessaAltezza` i riquadri in fila hanno i piedi allineati.
- `Sezione` ha filetto nero e titolo; `Riquadro` è un blocco a filo (variante `carta` per le
  cose secondarie); `ElencoDati`/`Dato` per le coppie nome–valore (`numero` allinea a destra,
  `totale` mette il filetto nero, `largo` prende tutta la riga).
- `Vuoto` quando non c'è niente (con il comando per cominciare), `Avviso` per informare
  (`ruolo="status"` o `"alert"` solo se va annunciato).

## Tabelle, e come diventano schede sul telefono

```tsx
const COLONNE: Colonna<Immobile>[] = [
  { chiave: "immobile", titolo: "Immobile", principale: true, larghezza: "larga", cella: (r) => r.indirizzo },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (r) => <EtichettaStato tono={…}>{…}</EtichettaStato> },
  { chiave: "prezzo", titolo: "Prezzo richiesto", tipo: "numero", ordinabile: true, cella: (r) => <Importo … /> },
  { chiave: "zona", titolo: "Zona", telefono: "nascondi", cella: (r) => r.zona },
];

const ordinamento = leggiOrdinamento(parametri, {
  percorso: "/mercato",
  consentite: ["prezzo", "aggiornato"],
  predefinito: { chiave: "aggiornato", verso: "desc" },
});

<Tabella didascalia="Immobili della pipeline" colonne={COLONNE} righe={righe} chiave={(r) => r.codice}
  ordinamento={ordinamento} collegamento={(r) => `/mercato/${r.codice}`}
  evidenzia={(r) => r.codice === appenaSalvato && "appena salvato"} />
```

Sul telefono (sotto 720 px) le tabelle hanno due comportamenti, scelti con `suTelefono`:

- **`schede`** (di norma): ogni riga diventa una scheda. La colonna `principale` fa da titolo (ed è
  il collegamento alla scheda), quella con `telefono: "testa"` va in alto a destra (lo stato), le
  altre diventano righe «nome: valore» (il nome è il `titolo`, o `etichetta` se il titolo non è
  testo); `telefono: "nascondi"` toglie le colonne che sul telefono non servono. Per gli elenchi di
  cose (immobili, lotti, fatture, documenti).
- **`scorri`**: la tabella resta tabella, scorre di lato fino ai bordi dello schermo e la prima
  colonna resta ferma. Per le matrici, dove il confronto tra colonne è il punto (mesi × voci di cassa).

`larga` fa scorrere di lato anche sul computer le tabelle con molte colonne. Quando la tabella
scorre diventa una regione con il nome della didascalia e si raggiunge con Tab: con la tastiera
si scorre con le frecce. Altre opzioni: `totali` (riga in fondo), `densa` (movimenti), `nota`
(legenda dei segni), `vuoto`.

## Filtri, ordinamento, pagine

Sono moduli GET e collegamenti: l'indirizzo contiene tutto (`/mercato?zona=Marina&ordina=prezzo&verso=asc&pagina=2`).

- `parametro`, `parametroTra` (solo valori ammessi, con il predefinito) e `paginaDa` leggono `searchParams`.
- `conParametri(percorso, parametri, { zona: null })` costruisce l'indirizzo cambiando o togliendo un parametro.
- `Filtri` mette la ricerca sempre visibile, i campi (sul telefono dietro «Filtri»), le etichette
  dei filtri attivi da togliere una per una e il conteggio dei risultati.
- `leggiOrdinamento` + `ordinabile` sulle colonne; `MenuOrdina` per ordinare dal telefono.
- `Paginazione` con il conteggio «1–50 di 238 movimenti».

## Moduli

`Campo`, `CampoImporto` (euro all'italiana, `inputMode` decimale), `CampoNumero` (con unità),
`CampoData`, `Selezione`, `Scelta` (radio), `Casella`, `Interruttore`, `AreaTesto`, `CaricaFile`
(con `fotocamera` il telefono apre quella posteriore), raccolti in `Gruppo` e `GrigliaCampi`;
`BarraAzioni` tiene «Annulla» e il comando principale fissi in fondo.

- I campi obbligatori non si segnano; si segnano quelli `facoltativo`.
- Il controllo vero è sul server (Server Function): `useActionState` riporta errori e valori, il
  riepilogo degli errori in cima prende il fuoco e porta a ogni campo con un collegamento (lo
  schema da copiare è `/kit/modulo/ModuloImmobile.tsx`). I numeri scritti all'italiana si
  leggono con `leggiNumero` di `src/lib/formato.ts`.
- Ogni errore sta sotto il suo campo, con il triangolo e la frase che dice come rimediare.

## Messaggi dopo un'azione

Due strade, entrambe dal server, mostrate da `MessaggioFlash` sotto l'intestazione:

- codice nell'indirizzo: `redirect("/mercato?esito=salvato")` e la pagina traduce `esito` con un
  dizionario `{ salvato: { tipo: "successo", testo: "Immobile salvato." } }`;
- `scriviFlash({ tipo, testo })` in una Server Function prima del `redirect`, quando il testo
  dipende dai dati («Offerta su ML-031 salvata»). Il cookie dura un minuto.

Appena il messaggio compare, `DimenticaFlash` cancella il cookie e toglie `?esito=`
dall'indirizzo: ricaricando la pagina il messaggio non torna.

## Grafici

In SVG, disegnati sul server, con le misure negli attributi. Una serie per grafico, nominata dal
titolo con l'unità («Margine per operazione, in euro»); la legenda spiega solo la linea di
riferimento. Barre nere su base zero, colore solo per un dato con un giudizio (`tono` sul dato),
valori scritti accanto alle barre e ripetuti nella «Tabella dei dati» sotto il grafico.

- `BarraAvanzamento`: lavori, pratiche, budget speso; `riferimento` mette la tacca del previsto a oggi.
- `GraficoBarre`: orizzontale per confrontare categorie, `orientamento="verticale"` per i mesi.
- `Sparkline`: l'andamento senza assi, dentro un `Kpi` (prop `andamento`).

## Prima di consegnare una pagina

```sh
npx tsc --noEmit -p .
npx eslint src/ui src/app
npx vitest run src/lib/formato.test.ts
```

Poi la pagina nel browser a 1440×900 e su iPhone 13 (390 px): niente errori in console, niente
scorrimento orizzontale della pagina, axe senza violazioni, e uno sguardo alle schermate.
