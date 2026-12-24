# Guida del gestionale

Come si usa il gestionale, modulo per modulo, con le parole che si leggono sullo schermo.

- **Che cos'è.** Il gestionale tiene insieme immobili, aste, operazioni, cassa, investitori,
  cantieri e documenti di Ragoni Group e Ragoni Renovation. Si apre dal browser, sul computer o sul
  telefono.
- **Chi la usa.** L'amministratore e i soci, cioè chi lavora nel gestionale da dentro.
  Collaboratori, investitori e clienti vedono solo la loro parte: dove serve, la guida dice che
  cosa vedono e che cosa no.
- **Come cresce.** Una sezione per modulo, scritta quando il modulo è finito e provato. Oggi ci
  sono la pagina «Oggi», il Calcolo ROI, lo scadenzario, le operazioni e l'area dell'investitore; le
  sezioni degli altri moduli arrivano alla fine del lavoro.
- **Dove sono le altre cose.** Le scelte e i loro motivi sono in DECISIONI.md. Le cose da fare una
  volta sola (account, migrazioni, revisioni, prove) sono in DA_FARE_LUCA.md.

Tra «» ci sono le parole dello schermo: titoli, bottoni, caselle. La freccia (→) è un passo: un
menu, una pagina, un comando.

## Entrare

L'indirizzo da tenere tra i preferiti è `/founder`, sul dominio del gestionale: non sta in nessun
menu del sito. Porta alla pagina di accesso (email, password e codice della seconda verifica); chi è
già entrato arriva subito alla sua prima pagina.

Sul computer il menu è la barra a sinistra, e in alto c'è la ricerca (tasto `/` oppure Ctrl K). Sul
telefono il menu si apre con «Menu», e in basso restano le voci più usate.

## Oggi

È la prima pagina dell'amministratore e dei soci: si apre entrando, o dal menu «Oggi». In alto il
saluto e la data. La pagina non cambia niente: ogni numero viene dal suo modulo, e per correggerlo
si va lì. Un numero che manca si vede come «—». Collaboratori, investitori e clienti non la vedono.

Il primo pannello è «Da fare oggi», con il numero delle cose: le «Scadute e ancora aperte» (le più
vecchie, con il link allo scadenzario per le altre) e quelle «Per oggi», ognuna con il comando per
aprirla. Se non c'è niente lo dice: «Niente in scadenza oggi».

### I comandi

- «Nuovo immobile»: un annuncio nuovo nella pipeline del mercato libero.
- «Registra»: «Lotto d'asta», «Movimento di cassa», «Quadratura con la banca», «Calcolo ROI».

### I numeri in alto

Quattro numeri, «I numeri di oggi». Scadenze e offerte portano al loro riquadro, più
sotto; la somma dei salvadanai porta alla Cassa, il capitale libero ai Salvadanai.

- «Scadenze entro 7 giorni» (o 30, vedi il riquadro Scadenze): quante scadenze cadono da oggi a
  7 giorni. Se ce ne sono di scadute e ancora aperte, il numero diventa rosso e dice quante. Sotto,
  quanto c'è da pagare.
- «Offerte aperte»: le offerte che aspettano una risposta, quante sul mercato e quante alle aste.
- «Somma dei salvadanai»: quanto deve esserci in banca secondo la cassa. Accanto, com'è andata
  l'ultima quadratura: «quadra», «non quadra» oppure «mai controllata». Sotto, «Banca al <data>»
  con la differenza, se c'è, oppure «Nessun controllo con la banca». La linea mostra l'ultimo anno,
  a fine mese.
- «Capitale libero»: quello nei salvadanai delle persone, non ancora in un'operazione. Sotto,
  quanto è impegnato nelle operazioni.

### I riquadri

