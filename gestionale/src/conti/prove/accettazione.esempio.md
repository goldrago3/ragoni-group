# Casi di esempio: i conti fatti a mano

I due casi `accettazione.esempio.json` e `accettazione.esempio-asta.json` sono **inventati**, con i
parametri di esempio. Gli attesi sono calcolati qui sotto a mano, passo per passo, senza usare il
motore: se la prova fallisce si ricontrolla prima questa pagina, poi il motore.

Le percentuali sono scritte con 4 decimali, gli importi al centesimo (con 0,005 si arrotonda all'insù).

## Caso 1 · Trilocale sul mercato libero (`accettazione.esempio.json`)

Parametri: provvigione d'acquisto 3%, di vendita 2%, tasso 3,5%, acconto opere 80%, ROI offerta max 22%,
ROI prezzo limite 18%, imposta sull'utile 24%, vendite 0,93 per difetto a 2.500 e 1,03 per eccesso a 2.500.

Dati: prezzo 120.000; seconda casa con rendita 1.000; mercato libero con agenzia; notaio 2.500;
opere 90.000; imprevisti 12.000 / 9.000 / 6.000; tecnico e pratiche 8.000; altri costi
1.200 + 600 + 0 + 400 + 300 + 0 + 1.500 + 1.000 = 5.000 (tutti compilati); durate 18 / 12 / 9 mesi;
120 mq commerciali; unità A a 204.000 e B a 152.000.

**Vendite**

- Peggiore A: 204.000 × 0,93 = 189.720; 189.720 / 2.500 = 75,888 → per difetto 75 → 75 × 2.500 = **187.500**.
- Peggiore B: 152.000 × 0,93 = 141.360; / 2.500 = 56,544 → 56 → **140.000**.
- Listino A: 204.000 × 1,03 = 210.120; / 2.500 = 84,048 → per eccesso 85 → **212.500**.
- Listino B: 152.000 × 1,03 = 156.560; / 2.500 = 62,624 → 63 → **157.500**.
- Vendita peggiore 187.500 + 140.000 = **327.500**; target 204.000 + 152.000 = **356.000**;
  migliore 212.500 + 157.500 = **370.000**.

**Voci uguali nei tre scenari**

- Imposte: rendita 1.000 × 126 = 126.000; × 9% = 11.340 (sopra il minimo di 1.000); + 50 + 50 = **11.440**.
- Provvigione d'acquisto: 120.000 × 3% = **3.600**.

**Spese senza provvigione di vendita e senza oneri** (la base degli oneri finanziari)

- Peggiore: 120.000 + 11.440 + 3.600 + 2.500 + 90.000 + 12.000 + 8.000 + 5.000 = **252.540**.
- Target: 252.540 − 3.000 (imprevisti 9.000 invece di 12.000) = **249.540**.
- Migliore: 252.540 − 6.000 = **246.540**.

**Oneri finanziari** = 3,5% × base × mesi / 12

- Peggiore: 252.540 × 0,035 = 8.838,90; × 18 / 12 = × 1,5 → **13.258,35**.
- Target: 249.540 × 0,035 = 8.733,90; × 12 / 12 → **8.733,90**.
- Migliore: 246.540 × 0,035 = 8.628,90; × 9 / 12 = × 0,75 → **6.471,675** (6.471,68).

**Provvigione di vendita** = 2% della vendita: 327.500 → **6.550**; 356.000 → **7.120**; 370.000 → **7.400**.

**Spese totali** = base + oneri + provvigione di vendita

- Peggiore: 252.540 + 13.258,35 + 6.550 = **272.348,35**.
- Target: 249.540 + 8.733,90 + 7.120 = **265.393,90**.
- Migliore: 246.540 + 6.471,675 + 7.400 = **260.411,675** (260.411,68).

**Utile** = vendita − spese

- Peggiore: 327.500 − 272.348,35 = **55.151,65**.
- Target: 356.000 − 265.393,90 = **90.606,10**.
- Migliore: 370.000 − 260.411,675 = **109.588,325** (109.588,33).

**ROI** = utile / spese

- Peggiore: 55.151,65 / 272.348,35 = 0,2025040… → **20,2504%**.
- Target: 90.606,10 / 265.393,90 = 0,3414023… → **34,1402%**.
- Migliore: 109.588,325 / 260.411,675 = 0,4208272… → **42,0827%**.

**Cash out** = spese − provvigione di vendita − lavori non anticipati, con lavori = opere + imprevisti
e non anticipati = lavori × (1 − 80%) = lavori × 0,2

- Peggiore: lavori 102.000 → 20.400; 272.348,35 − 6.550 − 20.400 = **245.398,35**.
- Target: lavori 99.000 → 19.800; 265.393,90 − 7.120 − 19.800 = **238.473,90**.
- Migliore: lavori 96.000 → 19.200; 260.411,675 − 7.400 − 19.200 = **233.811,675** (233.811,68).

**ROE annuo** = (1 + utile / cash out)^(12 / mesi) − 1

- Peggiore: 55.151,65 / 245.398,35 = 0,2247434…; 1,2247434^(12/18) = 1,1447133… → **14,4713%**.
- Target: 90.606,10 / 238.473,90 = 0,3799414…; esponente 1 → **37,9941%**.
- Migliore: 109.588,325 / 233.811,675 = 0,4687034…; 1,4687034^(12/9) = 1,6694707… → **66,9471%**.

**Utile netto** = utile − utile × 24% (utile positivo) = utile × 0,76

- Peggiore: 55.151,65 × 0,76 = **41.915,254** (41.915,25).
- Target: 90.606,10 × 0,76 = **68.860,636** (68.860,64).
- Migliore: 109.588,325 × 0,76 = **83.287,127** (83.287,13).

**ROE netto annuo** = (1 + utile netto / cash out)^(12 / mesi) − 1

- Peggiore: 41.915,254 / 245.398,35 = 0,1708050…; 1,1708050^(2/3) = 1,1108524… → **11,0852%**.
- Target: 68.860,636 / 238.473,90 = 0,2887554… → **28,8755%**.
- Migliore: 83.287,127 / 233.811,675 = 0,3562146…; 1,3562146^(4/3) = 1,5011977… → **50,1198%**.

**Offerta max e prezzo limite** (scenario peggiore). Con il prezzo P le spese diventano:
base = P + 3% P + 11.440 + 2.500 + 90.000 + 12.000 + 8.000 + 5.000 = 1,03 P + 128.940;
oneri = base × 0,035 × 1,5 = base × 0,0525; spese = 1,0525 × (1,03 P + 128.940) + 6.550.
ROI = 327.500 / spese − 1, quindi a ROI = s le spese valgono 327.500 / (1 + s).

- Offerta max (s = 22%): spese = 327.500 / 1,22 = 268.442,6230; base = (268.442,6230 − 6.550) / 1,0525 =
  248.829,0954; P = (248.829,0954 − 128.940) / 1,03 = **116.397,18**.
- Prezzo limite (s = 18%): spese = 327.500 / 1,18 = 277.542,3729; base = (277.542,3729 − 6.550) / 1,0525 =
  257.474,9386; P = (257.474,9386 − 128.940) / 1,03 = **124.791,20**.

**Esito**: ROI peggiore 20,25%, tra il 18% e il 22% → **borderline**.

**Controlli**: nessuno. Rendita presente, altri costi tutti compilati, lavori al mq
850 / 825 / 800 €/mq (102.000, 99.000 e 96.000 su 120 mq) sopra la soglia di 750, ROI target 34,14% sopra
l'obiettivo del 22%, ROE target 37,99% sopra l'obiettivo del 35%.

## Caso 2 · Bilocale all'asta comprato da società (`accettazione.esempio-asta.json`)

Parametri di esempio, con l'acconto opere a **importo fisso di 20.000 €**.

Dati: prezzo 48.000; regime società (registro 9% sul prezzo, minimo 1.000, + 50 + 50); asta (niente
provvigione d'acquisto); oneri d'asta 1.500; opere 30.000; imprevisti 3.000 nei tre scenari; tecnico e
pratiche 4.000; altri costi 800 + 200 + 0 + 300 + (assicurazione vuota) + 1.000 + 700 + 0 = 3.000;
durate 12 / 9 / 6 mesi; 55 mq commerciali; una sola unità a 135.000.

**Vendite**: peggiore 135.000 × 0,93 = 125.550; / 2.500 = 50,22 → 50 → **125.000**; target **135.000**;
listino 135.000 × 1,03 = 139.050; / 2.500 = 55,62 → 56 → **140.000**.

**Imposte**: 48.000 × 9% = 4.320 (sopra il minimo); + 50 + 50 = **4.420**. Provvigione d'acquisto **0** (asta).

**Base degli oneri** (uguale nei tre scenari): 48.000 + 4.420 + 0 + 1.500 + 30.000 + 3.000 + 4.000 + 3.000 = **93.920**.

**Oneri finanziari**: 93.920 × 0,035 = 3.287,20 all'anno. Peggiore × 12/12 = **3.287,20**;
target × 9/12 = **2.465,40**; migliore × 6/12 = **1.643,60**.

**Provvigione di vendita** (2%): **2.500**; **2.700**; **2.800**.

**Spese totali**: 93.920 + 3.287,20 + 2.500 = **99.707,20**; 93.920 + 2.465,40 + 2.700 = **99.085,40**;
93.920 + 1.643,60 + 2.800 = **98.363,60**.

**Utile**: 125.000 − 99.707,20 = **25.292,80**; 135.000 − 99.085,40 = **35.914,60**;
140.000 − 98.363,60 = **41.636,40**.

**ROI**: 25.292,80 / 99.707,20 = **25,3671%**; 35.914,60 / 99.085,40 = **36,2461%**;
41.636,40 / 98.363,60 = **42,3291%**.

**Cash out**: lavori 30.000 + 3.000 = 33.000; acconto fisso 20.000 → non anticipati max(0, 33.000 − 20.000) = 13.000.
99.707,20 − 2.500 − 13.000 = **84.207,20**; 99.085,40 − 2.700 − 13.000 = **83.385,40**;
98.363,60 − 2.800 − 13.000 = **82.563,60**.

**ROE annuo**

- Peggiore: 25.292,80 / 84.207,20 = 0,3003639…; esponente 12/12 → **30,0364%**.
- Target: 35.914,60 / 83.385,40 = 0,4307061…; 1,4307061^(12/9) = 1,6121319… → **61,2132%**.
- Migliore: 41.636,40 / 82.563,60 = 0,5042949…; 1,5042949^2 = 2,2629031… → **126,2903%**.

**Utile netto** (× 0,76): **19.222,528** (19.222,53); **27.295,096** (27.295,10); **31.643,664** (31.643,66).

**ROE netto annuo**

- Peggiore: 19.222,528 / 84.207,20 = 0,2282765… → **22,8277%**.
- Target: 27.295,096 / 83.385,40 = 0,3273366…; 1,3273366^(4/3) = 1,4587295… → **45,8730%**.
- Migliore: 31.643,664 / 82.563,60 = 0,3832641…; 1,3832641^2 = 1,9134196… → **91,3420%**.

**Offerta max e prezzo limite**: ora le imposte dipendono dal prezzo (9% di P, sopra il minimo quando
P > 11.111). base = P + 0,09 P + 100 + 1.500 + 30.000 + 3.000 + 4.000 + 3.000 = 1,09 P + 41.600;
oneri = base × 0,035 × 12/12; spese = 1,035 × (1,09 P + 41.600) + 2.500.

- Offerta max (22%): spese = 125.000 / 1,22 = 102.459,0164; base = (102.459,0164 − 2.500) / 1,035 =
  96.578,7598; P = (96.578,7598 − 41.600) / 1,09 = **50.439,23** (9% di P = 4.539,53: sopra il minimo, ok).
- Prezzo limite (18%): spese = 125.000 / 1,18 = 105.932,2034; base = (105.932,2034 − 2.500) / 1,035 =
  99.934,4960; P = (99.934,4960 − 41.600) / 1,09 = **53.517,89**.

**Esito**: ROI peggiore 25,37% ≥ 22% → **in_target**.

**Controlli**: `altri_costi_non_compilati` (assicurazione vuota) e `computo_da_verificare`
(33.000 / 55 mq = 600 €/mq, sotto la soglia di 750). Gli obiettivi sono raggiunti (ROI target 36,25%,
ROE target 61,21%).
