# Motore dei conti

Qui ci sono tutti i conti del gestionale: il **Calcolo ROI** di un immobile (lo stesso foglio «Calcolo
ROI definitivo» del template, cella per cella), la **cessione del preliminare** (il secondo foglio), il
**preventivo** prima del sopralluogo, il **max veloce** da annuncio, le **aste**, il listino di **Ragoni
Renovation**, la **ripartizione** tra chi ha messo i soldi, la **cassa** con i salvadanai, i
**prestiti** degli investitori e il **consuntivo**.

È TypeScript puro: niente Next, React, Node o librerie esterne, solo JavaScript standard. Gira identico
nel browser e sul server. Si importa da `@/conti` (il file `index.ts` è l'API pubblica).

```ts
import { calcolaRoi, PARAMETRI_ESEMPIO } from "@/conti";

const risultato = calcolaRoi(
  {
    prezzoAcquisto: 148000, // un numero vale per TARGET e BEST
    regime: "privato_seconda_casa",
    renditaCatastale: null, // senza rendita le imposte si stimano sul prezzo
    durataMesi: { target: 12, migliore: 10 },
    notaioOneriAsta: 2500,
    opere: 88000,
    imprevisti: { target: 9000, migliore: 6000 },
    tecnicoPratiche: 8000,
    altriCosti: { condominio: 1200, comuneCatasto: 600, costiMutuo: 0, utenzeVolture: 400,
                  assicurazione: 300, avvocato: 0, stagingRenderPulizie: 1500, altroForfait: 1000 },
    superfici: { commerciali: 118 },
    unitaFinali: [
      { nome: "Unità A", mq: 64, prezzo: 203000 },
      { nome: "Unità B", mq: 54, prezzo: 151000 },
    ],
  },
  PARAMETRI_ESEMPIO, // nel gestionale: i parametri in vigore (Impostazioni > Parametri)
);

risultato.scenari.target.roi;      // 0.2022… (20,23%)
risultato.scenari.target.cashOut;  // 266.367,60: la riga SERVONO
risultato.offertaMax;              // 144.304,64 circa: il prezzo a cui il TARGET fa il 22%
risultato.prezzoLimite;            // 152.789,86 circa: il prezzo a cui il TARGET fa il 18%
risultato.esito;                   // "borderline"
risultato.controlli;               // errori e avvisi, in italiano, pronti da mostrare
```

È l'«Esempio A» di `prove/accettazione.esempio.json`, con i conti fatti a mano in
`prove/accettazione.esempio.md`. I numeri sono inventati, e inventate sono anche le soglie (22% e 18%):
quelle vere si scrivono nel gestionale.

## Le regole che valgono ovunque

### Numeri: si calcola pieno, si arrotonda solo alla fine

Si calcola in virgola mobile (double), come fa Google Sheets, e si arrotonda **solo quando si mostra**
un numero. I risultati restituiti non sono arrotondati, salvo dove è detto (fee, tranche, IVA, piani,
ripartizioni: lì si lavora al centesimo).

- `arrotonda(x, decimali)` fa l'arrotondamento commerciale: 1,005 → 1,01. `toFixed` da solo darebbe
  1,00, perché in binario 1,005 è 1,00499999…: prima si ripulisce il numero a 15 cifre significative,
  poi si arrotonda. I negativi sono simmetrici: −1,005 → −1,01.
- `centesimi(x)` è `arrotonda(x, 2)`.
- Il binario sbaglia di pochissimo anche i conti semplici: 50.000 × 1,1 fa 55.000,000000000007. Se poi si
  arrotonda per eccesso al multiplo di 2.500, senza accorgimenti verrebbe 57.500 invece di 55.000. Per
  questo `arrotondaPerDifetto` e `arrotondaPerEccesso` portano prima il valore al centesimo e usano un
  margine di pochi ULP del quoziente (4 × `Number.EPSILON`, in proporzione al quoziente) prima di
  tagliare: copre il rumore della divisione e resta molto sotto il centesimo anche con importi da
  miliardi (le prove arrivano a dieci miliardi). Il margine di prima, un miliardesimo del quoziente, a
  12.345.678,99 valeva già più di un centesimo.
- Dove i totali devono tornare esatti (tranche, ripartizioni, saldi, piani dei prestiti) si conta in
  centesimi interi. Per dividere un importo in parti si usa il **metodo dei resti maggiori**: ognuno
  riceve la sua parte per difetto, i centesimi avanzati vanno a chi ha il resto più grande.

### Una voce vuota vale «mancante», non zero

`null` (o un campo assente, o un testo vuoto) vuol dire **non compilato**. Nei totali conta zero, ma il
calcolo lo dice con un avviso (es. «Altri costi non compilati: Condominio e Avvocato»). Se una spesa
non c'è, si scrive 0. Allo stesso modo un risultato che non si può calcolare è `null`, mai 0: senza
durata non c'è ROE annuo, con spese zero non c'è ROI (come `#DIV/0!` nel foglio).

Un valore **scritto male** è un'altra cosa: un testo, `NaN`, un infinito (e, dove non ha senso, un
negativo) non è una cella vuota ma un **errore** (`dati_non_validi`), e i conti che ne dipendono valgono
`null` finché non si corregge. `statoNumero(x)` dice quale dei tre casi è: `valido`, `mancante` o
`non_valido`.

### Niente eccezioni per dati o parametri letti male

Dati e parametri arrivano anche dal database, come JSON: possono essere incompleti, vecchi o di forma
sbagliata (un elenco che non è un elenco, una voce che non è un oggetto, una chiave come `toString` che
non deve pescare dal prototipo). Nessun calcolo lancia eccezioni per questo: il problema diventa un
controllo (`parametri_non_validi`, `dati_mancanti`, `dati_non_validi`) e i conti che ne dipendono
valgono `null` (o zero, dove è detto). L'argomento principale di ogni funzione deve comunque essere un
oggetto: lo garantiscono i tipi.

### I parametri arrivano da fuori, con la data

Nel codice non c'è nessuna aliquota, provvigione o soglia: arrivano sempre come argomento, divise in
gruppi (calcolo, vendite, imposte, max veloce, Renovation). Ogni gruppo ha `validiDal`, perché leggi e
listini cambiano in momenti diversi; `scegliInVigore(storico, data)` prende quello in vigore in una data.