**Scadenze.** Vengono dallo scadenzario, che raccoglie le date di tutti i moduli: scadenze scritte
a mano, fatture da incassare e da pagare, il calendario degli investitori (versamenti, rimborsi,
interessi, utili e compensi), termini, gare e visite delle aste, prossime mosse di annunci e lotti,
attività dei cantieri da finire, pagamenti previsti nei cantieri, tranche e prossimi passi di
Ragoni Renovation. In «Scadenze da mostrare» si sceglie «7 giorni» o «30 giorni». In alto le
«Scadute e ancora aperte»: si contano tutte, e si mostrano le 5 più vecchie. Poi le prossime, al
massimo 10; le altre sono nello «Scadenzario». In fondo i totali «Da pagare» e «Da incassare». Un
pagamento senza importo non entra nel totale: lo si dice a parte.

**Offerte aperte.** Gli annunci in «Offerta fatta» e «Trattativa» e i lotti con l'«Offerta
depositata», dalla data più vicina: quella della prossima mossa o, se la mossa non ha data, il
giorno dell'asta; quelli senza data stanno in fondo. Ogni riga dice il prezzo (per le aste
l'«Offerta minima» e la «Base»), la nostra «Offerta max» e la prossima mossa, e porta alla scheda.

**Mercato libero e Aste.** Quanti immobili della pipeline e quanti lotti vivi ci sono per stato
(l'archivio non conta), e quanti lotti sono in watchlist. Ogni stato porta all'elenco filtrato.

**Cassa.** «Somma dei salvadanai» (quanto deve esserci in banca, a oggi), «Saldo della banca»
(all'ultimo controllo) e «Differenza» (banca meno salvadanai, quel giorno) con «Quadra» o «Non
quadra». Un movimento con degli errori resta fuori dai saldi, e l'avviso «Movimenti che non
contano» lo dice. Il comando in fondo porta alla quadratura: «Fai la prima quadratura» oppure
«Nuova quadratura con la banca». Senza salvadanai il riquadro dice «La cassa non è ancora
cominciata», con «Crea il primo salvadanaio».

**Capitale.** «Libero» (nei salvadanai delle persone), «Impegnato» (messo dalle persone nelle
operazioni e non ancora tornato), «Nelle operazioni» (saldi dei salvadanai delle operazioni, ancora
da spendere), «Spese previste» (promesse e non ancora pagate) e, se ci sono, «Fondi generali». Il
grafico mostra il capitale impegnato per operazione; «Chi ha messo cosa» porta al dettaglio per
persona.

**Cantieri attivi.** I cantieri in preparazione, in corso e sospesi. Per ognuno: lo stato, «In
ritardo» se la fine prevista è passata, la barra «Lavori maturati (SAL approvati)» con la tacca del
tempo trascorso, «Scostamento dal computo» e «Margine sul budget» (budget meno spesa prevista). I
numeri sono quelli della scheda del cantiere.

**ROI e ROE delle operazioni.** Le operazioni aperte e quelle chiuse nell'ultimo anno. I previsti
vengono dall'ultimo Calcolo ROI (il definitivo, se c'è, se no il preventivo), scenario target. I
realizzati vengono dal libro cassa, e solo quando ci sono spese e incassi delle vendite: sono
lordi, prima dell'imposta sull'utile, come nel Consuntivo della scheda. Sotto il nome
dell'operazione una riga dice da dove viene il previsto (per esempio «Definitivo v2») e perché
manca il realizzato. Sul computer piccolo la tabella scorre di lato.

**Esiti delle aste.** In «Periodo degli esiti» si sceglie «Tutti» o «Ultimi 12 mesi». Contano solo
le aste aggiudicate e deserte: rinvii e sospensioni no. «Il nostro max avrebbe vinto» conta le
volte in cui il nostro max superava l'aggiudicazione (a parità no), tra le aggiudicate in cui lo
avevamo registrato. Il grafico mostra l'aggiudicazione sul prezzo base delle ultime aste.

### Stime e parametri di esempio

- Ogni numero con imposte stimate porta l'etichetta «Stima, da validare col commercialista».
- Finché nei parametri ci sono valori di esempio, i Calcoli ROI fatti con quei valori non danno
  numeri veri. Il riquadro «ROI e ROE delle operazioni» lo dice con l'avviso «Parametri di
  esempio», e sotto l'operazione si legge, per esempio, «Definitivo v2, con parametri di esempio».
  Con i parametri veri si rifanno i calcoli (DA_FARE_LUCA.md, punto 9, passo 7).

### La quadratura con la banca

Ogni euro del conto sta in un salvadanaio, quindi la somma dei salvadanai deve essere uguale al
saldo della banca. La quadratura lo controlla in un giorno preciso.

1. «Registra» → «Quadratura con la banca» (oppure Cassa → Quadratura).
2. In «Nuovo controllo» scrivi «Data del saldo» e «Saldo della banca», letto nell'home banking. Se
   c'è un estratto conto importato, «Usa questo saldo» li scrive da solo.
3. La differenza si vede subito, prima di registrare. Poi «Registra il controllo».
4. Se la differenza non è zero, di solito manca un movimento o ce n'è uno doppio: cercalo in
   Cassa, sistemalo e fai un controllo nuovo.

Almeno una volta al mese, dopo l'estratto conto. La pagina «Oggi» mostra sempre l'ultimo controllo.

## Il Calcolo ROI

È il foglio «Calcolo ROI» dentro il gestionale: stesse righe, stesse formule, stessi numeri. Si apre
da Conti → «Nuovo calcolo», oppure dalla scheda di un immobile o di un'operazione.

### Come si scrive

- Le **celle gialle** sono quelle dove scrivi tu, come nei fogli. Tutto il resto si calcola da solo,
  mentre scrivi: il risultato sta nella colonna di destra (sul telefono, sotto).
- Due colonne, **Target** e **Best**. Il Target è il prezzo di chiusura realistico; il Best è se va
  meglio delle attese. Il Best lasciato vuoto vale come il Target.
- «Immobile»: l'immobile, il «Regime d'acquisto», il «Canale» (mercato libero o asta) e la «Rendita
  catastale». Senza rendita le imposte sono stimate sul prezzo, e un avviso lo dice.
- «Vendita»: una riga per unità, con i mq e il prezzo. Il Best di ogni unità si calcola da solo; se
  ne scrivi uno tu, vale il tuo.
- «Conto economico»: «Prezzo d'acquisto», «Durata, in mesi», le spese (notaio, opere, imprevisti,
  tecnico e pratiche, il dettaglio degli altri costi) e sotto il risultato: «Spese totali»,
  «Vendita», «Utile», ROI, «Servono (cash out)», «ROE annuo», «Utile netto» ed «Esito».
