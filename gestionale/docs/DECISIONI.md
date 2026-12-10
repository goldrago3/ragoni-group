# Decisioni

Ogni scelta aperta presa durante il lavoro: la scelta, le alternative considerate, il motivo.
Le decisioni di architettura date nel brief (Next.js in `gestionale/`, stesso progetto Supabase,
Auth solo su invito con MFA, conti in TypeScript puro, server MCP) non si riaprono e non sono qui.

## D-001 · Branch di lavoro

- **Scelta:** tutto il lavoro va sul branch `gestionale-v1`, creato da `main`.
- **Alternative:** il branch di sessione `claude/gracious-tesla-olu8sf` proposto dall'ambiente.
- **Motivo:** è l'istruzione esplicita del brief. `main` non si tocca.

## D-002 · Repository pubblico: parametri economici di esempio

- **Scelta:** il repository è pubblico, quindi nel codice, nei dati dimostrativi, nelle prove e nei documenti
  i parametri economici del brief (provvigioni, soglie di ROI e ROE, soglia lavori, imposta sull'utile,
  listino di Ragoni Renovation, costanti del max veloce) sono sostituiti da **valori di esempio**, segnati
  come tali. I valori veri si inseriscono dal gestionale (Impostazioni → Parametri), con lo storico.
  Il test di accettazione con i numeri veri del Definitivo gira da un file locale che non va nel
  repository (`gestionale/src/conti/prove/accettazione.locale.json`, escluso da `.gitignore`).
- **Alternative:** scrivere i valori veri (vietato dal brief se il repository è pubblico); non avere il
  test di accettazione vero (perderebbe il controllo sul template).
- **Motivo:** il brief lo chiede; la struttura delle formule non è riservata, i numeri sì.
  Le aliquote di legge (registro 9%, prima casa 2%, ipotecaria e catastale fisse, minimo 1.000 €,
  coefficienti catastali) non sono parametri di Ragoni Group: restano, come parametri con data di validità.

## D-003 · Accesso ai dati: SQL diretto con l'identità dell'utente

- **Scelta:** il server del gestionale parla con Postgres via SQL (driver `pg`). Ogni richiesta gira in una
  transazione con `set local role authenticated` e i claims del JWT dell'utente in `request.jwt.claims`:
  le policy RLS valgono esattamente come per le chiamate di Supabase. Le operazioni di sistema (tentativi
  di accesso, contatori, inviti) usano il ruolo `service_role`, solo dal server. In modalità dimostrativa
  e nelle prove lo stesso codice gira su PGlite.
- **Alternative:** `supabase-js` con il token dell'utente (PostgREST); un ORM (Drizzle, Kysely).
- **Motivo:** un solo percorso per produzione, demo e prove, con le stesse policy; query di riepilogo e di
  ricerca senza moltiplicare funzioni RPC; nessuna dipendenza in più. Supabase Auth e Storage restano
  quelli di Supabase (via `@supabase/ssr` e `supabase-js` lato server).

## D-004 · Gli immobili del gestionale si chiamano `beni`

- **Scelta:** la tabella degli immobili seguiti dal gestionale (pipeline, aste, operazioni, cantieri dei
  clienti) si chiama `beni`. La tabella `immobili` della migrazione 0002 resta quella degli annunci del sito.
- **Alternative:** riusare `immobili` (ha campi obbligatori da annuncio: slug, titolo, contratto, sintesi);
  rinominarla (il brief chiede di gestire le tabelle esistenti).
- **Motivo:** sono due cose diverse: un bene che valutiamo o compriamo, un annuncio che pubblichiamo.
  Un'unità in vendita di un'operazione può avere il suo annuncio nella tabella `immobili`.

## D-005 · Un'operazione porta il codice e il nome del suo bene

- **Scelta:** un'operazione nasce da un bene (uno a uno) e ne prende lo stesso codice breve (ML-031,
  AS-010) e lo stesso nome «Comune - Via civico (zona)». I codici nascono da `public.nuovo_codice` e non
  cambiano più, anche se cambia l'indirizzo.
- **Alternative:** un codice nuovo per l'operazione (OP-…); il nome ricalcolato a ogni lettura.
- **Motivo:** nelle conversazioni l'operazione e il suo immobile sono la stessa cosa: «ML-031» deve
  portare allo stesso posto nel gestionale, nei fogli vecchi e nelle chat con Claude.

## D-006 · Le «Note mie» le scrive solo l'amministratore, e lo impone il database

- **Scelta:** le Note mie (`beni_riservati.note_mie`; fino alla migrazione 0030 `beni.note_mie`)
  si aggiornano solo dall'amministratore dal web: lo controlla il trigger
  `proteggi_note_mie`, che rifiuta anche le scritture fatte con un token MCP o da un socio. Le note di
  Claude stanno in `note_ai`, una riga per nota, solo in aggiunta e con la data.
- **Alternative:** un controllo solo nelle pagine; una colonna di testo unica per le note AI.
- **Motivo:** è una regola del brief («nessuno strumento scrive mai le Note mie»): se la impone il
  database, nessuna pagina o strumento futuro può sbagliare.

## D-007 · Dati sensibili cifrati in una tabella a parte, solo per l'amministratore

- **Scelta:** codice fiscale, IBAN e documento d'identità stanno in `contatti_riservati`, cifrati dal
  server con AES-256-GCM prima di arrivare al database (il «contesto» della riga entra nella cifratura).
  Li legge e li scrive solo l'amministratore; ogni lettura in chiaro finisce nel registro.
- **Alternative:** colonne cifrate in `contatti`; cifratura nel database (pgcrypto, con la chiave che
  passa da Postgres).
- **Motivo:** il database non vede mai il testo in chiaro né la chiave; una tabella a parte permette
  una policy semplice (solo amministratore) senza toccare chi deve leggere la rubrica.

## D-008 · Cassa: un conto, tanti salvadanai, e quello che non passa dal conto è un prestito

- **Scelta:** il conto comune è uno solo, diviso in salvadanai (uno per persona, uno per operazione). I
  movimenti hanno un tipo (Versamento, Restituzione, Spesa, Incasso, Spostamento) e un importo sempre
  positivo: l'effetto sul salvadanaio e sulla banca lo calcola il database. Una spesa pagata di tasca o
  in contanti è segnata «fuori dal conto»: non tocca la banca ed è un prestito della persona
  all'operazione. Un impegno non pagato conta come «bloccato».
- **Alternative:** importi con il segno; un conto per operazione.
- **Motivo:** riproduce il foglio di oggi e rende possibile la quadratura: la somma dei saldi deve
  dare il saldo della banca, con differenza zero.

## D-009 · I collaboratori scrivono SAL e diario solo attraverso funzioni

- **Scelta:** presentare, approvare e riaprire un SAL passa da funzioni del database (`presenta_sal`,
  `approva_sal`, `riapri_sal`) che controllano chi chiede e su quale cantiere: l'impresa presenta, il
  direttore dei lavori approva o rimanda. I collaboratori vedono solo i cantieri a cui sono assegnati.
- **Alternative:** policy di aggiornamento sulle righe dei SAL per ruolo.
- **Motivo:** le transizioni di stato con il loro «chi» sono più sicure in una funzione che in una
  policy di aggiornamento colonna per colonna.

## D-010 · L'area riservata legge da funzioni, non dalle tabelle

- **Scelta:** un investitore non legge direttamente operazioni, salvadanai e movimenti: le pagine
  dell'area usano funzioni (`area_mie_operazioni`, `mia_posizione`, `mia_operazione`) che restituiscono
  solo le sue operazioni e solo i campi che lo riguardano. Legge direttamente solo le sue posizioni e i
  loro flussi.
- **Alternative:** policy di lettura per investitore su ogni tabella.
- **Motivo:** è il modo più semplice di dimostrare che un investitore non vede mai i dati di un altro
  (le prove lo controllano funzione per funzione) e che non c'è nessun paniere comune.

## D-011 · L'esito di un calcolo si giudica sullo scenario peggiore

- **Scelta:** in target, borderline e sotto target si decidono sul ROI del **peggiore**, lo stesso
  scenario dell'offerta max e del prezzo limite. Gli obiettivi di ROI e ROE sono a parte, per scenario.
  L'esito «incompleto» (dati o parametri mancanti) non si salva: la colonna resta vuota.
- **Alternative:** l'esito sul target.
- **Motivo:** comprare all'offerta max deve dare «in target»; giudicare sul target darebbe esiti
  diversi dall'offerta max calcolata sugli stessi numeri.

## D-012 · Prima casa: coefficiente 115,5 al posto di 110 (da validare)

- **Scelta:** l'imposta di registro della prima casa si calcola su rendita × 115,5, non × 110 come nel
  template. È un parametro: si cambia dal gestionale.
- **Alternative:** 110 come nel template.
- **Motivo:** per legge il 110 si applica alla rendita rivalutata del 5% (110 × 1,05 = 115,5), come il
  126 della seconda casa è 120 × 1,05. Da validare col commercialista (DA_FARE_LUCA.md).

## D-013 · Oneri finanziari e cash out

- **Scelta:** gli oneri finanziari sono un interesse semplice sul capitale impiegato (tutte le spese
  tranne provvigione di vendita e oneri) per la durata dello scenario; il cash out toglie anche la
  parte dei lavori non anticipata (acconto opere sotto il 100%). Offerta max e prezzo limite si cercano
  per bisezione, al milionesimo di euro.
- **Alternative:** interesse composto; formula chiusa per l'offerta max.
- **Motivo:** con il tasso a zero (il caso di oggi) dà gli stessi numeri del template e del test di
  accettazione; imposte con il minimo di 1.000 € e provvigioni rendono impossibile una formula chiusa.

## D-014 · Parametri: di esempio quelli di Ragoni Group, di legge le imposte

- **Scelta:** nella migrazione 0011 provvigioni, soglie, obiettivi, listino e costanti del max veloce
  sono segnati `esempio = true` (il gestionale mostra un avviso finché ne resta in vigore uno); le
  imposte d'acquisto e le regole delle aste sono quelle di legge (`esempio = false`), comunque con
  l'etichetta «stima, da validare col commercialista».
- **Alternative:** tutto di esempio; tutto vero.
- **Motivo:** il repository è pubblico (D-002), ma le aliquote di legge non sono un segreto e
  servono subito per conti realistici.

## D-015 · Cookie HttpOnly, Secure fuori dallo sviluppo locale

- **Scelta:** la sessione vive in cookie HttpOnly, SameSite=Lax, scritti solo dal server; l'attributo
  Secure c'è in produzione (`NODE_ENV=production`, quindi anche su Vercel) e manca solo in sviluppo
  locale, compresa la modalità dimostrativa.
- **Alternative:** Secure sempre (in locale senza HTTPS i cookie non arriverebbero).
- **Motivo:** in produzione il gestionale è solo HTTPS (HSTS); in locale serve poter provare senza
  certificati.

## D-016 · Le credenziali della modalità dimostrativa stanno nel repository

- **Scelta:** la modalità dimostrativa ha una sola password, scritta nel codice e mostrata nella
  pagina di accesso insieme al codice a tempo del momento; i segreti TOTP si ricavano dal nome della
  persona finta.
- **Alternative:** password generate a ogni avvio.
- **Motivo:** non sono segreti: la modalità dimostrativa non può girare in produzione (il build si
  ferma, `ambiente.ts` e `proxy.ts` la spengono) e le prove nel browser devono poter entrare con la
  seconda verifica.

## D-017 · Blocco dopo 5 tentativi falliti in 15 minuti

- **Scelta:** 5 tentativi falliti in 15 minuti per la stessa email bloccano l'accesso (password e
  codice a tempo contano separatamente), più un limite per indirizzo IP su tutti i tentativi. Email e IP
  si salvano solo come impronte HMAC. Il messaggio d'errore è uno solo. Anche il cambio di password da
  dentro chiede quella attuale e conta i tentativi falliti.
- **Alternative:** captcha; blocco esponenziale.
- **Motivo:** ASVS livello 2 (V2.2) senza servizi esterni; il blocco per IP ferma chi prova tante
  email, quello per email chi prova tante password.

## D-018 · Un token MCP vale come una sessione con la seconda verifica

- **Scelta:** un token personale si crea solo da una sessione con la seconda verifica (aal2) e, quando
  Claude lo usa, il database vede la stessa persona con `aal2` e `canale = mcp`. Nel database c'è solo
  l'impronta SHA-256; il token si mostra una volta. L'ultimo uso si aggiorna al massimo una volta l'ora.