Le percentuali sono frazioni: `0.03` vuol dire 3%. `controllaParametriCalcoloRoi`,
`controllaParametriMaxVeloce` e `controllaParametriRenovation` trovano gli errori tipici (una
percentuale scritta 3 invece di 0.03, il prezzo limite sopra l'offerta max, gli scaglioni che non
crescono, le tranche che non fanno 100%…) e anche quelli di forma (un gruppo o una voce che manca, un
elenco che non è un elenco): li restituiscono come controlli, senza eccezioni. Con parametri sbagliati
il Calcolo ROI dà esito «incompleto» e nessun conto.

`PARAMETRI_ESEMPIO` (in `parametri-esempio.ts`) sono **valori di esempio**: il repository è pubblico
(DECISIONI.md, D-002). Provvigioni, soglie, obiettivi, listino e costanti del max veloce sono inventati;
le imposte d'acquisto sono quelle di legge. I valori veri si impostano dal gestionale.

### Le stime fiscali sono segnate

Ogni risultato con dentro un conto fiscale (imposte d'acquisto, IVA, utile netto, ROE netto) porta
`etichettaFiscale: "Stima, da validare col commercialista"`. Va mostrata accanto ai numeri.

### I controlli

Ogni calcolo restituisce `controlli`: una lista di `{ codice, livello, messaggio, scenario? }`.

- **errore**: il risultato non è affidabile (nel Calcolo ROI l'esito diventa «incompleto»);
- **avviso**: il risultato c'è, ma qualcosa va guardato.

I messaggi sono in italiano, pronti da mostrare. Il `codice` serve al programma (es. per evidenziare un campo).

### Le date

Le date sono testo `AAAA-MM-GG`, mai oggetti `Date`: niente fusi orari, niente sorprese a mezzanotte.
Aggiungere mesi a fine mese va all'ultimo giorno: 31 gennaio + 1 mese = 28 febbraio (29 nei bisestili).

## Calcolo ROI (`calcolaRoi`)

Riproduce il foglio «Calcolo ROI definitivo» del template, cella per cella. Due scenari: **TARGET** (il
prezzo di chiusura realistico) e **BEST** (se va meglio delle attese). Nel flipping non c'è uno
scenario peggiore (DECISIONI.md, D-066). Nei dati e nel codice il BEST si chiama `migliore`; nelle
schermate i due scenari si chiamano TARGET e BEST, come nel foglio.

Ogni voce si può dare uguale nei due scenari (un numero) oppure per scenario (`{ target, migliore }`).

### Vendite (`calcolaVendite`)

Per ogni unità finale si scrive il prezzo di chiusura realistico (la colonna INPUT del foglio).

- **TARGET** = il prezzo scritto. Un prezzo vuoto o zero lascia vuota la riga, come nel foglio: l'unità
  non conta nella vendita, con un avviso;
- **BEST** = prezzo × fattore del BEST, arrotondato **per eccesso** al multiplo (nel template +2% ai
  5.000 €; nei parametri di esempio +3% ai 2.500 €). Se il BEST è scritto a mano (`prezzoMigliore`)
  vale quello, come quando nel foglio si scrive un numero sopra la formula. Un BEST scritto a mano più
  basso del TARGET dà l'avviso «BEST da controllare»; uno scritto male è un errore e vale quello calcolato;
- la vendita di uno scenario è la somma delle unità con un prezzo. Un prezzo negativo o che non è un
  numero, e un'unità scritta male (non un oggetto), sono errori: quelle unità non contano.

Con i parametri di esempio: 203.000 × 1,03 = 209.090 → **210.000**; 151.000 × 1,03 = 155.530 → **157.500**.

Nei parametri delle vendite ci sono ancora il coefficiente e l'arrotondamento del «peggiore»
(`prezzoPeggiore`): il Calcolo ROI non li usa più e oggi non li usa nessuna pagina. Restano perché sono
nei parametri già salvati.

### Imposte d'acquisto

Ogni regime è una regola generica nei parametri, così se cambia la legge si cambiano i parametri e non
il codice:

> parte proporzionale = max(minimo, base × aliquota)
> imposte = parte proporzionale + IVA sul prezzo + imposte fisse

dove la base è il **valore catastale** (rendita × coefficiente) oppure il **prezzo**.

| Regime | Base | Aliquota | Minimo | Fisse | IVA |
|---|---|---|---|---|---|
| Privato 2ª casa | rendita × 126 | 9% | 1.000 € | 50 + 50 € | nessuna |
| Privato 1ª casa | rendita × 115,5 | 2% | 1.000 € | 50 + 50 € | nessuna |
| Impresa IVA 10% | prezzo | nessuna | nessuno | 200 + 200 + 200 € | 10% |
| Impresa IVA 4% | prezzo | nessuna | nessuno | 200 + 200 + 200 € | 4% |
| Acquisto come società | prezzo | 9% | 1.000 € | 50 + 50 € | nessuna |

I primi quattro sono i regimi del foglio e danno gli stessi numeri della sua riga «Imposte acquisto».
«Acquisto come società» è in più: il foglio non lo ha.

Esempio, seconda casa con rendita 1.000: 1.000 × 126 = 126.000; × 9% = 11.340; + 50 + 50 = **11.440 €**.

Come nel foglio:

- se il regime vuole il valore catastale ma la rendita manca (o è zero), le imposte si stimano sul
  prezzo con la stessa aliquota, **senza il minimo**, e c'è l'avviso «Manca la rendita catastale: imposte
  stimate al 9,0% sul prezzo.». Esempio: 148.000 × 9% + 100 = **13.420 €**;
- a prezzo zero le imposte valgono zero, anche le fisse.

Una rendita negativa o che non è un numero invece è un errore: le imposte non si calcolano. Lo stesso
con il prezzo mancante o non valido, un regime sconosciuto o le regole del regime incomplete nei
parametri: `totale` è `null` e gli avvisi dicono perché.

«Impresa IVA 4%» è arrivato dopo gli altri. Nel database lo aggiunge la migrazione 0047, con una
versione nuova delle imposte (D-074). Dove manca ancora, cioè in una versione più vecchia dei parametri
o in quelli salvati con un calcolo, vale la stessa regola: «Impresa IVA 10%» con l'IVA al 4%
(`regolaDelRegime`; `completaParametriImposte` la aggiunge a quelli letti dal database).

**Da validare col commercialista: i coefficienti 115,5 e 126.** Sono quelli del template: 110 e 120 per
la rendita **rivalutata del 5%** (110 × 1,05 = 115,5; 120 × 1,05 = 126), applicati alla rendita scritta
in visura. Se il commercialista dice diversamente, basta cambiare il parametro dal gestionale.

### Le voci di spesa

Nell'ordine del foglio (`VOCI_SPESA`):

1. prezzo d'acquisto (un numero vale nei due scenari, oppure uno per scenario);
2. imposte d'acquisto (sopra);
3. provvigione d'acquisto = prezzo × percentuale, IVA inclusa. Alle aste il predefinito è **zero**;
4. spese del notaio, o oneri d'asta;
5. opere;
6. imprevisti;
7. tecnico e pratiche;
8. altri costi: condominio, comune e catasto, costi del mutuo, utenze e volture, assicurazione,
   avvocato, staging-render-pulizie, altro a forfait. Otto voci, uguali nei due scenari; una vuota
   conta zero ma dà l'avviso «altri costi non compilati»;
9. provvigione di vendita = vendita dello scenario × percentuale, IVA inclusa;
10. oneri finanziari (sotto).

Imposte, provvigioni e oneri finanziari si calcolano sempre: non si scrivono a mano. Per un caso
diverso dal solito si cambiano i parametri di quel calcolo (sotto).

### I parametri di un calcolo

I parametri del gestionale (Impostazioni > Parametri) sono i **predefiniti**. Ogni calcolo può
cambiarli per sé con `input.parametri`, come le celle PARAMETRI del foglio (C30:C37 e C15): «ogni caso
è a sé» (D-068). Sono nove: provvigione d'acquisto, provvigione di vendita, tasso del denaro, acconto
opere in percentuale, acconto opere in euro, ROI dell'offerta max, ROI del prezzo limite, imposta
sull'utile, soglia dei lavori al mq.

`parametriDelCalcolo` li mette sopra i predefiniti: un valore che manca lascia il predefinito; uno
scritto male (testo, percentuale fuori da 0–100%) è un errore e lascia anch'esso il predefinito. Il
risultato dice sempre con quali parametri è stato fatto il conto (`risultato.parametri`).

### Le formule, riga per riga

```
cantiere            = opere + imprevisti + tecnico e pratiche
acconto applicato   = acconto opere %                                  (riga 36)
                      oppure, con l'acconto in euro: min(1, acconto € / cantiere)
anticipato          = prezzo + imposte + provvigione d'acquisto + notaio
                      + cantiere × acconto applicato + altri costi
oneri finanziari    = anticipato × tasso annuo × mesi / 12             (riga 35)
spese totali        = prezzo + imposte + provvigione d'acquisto + notaio + opere + imprevisti
                      + tecnico e pratiche + altri costi
                      + provvigione di vendita + oneri finanziari      (riga 37)
utile               = vendita − spese totali
ROI                 = utile / spese totali
SERVONO             = anticipato + oneri finanziari                    (riga 39)
ROE sul periodo     = utile / SERVONO
ROE annuo           = (1 + ROE sul periodo) ^ (12 / mesi) − 1
imposta sull'utile  = max(0, utile) × aliquota
utile netto         = utile − imposta sull'utile
ROE annuo netto     = (1 + utile netto / SERVONO) ^ (12 / mesi) − 1
```

In parole:

- l'**acconto opere** dice quanta parte del cantiere (opere, imprevisti, tecnico) si paga prima di
  vendere: il resto si paga con l'incasso. Se è scritto in euro e maggiore di zero vince sulla
  percentuale. Gli altri costi pesano sempre per intero;
- gli **oneri finanziari** sono un interesse semplice su quello che si anticipa, per la durata dello
  scenario. Con tasso zero valgono zero. Una durata vuota o non positiva nei conti vale zero mesi, come
  `N()` nel foglio: gli oneri contano zero, il ROE annuo non si calcola e c'è l'errore sulla durata;
- **SERVONO** (nel risultato `cashOut`) sono i soldi da avere pronti: non c'è la provvigione di vendita
  né la parte di cantiere pagata dopo l'incasso;
- il **ROE annuo** porta a dodici mesi il rendimento sui soldi messi, con l'interesse composto. È
  `null` senza una durata valida; se si perde tutto o di più vale −100%, come nel foglio;
- una perdita non paga imposte: l'utile netto di una perdita è la perdita stessa;
- senza un **prezzo d'acquisto** valido (mancante, negativo, non numerico) lo scenario non si calcola:
  spese, utile e ROI sono `null`, mai conti fatti a prezzo zero. Vendite, offerta max e prezzo limite
  invece sì, perché non dipendono dal prezzo scritto;
- un valore scritto male in una voce di spesa (testo, `NaN`, infinito) toglie i totali dello scenario
  dove compare, con un errore.

Con l'esempio in cima alla pagina, scenario TARGET: cantiere 88.000 + 9.000 + 8.000 = 105.000;
anticipato 148.000 + 13.420 + 4.440 + 2.500 + 105.000 × 80% + 5.000 = 257.360; oneri 257.360 × 3,5% ×
12 / 12 = 9.007,60; spese 294.447,60; utile 354.000 − 294.447,60 = 59.552,40; ROI 20,23%; SERVONO
257.360 + 9.007,60 = 266.367,60; ROE annuo 22,36%.

### Offerta max e prezzo limite

L'**offerta max** è il prezzo d'acquisto a cui il ROI dello scenario **TARGET** vale la soglia
dell'offerta max; il **prezzo limite** è quello a cui vale la soglia del prezzo limite, più bassa: il
prezzo limite è quindi più alto dell'offerta max. Le soglie le cambia solo Luca (negli esempi 22% e 18%).

Si calcolano **in forma chiusa**, come la `LET` del foglio (celle F14 e F15). Chiamando `mm` il costo
del denaro sul periodo (tasso × mesi / 12), le imposte una retta sul prezzo (`aliquota` × prezzo +
`fisse`, vedi `imposteSulPrezzo`) e `pv` la provvigione di vendita:

```
prezzo = ( vendita / (1 + soglia)
           − cantiere × (1 + mm × acconto applicato)
           − altri costi × (1 + mm)
           − vendita × pv
           − (1 + mm) × (fisse + notaio) )
         / ( (1 + mm) × (1 + aliquota + provvigione d'acquisto) )
```

Con la rendita il registro è fisso (prezzo-valore) e sta tra le `fisse`; senza rendita, o con l'IVA,
cresce col prezzo e sta nell'`aliquota`. Rifacendo il conto a quel prezzo il ROI del TARGET vale la
soglia (le prove lo controllano).

Con l'esempio: 354.000 / 1,22 − 105.000 × 1,028 − 5.000 × 1,035 − 7.080 − 1,035 × 2.600 = 167.277,93;
diviso 1,035 × 1,12 = 1,1592 → **144.304,64 €**. Al 18%: 177.114 / 1,1592 → **152.789,86 €**.

- È `null` se la vendita del TARGET manca o è zero, con parametri sbagliati, o con un dato scritto male.
- Può venire **negativo**, come nel foglio: nemmeno gratis si arriva alla soglia. Allora c'è l'avviso
  `soglia_non_raggiungibile`, e tra i numeri salvati del calcolo il prezzo resta vuoto (un prezzo
  negativo non si salva).
- Solo per «Acquisto come società» (registro sul prezzo con un minimo, non è nel foglio): se a quel
  prezzo il registro starebbe sotto il minimo, si rifà il conto con il registro fermo al minimo.

### Esito

Si guarda il ROI del **TARGET**, lo stesso scenario dell'offerta max e del prezzo limite. Le diciture
sono quelle della riga ESITO del foglio (`ETICHETTE_ESITO`):

| Esito | Nel foglio | Quando |
|---|---|---|
| `in_target` | PASSA | ROI del TARGET ≥ soglia dell'offerta max |
| `borderline` | BORDERLINE | ROI del TARGET ≥ soglia del prezzo limite, ma sotto l'offerta max |
| `sotto_target` | SOTTO TARGET | ROI del TARGET sotto la soglia del prezzo limite |
| `incompleto` | (non c'è) | c'è almeno un errore, oppure il ROI del TARGET non si calcola |

Comprare all'offerta max dà quindi PASSA (a meno di un margine di 1e-9, contro il rumore del binario).
Ogni scenario ha anche il suo esito (`scenari.target.esito`, `scenari.migliore.esito`), come le due
colonne del foglio. `esitoDaRoi(roi, soglie)` è la stessa regola, per chi ha solo un ROI.

Gli **obiettivi** di ROI e di ROE annuo sono a parte, e sono indicatori: per ogni scenario `obiettivi`
dice se sono raggiunti; se il TARGET non li raggiunge c'è un avviso, ma l'esito non cambia.

### I tre controlli del foglio

`controlliFoglio` riporta le tre celle di controllo del foglio, con le stesse diciture:

- **Altri costi** (C13): «OK: completo», «PARZIALE: n voci vuote», «PARZIALE: solo forfait» oppure
  «MANCA: dettaglio vuoto». Uno zero scritto conta come compilato;
- **Lavori €/mq** (C14, con la soglia in C15): (opere + imprevisti) del TARGET diviso i mq commerciali.
  Sotto la soglia dei parametri (750 €/mq negli esempi) c'è l'avviso «computo da verificare». Senza mq
  commerciali, o con mq non validi, c'è un avviso che lo dice;
- **Dati obbligatori** (C16): sono otto. Unità finali, mq commerciali, e per il TARGET prezzo
  d'acquisto, spese del notaio, opere, tecnico e pratiche, durata (basta che siano scritti, anche
  zero), più una vendita maggiore di zero. «OK: tutti (8)» oppure «MANCA: n dati», con l'elenco.

Tra gli indicatori c'è anche il prezzo d'acquisto al mq commerciale, per scenario.

### I codici dei controlli

| Codice | Livello | Che cosa |
|---|---|---|
| `parametri_non_validi` | errore | i parametri hanno un problema (il messaggio dice quale) |
| `dati_mancanti` | errore | manca il prezzo, la vendita o una durata |
| `dati_non_validi` | errore | un dato scritto male: prezzo o rendita negativi o non numerici, una voce di spesa o una durata che non è un numero, regime o canale sconosciuto, unità o BEST scritti male, un parametro del calcolo fuori misura |
| `durata_non_positiva` | errore | una durata è zero o negativa |
| `unita_senza_prezzo` | avviso | alcune unità non hanno il prezzo |
| `best_da_controllare` | avviso | un BEST scritto a mano è più basso del TARGET |
| `voci_non_compilate` | avviso | notaio, opere, imprevisti o tecnico vuoti in qualche scenario |
| `altri_costi_non_compilati` | avviso | qualche voce degli altri costi è vuota |
| `importo_negativo` | avviso | un importo è negativo |
| `senza_rendita` | avviso | imposte stimate sul prezzo |
| `mq_commerciali_mancanti` | avviso | non si può controllare il costo dei lavori al mq |
| `mq_commerciali_non_validi` | avviso | mq commerciali zero, negativi o non numerici: come sopra |
| `computo_da_verificare` | avviso | lavori al mq sotto la soglia |
| `soglia_non_raggiungibile` | avviso | nemmeno a prezzo zero il TARGET arriva alla soglia |
| `roi_sotto_obiettivo`, `roe_sotto_obiettivo` | avviso | il TARGET non raggiunge l'obiettivo |

## Preventivo (`calcolaPreventivo`)

Riproduce il foglio «Calcolo ROI preventivo» del template: il conto veloce prima del sopralluogo.

- Un prezzo d'acquisto e una durata, uguali nei due scenari.
- Per TARGET e BEST la vendita totale e sette voci scritte a mano (`VOCI_PREVENTIVO`): opere o
  rinfrescata; bagno, impianti e scaldabagno; imprevisti; pulizia, APE e pratiche; arretrati di
  condominio; compenso del delegato o notaio e formalità; altro.
- Imposte e provvigione d'acquisto come nel Definitivo; provvigione di vendita sulla vendita dello scenario.

```
spese totali        = prezzo + imposte + provvigione d'acquisto + le sette voci + provvigione di vendita
utile               = vendita − spese totali
ROI                 = utile / spese totali
capitale impiegato  = spese totali − provvigione di vendita
ROE annuo           = (1 + utile / capitale impiegato) ^ (12 / mesi) − 1
```

Niente acconto opere, niente oneri finanziari, niente imposta sull'utile, niente offerta max: quelli
sono del Definitivo. L'esito è quello del TARGET, con le stesse soglie. Del calcolo si possono cambiare
le due provvigioni e le due soglie del ROI.

Esempio (è l'«Esempio F» delle prove): prezzo 56.000, imposte 5.140, provvigione 1.680, voci 31.600,
vendita 112.000 con provvigione 2.240 → spese 96.660, utile 15.340, ROI **15,87%** (SOTTO TARGET con le
soglie di esempio), ROE annuo su 8 mesi **25,33%**.

Il motore c'è ed è provato sui fogli; la schermata del preventivo nel gestionale non c'è ancora
(PROGRESSO.md).

## Max veloce da annuncio (`calcolaMaxVeloce`)

Il prezzo massimo stimato in un minuto, dai mq dell'annuncio e dalla zona:

```
V          = mq × uscita €/mq della zona (scenario TARGET)
lavori     = mq × lavori €/mq (si fa con il minimo e con il massimo dell'intervallo)
prezzo max = (V / (1 + ROI max) − lavori × (1 + imprevisti) − pratiche − forfait − V × provv. vendita)
             / (1 + imposte + provv. acquisto)
```

V è l'uscita del **TARGET**, il prezzo di chiusura realistico: le soglie si giudicano sul TARGET, come
nel Calcolo ROI. Il prezzo limite è la stessa formula con il ROI limite. Viene da «ROI = V / costi − 1»
con i costi semplificati: prezzo con imposte e provvigione in percentuale, lavori con gli imprevisti, pratiche,
forfait e provvigione di vendita. Alle aste o con un privato senza agenzia la provvigione d'acquisto è zero.

- L'uscita €/mq si può scrivere a mano; altrimenti si cerca la zona (anche con maiuscole o spazi
  diversi; solo le zone dei parametri: un nome come «constructor» è una zona sconosciuta).
- Le pratiche dell'annuncio, se non indicate, contano zero con un avviso. Pratiche negative o non
  numeriche, e mq o uscita €/mq non validi, sono errori e non danno prezzi: pratiche negative
  alzerebbero il prezzo massimo.
- Se il risultato è negativo il prezzo è `null`: con quei numeri l'immobile non regge.
- Parametri incompleti o scritti male: errore `parametri_non_validi` e nessun prezzo.

## Cessione del preliminare (`calcolaCessionePreliminare`)

Riproduce il secondo foglio dei file, «CESSIONE DEL PRELIMINARE» (D-069). Firmiamo un preliminare
versando la caparra, autorizziamo i lavori e poi cediamo il contratto ai compratori finali: loro pagano
il prezzo ai venditori, a noi resta la differenza.

Si parte dallo **stesso calcolo** dell'acquisto: costi, uscite e parametri sono quelli, e si cambiano
solo lì. In più ci sono le quattro celle gialle della cessione:

- il **prezzo d'acquisto scritto nel preliminare**, per scenario (se manca vale quello dell'acquisto);
- la **caparra** ai venditori. Vuota o zero: la cessione non si calcola (`attiva: false`), come nel
  foglio dove il blocco resta vuoto;
- **notaio e registrazione** del preliminare;
- l'**utile minimo** voluto, che serve al prezzo max del preliminare.

Il conto economico si rifà al prezzo del preliminare (`risultato.conto`: è un Calcolo ROI completo, ed
è quello che vale «se compriamo noi»). Sopra ci sta il blocco della cessione, righe 23-31 del foglio,
per ciascuno scenario:

```
prezzo d'acquisto (ai venditori)      = prezzo del preliminare
prezzo di vendita (ai compratori)     = vendita dello scenario
prezzo della cessione                 = vendita − prezzo d'acquisto
lavori e cantiere                     = opere + imprevisti + tecnico + altri costi
agenzie, notaio e costo del denaro    = agenzia d'acquisto + agenzia di vendita + notaio del preliminare
                                        + (caparra + agenzia d'acquisto + notaio
                                           + cantiere × acconto applicato + altri costi)
                                          × tasso × mesi / 12
UTILE DELLA CESSIONE                  = prezzo della cessione − lavori e cantiere − agenzie, notaio e denaro
cassa alla firma                      = caparra + agenzia d'acquisto + notaio del preliminare
cassa totale con i lavori             = cassa alla firma + lavori e cantiere
```

Le imposte d'acquisto non ci sono: le paga chi compra al rogito. La caparra torna alla cessione, per
questo non è un costo ma sta nella cassa.

Il **prezzo max del preliminare** è il prezzo a cui l'utile della cessione vale l'utile minimo, in forma
chiusa. Con `denaro` = tasso × mesi / 12:

```
prezzo max = ( vendita − notaio − lavori e cantiere − agenzia di vendita
               − denaro × (caparra + notaio + cantiere × acconto applicato + altri costi)
               − utile minimo )
             / ( 1 + provvigione d'acquisto × (1 + denaro) )
```

Senza utile minimo resta vuoto. Se viene negativo c'è l'avviso «nemmeno con un preliminare a prezzo
zero»; se l'utile del TARGET è sotto il minimo c'è l'avviso che il prezzo supera il prezzo max.

**Se la cessione salta e compriamo noi** (righe 34-37 del foglio), dal conto rifatto al prezzo del
preliminare, con il notaio del preliminare come spesa in più:

```
utile se compriamo         = utile del conto − notaio del preliminare
cassa totale se compriamo  = SERVONO del conto + notaio del preliminare
cassa in più da trovare    = cassa totale se compriamo − cassa totale della cessione
ROI se compriamo           = utile se compriamo / (spese totali del conto + notaio del preliminare)
```

Esempio (l'«Esempio D» delle prove, TARGET): preliminare a 155.000, vendita 408.000, caparra 20.000,
notaio 1.800, tasso 3% su 14 mesi, acconto 60%. Cessione 253.000; lavori e cantiere 117.000 + 9.350 =
126.350; agenzie 4.650 + 8.160, notaio 1.800, denaro 106.000 × 3,5% = 3.710, in tutto 18.320; utile
**108.330**; cassa alla firma 26.450, con i lavori 152.800. Se salta: utile 83.692,50, cassa 269.347,50
(116.547,50 in più), ROI 25,81%.

Caparra, notaio e utile minimo vuoti contano zero; scritti male (testo, negativi) sono un errore e la
cessione non si calcola. Una caparra più alta del prezzo del preliminare dà un avviso.

## Aste (`triageAsta`, `analizzaEsitoAsta`, `statisticheEsitiAste`, conti di legge)

**Triage** di un lotto, dall'offerta minima e dal nostro prezzo limite (a ogni asta deserta l'offerta
minima scende del ribasso, predefinito 25%):

- **verde**: l'offerta minima è già entro il prezzo limite;
- **giallo**: rientra con un solo ribasso;
- **grigio**: servono almeno due ribassi (si contano fino a 10, oltre `ribassiNecessari` è `null`);
- **nd**: manca un dato o non è valido (offerta minima negativa, prezzo limite zero o negativo, ribasso
  fuori da 0–100%), con l'errore che lo dice nei `controlli`.

La **cifra di rientro** è il prezzo limite: l'offerta minima a cui il lotto regge. L'**offerta minima
al rientro** (`offertaMinimaAlRientro`) è quella dell'esperimento in cui il lotto rientra: l'offerta
minima di oggi dopo `ribassiNecessari` ribassi, con lo stesso ribasso del triage, al centesimo (quella
di oggi se è già verde; `null` se manca un dato o se non rientra nemmeno con 10 ribassi). Così la
pagina del lotto, la watchlist e l'inserimento rapido non rifanno il conto per conto loro.

**Conti di legge di un esperimento**, con le frazioni che dà chi chiama (dai parametri in vigore: nel
motore non c'è nessun valore di legge scritto, salvo il ribasso predefinito del triage):

- `offertaMinimaDaBase(base, frazione)`: base × frazione (per legge tre quarti, art. 571 c.p.c.), al
  centesimo; frazione tra 0 escluso e 1 compreso;
- `baseDopoRibasso(base, ribasso)`: base × (1 − ribasso) dopo un'asta deserta (fino a un quarto,
  art. 591 c.p.c.), al centesimo; ribasso tra 0 e 1 esclusi;
- `offertaMinimaDopoRibassi(minima, ribasso, n)`: minima × (1 − ribasso)ⁿ, al centesimo, la stessa
  regola del triage; con n = 0 è la minima di oggi, anche senza ribasso;
- `prossimoEsperimento({ rinvio, base, minima, nuovaBase?, nuovaMinima?, frazioneMinima, ribasso })`:
  base e minima dopo la gara. Quello che scrive chi registra l'esito vince sempre; dopo un rinvio
  restano quelle di oggi; dopo una deserta la base scende del ribasso e la minima si rifà dalla
  base con la frazione (senza base scende del ribasso la minima di oggi). Una base scritta a mano
  rifà la minima con la frazione.

Un importo zero, negativo o non numerico, una frazione fuori misura o un numero di ribassi non intero
danno `null`: mai un numero inventato. Le prove sono in `aste.test.ts` («conti di legge di un
esperimento» e «l'offerta minima al rientro»); le usano il server (`src/server/moduli/aste.ts`) e i
moduli nel browser delle Aste.

**Esiti**: per ogni asta conclusa, aggiudicazione sulla base d'asta, € al mq (anche all'offerta minima),
quanto mancava al nostro max (aggiudicazione − nostro max) e se il nostro max avrebbe vinto (solo se
strettamente più alto). Le statistiche danno quante aste, quante deserte (anche in percentuale), la
mediana di aggiudicazione su base delle sole aggiudicate e quante avremmo vinto col nostro max.
Importi zero, negativi o non numerici non si contano (darebbero percentuali ed €/mq senza senso); un
esito che non è un oggetto vale un esito senza dati, e solo `deserta: true` vuol dire deserta. La
`mediana` ignora le voci che non sono numeri finiti.

## Ragoni Renovation

- `vociListino`: call gratuita, advisory preliminare, pacchetto preventivi e computo, project
  management, programma investitori, partner.
- `feeProjectManagement`: la fee è a **scaglioni progressivi marginali** sul budget lavori approvato:
  ogni aliquota vale solo per la parte di budget che cade nel suo scaglione (come l'IRPEF), poi si
  applica il minimo. Con il listino di esempio (9% fino a 120.000, 6% fino a 350.000, 4% oltre, minimo
  8.000): budget 200.000 → 120.000 × 9% + 80.000 × 6% = 10.800 + 4.800 = **15.600**; budget 50.000 →
  4.500, sotto il minimo → **8.000**; budget 450.000 → 10.800 + (350.000 − 120.000) × 6% + 100.000 × 4%
  = 10.800 + 13.800 + 4.000 = **28.600**. La somma degli scaglioni si arrotonda una volta sola al centesimo; il
  `dettaglio` per scaglione divide quei centesimi coi resti maggiori, così somma esatto alla fee.
  Budget mancante, negativo o non numerico, o parametri del project management incompleti: errore nei
  controlli e fee zero.
- `feeNetta`: se il cliente firma, dalla fee si scalano advisory e pacchetto **pagati davvero** (non i
  prezzi del listino di oggi, che può essere cambiato). Mai sotto zero. Un importo pagato negativo o
  non numerico non si scala, con un errore; una fee non valida non dà una fee netta (zero, con errore).
- `tranche`: la fee divisa in tranche; ogni tranche al centesimo, l'ultima prende il resto, così la somma
  è esatta (10.000,01 in 30/40/30 → 3.000 + 4.000 + 3.000,01). Percentuali che non sono numeri tra 0 e
  1, o che superano il 100%, o un importo non valido: nessuna tranche e un errore (mai `NaN`).
- `totaliConIva`: imponibile, IVA e totale al centesimo (`null`, con errore, se l'imponibile non è un
  numero o l'aliquota non è tra 0% e 100%).
- `feeProgrammaInvestitori`: percentuale del prezzo di vendita finale.
- `compensoPartner`: percentuale della nostra fee se la fee arriva entro i mesi dalla segnalazione,
  **giorno corrispondente compreso** (dal 15 marzo, dodici mesi arrivano al 15 marzo dell'anno dopo).
  I mesi dei parametri devono essere un intero maggiore di zero e la percentuale tra 0 e 1: altrimenti
  errore `parametri_non_validi` e compenso zero. Date mancanti o scritte male: errore, compenso zero.

## Ripartizione di un'operazione (`ripartisciOperazione`)

Alla chiusura di **una** operazione (mai un «paniere» tra operazioni), la cassa finale si divide così:

1. **prestiti a rendimento fisso**: capitale + interessi semplici (capitale × tasso × mesi / 12). Se la
   cassa non basta si pagano pro quota tra loro, e un pagamento parziale va **prima agli interessi** e
   poi al capitale (art. 1194 c.c.);
2. **capitale degli altri** (quota dell'utile, soci, per conto dell'investitore): se la cassa non basta,
   pro quota del capitale; c'è una perdita e l'utile è zero;
3. **utile per quota**. Se c'è un solo titolare la quota vale 1 anche se non è scritta; con più titolari
   una quota mancante vale zero (con avviso); quote che non fanno 100% si riportano in proporzione (con
   avviso). Se c'è utile ma nessuno ha una quota, resta «da ripartire» con un errore;
4. **compenso di gestione** per chi investe «per conto»: percentuale sulla sua quota di utile, o importo
   fisso (mai oltre la quota). Va al partecipante indicato o a un beneficiario esterno.

Tutto in centesimi interi: la somma di quanto ricevono tutti (più i beneficiari esterni e l'utile da
ripartire) è esattamente la cassa (lo controlla anche una prova di proprietà con partecipanti e casse a
caso).

Dati scritti male non si correggono da soli e non si applicano in silenzio:

- un compenso di gestione in percentuale deve stare tra 0% e 100% (frazione: 0.2 = 20%), uno fisso non
  può essere negativo: altrimenti è un errore e il compenso **non si applica** (mai tutto l'utile a uno
  con un semplice avviso);
- il tasso di un prestito va da 0% a 100% l'anno e i mesi non possono essere negativi: fuori misura è
  un errore e gli interessi contano zero. I mesi possono essere frazionari e anche più di 600 (chi
  chiama può passare i mesi che danno gli interessi ancora da pagare sul capitale rimasto): il tetto
  dei 600 mesi vale solo per il piano del prestito;
- partecipanti che non sono un elenco, o voci dell'elenco che non sono oggetti, sono un errore: le voci
  rotte non contano, le altre sì.

## Cassa e salvadanai

I soldi in banca sono divisi in **salvadanai**: uno per persona (i suoi soldi non ancora in
un'operazione) e uno per operazione. L'importo di un movimento è sempre positivo, il segno lo dà il tipo:

| Tipo | In banca |
|---|---|
| versamento | + |
| incasso | + |
| restituzione | − |
| spesa | − |
| spostamento | 0 (esce da un salvadanaio ed entra in un altro) |

Un movimento **fuori banca** (contanti, spese di tasca) non tocca la banca: una spesa fuori banca è un
prestito della persona all'operazione, un incasso fuori banca un rientro alla persona.

- `saldiPerSalvadanaio` e `quadratura`: la somma dei saldi deve fare il saldo della banca; se no, manca
  (o avanza) qualche movimento. Un movimento con errori (quelli di `validaMovimento`, o un salvadanaio
  che non è nell'elenco) **non tocca i saldi**: finisce tra gli `scartati`, con il motivo, e la
  quadratura lo dice con un avviso. Saldo della banca mancante o non valido, o un saldo che non è un
  numero: errore e differenza `null`.
- `statoSalvadanaioOperazione`: speso (anche fuori banca), disponibile = saldo − bloccato, budget residuo
  = budget − speso, margine = saldo − budget residuo; se il margine è negativo serve altro capitale.
  Budget o soldi bloccati negativi o non numerici sono un errore.
- `chiHaMessoCosa`: per persona e operazione, versamenti + spostamenti dal suo salvadanaio + spese fuori
  banca − restituzioni − spostamenti verso il suo salvadanaio − incassi fuori banca tenuti da lei. I
  movimenti con errori non contano. L'ordine è per nome senza accenti e senza maiuscole (poi per codice
  dei caratteri), uguale nel browser e sul server: niente `localeCompare`.
- `validaMovimento`: importo maggiore di zero, «verso quale salvadanaio» solo e sempre per gli
  spostamenti, voce e fuori banca solo per spese e incassi, fuori banca con la persona e su un'operazione.
- Elenchi letti male (movimenti o salvadanai che non sono un elenco, voci che non sono oggetti o senza
  `id`): niente eccezioni. Le voci rotte si saltano; un elenco dei salvadanai che non è un elenco vale
  come non passato.

## Investitori

- `pianoPrestito`: le righe di un prestito a rendimento fisso, con interessi alla scadenza o
  trimestrali, semestrali, annuali; il capitale si rende alla scadenza. Interessi = capitale × tasso ×
  mesi / 12. Si arrotondano al centesimo gli interessi **maturati dall'inizio** a ogni scadenza, e ogni
  riga è la differenza tra due di questi: la somma è esattamente l'interesse dell'intera durata e
  nessuna riga va sotto zero, nemmeno con importi piccoli e tante righe. Le date si contano dall'inizio
  (inizio + 3, + 6, … mesi), così un inizio a fine mese non scivola. Il tasso va da 0% a 100% l'anno e i
  mesi sono interi da 1 a 600 (`MESI_MASSIMI_PRESTITO`, 50 anni): oltre è quasi sempre un errore di
  battitura, e il piano non si fa.
- `rendimentoPosizione`: il rendimento atteso con le tre formule (prestito fisso; quota dell'utile o
  socio; per conto dell'investitore, meno il compenso di gestione). Il compenso in percentuale va tra 0%
  e 100%, quello fisso non è negativo; quello trattenuto non va mai sotto zero né oltre l'utile.
  `rendimentoDaImporti` fa lo stesso da quanto si è messo e quanto si è ricevuto: rendimento,
  rendimento annuo composto (come il ROE) e semplice.

## Consuntivo (`calcolaConsuntivo`)

A operazione chiusa, con le spese vere, gli incassi veri, il cash out vero e i mesi effettivi: utile,
ROI, ROE annuo, utile netto e ROE netto con le stesse formule del Calcolo ROI, e lo scostamento dal
previsto (realizzato − previsto) se si passa la previsione.

Un dato mancante e uno scritto male (testo, `NaN`, infinito; spese o incassi negativi) danno tutti e due
un errore, con l'elenco dei campi, e i conti che ne dipendono sono `null`. Se l'imposta sull'utile dei
parametri non è una frazione tra 0 e 1 c'è l'errore `parametri_non_validi`: utile netto e ROE netto
sono `null`, il lordo resta.

## Le prove

Dalla cartella `gestionale`:

```
npx vitest run src/conti      # oppure: npm run prova:conti
npx tsc --noEmit -p .
```

- Ogni file ha le sue prove accanto (`*.test.ts`): casi normali, casi limite (null, zero, negativi,
  testi, `NaN`, infiniti, divisioni per zero, durata zero, parametri e elenchi letti male) e prove di
  proprietà con numeri a caso ma ripetibili (generatore con seme fisso, niente `Math.random`): su 160
  casi a caso del Calcolo ROI, al prezzo dell'offerta max e del prezzo limite il ROI del TARGET vale la
  soglia e un euro più su è sotto; nei piani dei prestiti nessuna riga è negativa; fee a scaglioni,
  tranche e ripartizioni sommano al centesimo; gli arrotondamenti a multipli danno lo stesso risultato
  dei conti in interi fino a dieci miliardi.
- **Prove di accettazione** (`accettazione.test.ts`): il motore deve dare gli stessi numeri dei fogli.
  Ogni file in `prove/` è `{ descrizione, tolleranze, casi: [{ nome, fonte, foglio, ingressi, attesi }] }`.
  Il `foglio` è `definitivo`, `cessione` o `preventivo`. Gli **ingressi** sono le celle gialle del
  foglio, con i nomi del foglio (il regime si scrive «Privato 2ª casa»); gli **attesi** sono le celle
  calcolate: per ogni unità TARGET e BEST, i totali, per scenario tutte le righe del conto (imposte,
  provvigioni, oneri, acconto applicato, spese, utile, SERVONO, ROI, ROE, esito), offerta max, prezzo
  limite, i tre controlli e, per la cessione, il blocco della cessione e «se salta».
- Ogni valore atteso si confronta: **0,005 €** sugli importi e **1e-9** su ROI, ROE e percentuali; i
  testi e i vuoti devono essere uguali. Le tolleranze non si possono allargare. Prima di confrontare si
  controlla la forma del caso: una chiave sconosciuta, un regime scritto male, attesi troppo pochi (meno
  di 40 valori per il definitivo, 55 per la cessione, 15 per il preventivo) o un atteso che il motore
  non conosce fanno fallire la prova, invece di farla passare senza controllare niente.
- `accettazione.esempio.json` ha sette casi **inventati** (cinque del definitivo, di cui uno con la
  cessione, e due del preventivo). Gli attesi non vengono dal motore: li ha calcolati una replica
  indipendente delle formule del foglio, cella per cella. `accettazione.esempio.md` rifà a mano i conti
  di tre casi, uno per foglio.
- `accettazione.locale.json` ha i **casi veri**, con i valori letti dai fogli delle operazioni: resta
  sul computer di chi lo usa ed è escluso da git (`*.locale.json` nel `.gitignore` del gestionale). Se
  c'è, gira con gli altri. Ha anche l'elenco `valoriDaNonPubblicare`: `purezza.test.ts` controlla che
  nessun file della cartella li contenga.
- Se un caso non torna è sbagliato il motore: si corregge il motore, **mai gli attesi**.
- `purezza.test.ts` fa da guardia: il motore importa solo i suoi file; niente Node, browser, `Date`,
  `Math.random`, `Intl` o `localeCompare` (dipendono dall'ambiente); niente `any` né `ts-ignore`;
  `index.ts` esporta ogni file; il file locale resta escluso da git.

## Scelte da confermare

Interpretazioni prese dove il template o il brief lasciano spazio. Ognuna è facile da cambiare. Il
Calcolo ROI, la cessione e il preventivo non sono più qui: seguono i fogli e le prove di accettazione
lo controllano.

1. **Coefficienti catastali 115,5 e 126** (sopra): sono quelli del template. Da validare col commercialista.
2. **Acquisto come società**: il foglio non lo ha. È modellato col registro al 9% sul prezzo, senza
   prezzo-valore, con il minimo di 1.000 €; offerta max e prezzo limite tengono conto del minimo.
3. **Regimi con IVA**: le imposte fisse sono tre da 200 € (registro, ipotecaria, catastale), come nel
   foglio (prezzo × IVA + 600).
4. **Canale asta**: se il calcolo non dice la provvigione d'acquisto, alle aste il predefinito è zero.
5. **Durata vuota**: nei conti vale zero mesi, come nel foglio, ma nel gestionale è anche un errore e
   l'esito è «incompleto»: nel foglio la cella vuota passerebbe in silenzio.
6. **Obiettivi di ROI e di ROE annuo**: sono indicatori, danno un avviso e non cambiano l'esito.
7. **Max veloce**: V è l'uscita del TARGET; le pratiche sono un dato dell'annuncio (vuoto = zero, con
   avviso); il forfait degli altri costi è un parametro; un prezzo negativo diventa `null`.
8. **Ripartizione**: un pagamento parziale di un prestito va prima agli interessi (art. 1194 c.c.); il
   compenso fisso di gestione non supera la quota di utile dell'investitore.
9. **Partner**: i mesi si contano compreso il giorno corrispondente.
10. **Triage aste**: senza prezzo limite il colore è «nd»; oltre 10 ribassi non si conta.
11. **Rendita zero** vale come rendita mancante (imposte stimate sul prezzo).
12. **Vuoto e scritto male**: una voce vuota conta zero con un avviso; un valore scritto male (testo,
    `NaN`, infinito) è un errore e toglie i totali che ne dipendono, invece di contare zero.
13. **Tetti contro gli errori di battitura**: tasso annuo dei prestiti al massimo 100%
    (`TASSO_ANNUO_MASSIMO`), piano del prestito al massimo 600 mesi (`MESI_MASSIMI_PRESTITO`). Oltre è
    un errore, non un conto. Nella ripartizione i mesi non hanno tetto (servono anche mesi
    «equivalenti» agli interessi residui), solo il controllo che gli interessi restino un importo vero.
14. **Compenso di gestione fuori misura** (percentuale fuori da 0–100%, importo negativo): errore e
    compenso non applicato, invece di tagliarlo al massimo.
15. **Esiti d'asta**: solo `deserta: true` vuol dire deserta; importi zero o negativi non si contano.