- «Parametri di questo calcolo»: provvigioni, tasso del denaro, acconto opere, soglie del ROI,
  imposta sull'utile, soglia dei lavori al mq. Una cella vuota prende il valore di Impostazioni, che
  si legge in grigio; quello che scrivi vale solo per questo calcolo.

### Che cosa dice

- «Esito»: **PASSA**, **BORDERLINE** o **SOTTO TARGET**, sul ROI del Target. Se manca un dato
  l'esito non c'è, e l'elenco sotto dice che cosa manca.
- «Offerta max»: il prezzo a cui il Target fa il ROI dell'offerta max. «Prezzo limite»: il prezzo a
  cui fa il ROI del prezzo limite. Sotto ognuno c'è scritta la soglia usata.
- I «Controlli del foglio»: se gli altri costi sono compilati, quanto costano i lavori al mq (sotto
  la soglia il computo va verificato) e se ci sono tutti i dati obbligatori.
- Le righe segnate «stima» sono conti fiscali: «Stima, da validare col commercialista».

### Acquisto e cessione del preliminare

In alto si sceglie che cosa guardare: «Acquisto» oppure «Cessione del preliminare». È lo stesso
calcolo: costi, uscite e parametri si scrivono una volta sola.

Nella cessione ci sono quattro celle in più: il «Prezzo d'acquisto nel preliminare», la «Caparra ai
venditori», «Notaio e registrazione del preliminare» e l'«Utile minimo voluto». Senza caparra il
conto resta vuoto. Il risultato, «Se cediamo il preliminare», dice il prezzo della cessione, l'utile,
la cassa alla firma e la cassa totale con i lavori, il «Prezzo max del preliminare» (compare con
l'utile minimo) e che cosa succede se la cessione salta e compriamo noi: utile, cassa in più da
trovare e ROI.

### Salvare

In fondo: «Salva come» (preventivo o definitivo, con il numero della versione) e «Salva il calcolo».
Una versione salvata non si cambia: se ne salva un'altra, e la storia resta. Salvando, offerta max e
prezzo limite arrivano nella scheda dell'immobile, a meno che lì siano scritti a mano.

Finché in Impostazioni ci sono i valori di esempio, il calcolo lo dice con «Predefiniti di esempio»:
i numeri veri si scrivono in Impostazioni → Parametri (DA_FARE_LUCA.md), oppure nei parametri del
singolo calcolo.

## Lo scadenzario

Menu «Scadenze». È un'agenda: raccoglie le date di tutti i moduli (pagamenti e incassi, fatture,
calendario degli investitori, termini, gare e visite delle aste, prossime mosse, attività dei
cantieri, tranche di Ragoni Renovation) e le mette in fila per settimana, da lunedì a domenica.