- **Alternative:** token con permessi ridotti per natura; ultimo uso a ogni richiesta.
- **Motivo:** il brief chiede «gli stessi permessi dei ruoli»; il registro distingue comunque web e
  MCP. Aggiornare l'ultimo uso a ogni chiamata riempirebbe il registro di righe inutili.

## D-019 · Server MCP senza sessione, con risposte JSON

- **Scelta:** un server MCP nuovo per ogni richiesta (Streamable HTTP senza id di sessione, risposte
  JSON), su `/api/mcp`. Un token di sola lettura non vede proprio gli strumenti che scrivono.
- **Alternative:** sessioni con stato; eventi SSE.
- **Motivo:** sulle funzioni di Vercel lo stato tra richieste non è garantito; senza sessione ogni
  chiamata si autentica da sola.

## D-020 · Link normalizzati per i doppioni

- **Scelta:** il link di un annuncio o di una procedura si ripulisce prima di salvarlo e confrontarlo:
  via parametri di tracciamento, frammento, «www.» e barra finale; host in minuscolo; sempre https.
  I doppioni si cercano per link normalizzato e per nome composto (Comune - Via civico).
- **Alternative:** confronto del link così com'è.
- **Motivo:** lo stesso annuncio arriva con link diversi (da app, da email, da condivisione).

## D-021 · Ricerca a parole in qualsiasi ordine, con le parole accorciate

- **Scelta:** la ricerca globale normalizza il testo (minuscole, niente accenti), ignora le parole
  vuote (via, di, del…) e accorcia le parole lunghe togliendo la vocale finale: «quarto» trova Quartu,
  «giardini» trova giardino. Gira su una vista con i permessi di chi cerca. Un codice breve esatto
  (ML-031) porta direttamente alla sua scheda.
- **Alternative:** ricerca full-text di Postgres in italiano; un motore esterno.
- **Motivo:** il dizionario italiano di Postgres non conosce i nomi dei comuni sardi; questa regola
  semplice copre i casi del brief e gira uguale su PGlite.

## D-022 · Indirizzi delle pagine in italiano, una scheda per cosa

- **Scelta:** `/immobili/[id]`, `/operazioni/[id]`, `/cantieri/[id]`, `/rubrica/[id]`,
  `/documenti/[id]`, `/fatture/[id]`; le sezioni sono `/mercato`, `/aste`, `/conti`, `/cassa`,
  `/investitori`, `/renovation`, `/scadenze`, `/importa`, `/sito`, `/impostazioni`; l'area riservata
  sta sotto `/area`. Filtri, ordinamento e pagine stanno nell'indirizzo.
- **Alternative:** indirizzi in inglese; filtri nello stato della pagina.
- **Motivo:** un indirizzo si legge e si manda a un socio così com'è, e riapre la stessa vista.

## D-023 · Caricamento dei file: fino a 4 MB dal server, oltre con un link firmato

- **Scelta:** fino a 4 MB il file passa dal server (controllo del tipo dal contenuto, impronta,
  scheda e file insieme). Oltre, fino a 50 MB, il browser lo carica direttamente nel bucket privato con
  un link firmato; poi il server lo rilegge, lo controlla allo stesso modo e solo allora scrive la
  scheda (se il controllo non passa, il file si toglie). Ogni apertura passa dal server, che controlla
  i permessi, firma un link di pochi minuti e scrive l'evento nel registro.
- **Alternative:** tutto dal server; tutto dal browser.
- **Motivo:** le funzioni di Vercel non accettano richieste oltre circa 4,5 MB; le foto di cantiere e
  i PDF delle perizie sono più grandi.

## D-024 · I link degli inviti e del recupero si usano solo con un pulsante

- **Scelta:** aprire il link dell'email mostra una pagina con un pulsante; il token si consuma solo
  premendolo (richiesta POST). Dopo il link di recupero, chi ha la seconda verifica deve dare il codice
  prima di scegliere la password nuova.
- **Alternative:** consumare il token all'apertura del link.
- **Motivo:** i filtri antispam e le anteprime delle email aprono i link da soli e brucerebbero il
  token; il codice impedisce che chi legge la casella di posta prenda l'account.

## D-025 · La seconda verifica persa si azzera dall'amministratore

- **Scelta:** chi perde il telefono chiede all'amministratore, che da Impostazioni → Utenti azzera la
  seconda verifica della persona (tutte le sue sessioni si chiudono, evento `mfa_azzerata` nel
  registro, migrazione 0012). Al primo accesso la persona la riattiva.
- **Alternative:** codici di recupero monouso.
- **Motivo:** con poche persone interne è più sicuro e più semplice di codici che finiscono in un
  cassetto; Supabase non offre codici di recupero per il TOTP.

## D-026 · Uscire è un POST; il cambio di lingua controlla la provenienza

- **Scelta:** `/esci` accetta solo POST (dal pulsante). Il cambio di lingua dell'area (`/area/lingua`)
  è un link GET, ma scrive la preferenza solo se la richiesta viene dal gestionale stesso
  (`Sec-Fetch-Site`) e la destinazione resta dentro `/area`.
- **Alternative:** tutto GET; un modulo POST anche per la lingua.
- **Motivo:** un'immagine su un altro sito non deve poter far uscire nessuno né cambiare le sue
  preferenze; per la lingua un link semplice funziona meglio sul telefono.

## D-027 · Dopo l'accesso si torna alla pagina chiesta

- **Scelta:** `src/proxy.ts` passa al server il percorso chiesto (`x-percorso`); se manca la sessione si
  va all'accesso con `?da=` e, dopo password e codice, si torna lì. Si accettano solo percorsi interni
  (inizio con una sola «/»).
- **Alternative:** sempre al cruscotto.
- **Motivo:** un link mandato da un socio deve aprire quella pagina anche se la sessione è scaduta;
  il controllo sul percorso evita i redirect verso altri siti.

## D-028 · Pezzi condivisi dei moduli

- **Scelta:** i moduli usano gli stessi pezzi: campi Zod che leggono importi e percentuali all'italiana
  (`src/lib/moduli.ts`), un solo modo di scrivere le azioni (`src/server/moduli/azioni.ts`: utente,
  schema, scrittura con l'identità, messaggio uniforme), e tre sezioni comuni delle schede (documenti,
  storico delle modifiche dal registro, note AI in sola lettura).
- **Alternative:** ogni modulo per conto suo.
- **Motivo:** sicurezza e messaggi uguali ovunque; i moduli sono stati costruiti in parallelo e
  rivisti con le stesse regole.

## D-029 · Le prove usano il database vero, in memoria

- **Scelta:** le prove di permessi e moduli girano su PGlite con tutte le migrazioni vere e una piccola
  emulazione di Supabase (ruoli, `auth.uid()`, claims). Le funzioni dei moduli si provano così come le
  chiama il server, con persone di prova per ogni ruolo.
- **Alternative:** prove con un Postgres in Docker; finti oggetti del database.
- **Motivo:** niente Docker in questo ambiente; le policy RLS si provano solo sul database vero.

## D-030 · Area riservata: specifica del ramo area-riservata, design dopo

- **Scelta:** l'area di investitori e clienti segue già ora la specifica funzionale scritta sul ramo
  `area-riservata` (`design/area-investitori/SPEC.md` e `testi.json`): rotte, ordine delle sezioni, da dove
  arriva ogni numero, testi parola per parola, stati e regole (stima e realizzato separati, sempre
  peggiore e target, nessun rendimento aggregato). Le rotte stanno sotto `/area` (`/area/operazioni`,
  `/area/movimenti`, `/area/avvisi`, `/area/profilo`, `/area/cantiere`…), perché `/operazioni` e
  `/documenti` sono pagine interne. Il design visivo (foglio di stile, caratteri, fotografie) si
  integra quando sul ramo `area-riservata` il PROGRESSO segna chiusa la parte 5, come chiesto da Luca;
  fino ad allora le schermate usano i componenti del gestionale.
- **Alternative:** costruire l'area con un disegno proprio e rifarla dopo; aspettare la parte 5.
- **Motivo:** la specifica funzionale è chiusa e stabile; seguirla da subito rende l'integrazione del
  design un lavoro di aspetto, non di contenuto.

## D-031 · «/accedi» e un solo indirizzo dell'area nel sito

- **Scelta:** nel sito `AREA_RISERVATA_URL` è scritta identica al ramo `area-riservata` (stesso punto
  di `config.ts`, stesso commento, `https://app.ragonigroup.com/accedi`); il gestionale risponde a
  `/accedi` rimandando a `/accesso` con gli stessi parametri. Il link «Area riservata» del piede usa la
  stessa costante.
- **Alternative:** tenere `/accesso` nel sito e risolvere il conflitto alla fusione.
- **Motivo:** quando i due rami entrano in `main` la riga è uguale e git non segnala conflitti; e
  qualunque dei due indirizzi resti, porta all'accesso.

## D-032 · Build ermetico del gestionale

- **Scelta:** `turbopack.root` e `outputFileTracingRoot` puntano alla cartella `gestionale`; gli schemi
  XSD di FatturaPA sono inclusi a mano nel pacchetto delle pagine `/fatture`, perché si leggono da disco.
- **Alternative:** lasciare che Next scelga la radice (trova il `package-lock.json` del sito un livello
  sopra e prende il repository intero).
- **Motivo:** su Vercel il progetto ha radice `gestionale`; un build che non guarda fuori dalla sua
  cartella è prevedibile, e senza gli schemi la validazione passerebbe in silenzio al controllo di
  riserva.

## D-033 · Stime della posizione e avvisi

- **Scelta:** le stime che l'investitore vede (interessi da ricevere, utile, rimborso, rientro,
  chiusura, durata) stanno in una tabella del modulo investitori, sempre con due valori (peggiore e
  target), con la stima all'avvio congelata alla firma e lo storico degli aggiornamenti. Gli avvisi
  dell'area (lavori, unità venduta, pagamento) nascono da trigger sugli eventi del database.
- **Alternative:** stime come campi della posizione; avvisi scritti a mano.
- **Motivo:** la specifica dell'area vuole stime a due scenari e cifre che tornano con i movimenti
  registrati; due investitori nella stessa operazione possono avere formule e stime diverse.

## D-034 · Prima tutti i moduli in piedi, poi revisioni e correzioni

- **Scelta:** i moduli si costruiscono in tre gruppi in parallelo, per valore (conti, mercato,
  operazioni, cassa…); un modulo che dipende da un altro parte dopo (area dopo investitori, area del
  cliente dopo cantieri). Le revisioni indipendenti partono quando tutti i moduli del gruppo sono
  costruiti; ogni modulo si chiude solo dopo revisione e correzione.
- **Alternative:** costruire, rivedere e correggere un modulo alla volta.
- **Motivo:** è l'ordine del brief («prima tutti i moduli in piedi e funzionanti, poi la
  profondità») e, con i limiti di utilizzo, mette per primi i moduli che servono ogni giorno.

## D-035 · Moduli a coppie, con una guida di sviluppo al posto dei sorgenti

- **Scelta:** i moduli si costruiscono due alla volta (costruzione, revisione indipendente,
  correzione), nell'ordine conti e mercato; aste e investitori; impostazioni e cantieri; operazioni
  e cassa; rubrica e sopralluogo; area investitori e cruscotto; Renovation e documenti; area del
  cliente e importazione; sito. Aste, investitori, impostazioni e cantieri vengono prima perché le
  vecchie run li avevano lasciati a metà: finiti quelli, l'albero torna a compilare e la CI riparte. Ogni coppia si integra (tipi, prove, lint, build, commit) prima della
  successiva. Gli agenti leggono `docs/SVILUPPO.md` e le sezioni che servono di
  `docs/MODELLO_DATI.md` invece di circa 350 KB di sorgenti, e lavorano in poche chiamate. Sostituisce
  i tre gruppi in parallelo di D-034; resta l'ordine «prima tutti i moduli in piedi, poi la
  profondità».
- **Alternative:** tre gruppi da 4-6 agenti in parallelo (D-034); un modulo alla volta.
- **Motivo:** il limite di utilizzo si azzera ogni 5 ore ed è condiviso con le altre sessioni. Con
  otto agenti insieme la finestra finiva in 20 minuti e il limite fermava tutti a metà: ogni agente
  interrotto perdeva il contesto e il successivo rileggeva tutto. Con due agenti alla volta se ne
  interrompono meno, e la guida dimezza il costo di ogni chiamata.

## D-036 · Calcolo ROI: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Il modulo si invia da onSubmit dentro startTransition, con tutti i campi controllati.**
  *Alternativa:* Invio semplice all'azione, con i valori rimessi nei campi dallo StatoAzione.
  *Motivo:* Con React 19 un modulo si azzera dopo l'azione: così dopo un errore resta tutto com'era,
  e lo stato dei campi serve anche all'anteprima dal vivo.
