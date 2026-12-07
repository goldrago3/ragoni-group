# Decisioni prese

Le scelte lasciate aperte dal brief, decise qui. Ognuna dice che cosa si è scelto e perché; quelle con **da confermare** dipendono da un fatto che solo Luca, il commercialista o l'avvocato conoscono.

## Sito

1. **«Accedi» sta tra le lingue e «Parla con noi», separato da un filo corto.** Non è una sezione del sito ma un ingresso per chi è già cliente: messo tra «Chi siamo» e «Journal» si confonderebbe con il menu. Il filo lo stacca senza farne un secondo bottone. Al telefono va nell'elenco in fondo al foglio, insieme a Contatti.
2. **La pagina Area riservata è `noindex` e fuori dalla mappa del sito.** Serve a chi ha già un invito; in Google non porta nessuno di utile e attirerebbe tentativi di accesso.
3. **Nessun modulo di registrazione, nessuna richiesta d'accesso.** Il brief lo esclude; «Non hai un accesso? Scrivici» porta a Contatti, dove il modulo esiste già.
4. **Il testo non nomina «investitori» né «investire».** Dice «chi ha già un'operazione con noi»: la pagina è pubblica e non deve suonare come un invito a investire.
5. **`astro.config.mjs` toccato solo per escludere le due pagine dalla mappa del sito.** Non è tra i file riservati all'altra sessione.


## Prototipo dell'area investitori

### Come è fatto

6. **Le pagine sono generate da uno script Node senza dipendenze (`sorgente/genera.mjs`).** Il risultato è HTML e CSS puri in `it/` e `en/`, che si aprono con un doppio clic. Lo script esiste solo per non scrivere a mano 46 pagine con gli stessi numeri: dati in `sorgente/dati.mjs`, testi in `sorgente/testi.mjs`, struttura nel generatore. Ogni cifra della panoramica è calcolata dai movimenti, come dovrà fare il gestionale.
7. **Nessun JavaScript nelle pagine.** I filtri dei movimenti funzionano con bottoni radio e `:has()`; il menu del telefono è un `<details>`, come sul sito. Nel gestionale si potranno rifare con lo stato di React, ma il comportamento è già definito.
8. **Stessi nomi di file nelle due lingue** (`it/movimenti.html`, `en/movimenti.html`): il cambio lingua porta alla stessa schermata. Nel gestionale la lingua è una preferenza del profilo, non un pezzo dell'indirizzo (vedi SPEC).
9. **Caratteri copiati in locale** (Bodoni Moda e Hanken Grotesk, licenza OFL in `caratteri/`), così il prototipo funziona anche senza rete.
10. **Fotografie: le stesse del sito, ridotte**, usate solo come segnaposto per prima, durante e dopo. Nel gestionale arrivano dal cantiere.

### Come si leggono i numeri

11. **Stima e realizzato non stanno mai sullo stesso fondo.** Tutto ciò che è stima sta su fondo carta (#f3f3f1) con l'etichetta «Stima» in un riquadro; tutto ciò che è realizzato sta sul bianco. Si capisce prima di leggere.
12. **Scenario peggiore a sinistra, target a destra, stesso corpo e stesso peso.** Il peggiore viene per primo perché è quello su cui chi ha messo soldi deve ragionare; il target non è più grande né più nero.
13. **Nel prestito a tasso fisso peggiore e target coincidono sugli importi** (gli interessi sono scritti nel contratto) e lo diciamo con una riga: «I due scenari coincidono perché data e importo sono fissati dal contratto». Quello che cambia nello scenario peggiore è la data di rimborso del capitale.
14. **Nelle operazioni chiuse resta la stima fatta all'avvio («Previsto all'avvio»)**, accanto al realizzato, con una frase che dice dove è caduto il risultato. È il modo più onesto per far vedere se le nostre stime tengono.
15. **La panoramica apre con una frase, non con quattro riquadri**: «Oggi hai 75.000 € in due operazioni aperte.» Sotto, un registro a righe (come un estratto conto) con capitale investito oggi, rientrato, interessi e utili incassati, numero di operazioni. Niente «rendimento %» aggregato: mescolerebbe prestiti e quote dell'utile, e su operazioni aperte sarebbe una promessa.
16. **«Prossimo incasso previsto» è il primo incasso atteso per data target**, tra interessi contrattuali e chiusure stimate. Nel prototipo è la seconda rata di interessi di Quartu (30 aprile 2027, 1.400 €).
17. **Il grafico mostra il cumulato di versato e rientrato a scalini**, non una curva: il denaro si muove a date precise. Sotto il grafico c'è la tabella con gli stessi dati, apribile, per i lettori di schermo e per chi vuole i numeri.
18. **Linea del tempo in cinque tappe** (acquisto, lavori, in vendita, venduta, chiusa). Le tappe future mostrano target e peggiore come mese, con l'etichetta «Stima». Al telefono, nella scheda, la linea diventa verticale; nell'elenco delle operazioni restano solo i nomi.
19. **Avanzamento lavori: una barra con il realizzato pieno e una tacca sul previsto a oggi.** Se il realizzato è dietro la tacca, si vede senza colori d'allarme; il motivo è scritto negli aggiornamenti dal cantiere.

### Accesso e sicurezza

20. **La verifica in due passaggi è obbligatoria e si attiva al primo accesso**, in tre passi: password, app di autenticazione, codici di recupero. Senza, l'invito non si completa. Per un'area con IBAN e importi è il minimo.
21. **Password di almeno 12 caratteri, niente regole su simboli e maiuscole** (indicazione NIST 800-63B): più facile da ricordare, più difficile da indovinare.
22. **Dopo 5 tentativi sbagliati l'accesso si blocca per 15 minuti**, e il messaggio lo dice prima che succeda. Il messaggio d'errore non dice se è sbagliata l'email o la password.
23. **«Password dimenticata» risponde sempre «se l'indirizzo è registrato, ti abbiamo scritto»**, per non rivelare chi ha un accesso.
24. **L'IBAN si vede mascherato e non si cambia dall'area riservata**: serve una richiesta firmata e una telefonata di conferma. È il punto in cui un furto d'account diventa un furto di soldi.
25. **«Esci da tutti i dispositivi» chiude anche la sessione in uso** e lo dice sotto il bottone.

### Tono e contenuti

26. **Sempre «le tue operazioni», mai portafoglio o fondo.** Nessun confronto con altri investitori, nessun «investi ancora», nessuna operazione nuova proposta. Lo stato vuoto dice solo che cosa comparirà dopo la firma del primo contratto.
27. **Il riepilogo annuale porta l'etichetta «Bozza, da validare col commercialista»** anche quando l'anno è chiuso, finché il commercialista non lo conferma. **Da confermare** con il commercialista: quali righe servono davvero per la dichiarazione dell'investitore (interessi da prestito e utili da associazione in partecipazione hanno trattamenti diversi).
28. **«Hai un dubbio sui numeri? Scrivici» nel piede di ogni pagina**: nessuna chat, una persona che risponde.

### Area cliente Ragoni Renovation

29. **Stessa cornice dell'area investitori, menu ridotto a due voci** (Il cantiere, Pagamenti e documenti). Apre con la frase sull'avanzamento: «I lavori sono al 40%. A oggi era previsto il 45%.»
30. **I SAL si approvano dall'area cliente**: ogni SAL arriva già controllato con il direttore dei lavori, il cliente lo approva e poi parte il pagamento all'impresa. **Da confermare** con Luca: se l'approvazione nel gestionale vale come approvazione formale o serve anche la firma sul documento.
