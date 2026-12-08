# Motore dei conti

Qui ci sono tutti i conti del gestionale: il **Calcolo ROI** di un immobile (lo stesso del template
Google Sheets), il **max veloce** da annuncio, la **cessione del preliminare**, le **aste**, il listino di
**Ragoni Renovation**, la **ripartizione** tra chi ha messo i soldi, la **cassa** con i salvadanai, i
**prestiti** degli investitori e il **consuntivo**.

È TypeScript puro: niente Next, React, Node o librerie esterne, solo JavaScript standard. Gira identico
nel browser e sul server. Si importa da `@/conti` (il file `index.ts` è l'API pubblica).

```ts
import { calcolaRoi, PARAMETRI_ESEMPIO } from "@/conti";

const risultato = calcolaRoi(
  {
    prezzoAcquisto: 120000,
    regime: "privato_seconda_casa",
    renditaCatastale: 1000,
    durataMesi: { peggiore: 18, target: 12, migliore: 9 },
    notaioOneriAsta: 2500,
    opere: 90000,
    imprevisti: { peggiore: 12000, target: 9000, migliore: 6000 },
    tecnicoPratiche: 8000,
    altriCosti: { condominio: 1200, comuneCatasto: 600, costiMutuo: 0, utenzeVolture: 400,
                  assicurazione: 300, avvocato: 0, stagingRenderPulizie: 1500, altroForfait: 1000 },
    superfici: { commerciali: 120 },
    unitaFinali: [
      { nome: "Unità A", mq: 70, prezzo: 204000 },
      { nome: "Unità B", mq: 50, prezzo: 152000 },
    ],
  },
  PARAMETRI_ESEMPIO, // nel gestionale: i parametri in vigore (Impostazioni > Parametri)
);

risultato.scenari.target.roi; // 0.3414… (34,14%)
risultato.offertaMax;         // 116.397,18 circa: il prezzo a cui il peggiore fa il 22%
risultato.esito;              // "borderline"
risultato.controlli;          // errori e avvisi, in italiano, pronti da mostrare
```

È il caso inventato di `prove/accettazione.esempio.json`, con tutti i conti fatti a mano in
`prove/accettazione.esempio.md`.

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
  piccolo margine prima di tagliare.
- Dove i totali devono tornare esatti (tranche, ripartizioni, saldi, piani dei prestiti) si conta in
  centesimi interi. Per dividere un importo in parti si usa il **metodo dei resti maggiori**: ognuno
  riceve la sua parte per difetto, i centesimi avanzati vanno a chi ha il resto più grande.

### Una voce vuota vale «mancante», non zero

`null` (o un campo assente, un testo, `NaN`) vuol dire **non compilato**. Nei totali conta zero, ma il
calcolo lo dice con un avviso (es. «Altri costi non compilati: Condominio e Avvocato»). Se una spesa
non c'è, si scrive 0. Allo stesso modo un risultato che non si può calcolare è `null`, mai 0: senza
durata non c'è ROE annuo, con spese zero non c'è ROI (come `#DIV/0!` nel foglio).

### I parametri arrivano da fuori, con la data

Nel codice non c'è nessuna aliquota, provvigione o soglia: arrivano sempre come argomento, divise in
gruppi (calcolo, vendite, imposte, max veloce, Renovation). Ogni gruppo ha `validiDal`, perché leggi e
listini cambiano in momenti diversi; `scegliInVigore(storico, data)` prende quello in vigore in una data.

Le percentuali sono frazioni: `0.03` vuol dire 3%. `controllaParametriCalcoloRoi`,
`controllaParametriMaxVeloce` e `controllaParametriRenovation` trovano gli errori tipici (una
percentuale scritta 3 invece di 0.03, il prezzo limite sopra l'offerta max, gli scaglioni che non
crescono, le tranche che non fanno 100%…). Con parametri sbagliati il Calcolo ROI dà esito «incompleto».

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

Tre scenari: **peggiore**, **target** (quello atteso) e **migliore**. Ogni voce si può dare uguale nei tre
(un numero) oppure per scenario (`{ peggiore, target, migliore }`).

### Vendite

Per ogni unità finale si scrive il prezzo atteso: è lo scenario target.

- peggiore = prezzo × coefficiente del peggiore, arrotondato **per difetto** al multiplo;
- migliore (listino) = prezzo × coefficiente del listino, arrotondato **per eccesso** al multiplo;
- la vendita di uno scenario è la somma delle unità con un prezzo (le unità senza prezzo non contano,
  con un avviso).

Con i parametri di esempio (0,93 e 1,03, multipli di 2.500): 204.000 × 0,93 = 189.720 → **187.500**;
204.000 × 1,03 = 210.120 → **212.500**.

### Imposte d'acquisto

Ogni regime è una regola generica nei parametri, così se cambia la legge si cambiano i parametri e non
il codice:

> parte proporzionale = max(minimo, base × aliquota)
> imposte = parte proporzionale + IVA sul prezzo + imposte fisse

dove la base è il **valore catastale** (rendita × coefficiente) oppure il **prezzo**.

| Regime | Base | Aliquota | Minimo | Fisse | IVA |
|---|---|---|---|---|---|
| Da privato, seconda casa | rendita × 126 | 9% | 1.000 € | 50 + 50 € | — |
| Da privato, prima casa | rendita × 115,5 | 2% | 1.000 € | 50 + 50 € | — |
| Da impresa con IVA | prezzo | — | — | 200 + 200 + 200 € | 10% |
| Società | prezzo | 9% | 1.000 € | 50 + 50 € | — |

Esempio, seconda casa con rendita 1.000: 1.000 × 126 = 126.000; × 9% = 11.340; + 50 + 50 = **11.440 €**.

Se il regime vuole il valore catastale ma la rendita manca (o è zero), le imposte si stimano sul prezzo
con la stessa aliquota, e c'è l'avviso «Manca la rendita catastale: imposte stimate al 9,0% sul prezzo.».

**Da validare col commercialista: prima casa 110 o 115,5.** Il template moltiplica la rendita per 110.
Per legge il 110 si applica alla rendita **rivalutata del 5%**, quindi sulla rendita scritta in visura
il coefficiente è 110 × 1,05 = **115,5** (allo stesso modo il 126 della seconda casa è 120 × 1,05). Nei
parametri c'è 115,5; se il commercialista conferma 110, basta cambiare il parametro dal gestionale.

### Le voci di spesa

Nell'ordine del foglio:

1. prezzo d'acquisto (uguale nei tre scenari);
2. imposte (sopra);
3. provvigione d'acquisto = prezzo × percentuale. **Zero alle aste** e quando vende un privato senza agenzia;
4. notaio o oneri d'asta;
5. opere;
6. imprevisti;
7. tecnico e pratiche;
8. altri costi: condominio, comune e catasto, costi del mutuo, utenze e volture, assicurazione,
   avvocato, staging-render-pulizie, altro a forfait (otto voci; una vuota conta zero ma dà l'avviso
   «altri costi non compilati»);
9. provvigione di vendita = vendita dello scenario × percentuale;
10. oneri finanziari (sotto).

Imposte, provvigioni e oneri finanziari si possono **scrivere a mano** per scenario (`sovrascritture`,
es. il conto del notaio): il valore scritto sostituisce il calcolo, con l'avviso «valori manuali».

### Le formule

```
capitale impiegato  = tutte le spese tranne provvigione di vendita e oneri finanziari
oneri finanziari    = tasso annuo × capitale impiegato × mesi / 12
spese totali        = capitale impiegato + provvigione di vendita + oneri finanziari
utile               = vendita − spese totali
ROI                 = utile / spese totali
lavori              = opere + imprevisti
lavori non anticipati = lavori × (1 − acconto %)      oppure  max(0, lavori − acconto fisso)
cash out            = spese totali − provvigione di vendita − lavori non anticipati
ROE annuo           = (1 + utile / cash out) ^ (12 / mesi) − 1
utile netto         = utile − max(0, utile) × imposta sull'utile
ROE netto annuo     = (1 + utile netto / cash out) ^ (12 / mesi) − 1
```

In parole:

- gli **oneri finanziari** sono un interesse semplice sul capitale impiegato per la durata dello
  scenario. Con tasso zero valgono zero; senza durata valgono zero (e c'è l'errore sulla durata);
- il **cash out** è quello che esce prima di vendere: la provvigione di vendita e la parte dei lavori che
  non anticipiamo si pagano col ricavo;
- il **ROE annuo** porta il rendimento sul cash out a un anno con l'interesse composto. È `null` se il
  cash out non è positivo o la durata non è maggiore di zero;
- una perdita non paga imposte: l'utile netto di una perdita è la perdita stessa.

### Offerta max e prezzo limite

L'**offerta max** è il prezzo d'acquisto a cui il ROI dello scenario **peggiore** vale la soglia
dell'offerta max (22% negli esempi); il **prezzo limite** è quello a cui vale la soglia del prezzo
limite (18% negli esempi, più bassa: il prezzo limite è più alto dell'offerta max).

Al variare del prezzo cambiano imposte (con il minimo di 1.000 €), provvigione d'acquisto e oneri
finanziari, quindi non c'è una formula chiusa: si cerca il prezzo **per bisezione**. Si parte da zero, si
raddoppia finché il ROI scende sotto la soglia, poi si dimezza l'intervallo fino a un milionesimo di euro.
Il risultato è il prezzo più alto a cui il ROI è ancora almeno la soglia: rifacendo il conto a quel
prezzo il ROI del peggiore vale la soglia (le prove lo controllano entro 1e-6).

È `null`, con un avviso, se nemmeno a prezzo zero si arriva alla soglia. È `null` anche quando non si può
cercare: parametri sbagliati, nessuna vendita, oppure tasso diverso da zero senza la durata del peggiore
(e senza oneri scritti a mano).

### Esito

Si guarda il ROI del **peggiore**, lo stesso scenario dell'offerta max e del prezzo limite:

| Esito | Quando |
|---|---|
| `in_target` | ROI peggiore ≥ soglia dell'offerta max |
| `borderline` | ROI peggiore ≥ soglia del prezzo limite, ma sotto l'offerta max |
| `sotto_target` | ROI peggiore sotto la soglia del prezzo limite |
| `incompleto` | c'è almeno un errore, oppure il ROI del peggiore non si calcola |

Comprare all'offerta max dà quindi `in_target` (a meno di un margine di 1e-9, contro il rumore del binario).

Gli **obiettivi** di ROI e di ROE annuo sono a parte: per ogni scenario `obiettivi` dice se sono
raggiunti; se lo scenario **target** non li raggiunge c'è un avviso.

### Indicatori e controllo del computo

Con i mq commerciali: prezzo d'acquisto al mq, lavori al mq e vendita al mq per scenario. Se i lavori
(opere + imprevisti) al mq, nello scenario dove sono più bassi, stanno sotto la soglia dei parametri
(750 €/mq negli esempi), c'è l'avviso «computo da verificare». Senza mq commerciali c'è un avviso.

### I codici dei controlli

| Codice | Livello | Che cosa |
|---|---|---|
| `parametri_non_validi` | errore | i parametri hanno un problema (il messaggio dice quale) |
| `dati_mancanti` | errore | manca il prezzo, la vendita o una durata |
| `dati_non_validi` | errore | prezzo negativo, regime o canale sconosciuto, unità con prezzo negativo |
| `durata_non_positiva` | errore | una durata è zero o negativa |
| `unita_senza_prezzo` | avviso | alcune unità non hanno il prezzo atteso |
| `voci_non_compilate` | avviso | notaio, opere, imprevisti o tecnico vuoti in qualche scenario |
| `altri_costi_non_compilati` | avviso | qualche voce degli altri costi è vuota |
| `importo_negativo` | avviso | un importo è negativo |
| `valori_manuali` | avviso | imposte, provvigioni o oneri scritti a mano |
| `senza_rendita` | avviso | imposte stimate sul prezzo |
| `mq_commerciali_mancanti` | avviso | non si può controllare il costo dei lavori al mq |
| `computo_da_verificare` | avviso | lavori al mq sotto la soglia |
| `soglia_non_raggiungibile` | avviso | nemmeno a prezzo zero si arriva alla soglia |
| `roi_sotto_obiettivo`, `roe_sotto_obiettivo` | avviso | il target non raggiunge l'obiettivo |

## Max veloce da annuncio (`calcolaMaxVeloce`)

Il prezzo massimo stimato in un minuto, dai mq dell'annuncio e dalla zona:

```
V          = mq × uscita €/mq della zona (scenario peggiore)
lavori     = mq × lavori €/mq (si fa con il minimo e con il massimo dell'intervallo)
prezzo max = (V / (1 + ROI max) − lavori × (1 + imprevisti) − pratiche − forfait − V × provv. vendita)
             / (1 + imposte + provv. acquisto)
```

Il prezzo limite è la stessa formula con il ROI limite. Viene da «ROI = V / costi − 1» con i costi
semplificati: prezzo con imposte e provvigione in percentuale, lavori con gli imprevisti, pratiche,
forfait e provvigione di vendita. Alle aste o con un privato senza agenzia la provvigione d'acquisto è zero.

- L'uscita €/mq si può scrivere a mano; altrimenti si cerca la zona (anche con maiuscole o spazi diversi).
- Le pratiche dell'annuncio, se non indicate, contano zero con un avviso.
- Se il risultato è negativo il prezzo è `null`: con quei numeri l'immobile non regge.

## Cessione del preliminare (`calcolaCessionePreliminare`)

Firmiamo un preliminare a prezzo P versando la caparra, poi cediamo il contratto a chi subentra. V è
quanto chi subentra accetta di pagare **in tutto**: al venditore va il resto del prezzo (P − caparra), a
noi la differenza.

```
versato al preliminare = caparra + notaio e registrazione + agenzia (importo, o % su P)
incasso alla cessione  = V − (P − caparra)
provvigione            = importo, o % su V
costo del denaro       = importo, oppure tasso × esposizione × mesi / 12
                         (esposizione predefinita: versato + lavori)
utile                  = incasso − versato − lavori − provvigione − costo del denaro
ROI                    = utile / (versato + lavori + provvigione + costo del denaro)
```

Con l'utile minimo si cerca per bisezione il **prezzo massimo del preliminare**: il P più alto a cui
l'utile è ancora almeno quello minimo. Se nemmeno a P = 0 ci si arriva è `null`, con un avviso.

## Aste (`triageAsta`, `analizzaEsitoAsta`, `statisticheEsitiAste`)

**Triage** di un lotto, dall'offerta minima e dal nostro prezzo limite (a ogni asta deserta l'offerta
minima scende del ribasso, predefinito 25%):

- **verde**: l'offerta minima è già entro il prezzo limite;
- **giallo**: rientra con un solo ribasso;
- **grigio**: servono almeno due ribassi (si contano fino a 10, oltre `ribassiNecessari` è `null`);
- **nd**: manca un dato.

La **cifra di rientro** è il prezzo limite: l'offerta minima a cui il lotto regge.

**Esiti**: per ogni asta conclusa, aggiudicazione sulla base d'asta, € al mq (anche all'offerta minima),
quanto mancava al nostro max (aggiudicazione − nostro max) e se il nostro max avrebbe vinto (solo se
strettamente più alto). Le statistiche danno quante aste, quante deserte (anche in percentuale), la
mediana di aggiudicazione su base delle sole aggiudicate e quante avremmo vinto col nostro max.

