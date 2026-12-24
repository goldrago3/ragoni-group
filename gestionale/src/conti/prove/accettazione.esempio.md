# Casi di esempio: i conti fatti a mano

`accettazione.esempio.json` ha sette casi **inventati**: immobili, numeri e parametri di fantasia (le
soglie del 22% e del 18% non sono quelle vere). Gli attesi non vengono dal motore: li ha calcolati una
replica indipendente delle formule dei fogli, cella per cella. Qui sotto tre casi, uno per foglio, sono
rifatti a mano, passo per passo: se una prova fallisce si ricontrolla prima questa pagina, poi il motore.

Le formule sono spiegate in `../LEGGIMI.md`. Gli importi sono al centesimo, le percentuali con due decimali.

| Caso | Foglio | Che cosa mette alla prova |
|---|---|---|
| Esempio A | definitivo | seconda casa senza rendita, acconto opere in percentuale, BEST calcolato |
| Esempio B | definitivo | prima casa con rendita, acconto opere in euro, BEST scritto a mano, lavori sotto soglia |
| Esempio C | definitivo | asta senza agenzia, rendita bassa (scatta il minimo), tasso zero, solo forfait |
| Esempio D | cessione | Impresa IVA 10%, prezzi diversi nei due scenari, cessione con utile minimo |
| Esempio E | definitivo | Impresa IVA 4%, un'unità senza prezzo, dettaglio vuoto, un dato obbligatorio che manca |
| Esempio F | preventivo | seconda casa senza rendita |
| Esempio G | preventivo | asta, prima casa con rendita (scatta il minimo), voci vuote |

## Esempio A · Trilocale diviso in due (foglio «Calcolo ROI definitivo»)

Parametri: provvigione d'acquisto 3%, di vendita 2%, tasso del denaro 3,5%, acconto opere 80%, ROI
dell'offerta max 22%, ROI del prezzo limite 18%, imposta sull'utile 24%, soglia lavori 750 €/mq, BEST
+3% per eccesso ai 2.500 €.

Dati: privato seconda casa, senza rendita; 118 mq commerciali; prezzo 148.000 nei due scenari; notaio
2.500; opere 88.000; imprevisti 9.000 (TARGET) e 6.000 (BEST); tecnico e pratiche 8.000; altri costi
1.200 + 600 + 0 + 400 + 300 + 0 + 1.500 + 1.000 = 5.000 (tutti compilati); durata 12 e 10 mesi; unità A
64 mq a 203.000 e unità B 54 mq a 151.000.

**Vendite**

- TARGET: 203.000 + 151.000 = **354.000**.
- BEST A: 203.000 × 1,03 = 209.090; / 2.500 = 83,636 → per eccesso 84 → **210.000**.
- BEST B: 151.000 × 1,03 = 155.530; / 2.500 = 62,212 → 63 → **157.500**.
- BEST: 210.000 + 157.500 = **367.500**.
- Al mq: 354.000 / 118 = 3.000,00; 367.500 / 118 = 3.114,41.

**Voci uguali nei due scenari**

- Imposte, senza rendita: stima sul prezzo, 148.000 × 9% = 13.320; + 50 + 50 = **13.420**.
- Provvigione d'acquisto: 148.000 × 3% = **4.440**.

**TARGET**

- Cantiere: 88.000 + 9.000 + 8.000 = 105.000; anticipato all'80%: 84.000.
- Anticipato: 148.000 + 13.420 + 4.440 + 2.500 + 84.000 + 5.000 = **257.360**.
- Oneri finanziari: 257.360 × 3,5% × 12 / 12 = **9.007,60**.
- Provvigione di vendita: 354.000 × 2% = **7.080**.
- Spese totali: 148.000 + 13.420 + 4.440 + 2.500 + 88.000 + 9.000 + 8.000 + 5.000 + 7.080 + 9.007,60 = **294.447,60**.
- Utile: 354.000 − 294.447,60 = **59.552,40**.
- ROI: 59.552,40 / 294.447,60 = **20,23%** → tra il 18% e il 22%: **BORDERLINE**.
- SERVONO: 257.360 + 9.007,60 = **266.367,60**.
- ROE sul periodo: 59.552,40 / 266.367,60 = 22,36%; su 12 mesi il ROE annuo è lo stesso, **22,36%**.
- Imposta sull'utile: 59.552,40 × 24% = 14.292,58; utile netto 45.259,82; ROE annuo netto 45.259,82 / 266.367,60 = **16,99%**.

