# Area riservata Ragoni Group: specifica per il gestionale

Questa specifica, il prototipo e i testi bastano per rifare l'area riservata identica in Next.js, dentro `gestionale/` su app.ragonigroup.com. Accesso, permessi, schema del database e query sono dell'altra sessione: qui c'è **che cosa si vede, da dove arriva ogni numero e come si comporta ogni schermata**. Dove propongo una forma per i dati, è una proposta: lo schema vero lo decide il gestionale, purché i numeri a schermo restino quelli descritti qui.

## 0. Che cosa c'è in questa cartella

| File | Che cos'è |
| --- | --- |
| `index.html` | Indice del prototipo: tutte le schermate, IT ed EN. Si apre con un doppio clic. |
| `it/*.html`, `en/*.html` | Le 23 schermate per lingua, HTML e CSS puri, nessun JavaScript. |
| `stile.css` | L'unico foglio di stile. I nomi delle classi sono quelli usati in questa specifica. |
| `caratteri/`, `foto/` | Bodoni Moda e Hanken Grotesk (licenza OFL), fotografie segnaposto. |
| `sorgente/dati.mjs` | I dati inventati. È anche il modello dei dati che le schermate si aspettano. |
| `sorgente/testi.mjs` | Tutti i testi, IT ed EN, con la stessa forma. |
| `sorgente/genera.mjs` | Genera le pagine, `testi.json` e `TESTI.md`: `node sorgente/genera.mjs`. Contiene anche i calcoli della panoramica (sezione 3). |
| `sorgente/prova.cjs` | axe a 1440 e 390 px, niente scorrimento orizzontale, filtri, tastiera, menu senza JavaScript. |
| `sorgente/schermate.cjs` | Rifà le schermate in `schermate/`. |
| `testi.json` | I testi da importare nel gestionale (`it` ed `en`, stesse chiavi). |
| `TESTI.md` | Gli stessi testi in tabella, chiave per chiave, italiano accanto all'inglese. |
| `schermate/` | Ogni pagina a 1440 px (`-desktop.png`) e su iPhone 13 (`-iphone.png`). |
| `DECISIONI.md` | Le scelte prese e perché (numeri 6-30 per il prototipo). |

In questa specifica i testi si citano per chiave, in `codice`: per esempio `panoramica.enunciato`. Il testo esatto, nelle due lingue, è in `TESTI.md`.

## 1. Regole che non si toccano