## Ragoni Renovation

- `vociListino`: call gratuita, advisory preliminare, pacchetto preventivi e computo, project
  management, programma investitori, partner.
- `feeProjectManagement`: la fee è a **scaglioni progressivi marginali** sul budget lavori approvato:
  ogni aliquota vale solo per la parte di budget che cade nel suo scaglione (come l'IRPEF), poi si
  applica il minimo. Con il listino di esempio (9% fino a 120.000, 6% fino a 320.000, 4% oltre, minimo
  8.000): budget 200.000 → 120.000 × 9% + 80.000 × 6% = 10.800 + 4.800 = **15.600**; budget 50.000 →
  4.500, sotto il minimo → **8.000**.
- `feeNetta`: se il cliente firma, dalla fee si scalano advisory e pacchetto **pagati davvero** (non i
  prezzi del listino di oggi, che può essere cambiato). Mai sotto zero.
- `tranche`: la fee divisa in tranche; ogni tranche al centesimo, l'ultima prende il resto, così la somma
  è esatta (10.000,01 in 30/40/30 → 3.000 + 4.000 + 3.000,01).
- `totaliConIva`: imponibile, IVA e totale al centesimo.
- `feeProgrammaInvestitori`: percentuale del prezzo di vendita finale.
- `compensoPartner`: percentuale della nostra fee se la fee arriva entro i mesi dalla segnalazione,
  **giorno corrispondente compreso** (dal 15 marzo, dodici mesi arrivano al 15 marzo dell'anno dopo).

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
ripartire) è esattamente la cassa.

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
  (o avanza) qualche movimento.
- `statoSalvadanaioOperazione`: speso (anche fuori banca), disponibile = saldo − bloccato, budget residuo
  = budget − speso, margine = saldo − budget residuo; se il margine è negativo serve altro capitale.
- `chiHaMessoCosa`: per persona e operazione, versamenti + spostamenti dal suo salvadanaio + spese fuori
  banca − restituzioni − spostamenti verso il suo salvadanaio − incassi fuori banca tenuti da lei.
- `validaMovimento`: importo maggiore di zero, «verso quale salvadanaio» solo e sempre per gli
  spostamenti, voce e fuori banca solo per spese e incassi, fuori banca con la persona e su un'operazione.

## Investitori

- `pianoPrestito`: le righe di un prestito a rendimento fisso, con interessi alla scadenza o
  trimestrali, semestrali, annuali; il capitale si rende alla scadenza. Ogni periodo vale capitale ×
  tasso × mesi / 12 al centesimo; l'ultima riga prende il resto, così la somma è l'interesse dell'intera
  durata. Le date si contano dall'inizio (inizio + 3, + 6, … mesi), così un inizio a fine mese non scivola.
- `rendimentoPosizione`: il rendimento atteso con le tre formule (prestito fisso; quota dell'utile o
  socio; per conto dell'investitore, meno il compenso di gestione). `rendimentoDaImporti` fa lo stesso
  da quanto si è messo e quanto si è ricevuto: rendimento, rendimento annuo composto (come il ROE) e
  semplice.

## Consuntivo (`calcolaConsuntivo`)

A operazione chiusa, con le spese vere, gli incassi veri, il cash out vero e i mesi effettivi: utile,
ROI, ROE annuo, utile netto e ROE netto con le stesse formule del Calcolo ROI, e lo scostamento dal
previsto (realizzato − previsto) se si passa la previsione.

## Le prove

Dalla cartella `gestionale`:

```
npx vitest run src/conti      # oppure: npm run prova:conti
npx tsc --noEmit -p .
```

- Ogni file ha le sue prove accanto (`*.test.ts`): casi normali, casi limite (null, zero, negativi,
  divisioni per zero, durata zero) e prove di proprietà con numeri a caso ma ripetibili (es. il ROI al
  prezzo dell'offerta max vale la soglia entro 1e-6; le tranche e le ripartizioni sommano al centesimo).
- **Prove di accettazione**: ogni file `prove/*.json` è un caso `{ descrizione, parametri, input, attesi }`
  e `accettazione.test.ts` li fa girare tutti. Negli attesi le percentuali sono in punti come nel foglio
  (12.5 vuol dire 12,5%); le tolleranze predefinite sono 1 € e 0,005 punti.
- `accettazione.esempio.json` e `accettazione.esempio-asta.json` sono casi **inventati**, con gli attesi
  calcolati a mano in `accettazione.esempio.md`.
- `accettazione.locale.json` ha i **numeri veri** del Definitivo: resta sul computer di chi lo usa ed è
  escluso da git (`*.locale.json` nel `.gitignore` del gestionale). Se c'è, gira con gli altri. Ha anche
  l'elenco `valoriDaNonPubblicare`: `purezza.test.ts` controlla che nessun file della cartella li contenga.
- Se un caso vero non torna si corregge il motore, **mai gli attesi**.
- `purezza.test.ts` fa da guardia: il motore importa solo i suoi file; niente Node, browser, `Date`,
  `Math.random`, `Intl` o `localeCompare` (dipendono dall'ambiente); niente `any` né `ts-ignore`;
  `index.ts` esporta ogni file; il file locale resta escluso da git.

## Scelte da confermare

Interpretazioni prese dove il template o il brief lasciano spazio. Ognuna è facile da cambiare.

1. **Prima casa: 115,5 invece di 110** (sopra). Da validare col commercialista.
2. **Oneri finanziari**: interesse semplice su tutto il capitale impiegato (prezzo, imposte, provvigione
   d'acquisto, notaio, opere, imprevisti, tecnico, altri costi) per tutta la durata, anche sui lavori
   che non anticipiamo. È la formula del brief, ma il caso vero ha tasso zero e acconto opere al 100%:
   non mette alla prova né gli oneri né i lavori non anticipati. Da riscontrare su un caso con tasso.
3. **Esito** sul ROI del peggiore, coerente con offerta max e prezzo limite; gli avvisi sugli obiettivi
   guardano invece il target (le spunte per scenario ci sono tutte).
4. **Computo da verificare**: si guarda lo scenario con i lavori al mq più bassi.
5. **Cessione del preliminare**: V come prezzo totale pagato da chi subentra; agenzia in % sul prezzo
   del preliminare, provvigione in % su V; esposizione predefinita = versato + lavori; ROI sull'impegno
   (versato + lavori + provvigione + costo del denaro). Modello da confermare.
6. **Max veloce**: le pratiche sono un dato dell'annuncio (vuoto = zero, con avviso); il forfait degli
   altri costi è un parametro; un prezzo negativo diventa `null`.
7. **Ripartizione**: un pagamento parziale di un prestito va prima agli interessi (art. 1194 c.c.); il
   compenso fisso di gestione non supera la quota di utile dell'investitore.
8. **Partner**: i mesi si contano compreso il giorno corrispondente.
9. **Triage aste**: senza prezzo limite il colore è «nd»; oltre 10 ribassi non si conta.
10. **Rendita zero** vale come rendita mancante (imposte stimate sul prezzo).
11. **Impresa con IVA**: modellata con aliquota proporzionale zero, IVA 10% e tre imposte fisse da 200 €.