**BEST**

- Cantiere: 88.000 + 6.000 + 8.000 = 102.000; anticipato all'80%: 81.600.
- Anticipato: 148.000 + 13.420 + 4.440 + 2.500 + 81.600 + 5.000 = **254.960**.
- Oneri finanziari: 254.960 × 3,5% × 10 / 12 = **7.436,33**.
- Provvigione di vendita: 367.500 × 2% = **7.350**.
- Spese totali: 148.000 + 13.420 + 4.440 + 2.500 + 88.000 + 6.000 + 8.000 + 5.000 + 7.350 + 7.436,33 = **290.146,33**.
- Utile: 367.500 − 290.146,33 = **77.353,67**; ROI **26,66%** → **PASSA**.
- SERVONO: 254.960 + 7.436,33 = **262.396,33**; ROE sul periodo 29,48%; ROE annuo 1,2948 ^ (12 / 10) − 1 = **36,35%**.

**Offerta max e prezzo limite** (sul TARGET, forma chiusa)

Costo del denaro sul periodo: 3,5% × 12 / 12 = 0,035. Senza rendita le imposte crescono col prezzo:
aliquota 9%, fisse 100.

- Numeratore al 22%: 354.000 / 1,22 = 290.163,93; − cantiere 105.000 × (1 + 0,035 × 0,8) = 107.940;
  − altri costi 5.000 × 1,035 = 5.175; − provvigione di vendita 7.080; − 1,035 × (100 + 2.500) = 2.691
  → **167.277,93**.
- Denominatore: 1,035 × (1 + 0,09 + 0,03) = **1,1592**.
- Offerta max: 167.277,93 / 1,1592 = **144.304,64**.
- Prezzo limite, al 18%: 354.000 / 1,18 = 300.000; − 122.886 = 177.114; / 1,1592 = **152.789,86**.

Il prezzo scritto, 148.000, sta tra i due: infatti l'esito è BORDERLINE.

**Controlli del foglio**: altri costi «OK: completo»; lavori (88.000 + 9.000) / 118 = **822,03 €/mq**,
sopra la soglia di 750; dati obbligatori «OK: tutti (8)».

## Esempio D · Palazzina in tre unità (foglio «CESSIONE DEL PRELIMINARE»)

Parametri: provvigione d'acquisto 3%, di vendita 2%, tasso 3%, acconto opere 60%. Regime Impresa IVA
10%. Caparra 20.000, notaio e registrazione del preliminare 1.800, utile minimo 45.000.

Scenario TARGET: preliminare a 155.000; notaio 3.200; opere 96.000; imprevisti 10.000; tecnico 11.000;
durata 14 mesi; altri costi 1.500 + 2.200 + 0 + 900 + 450 + 1.000 + 1.800 + 1.500 = 9.350; vendita
148.000 + 139.000 + 121.000 = 408.000.

**Il conto al prezzo del preliminare** (è quello che vale se compriamo noi)

- Imposte: 155.000 × 10% + 600 = **16.100**; provvigione d'acquisto 155.000 × 3% = **4.650**.
- Cantiere: 96.000 + 10.000 + 11.000 = 117.000; anticipato al 60%: 70.200.
- Anticipato: 155.000 + 16.100 + 4.650 + 3.200 + 70.200 + 9.350 = **258.500**.
- Oneri finanziari: 258.500 × 3% × 14 / 12 = **9.047,50**; provvigione di vendita 408.000 × 2% = **8.160**.
- Spese totali: 155.000 + 16.100 + 4.650 + 3.200 + 96.000 + 10.000 + 11.000 + 9.350 + 8.160 + 9.047,50 = **322.507,50**.
- Utile 408.000 − 322.507,50 = **85.492,50**; ROI **26,51%**; SERVONO 258.500 + 9.047,50 = **267.547,50**.

**Il blocco della cessione**