1. **Stima e realizzato non stanno mai sullo stesso fondo.** Realizzato: fondo bianco. Stima: fondo `--carta` (#f3f3f1) dentro un blocco `.stima`, con l'etichetta `comune.stima` in un riquadro. Ogni cifra futura, in ogni schermata, sta in un blocco così o porta l'etichetta accanto.
2. **Ogni stima ha due valori: scenario peggiore e target.** Peggiore a sinistra (o in prima colonna), target a destra, stesso corpo, stesso peso, stesso colore. Mai solo il target. Se i due coincidono (prestito a tasso fisso), si mostrano entrambi e una riga spiega perché (`panoramica.prossimo.uguali`, `notaStima` dell'operazione).
3. **Sempre «le tue operazioni».** Mai «portafoglio», «fondo», «prodotto», «rendimento del portafoglio». Nessun confronto con altri investitori, nessuna classifica, nessun invito a investire ancora, nessuna operazione nuova proposta, neppure nello stato vuoto.
4. **Nessun rendimento percentuale aggregato.** Prestiti e quote dell'utile non si sommano in una percentuale. Le percentuali che compaiono sono quelle del contratto (`dettaglioFormula`) e l'avanzamento lavori.
5. **Le cifre vengono dai movimenti registrati**, non da campi riassuntivi scritti a mano. Se un numero della panoramica non torna con la somma dei movimenti, è sbagliato il numero.
6. **Tono del rendiconto di una banca privata**: frasi brevi, calme, al presente. Niente punti esclamativi, niente «Ottimo!», niente colori d'allarme. Un ritardo si dice con una frase e il motivo.
7. **Riepilogo annuale sempre con l'etichetta `comune.bozza`** («Bozza, da validare col commercialista») finché il commercialista non lo conferma.

## 2. Fondamenta visive

### 2.1 Colori (`:root` in `stile.css`)

| Token | Valore | Uso |
| --- | --- | --- |
| `--nero` | #000000 | Testo, fili forti, bottone pieno, barre fatte |
| `--bianco` | #ffffff | Fondo di tutto ciò che è realizzato |
| `--grigio` | #5c5c5c | Testo secondario (contrasto 6,7:1 sul bianco, 6,0:1 sulla carta) |
| `--filo` | #d6d6d6 | Separatori tra righe, parte non fatta delle barre. Mai per testo |
| `--carta` | #f3f3f1 | **Solo** il fondo delle stime |

Niente ombre, niente angoli arrotondati, niente sfumature, niente altri colori. Lo stato «nuovo» di un avviso è un filo nero di 4 px a sinistra, non un colore.

### 2.2 Caratteri e scala

Bodoni Moda (asse `opsz`) per titoli e cifre grandi, Hanken Grotesk per tutto il resto. Due famiglie, nessun'altra. Su tutta la pagina `font-variant-numeric: tabular-nums lining-nums`: le cifre sono tabellari anche in Bodoni (verificato: «1111» e «0000» hanno la stessa larghezza).

| Classe | Carattere | Corpo (min, fluido, max) | Uso |
| --- | --- | --- | --- |
| `.enunciato` | Bodoni 500, opsz 30 | 34px, 5vw, 72px | Frase d'apertura della panoramica e dell'area cliente |
| `.t1` | Bodoni 500, opsz 30 | 38px, 4,6vw, 64px | Titolo di pagina |
| `.t2` | Bodoni 500, opsz 20 | 26px, 2,4vw, 36px | Titolo di sezione |
| `.t3` | Bodoni 500, opsz 14 | 20px, 1,6vw, 24px | Titolo di blocco, nome operazione in elenco |
| `.cifra` | Bodoni 500, opsz 24 | 26px, 2,6vw, 38px | Importi del registro e dei totali, mai a capo |
| `.grande` | Hanken | 17px, 1,4vw, 20px | Testo introduttivo |
| corpo | Hanken | 16px, interlinea 1,5 | Tutto il resto |
| `.piccolo` | Hanken | 14px | Note, date secondarie |

### 2.3 Griglia e spazi

- Margine laterale `--margine`: da 20 px (telefono) a 64 px.
- Da 900 px le sezioni (`.sezione`) usano 12 colonne con 24 px di spazio: **titolo nelle colonne 1-3, contenuto nelle colonne 4-12**. Sotto i 900 px, titolo sopra e contenuto sotto.
- Tra una sezione e l'altra `--sezione`: da 56 a 104 px.
- Punti di rottura: **600** (sotto: telefono), **700** (date accanto al testo negli elenchi), **900** (griglia a 12 colonne), **960** (intestazione completa, accesso con fotografia), **1100** (realizzato e stima affiancati nella scheda).

### 2.4 Formati

| Cosa | Italiano | English | Come |
| --- | --- | --- | --- |
| Importo | 75.000 € | €75,000 | `Intl.NumberFormat("it-IT" / "en-GB", { useGrouping: "always", maximumFractionDigits: 0 })`, spazio indivisibile prima di € in italiano. `useGrouping: "always"` serve: senza, l'italiano scrive «9840». Euro interi; i centesimi solo nelle ricevute. |
| Data lunga | 30 aprile 2027 | 30 April 2027 | Testi, aggiornamenti, scenari |
| Data breve | 30/04/2027 | 30 Apr 2027 | Tabelle, linea del tempo |
| Mese di una stima | aprile 2027 / apr 2027 | April 2027 / Apr 2027 | Le date future stimate sono mesi, non giorni |
| Aggiornamento | `comune.aggiornato`: «Dati aggiornati al 7 dicembre 2026, 08:30» | | Ora dell'ultimo ricalcolo, fuso Europe/Rome |

### 2.5 Componenti

| Componente | Classe | Che cosa fa | Note |
| --- | --- | --- | --- |
| Bottone | `.bottone`, `.bottone--filo`, `.bottone--piccolo` | Pieno nero per l'azione principale, filo per le secondarie | Uno solo pieno per schermata, altezza minima 44 px |
| Link | `.link` | Sottolineato, spessore 1 px, scarto 5 px | |
| Campo | `.campo` | Etichetta sopra, linea sotto, nota e errore sotto | Errore: `aria-invalid`, `aria-describedby` verso il testo d'errore |
| Codice | `.campo--codice` | Campo a 6 cifre in Bodoni grande, spaziato | `inputmode="numeric"`, `autocomplete="one-time-code"`, `pattern="[0-9]{6}"` |
| Etichetta | `.etichetta` | Riquadro di 1 px con testo piccolo: «Stima», «Nuovo», «Bozza…» | |
| Stima | `.stima` + `.stima__testa` + `.scenari` | Blocco su carta: titolo, etichetta, spiegazione, peggiore e target affiancati | `.scenari--date` riduce il corpo quando i valori sono date |
| Tabella di stima | `.tabella-stima` | Voce, peggiore, target, su più righe | Dentro `.stima` |
| Registro | `.registro` | Righe tipo estratto conto: voce e nota a sinistra, cifra a destra, filo tra le righe | Filo nero sopra e sotto |
| Linea del tempo | `.tappe` | Cinque tappe, barra di 5 px: piena se fatta, metà se in corso, vuota se da fare | `aria-current="step"` sulla tappa in corso |
| Avanzamento | `.barra` | Barra realizzato piena, tacca verticale sul previsto a oggi | `aria-hidden`: il valore è scritto nel testo accanto |
| Fatti | `.fatti` | Tipo, formula, capitale, stato in quattro colonne (due al telefono) | `<dl>` |
| Tabella | `.tabella` | Intestazioni in grigio piccolo, filo nero sotto l'intestazione e in fondo | Importi allineati a destra (`.num`). Al telefono la data va sopra il movimento (`.solo-telefono` / `.via-telefono`) |
| Documento | `.documenti` | Nome, operazione, data, PDF e peso, «Scarica» | Il link nasconde ai lettori di schermo il nome completo del file |
| Avviso | `.avvisi` | Data, tipo, testo, link all'operazione; filo di 4 px se nuovo | |
| Scheletro | `.scheletro` | Rettangoli su carta durante il caricamento | Animazione solo con `prefers-reduced-motion: no-preference` |

## 3. Da dove arriva ogni numero

### 3.1 Dati che servono (proposta di forma)

La forma completa, con esempi, è in `sorgente/dati.mjs`. In breve:

```ts
type Euro = number;        // intero, euro
type Data = string;        // "2026-04-30"
type Mese = string;        // "2027-04", per le stime
type Scenario<T> = { peggiore: T; target: T };

type Investitore = {
  nome: string; cognome: string; email: string; telefono: string;
  codiceFiscale: string; indirizzo: string;
  iban: { ultime3: string; intestatario: string; banca: string }; // mai l'IBAN intero al browser
  lingua: "it" | "en";
};

type Operazione = {
  id: string; comune: string; via: string;           // titolo: `${comune} - ${via}`
  tipo: "frazionamento" | "cambioUso" | "asta";
  descrizione: string;
  stato: "acquisto" | "lavori" | "inVendita" | "venduta" | "chiusa";
  tappe: Record<"acquisto"|"lavori"|"inVendita"|"venduta"|"chiusa",
    { data?: Data; fine?: Data; stima?: Scenario<Mese> }>;
  lavori: { realizzato: number; previsto: number; prossima?: string; prossimaData?: Data }; // percentuali 0-100
  unita: { nome: string; mq: number; prezzo?: Euro; data?: Data;
           stato: "daVendere" | "inVendita" | "venduta" }[];
  foto: { prima?: Url; durante?: Url; dopo?: Url };
  aggiornamenti: { data: Data; testo: string }[];
  notaStima?: string;
};

// La posizione dell'investitore in un'operazione: è qui che stanno formula e capitale.
type Partecipazione = {
  operazione: string; investitore: string;
  formula: "prestito" | "quota";
  dettaglioFormula: string;          // dal contratto: "7% annuo, interessi ogni sei mesi, 18 mesi"
  capitale: Euro;
  stima: { voce: VoceStima; peggiore: Euro | Data | Mese | number; target: Euro | Data | Mese | number }[];
  stimaAvvio: { voce: VoceStima; peggiore: number; target: number }[]; // congelata alla firma
  esito?: string;                    // solo da chiusa
};
type VoceStima = "interessiDaRicevere" | "utile" | "rimborso" | "rientro" | "chiusura" | "durata";

type Movimento = {
  data: Data; operazione: string; investitore: string;
  tipo: "versamento" | "rimborso" | "interessi" | "utile";
  importo: Euro;                     // sempre positivo
  verso: "versato" | "ricevuto";     // versamento = versato; gli altri = ricevuto
  ricevuta?: string;                 // documento collegato
};

type Documento = {
  gruppo: "contratti" | "rendiconti" | "ricevute" | "riepilogo";
  operazione?: string; nome: string; data: Data; kb: number; bozza?: boolean; url: Url;
};

type Avviso = { tipo: "lavori" | "venduta" | "pagamento"; operazione: string;
                data: Data; testo: string; letto: boolean };
```

Due regole sulla forma:
- **Formula, capitale e stime stanno nella partecipazione, non nell'operazione.** Due investitori nella stessa operazione possono avere formule diverse; ognuno vede solo la sua.
- **Le stime hanno sempre due valori.** Il gestionale non deve accettare una stima con il solo target.

### 3.2 Calcoli

Tutti i calcoli sono **per l'investitore collegato**, sulle sue partecipazioni e i suoi movimenti. Nel prototipo stanno in `genera.mjs`, sezione «Numeri della panoramica».

| Numero a schermo | Formula | Nel prototipo |
| --- | --- | --- |
| Capitale investito oggi | Somma di `capitale` delle partecipazioni la cui operazione non è `chiusa` | 40.000 + 35.000 = **75.000 €** |
| Capitale rientrato | Somma dei movimenti `tipo = rimborso` | **60.000 €** |
| Interessi e utili incassati | Somma dei movimenti `tipo = interessi` o `utile` | 1.400 + 9.840 = **11.240 €** |
| Operazioni attive e chiuse | Conteggio partecipazioni per stato dell'operazione (chiusa / non chiusa) | **2 attive, 1 chiusa** |
| Risultato previsto delle operazioni aperte, peggiore | Somma, sulle partecipazioni aperte, di `stima.peggiore` delle voci `interessiDaRicevere` e `utile` | 2.800 + 1.200 = **4.000 €** |
| Risultato previsto, target | Come sopra con `stima.target` | 2.800 + 6.300 = **9.100 €** |
| Prossimo incasso previsto | Il primo, per data target, tra: rate di interessi ancora da pagare (da contratto: data e importo certi) e chiusure stimate (data `chiusura` della stima, importo = voce `rientro`). Mostrare data e importo nei due scenari | Seconda rata Quartu: **30 aprile 2027, 1.400 €** in entrambi gli scenari |
| Totale versato (Movimenti) | Somma movimenti `verso = versato` | **135.000 €** |
| Totale ricevuto (Movimenti) | Somma movimenti `verso = ricevuto` | **71.240 €** |
| Grafico | Per ogni mese dal primo versamento a oggi: cumulato di versato e cumulato di ricevuto (capitale più interessi e utili) | Versato 60.000 → 95.000 → 135.000; ricevuto 69.840 (apr 2026) → 71.240 (ott 2026) |
| Avanzamento lavori | `lavori.realizzato` e `lavori.previsto` (previsto a oggi dal cronoprogramma), inseriti dal cantiere | Quartu 55% e 62% |
| Unità vendute | Conteggio `unita.stato = venduta` su totale unità | Sassari 1 di 2 |
| Incassato finora (scheda) | Somma movimenti ricevuti per quella partecipazione | Sassari 0 € |
| Durata (chiusa) | Mesi tra il primo versamento e il rimborso | Cagliari 13 mesi |

Verifica incrociata da fare nel gestionale: capitale investito oggi = versato totale - capitale rientrato (135.000 - 60.000 = 75.000). Se non torna, c'è un movimento mancante.

### 3.3 Chi scrive che cosa

| Dato | Chi lo inserisce | Quando |
| --- | --- | --- |
| Partecipazione, formula, capitale, `stimaAvvio` | Ragoni Group, dal contratto | Alla firma. `stimaAvvio` poi non si tocca più |
| Stima corrente (peggiore e target) | Ragoni Group | A ogni rendiconto. Ogni modifica lascia traccia (data, chi, valori prima e dopo) |
| Movimenti | Ragoni Group, dall'estratto conto | A ogni bonifico; con la ricevuta in PDF |
| Tappe e date | Ragoni Group | Quando una tappa si chiude |
| Avanzamento lavori, prossima tappa, aggiornamenti, foto | Direttore dei lavori o Ragoni Renovation | Almeno ogni due settimane durante i lavori |
| Unità, prezzi, date di vendita | Ragoni Group | Al rogito; prezzo richiesto mentre è in vendita |
| Avvisi | Automatici, da: nuovo aggiornamento lavori, unità venduta, movimento ricevuto | Subito, più email se l'investitore l'ha scelta |

## 4. Rotte proposte

La lingua è una preferenza del profilo (cookie per chi non è ancora entrato, poi `investitore.lingua`), non un pezzo dell'indirizzo: le rotte sono le stesse nelle due lingue. Sotto, il file del prototipo per ogni rotta.

| Rotta | Prototipo | Chi la vede |
| --- | --- | --- |
| `/accedi` | `accesso.html`, `accesso-errore.html` | Tutti |
| `/accedi/codice` | `accesso-codice.html` | Dopo email e password giuste |
| `/invito/[token]` | `invito.html` | Chi ha il link d'invito |
| `/invito/verifica` | `invito-verifica.html` | Passo 2 dell'invito |
| `/invito/codici` | `invito-codici.html` | Passo 3 dell'invito |
| `/password-dimenticata` | `password-dimenticata.html`, `password-inviata.html` | Tutti |
| `/password-nuova/[token]` | `password-nuova.html` | Chi ha il link dall'email |
| `/` (investitore) | `index.html`, `vuoto.html`, `caricamento.html`, `errore.html` | Investitore |
| `/operazioni` | `operazioni.html` | Investitore |
| `/operazioni/[id]` | `operazione-*.html` | Investitore con una partecipazione in `[id]` |
| `/movimenti` | `movimenti.html` | Investitore |
| `/documenti` | `documenti.html` | Investitore |
| `/avvisi` | `avvisi.html` | Investitore |
| `/profilo` | `profilo.html` | Investitore e cliente |
| `/cantiere` | `cliente.html` | Cliente Ragoni Renovation |
| `/cantiere/pagamenti` | `cliente-pagamenti.html` | Cliente Ragoni Renovation |

Chi è sia investitore sia cliente vede le voci di entrambi nel menu (decisione da prendere col gestionale: il prototipo le tiene separate). `/operazioni/[id]` di un'operazione senza la sua partecipazione risponde 404, non 403: non si rivela che l'operazione esiste.

## 5. Cornice

### 5.1 Intestazione (`.testa`)

- Riga 1: `RAGONI GROUP` in Bodoni spaziato (link alla panoramica), accanto il nome dell'area (`area` o `cliente.area`) in grigio. A destra, da 960 px: cambio lingua (`altraLingua`, con `lang` e `hreflang` dell'altra lingua), nome e cognome, `esci`.
- Riga 2, da 960 px: il menu `.nav-app` con le voci `nav.*`. La voce corrente è sottolineata di 2 px e ha `aria-current="page"`; nelle pagine figlie (scheda operazione) la voce madre ha `aria-current="true"`.
- **Avvisi non letti**: numero in un quadratino nero accanto a «Avvisi», nascosto ai lettori di schermo, che leggono invece `nav.nuovi` («1 nuovo»). Se zero, niente quadratino.
- **Telefono (sotto 960 px)**: il nome dell'area va sotto il marchio (sotto 600 px), a destra c'è `menu`. Il menu è un `<details class="menu-app">` che apre un foglio a tutta larghezza con le voci in Bodoni, poi nome, cambio lingua ed esci. Funziona senza JavaScript; con JavaScript si chiude con Esc e al cambio pagina. Niente barra di schede in fondo allo schermo.
- Primo elemento della pagina: il link `salta` («Vai al contenuto»), visibile solo quando ha il fuoco.

### 5.2 Piede (`.piede-app`)

`piede.domande` («Hai un dubbio sui numeri? Scrivici») verso i Contatti del sito, poi «Ragoni Group, Cagliari» e `piede.privacy`. Nessuna chat.

### 5.3 Pagine di accesso (`.accesso`)

Intestazione ridotta (marchio, nome dell'area, cambio lingua). Da 960 px: testo nelle colonne 1-6, fotografia della scala nelle colonne 8-12 a tutta altezza. Sotto 960 px la fotografia non c'è. Larghezza massima dei campi: 640 px.

## 6. Schermate

Per ogni schermata: componenti in ordine, campi con tipo e fonte, stati, comportamento al telefono. I testi sono nella sezione di `TESTI.md` indicata.

### 6.1 Accedi (`/accedi`, testi `accesso.*`)

**Componenti**: titolo `.t1`, intro `.grande`, modulo (Email `type=email autocomplete=username`, Password `type=password autocomplete=current-password`), bottone pieno `accesso.continua`, poi due righe: link `accesso.dimenticata` e «`accesso.senzaAccesso` `accesso.scrivici`» verso Contatti.

**Stati**:
- Normale.
- Errore (`accesso-errore.html`): riquadro `.avviso-errore` con `role="alert"` sopra il modulo (`accesso.errore`, dice anche che dopo 5 tentativi l'accesso si blocca per 15 minuti); entrambi i campi `aria-invalid` con `accesso.erroreCampo`; l'email resta compilata, la password no. Il messaggio non dice quale dei due è sbagliato.
- Bloccato (dopo 5 errori): stesso riquadro, testo che dice tra quanti minuti si può riprovare. Il bottone resta attivo; il server risponde lo stesso messaggio.
- Invio in corso: bottone disabilitato con testo invariato e `aria-busy` sul modulo.

**Telefono**: niente fotografia, campi a tutta larghezza.

### 6.2 Codice di verifica (`/accedi/codice`, testi `codice.*`)

**Componenti**: titolo, testo, campo `.campo--codice` (6 cifre), casella `codice.ricorda` («Non chiederlo su questo dispositivo per 30 giorni»), bottone `codice.accedi`, link `codice.recupero` (usa un codice di recupero: stesso campo, formato `XXXX-XXXX`) e `codice.indietro`.

**Stati**: codice sbagliato (errore sotto il campo, campo svuotato, fuoco sul campo); codice scaduto (stesso errore: il codice dell'app cambia ogni 30 secondi); troppi tentativi (come in 6.1).

**Comportamento**: con 6 cifre incollate o digitate il modulo può inviarsi da solo; il bottone resta per chi usa la tastiera.

### 6.3 Primo accesso da invito (testi `invito.*`)

Tre passi, con la barra `.passaggi` in alto (tre segmenti: fatto pieno, corrente pieno e in grassetto con `aria-current="step"`, futuro con filo sottile). Il titolo della pagina dice il passo («Primo accesso, passo 2 di 3»).

| Passo | Prototipo | Contenuto |
| --- | --- | --- |
| 1. Password | `invito.html` | Saluto con il nome (`invito.p1.intro`). Email in sola lettura, presa dall'invito. Nuova password (min 12 caratteri, `autocomplete=new-password`, regola sotto: `invito.p1.regola`) e ripeti. Errori: troppo corta, non coincidono, password tra le più usate. |
| 2. Verifica in due passaggi | `invito-verifica.html` | Tre istruzioni numerate (`invito.p2.passi`), codice QR (`role="img"` con `invito.p2.qrAlt`), chiave da scrivere a mano in gruppi di 4 caratteri, campo codice, bottone `invito.p2.attiva`. Obbligatorio: non si salta. |
| 3. Codici di recupero | `invito-codici.html` | Dieci codici in griglia a due colonne, carattere tabellare. Bottone `invito.p3.scarica` (file di testo). Casella obbligatoria `invito.p3.salvati`, poi `invito.p3.entra`. Nota: non li mostreremo più. |

**Stati**: invito scaduto (oltre 7 giorni) o già usato: pagina con titolo e testo che dicono di scriverci, link a Contatti, nessun modulo. Non c'è nel prototipo; usa la cornice di accesso e lo stile di `errore.html`.

### 6.4 Password dimenticata (testi `dimenticata.*`, `inviata.*`, `nuovaPassword.*`)

1. `/password-dimenticata`: campo email, bottone `dimenticata.manda`, link `dimenticata.torna`.
2. Dopo l'invio, **sempre** la conferma `inviata.testo` («Se {email} ha un accesso, tra qualche minuto…»), anche se l'email non esiste. Link per rimandare (`inviata.ancora`), non prima di 60 secondi.
3. `/password-nuova/[token]`: nuova password e ripeti, regola come all'invito; poi si passa dal codice (6.2). Link valido 30 minuti, una volta sola; se scaduto, pagina d'errore con link a 1. Dopo il cambio, si chiudono tutte le altre sessioni e parte un'email di avviso.

### 6.5 Panoramica (`/`, testi `panoramica.*`)

In ordine:

1. **Apertura** (`.apertura`): riga grigia piccola «Giulia Esempio. Dati aggiornati al …» (`panoramica.saluto` + `comune.aggiornato`). Poi l'**enunciato** in `<h1 class="enunciato">`: `panoramica.enunciato` con `{capitale}` = capitale investito oggi e `{n}` = numero di operazioni aperte **in lettere** (`numeri[n]`: «due»). Sotto, `.grande`: `panoramica.sotto` con capitale rientrato e interessi e utili incassati. Se le operazioni aperte sono zero ma ce ne sono di chiuse: enunciato «Oggi non hai operazioni aperte.» e sotto le cifre rientrate (testo da aggiungere: `panoramica.enunciatoZero`).
2. **In sintesi** (`.registro`, quattro righe): Capitale investito oggi, Capitale rientrato, Interessi e utili incassati (ognuna con la sua nota grigia `panoramica.cifre.*Nota`), Operazioni («2 attive, 1 chiusa», `panoramica.cifre.operazioniValore`). Tutte realizzate: fondo bianco.
3. **Previsto** (`.coppia`, due blocchi `.stima` affiancati 2:1 da 900 px, uno sopra l'altro sotto):
   - *Risultato previsto delle operazioni aperte*: spiegazione `panoramica.previsto.testo` (dice che non è una promessa), scenari peggiore e target (sezione 3.2).
   - *Prossimo incasso previsto*: che cosa è e di quale operazione (link alla scheda), scenari con importo e sotto la data; se coincidono, la nota `panoramica.prossimo.uguali`. Se non c'è nessun incasso previsto: il blocco non c'è.
4. **Versato e rientrato** (grafico, vedi 6.5.1).
5. **Le tue operazioni**: elenco `.righe-operazioni`, una riga per operazione (titolo `.t3`, tipo e formula in grigio a sinistra; stato e capitale a destra), ognuna link alla scheda. Ordine: aperte prima (per data di acquisto, più recenti in alto), poi chiuse. Sotto, link `panoramica.operazioni.tutte`.

#### 6.5.1 Grafico versato e rientrato

- Didascalia `panoramica.grafico.testo` sopra.
- Due linee a scalini, asse orizzontale in mesi dal primo versamento a oggi. **Versato**: linea continua nera di 3 px. **Rientrato** (capitale più interessi e utili): tratteggio nero di 2 px (6-5). Niente aree riempite, niente colori.
- Asse verticale: 0, 50.000, 100.000, 150.000 (multipli tondi sopra il massimo), griglia `--filo`, linea dello zero nera. Etichette in HTML, non dentro l'SVG, così restano leggibili a ogni larghezza.
- Etichette dell'asse orizzontale: marzo e settembre di ogni anno, più l'ultimo mese allineato a destra. **Al telefono solo marzo e l'ultimo mese** (`.grafico__x--secondaria` nascosta).
- In fondo a destra di ogni linea, il valore di oggi («Versato 135.000 €»).
- Legenda sotto (nascosta ai lettori di schermo), poi `<details>` `panoramica.grafico.dati` con la tabella dei mesi in cui qualcosa è cambiato. L'SVG è `aria-hidden`: per i lettori di schermo vale la tabella.
- Altezza: da 200 a 280 px (22vw).

**Stati della panoramica**:
- *Nessuna operazione ancora* (`vuoto.html`, testi `stati.vuoto.*`): solo titolo, una frase su che cosa comparirà dopo la firma del primo contratto, link a Contatti. Nessuna cifra a zero, nessun invito a investire.
- *Caricamento* (`caricamento.html`): `<main aria-busy="true">`, `<h1>` per i lettori di schermo, riga `role="status"` «Carichiamo i tuoi dati» con un trattino animato, scheletri su carta della forma del titolo e del registro. Mostrare gli scheletri solo dopo 300 ms, per non far lampeggiare la pagina.
- *Errore* (`errore.html`, testi `stati.errore.*`): `role="alert"`, titolo «Non riusciamo a caricare i tuoi dati.», frase che dice che i dati sono al sicuro, bottone `Riprova` (ricarica), link Scrivici, e l'ora dell'ultimo aggiornamento riuscito. **Mai cifre vecchie mostrate come attuali**: se si mostrano dati in cache, la riga `comune.aggiornato` deve dire l'ora vera.

**Telefono**: tutto in una colonna; il registro mantiene voce a sinistra e cifra a destra; i due blocchi di stima uno sotto l'altro, con peggiore e target sempre affiancati.

### 6.6 Le mie operazioni (`/operazioni`, testi `operazioni.*`)

Testata: `.t1`, ora di aggiornamento a destra, intro con il conteggio («Tre operazioni: due aperte, una chiusa.»). Poi un blocco `.operazione` per partecipazione, separati da filo nero:

1. Titolo `.t2` «Comune - Via civico», link alla scheda.
2. `.fatti`: Tipo (`tipi.*`), Formula (`formule.*` + `dettaglioFormula` sotto in grigio), Capitale, Stato (`statoOperazione.*`).
3. Linea del tempo `.tappe.tappe--compatte`: cinque tappe; sotto le fatte la data breve, sotto quella in corso «dal …», sotto le future l'etichetta Stima e i mesi target e peggiore. Al telefono restano solo i nomi (le date sono nella scheda).
4. Lavori: se `stato = lavori`, `operazioni.lavoriValore` («55% fatto, 62% previsto a oggi»), barra, e prossima tappa con data. Altrimenti «Finiti, 28/11/2025».
5. Bottone a filo `operazioni.apri`, con il nome dell'operazione per i lettori di schermo.

Ordine: come nella panoramica. **Stato vuoto**: come 6.5.

### 6.7 Scheda operazione (`/operazioni/[id]`, testi `scheda.*`)

Tre esempi: `operazione-cagliari.html` (chiusa, quota dell'utile), `operazione-quartu.html` (in cantiere, prestito), `operazione-sassari.html` (in vendita, quota dell'utile).

1. Link `scheda.torna` («← Le mie operazioni»).
2. Testata: `.t1` titolo, descrizione `.grande`, `.fatti`, linea del tempo `.tappe` completa. **Al telefono la linea del tempo diventa verticale**: barra di 5 px a sinistra, nome a sinistra, data o stima allineata a destra.
3. **I numeri** (`.colonne-numeri`: due colonne da 1100 px, una sopra l'altra sotto):
   - *Realizzato* (bianco, `.registro--testo`): le voci di `realizzato` per formula e stato. Prestito: capitale versato, interessi incassati, capitale rientrato. Quota: capitale versato, incassato finora, unità vendute. Chiusa: versato, rientrato, utile, durata. Ogni riga con la data del movimento sotto.
   - *Da qui alla chiusura* (`.stima` con `.tabella-stima`): le voci di `stima` con peggiore e target. Nota `notaStima` sotto, che spiega che cosa c'è nello scenario peggiore.
   - Se **chiusa**: al posto della stima corrente, *Previsto all'avvio* (`stimaAvvio`), e sotto il realizzato la frase `esito` che dice dove è caduto il risultato rispetto ai due scenari.
4. **Lavori**: in cantiere, frase con percentuali, barra, prossima tappa; altrimenti «Finiti, data». Poi **Dal cantiere**: aggiornamenti, dal più recente, data a sinistra da 700 px.
5. **Foto**: tre riquadri 3:2, Prima, Durante, Dopo. Se manca una fase, riquadro tratteggiato con `scheda.dopoNonAncora`. Ogni foto ha un testo alternativo che descrive che cosa si vede. Nel gestionale: clic per ingrandire, più foto per fase (prima foto in evidenza).
6. **Unità**: tabella Unità, Superficie, Prezzo (venduta: prezzo di vendita; in vendita: `scheda.prezzoRichiesto`; da vendere: vuoto), Data, Stato. Al telefono la tabella scorre in orizzontale dentro il suo riquadro (che prende il fuoco da tastiera).
7. **Documenti** dell'operazione (come 6.9, senza il nome dell'operazione).
8. **I tuoi movimenti in questa operazione**: tabella come 6.8, senza colonna operazione e senza filtri.

**Stati**: operazione appena firmata, senza tappe fatte: linea del tempo tutta da fare con le stime, realizzato con il solo versamento, sezioni Foto e Unità con il riquadro vuoto o «Ancora nessuna». Operazione non trovata o non sua: 404.

### 6.8 Movimenti (`/movimenti`, testi `movimenti.*`)

1. Testata con intro.
2. Totali (`.totali`): Totale versato e Totale ricevuto, in `.cifra`, con filo nero sopra.
3. Filtri (`<form>` con due `<fieldset>`): **Tipo** (Tutti, Versamenti, Rimborsi, Interessi, Utili) e **Operazione** (Tutte, più una voce per operazione con il solo nome del Comune). Sono bottoni radio vestiti da testo: la scelta attiva è sottolineata di 2 px; frecce sinistra e destra per muoversi da tastiera, contorno visibile sul fuoco. I due filtri si combinano. Nel prototipo filtrano con `:has()` senza JavaScript; nel gestionale vanno nello stato della pagina e nell'indirizzo (`?tipo=interessi&operazione=quartu`), così un link porta al filtro.
4. Tabella: Data, Movimento (tipo, e sotto in grigio l'operazione), Versato, Ricevuto. Importi a destra; ogni importo sta in una sola delle due colonne. Ordine: dal più recente. Didascalia `movimenti.didascalia`.
5. Nota sotto: gli importi sono quelli delle ricevute.

**Stati**: filtri che non danno risultati: riga unica «Nessun movimento con questi filtri» (testo da aggiungere: `movimenti.nessuno`) e link per togliere i filtri. Nessun movimento: la tabella non c'è, solo una frase. **Telefono**: la colonna Data sparisce e la data va sopra il tipo di movimento, in grigio; i filtri vanno a capo.

Nel gestionale, sopra le 50 righe: «Mostra altri» in fondo, non paginazione numerata. Esportazione CSV: non nel prototipo, da valutare.

### 6.9 Documenti (`/documenti`, testi `documenti.*`)

Quattro sezioni in quest'ordine: Contratti, Rendiconti, Ricevute, Riepilogo annuale. In ogni sezione un elenco `.documenti`: nome, poi in grigio operazione, data breve, «PDF, 412 KB», a destra «Scarica». Dal più recente.

Il **riepilogo annuale** ha sopra la nota `documenti.riepilogoNota` e ogni voce porta l'etichetta `comune.bozza` («Bozza, da validare col commercialista»), anche il riepilogo dell'anno in corso, che si chiama «provvisorio». L'etichetta si toglie solo quando il commercialista lo conferma (campo `bozza` a falso, con data e nome di chi l'ha confermato).

**Comportamento**: «Scarica» apre un link firmato e a scadenza breve (5 minuti); mai un indirizzo pubblico permanente. **Stato vuoto** per sezione: «Ancora nessuno» al posto dell'elenco.

### 6.10 Profilo e sicurezza (`/profilo`, testi `profilo.*`)

Sezioni, tutte in `.dati` (etichetta a sinistra, valore a destra da 700 px):

1. **Dati personali**: nome e cognome, email, telefono, codice fiscale, indirizzo. Si leggono e basta: la nota dice di scriverci per cambiarli (li verifichiamo).
2. **Conto per i pagamenti**: IBAN **mascherato** (paese e ultime tre cifre; il resto non arriva al browser), intestatario, banca. Per i lettori di schermo: «IBAN che finisce con 4 2 1». Si cambia solo con richiesta firmata e telefonata.
3. **Accesso**: verifica in due passaggi (attiva dal …, bottone `Cambia app` che rifà il passo 6.3.2), codici di recupero (8 su 10 ancora validi, bottone `Genera nuovi codici`, che invalida i vecchi e mostra la schermata 6.3.3), password (cambiata il …, bottone `Cambia password`). Ogni azione chiede di nuovo il codice.
4. **Dispositivi collegati**: tabella Dispositivo (con «Questo dispositivo» sotto quello in uso), Luogo (città dall'indirizzo IP), Ultimo accesso. Bottone pieno `profilo.dispositivi.esci` e sotto la nota: chiude anche questa sessione. Nel gestionale: conferma prima di eseguire.
5. **Lingua**: due bottoni radio Italiano ed English (ognuno nella sua lingua, con `lang`), bottone Salva. Vale per l'area riservata e per le email.
6. **I tuoi dati**: frase e bottone `profilo.tuoiDati.scarica`: prepara un archivio (dati personali, operazioni, movimenti, documenti) e manda un'email quando è pronto. È il diritto di accesso del GDPR (art. 15 e 20).

**Telefono**: etichetta sopra il valore; tabella dei dispositivi a tre colonne strette (testo piccolo).

### 6.11 Avvisi (`/avvisi`, testi `avvisi.*`)

1. Testata, intro, bottone a filo `avvisi.segna` («Segna tutti come letti»).
2. Elenco `.avvisi`, dal più recente: data lunga a sinistra (da 700 px), tipo in grassetto (`avvisi.tipi.lavori | venduta | pagamento`), testo, link all'operazione. Gli avvisi non letti hanno l'etichetta `avvisi.nuovo` e un filo nero di 4 px a sinistra.
3. **Avvisi via email**: tre caselle, una per tipo, e Salva.

**Comportamento**: aprire la pagina non segna come letti gli avvisi; li segna il bottone o il clic sul singolo avviso. Il contatore nel menu si aggiorna di conseguenza. **Stato vuoto**: «Ancora nessun avviso».

**Quando nasce un avviso** (e l'email, se scelta): *lavori*, a ogni aggiornamento dal cantiere con nuova percentuale; *venduta*, al rogito di un'unità; *pagamento*, quando registriamo un movimento ricevuto. Il testo dell'avviso dice il fatto e il numero, senza commenti.

### 6.12 Area cliente Ragoni Renovation (`/cantiere`, `/cantiere/pagamenti`, testi `cliente.*`)

Stessa cornice, con `Ragoni Renovation` come nome dell'area e due voci nel menu: `cliente.nav.cantiere`, `cliente.nav.pagamenti`.

**Il cantiere** (`cliente.html`):
1. Riga grigia con indirizzo, descrizione e aggiornamento; enunciato `cliente.enunciato` («I lavori sono al 40%. A oggi era previsto il 45%.»); sotto `cliente.sotto` (siamo consulenti, ogni spesa la approva il cliente).
2. **Avanzamento**: fasi `.fasi` (sei in fila da 700 px, su due colonne al telefono; barra piena se fatta, metà se in corso), frase con percentuali, barra, prossima tappa. Poi blocco `.stima` *Consegna* con le date peggiore e target (`.scenari--date`) e la spiegazione di come sono calcolate.
3. **Spesa** (registro): preventivo approvato, varianti approvate, totale approvato, pagato alle imprese, da pagare. Totale = preventivo + varianti; da pagare = totale - pagato.
4. **Stati di avanzamento (SAL)**: tabella N., Periodo (con l'impresa sotto), Importo, Stato. Un SAL da approvare ha il link `cliente.sal.approva` («Controlla e approva»), che apre il verbale e chiede conferma.
5. **Dal cantiere**: aggiornamenti.

**Pagamenti e documenti** (`cliente-pagamenti.html`): tabella dei pagamenti alle imprese (data, causale con l'impresa sotto, importo, stato: pagato o da pagare, con data prevista), poi l'elenco dei documenti del cantiere (contratti, computo, preventivi, pratiche, verbali dei SAL).

## 7. Accessibilità

Requisiti (WCAG 2.1 AA), già rispettati dal prototipo e verificati con `node design/area-investitori/sorgente/prova.cjs`:

- **axe senza violazioni** (`wcag2a`, `wcag2aa`, `wcag21aa`, `best-practice`) su ogni pagina, a 1440 e a 390 px. Nel gestionale, la stessa prova va in CI con Playwright.
- **Niente scorrimento orizzontale** a 390 px; le sole tabelle che possono scorrere stanno in un riquadro che prende il fuoco.
- **Tastiera**: primo Tab sul link «Vai al contenuto»; ordine di tabulazione uguale all'ordine di lettura; contorno di fuoco nero di 2 px, scostato di 3 px, su tutto (nei campi, invece, la linea sotto diventa di 2 px); filtri con le frecce; menu del telefono apribile con Invio e chiudibile con Esc.
- **Lettori di schermo**: un solo `<h1>` per pagina; sezioni con `aria-labelledby` verso il loro `<h2>`; tabelle con `<caption>` e `scope`; il grafico è `aria-hidden` e i dati sono nella tabella; barre di avanzamento `aria-hidden` con il valore scritto nel testo; tappe con lo stato in testo nascosto («Lavori, in corso»); importi con l'unità («75.000 €», mai solo il numero).
- **Contrasti**: testo nero su bianco e carta; grigio #5c5c5c solo per testo secondario (oltre 6:1). `--filo` mai per testo.
- **Movimento**: l'unica animazione (caricamento) è spenta con `prefers-reduced-motion: reduce`.
- **Zoom** al 200% senza perdita di contenuto; testo in `rem`.

## 8. Da decidere fuori da qui

| Che cosa | Chi | Perché conta |
| --- | --- | --- |
| Quali righe servono nel riepilogo annuale (interessi da prestito e utili da associazione in partecipazione hanno trattamenti fiscali diversi) | Commercialista | È il documento che l'investitore porta in dichiarazione |
| Se l'approvazione del SAL dall'area cliente vale come approvazione formale o serve anche la firma sul verbale | Luca, avvocato | Decide se il bottone «Approva» basta |
| Chi è sia investitore sia cliente: un menu unico o due aree separate | Luca, gestionale | Il prototipo le tiene separate |
| Testi `panoramica.enunciatoZero` (solo operazioni chiuse) e `movimenti.nessuno` (filtri senza risultati) | Da scrivere | Non ci sono nel prototipo |
| Pagina «invito scaduto o già usato» | Da disegnare sullo stile di `errore.html` | Non c'è nel prototipo |
| Ogni quanto si aggiornano le stime (a ogni rendiconto trimestrale?) e chi le firma | Luca | La riga «Dati aggiornati al» deve essere vera |