- In cima le **scadute e ancora aperte**, poi «Questa settimana», la prossima e le seguenti.
- Ogni riga dice il giorno in parole, che cosa scade, per chi o per quale immobile, l'importo se
  c'è, e porta alla scheda dove si chiude.
- Una scadenza scritta a mano si aggiunge da qui; le altre nascono nei loro moduli e si chiudono lì.

## Le operazioni

Menu «Operazioni». È un tabellone: una colonna per stato, nell'ordine del percorso (dall'offerta
alla vendita). Le colonne senza operazioni restano strette, così il percorso si vede intero.

- Ogni carta è un'operazione: codice, nome, il numero che conta in quella fase (i gate chiusi,
  l'offerta, il prezzo d'acquisto, le unità vendute) e i segnali da guardare (condizioni
  sospensive, ritardi).
- La carta porta alla scheda: i gate, i Calcoli ROI collegati, previsti contro realizzati, cassa,
  cronoprogramma, vendite e ripartizione.
- Sul telefono c'è un gruppo per stato, uno sotto l'altro.

## L'area dell'investitore

È la parte del gestionale per chi ha messo capitale in una nostra operazione. L'investitore entra
con il ruolo «Investitore», legato alla sua scheda in rubrica (l'invito è in DA_FARE_LUCA.md, punto
24). Se prova ad aprire una pagina interna, torna alla sua area. L'area parla italiano o inglese,
come sceglie la persona; la seconda verifica con il codice per ora è facoltativa
(DA_FARE_LUCA.md, punto 21, passo 12).

### Che cosa vede

Il menu dell'area: «Panoramica», «Le mie operazioni», «Movimenti», «Documenti», «Avvisi», «Profilo
e sicurezza». Vede solo le operazioni in cui ha una posizione firmata, e i numeri sono sempre i
suoi: capitale, pagamenti e stime delle sue posizioni.

- **Panoramica.** «In sintesi»: «Capitale investito oggi», «Capitale rientrato», «Interessi e
  utili incassati», «Operazioni». In «Previsto» il «Risultato previsto delle operazioni aperte», in
  due scenari (peggiore e target), con la frase «Non sono una promessa». Poi il «Prossimo incasso
  previsto», il grafico «Versato e rientrato» e l'elenco delle sue operazioni.
- **Le mie operazioni.** Una scheda per operazione: «I numeri» della sua partecipazione, «Lavori»,
  «Dal cantiere», «Foto» («Prima», «Durante», «Dopo»), «Unità», «Documenti» e «I tuoi movimenti in
  questa operazione».