- **Nel risultato, i numeri chiave sono le colonne salvate; la tabella voci × scenari è rifatta con
  dati e parametri salvati, con un avviso se non tornano.** *Alternativa:* Mostrare il JSON del
  risultato salvato così com'è. *Motivo:* Il JSON scritto dallo strumento MCP o dalle aste può avere
  altre forme. Il motore è puro: con gli stessi parametri dà lo stesso conto, e una differenza vuol
  dire motore cambiato o dati scritti a mano.
- **L'elenco mostra di norma solo l'ultima versione di ogni calcolo; tutte le versioni quando si
  filtra un immobile, oppure a scelta.** *Alternativa:* Mostrare sempre tutte le versioni. *Motivo:*
  L'ultima è quella che conta per l'immobile, e l'elenco resta corto.
- **Una versione si può eliminare, con conferma. L'immobile torna ai numeri dei calcoli rimasti; i
  valori scritti a mano restano.** *Alternativa:* Nessuna eliminazione. *Motivo:* I salvataggi
  sbagliati capitano. La tabella calcoli dà il permesso di cancellare agli interni ma non di
  riscrivere: un calcolo salvato non cambia mai.
- **Il max veloce si salva sempre come riga «veloce», anche quando non cambia l'immobile (fonte
  calcolo o manuale), e il messaggio lo dice.** *Alternativa:* Rifiutare il salvataggio. *Motivo:*
  Come lo strumento MCP: la storia resta, e la regola sulla fonte protegge i numeri più affidabili.
- **Sul telefono si vede uno scenario alla volta. Nel risultato si sceglie con Schede nell'indirizzo
  (?scenario=, funziona senza JavaScript), nell'anteprima con pulsanti a interruttore.**
  *Alternativa:* Una tabella a tre colonne che scorre di lato. *Motivo:* Tre colonne di importi non
  stanno in 390 px; la vista scelta si può anche mandare a un socio.
- **Riuso RiepilogoErrori, idCampo e NomeImmobile del modulo mercato.** *Alternativa:* Copiarli nel
  modulo conti. *Motivo:* Un solo comportamento per gli errori e per i nomi degli immobili.
  Spostarli nelle parti comuni è tra le richieste.
- **Nello schema, i controlli tra più campi girano anche quando un altro campo è sbagliato (opzione
  when di Zod 4).** *Alternativa:* superRefine normale, che si ferma al primo errore di campo.
  *Motivo:* Il riepilogo mostra tutti gli errori in una volta: per il max veloce, immobile, mq e
  zona insieme.
- **Un calcolo nuovo parte dai soli dati dell'immobile. Se esiste già un Calcolo ROI, un avviso
  propone di partire da quello (pagina modifica).** *Alternativa:* Copiare in automatico l'ultima
  versione. *Motivo:* Prezzi, durate e spese non si inventano; la scelta resta a chi scrive.
- **Nel max veloce, per gli immobili all'asta la casella «senza provvigione d'acquisto» parte
  spuntata. La zona dell'immobile si riconosce tra quelle dei parametri senza badare a maiuscole e
  spazi.** *Alternativa:* Modulo sempre vuoto. *Motivo:* Meno da scrivere; tutto resta visibile e
  modificabile.
- **Nessuna migrazione: basta la tabella calcoli della 0006. Il numero di versione si calcola in SQL
  con l'immobile bloccato; il vincolo unico fa da rete, con un messaggio chiaro.** *Alternativa:*
  Migrazione 0014 con colonne o tabelle nuove. *Motivo:* Il compito chiede di evitare tabelle nuove,
  e lo schema esistente copre tutto.
- **La prova di accettazione usa il file inventato src/conti/prove/accettazione.esempio.json (input,
  attesi e tolleranze). Lo invia come modulo con le cifre all'italiana e confronta il salvato con il
  motore e con gli attesi.** *Alternativa:* Copiare i numeri nella prova. *Motivo:* Un solo caso di
  riferimento, lo stesso del LEGGIMI. Il file locale con i numeri veri non è stato aperto.

## D-037 · Mercato libero: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Schede in testa a Pipeline, Chiamate e Archivio, con i conteggi.** *Alternativa:* Solo il menu
  laterale, che ha già le tre voci. *Motivo:* Dal telefono il menu è chiuso: con le schede si passa
  da una vista all'altra con un tocco e si vede subito quanti sono da chiamare o in archivio.
- **«Rimetti in Pipeline» riporta allo stato di prima dell'archivio (Da chiamare se non è
  registrato); si può anche scegliere un altro stato dal menu.** *Alternativa:* Ripartire sempre da
  «Da chiamare», oppure chiedere ogni volta. *Motivo:* La specifica chiede «fin dove eravamo
  arrivati», e il trigger lo registra già: si fa con un tocco e senza perdere il punto.
- **Nessuna azione principale nell'Archivio; nelle Chiamate l'azione principale è «Nuovo
  annuncio».** *Alternativa:* «Nuovo annuncio» su tutte le pagine. *Motivo:* Nell'Archivio il
  comando che conta è quello della riga (Rimetti in Pipeline). Nelle Chiamate capita di aggiungere
  gli annunci che propone l'agenzia al telefono.
- **Oltre alle policy RLS, le funzioni di lettura controllano che chi chiede sia interno
  (eInterno).** *Alternativa:* Affidarsi solo alle policy. *Motivo:* La policy beni_lettura_cantiere
  fa vedere a collaboratori e clienti l'immobile del loro cantiere. Scheda e Pipeline invece sono
  solo interne, e le prove lo verificano ruolo per ruolo.
- **Doppioni con la stessa query dello strumento MCP aggiungi_annuncio (link normalizzato oppure
  nome = public.nome_bene). La stessa regola vale quando si modificano i dati dell'immobile.**
  *Alternativa:* Un confronto più largo sull'indirizzo (simile ma non uguale). *Motivo:* Dal web e
  da Claude il comportamento deve essere identico. Il nome composto dal database è già unico, quindi
  la regola è certa e non produce falsi allarmi.
- **Offerta max e prezzo limite diventano «manuale» solo se cambiano davvero.** *Alternativa:*
  Segnarli «manuale» a ogni salvataggio dei dati. *Motivo:* Se si corregge solo la zona, i valori
  del calcolo restano «calcolo», con la loro data.
- **Cambio rapido di stato di una voce della check list: la data diventa oggi, tranne quando si
  torna a «Da chiedere».** *Alternativa:* Data sempre a mano, oppure svuotarla a ogni cambio.
  *Motivo:* Dal telefono basta un tocco e la data giusta è quasi sempre quella di oggi; si corregge
  dal modulo della voce.
- **Il comando «voci tipiche» aggiunge in coda e salta quelle già presenti (on conflict do
  nothing).** *Alternativa:* Rifiutare il comando se la sezione ha già delle voci. *Motivo:* Si può
  ripetere senza creare doppioni e non tocca le voci scritte a mano.
- **Nel filtro Motivo dell'Archivio, accanto a ogni motivo, quanti immobili ha.** *Alternativa:*
  Solo l'elenco dei 12 motivi. *Motivo:* Si vede subito perché si lasciano gli immobili (prezzo,
  zona, occupato...) senza un report a parte.
- **Nessuna migrazione 0013.** *Alternativa:* Viste o colonne nuove per evidenza e chiamate.
  *Motivo:* Evidenza, raggruppamento per contatto e archivio si ottengono con query sulle tabelle
  che ci sono già; la regola è evitare tabelle nuove.
- **Rinominata la mappa delle colonne per lo storico in immobili/valori.ts (NOMI_COLONNE_ANNUNCIO).
  L'ordinamento delle sezioni passa un array come parametro al posto di sql.grezzo.** *Alternativa:*
  Lasciare due NOMI_CAMPI_ANNUNCIO con chiavi diverse (campi del modulo e colonne del database) e il
  testo grezzo. *Motivo:* Due costanti con lo stesso nome e contenuto diverso confondono chi lavora
  dopo. Con il parametro, nella query non entra testo grezzo.

## D-038 · Aste: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Nelle tabelle la riga porta alla pagina del lotto (/aste/[id]). Il codice porta alla scheda
  dell'immobile nella testata del lotto (NomeImmobile) e dal comando «Scheda dell'immobile».**
  *Alternativa:* Far portare la riga a /immobili/[id] come nel Mercato, oppure togliere il link di
  riga e lasciare il link sul codice. *Motivo:* Nella pagina del lotto si registra l'esito e si
  vedono triage ed esiti. Un link dentro il link di riga non si può fare.
- **Il rinvio e la sospensione non cambiano esperimento. L'esito vero dello stesso esperimento
  sostituisce la riga del rinvio, con la nota «Rinviata il …». Un secondo esito vero per lo stesso
  esperimento è rifiutato.** *Alternativa:* Aumentare l'esperimento a ogni rinvio (com'era prima),
  oppure una migrazione per più esiti per esperimento. *Motivo:* Per legge il rinvio non è un nuovo
  esperimento, e esiti_asta è unico per lotto ed esperimento: niente migrazione.
- **Triage, filtri, ordini e pagine dei lotti e degli esiti si calcolano in TypeScript con funzioni
  pure provate; la ricerca a parole resta in SQL.** *Alternativa:* Calcolare il triage e ordinare in
  SQL. *Motivo:* Il triage esiste una volta sola (@/conti, con i parametri in vigore). Gli elenchi
  sono di decine o centinaia di righe.