- Prezzo della cessione: 408.000 − 155.000 = **253.000**.
- Lavori e cantiere: 117.000 + 9.350 = **126.350**.
- Costo del denaro: (20.000 + 4.650 + 1.800 + 70.200 + 9.350) × 3% × 14 / 12 = 106.000 × 0,035 = 3.710.
- Agenzie, notaio e costo del denaro: 4.650 + 8.160 + 1.800 + 3.710 = **18.320**.
- Utile della cessione: 253.000 − 126.350 − 18.320 = **108.330**.
- Cassa alla firma: 20.000 + 4.650 + 1.800 = **26.450**; con i lavori: 26.450 + 126.350 = **152.800**.
- Prezzo max del preliminare, con utile minimo 45.000: 408.000 − 1.800 − 126.350 − 8.160
  − 0,035 × (20.000 + 1.800 + 70.200 + 9.350) − 45.000 = 223.142,75; diviso 1 + 3% × 1,035 = 1,03105
  → **216.422,82**.

**Se la cessione salta e compriamo noi**

- Utile: 85.492,50 − 1.800 = **83.692,50**.
- Cassa totale: 267.547,50 + 1.800 = **269.347,50**; in più rispetto alla cessione: 269.347,50 − 152.800 = **116.547,50**.
- ROI: 83.692,50 / (322.507,50 + 1.800) = **25,81%**.

Nel BEST il preliminare è a 150.000 e la terza unità ha il BEST scritto a mano (127.500 invece dei
125.000 che darebbe la formula): vendita 152.500 + 145.000 + 127.500 = 425.000, utile della cessione 133.728,50.

## Esempio F · Bilocale (foglio «Calcolo ROI preventivo»)

Parametri: provvigione d'acquisto 3%, di vendita 2%, soglie 22% e 18%. Seconda casa senza rendita,
prezzo 56.000, durata 8 mesi.

**TARGET**, vendita 112.000

- Imposte: 56.000 × 9% + 100 = **5.140**; provvigione d'acquisto 56.000 × 3% = **1.680**.
- Le sette voci: 18.000 + 6.500 + 2.500 + 1.200 + 800 + 2.100 + 500 = 31.600.
- Provvigione di vendita: 112.000 × 2% = **2.240**.
- Spese totali: 56.000 + 5.140 + 1.680 + 31.600 + 2.240 = **96.660**.
- Utile: 112.000 − 96.660 = **15.340**; ROI 15.340 / 96.660 = **15,87%** → sotto il 18%: **SOTTO TARGET**.
- Capitale impiegato: 96.660 − 2.240 = **94.420**; ROE annuo (1 + 15.340 / 94.420) ^ (12 / 8) − 1 = **25,33%**.

**BEST**, vendita 118.000 e imprevisti 1.500

- Le sette voci: 30.600; provvigione di vendita 2.360; spese totali 56.000 + 5.140 + 1.680 + 30.600 + 2.360 = **95.780**.
- Utile **22.220**; ROI **23,20%** → **PASSA**; capitale impiegato 93.420; ROE annuo **37,72%**.

## Gli altri casi, in breve

- **Esempio B**. Prima casa con rendita 620: 620 × 115,5 × 2% = 1.432,20, sopra il minimo; + 100 =
  **1.532,20**. Acconto opere scritto in euro: 30.000 su un cantiere di 52.000 → applicato **57,69%**
  (nel BEST 30.000 / 50.000 = 60%). Tre voci degli altri costi vuote: «PARZIALE: 3 voci vuote». Lavori
  (41.000 + 5.000) / 72 = 638,89 €/mq, sotto la soglia: computo da verificare.
- **Esempio C**. Asta, senza provvigione d'acquisto. Rendita 80: 80 × 126 × 9% = 907,20, sotto il
  minimo → 1.000 + 100 = **1.100**. Tasso zero: oneri zero. Acconto in euro più alto del cantiere:
  applicato 100%. Compilato solo il forfait: «PARZIALE: solo forfait».
- **Esempio E**. Impresa IVA 4%: 61.000 × 4% + 600 = **3.040**. Un'unità senza prezzo non conta nella
  vendita. Notaio del TARGET vuoto: conta zero e «MANCA: 1 dati». Dettaglio degli altri costi vuoto:
  «MANCA: dettaglio vuoto».
- **Esempio G**. Preventivo all'asta, prima casa con rendita 410: 410 × 115,5 × 2% = 947,10, sotto il
  minimo → 1.000 + 100 = **1.100**. Tre voci vuote contano zero. ROI del TARGET 18,07%: **BORDERLINE**.