- **Movimenti.** Versamenti e incassi, con i filtri per operazione e per tipo.
- **Documenti.** «Contratti», «Rendiconti», «Ricevute» (con gli estratti conto), «Riepilogo
  annuale» e «Altri documenti». «Scarica» apre il file.
- **Avvisi.** Le novità, con «Segna tutti come letti» e la scelta «Avvisi via email».
- **Profilo e sicurezza.** I dati personali in sola lettura: per correggerli c'è «Scrivici». Il
  codice fiscale compare solo come «Registrato» o «Non registrato», l'IBAN solo con le ultime tre
  cifre («•••• 123»). Poi «Cambia password», «Esci da tutti i dispositivi», la lingua e «Richiedi i
  tuoi dati».

Le stime sono quelle in vigore: all'avvio quelle scritte alla firma, poi quelle di «Aggiorna le
stime». Se una posizione aperta non ne ha, la panoramica lo dice («Senza stima, per ora: …»); per i
prestiti conta allora gli interessi del contratto ancora da pagare.

### Che cosa non vede

- Le operazioni in cui non ha una posizione firmata, e le sue posizioni ancora in bozza.
- Gli altri investitori: nomi, posizioni, documenti. Neanche con l'indirizzo giusto: un documento
  di un altro risponde come uno che non esiste.
- I prezzi attesi interni, le offerte max, i costi, il budget, i Calcoli ROI e le note interne.
- I documenti non segnati per gli investitori, e mai i documenti d'identità.
- Le voci del diario non segnate, e di quelle segnate le foto e le presenze.
- L'avviso della verifica incrociata (più sotto).

### Come si mostra un documento

I documenti per gli investitori si caricano dalla scheda dell'operazione → «Documenti» → «Carica un
documento»: «File», «Titolo», «Tipo», «Data del documento», la casella «Visibile agli investitori
dell'operazione» e, se l'operazione ha investitori, «Di quale investitore è». Poi «Carica».

- Contratti, ricevute ed estratti conto sono di una persona: scegli sempre «Di quale investitore
  è». Se l'operazione ha già investitori e la persona manca, il gestionale rifiuta con «Scegli di
  quale investitore è…».
- Crea la posizione prima di caricare il contratto, anche in bozza. Senza nessuna posizione la
  scelta non compare, e un contratto caricato così lo vedrebbero tutti gli investitori che entrano
  dopo.
- Rendiconti e altri documenti di tutta l'operazione: «Di tutta l'operazione». Li vedono tutti i
  suoi investitori.
- Dopo il caricamento guarda l'etichetta nell'elenco: «Solo per <nome>» oppure «Investitori». Se è
  sbagliata, carica di nuovo il documento giusto e fai togliere il vecchio (DA_FARE_LUCA.md, punto
  24, passo 4).
- I documenti caricati dalla pagina della persona (Soci e investitori → la persona → «Contratti e
  documenti») restano interni.

### Foto

- Si caricano come i documenti, tipo «Foto», con «Visibile agli investitori dell'operazione».
- La data decide dove vanno: la «Data del documento» o, se manca, il giorno del caricamento. Prima
  dell'inizio dei lavori vanno in «Prima», dopo la fine in «Dopo», in mezzo in «Durante». L'inizio
  è quello del primo cantiere dell'operazione (effettivo o, se manca, previsto); la fine c'è solo
  quando tutti i suoi cantieri hanno la fine effettiva. Senza cantiere vanno tutte in «Prima».
- Per una foto vecchia caricata oggi, scrivi il giorno in cui è stata scattata.
- L'area ne mostra al massimo 60 per operazione, dalle più vecchie.
- Le foto del diario del cantiere restano interne.

### Aggiornamenti dal cantiere

- Nel diario di un cantiere legato a un'operazione, chi lavora da dentro vede la casella «Visibile
  agli investitori». Le voci segnate compaiono nell'area, in «Dal cantiere»: giorno e testo, le
  ultime 20. Foto e presenze restano interne.