- **La colonna «Nota» dei Lotti vivi sono le Note mie del bene (tre righe, in sola lettura; le
  scrive l'amministratore dal modulo del lotto).** *Alternativa:* L'ultima nota AI o la nota
  dell'ultimo esito. *Motivo:* È la nota personale del foglio di lavoro e segue la regola delle Note
  mie.
- **Il max veloce salvato e quello mostrato al volo sono l'estremo con i lavori al massimo, senza
  provvigione d'acquisto.** *Alternativa:* Lavori minimi, oppure una media dei due estremi.
  *Motivo:* È la scelta prudente per le aste ed è la stessa del server: lo stesso numero ovunque.
- **Nella ricerca, un numero di procedura (es. 10/2026) si confronta per intero, senza spazi; le
  altre parole vanno nel testo di ricerca.** *Alternativa:* Ricerca solo a parole. *Motivo:* A
  parole «10/2026» trovava anche 1/2026 e altri lotti del 2026.
- **Dopo un'asta deserta la visita passata resta (stato «visitato»), la scadenza «visita entro» si
  azzera e base e minima scendono col ribasso dei parametri; si possono correggere nel modulo
  dell'esito.** *Alternativa:* Azzerare visita e stato. *Motivo:* La visita fatta vale anche per
  l'esperimento dopo; i nuovi importi vengono dall'avviso o dalla regola.
- **«Nuovo lotto» dai Lotti vivi lo mette già tra i vivi; dal censimento (?censimento=nuovo) tra i
  nuovi. L'inserimento rapido crea sempre un lotto nuovo, da studiare.** *Alternativa:* Mettere
  sempre il lotto tra i nuovi. *Motivo:* Chi apre il modulo dai vivi ha già deciso di seguirlo.
- **Lo scarto passa da una pagina di conferma con il motivo, e si torna dove si era (indirizzo di
  ritorno solo tra le pagine delle Aste). Un esito si toglie con un dialogo di conferma. Promuovi,
  watchlist, tra i nuovi e riapri bastano un tocco.** *Alternativa:* Un dialogo anche per lo scarto,
  oppure conferme su tutti i passaggi. *Motivo:* Lo scarto vuole il motivo; gli altri passaggi si
  annullano con un tocco.
- **Calendario come agenda: di norma i prossimi 30 giorni più «In ritardo»; con ?mese= il mese
  intero con i 30 giorni segnati; filtro ?tipo=. Della watchlist entrano solo gara e prossima
  mossa.** *Alternativa:* Una griglia mensile. *Motivo:* Sul telefono un'agenda per giorno si legge
  meglio; la watchlist aspetta il ribasso.
- **Nell'archivio il filtro per esito usa il parametro «risultato».** *Alternativa:* Usare «esito».
  *Motivo:* ?esito= è già il parametro dei messaggi dopo un'azione: i due si sarebbero cancellati a
  vicenda.
- **Offerta minima facoltativa nei moduli: se vuota il server la calcola dalla base con la frazione
  dei parametri, e l'aiuto del campo dice quale.** *Alternativa:* Campo obbligatorio. *Motivo:* Si
  inserisce prima ed è comunque la regola di legge.
- **Sul telefono le colonne meno usate dei Lotti vivi sono nascoste (link, procedura, mq,
  occupazione, esperimento, offerta max, visita entro, nota). Restano telefoni, minima col triage,
  limite, date, stato e mosse.** *Alternativa:* Mostrare sul telefono tutte le 18 colonne. *Motivo:*
  Una scheda di 18 righe non si legge; il resto è nella pagina del lotto.

## D-039 · Soci e investitori: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Conti puri in valori.ts, senza server, riesportati da src/server/moduli/investitori.ts. Piano,
  rendimenti e ripartizione passano sempre da @/conti (pianoPrestito, rendimentoDaImporti,
  rendimentoPosizione, ripartisciOperazione).** *Alternativa:* Calcoli nel file del server o
  direttamente nelle pagine. *Motivo:* Così si provano con test di unità e servono anche ai moduli
  del browser e al PDF, senza nessuna formula riscritta.
- **Nessuna imposta calcolata: importi lordi con l'etichetta «stima, da validare col
  commercialista».** *Alternativa:* Stimare le ritenute con parametriInVigore. *Motivo:* Tra i
  parametri non ci sono aliquote per interessi e utili degli investitori, e il trattamento dipende
  dalla persona: meglio non inventare numeri.
- **Nessun rendimento percentuale su più posizioni: elenco e vista di gruppo mostrano «Interessi e
  utile ricevuti» in euro; la percentuale c'è solo per la singola posizione.** *Alternativa:* Un
  rendimento medio ponderato del portafoglio della persona. *Motivo:* La specifica vieta il paniere.
  Una percentuale aggregata farebbe sembrare il tutto un fondo.
- **Rendimento di una posizione: a posizione conclusa quello realizzato dal motore, con l'annuo
  composto solo se la durata è di almeno 3 mesi. Prima della chiusura, quello del contratto
  (prestito senza stime) o la stima in vigore, peggiore e target.** *Alternativa:* Mostrare sempre
  il rendimento annualizzato. *Motivo:* Su durate brevi l'annuo composto esagera e potrebbe sembrare
  una promessa.
- **Alla firma servono tutte le voci della formula, ognuna con peggiore e target. Per il prestito
  sono già proposte dal contratto (interessi del piano, capitale, mese di scadenza, durata).**
  *Alternativa:* Firmare anche con voci parziali. *Motivo:* La stima all'avvio poi non cambia più:
  deve essere completa per confrontarla con le stime successive.
- **Aggiornare le stime scrive una riga nuova per ogni voce compilata. Il modulo parte dai valori in
  vigore e lo storico resta visibile.** *Alternativa:* Correggere la riga esistente. *Motivo:* Lo
  storico lo chiede la specifica e il trigger del database impedisce modifiche e cancellazioni.
- **Pagamenti solo su posizioni firmate e mai con data futura. I tipi di flusso dipendono dalla
  formula: interessi solo nei prestiti, utile e compenso solo nelle quote.** *Alternativa:* Flussi
  liberi su ogni posizione. *Motivo:* Evita rendiconti incoerenti e pagamenti segnati prima che
  avvengano.
- **Dopo la firma la formula non cambia più. Il contratto si collega solo in Modifica, scegliendolo
  tra i documenti di tipo «contratto» della persona o dell'operazione; i contratti si caricano dalla
  pagina della persona.** *Alternativa:* Scegliere il contratto già alla creazione, o accettare
  qualsiasi documento. *Motivo:* Le stime all'avvio valgono per la formula firmata, e così non si
  collega per errore il documento di un altro.
- **Le note interne di posizioni e flussi sono nascoste all'investitore. La nota delle stime invece
  resta visibile, e il modulo lo dice a chi la scrive.** *Alternativa:* Nascondere tutte le note, o
  mostrarle tutte. *Motivo:* Le note di lavoro possono contenere informazioni interne; la nota delle
  stime è il commento al rendiconto per la persona.
- **L'evento file_scaricato si registra se possibile: se il registro fallisce, il PDF esce lo
  stesso.** *Alternativa:* Bloccare lo scaricamento se il registro non risponde. *Motivo:* Lo chiede
  la specifica (registro se possibile), e l'investitore non resta senza documento.
- **Il rendiconto per operazione sta in /investitori/operazioni/[id], con l'elenco «Per operazione».
  Contiene una simulazione della ripartizione alla chiusura: la cassa sta nell'indirizzo (?cassa=) e
  il risultato è etichettato come stima, non come promessa.** *Alternativa:* Una sezione dentro la
  scheda dell'operazione, che è un altro modulo. *Motivo:* Resta nei miei percorsi, e una
  simulazione con la cassa nell'indirizzo si può condividere.
- **Nella simulazione, gli interessi ancora da pagare di un prestito vengono dal calendario se ci
  sono rate di interessi; altrimenti dal piano meno quelli già ricevuti. Si passano al motore come
  mesi equivalenti.** *Alternativa:* Prenderli sempre dal piano del contratto. *Motivo:* Il
  calendario è la fonte più aggiornata, e così il calcolo resta tutto del motore dei conti.
- **PDF: gli interni scelgono la lingua con ?lingua=it.** *Alternativa:* Sempre in italiano; anno in
  corso come predefinito. *Motivo:* Il riepilogo serve soprattutto per la dichiarazione dell'anno
  chiuso, e alcuni investitori leggono in inglese.
- **Si cancellano solo le posizioni in bozza e i flussi ancora da fare, sempre dopo una conferma. Un
  flusso già fatto va prima annullato.** *Alternativa:* Cancellare anche posizioni firmate e
  pagamenti registrati. *Motivo:* Non si perde la traccia del denaro passato davvero.
- **Il calendario mostra per default i pagamenti da fare in ordine di data, raggruppati per mese,
  con le somme del mese calcolate su tutto il filtro.** *Alternativa:* Somme della sola pagina, o un
  elenco senza raggruppamento. *Motivo:* Le somme non cambiano cambiando pagina, e il mese è l'unità
  in cui si pianifica la cassa.
- **I codici delle operazioni (OP-…) portano a /operazioni/[id] e i nomi delle persone a
  /investitori/[id]. I comandi di riga («Apri», «Firma», «Rendiconto») portano alle pagine del
  modulo.** *Alternativa:* Collegare il codice al rendiconto del modulo. *Motivo:* La regola comune
  vuole i codici identici ovunque e collegati alla scheda.

## D-040 · Parti comuni dei moduli e annunci condivisi con il server MCP

- **Scelta:** nome dell'immobile, telefono, riepilogo degli errori e `idCampo` stanno in
  `src/app/(interno)/_parti/` e li usano tutti i moduli (sostituisce le righe di D-036 e D-037 che li
  riusavano dal modulo mercato). Le regole degli annunci (link valido, un solo contatto, doppioni per
  link o nome, contatto trovato per email, poi telefono, poi nome) stanno in `src/server/annunci.ts`,
  usato sia dal gestionale sia dallo strumento MCP `aggiungi_annuncio`. Le formule del ribasso delle
  aste stanno nel motore (`@/conti/aste.ts`) e il triage restituisce anche l'offerta minima al rientro.
- **Alternative:** lasciare le parti nel primo modulo che le ha scritte; regole duplicate tra pagina e
  MCP.
- **Motivo:** dal web e da Claude il comportamento deve essere identico, e una formula scritta due
  volte prima o poi diverge.

## D-041 · Colonne interne in tabelle riservate accanto alla riga

- **Scelta:** la RLS sceglie le righe, non le colonne. Quando una tabella è leggibile da esterni
  (investitore, collaboratore, cliente) ma ha colonne interne, quelle colonne stanno in una tabella
  accanto con la stessa chiave, leggibile e scrivibile solo dagli interni: `beni_riservati` (offerta
  max, prezzo limite, fonte e data del max, Note mie; migrazione 0030), `posizioni_note` e
  `flussi_note` (0019). Le Note mie restano protette dallo stesso trigger. Dove serve dare a un esterno
  solo alcuni campi, si usa una funzione `security definer` che li restituisce. La matrice dei permessi
  prova, ruolo per ruolo, che le tabelle riservate non si leggono e che le colonne tolte non esistono
  più.
- **Alternative:** affidare la riservatezza al codice del server (com'era); privilegi di colonna;
  viste per l'area riservata.
- **Motivo:** con il codice del server basta una query scritta male perché un investitore legga le
  note interne o un collaboratore il nostro max. I privilegi di colonna valgono per il ruolo del
  database, che in Supabase è lo stesso (`authenticated`) per interni ed esterni, quindi non
  distinguono un socio da un investitore; le viste in Postgres ignorano la RLS se non dichiarate con
  `security_invoker`. La tabella accanto mette la regola nel database, dove vale per ogni canale.

## D-042 · Un link per riga

- **Scelta:** se una riga di tabella porta già a una pagina (il lotto, la posizione), il codice
  dell'immobile nella riga è testo e non un secondo link; il link alla scheda dell'immobile sta nella
  testata della pagina di arrivo. Regola in `docs/SVILUPPO.md` §11.
- **Alternative:** due link nella stessa cella; togliere il link di riga.
- **Motivo:** un link dentro un altro non è HTML valido e sul telefono il tocco finisce sul bersaglio
  sbagliato.

## D-043 · Impostazioni e privacy: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Esportazione dei dati con un modulo POST verso un percorso dedicato (privacy/esporta/route.ts)
  che restituisce il JSON come file da scaricare, senza cache.** *Alternativa:* Un collegamento GET;
  un'azione server. *Motivo:* L'esportazione scrive l'evento esportazione_dati: con un collegamento
  GET potrebbe partire da un'altra pagina o da un precaricamento, mentre il POST passa dal controllo
  d'origine di src/proxy.ts. Un'azione server non restituisce bene un file. Il file non resta
  salvato da nessuna parte.
- **Doppia conferma della cancellazione: prima una pagina con i numeri veri della persona (che cosa
  si cancella, che cosa resta, completa o parziale, accessi che si sospendono, invito a esportare
  prima), poi casella spuntata e nome scritto a mano (senza badare a maiuscole e accenti).**
  *Alternativa:* Una sola finestra di conferma. *Motivo:* Non si torna indietro e il GDPR chiede di
  spiegare che cosa resta per obblighi di legge. La pagina usa la stessa regola della funzione del
  database, quindi dice la verità prima.
- **L'amministratore non può cancellare la scheda collegata al proprio accesso. La pagina lo spiega
  e il server lo blocca.** *Alternativa:* Lasciarlo fare. *Motivo:* La funzione del database
  sospende gli accessi collegati alla scheda: resterebbe chiuso fuori.
- **Nessuna migrazione. La cancellazione completa resta quella della funzione del database: partita
  IVA e codice destinatario restano, l'accesso collegato viene solo sospeso. La pagina lo dice tra
  le cose che restano.** *Alternativa:* Una migrazione 0024 che cancelli anche partita IVA e codice
  destinatario, ed eliminare l'account con eliminaUtente. *Motivo:* Lo schema definisce partita IVA
  e codice destinatario dati pubblici d'impresa. Eliminare l'account tocca tabelle che dipendono
  dagli utenti senza prove sugli effetti a cascata. Meglio una spiegazione onesta e il passo manuale
  nelle cose da fare.
- **Nel dettaglio del registro i soci vedono tutti i campi, Note mie comprese. I dati personali
  arrivano già scritti come «***» dal database.** *Alternativa:* Nascondere le Note mie ai soci.
  *Motivo:* D-006 vieta ai soci di scrivere le Note mie, non di leggerle. Lo Storico delle schede fa
  già lo stesso. Il registro lo leggono solo gli interni con la seconda verifica.
- **Se la verifica d'integrità trova una voce alterata, porta dritti a quella voce con un messaggio
  d'errore chiaro. Il registro resta in sola lettura anche per l'amministratore.** *Alternativa:*
  Solo un messaggio sull'elenco. *Motivo:* Chi deve indagare vede subito da dove la catena non è più
  affidabile.
- **Aggiunto a cercaRegistro un filtro per riga (insieme alla tabella), usato da «Storia di questa
  riga».** *Alternativa:* Solo filtri per tabella e persona. *Motivo:* Si vede tutta la vita di una
  riga e gli altri moduli possono collegarsi lì.
- **Lo stato della seconda verifica viene dagli eventi del registro: l'ultima attivazione o verifica
  dopo l'ultimo azzeramento, altrimenti «Non risulta».** *Alternativa:* Leggere i fattori MFA di
  Supabase con il ruolo di servizio. *Motivo:* La regola vieta il ruolo di servizio per i dati delle
  persone. Il registro è affidabile e la consegna chiede lo stato «se noto».
- **Bozze privacy generate in codice dai parametri in vigore (titolare da «societa», tempi da
  «conservazione»), su un'unica pagina con sezioni apribili e sempre segnate BOZZA.** *Alternativa:*
  Testi fissi in file Markdown o pagine separate. *Motivo:* Se cambiano i parametri cambiano anche i
  testi. Dove manca un dato si vede «[da completare nei parametri]». L'avvocato trova tutto in un
  posto.
- **Inviti: se la scrittura dell'invito fallisce, l'accesso appena creato si toglie. Gli accessi mai
  usati di inviti revocati o scaduti si tolgono prima di invitare di nuovo la stessa email.
  Nell'evento del registro non vanno né email né nome.** *Alternativa:* Lasciare accessi orfani;
  scrivere l'email nell'evento. *Motivo:* Nessun link vecchio resta valido. Il registro non si
  cancella mai, quindi non deve contenere dati personali.
- **Chi passa a un ruolo esterno o viene sospeso perde i token MCP, con un evento per ciascuno.
  Riattivarlo non ridà i token.** *Alternativa:* Lasciare i token attivi. *Motivo:* I token servono
  solo a chi lavora nel gestionale. Un accesso sospeso non deve lasciare porte aperte verso Claude.
- **Nuova versione dei parametri: l'anteprima delle differenze passa dai controlli del motore dei
  conti, e il salvataggio verifica un'impronta dell'anteprima.** *Alternativa:* Salvare direttamente
  quanto inviato. *Motivo:* Si salva esattamente quello che si è visto. Una versione che rompe i
  conti si ferma prima.
- **La Privacy dice che il server non ha ancora un lavoro pianificato per la pulizia giornaliera e
  offre «Applica adesso» all'amministratore.** *Alternativa:* Scrivere «si cancellano da sole», come
  la documentazione. *Motivo:* Il lavoro pianificato non esiste nel repository e la pagina non deve
  promettere quello che non succede.

## D-044 · Cantieri: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Le note condivise di preventivi, SAL, varianti, pagamenti e della descrizione del cantiere
  restano nelle tabelle. I moduli dicono chiaramente chi le legge (impresa, direttore, cliente).**
  *Alternativa:* Tabelle laterali per le note interne, come beni_riservati. *Motivo:* Le policy
  esistenti danno già quelle righe alle controparti. Spostarle richiedeva di cambiare
  src/server/demo e test/db/aiuto.ts, fuori dai miei percorsi. L'etichetta evita che un interno ci
  scriva dati riservati.
- **Il riquadro del margine e degli scostamenti è solo per amministratore e soci. Tecnico e
  direttore vedono avanzamento e SAL; l'impresa vede i suoi numeri, senza budget né margine.**
  *Alternativa:* Mostrare il margine a tutta la squadra del cantiere. *Motivo:* Il margine è un dato
  economico di Ragoni. Ai collaboratori serve lo stato dei lavori, non il guadagno.
- **Tutti gli assegnati vedono le varianti. Solo gli interni le approvano o le respingono e vedono
  l'effetto sul margine.** *Alternativa:* Varianti visibili solo agli interni. *Motivo:* Impresa e
  direttore le propongono e ci lavorano. Il confronto col budget resta interno.
- **Il prezziario è dei soli interni (RLS prezziario_interni). Ai collaboratori la pagina spiega in
  breve che lo tengono amministratore e soci.** *Alternativa:* Aprirlo in lettura a tecnici e
  direttori. *Motivo:* Contiene i prezzi di imprese concorrenti: un esterno vedrebbe le offerte
  degli altri.
- **Nel prezziario ogni prezzo nuovo è una riga nuova con la sua data. Non c'è modifica: una riga
  sbagliata si elimina, con conferma. Dai preventivi si registrano solo righe nuove.**
  *Alternativa:* Aggiornare il prezzo esistente tenendo uno storico a parte. *Motivo:* La specifica
  chiede di non sovrascrivere mai. Così lo storico, l'andamento e lo scarto dal Prezzario regionale
  restano veri.
- **Le foto del diario si scattano dalla fotocamera (capture) e il browser le riduce in JPEG,
  eliminando i dati EXIF e la posizione GPS. Le foto oltre 3,5 MB vanno su con il caricamento
  diretto, con link firmato e ricevuta. Sono salvate come documenti del cantiere e mostrate con link
  firmati.** *Alternativa:* Caricare l'originale con la server action. *Motivo:* Le server action
  hanno un limite di dimensione e i telefoni scattano foto da 5-10 MB. Togliere la posizione
  protegge chi lavora in cantiere.
- **Le pagine «nuovo» e «nuova» stanno dentro i segmenti dinamici ([voceId], [preventivoId],
  [salId], [varianteId], [pagamentoId], [diarioId], [attivitaId]).** *Alternativa:* Una cartella
  statica nuova/ accanto a ogni [id]. *Motivo:* Una sola pagina crea e modifica con lo stesso
  modulo: meno file e meno differenze.
- **Anche amministratore e soci possono approvare o rimandare un SAL, come permette la funzione del
  database. La riapertura passa solo dalla funzione apposita.** *Alternativa:* Solo il direttore dei
  lavori decide. *Motivo:* Nei cantieri senza un direttore esterno qualcuno deve poter decidere. Le
  prove verificano che l'impresa non possa approvare e che il direttore non possa presentare.
- **Il numero del SAL dell'impresa è fisso mentre il SAL è in bozza.** *Alternativa:* Lasciare il
  numero modificabile. *Motivo:* presenta_sal riconosce la bozza da cantiere, impresa e numero:
  cambiare il numero creerebbe un secondo SAL.
- **Le imprese vedono il computo da lavorazioni_cantiere(), senza prezzo di riferimento né importi.
  Anche i conteggi delle schede usano questa funzione.** *Alternativa:* Lasciare alle imprese la
  lettura di computo_voci. *Motivo:* Il prezzo di riferimento è la stima di Ragoni: darlo
  all'impresa che deve fare il prezzo la favorirebbe.
- **Le note delle attività restano leggibili dalla squadra assegnata. Il cliente non le vede più e
  usa cronoprogramma_cliente().** *Alternativa:* Togliere le note anche ai collaboratori. *Motivo:*
  Sono note di cantiere che i collaboratori stessi scrivono quando aggiornano l'avanzamento.
- **Chi paga un pagamento dipende dal cantiere: il cliente, se c'è, altrimenti Ragoni come
  committente. Le pagine lo dicono.** *Alternativa:* Un campo libero «chi paga» nel modulo.
  *Motivo:* Come consulente Ragoni non paga i lavori dei clienti; nelle operazioni proprie paga come
  committente. Così il dato è sempre coerente.
- **Calcoli in funzioni pure in _lib (margine, confronto, prezzi, SAL, cronoprogramma, campi) basate
  su @/conti, con 50 prove unitarie. I toni dei numeri seguono il segno, senza soglie inventate.**
  *Alternativa:* Calcoli nelle pagine o in SQL; soglie percentuali fisse per l'«attenzione».
  *Motivo:* Le pagine non rifanno formule e le funzioni si provano senza database. Le soglie
  andrebbero in parametri.ts, che è fuori dai miei percorsi.
- **Comandi di riga (elimina, pagato, annulla, scegli) con un dialogo di conferma, poi redirect
  replace alla stessa parte del cantiere con il messaggio.** *Alternativa:* Pagine di conferma
  separate. *Motivo:* Meno passaggi sul telefono, e la conferma arriva sempre prima delle azioni che
  non si annullano.
## D-045 · Nel registro nessun dato che la cancellazione toglie

- **Scelta:** il registro attività scrive come «***» ogni campo che parla della persona: oltre a nome,
  recapiti, indirizzo, nazionalità e note della scheda, anche sito, azienda, ruolo, CAP, comune e
  provincia; del cliente Renovation profilo, richieste, «come ci ha conosciuti», zona, budget, prossimo
  passo e note; il testo delle note interne di posizioni e flussi (migrazione 0024). Resta scritto che il
  campo è cambiato, chi e quando; lo storico delle schede lo mostra come «nascosto» e porta al registro.
  La cancellazione toglie anche zona, budget e prossimo passo del cliente e, se completa, le note interne
  delle posizioni chiuse della persona.
- **Alternative:** lasciare quei campi in chiaro (com'era: lo storico racconta di più, e la 0019 aveva
  scelto di lasciare leggibile il testo delle note delle posizioni); riscrivere o cancellare le voci del
  registro quando si cancella una persona.
- **Motivo:** il registro è in sola aggiunta anche per l'amministratore, quindi quello che ci entra resta
  dopo una richiesta di cancellazione (art. 17 del GDPR); con azienda, ruolo e comune una persona si
  riconosce anche senza il nome. Riscrivere il registro romperebbe la catena delle impronte che lo rende
  affidabile. Per sapere chi ha cambiato che cosa e quando basta il campo senza il valore. Da far
  confermare all'avvocato insieme ai tempi di conservazione (DA_FARE_LUCA.md).

## D-046 · Le migrazioni si numerano nell'ordine in cui si scrivono

- **Scelta:** i moduli ancora da costruire hanno migrazioni con numeri dopo la 0030, nell'ordine in
  cui vengono scritti: rubrica 0033, sopralluogo 0034, area dell'investitore 0036, cruscotto 0037,
  Renovation 0039, documenti e fatture 0040, area del cliente 0042, importazione 0043, sito 0045. I
  numeri in mezzo (0031, 0032, 0035, 0038, 0041, 0044, 0046) restano per le correzioni di chi integra
  ogni coppia di moduli. Prima di ridefinire una funzione, una vista, un trigger o una policy, ogni
  modulo parte dalla sua ultima versione. Operazioni (0016) e cassa (0017) erano già in costruzione:
  all'integrazione si controlla che non ridefiniscano oggetti che una migrazione con numero più alto
  ridefinisce già, e se lo fanno si spostano dopo.
- **Alternative:** tenere i numeri assegnati all'inizio (0013-0029, uno per modulo); chiedere a ogni
  modulo di non toccare gli oggetti ridefiniti più avanti.
- **Motivo:** le migrazioni girano in ordine di nome. Con i numeri iniziali, una migrazione scritta oggi
  con un numero più basso di una già scritta (per esempio la rubrica, 0023, prima della 0024 di
  impostazioni) girerebbe prima di quella, che ne scavalcherebbe in silenzio le modifiche alle stesse
  funzioni o ai trigger del registro. Con i numeri nell'ordine di scrittura, chi scrive dopo parte da
  ciò che c'è e vince lui. Nessuna migrazione del gestionale è ancora stata applicata a Supabase, quindi
  i numeri si possono ancora scegliere.

## D-047 · Operazioni: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Percorso degli stati: da offrire, offerta fatta, accettata, acquistata, in lavori, in vendita,
  chiusa. Si torna indietro di un passo per correggere. «Abbandonata» è ammessa solo prima
  dell'acquisto e si riprende tornando a «da offrire». Con la struttura «cessione del preliminare»
  si passa da accettata a in vendita senza comprare. Da chiusa c'è solo la riapertura: azzera la
  data di chiusura e non si può fare se c'è un prospetto approvato.** *Alternativa:* Passaggi liberi
  tra tutti gli stati. Abbandono possibile anche dopo l'acquisto. *Motivo:* Dopo il rogito
  l'immobile è nostro e l'operazione si chiude vendendo. I passi indietro servono a correggere
  errori di inserimento, non ad aprire scorciatoie.
- **Per segnare «acquistata» i 5 gate devono essere tutti «chiusi»; la condizione sospensiva conta
  come non chiusa. Chi chiude il gate e quando lo scrive il database. Dopo l'acquisto, un gate non
  chiuso fa comparire un avviso nella scheda.** *Alternativa:* Lasciar passare la sospensiva con un
  semplice avviso, oppure tenere i gate solo informativi. *Motivo:* La sospensiva va sciolta prima
  del rogito: è proprio il rischio che i gate devono fermare.
- **Il prospetto si salva in versioni (bozze) da «in vendita» in poi. Si approva solo a operazione
  chiusa e resta una sola versione approvata, immutabile. Solo l'amministratore annulla
  l'approvazione. Lo garantisce il database con la migrazione 0016, non solo il server.**
  *Alternativa:* Controlli solo nel codice dell'app. Approvazione possibile anche prima della
  chiusura. *Motivo:* La versione approvata è la base dei pagamenti a soci e investitori. Deve
  restare uguale anche se qualcuno scrive direttamente nel database o passa da MCP. Le bozze da «in
  vendita» servono a preparare e discutere i numeri prima dell'ultimo rogito.
- **Ciò che una persona paga fuori dal conto comune (movimenti «di tasca») entra nel prospetto come
  un prestito allo 0% di quella persona all'operazione. Viene rimborsato prima di dividere
  l'utile.** *Alternativa:* Contarlo come capitale della persona, oppure come costo senza rimborso.
  *Motivo:* Lo dice la regola del modulo: il conto comune è la banca e ciò che sta fuori è un
  prestito. Così le quote non cambiano.
- **Di base la cassa da ripartire è il disponibile del libro cassa (statoSalvadanaioOperazione). Con
  ?cassa= si può scrivere un'altra cifra per simulare: la differenza compare come «rettifica» e
  viene salvata insieme alla versione.** *Alternativa:* Usare solo il libro cassa, senza
  simulazioni; oppure solo una cifra scritta a mano. *Motivo:* Alla chiusura possono mancare
  movimenti ancora da registrare. La rettifica resta visibile e tracciata nella versione.
- **Nella versione salvata, ricavi, costi e utile vengono dagli incassi e dalle spese del libro
  cassa. Il prospetto completo è salvato in JSON; quando lo si rilegge si ricontrolla che coincida
  con il motore e, se non coincide, compare un avviso.** *Alternativa:* Prenderli dal Calcolo ROI
  definitivo. *Motivo:* Il ROI è una previsione, mentre la ripartizione divide soldi veri. Il
  confronto tra previsto e realizzato resta nel Consuntivo.
- **La scheda è divisa in sezioni, ognuna con il suo indirizzo: Riepilogo, Cassa e soci,
  Cronoprogramma, Vendite, Ripartizione, Documenti.** *Alternativa:* Una sola pagina lunga.
  *Motivo:* Si parte dal telefono: ogni sezione carica solo i suoi dati e si può collegare
  direttamente.
- **Il cronoprogramma riusa il Gantt dei cantieri su schermo largo. Su telefono mostra una lista con
  barre di avanzamento.** *Alternativa:* Un Gantt proprio del modulo, oppure solo la lista.
  *Motivo:* Niente doppioni, e a 390 px un Gantt non si legge. Ho chiesto di spostarlo in src/ui.
- **L'offerta massima del Calcolo ROI compare come aiuto sotto il campo dell'offerta, non come
  valore già scritto.** *Alternativa:* Precompilare l'importo con l'offerta massima. *Motivo:* Così
  non si registra per sbaglio il tetto al posto dell'offerta fatta davvero.
- **«Elimina operazione» si può usare solo da «da offrire» o «abbandonata» e chiede conferma. Se ci
  sono salvadanaio, posizioni o cantiere collegati, il database lo rifiuta e il messaggio dice di
  lasciarla abbandonata.** *Alternativa:* Eliminazione libera, oppure nessuna eliminazione.
  *Motivo:* Un'operazione con soldi, firme o lavori deve restare nello storico. Le prove sbagliate
  appena create si possono togliere.

## D-048 · Cassa: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **L'importazione dell'estratto si fa in due passi senza stato sul server. Il modulo usa onSubmit +
  startTransition (senza action), così il file resta scelto tra «Leggi il file» e «Importa». Il
  server rilegge il file a ogni passo e scrive solo all'ultimo.** *Alternativa:* Tenere il file in
  un'area temporanea (storage o tabella) tra lettura e importazione; oppure un solo passo senza
  anteprima. *Motivo:* Niente tabelle nuove né file temporanei da ripulire, e l'anteprima non scrive
  nulla, come chiesto. In cambio, l'importazione richiede JavaScript; le altre pagine funzionano
  anche senza.
- **Quando si rilegge il file, un campo nascosto «chiave» (separatore | riga d'intestazione) decide
  se tenere le colonne scelte a mano.** *Alternativa:* Ripartire ogni volta dalla proposta
  automatica. *Motivo:* Se cambiano il separatore o l'intestazione, cambiano numero e posizione
  delle colonne e la scelta vecchia sarebbe sbagliata. Se non cambiano, la scelta fatta a mano
  resta.
- **Nei valori delle opzioni il separatore è un codice (punto e virgola, virgola, tabulazione), non
  il carattere.** *Alternativa:* Il carattere crudo nel value. *Motivo:* Nei form e negli URL la
  tabulazione e il punto e virgola si perdono o si confondono facilmente.
- **L'impronta di una riga comprende data, importo, descrizione normalizzata e il numero di
  occorrenza nel file.** *Alternativa:* Solo data, importo e descrizione. *Motivo:* Due pagamenti
  identici nello stesso giorno restano due righe distinte, e reimportando lo stesso file i doppioni
  vengono riconosciuti.
- **Un importo ambiguo (più di due decimali o separatori incoerenti) fa scartare la riga, e
  l'anteprima mostra il motivo.** *Alternativa:* Indovinare il numero. *Motivo:* Meglio una riga da
  sistemare a mano che un importo sbagliato in cassa.
- **Nel movimento c'è una scelta esplicita tra «dal conto», «di tasca o in contanti» e «ancora da
  pagare» (colonne fuori_banca e previsto).** *Alternativa:* Una casella «fuori banca» poco
  visibile. *Motivo:* Il prestito della persona all'operazione deve essere esplicito nel modulo e
  nei totali: colonna «Di tasca (prestito)», filtro e KPI.
- **Tutti i conti passano dal motore @/conti (effettoBanca, quadratura, statoSalvadanaioOperazione,
  chiHaMessoCosa). I totali degli elenchi usano la colonna effetto_banca del database, e una prova
  verifica che coincida con il motore.** *Alternativa:* Rifare i conti nelle pagine, oppure solo in
  SQL. *Motivo:* È la regola del progetto: niente conti rifatti nelle pagine. Il totale in SQL evita
  di leggere tutte le righe per paginare.
- **Proposte automatiche con importo uguale al centesimo, effetto in banca dello stesso verso e data
  entro 3 giorni, assegnate per distanza crescente (ogni riga e ogni movimento una volta sola). La
  scelta a mano offre i movimenti entro 30 giorni, anche quelli previsti, che diventano pagati con
  la data della banca.** *Alternativa:* Abbinare in automatico senza conferma; ammettere una
  tolleranza sull'importo. *Motivo:* La specifica chiede proposta più conferma. Una tolleranza
  creerebbe abbinamenti sbagliati difficili da vedere.
- **Il CSV dell'estratto non va in archivio documenti.** *Alternativa:* Archiviarlo legandolo a una
  persona o a un'operazione qualsiasi. *Motivo:* documenti.ts vuole un legame, e un estratto
  riguarda il conto comune: legarlo a caso sarebbe sbagliato. Ho scritto la richiesta.
- **Il documento del movimento va in archivio legato all'operazione o alla persona del salvadanaio,
  con tutte le visibilità esterne spente.** *Alternativa:* Lasciarlo visibile ai collaboratori, come
  fa il valore predefinito. *Motivo:* Le ricevute di cassa riguardano i soldi dei soci: nessun
  esterno deve vederle.
- **Nessuna migrazione.** *Alternativa:* Una 0017 con un indice su righe_estratto(estratto_id).
  *Motivo:* Le tabelle della 0007 bastano. L'indice è un'ottimizzazione, ed è nelle richieste.
- **Tipo e collegamenti del salvadanaio non si cambiano dopo la creazione. Si elimina solo se non ha
  movimenti, altrimenti si chiude, e un salvadanaio chiuso non accetta movimenti nuovi.**
  *Alternativa:* Modifica libera e cancellazione a cascata. *Motivo:* Cambiare il proprietario di un
  salvadanaio con movimenti riscriverebbe la storia di chi ha messo cosa.
- **La data della quadratura non può essere nel futuro, e la somma dei salvadanai si prende alla
  stessa data.** *Alternativa:* Ammettere qualsiasi data. *Motivo:* Il saldo della banca si legge
  solo per oggi o per il passato.
- **Nei moduli con useActionState, il blocco dei campi si rimonta a ogni risposta, con una key sui
  valori restituiti.** *Alternativa:* Rendere controllati tutti i campi. *Motivo:* Con React 19 un
  form con action si azzera dopo l'invio, e le select ignorano un defaultValue cambiato. Così, dopo
  un errore, i campi mostrano quello che si era scritto.
- **Il file può essere al massimo di 4 MB meno 64 kB, e la dimensione si controlla anche nel browser
  prima dell'invio.** *Alternativa:* Alzare serverActions.bodySizeLimit in next.config. *Motivo:*
  next.config non è nei miei percorsi. Il limite vale per tutto il form, quindi resta margine per
  gli altri campi.
- **«Chi ha messo cosa» per persona si somma nel server (apportiPerPersona, in centesimi).**
  *Alternativa:* Fare la somma nella pagina. *Motivo:* I conti non si rifanno nelle pagine, e i
  centesimi evitano gli errori di arrotondamento.
- **Ho aggiunto pagine oltre a quelle chieste: salvadanai/nuovo, salvadanai/[id] (libro cassa),
  salvadanai/[id]/modifica, estratti/importa ed estratti/[id].** *Alternativa:* Mettere tutto in
  poche pagine con dialoghi. *Motivo:* Una pagina per compito, a una colonna, funziona meglio sul
  telefono e ha un indirizzo da condividere.
- **/cassa legge la panoramica completa, con tutti i movimenti, per i KPI e per le opzioni del
  filtro.** *Alternativa:* Query dedicate più leggere. *Motivo:* Con centinaia o poche migliaia di
  movimenti è veloce e usa lo stesso motore delle altre pagine. Da rivedere se i movimenti crescono
  molto.

## D-049 · Sicurezza: il database solo dal server, password e blocco

Ogni riga: la scelta, l'alternativa scartata, il motivo. Primo giro di correzioni di sicurezza
(SICUREZZA.md, §5); i commit sono in D-051.

- **Il database risponde alle persone solo attraverso il server (migrazione 0031). Il server mette
  nei claims il «canale» ('web' o 'mcp'), che un token di Supabase Auth non ha e la persona non può
  aggiungere; `canale_valido()` lo controlla. Ogni tabella di `public` con la RLS ha in più la policy
  restrittiva `solo_dal_server`, messa con un ciclo sul catalogo; `ruolo_attivo()` ed `e_admin()`
  senza canale rispondono null e false.** *Alternativa:* Spegnere la Data API; togliere i grant ad
  `authenticated`; il controllo dentro ognuna delle 110 policy; un ruolo di Postgres solo per il
  server. *Motivo:* Il sito usa la Data API con la chiave segreta per richieste e iscritti, e il
  server lavora proprio con `authenticated`. Una policy restrittiva si somma in «e» alle altre, che
  restano come sono: una riga per tabella invece di 110 punti da non dimenticare. Un ruolo nuovo
  voleva dire riscrivere tutte le policy. Chi usa il proprio token con la Data API o GraphQL non
  legge e non scrive più niente (C1, C2). Effetto voluto: le foto del bucket «foto» si caricano dal
  pannello di Supabase, non più con il token dell'amministratore (DA_FARE_LUCA, punto 3).
- **Si ridefiniscono solo `ruolo_attivo()`, `e_admin()` e `registra_evento`. Le altre funzioni
  d'identità (`e_interno()`, `vede_cantiere()`, `mia_operazione()` e le altre nove) si basano su
  queste e restano come sono.** *Alternativa:* Ridefinirle tutte con il controllo del canale.
  *Motivo:* Meno codice copiato e meno conflitti con le migrazioni dei moduli. Il catalogo `FUNZIONI`
  di `test/db/permessi.test.ts` prova una per una le funzioni eseguibili da `authenticated`: senza
  canale danno null o false, nessuna riga o l'errore 42501; dal server funzionano come prima.
- **`registra_evento` controlla per primo il canale, o il ruolo di servizio nel token, prima del
  nome dell'evento e del lucchetto del registro; senza, risponde 42501.** *Alternativa:* Togliere
  l'esecuzione ad `authenticated` e scrivere gli eventi solo come servizio; un limite di frequenza per
  persona. *Motivo:* Dal server gli eventi restano con l'identità di chi li fa. Una chiamata diretta
  non scopre quali eventi esistono e non tiene occupato il lucchetto. Il limite per persona non serve
  più: la funzione la chiama solo il server.
- **Password comuni: le 10.000 più usate con almeno 12 caratteri e al massimo 72 byte, dall'elenco
  `xato-net-10-million-passwords` di SecLists (licenza MIT), in minuscolo, senza doppioni,
  nell'ordine di frequenza. Stanno in `src/server/auth/password-comuni.ts` (circa 140 KB, solo sul
  server), generato da `gestionale/scripts/genera-password-comuni.mjs` con fonte, impronta del file
  e licenza in testa. Il confronto non guarda maiuscole e minuscole.** *Alternativa:* L'elenco
  rockyou; Have I Been Pwned chiamato dal server; un elenco più lungo. *Motivo:* ASVS chiede almeno
  le 3000 più comuni che rispettano la lunghezza minima: 10.000 danno margine e pesano poco. rockyou
  ha una licenza incerta; Have I Been Pwned è un servizio esterno a ogni cambio, e Supabase lo offre
  già (DA_FARE_LUCA, punto 4). L'elenco contiene anche parole volgari: è il dato pubblico com'è.
- **Le altre regole delle password nuove stanno in `controllaPassword` (`src/server/auth/password.ts`,
  un modulo puro con le sue prove): da 12 caratteri, contati come li vede una persona, a 72 byte;
  vietate ragoni, ragonigroup, gestionale e renovation, anche con accenti o maiuscole; vietati i pezzi
  di almeno 4 lettere del nome e del cognome della persona, presi dal profilo o, per l'invito,
  dall'invito (tranne particelle come «della» e la sigla «srls»), e la parte dell'email prima della
  @, intera e a pezzi. Valgono per invito, recupero e cambio da Sicurezza.** *Alternativa:* Tagliare
  la password a 72 byte; vietare anche i nomi di 3 lettere. *Motivo:* bcrypt di Supabase Auth usa
  solo i primi 72 byte: meglio rifiutare con un messaggio (accenti, simboli ed emoji contano per due
  o più) che lasciar credere che il resto conti. Nomi come Ugo o Eva stanno dentro troppe parole
  comuni. Non sono coperte le varianti («r4goni», una password comune con una cifra in fondo), e chi
  cambia la password chiamando Supabase Auth direttamente con il proprio token passa solo dalle
  regole di Supabase (DA_FARE_LUCA, punto 4).
- **Nei moduli, password nuova e conferma hanno `maxLength` 72 (invito, recupero e Sicurezza); la
  password attuale resta a 128. Il controllo in byte resta sul server.** *Alternativa:* 128 anche per
  la password nuova, come nella prima versione. *Motivo:* Il campo deve dire quello che dice il testo
  d'aiuto, «da 12 a 72 caratteri», invece di accettare password che il server poi rifiuta (rilievo 8).
  Il prezzo, che la prima versione voleva evitare: una password più lunga incollata nel campo il
  browser la taglia senza dirlo. La password attuale può essere più lunga se scelta prima della regola.
- **Blocco dopo i tentativi con prenotazione atomica. Prima di provare password o codice si apre una
  transazione con il ruolo di servizio, si prende un lucchetto consultivo per email e fase
  (`pg_advisory_xact_lock`), si contano i falliti dopo l'ultimo riuscito negli ultimi 15 minuti e, se
  sono meno di 5, il tentativo si scrive subito come fallito; diventa riuscito solo se lo è. Lo stesso
  lucchetto vale per i link di recupero (3 in 15 minuti); il limite per IP resta e viene prima. Anche
  l'attivazione della seconda verifica, al quinto codice sbagliato, scrive `blocco_accesso` e chiude
  la sessione.** *Alternativa:* `consuma_frequenza` anche per l'email, come proponeva C15; una riga
  contatore con `select … for update`; transazioni serializable. *Motivo:* Nessuna tabella né
  migrazione nuova, la stessa regola di prima («falliti dopo l'ultimo riuscito»), e funziona con il
  pooler in modalità transazione. Il contatore a finestra fissa non si azzera dopo un accesso
  riuscito; la riga contatore voleva una tabella nuova; serializable voleva i tentativi da ripetere.
- **I guasti di Supabase Auth non contano come tentativi. Rete, risposte senza stato, 429 e 5xx
  diventano un `GuastoSupabase` (`src/server/auth/supabase.ts`) nell'accesso, nella seconda
  verifica, nell'attivazione e nel controllo della password attuale: il tentativo prenotato si toglie,
  niente `accesso_negato` né `mfa_negata`, e la persona vede la pagina d'errore generale («Riprova tra
  poco»). Credenziali o codici sbagliati e gli altri 4xx contano come prima.** *Alternativa:* Uno
  stato `{ ok: false, guasto: true }` portato fino alle azioni. *Motivo:* `prova()` toglie già il
  tentativo quando il controllo lancia: una strada sola, senza cambiare i tipi. Il 429 è un guasto
  perché i limiti per IP di Supabase vedono gli indirizzi di Vercel, uguali per tutti: contarlo
  bloccherebbe l'email di chi riprova (C25, rilievo 3).
- **La prova del lucchetto registra le query della transazione e controlla che la prima sia
  `pg_advisory_xact_lock` con la chiave giusta e la seconda il conto, per password, codice,
  attivazione e recupero.** *Alternativa:* Due connessioni vere in `scripts/prova-db.mjs`.
  *Motivo:* Le prove usano PGlite, che ha una connessione sola: la concorrenza vera non si prova. Così
  la prova fallisce se il lucchetto manca, è nel posto sbagliato o ha la chiave sbagliata (rilievo 2).
- **In produzione le connessioni sono sempre verificate. Con `NODE_ENV=production`, fuori dalla
  modalità dimostrativa e tranne durante `next build`, servono `DATABASE_CA_CERT` (il PEM) e un
  `NEXT_PUBLIC_SUPABASE_URL` in https. Verso il database il server si fida solo della CA di Supabase e
  rifiuta un `DATABASE_URL` con parametri TLS (`ssl`, `sslmode`, `sslrootcert` e simili). In sviluppo,
  senza CA, la connessione resta cifrata ma non verificata. Gli errori dicono i nomi, mai i valori.**
  *Alternativa:* Togliere in silenzio i parametri TLS dall'indirizzo; controllare solo al momento
  della connessione. *Motivo:* node-postgres mette i parametri dell'indirizzo sopra le opzioni del
  codice: `sslmode=no-verify` spegnerebbe la verifica senza che nessuno se ne accorga. Meglio fermarsi
  con un messaggio chiaro. Il build è escluso perché la CI lo fa senza segreti (C3, C22).
- **Anche `npm run db:migra` verifica il certificato: si collega al pooler di Supabase solo con la CA
  del progetto (`SUPABASE_CA_CERT_FILE`, il percorso del file, oppure `DATABASE_CA_CERT`, il PEM) e
  senza certificato si ferma prima di mandare la password. La strada `DATABASE_URL`, per un Postgres
  di prova in locale, resta com'era.** *Alternativa:* Ripiegare su una connessione non verificata,
  con un avviso. *Motivo:* È la stessa regola del gestionale in produzione; prima lo script mandava la
  password del database senza sapere a chi (rilievo 11).
- **I campi dei moduli si raccolgono in un oggetto senza prototipo (`campiDa` con
  `Object.create(null)`, scartati `__proto__`, `constructor` e `prototype`); `valoriDa` resta un
  oggetto normale.** *Alternativa:* Una Map. *Motivo:* Azioni e schemi Zod restano come sono; i
  valori tornano al browser e React non serializza gli oggetti senza prototipo (C16).

Per chi scrive migrazioni dopo la 0031, come in D-046: ogni tabella nuova di `public` con la RLS ha
la policy `solo_dal_server` (la riga da copiare è in testa alla 0031, e la prova dei permessi fallisce
se manca); ogni funzione nuova eseguibile da `authenticated` ha la sua voce in `FUNZIONI` di
`test/db/permessi.test.ts` e, senza canale, risponde null, false, nessuna riga o 42501; chi
ridefinisce `ruolo_attivo()`, `e_admin()` o `registra_evento` parte dalla versione della 0031 e ne
tiene il controllo del canale e i 21 eventi.

## D-050 · Sicurezza: sessioni a tempo, intestazioni, chiavi e registro

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **La scadenza delle sessioni la fa valere il gestionale: nel proxy a ogni richiesta e di nuovo in
  `utenteCorrente` (`src/server/contesto.ts`), con le stesse regole anche nella modalità
  dimostrativa.** *Alternativa:* Time-box e timeout d'inattività di Supabase (piano Pro, K2).
  *Motivo:* Vale con qualunque piano. Le impostazioni di Supabase restano un secondo livello
  facoltativo (DA_FARE_LUCA, punto 4).
- **60 minuti d'inattività e 12 ore dall'accesso, per tutti i ruoli (costanti in
  `src/server/auth/scadenza.ts`). Da confermare: DA_FARE_LUCA, punto 21.** *Alternativa:* 30 minuti
  d'inattività, come proponeva C4. *Motivo:* NIST SP 800-63B-4 per l'AAL2 indica un'ora d'inattività e
  al massimo 24 ore; 12 ore sono più strette e coprono una giornata di lavoro.
- **L'ora dell'accesso viene dal momento più vecchio di `amr` nel token verificato (nella modalità
  dimostrativa dal cookie firmato, che ora la porta: chi aveva una sessione dimostrativa aperta deve
  rientrare); se manca, la sessione si chiude. L'ultima attività sta nel cookie HttpOnly
  `rg_attivita`, legato alla sessione, firmato con HMAC-SHA-256 e `GESTIONALE_SEGRETO` e riscritto al
  massimo una volta al minuto; se manca o la firma non vale, conta come nessuna attività dopo
  l'accesso.** *Alternativa:* `iat` del token; un cookie mancante contato come attività adesso.
  *Motivo:* `iat` cambia a ogni rinnovo, `amr` no, e il browser non lo può cambiare. Chi toglie o
  falsifica il cookie accorcia la sessione, non la allunga.
- **Senza `GESTIONALE_SEGRETO` in produzione ogni sessione si chiude; la modalità dimostrativa usa
  un segreto fisso dichiarato nel codice.** *Alternativa:* Non applicare la scadenza quando il
  segreto manca. *Motivo:* Una firma senza segreto non si verifica: meglio chiudere che lasciare
  aperto. Cambiare il segreto fa uscire, alla richiesta dopo, chi è entrato da più di un'ora
  (DA_FARE_LUCA, punto 6).
- **Alla scadenza il proxy chiude la sessione (uscita locale da Supabase, cookie tolti) e rimanda a
  `/accesso?motivo=scaduta` con Clear-Site-Data. A una Server Action risponde 200 con
  `x-action-redirect`, come vuole Next; a un modulo normale 303.** *Alternativa:* Un 303 anche per le
  Server Action. *Motivo:* fetch seguirebbe il 303 in silenzio e la pagina non cambierebbe.
- **Le pagine dei link delle email (`/accesso/invito`, `/accesso/nuova-password`, `/accesso/recupero`
  e quelle sotto) con una sessione vecchia: su GET e HEAD il proxy chiude la sessione vecchia e lascia
  passare la richiesta con l'indirizzo intero, `token_hash` e `type` compresi; su POST rimanda allo
  stesso indirizzo con la query. `/accesso/verifica`, `/accesso/mfa` e i nomi solo simili vanno a
  `/accesso?motivo=scaduta`.** *Alternativa:* Rimandare sempre allo stesso indirizzo, con un giro in
  più; non far scadere la sessione su queste pagine. *Motivo:* Il link funziona al primo clic e la
  sessione vecchia non sopravvive. Nella prima versione il primo clic perdeva il token e mostrava
  «Sessione scaduta» (rilievo 1).
- **Clear-Site-Data: "cache", "cookies", "storage" all'uscita, anche da tutti i dispositivi, e alla
  scadenza. "cookies" vale per tutto il dominio registrabile: a ogni uscita il browser toglie i cookie
  di ragonigroup.com e di tutti i sottodomini. Da confermare: DA_FARE_LUCA, punto 21.**
  *Alternativa:* Togliere "cookies" e contare sulla cancellazione esplicita di `sb-*`, `rg_attivita`
  e `rg_demo_sessione`, che il codice fa già. *Motivo:* Se Supabase non risponde, l'uscita restituisce
  l'errore senza togliere la sessione e i cookie `sb-*` resterebbero: li toglie solo Clear-Site-Data.
  Oggi il sito pubblico non scrive cookie (usa solo il localStorage «carattere», della sua origine,
  che non si tocca). Da rivedere se il sito o un altro servizio sul dominio cominciano a usarli, per
  esempio per il consenso (rilievo 9).
- **Si esce solo con un modulo POST verso `/esci`: «Esci» dei gusci, della seconda verifica e
  dell'attivazione (`/accesso/mfa`, dove mancava), ed «Esci da tutti i dispositivi» in Sicurezza, con
  il campo nascosto `ovunque=1` (un altro valore vale come uscita semplice). Stesso controllo
  d'origine del proxy, risposta 303 con Clear-Site-Data; le Server Action `esciAzione` ed
  `esciOvunqueAzione` non ci sono più.** *Alternativa:* Server Action; una rotta `/esci/ovunque` a
  parte. *Motivo:* Solo la risposta di un route handler porta Clear-Site-Data al dispositivo da cui si
  esce. Un solo gestore per le uscite, che funziona anche senza JavaScript (rilievo 6).
- **Dopo un modulo POST che non passa da una Server Action (l'uscita, l'esportazione della Privacy)
  la Location del rimando porta solo il percorso (`rimandoInterno`, `src/server/rimando.ts`), mai un
  indirizzo assoluto; un percorso che non comincia con una sola barra porta alla pagina iniziale.**
  *Alternativa:* L'indirizzo assoluto costruito da `request.url`, come prima. *Motivo:* Le prove nel
  browser hanno trovato «Esci» fermo sulla pagina: in sviluppo Next scrive «localhost» anche quando
  la pagina è aperta su 127.0.0.1, per il browser è un'altra origine e la CSP (`form-action 'self'`,
  che vale anche per il rimando dopo un modulo) bloccava l'invio. Con il solo percorso il rimando
  resta sulla stessa origine.
- **Il prefetch salta il proxy completo solo se è GET o HEAD con `next-router-prefetch`; «Purpose:
  prefetch» non è più un'eccezione. Il proxy toglie sempre dalle richieste del browser `x-nonce`,
  `x-percorso` e `content-security-policy`, anche nel prefetch. `/api/archivio` si aggiunge alle rotte
  con un token proprio (`/api/mcp`, `/api/conservazione`, `/api/salute`), dove il proxy non gestisce
  la sessione.** *Alternativa:* L'eccezione nel matcher per qualunque metodo, come prima. *Motivo:* Il
  matcher di Next non guarda il metodo: un POST con l'intestazione del prefetch saltava controllo
  d'origine, CSP e sessione. Le intestazioni interne non devono arrivare dal browser (C12).
- **La CSP completa, con un nonce di 16 byte da `crypto.getRandomValues`, la scrive il proxy.
  `next.config.ts` mette `frame-ancestors 'none'` solo dove il proxy non arriva (`/_next/static`,
  `/_next/image`, `favicon.ico`, `icona`, `robots.txt`, `manifest.webmanifest`); al prefetch e ai 403
  il proxy dà una CSP sua, sempre con `frame-ancestors 'none'`. Una prova confronta la regola di
  `next.config.ts` con il matcher del proxy.** *Alternativa:* `frame-ancestors` su tutti i percorsi in
  `next.config.ts`, come nella prima versione, controllando su Vercel quale delle due CSP vince.
  *Motivo:* Senza sovrapposizione non conta l'ordine in cui la piattaforma applica le intestazioni: se
  vincesse quella di `next.config.ts`, le pagine resterebbero senza `script-src` (rilievo 10). Resta
  una conferma con curl sul dominio vero (DA_FARE_LUCA, punto 7).
- **I 403 del proxy (origine non ammessa) finiscono in un `console.warn` con metodo e percorso, senza
  origine né dati personali.** *Alternativa:* Un evento `origine_rifiutata` nel registro. *Motivo:* Il
  proxy non tocca il database, e per i 403 C9 chiedeva almeno una riga nei log.
- **Rotazione delle chiavi da Impostazioni › Chiavi di cifratura (solo amministratore con la seconda
  verifica): la pagina conta le righe per chiave e «Ricifra con la chiave attiva» riscrive tutto in
  una sola transazione. Si ferma se nel frattempo la chiave attiva è cambiata, scrive
  `chiavi_ricifrate` anche con 0 righe e mostra il comando solo se c'è qualcosa da ricifrare; senza
  chiavi configurate mostra un avviso invece di andare in errore.** *Alternativa:* Ricifrare a
  blocchi, una transazione per gruppo di righe. *Motivo:* Tutto o niente: se qualcosa va storto non
  restano righe a metà, e le righe sono poche (solo `contatti_riservati`). Così la rotazione del
  SICUREZZA.md §6 si completa (C6, per la parte della ricifratura).
- **Registro: quattro eventi nuovi, `chiavi_ricifrate`, `mfa_negata` (ogni codice sbagliato della
  seconda verifica, senza tetto: lo limita già il blocco dopo cinque), `token_rifiutato` e
  `permesso_negato`, in una sola definizione di `registra_evento` nella 0031, con 21 eventi in tutto.**
  *Alternativa:* Una seconda definizione in fondo alla 0031, come nella prima versione, oppure una
  migrazione nuova. *Motivo:* Chi legge il file non deve poter modificare la definizione sbagliata
  (rilievo 4). Resta nella 0031 perché non risulta ancora applicata da nessuna parte: si controlla
  prima di applicarla (DA_FARE_LUCA, punto 3).
- **`token_rifiutato` (MCP) con due conti. I token scritti bene ma sconosciuti si registrano al
  massimo 20 volte l'ora in tutto; quelli che esistono ma sono revocati, scaduti o di una persona non
  attiva o non interna sempre, al massimo una volta ogni 10 minuti per token. L'evento è scritto come
  sistema, con l'inizio del token e il motivo; le intestazioni malformate non si registrano.**
  *Alternativa:* Un tetto unico di 20 l'ora, come nella prima versione; un conto per persona.
  *Motivo:* Chiunque può inventare token e il registro non si cancella: agli sconosciuti serve un
  tetto comune. Con un tetto unico, 20 token inventati bastavano per usare poi un token vero revocato
  senza lasciare traccia (rilievo 5).
- **`permesso_negato` al massimo una volta ogni 10 minuti per persona, con il ruolo e il solo
  percorso (niente query né frammento, al massimo 200 caratteri). Se il registro non risponde, il
  rimando alla pagina giusta avviene lo stesso.** *Alternativa:* Il percorso con la query, come nella
  prima versione; togliere solo alcuni parametri. *Motivo:* Il registro non si cancella, e ricerche e
  filtri possono contenere nomi (rilievo 7). Il percorso intero serve solo per tornare alla pagina
  dopo l'accesso.
- **La distinta dei componenti (SBOM CycloneDX) si costruisce a ogni esecuzione di «Controlli», da
  `package-lock.json` con `--legacy-peer-deps`, subito dopo `npm ci`: artefatto `sbom-gestionale`,
  tenuto 90 giorni.** *Alternativa:* `--omit=dev`. *Motivo:* Con questo albero `--omit=dev` toglie
  anche pacchetti di produzione, zod compreso. Subito dopo `npm ci` il file c'è anche se una prova
  fallisce. Mancano una trentina di pacchetti di sviluppo arrivati solo come dipendenze «peer»
  (vite, rolldown, lightningcss e i loro binari per ogni sistema), che non vanno in produzione.

## D-051 · Sicurezza: rilievi del revisore interno e cosa resta aperto

Ogni riga: la scelta, l'alternativa scartata, il motivo. Quando la scelta è già in D-049 o D-050 la
riga dice solo l'esito e il commit.

Il primo giro di correzioni è sul ramo `gestionale-v1`: compiti A e B da 58fa00e a c9f2fb1,
correzioni dopo la revisione da f463aff a efcdb0d, più 3e94de1, trovato poi con le prove nel browser.
Un revisore interno ha letto tutto il diff, con prove e mutazioni, e ha trovato 12 problemi, uno
importante e undici minori, tutti fondati. Prima dell'integrazione sono passati tipi, lint, le prove
Vitest (2028, più una saltata), `db:prova` e il build.

- **1, importante: con una sessione vecchia il primo clic sul link d'invito o di recupero perdeva
  `token_hash` e mostrava «Sessione scaduta».** Corretto in f463aff: il proxy chiude la sessione
  vecchia e lascia passare l'indirizzo intero (D-050).
- **2: le prove «in parallelo» non provavano il lucchetto, perché PGlite fa una transazione alla
  volta.** Corretto in 326fb98: la prova registra le query (D-049).
- **3: rete e 5xx di Supabase contavano come tentativi falliti e potevano bloccare l'email.**
  Corretto in 326fb98 con `GuastoSupabase`; chiude anche C25 (D-049).
- **4: `registra_evento` era definita due volte nella 0031.** Corretto in fa66879: una definizione
  sola con 21 eventi (D-050). Resta da controllare che la 0031 non sia già applicata (DA_FARE_LUCA,
  punto 3).
- **5: il tetto unico di `token_rifiutato` si esauriva con token inventati.** Corretto in fa66879:
  due conti (D-050).
- **6: «Esci da tutti i dispositivi» era una Server Action senza Clear-Site-Data.** Corretto in
  1389e85: POST `/esci` con `ovunque=1` (D-050).
- **7: `permesso_negato` scriveva nel registro anche la query.** Corretto in 1389e85: solo il
  percorso (D-050).
- **8: i campi della password nuova accettavano 128 caratteri, la regola ne dice 72.** Corretto in
  1389e85: `maxLength` 72 (D-049).
- **9: Clear-Site-Data con "cookies" toglie i cookie di tutto il dominio, e non era scritto. Lasciato
  così, come scelta voluta, scritta in D-050 e da confermare (DA_FARE_LUCA, punto 21).**
  *Alternativa:* Togliere "cookies", l'altra correzione proposta dal revisore. *Motivo:* Se Supabase
  non risponde, solo Clear-Site-Data toglie i cookie della sessione; oggi sul dominio nessun altro
  usa cookie.
- **10: la CSP di `next.config.ts` valeva anche per le pagine, dove il proxy scrive la sua, e su
  Vercel non si sapeva quale vince.** Corretto in f463aff: la regola vale solo dove il proxy non
  arriva (D-050). Resta la conferma con curl sul dominio vero (DA_FARE_LUCA, punto 7).
- **11, c'era già prima: lo script delle migrazioni mandava la password del database senza
  verificare il certificato.** Corretto in efcdb0d (D-049).
- **12: i documenti non erano aggiornati.** Chiuso con D-049, D-050, questa voce e gli aggiornamenti
  di SICUREZZA.md, DA_FARE_LUCA.md e MODELLO_DATI.md.
- **Restano per il secondo giro di correzioni: C23 (la seconda verifica di collaboratori,
  investitori e clienti si decide con i fattori scritti nel cookie, che non sono firmati), C24
  (password cambiata dalle pagine dell'invito e del recupero con qualunque sessione), C28 (uscita da
  tutti i dispositivi, cambio password e azzeramento della MFA non chiudono i token MCP), C30 (CSP
  senza `report-to`), C13 (nessun limite di frequenza su azioni, PDF, esportazioni e caricamenti) e
  C29 (log poveri: causa degli errori persa, firma di sessione non valida senza traccia).**
  *Alternativa:* Farle in questo giro. *Motivo:* Il primo giro aveva un perimetro fissato (i compiti
  A e B e poi i rilievi del revisore), e queste lacune ne erano fuori. C25, che era nella stessa
  lista, è chiusa (D-049).
- **C31, nuova, trovata dal correttore e non corretta perché non era tra i rilievi: `esciOvunque`
  (`src/server/auth/supabase.ts`) ignora l'errore di `signOut({ scope: "global" })`.** Se in quel
  momento Supabase non risponde, le sessioni sugli altri dispositivi restano aperte ma la pagina dice
  «uscito da tutti i dispositivi»; su quello in uso Clear-Site-Data toglie lo stesso i cookie.
  Correzione proposta: `fermaSeGuasto` anche lì e, su `/esci` con `ovunque=1`, ritorno a `/sicurezza`
  con un messaggio d'errore. Va nel secondo giro con C28, che tocca la stessa uscita.

Restano aperte anche, senza un giro fissato (SICUREZZA.md, §5): C2 per i tentativi di password e di
codice fatti direttamente su Supabase Auth, che si limitano solo con la configurazione (K10, K11);
C5, la seconda verifica facoltativa per collaboratori, investitori e clienti, che è una scelta da
confermare (DA_FARE_LUCA, punto 21); C6 per le scansioni dei documenti d'identità e la politica
delle chiavi; C8; C9 per i rifiuti del database (errori 42501 senza traccia); C10; C14 per il
`no-store` delle pagine; C15 per la CSP di produzione nel browser; C18 per l'elenco delle sessioni e
la chiusura da parte dell'amministratore; C19; C20; C21 per la scansione dei segreti e i tempi di
correzione delle dipendenze; C26; C27. La configurazione (K1-K11) è in SICUREZZA.md §5.2, con i
passi in DA_FARE_LUCA.