- Il collaboratore non può segnarla: lo fa un interno.
- La casella compare solo se il cantiere è legato a un'operazione. Le voci scritte prima del legame
  vanno segnate a mano.

### Avanzamento dei lavori

«Lavori» dice quanto è fatto e quanto era previsto a oggi, e la «Prossima tappa». Vengono dalle
attività del cronoprogramma dell'operazione e dei suoi cantieri segnate «Visibile al cliente»: il
completamento di ognuna, pesato sui giorni quando tutte hanno inizio e fine. Il previsto a oggi c'è
solo se tutte le attività hanno le date. Un'attività senza quella casella non entra nel conto.

### Avvisi

Nascono da soli: nessuno li scrive a mano.

- «Pagamento effettuato»: quando segni come fatto un rimborso del capitale, degli interessi o un
  utile per l'investitore, con data e importo (per esempio con «Pagato oggi»). Non per le posizioni
  in bozza.
- «Unità venduta»: quando un'unità dell'operazione passa a venduta, a chi ha una posizione attiva.
- «Nuovo avanzamento lavori»: quando cambia l'avanzamento, a chi ha una posizione attiva; al
  massimo uno al giorno per persona, e il primo solo quando i lavori superano lo 0%.
- I versamenti non avvisano.

Gli avvisi nascono anche prima dell'invito: l'investitore li trova al primo accesso. Nel menu
dell'area, accanto ad «Avvisi», c'è il numero di quelli da leggere. Le email per ora non partono:
l'investitore sceglie quali vorrebbe, e la scelta resta salvata finché non si attiva il servizio di
posta (DA_FARE_LUCA.md, punto 4, passo 5).

### Richieste dei propri dati

- In «Profilo e sicurezza» l'investitore preme «Richiedi i tuoi dati» e legge «Richiesta ricevuta»
  («Prepariamo l'archivio e ti scriviamo quando è pronto.»). Vale una richiesta al giorno: se preme
  di nuovo, la conferma è la stessa e non si registra niente di nuovo.
- Non arriva nessuna email. L'amministratore trova le richieste in Impostazioni → «Registro
  attività» → «Richieste dei propri dati»: compare l'avviso «Richieste dei propri dati: da evadere
  entro 30 giorni», con «Vai a Privacy».
- Entro 30 giorni dalla richiesta: Privacy → «Cerca in rubrica» → la persona → «Esporta i dati
  (JSON)». Consegna il file in modo sicuro, non per email in chiaro.
- Il gestionale non segna le richieste evase, e Privacy › «Ultime richieste» non le elenca: annota
  tu la data della risposta (SICUREZZA.md, C35).

### La verifica incrociata

In Soci e investitori → la persona, il gestionale controlla che il capitale che l'investitore legge
nella panoramica torni con altre due cifre: versato meno rimborsato, e il capitale dei contratti
aperti. Se non torna, compare «Nella sua area i conti non tornano», con le tre cifre. Di solito
manca un movimento: un versamento o un rimborso non segnato come fatto. Oppure, in un'operazione
chiusa, una parte del capitale non è tornata. L'investitore non vede l'avviso: va sistemato prima
che se ne accorga lui.

### Cosa non scrivere nei testi che l'investitore legge

L'investitore legge così come sono:

- le note delle stime («Aggiorna le stime»);
- le voci del diario segnate «Visibile agli investitori»;
- i titoli dei documenti e delle foto visibili agli investitori;
- i titoli delle attività segnate «Visibile al cliente», che diventano la «Prossima tappa»;
- i nomi dell'operazione e delle unità.

Lì non scrivere mai il prezzo atteso interno, l'offerta max, il prezzo limite, costi, margini,
giudizi interni o nomi di altri investitori. Scrivi i fatti: che cosa è stato fatto e che cosa
viene dopo. Nessun controllo automatico ferma un numero di troppo (SICUREZZA.md, C34): vale questa
regola.
