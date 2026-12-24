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
- **Superata da D-066** (dicembre 2026): gli scenari sono due e l'esito si giudica sul TARGET.

## D-012 · Prima casa: coefficiente 115,5 al posto di 110 (da validare)

- **Scelta:** l'imposta di registro della prima casa si calcola su rendita × 115,5, non × 110 come nel
  template. È un parametro: si cambia dal gestionale.
- **Alternative:** 110 come nel template.
- **Motivo:** per legge il 110 si applica alla rendita rivalutata del 5% (110 × 1,05 = 115,5), come il
  126 della seconda casa è 120 × 1,05. Da validare col commercialista (DA_FARE_LUCA.md).
- **Aggiornata da D-066:** il template usa già 115,5; resta da validare col commercialista.

## D-013 · Oneri finanziari e cash out

- **Scelta:** gli oneri finanziari sono un interesse semplice sul capitale impiegato (tutte le spese
  tranne provvigione di vendita e oneri) per la durata dello scenario; il cash out toglie anche la
  parte dei lavori non anticipata (acconto opere sotto il 100%). Offerta max e prezzo limite si cercano
  per bisezione, al milionesimo di euro.
- **Alternative:** interesse composto; formula chiusa per l'offerta max.
- **Motivo:** con il tasso a zero (il caso di oggi) dà gli stessi numeri del template e del test di
  accettazione; imposte con il minimo di 1.000 € e provvigioni rendono impossibile una formula chiusa.
- **Superata da D-066:** oneri solo su quello che si anticipa, offerta max e prezzo limite in forma chiusa.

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
- **Dopo:** dal 24/12/2026 il pulsante, oltre ad aprire la sessione, scrive il permesso di scegliere
  la password, che vale solo per quella sessione; scelta la password si rientra con quella nuova
  (D-077). La sessione che il link apre serve solo a questo: nel gestionale non entra (D-078).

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
- **Dopo:** la 0037 del cruscotto e la 0038 dell'integrazione di area e cruscotto non sono servite e
  restano vuote; i numeri che seguono non cambiano (D-057).
- **Dopo:** la 0039 (Renovation), la 0040 (documenti e fatture) e la 0041 (integrazione della coppia
  7) hanno usato i numeri tenuti qui (D-058, D-059, D-060). Per le integrazioni restano la 0044 e la
  0046.
- **Dopo:** area del cliente, importazione e sito sono stati costruiti senza migrazioni: lo 0042, lo
  0043 e lo 0045 non sono serviti, e nemmeno lo 0044 e lo 0046 delle integrazioni. La 0047 (D-074) è
  scritta dopo e prende il primo numero dopo quelli tenuti. Da lì in poi i numeri tenuti non si usano
  più: una migrazione nuova prende il numero dopo l'ultima scritta (la prossima è la 0048).
- **Dopo:** la 0048 è la migrazione della seconda verifica (D-076); la prossima è la 0049.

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
  Da D-054: alla scadenza solo "cache" e "cookies"; «Esci» manda "storage" anche a sessione scaduta.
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
- **Dopo:** C23 è chiusa dal 24/12/2026, con la migrazione 0048 (D-076).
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

## D-052 · Rubrica: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Rubrica solo per gli interni: ogni pagina chiama richiediInterno(). Le funzioni del server
  lasciano decidere alla RLS, e storico e collegamenti restituiscono vuoto per un contatto che chi
  chiede non vede.** *Alternativa:* Aprire la rubrica ai collaboratori, limitata ai contatti dei
  loro cantieri. *Motivo:* La 0020 ha tolto la tabella contatti a collaboratori e clienti, che
  vedono le persone del cantiere da contatti_cantiere(). Senza il controllo sul contatto, la parte
  «Dove compare» potrebbe far passare SAL o preventivi a chi non vede la persona.
- **Dati riservati: li legge e li scrive solo l'amministratore. L'amministratore vede quali ci sono,
  con le ultime 4 cifre dell'IBAN, da una join su contatti_riservati sotto la RLS della 0005: la
  pagina non carica il dato, nemmeno cifrato. Il socio sa soltanto se ci sono: «Presente» o un
  trattino per codice fiscale, IBAN e documento d'identità, con riservati_presenti() della 0035
  (D-054), e una frase che gli dice di chiederli all'amministratore.** *Alternativa:* Al socio solo
  «Se servono per un contratto o un bonifico, chiedili all'amministratore», senza dire se ci sono.
  Era la scelta del modulo, per non aggiungere una funzione eseguibile da authenticated senza la sua
  riga in FUNZIONI di test/db/permessi.test.ts, un file fuori dai suoi percorsi. *Motivo:* La
  specifica chiede che per i soci la sezione dica soltanto che i dati ci sono. L'integrazione ha
  aggiunto la funzione con la sua riga.
- **I dati riservati si decifrano solo a richiesta. «Mostra» o «Modifica» chiamano leggiRiservati, e
  la lettura finisce nel registro come esportazione_dati. Il dato in chiaro resta solo nello stato
  del componente: non è nell'HTML della pagina, nello stato dell'azione o nell'indirizzo. La
  modifica parte dai valori decifrati e un campo vuoto cancella quel dato. Se manca la chiave,
  compare un avviso chiaro.** *Alternativa:* Mostrarli sempre in chiaro all'amministratore, oppure
  un modulo di modifica che parte vuoto. *Motivo:* Così ogni volta che il dato si vede resta
  tracciato, e lo schermo non lo mostra per caso. Partire dai valori decifrati evita di cancellare
  un dato per errore.
- **Doppioni: la stessa regola degli annunci e del server MCP (stessa email, poi stesso telefono,
  poi stesso nome se i recapiti non lo smentiscono), con cercaContattoEsistente di
  src/server/annunci.ts, che cerca e non scrive niente (D-054). Se trova una persona, la pagina
  propone «Apri la scheda di X» oppure «È un'altra persona: crea comunque». In modifica non c'è
  controllo.** *Alternativa:* Una regola propria della rubrica, oppure un blocco senza la
  possibilità di creare comunque. *Motivo:* Una regola sola in tutto il gestionale. Due omonimi veri
  devono poter esistere. Il modulo provava trovaOCreaContatto in una transazione che si annullava
  sempre; l'integrazione l'ha sostituita con la sola ricerca.
- **Nessuna cancellazione definitiva dalla rubrica: archivia e rimetti in rubrica, con conferma. La
  cancellazione dei dati personali passa da Impostazioni › Privacy (link solo per l'amministratore),
  e dopo la scheda resta in sola lettura (errore «regola» a ogni scrittura).** *Alternativa:* Un
  comando Elimina nella scheda. *Motivo:* Storico, fatture, posizioni e registro devono restare
  coerenti, e la privacy ha già il suo percorso controllato.
- **Le note dei collegamenti sono trattate come dati personali: nel registro diventano «***» e la
  cancellazione privacy le svuota (migrazione 0033).** *Alternativa:* Lasciarle in chiaro nel
  registro e dopo la cancellazione. *Motivo:* Così valgono le stesse regole del testo dello storico
  (0005) e delle note della scheda (0024). Il registro non si cancella più.
- **«Dove compare» si calcola con una sola query dai dati degli altri moduli: annunci, lotti come
  delegato o custode, posizioni, cantieri come cliente o assegnatario, Renovation (cliente,
  segnalatore, incarichi), preventivi, SAL e pagamenti raggruppati, unità, gate, attività,
  checklist, movimenti di cassa raggruppati per salvadanaio, il salvadanaio della persona, varianti
  dell'impresa e una riga per i suoi prezzi nel prezziario; a parte le ultime 20 fatture, con il
  conteggio. Accanto, i collegamenti scritti a mano con ruolo e nota; lo stesso ruolo due volte
  sullo stesso oggetto è rifiutato.** *Alternativa:* Copiare questi legami nella tabella
  collegamenti con dei trigger. *Motivo:* Niente dati doppi da tenere allineati: ogni informazione
  resta nel modulo da cui viene. Cassa, varianti e prezziario sono entrati con la correzione: una
  persona presente solo nella cassa di un'operazione risultava «Non compare negli altri moduli».
- **Storico: data e ora si scrivono in ora italiana e si salvano in UTC. Si rifiutano date più di 10
  minuti nel futuro o prima del 2000. Il tipo predefinito è «chiamata». Si vedono le ultime 30 voci;
  «Mostra tutte» arriva alle 500 più recenti (MASSIMO_STORICO) e, se ce ne sono di più, lo dice.**
  *Alternativa:* Ora UTC o nessun controllo sulle date; tutto lo storico in una volta. *Motivo:* Il
  caso tipico è scrivere da telefono subito dopo una chiamata, e così una data sbagliata non sposta
  l'«ultimo contatto». Il tetto tiene leggera la scheda.
- **Ricerca: le parole devono esserci tutte (AND) in testo_ricerca; in alternativa un codice breve
  (es. AS-3) trova le persone collegate. L'ordinamento usa sql.grezzo su una mappa fissa (ORDINI).**
  *Alternativa:* sql.colonna per l'ordinamento. *Motivo:* sql.colonna rifiuta le espressioni come
  lower(c.nome). La mappa fissa non accetta niente da fuori: la chiave arriva dall'URL ma è
  controllata.
- **Il link WhatsApp compare solo per i cellulari italiani (3xx) o per i numeri con prefisso
  internazionale.** *Alternativa:* Il link per ogni numero di telefono. *Motivo:* Con i fissi il
  link non funziona e confonde, soprattutto su telefono.
- **I comandi verso gli altri moduli dipendono da categorie e dati: per soci e investitori Scheda
  investitore e, se la scheda si può modificare, Nuova posizione (con ?contatto=ID); per agenti,
  venditori e contatti di un annuncio «Immobili in Pipeline» (/mercato?contatto=ID) e, se un suo
  annuncio è da chiamare, «Da chiamare»; per delegati e custodi «Aste» (/aste?contatto=ID). Le
  fatture sono in elenco senza link di riga, finché il modulo Fatture non ha la pagina
  /fatture/[id].** *Alternativa:* La ricerca per nome su /mercato (?q=nome) e /aste senza filtro,
  come nella prima versione; il link verso /fatture/[id] subito. *Motivo:* Il filtro per id non
  mescola gli omonimi e non perde gli annunci scritti con un altro nome (D-054). Un link verso una
  pagina che non c'è porterebbe a un 404.
- **Le tendine «Riguarda» e «Collega a…» elencano al massimo 500 immobili, 500 operazioni e 500
  cantieri, i più recenti (MASSIMO_RIFERIMENTI_PER_TIPO), e il gruppo pieno lo dice («Immobili (500
  più recenti)»). Si caricano solo se la scheda si può modificare.** *Alternativa:* Un tetto unico
  di 1500 righe, con gli immobili per primi. *Motivo:* Ogni annuncio e ogni lotto crea un immobile:
  con il tetto unico, superati i 1500 immobili sparivano in silenzio tutte le operazioni e tutti i
  cantieri.
- **In SezioneDocumenti il tipo predefinito è «identita» per l'amministratore e «altro» per i soci.
  Per le schede di persone i cui dati sono stati cancellati non si caricano documenti.**
  *Alternativa:* Lo stesso tipo predefinito per tutti. *Motivo:* Lo chiede il compito. Che i soci
  leggano le scansioni dei documenti d'identità dipende dalla policy dei documenti
  (documenti_interni, 0005): è una scelta di Luca (DA_FARE_LUCA, punto 21).

## D-053 · Sopralluogo: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Ogni foto passa dal link firmato (preparaCaricamento, invio diretto dal browser,
  confermaCaricamento), anche quelle piccole, dopo essere stata ridotta nel telefono (lato lungo
  2400 px, JPEG), senza i dati di posizione dello scatto.** *Alternativa:* caricaDocumento fino a 4
  MB attraverso il server e il link firmato solo per le foto grandi; caricamento senza JavaScript.
  *Motivo:* Solo l'invio diretto con XMLHttpRequest mostra l'avanzamento; un'azione del server non
  lo mostra. Evita poi il limite di 4 MB delle azioni e il passaggio della foto dal server. Il
  caricamento senza JavaScript non regge più foto per volta, sempre per il limite di 4 MB: al suo
  posto c'è un messaggio.
- **Coda delle foto una alla volta, ognuna confermata prima della successiva. La foto resta nel
  telefono (IndexedDB) finché non è confermata e, dopo l'invio, accanto c'è la ricevuta: alla
  riapertura si riparte dalla conferma. Dopo un errore di rete si riprova da soli dopo 2, 5, 15 e 30
  secondi, poi ogni minuto, senza fermarsi mai; dopo una conferma rimasta senza risposta si
  aspettano almeno 20 secondi. Solo un vero rifiuto ferma la foto: si decide a mano se riprovarla
  («Riprova le N foto ferme» le riprende tutte) o toglierla, con una conferma. Le foto scattate
  prima che la pagina sia pronta entrano comunque in coda.** *Alternativa:* Caricamento in
  parallelo; nessuna memoria locale; fermare la foto dopo qualche errore di rete. *Motivo:* Con una
  sola tacca di rete nessuna foto deve andare persa, e quando il segnale torna (uscendo da una
  cantina) le foto devono ripartire senza che nessuno le tocchi. In parallelo le foto si contendono
  la poca banda e falliscono tutte insieme. La ricevuta salvata e l'attesa dopo la conferma evitano
  un secondo documento per la stessa foto.
- **Il caricamento continua cambiando pagina nel gestionale: c'è un motore per persona e
  sopralluogo, che vive quanto la scheda del browser (_lib/registro.ts). Tornando, la pagina ritrova
  lo stesso motore; la rete che torna e la pagina di nuovo in primo piano fanno ripartire le foto;
  chiudere o ricaricare la scheda con foto da caricare chiede conferma. Su /sopralluogo si vedono le
  foto rimaste sul telefono, sopralluogo per sopralluogo, con «Apri e carica» e «Togli».**
  *Alternativa:* Fermare il caricamento uscendo dalla pagina, oppure intercettare i link interni con
  una conferma. *Motivo:* Il comando principale di un sopralluogo concluso porta alla scheda
  immobile, e le foto non devono fermarsi lì senza avviso. Un motore nuovo rileggerebbe dal telefono
  anche la foto ancora in viaggio e la caricherebbe due volte.
- **Foto e bozze sul telefono sono di chi le ha fatte: ogni foto in IndexedDB porta l'id della
  persona e il codice dell'immobile, e ognuno vede solo le sue; la bozza del taccuino in
  localStorage (ragoni:sopralluogo:<persona>:<sopralluogo>) tiene solo i campi non ancora salvati.
  Le foto si tolgono alla conferma e comunque dopo 14 giorni, le bozze al salvataggio e comunque
  dopo 7.** *Alternativa:* Foto e bozze per sopralluogo, di chiunque, senza scadenza. *Motivo:* Un
  altro interno sullo stesso telefono non deve vedere il lavoro del primo né caricarlo a suo nome.
  Sono dati personali (foto di occupanti, «Chi c'era») e restano il meno possibile. Che cosa succede
  all'uscita e alla scadenza della sessione è in D-054.
- **Un solo sopralluogo in corso per immobile, imposto dal database con un indice unico parziale.
  Chi lo inizia mentre un altro è già in corso riprende quello; per riaprire un concluso non ci
  devono essere altri sopralluoghi in corso.** *Alternativa:* Più sopralluoghi in corso sullo stesso
  immobile; controllo solo nella pagina. *Motivo:* Due soci nello stesso appartamento lavorano sullo
  stesso sopralluogo: le voci della check list si uniscono una per una, senza sovrascriversi. Il
  controllo nella sola pagina non regge due tocchi nello stesso momento.
- **La check list rapida si salva nel jsonb verifiche della 0006 con chiave, esito (ok,
  da_verificare, ko) e valore breve (per esempio «Da rifare»). Si salva da sola voce per voce.**
  *Alternativa:* Una tabella o colonne nuove; salvare tutto il modulo a ogni tocco. *Motivo:* Niente
  tabelle nuove. La scheda immobile conta già le voci «da guardare» dagli esiti. Salvare voce per
  voce evita che due persone si cancellino a vicenda; le verifiche scritte prima o da Claude restano
  intatte.
- **Le foto del sopralluogo le vedono solo gli interni: documenti senza cantiere né operazione, con
  tutte le visibilità a false.** *Alternativa:* Mostrarle anche a collaboratori e clienti che vedono
  il bene tramite un cantiere. *Motivo:* Il sopralluogo è una valutazione interna e la sua tabella è
  solo degli interni. Rendere visibile una foto a un cliente resta una scelta da fare dai documenti.
  È provato che il tecnico e il cliente del cantiere vedono l'immobile ma non le foto.
- **Una conclusione ripetuta senza ora scritta lascia la fine della prima volta. Le ore si scrivono
  e si leggono nell'ora di Roma, e si correggono dopo con «Correggi». Se l'inizio è di un altro
  giorno (dopo una riapertura), «Concludi» mostra anche il campo Inizio, con un avviso sulla durata.
  «Correggi» non richiude un sopralluogo che intanto qualcuno ha riaperto: risponde «Il sopralluogo
  è stato riaperto: ricarica la pagina.»** *Alternativa:* Scrivere ogni volta adesso come ora di
  fine; correggere senza guardare se è ancora concluso. *Motivo:* Con una risposta persa e un nuovo
  invio l'ora di fine non deve spostarsi in avanti, e la durata non deve contare la notte tra due
  visite. Chi corregge non deve chiudere il lavoro di un altro.
- **«Ultimi visti» sono gli immobili dei sopralluoghi conclusi più recenti, esclusi quelli con un
  sopralluogo in corso, che stanno già in testa.** *Alternativa:* La cronologia delle schede aperte
  nel gestionale. *Motivo:* Si ricava dai dati che ci sono già, è uguale per tutti i soci e non
  richiede di tracciare la navigazione.
- **«Chi c'era» è testo libero con suggerimenti da toccare (la squadra, l'agente, il custode). Nel
  registro compare come «***».** *Alternativa:* Collegamenti a contatti della rubrica. *Motivo:* Sul
  posto ci sono anche persone che non sono in rubrica. È un dato personale, quindi va nascosto nel
  registro come chiede D-045.

## D-054 · Integrazione di rubrica e sopralluogo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

Rubrica e sopralluogo, rivisti e corretti in c4ab7f2, sono entrati nel resto del gestionale con
cd5bc94 (prima un'istantanea, eeabbc7) e con la migrazione
`0035_gestionale_integrazione_rubrica_sopralluogo.sql`. Un revisore interno ha letto l'integrazione,
con prove e mutazioni, e ha trovato otto problemi, uno importante e sette minori: sono corretti
tutti, il numero della migrazione con il cambio di nome. Prima del commit sono passati tipi, lint,
2104 prove Vitest, `db:prova`, il build e 17 prove nel browser, dal computer e dal telefono.

- **Clear-Site-Data in due. A ogni uscita chiesta dalla persona (POST `/esci`, anche «Esci da tutti
  i dispositivi») `"cache", "cookies", "storage"`; quando il proxy chiude una sessione scaduta solo
  `"cache", "cookies"`, e i cookie della sessione li toglie uno per uno. Se la sessione è già
  scaduta, o è stata chiusa da un'altra scheda, «Esci» lo risponde il proxy (`uscitaSenzaSessione`
  in `src/proxy.ts`), sempre con "storage": 303 verso `/accesso?esito=uscito`; con `ovunque=1` verso
  `/accesso?motivo=scaduta&da=%2Fsicurezza` (o `/accesso?da=%2Fsicurezza` se la sessione non c'era
  più), perché senza sessione le altre non si chiudono e dopo l'accesso si torna a Sicurezza per
  ripetere l'uscita. Il controllo d'origine viene prima: da un'altra origine resta il 403, senza
  pulizia.** *Alternativa:* "storage" anche alla scadenza, come in D-050; a sessione scaduta
  rimandare anche «Esci» all'accesso senza "storage", come nell'istantanea eeabbc7. *Motivo:* Alla
  scadenza nessuno ha chiesto di uscire, e chi ha lavorato a lungo senza rete deve ritrovare le foto
  (IndexedDB, fino a 14 giorni) e le bozze del taccuino (localStorage, fino a 7 giorni) dopo essere
  rientrato: le rivede solo chi le ha fatte (D-053). Chi preme «Esci» ha appena letto che foto e
  bozze si cancellano: rimandarlo all'accesso senza "storage" le lasciava sul telefono (il rilievo
  importante del revisore). Eccezione scritta in SICUREZZA.md, V14.3.1 e V14.3.3, che passano a
  Parziale.
- **Prima di ogni uscita («Esci» del guscio, dal computer e dal menu del telefono; «Esci da tutti i
  dispositivi»; «Esci» della seconda verifica e dell'attivazione) la pagina conta le foto non
  caricate e le bozze di chi esce (`ModuloUscita`, `src/ui/guscio/ModuloUscita.tsx`). Se ce ne sono,
  si apre il dialogo delle altre conferme (`FinestraDialogo`, estratta da `src/ui/Dialogo.tsx`):
  quante sono, che uscendo si cancellano, i sopralluoghi da aprire, «Aspetta» ed «Esci lo stesso».
  Senza lavoro in sospeso si esce subito; senza JavaScript il modulo va dritto a POST `/esci`, come
  prima. Se il conteggio non risponde in 3 secondi o va in errore, anche perché la memoria delle
  foto non si apre, il dialogo compare lo stesso e dice che non è stato possibile controllare.**
  *Alternativa:* Bloccare l'uscita finché non è tutto caricato; uscire senza avvisare quando il
  conteggio non riesce. *Motivo:* Uscire deve sempre riuscire e cancellare (telefono perso, prestato
  o condiviso); l'avviso evita di perdere lavoro per distrazione. Meglio un dialogo in più che foto
  perse senza avviso: in un browser dove IndexedDB non si apre mai, il dialogo compare a ogni
  uscita.
- **Un solo lettore del lavoro sul telefono, `src/lib/sul-telefono.ts` (nome del database, formato e
  scadenze di foto e bozze, conteggio, testi dell'avviso, indicatore dei caricamenti), e una sola
  lista dei campi del taccuino, `src/lib/campi-taccuino.ts`. Li usano il guscio e il sopralluogo.**
  *Alternativa:* Il guscio importa dalle pagine del sopralluogo; due liste dei campi. *Motivo:* Il
  guscio non dipende da un modulo, e il conteggio prima di «Esci» vede le stesse bozze che il
  sopralluogo recupera. Con due liste, una bozza con soli campi sconosciuti risultava da salvare per
  7 giorni senza niente da salvare.
- **Telefono condiviso: si contano solo foto e bozze di chi esce, ma "storage" cancella quelle di
  tutti. Il dialogo lo dice sempre, con una frase fissa: «Se questo telefono lo usano anche altre
  persone, uscendo si cancellano anche le loro foto e bozze non inviate.»
  (`AVVISO_TELEFONO_CONDIVISO`). Con il solo lavoro di altri il dialogo non compare e si esce
  subito. Per i sopralluoghi, un telefono per persona (DA_FARE_LUCA, punto 21).** *Alternativa:*
  Contare anche il lavoro degli altri e avvisare; cancellare solo il lavoro di chi esce, senza
  "storage"; scriverlo solo nei documenti. *Motivo:* Clear-Site-Data svuota la memoria del sito per
  intero, non per persona, ed è quello che chiede V14.3.1. Contare il lavoro degli altri vorrebbe
  dire leggere dati che non sono di chi esce: anche solo il numero dice chi ha lavorato su quel
  telefono.
- **Nel guscio, sotto l'intestazione, «N foto in caricamento» (`FotoInCaricamento`), con il
  collegamento al sopralluogo. Compare quando le foto di chi è entrato salgono in sottofondo e si è
  su un'altra pagina, non sulla pagina di quel sopralluogo. Lo alimenta il registro dei motori del
  sopralluogo (`annunciaCaricamenti`); il contenitore `role="status"` c'è sempre e resta vuoto senza
  caricamenti.** *Alternativa:* Nessun indicatore fuori dal modulo; un evento su `window`. *Motivo:*
  Chi cambia pagina sa che le foto stanno ancora salendo, prima di chiudere la scheda o di uscire.
  Il guscio non dipende dal sopralluogo e l'annuncio arriva ai lettori di schermo. Conta solo i
  motori accesi in quella scheda: le foto rimaste sul telefono dopo una ricarica le mostra
  `/sopralluogo`.
- **I soci sanno se codice fiscale, IBAN e documento d'identità di una persona ci sono, mai il dato
  né le ultime cifre dell'IBAN: `riservati_presenti(uuid)` (0035) dà tre sì o no, è
  `security definer` e risponde solo con `e_interno()`, quindi con la seconda verifica e il canale
  del server; niente ad `anon`, e la sua riga in `FUNZIONI` di `test/db/permessi.test.ts`. La scheda
  la chiama solo per chi non è amministratore; l'amministratore vede come prima quali ci sono, con
  le ultime quattro cifre dell'IBAN. La firma è quella della prima stesura della 0033
  (`create or replace`).** *Alternativa:* Al socio solo «chiedili all'amministratore», come nel
  modulo (D-052); un solo sì o no; una colonna in `contatti`. *Motivo:* Per un contratto o un
  bonifico il socio deve sapere quale dato manca e va raccolto, e sapere che c'è non dice niente del
  dato: D-007 resta, il dato lo vede solo l'amministratore. Con la stessa firma, dove la prima
  stesura fosse già passata la funzione si riscrive uguale invece di fallire.
- **La conferma di un caricamento diretto si può ripetere (`confermaCaricamento`,
  `src/server/documenti.ts`). Ordine: firma della ricevuta, persona, scheda già salvata con lo
  stesso id e lo stesso percorso (risponde con il suo id, anche a ricevuta scaduta), scadenza, file,
  inserimento. Se due conferme arrivano insieme, il doppione su `documenti_pkey` o
  `documenti_percorso_key` risponde con l'id. Se la conferma è rifiutata, il file si toglie subito
  solo se non è di nessuna scheda: lo chiede col ruolo di servizio (`fileDiUnaScheda`:
  `documenti.percorso`, oppure una riga del registro per quell'id), e nel dubbio lo lascia alla
  pulizia notturna. `leggiRicevuta` dice l'id e la scadenza di una ricevuta, senza controllarne la
  firma: il sopralluogo non ne conosce più il formato.** *Alternativa:* Lasciare la difesa al solo
  sopralluogo; togliere sempre il file quando la conferma è rifiutata, come prima. *Motivo:* Una
  conferma ripetuta (rete caduta prima della risposta) toglieva il file e lasciava la scheda con il
  link rotto. Un collaboratore tolto dal cantiere tra due conferme non rilegge più la scheda: prima
  si cancellava il file di una scheda valida (rilievo del revisore). La firma la controlla chi
  scrive, `confermaCaricamento`; una ricevuta falsa inganna solo il telefono di chi la falsifica.
- **La pulizia notturna (`/api/conservazione`) toglie dall'archivio i file mandati con il link
  firmato e mai confermati: più vecchi di un giorno, con il percorso dei documenti, senza scheda e
  senza righe del registro per quel documento; al massimo 200 per notte (tetto 1000 nell'SQL), i più
  vecchi prima. Li sceglie il database con `file_mai_confermati` (0035, `security definer`,
  eseguibile solo dal ruolo di servizio), li toglie l'API dello Storage (`togliFileMaiConfermati`).
  Se non riesce, la conservazione del database resta fatta, la risposta è 200 con
  `fileMaiConfermati: "non_riuscito"` e nei log c'è una riga con il solo nome dell'errore.**
  *Alternativa:* Lasciarli; cancellare le righe di `storage.objects`, che lascerebbe i file nel
  deposito; elencare dallo Storage e confrontare nel server, con molte chiamate; rispondere 500.
  *Motivo:* Nessuno li vede più, ma possono contenere dati personali (foto di occupanti, documenti).
  Un giorno di margine copre i 15 minuti della ricevuta e le 2 ore del link di caricamento; il
  registro protegge i file delle schede tolte a mano. Il messaggio dell'errore può contenere i
  percorsi, cioè nomi di file: nei log va solo il nome. Un 500 segnalerebbe come fallita una pulizia
  del database riuscita. Chiude in parte C13 e C26 di SICUREZZA.md.
- **I doppioni della rubrica si cercano con `cercaContattoEsistente` (`src/server/annunci.ts`), la
  ricerca a ranghi estratta da `trovaOCreaContatto`, che la usa: stessa email, poi stesso telefono,
  poi stesso nome se i recapiti non lo smentiscono. Non scrive niente. `cercaDoppioneContatto` della
  rubrica tiene la sua firma, e `categorie` non si usa più (lo dice il commento).** *Alternativa:*
  `trovaOCreaContatto` in una transazione che si annulla sempre, come nel modulo (D-052). *Motivo:*
  Una ricerca non deve poter scrivere, nemmeno per un attimo, e la regola resta una per gestionale,
  rubrica e server MCP.
- **Dalla scheda della rubrica, «Immobili in Pipeline» apre `/mercato?contatto=ID` (gli annunci di
  cui la persona è il contatto) e «Aste» apre `/aste?contatto=ID` (i lotti, vivi e in watchlist, di
  cui è delegato o custode). L'id si controlla con `eId`: un valore non valido si ignora. Il filtro
  mostra il nome della persona, o «persona non trovata».** *Alternativa:* La ricerca per nome
  (`/mercato?q=nome`), come nel modulo. *Motivo:* Il nome trova gli omonimi e perde gli annunci
  scritti con un altro nome. Il filtro sta nell'indirizzo come gli altri, e la RLS decide che cosa
  si vede.
- **Nella scheda immobile un sopralluogo in corso si legge «In corso»; dei conclusi c'è l'orario,
  per esempio «Dalle 09:30 alle 11:00», nell'ora di Roma (`statoSopralluogo` e `orarioSopralluogo`
  in `immobili/valori.ts`).** *Alternativa:* «Senza giudizio», com'era. *Motivo:* Il giudizio manca
  perché la visita non è finita. Sono funzioni pure, provate senza browser.
- **La migrazione dell'integrazione è la `0035_gestionale_integrazione_rubrica_sopralluogo.sql`. È
  stata scritta come 0038 e rinominata prima del commit finale: cambia solo la prima riga di
  commento. La 0038 resta per l'integrazione di area dell'investitore (0036) e cruscotto (0037).**
  *Alternativa:* Tenere la 0038, il numero con cui era stata scritta, e dare un altro numero
  all'integrazione di area e cruscotto, spostando Renovation e i moduli dopo. *Motivo:* D-046 lascia
  la 0035 alle correzioni di questa coppia, subito dopo 0033 e 0034, e la 0038 a quelle della coppia
  dopo: con la 0038 presa adesso, l'integrazione di area e cruscotto non avrebbe più un numero tra
  la 0037 e la 0039. Il nome 0038 è stato sul ramo in due commit, l'istantanea eeabbc7 e i
  documenti di sicurezza 06549cd, con lo stesso contenuto; il controllo del punto 3 di DA_FARE_LUCA
  guarda anche questo. Così D-046 resta com'è.
- **Il commit 89a018c del primo giro di sicurezza («le funzioni della rubrica (0033) nella matrice
  dei permessi») non è entrato nel ramo: dava una riga di `FUNZIONI` a `riservati_presenti` e
  `contatto_eliminabile` della prima stesura della 0033, che la 0033 finale non ha più.**
  *Alternativa:* Tenerlo e adattarlo. *Motivo:* Le righe avrebbero provato funzioni che non
  esistono, e la prova sarebbe fallita. `contatto_eliminabile` non c'è più; `riservati_presenti` è
  tornata con la 0035, con una riga nuova (chi: socio).
- **Sempre dall'integrazione del primo giro: dopo un modulo POST che non passa da una Server Action,
  il rimando porta solo il percorso (`rimandoInterno` in `src/server/rimando.ts`, 3e94de1, D-050).
  Le uscite con l'avviso restano moduli POST verso `/esci` e passano da lì.** *Alternativa:*
  L'indirizzo assoluto costruito da `request.url`, come prima. *Motivo:* Con l'indirizzo assoluto le
  prove nel browser trovavano «Esci» fermo sulla pagina, perché la CSP bloccava il rimando verso
  un'origine diversa; ora le prove delle uscite passano dal computer e dal telefono.
- **Il secondo giro di correzioni di sicurezza (C13, C23, C24, C28, C29, C30, C31 di SICUREZZA.md)
  si fa dopo gli ultimi moduli, non subito. La sua migrazione prenderà il primo numero libero in
  quel momento: con la numerazione di D-046, la 0047.** *Alternativa:* Farlo adesso, prima della
  coppia di area dell'investitore e cruscotto. *Motivo:* Il brief chiede «prima tutti i moduli in
  piedi e funzionanti, poi la profondità». Nessuna di queste lacune è di gravità alta (C23 lo
  diventerebbe se fallisse il controllo del punto 16 nel §7 di SICUREZZA.md), e C13 è già chiusa in
  parte con la pulizia notturna dei file. Il secondo giro tocca `src/proxy.ts` e l'accesso, che le
  integrazioni dei moduli toccano ancora: dopo, non si scontrano. Un numero riservato a un modulo o
  a un'integrazione non va preso.
- **Dopo:** il secondo giro è cominciato il 24/12/2026 dalla seconda verifica (C23, D-076). La sua
  migrazione è la 0048: la 0047 l'aveva già presa D-074. Poi C24 (D-077), C38 (D-078) e C39
  (D-079), senza migrazioni.

Restano aperti, senza un giro fissato: due schede del browser sullo stesso sopralluogo hanno due
motori e possono caricare due volte la stessa foto (servirebbe un lucchetto tra le schede, Web
Locks); la galleria rifirma i link di tutte le foto a ogni rilettura, una volta per giro di
caricamento (`linkFoto`); se la sessione scade e un'altra persona entra dalla stessa scheda senza
ricaricarla, i motori della prima possono caricare le sue foto a nome della seconda (SICUREZZA.md,
C32); con la sessione già scaduta «Esci da tutti i dispositivi» non chiude le altre sessioni (C31);
`FotoInCaricamento` non ha prove, perché Vitest gira senza DOM; i soci leggono le scansioni dei
documenti d'identità caricate in Documenti (DA_FARE_LUCA, punto 21); manca la verifica che la prima
stesura della 0033 o della 0034 non sia stata applicata a staging o a produzione (DA_FARE_LUCA,
punto 3); non c'è un manuale per chi usa il gestionale, dove scrivere la regola del telefono
condiviso.

## D-055 · Area dell'investitore: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

L'area degli investitori (`src/app/area`, `src/server/moduli/area.ts`, migrazione
`0036_gestionale_area.sql`) segue la specifica del ramo `area-riservata` (D-030). È stata costruita,
rivista e corretta in 38086b6: il revisore ha trovato nove problemi minori, corretti tutti. Poi è
entrata nel resto del gestionale (D-057). L'integrazione ha aggiunto il numero degli avvisi nel
menu, la pagina d'errore e «Pagina non trovata» nella lingua della persona, la casella del diario e
la scelta della persona per i documenti: le righe qui sotto dicono già come funziona ora.

- **Una partecipazione è «aperta» finché il suo rendiconto non è concluso: rimborsata, chiusa,
  oppure tutto restituito senza incassi ancora da ricevere. Lo stato dell'operazione non conta.**
  *Alternativa:* Lo stato dell'operazione (in lavori, in vendita, chiusa). *Motivo:* L'investitore
  conta le sue partecipazioni. Un'operazione può essere in vendita con il capitale già rientrato, o
  chiusa con un incasso ancora da registrare.
- **Il capitale investito oggi è il versato meno il rimborsato delle partecipazioni aperte, preso
  dai movimenti registrati. Il calcolo lo confronta con il versato meno il rientrato di tutte le
  partecipazioni e con il capitale dei contratti aperti (`numeriPanoramica`, campo `verifica`).
  L'investitore non vede il confronto: lo vedono gli interni nella sua scheda, solo quando non torna
  (`VerificaArea`, D-057).** *Alternativa:* Il capitale dei contratti; un allarme all'investitore.
  *Motivo:* La specifica vuole cifre prese solo dai movimenti. Un movimento mancante è un problema
  nostro, da sistemare nel gestionale.
- **Prossimo incasso. Per i prestiti, le rate del contratto ancora da pagare, con data e importo
  esatti e i due scenari uguali. Per le altre formule, il rientro stimato nel mese di rientro (o di
  chiusura): il rimborso stimato più l'utile o gli interessi da ricevere. A parità di data viene
  prima l'incasso certo. Accanto al nome dell'operazione c'è il codice.** *Alternativa:* Solo le
  stime, anche per i prestiti. *Motivo:* In un prestito a tasso fisso data e importo sono nel
  contratto; per le quote serve la stima, con i due scenari.
- **Risultato previsto. Un prestito senza stime conta gli interessi del contratto ancora da pagare,
  con la nota «Per i prestiti senza stima contano gli interessi del contratto ancora da pagare.».
  Una quota senza stima compare nella riga «Senza stima, per ora», mai come zero. Quando peggiore e
  target coincidono, una riga dice perché («I due scenari coincidono perché importi e date sono
  fissati dal contratto.»), anche accanto alla nota del contratto.** *Alternativa:* Escludere queste
  partecipazioni dal totale senza dirlo; togliere la riga dei due scenari quando c'è già la nota del
  contratto, come proponeva il revisore. *Motivo:* Niente zeri finti né numeri senza fonte: è la
  regola 2 della specifica, presa alla lettera.
- **Gli avvisi sono righe della tabella `avvisi`, scritte solo dai trigger del database: pagamento,
  unità venduta, avanzamento dei lavori. La riga tiene il fatto e i numeri; la frase si compone
  nella lingua di chi legge. «Letto» vale per il singolo avviso. Il numero degli avvisi da leggere
  compare nel menu, accanto ad «Avvisi» (D-057).** *Alternativa:* Calcolarli dai flussi a ogni
  apertura; salvare il testo già scritto. *Motivo:* Lo storico resta stabile, e l'avviso nasce
  qualunque sia la via di registrazione: gestionale, MCP, importazioni.
- **Lavori: al massimo un avviso al giorno per persona (aggiornato se nello stesso giorno cambia
  ancora), e il primo solo quando i lavori superano lo 0%. Le vendite avvisano chi ha una posizione
  attiva nell'operazione. I pagamenti avvisano chi ha una posizione non in bozza. I versamenti non
  avvisano. L'avviso nasce per il contatto, ma lo legge solo chi entra con il ruolo di
  investitore.** *Alternativa:* Un avviso a ogni modifica di un'attività. *Motivo:* Tono calmo,
  senza raffiche. L'avviso c'è già quando la persona riceve l'accesso.
- **Avvisi via email: si salva solo la scelta della persona (`profili.avvisi_email`, con
  `imposta_miei_avvisi_email`), e la pagina dice che per ora gli avvisi arrivano solo nell'area. Non
  parte nessuna email.** *Alternativa:* Inviarle da subito. *Motivo:* Il servizio di posta non è
  ancora scelto, e il modulo non poteva usare servizi esterni. La scelta resta salvata per quando ci
  sarà (DA_FARE_LUCA, punto 4).
- **Gli aggiornamenti dal cantiere vengono da una colonna nuova, `diario.visibile_investitori`, che
  possono mettere a vero solo gli interni. L'area mostra giorno e testo delle ultime 20 voci; foto e
  presenze restano interne. La casella «Visibile agli investitori» nel diario l'ha aggiunta
  l'integrazione (D-057).** *Alternativa:* Riusare `visibile_cliente`; una tabella nuova. *Motivo:*
  Il cliente di Ragoni Renovation e l'investitore sono pubblici diversi, e il modulo doveva evitare
  tabelle nuove.
- **Documenti: `documenti_investitore` più stretta. Il documento di un'operazione legato a una
  persona lo vede solo lei; quello senza persona lo vedono tutti gli investitori dell'operazione
  (posizione non in bozza); i documenti personali senza operazione solo il titolare; quelli
  d'identità mai. Chi carica sceglie la persona e il server controlla la scelta (D-057). Le foto
  stanno nella scheda dell'operazione, con la fase (prima, durante, dopo) presa dalla data della
  foto rispetto alle date dei lavori.** *Alternativa:* La policy della 0007. *Motivo:* In
  un'operazione con più investitori il contratto dell'uno non deve vederlo l'altra. Le prove sul
  database lo verificano.
- **Profilo in sola lettura, con «Scrivici» per far correggere i dati. Il codice fiscale compare
  solo come «Registrato» o «Non registrato», l'IBAN solo con le ultime tre cifre (•••• 123), da
  `area_mio_profilo()`. Nel profilo ci sono anche «Cambia password» ed «Esci da tutti i
  dispositivi»: un modulo verso POST `/esci` con `ovunque=1` (`ModuloUscita`), dentro un dialogo di
  conferma.** *Alternativa:* Mostrare o lasciar modificare i dati riservati; un'azione del server
  apposta per uscire ovunque. *Motivo:* Nessun dato riservato esce dal database. Si riusa il flusso
  d'uscita che c'è già, e un'azione che non si annulla chiede conferma.
- **La richiesta dei propri dati (GDPR, articoli 15 e 20) è un evento `richiesta_dati` nel registro,
  per l'investitore e per il cliente. Al massimo una al giorno per persona: il contatore
  (`consuma_frequenza`) lo tiene il ruolo di servizio, l'evento lo scrive la persona con i suoi
  permessi. Alla persona si risponde sempre con la stessa conferma. Se l'evento non si scrive, il
  contatore torna libero e la persona può riprovare subito. Non parte nessuna email.**
  *Alternativa:* Un'email all'amministratore; una tabella delle richieste; nessun limite. *Motivo:*
  Niente tabelle nuove né email. Il registro non si altera, e un doppio clic o uno script non lo
  riempiono. L'amministratore trova le richieste con il comando rapido del registro (D-057).
- **Filtri di movimenti e documenti. Nell'indirizzo c'è il codice dell'operazione
  (`?operazione=AS-003&tipo=interessi`); nell'etichetta il Comune, con il codice solo se il Comune
  si ripete. Le scelte sono radio in un modulo GET (`FiltriScelte`): una fermata di Tab per gruppo,
  le frecce tra le scelte, l'indirizzo che cambia con `router.replace`. Senza JavaScript c'è il
  pulsante «Mostra».** *Alternativa:* L'id o uno slug nell'indirizzo; pulsanti-collegamento.
  *Motivo:* Un indirizzo leggibile e stabile, che non rivela più di quanto mostra la pagina, e i
  radio si usano bene da tastiera, come chiede la specifica.
- **Panoramica. Il caricamento è un Suspense dentro la pagina: scheletri e riga «Carichiamo i tuoi
  dati» compaiono dopo 300 ms. Un errore si annuncia nella lingua della persona, con «Riprova» e
  «Scrivici». Nessun «ultimo aggiornamento riuscito».** *Alternativa:* `loading.tsx` ed `error.tsx`
  della cartella. *Motivo:* Una pagina veloce non lampeggia, e non si mostrano mai cifre vecchie
  come attuali. Ora `error.tsx` dell'area c'è, per le altre pagine (D-057); `loading.tsx` no.
- **Il cliente che apre `/area` va a `/area/cantiere`. Il profilo è lo stesso per investitore e
  cliente.** *Alternativa:* Una panoramica vuota per il cliente. *Motivo:* Lo chiede la specifica:
  il cliente di Ragoni Renovation ha la sua area. La pagina `/area/cantiere` arriva con l'area del
  cliente (coppia 8): fino ad allora non c'è.

Restano aperti: il contatore delle richieste che torna libero non ha una prova; dei filtri a radio,
nel browser si prova solo il tipo dei movimenti (`e2e/investitore.spec.ts`), non la tastiera né il
filtro dei documenti; la pagina del cliente non c'è ancora.

## D-056 · Cruscotto: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

Il cruscotto (`src/app/(interno)/page.tsx`, `src/app/(interno)/_cruscotto/`,
`src/server/moduli/cruscotto.ts`) è la pagina iniziale di amministratori e soci. È stato costruito,
rivisto e corretto in 38086b6. Il revisore ha trovato due problemi importanti (la tabella delle
offerte allargava la pagina oltre lo schermo; nei mezzi riquadri i dati stavano su due colonne) e
sette minori. Sono corretti i due importanti e sei minori. Il settimo, i collegamenti a `/scadenze`
e `/fatture/<id>` che rispondono «pagina non trovata», è una dipendenza dai moduli della coppia 7 e
si prova con la sua integrazione (ultima riga qui sotto). Resta anche una scelta: la tabella di ROI
e ROE scorre di lato tra 1024 e circa 1200 px. Il cruscotto non ha una migrazione (la 0037 non c'è)
e all'integrazione non è cambiato (D-057).

- **Nessuna migrazione: `datiCruscotto` legge con `comeUtente` le tabelle e la vista `scadenzario`
  che ci sono già.** *Alternativa:* Una vista o una funzione SQL apposta. *Motivo:* Valgono le RLS
  di ogni tabella e non c'è schema nuovo da mantenere; una funzione `security definer` le avrebbe
  scavalcate.
- **Una sola transazione per pagina, con le letture una dopo l'altra.** *Alternativa:* Letture in
  parallelo su più connessioni. *Motivo:* Il pool ha al massimo 4 connessioni, e così tutti i numeri
  vengono dalla stessa fotografia dei dati.
- **Chi non è interno riceve un cruscotto vuoto (`cruscottoVuoto`) senza nessuna lettura, oltre al
  rimando di `richiediInterno`.** *Alternativa:* Solo `richiediInterno` e le RLS. *Motivo:* Difesa
  in profondità: collaboratori e clienti leggono il loro cantiere, budget e contratto compresi. Le
  prove lo verificano per ogni ruolo, per chi non ha ancora dato il secondo codice e per chi è
  disattivato.
- **Scadenze: di norma da oggi a 7 giorni, con `?entro=30` 30 giorni. Le scadute ancora aperte
  stanno a parte: si contano tutte e se ne mostrano le 5 più vecchie. Al massimo 10 scadenze
  prossime, poi il rimando allo scadenzario. I totali da pagare e da incassare dicono anche quanti
  pagamenti sono senza importo.** *Alternativa:* Solo la settimana; un elenco unico. *Motivo:* La
  specifica chiede la settimana; le scadute sono le più urgenti e non devono sparire; i 30 giorni
  servono a pianificare i pagamenti. «Nessun pagamento» con importi mancanti sarebbe falso.
- **Offerte aperte: annunci in «Offerta fatta» e «Trattativa», più i lotti con l'offerta depositata,
  in ordine di data: la prossima mossa o, se la mossa non ha data, il giorno dell'asta (quelli senza
  data in fondo). Per le aste il prezzo è l'offerta minima. È un elenco a righe: ogni riga porta a
  `/aste/[id]` o `/immobili/[id]`, e la data dice se è della prossima mossa o dell'asta.**
  *Alternativa:* Solo il mercato libero; una tabella. *Motivo:* La specifica parla di mercato libero
  e di aste. La tabella nel mezzo riquadro allargava la pagina e nascondeva la prossima mossa.
- **Elenchi di scadenze e offerte che vanno a capo secondo la loro larghezza, non quella della
  finestra (`@container`, 28rem). Nei mezzi riquadri e nelle schede i dati stanno su una colonna.**
  *Alternativa:* Una media query sulla finestra. *Motivo:* Nel riquadro a metà pagina la finestra è
  larga ma l'elenco no.
- **I numeri della cassa seguono `panoramicaCassa`: movimenti con data fino a oggi; libero =
  salvadanai delle persone; impegnato = somma dei netti positivi di `chiHaMessoCosa`; spese previste
  a parte.** *Alternativa:* Definizioni proprie del cruscotto. *Motivo:* Gli stessi numeri della
  pagina Cassa; la prova li confronta.
- **ROI e ROE: il previsto viene dall'ultimo calcolo definitivo, altrimenti dall'ultimo preventivo.
  Il realizzato si mostra solo con spese e incassi in cassa, ed è lordo come nel Consuntivo della
  scheda; quando manca qualcosa, la riga lo dice a parole. In tabella le operazioni aperte e quelle
  chiuse negli ultimi 12 mesi; le abbandonate no. Sui numeri fiscali c'è l'etichetta di stima, e un
  avviso quando i parametri sono di esempio. La tabella è `larga`: tra 1024 e circa 1200 px scorre
  di lato dentro il suo riquadro.** *Alternativa:* Il realizzato anche senza vendite; tutte le
  operazioni chiuse; una tabella stretta con meno colonne. *Motivo:* Senza incassi il ROI realizzato
  verrebbe −100%, cioè fuorviante. La prova ricalcola il realizzato come la scheda. Le sei colonne
  servono tutte, e lo scorrimento resta dentro il riquadro, senza allargare la pagina.
- **Cantieri: il tono dello scostamento dipende solo dal segno (sopra il computo = attenzione).
  Margine e avanzamento vengono da `calcolaMargine` con i dati della scheda. Operazione e cliente
  hanno i loro collegamenti in una riga a parte.** *Alternativa:* Soglie percentuali. *Motivo:* Nei
  parametri non c'è nessuna soglia, e inventarla sarebbe una costante non approvata. Un solo
  collegamento per riga.
- **Esiti delle aste: di norma tutti, con `?esiti=12mesi` l'ultimo anno. Contano solo le aste
  aggiudicate e deserte. «Il nostro max avrebbe vinto» vuol dire max maggiore dell'aggiudicazione (a
  parità no), come in `@/conti`.** *Alternativa:* Solo gli ultimi 12 mesi. *Motivo:* Con pochi esiti
  registrati, 12 mesi darebbero statistiche vuote; rinvii e sospensioni non sono esiti.
- **Comando principale «Nuovo immobile», e un menu «Registra» con «Lotto d'asta», «Movimento di
  cassa», «Quadratura con la banca» e «Calcolo ROI».** *Alternativa:* Nessun comando; un comando
  solo. *Motivo:* La pipeline del mercato è il lavoro di tutti i giorni; le altre registrazioni
  frequenti restano a un tocco.
- **Codici e nomi con `NomeImmobile`, `NomeCantiere` e `NomeOperazione` senza collegamento proprio:
  la riga intera è il collegamento.** *Alternativa:* Copie dei componenti; codici collegati dentro
  righe collegate. *Motivo:* Lo stesso aspetto delle schede e un solo collegamento per riga. Una
  prova controlla che non ci siano collegamenti dentro collegamenti.
- **Le scadenze senza una scheda (incarichi e clienti di Renovation) restano testo. Quando la vista
  non dà il titolo a chi legge, si mostra il nome del tipo.** *Alternativa:* Collegarle a una pagina
  generica. *Motivo:* Quella scheda non esiste ancora: basterà aggiungere il percorso in
  `indirizzoScadenza`.
- **Collegamenti a `/scadenze` e `/fatture/<id>` anche prima delle loro pagine: in 38086b6
  rispondono «pagina non trovata».** *Alternativa:* Nasconderli finché i moduli non arrivano.
  *Motivo:* La specifica lo chiede. Il giro nel browser li salta (`NON_ANCORA` in `e2e/giro.ts`);
  all'integrazione dei moduli si controlla che i percorsi coincidano.

## D-057 · Integrazione di area e cruscotto

Ogni riga: la scelta, l'alternativa scartata, il motivo.

Area dell'investitore (D-055) e cruscotto (D-056), rivisti e corretti in 38086b6, sono entrati nel
resto del gestionale con ccac5f4 (prima tre istantanee: 12e6acb, b9e1490 ed e51b5bc), senza
migrazioni. Un revisore interno ha letto l'integrazione, con prove e mutazioni, e ha trovato sei
problemi, uno importante e cinque minori: sono corretti tutti. Poi sono passati tipi, lint,
`db:prova` e il build, e nel browser 29 prove su 30: quella dell'area in inglese ha trovato il
difetto del cambio di lingua (penultima riga qui sotto). Dopo la correzione, che tocca solo
`route.ts` e la sua prova, sono passate tutte le 12 prove nel browser dell'investitore e le prove
Vitest, 2317 in 124 file.

- **Nessuna migrazione. La 0037 del cruscotto e la 0038 di questa integrazione, tenute da D-046, non
  sono servite e restano vuote. I numeri dopo non cambiano: Renovation 0039, documenti 0040,
  integrazione della coppia 7 0041, e così via.** *Alternativa:* Una 0038 con un vincolo o un
  trigger sui documenti di un'operazione; rinumerare le migrazioni che seguono. *Motivo:* Nel
  database non c'era niente da cambiare: il controllo sulla persona sta nell'azione del server
  (righe sotto). Rinumerare avrebbe spostato i numeri che la coppia 7 sta già usando.
- **Prove nel browser dell'investitore in due file. `e2e/investitore.spec.ts` (10 prove, computer;
  Ivo, in italiano, senza seconda verifica): panoramica con cifre, risultato previsto e tabella del
  grafico; operazioni e scheda dell'asta; movimenti con il filtro; «Scarica» seguito fino al PDF;
  avvisi con il numero nel menu; profilo con «Scrivici»; la stessa risposta 404 per il contratto di
  un'altra investitrice e per un documento inventato; «Pagina non trovata» per un'operazione altrui
  o inesistente; le pagine interne che rimandano a `/area`; il giro dell'area; per ultima l'area in
  inglese, con il ritorno all'italiano alla fine. `e2e/investitore-telefono.spec.ts` (2 prove,
  telefono; Ingrid, in inglese, con seconda verifica): barra in basso, i suoi documenti, niente di
  Ivo, giro dal telefono.** *Alternativa:* Un file solo; l'amministratore al posto dell'investitore.
  *Motivo:* Ognuno dei due progetti di Playwright prova la sua persona, con la sua lingua e il suo
  accesso.
- **La prova degli avvisi nel browser vuole che Ivo abbia avvisi da leggere. Fuori dalla CI, su un
  server delle prove riusato, si salta e dice perché; in CI fallisce, anche al secondo tentativo.**
  *Alternativa:* Una funzione solo dimostrativa che rimette gli avvisi da leggere; fallire solo al
  primo tentativo. *Motivo:* Un secondo tentativo che guarda solo lo stato finale passerebbe senza
  aver controllato il numero nel menu: è quello che il revisore aveva criticato.
- **Il giro dell'area lo fa l'investitore, dentro le sue prove (computer e telefono).**
  *Alternativa:* Il giro dell'amministratore. *Motivo:* Gli interni che aprono `/area` vengono
  rimandati al gestionale, quindi il loro giro non la vedrebbe mai.
- **Giro interno nel browser. Parte da ogni voce del menu dell'amministratore (`vociPerRuolo`), da
  `/cerca?q=esempio` e da `/sicurezza`. I numeri nei percorsi diventano `:n`, come gli uuid: una
  pagina per ogni numero conta una volta sola. Il tetto è di 400 pagine; la prova chiede che non
  resti nessuna forma di pagina da aprire (`rimaste` vuoto), più di 60 pagine e nessun problema,
  entro 20 minuti. `/` e `/area` sono usciti da `NON_ANCORA`; `/scadenze` e `/fatture` restano fuori
  fino all'integrazione della coppia 7, con `/renovation`, `/documenti`, `/importa` e `/sito`.**
  *Alternativa:* Partire solo da `/`; alzare soltanto il tetto delle 150 pagine. *Motivo:* Il giro
  si esauriva nelle pagine del registro (ogni numero una pagina nuova) e non arrivava a tutti i
  moduli. `rimaste` vuoto è la garanzia vera.
- **Il numero degli avvisi da leggere nel menu dell'area. Lo legge il layout (`contaAvvisiNonLetti`)
  e lo passa al guscio (`contatori`). È un quadratino scuro, nascosto ai lettori di schermo, che
  leggono «1 nuovo», «N nuovi» o «N new»; oltre 99 dice «99+». Con zero, o se il conteggio non
  riesce, il quadratino non c'è e nel log resta solo il nome dell'errore. Dopo «Segna tutti come
  letti» e dopo l'apertura di un avviso, `revalidatePath("/area", "layout")` lo ridisegna.**
  *Alternativa:* Un componente del browser che chiede il numero; nessun aggiornamento esplicito.
  *Motivo:* Lo chiede la specifica, e nella navigazione del browser i layout non si ridisegnano da
  soli.
- **`src/app/area/error.tsx` nella lingua della persona: il guscio la passa con un contesto del
  browser (`FornitoreLinguaArea`, `useLinguaArea`); fuori dal guscio, italiano e inglese insieme.
  Mostra solo il codice dell'errore, mai il messaggio.** *Alternativa:* Leggere l'attributo `lang`
  del documento; testi sempre in due lingue. *Motivo:* Next disegna la pagina d'errore nel browser
  senza i dati della pagina; il contesto è dichiarativo e si prova sul server.
- **`src/app/area/not-found.tsx`: «Pagina non trovata» o «Page not found» dentro il guscio, con
  «Torna alla panoramica». L'operazione altrui e quella che non esiste rispondono uguale.**
  *Alternativa:* La pagina «non trovata» generale del gestionale. *Motivo:* L'investitore inglese
  non finisce su una pagina italiana, e la risposta non dice se l'operazione esiste.
- **Diario, casella «Visibile agli investitori». C'è solo per gli interni e solo nei cantieri legati
  a un'operazione; nell'elenco del diario c'è l'etichetta. Il server ignora il valore che manda un
  collaboratore. Se il valore non arriva, una correzione lascia quello di prima e una voce nuova
  vale «no». La policy della 0036 resta la seconda barriera (errore 42501).** *Alternativa:* La
  casella in ogni cantiere; solo la policy. *Motivo:* Senza operazione non ci sono investitori; con
  la sola policy il collaboratore riceverebbe un errore invece di un salvataggio normale.
- **Documenti di un'operazione, «Di quale investitore è». La scelta compare appena l'operazione ha
  un investitore, anche con la posizione in bozza; vuoto vuol dire «Di tutta l'operazione».
  Nell'elenco dei documenti gli interni vedono l'etichetta «Solo per <nome>» o «Investitori».
  L'elenco delle persone lo dà `investitoriOperazione`, solo agli interni.** *Alternativa:* La
  scelta solo con due o più investitori. *Motivo:* Un contratto caricato senza persona quando c'è un
  investitore solo lo vedrebbe anche il secondo, quando entra.
- **Un contratto, una ricevuta o un estratto conto visibile agli investitori va legato a una persona
  con una posizione nell'operazione. Lo controlla l'azione del server (`erroreInvestitore` in
  `src/app/(interno)/_parti/documenti/valori.ts`, con `investitoriOperazione` letto con i permessi
  di chi carica), prima di scrivere il documento e prima di preparare il link firmato del
  caricamento. Una persona scelta che non ha una posizione è rifiutata. Le posizioni in bozza
  contano.** *Alternativa:* Un vincolo o un trigger nel database; un controllo solo nel browser.
  *Motivo:* Il vincolo avrebbe chiesto la 0038 e avrebbe bloccato anche documenti legittimi di tutta
  l'operazione; un controllo solo nel browser non è un controllo (ASVS V2.2.2). Il controllo va
  fatto prima del link firmato, perché la conferma di un file grande riusa i dati della ricevuta
  senza cambiarli. Il contratto si carica di solito prima della firma, quindi la bozza deve bastare.
- **Dopo un errore, il modulo di caricamento rimette quello che la persona aveva scritto: titolo,
  tipo, data, le due caselle e la persona (in una variabile sola, `scritto`). Il file, sul percorso
  fino a 4 MB, va scelto di nuovo. La prova del componente sostituisce solo `useActionState`, così
  il legame con i valori di partenza si prova davvero.** *Alternativa:* Campi controllati. *Motivo:*
  React 19 svuota il modulo dopo ogni azione (`requestFormReset`). Senza, dopo l'errore sulla
  persona la casella degli investitori tornava vuota, e il documento ricaricato con la persona
  giusta non lo vedeva nessuno, senza avviso. I campi controllati vogliono più codice per lo stesso
  risultato.
- **`investitoriOperazione` risponde solo agli interni già nel codice, non solo per la RLS. La prova
  in `test/db/moduli/condivisi.test.ts` usa l'identità dell'amministratore con un ruolo esterno
  (collaboratore, investitore, cliente) e riceve un elenco vuoto.** *Alternativa:* Simulare il
  database. *Motivo:* Con quell'identità il database darebbe le due persone dell'operazione: la
  prova mostra che le ferma il codice.
- **Verifica incrociata nella scheda interna dell'investitore (`VerificaArea`, in cima a
  `/investitori/[id]`): solo quando non torna, con il titolo «Nella sua area i conti non tornano» e
  le tre cifre (capitale investito oggi, versato meno rimborsato, capitale dei contratti aperti).**
  *Alternativa:* Mostrarla sempre; mostrarla anche nell'area. *Motivo:* Chi registra i movimenti
  trova il versamento o il rimborso mancante prima che l'investitore veda cifre sbagliate.
- **Registro attività. `richiesta_dati` ha ora il suo nome in `NOMI_EVENTI`: prima il filtro
  dell'evento la scartava senza dirlo. Una prova confronta i nomi con l'ultima `registra_evento`
  delle migrazioni. L'amministratore ha il comando rapido «Richieste dei propri dati»
  (`?evento=richiesta_dati`); con il filtro attivo compare l'avviso dei 30 giorni, con «Vai a
  Privacy».** *Alternativa:* Solo la voce nel menu «Evento»; un contatore delle richieste aperte.
  *Motivo:* Il GDPR dà un mese per rispondere. Il registro non sa quali richieste sono state evase,
  quindi un contatore direbbe il falso.
- **Collegamenti dell'area al sito: nessuna correzione. Una prova controlla che gli indirizzi
  corrispondano a pagine di Astro (`src/pages/contatti.astro`, `en/contact.astro`, `privacy.astro`,
  `en/privacy.astro`), senza barra finale.** *Alternativa:* Un controllo a mano. *Motivo:* Se il
  sito cambia un percorso, la prova lo dice.
- **Dati dimostrativi completati: stime in vigore per le tre posizioni, una ricevuta di Ivo, due
  foto dell'asta (prima e durante i lavori), tre voci di diario per gli investitori, contratti e
  mandato legati alla persona. Gli id fissi stanno in `ID_DEMO.documenti` e li controlla
  `src/server/demo/area.test.ts` con le funzioni vere dell'area. La nota di una stima ora dice
  «Peggiore: l'Unità D venduta a 87.500 €, sotto il listino.», senza il prezzo atteso interno; la
  prova controlla note delle stime e aggiornamenti dal cantiere.** *Alternativa:* Preparare i dati
  dentro le prove nel browser. *Motivo:* Le prove nel browser trovano un'area piena e falliscono per
  un motivo solo; se i dati cambiano, la prova Vitest lo dice prima. Note e aggiornamenti sono testo
  libero che l'investitore legge.
- **Il cambio della lingua dell'area (`src/app/area/lingua/route.ts`) torna alla pagina di prima con
  un rimando relativo (`rimandoInterno`, D-054). Prove in `src/app/area/lingua/route.test.ts`.**
  *Alternativa:* L'indirizzo assoluto costruito dalla richiesta, come prima. *Motivo:* In sviluppo
  Next scrive «localhost» anche per una pagina aperta su 127.0.0.1: il browser arrivava su un'altra
  origine, senza i cookie della sessione. L'ha trovato la prova nel browser dell'area in inglese.
- **Cruscotto invariato. I collegamenti a `/scadenze` e `/fatture/<id>` restano.** *Alternativa:*
  Nasconderli. *Motivo:* Il giro non ha trovato altro da correggere, e quelle pagine sono dei moduli
  della coppia 7.

Restano aperti, senza un giro fissato: la regola della persona vale per i caricamenti nuovi, e in
ccac5f4 non c'è un comando per cambiare la visibilità di un documento o cancellarlo (arriva con
l'archivio dei documenti, coppia 7), quindi contratti, ricevute ed estratti conto caricati prima
vanno controllati a mano (DA_FARE_LUCA, punto 24); con un'operazione senza nessuna posizione la
scelta della persona non compare, e un contratto caricato allora vale per tutti gli investitori
(SICUREZZA.md, C33); la casella del diario compare solo nei cantieri legati a un'operazione, e le
voci scritte prima del legame vanno segnate a mano; Privacy › «Ultime richieste» elenca esportazioni
e cancellazioni, non le richieste arrivate dall'area (C35); `cambiaPasswordAzione` dell'area non ha
una prova sua (la funzione del server sì, in `test/db/accesso.test.ts`); per i prezzi attesi interni
la prova copre solo i testi dimostrativi, per i dati veri vale la regola per chi scrive (GUIDA.md,
C34); la coppia 7 tocca anche `src/app/(interno)/_parti/documenti` e porta la modifica dei documenti
nell'archivio: alla sua integrazione la regola della persona va tenuta anche lì. GUIDA.md ora c'è,
con cruscotto e area: la regola del telefono condiviso (D-054) entra con la sezione del sopralluogo.

## D-058 · Ragoni Renovation: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

Ragoni Renovation è consulente di chi ristruttura: imprese e direttore dei lavori lavorano e
fatturano direttamente al cliente, e Renovation fattura solo i suoi servizi. Il modulo tiene
clienti, offerte, incarichi con le tranche e il listino. Sta in `src/app/(interno)/renovation`,
`src/server/moduli/renovation.ts` e nella migrazione `0039_gestionale_renovation.sql`. È stato
costruito, rivisto e corretto in un worktree a parte ed è entrato con f7ca9a6. Il revisore non ha
trovato problemi di sicurezza. Ha trovato due problemi importanti sui dati: un incarico firmato, con
tranche fatturate, si poteva cancellare passando da annullato a bozza, e poi ricreare con tranche da
fatturare di nuovo; l'incarico nato da un'offerta teneva solo le voci del servizio principale. Ha
trovato anche otto problemi minori: il messaggio d'errore dei comandi sempre generico, due link per
riga in tre tabelle (contro D-042), una seconda voce di project management accettata, un vicolo
cieco con un doppione archiviato, la frase sugli acquisti «scalati» stampata anche senza niente di
scalato, un centesimo di differenza nell'IVA del calcolatore, piccole formule nelle pagine e un po'
di codice morto. Sono corretti tutti e dieci. L'area del cliente Renovation (le sue offerte e i suoi
incarichi in `/area`) arriva con la coppia 8. L'integrazione è in D-060.

- **Il cliente non legge più la sua scheda di trattativa (`clienti_renovation`): la 0039 toglie la
  sua policy. Le policy del cliente su offerte e incarichi passano da `mio_cliente_renovation()`,
  `security definer` con `search_path` vuoto e con la sua voce in `FUNZIONI`; righe delle offerte e
  tranche seguono a catena.** *Alternativa:* Una tabella accanto con le colonne interne, come
  `beni_riservati` (0030, D-041). *Motivo:* Al cliente non serve nessuna colonna della scheda:
  profilo, cosa cerca, note, budget, partner, prossimo passo. La tabella accanto avrebbe cambiato
  dati di prova, dati dimostrativi, esportazione e cancellazione. La funzione è `security definer`
  perché il cliente non legge più la tabella da cui viene il suo id.
- **La frase «Ragoni Renovation è consulente, non impresa né direttore dei lavori; imprese e
  direttore dei lavori lavorano e fatturano direttamente al cliente.» (`FRASE_CONSULENTE`) sta nella
  scheda dell'offerta, in quella dell'incarico, nel listino e nel foglio stampato.** *Alternativa:*
  Dirlo solo nel contratto. *Motivo:* Chi prepara l'offerta e il cliente che la legge devono sapere
  che i lavori e la loro direzione non passano da Renovation. Il testo è da confermare con
  l'avvocato (DA_FARE_LUCA, punto 12).
- **Le note di offerte e incarichi sono «Note per il cliente»: il cliente le leggerà, e ogni modulo
  lo dice sotto il campo. Le note interne stanno solo nella scheda del cliente («Note interne»,
  «Solo per noi: il cliente non le vede.»).** *Alternativa:* Una colonna o una tabella per le note
  interne di offerte e incarichi. *Motivo:* Il cliente legge quelle righe (0039); con una sola
  regola chi scrive sa sempre chi legge.
- **Nell'offerta la riga di project management porta la fee già scalata. Advisory e pacchetto
  preventivi e computo sono righe a parte, con «si scala dalla fee se il cliente firma l'incarico»
  nella descrizione. La call conoscitiva è una voce gratuita. L'imponibile è la somma delle righe.**
  *Alternativa:* La fee lorda con una riga negativa di scomputo. *Motivo:* Il cliente paga
  esattamente la somma delle voci; lo scomputo resta scritto nella descrizione e nell'incarico.
- **L'incarico nasce in bozza dall'offerta accettata e fattura tutta l'offerta. La fee concordata è
  l'imponibile dell'offerta: il project management si divide nelle tranche del listino, advisory e
  pacchetto vanno in una tranche sola; il programma investitori non ha tranche finché non si conosce
  il prezzo di vendita finale. Lo scomputo sono solo advisory e pacchetto pagati in offerte di
  prima. L'incarico diventa attivo con la data della firma. Un'offerta dà un solo incarico (indice
  unico `incarichi_offerta_unica`, 0039).** *Alternativa:* L'incarico subito attivo; solo le voci
  del servizio principale, com'era prima della correzione. *Motivo:* Il contratto può non essere
  ancora firmato, e la RLS nasconde la bozza al cliente. Nessuna voce dell'offerta resta fuori dalle
  tranche, e niente si scala due volte. L'indice protegge anche dal doppio clic su «Crea
  l'incarico».
- **Un'offerta ha una sola voce di project management; il programma investitori, che si paga alla
  vendita, va in un'offerta a sé, senza altre voci a pagamento. La regola è una sola,
  `controllaVoci`: vale alla creazione, quando si aggiunge una voce, all'invio e alla creazione
  dell'incarico. Un'offerta senza servizi da incarico (solo voci scritte a mano) non dà un incarico:
  «L'offerta non ha servizi da incarico».** *Alternativa:* Controllare solo all'invio. *Motivo:* Due
  fee di project management finivano sommate nella fee concordata, e il programma investitori ha
  tempi di pagamento diversi dalle altre voci.
- **Un incarico annullato torna in bozza solo se non è mai stato firmato; un incarico firmato
  annullato si riapre come attivo. Un incarico con tranche fatturate o incassate, o con fatture
  emesse, non si cancella: «L'incarico ha tranche o fatture già emesse: non si cancella, si
  annulla». La regola dei passaggi è una sola, `passaggiIncarico`, usata dal server e dalla
  scheda.** *Alternativa:* Controllare solo lo stato «bozza». *Motivo:* Altrimenti si potevano
  cancellare e rifare tranche già fatturate, e fatturarle due volte.
- **Il numero dell'offerta (AAAA-NNN, per esempio 2026-004) lo dà il codice: il massimo dell'anno
  più uno, riprovando, al massimo tre tentativi in tutto, se due offerte prendono lo stesso
  numero.** *Alternativa:* Una sequenza nel database. *Motivo:* Nessun oggetto nuovo; il vincolo
  unico che c'è già impedisce i doppioni.
- **Il compenso del partner si calcola tranche per tranche e non si salva: la percentuale del
  listino sulle tranche che scadono entro i mesi dal primo contatto. Una tranche senza scadenza dà
  «mancante», non zero.** *Alternativa:* Una tabella dei compensi. *Motivo:* Il compenso è sempre
  coerente con parametri e tranche.
- **Lo stato del cliente avanza da solo, ma solo in avanti: a offerta inviata diventa «Offerta
  inviata», alla firma «Incarico firmato». Un cliente «Perso» che riceve un'offerta torna nella
  trattativa; uno «Concluso» resta com'è.** *Alternativa:* Non toccarlo mai, o sovrascriverlo
  sempre. *Motivo:* Un passaggio a mano in meno, senza perdere uno stato più avanzato scelto da chi
  lavora.
- **Prezzi, scaglioni, tranche e IVA vengono dal listino in vigore alla data dell'offerta o della
  firma (`parametriInVigore`). I conti passano da `renovation/_lib/conti.ts`, che usa `@/conti`.
  Nelle pagine non ci sono formule. Finché il listino è di esempio, ogni pagina lo dice («Valori di
  esempio»).** *Alternativa:* Sempre il listino di oggi; formule nelle pagine. *Motivo:* Un'offerta
  resta com'era anche se il listino cambia, e i conti si provano in un posto solo.
- **Il calcolatore del listino è un modulo GET.** *Alternativa:* Un componente con lo stato in
  memoria. *Motivo:* I numeri stanno nell'indirizzo: la pagina si può mandare e funziona anche senza
  JavaScript.
- **I recapiti si cambiano solo in rubrica («Modifica in rubrica»). Il cliente nuovo si sceglie tra
  le persone o si crea con il controllo dei doppioni. Il controllo riconosce anche le persone
  archiviate e dice come rimetterle in rubrica.** *Alternativa:* Recapiti modificabili nel modulo.
  *Motivo:* Una sola fonte per i recapiti.
- **Codice, nome e stato del cantiere vengono dai pezzi del modulo Cantieri (`NomeCantiere`,
  `Stato`, `NOMI_STATI_CANTIERE`).** *Alternativa:* Una copia in Renovation. *Motivo:* I cantieri si
  mostrano uguali ovunque, e il codice porta alla scheda.
- **Le regole su stati e importi stanno nel server, con le righe bloccate (`for update`) e senza
  trigger. Un id scritto male dà «non trovato»; un incarico firmato tiene la data della firma;
  l'importo di una tranche fatturata o incassata non cambia; le tranche si rifanno dal listino solo
  se sono tutte da fatturare.** *Alternativa:* Solo nelle pagine; trigger nel database. *Motivo:* Le
  regole valgono per ogni chiamata (pagine, MCP, area) e le prove le verificano sul database. Dalla
  0031 nessuno scrive nel database senza passare dal server.
- **La versione da stampare è una pagina, `/renovation/offerte/[id]/stampa`, con il CSS di stampa e
  i dati della società dal parametro «societa». Non contiene dati riservati (IBAN, codice fiscale).
  La frase sugli acquisti scalati compare solo se ce ne sono, con l'importo.** *Alternativa:* Un PDF
  fatto dal server. *Motivo:* Nessuna libreria nuova: il browser stampa o salva in PDF.

## D-059 · Documenti, fatture e scadenze: scelte del modulo

Ogni riga: la scelta, l'alternativa scartata, il motivo.

Il modulo tiene l'archivio dei documenti, le fatture emesse e ricevute e lo scadenzario. Per le
fatture c'è il file FatturaPA, controllato con lo schema ufficiale, e l'invio allo SDI, per ora
simulato. Le fatture di Ragoni Renovation sono quelle della sua fee: imprese e direttore dei lavori
fatturano direttamente al cliente (D-058). Il codice sta in `src/app/(interno)/documenti`, `fatture`
e `scadenze` e in `src/server/moduli/archivio-documenti.ts` e `fatture.ts`; la migrazione è la
`0040_gestionale_fatture.sql`. È stato costruito, rivisto e corretto in un worktree a parte ed è
entrato con f7ca9a6. Sui permessi il revisore non ha trovato problemi. Ha trovato cinque problemi
importanti: i dati dimostrativi scrivevano ancora `fatture.note`, che la 0040 toglie; il link
«Scarica il file XML», con `download`, salvava la pagina d'errore; l'invio allo SDI poteva perdere
l'identificativo e partire due volte; i prezzi con più di due decimali non tornavano; in una fattura
scartata si potevano cambiare società e data. E cinque minori: il tipo «Identità» offerto ai soci
nel caricamento comune, «Archivio» assente dal menu dei collaboratori, le somme dello scadenzario
incomplete, il file di una scartata con il progressivo già usato, una frase che dava del voi. Il
correttore li ha corretti tutti, tranne quelli fuori dai suoi percorsi (dati dimostrativi,
`_parti/documenti`, menu e documenti), fatti all'integrazione (D-060).

- **Nota interna e ultimo messaggio dello SDI stanno in una tabella a parte, `fatture_interne`, solo
  per gli interni; `fatture.note` non c'è più.** *Alternativa:* Permessi per colonna su
  `fatture.note`; nasconderla solo nelle pagine. *Motivo:* La RLS sceglie le righe e non le colonne:
  il cliente legge le sue fatture emesse e con la riga leggeva anche la nota. Lo stesso schema c'è
  già per `posizioni_note` e `beni_riservati` (D-041).
- **Il numero definitivo si dà all'emissione («Emetti la fattura»), in una serie per società e anno.
  La bozza ha un numero provvisorio `BOZZA-…`.** *Alternativa:* Il numero alla creazione della
  bozza. *Motivo:* Le bozze si cancellano: la numerazione avrebbe dei buchi, che la legge non
  ammette.
- **Il progressivo d'invio allo SDI (`fatture.sdi_progressivo`, 5 caratteri esadecimali) viene da
  una sequenza chiusa a tutti, attraverso `prossimo_progressivo_sdi()`. Non si riusa mai: a uno
  scarto la fattura ne prende subito uno nuovo, quindi anche il file scaricato per correggerla ha un
  nome mai usato.** *Alternativa:* Ricavarlo dal numero della fattura. *Motivo:* Lo SDI rifiuta un
  file con un nome già usato, anche se era stato scartato.
- **Un solo invio alla volta. Il segno `fatture.sdi_invio_dal` si mette con un update condizionato e
  vale 10 minuti. Correzione, annullamento e ritorno in bozza lo rispettano («sta partendo per lo
  SDI»). L'identificativo si salva subito, in una transazione sua; se la richiesta dell'esito non
  risponde, l'invio resta salvato e si chiede dopo con «Controlla l'esito».** *Alternativa:* Nessun
  blocco; salvare tutto alla fine. *Motivo:* Così la stessa fattura non parte due volte e non ci
  sono falsi scarti.
- **Il file XML si scarica da una route GET che lo rigenera e lo controlla con lo schema ufficiale a
  ogni richiesta: allegato, `no-store`, `nosniff`. Il link non ha `download`, così un errore riporta
  alla scheda con il messaggio.** *Alternativa:* Generare il file una volta e salvarlo. *Motivo:* Il
  file è sempre quello valido per i dati di adesso.
- **Il codice fiscale vero dei privati si legge solo per scaricare o inviare il file, e lo fa solo
  l'amministratore: per i privati senza partita IVA solo lui vede il link e «Invia». Il file inviato
  a un privato non va nell'archivio dei documenti, che leggono anche i soci.** *Alternativa:*
  Leggere il codice fiscale a ogni apertura della scheda; archiviare ogni file. *Motivo:* Il codice
  fiscale è un dato riservato (`contatti_riservati`).
- **La ritenuta d'acconto c'è solo sulle fatture ricevute.** *Alternativa:* Ammetterla anche su
  quelle emesse. *Motivo:* Le nostre società di norma non la subiscono; i casi particolari, come i
  condomini, sono tra le verifiche col commercialista (DA_FARE_LUCA, punto 12).
- **I decimali sono quelli del database: importi 2, quantità 3, aliquote 2. Il server rifiuta di più
  con l'errore sul campo; righe e testata tornano al centesimo.** *Alternativa:* Arrotondare o
  troncare in silenzio. *Motivo:* Righe e testata del file devono tornare.
- **Una riga senza IVA vuole la natura (N1…N7). Il riferimento normativo
  (`fatture_righe.riferimento_normativo`, 0040) nel modulo è facoltativo, al massimo 100 caratteri,
  e va nel file; se manca, la preparazione del file lo segnala con un avviso.** *Alternativa:* Il
  riferimento obbligatorio nel modulo. *Motivo:* Quale articolo scrivere lo dice il commercialista:
  il modulo non blocca la bozza, l'avviso lo ricorda prima dell'invio.
- **In una fattura scartata numero, società e data non cambiano («Per cambiarla annulla la fattura e
  fanne una nuova»); il modulo le mostra come testo.** *Alternativa:* Correzione libera. *Motivo:*
  Il numero è già stato dato in quella serie: spostarla di società o di anno avrebbe fatto
  riassegnare lo stesso numero.
- **Il modulo della fattura non si svuota dopo un errore e calcola i totali mentre si scrive, con la
  stessa funzione del server. È `fatture/_lib/totali.ts`, che resta lì, pura e provata, e non va in
  `src/conti`.** *Alternativa:* Modulo semplice, con i totali solo dopo il salvataggio. *Motivo:*
  Con molte righe, perdere quello che si è scritto è grave.
- **«Invia allo SDI» passa sempre da `scegliInvioSdi`. Senza intermediario è la simulazione: «Invia
  allo SDI (simulato)», con «[Simulazione]» nei messaggi. Con i dati della società ancora di esempio
  il server blocca l'invio vero, non la simulazione.** *Alternativa:* Nascondere il pulsante.
  *Motivo:* Si prova tutto il percorso senza mandare niente a nessuno, e una fattura vera non parte
  con dati finti.
- **Nell'archivio entrano amministratore, soci e collaboratori. Il collaboratore vede e carica solo
  sui suoi cantieri e filtra per tipo, cantiere e date.** *Alternativa:* Solo gli interni. *Motivo:*
  Al collaboratore servono le carte dei suoi cantieri, e la RLS gli mostra solo quelle.
- **I documenti d'identità esistono solo per l'amministratore (policy restrittiva
  `documenti_identita_solo_admin`). Solo lui cancella documenti
  (`documenti_cancellazione_solo_admin`); per gli altri una cancellazione non tocca niente. Ogni
  cancellazione resta nel registro.** *Alternativa:* Le policy dei ruoli com'erano. *Motivo:* Una
  scansione d'identità è il dato più delicato dell'archivio, e una cancellazione non si torna
  indietro.
- **Dall'archivio si carica in due passi: prima a che cosa legare il file («Che cosa riguarda»), poi
  il modulo condiviso dei documenti.** *Alternativa:* Un modulo nuovo con tutti i legami insieme.
  *Motivo:* Si riusa il caricamento che c'è già (link firmato, conferma, pulizia dei file mai
  confermati) e ogni documento resta legato a qualcosa.
- **Dalla scheda di un documento gli interni ne cambiano titolo, tipo, data, legami e visibilità
  («Modifica», «Cambia chi lo vede»). Il file resta quello: se è sbagliato se ne carica uno giusto e
  si elimina questo.** *Alternativa:* Solo caricare ed eliminare. *Motivo:* Un documento caricato
  con un legame o una visibilità sbagliati si corregge senza ricaricarlo.
- **«Chi lo vede» è scritto in parole, con un avviso quando una casella spuntata non raggiunge
  nessuno.** *Alternativa:* Mostrare solo le tre caselle. *Motivo:* «Visibile al cliente» non vuol
  dire niente se il documento non sta su un cantiere con un cliente.
- **Per la privacy l'amministratore toglie insieme i documenti di una persona, dopo una conferma
  («Elimina i documenti scelti»). Fatture, ricevute, contratti, preliminari, rogiti, estratti conto
  e rendiconti partono non spuntati («Di solito da conservare.»).** *Alternativa:* Uno per uno.
  *Motivo:* Una richiesta di cancellazione riguarda tutti i suoi documenti; gli obblighi di
  conservazione si decidono caso per caso.
- **Lo scadenzario è un'agenda per settimane, comprese quelle vuote; guarda avanti 8 settimane, o a
  scelta 4 settimane, 3 mesi o 6 mesi. Le scadute stanno in cima: se ne mostrano fino a 200, con il
  numero vero. I totali «Da pagare» (fisco compreso) e «Da incassare» li calcola il database su
  tutte le voci fino all'orizzonte, in centesimi. Le voci senza importo si contano a parte.**
  *Alternativa:* Una tabella unica per data. *Motivo:* Al telefono si legge come un'agenda, e le
  scadute non si perdono in fondo.
- **Ogni voce dello scadenzario ha codice e nome e porta alla sua scheda; le voci di Renovation alla
  scheda dell'incarico o del cliente.** *Alternativa:* Solo il codice. *Motivo:* Il solo codice non
  si riconosce.
- **Una scadenza scritta a mano si chiude senza conferma: «Fatta» nell'elenco, «Segna fatta» nella
  sua scheda. «Fatte o annullate di recente» serve a tornare indietro («Riapri»), e la conferma
  resta solo per eliminare. Una scadenza scritta a mano riguarda una cosa sola: operazione, cantiere
  o immobile.** *Alternativa:* Conferma a ogni chiusura; più legami insieme. *Motivo:* Chiudere non
  distrugge niente, e la vista usa comunque un legame solo.

## D-060 · Integrazione di Renovation e di documenti, fatture e scadenze

Ogni riga: la scelta, l'alternativa scartata, il motivo.

Ragoni Renovation (D-058) e Documenti, fatture e scadenze (D-059), entrati con f7ca9a6, sono
collegati al resto del gestionale. La migrazione è la
`0041_gestionale_integrazione_renovation_documenti.sql`, il numero che D-046 tiene per questa
integrazione; le istantanee sono ec1dc25, 7cc1061 e 5b07910. Un revisore indipendente ha letto
l'integrazione con prove, sonde e 20 mutazioni: 17 facevano fallire le prove, le 3 rimaste (M1, M11
e M16) sono diventate prove nuove. Ha trovato nove problemi, due importanti e sette minori. Gli
importanti: la prova nuova di Renovation nel browser falliva così com'era scritta, perché la scheda
di un'offerta accettata ha due collegamenti «Apri l'incarico»; dopo una cancellazione completa il
vecchio nome della persona ritrovava ancora le sue fatture nella ricerca. I minori: gli obblighi
della cancellazione ignoravano incarichi e cantieri in corso; le aggiunte della 0041 alla
cancellazione erano provate solo nel caso parziale (M11); due controlli del codice, in `documentiDi`
e `incarichiDelCantiere`, non avevano una prova loro (M1, M16); la prova delle chiavi del pacchetto
non usava il confronto di Next; una fattura dimostrativa aveva perso il cantiere; l'esportazione di
un partner non diceva quali clienti aveva segnalato; questa decisione mancava. Sono corretti tutti,
nella stessa 0041. Alla fine: tipi e lint puliti, Vitest 2527 prove in 139 file tutte verdi,
`db:prova` «Tutto a posto», `next build` verde. Le prove nel browser nuove sono
`e2e/renovation.spec.ts`, `e2e/fatture.spec.ts` ed `e2e/archivio.spec.ts`, più il giro con le pagine
dei due moduli.

- **I dati dimostrativi mostrano davvero i due moduli: offerte fatte dal listino con le funzioni del
  modulo; un incarico firmato sul cantiere di Chloe, con una tranche incassata, una fatturata e una
  da fatturare; fatture emesse e ricevute sulle tre operazioni, con una scaduta, una pagata e una
  bozza, e le loro scadenze; documenti per immobile, operazione, cantiere e persona; la nota interna
  delle fatture in `fatture_interne`. Gli id che c'erano non cambiano; i nuovi stanno in coda, e
  `dati.test.ts` fissa quelli scritti per esteso nelle prove nel browser. La fattura della
  direttrice dei lavori resta sul cantiere dell'asta.** *Alternativa:* Importi scritti a mano;
  rinumerare. *Motivo:* Con le funzioni del modulo i dati restano coerenti con il listino, e le
  prove contano sugli id. Il legame della fattura della direttrice era sparito senza motivo: senza,
  non compariva tra le fatture del cantiere.
- **Lo schema FatturaPA entra nel pacchetto di `/fatture` e di tutto ciò che sta sotto, con due
  chiavi glob in `outputFileTracingIncludes` (`/fatture` e `/fatture/**`) e nessun segmento dinamico
  scritto per esteso. La prova in `src/configurazione.test.ts` confronta le chiavi con il picomatch
  di Next, con le sue opzioni (`dot`, `contains`), e anche su tutto il percorso della rotta. Il
  build lo conferma: lo schema è nei `.nft.json` delle cinque rotte di `/fatture` (elenco, nuova,
  scheda, modifica e file XML) e anche delle tre di `/scadenze` (elenco, nuova, scheda), che
  importano il modulo delle fatture: Turbopack segue il percorso che
  `src/server/fatturapa/valida.ts` costruisce con `process.cwd()`.** *Alternativa:* Le chiavi
  `/fatture/[id]` e `/fatture/[id]/xml`; nella prova, `path.posix.matchesGlob`. *Motivo:* In un glob
  `[id]` è una classe di caratteri. Con webpack Next confronta «contiene», Turbopack traccia i file
  da sé: le due chiavi valgono in tutti e due i casi, e nessun'altra rotta valida il file.
  `matchesGlob` non è il confronto di Next. Lo schema in più nelle pagine delle scadenze è innocuo:
  è il file pubblico delle specifiche FatturaPA.
- **Il tipo «Identità» è solo dell'amministratore anche nel codice: il caricamento comune non lo
  propone agli altri, `documentiDi` lo filtra e l'azione lo rifiuta con «I documenti d'identità li
  carica solo l'amministratore». La prova in `test/db/moduli/condivisi.test.ts` usa l'identità
  dell'amministratore con `eAdmin` falso.** *Alternativa:* Solo la policy della 0040. *Motivo:* È
  una seconda difesa, con un messaggio chiaro. Con l'identità vera di un socio la policy nasconde
  già il documento, e la prova passava anche senza il filtro del codice (M1).
- **«Archivio» nel menu anche ai collaboratori; Fatture e Scadenze restano ad amministratore e
  soci.** *Alternativa:* Il menu com'era. *Motivo:* La pagina li faceva già entrare, con i soli
  documenti dei loro cantieri.
- **Il cantiere si apre dal cliente Renovation: «Apri un cantiere» porta a
  `/cantieri/nuovo?cliente=`, che sceglie il committente solo se è tra le scelte del modulo. La
  scheda del cantiere mostra il suo incarico («Incarico Renovation»); `incarichiDelCantiere`
  risponde solo agli interni già nel codice, e la prova usa il socio con un ruolo esterno (M16). In
  rubrica i legami cliente, partner e incarico portano a Renovation.** *Alternativa:* Fidarsi del
  parametro; nessun collegamento. *Motivo:* Erano le richieste del modulo Renovation; un id
  inventato non entra nel modulo.
- **La ricerca globale (vista `ricerca_globale`, 0041) trova anche le offerte (per numero e cliente)
  e gli incarichi (per servizio, cliente, numero dell'offerta e cantiere). Le fatture mostrano la
  controparte e «Emessa il» o «Ricevuta il». Il testo di offerte e incarichi si costruisce nella
  vista con `normalizza()`, senza indice. La vista resta `security_invoker`. Prove in
  `test/db/ricerca.test.ts`.** *Alternativa:* Colonne `testo_ricerca` con i loro trigger; una
  funzione `security definer`. *Motivo:* Sono poche righe, e ognuno trova solo quello che la RLS gli
  dà. Il cliente non trova le sue offerte nella ricerca: le vedrà nella sua area (coppia 8).
- **Cruscotto e scadenzario usano la stessa regola per i collegamenti (`indirizzoVoce`, in
  `scadenze/tipi.ts`): anche le voci di Renovation portano alla scheda dell'incarico o del
  cliente.** *Alternativa:* La regola propria del cruscotto. *Motivo:* Le stesse voci portano agli
  stessi posti.
- **Lo strumento MCP «Scadenze della settimana» (`scadenze_settimana`) legge con la stessa funzione
  della pagina Scadenze (`leggiScadenzario`, in `src/server/scadenzario.ts`): da oggi a domenica, o
  fino alla domenica di N settimane, con tutte le scadute aperte in cima e gli stessi gruppi.
  L'ingresso è `settimane` (da 1 a 26), `gruppo` (`soldi`, `aste`, `lavori`) e `conScadute`;
  `giorni` non c'è più, e lo schema stretto lo rifiuta con un errore.** *Alternativa:* Correggere a
  parte la sua query. *Motivo:* Prima contava da oggi per un numero di giorni, con le sole scadute
  degli ultimi 30 giorni e in un altro ordine: Claude e la pagina davano voci diverse.
- **Gli obblighi che rendono parziale la cancellazione dei dati sono anche i contratti di Renovation
  non chiusi e i lavori in corso: un incarico in bozza o attivo, o concluso con tranche ancora da
  incassare, e un cantiere non chiuso di cui la persona è committente. La regola sta in
  `cancella_dati_contatto` (0041) e, detta prima, in `privacy.ts` (`obblighiDa`,
  `personaPrivacy`).** *Alternativa:* Gli obblighi di prima, cioè fatture recenti e posizioni in
  corso. *Motivo:* Con un incarico attivo la cancellazione era completa, e la tranche dopo si
  sarebbe fatturata a «Persona cancellata …»; un cantiere aperto ha bisogno del suo committente.
- **`cancella_dati_contatto` in più, sempre: porta a null la nota interna delle fatture della
  persona (fattura e messaggio dello SDI restano), cancella i suoi avvisi e le note AI su di lei e
  svuota la scelta degli avvisi via email. Con la cancellazione completa: rifà il testo di ricerca
  delle sue fatture con il nome nuovo e toglie le note per il cliente delle sue offerte e dei suoi
  incarichi (righe, tranche e importi restano). Prove per tutti e due i casi in
  `test/db/moduli/privacy.test.ts`, compresa la ricerca per vecchio nome, che non trova più
  niente.** *Alternativa:* Lasciare la funzione com'era; un trigger su `contatti` per il testo delle
  fatture. *Motivo:* Sono dati personali nati dopo la 0019 o che parlano della persona. Il testo di
  ricerca lo scrive il trigger `prepara_fattura` (0009) solo quando la fattura cambia: un update che
  lo svuota lo fa riscrivere, e nel registro non entra niente, perché `testo_ricerca` ne è escluso.
  Un cambio di nome normale, come prima, lascia il nome vecchio nel testo finché la fattura non
  cambia.
- **`esporta_dati_contatto` in più: gli avvisi, le note AI sulla persona, le stime delle sue
  posizioni e, per un cliente Renovation, le offerte con le righe e gli incarichi con le tranche,
  senza il partner. Per un partner, i clienti che ha segnalato (`segnalati`: scheda, servizio e
  stato), senza i dati personali di quelle persone.** *Alternativa:* Lasciare la funzione com'era.
  *Motivo:* Sono dati suoi o su di lei; la rubrica mostra al partner i suoi segnalati, quindi anche
  l'esportazione li dice.
- **Il testo delle note AI entra nel registro come «***»: il trigger `note_ai_registro` è ricreato
  con `registra_modifica('testo')`. Lo stesso per le note di offerte e incarichi
  (`offerte_renovation_registro`, `incarichi_registro`, con `registra_modifica('note')`). Le righe
  del registro scritte prima della 0041 restano come sono.** *Alternativa:* I trigger della 0005 e
  della 0008, che non nascondevano niente. *Motivo:* Una nota su una persona sarebbe rimasta per
  sempre nel registro, anche dopo la cancellazione. Nel gestionale vero le note AI arrivano con il
  server MCP, dopo il lancio.
- **La pagina della cancellazione dei dati dice le stesse cose della funzione: che cosa si cancella
  e che cosa resta, persona per persona (`bilancio.ts`, puro e provato). Porta all'archivio della
  persona per togliere documenti e file («Scegli i documenti da togliere»).** *Alternativa:* La
  frase «il gestionale non cancella ancora i file». *Motivo:* Ora l'archivio li toglie, e chi
  cancella deve sapere che cosa resta.
- **Il giro nel browser apre ora anche `/renovation`, `/documenti`, `/fatture` e `/scadenze`; in
  `NON_ANCORA` restano `/importa` e `/sito`. Il file `/fatture/[id]/xml` resta fuori dal giro. La
  prova di Renovation controlla che i due «Apri l'incarico» della scheda dell'offerta portino tutti
  e due all'incarico; quella delle scadute cerca l'avviso con «Attenzione:» davanti, come lo leggono
  i lettori di schermo (`src/ui/avvisi.tsx`).** *Alternativa:* Seguire anche i download; cercare un
  collegamento solo. *Motivo:* `page.goto` su un allegato fallisce, e il file è provato in
  `e2e/fatture.spec.ts`. Con due collegamenti dallo stesso nome la ricerca stretta di Playwright
  fallisce.
- **Le tendine (il menu dell'utente e i menu dei comandi di `MenuAzioni`, come «Altri comandi») si
  chiudono quando si cambia pagina, non quando la pagina arriva (`src/ui/guscio/AiutiGuscio.tsx`).**
  *Alternativa:* Chiuderle anche al primo montaggio, come prima. *Motivo:* Una tendina aperta con un
  clic prima che React sia pronto è una scelta della persona: chiuderla le farebbe sparire il menu
  sotto il dito. L'ha trovato la prova di Renovation nel browser, con un clic appena aperta la
  pagina.
- **La 0041 non crea tabelle né funzioni nuove. La vista tiene le colonne e l'ordine della 0010; le
  due funzioni ripartono dalle ultime versioni (`cancella_dati_contatto` dalla 0033,
  `esporta_dati_contatto` dalla 0040).** *Alternativa:* — *Motivo:* La matrice di
  `test/db/permessi.test.ts` non cambia, e nessuna regola di prima va persa.

Restano aperti, senza un giro fissato: le note delle stime delle posizioni (`stime_posizioni.nota`)
non le toglie nessuna cancellazione, e nel registro entrano in chiaro (SICUREZZA.md, C36); dopo la
cancellazione completa restano partita IVA e codice destinatario, come dati pubblici d'impresa, da
confermare con l'avvocato (C37); il compenso del partner e gli altri ruoli in un cantiere non
contano come obblighi; il cliente trova le sue offerte e i suoi incarichi solo con l'area del
cliente (coppia 8). Per scelta, con la cancellazione parziale restano le note per il cliente di
offerte e incarichi, e i trigger della 0036 scrivono avvisi nuovi ai prossimi pagamenti di una
posizione in corso: raccontano contratti che vanno avanti. Le righe del registro scritte prima della
0041 tengono in chiaro note AI e note di offerte e incarichi: nel gestionale vero non dovrebbero
essercene, perché la 0039 e la 0041 si applicano insieme e le note AI arrivano con il server MCP,
dopo il lancio.

## D-061 · Importazione: primo pezzo, il mercato libero

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Si comincia dai due preset del mercato libero, Pipeline e Archivio, costruiti sulle intestazioni
  vere del foglio Mercato_Libero_Scouting (dicembre 2026).** *Alternativa:* Tutti i nove preset
  insieme. *Motivo:* È il foglio che Luca usa ogni giorno; gli altri seguono lo stesso schema
  (`importa/_lib/preset.ts`), uno alla volta.
- **La prova senza scrivere fa l'importazione vera nella stessa transazione e poi la annulla.**
  *Alternativa:* Un controllo a parte, che simula. *Motivo:* Doppioni (anche dentro lo stesso
  foglio), vincoli e permessi sono quelli veri; i codici ML non si consumano perché il contatore è
  una tabella (0004) che torna indietro con la transazione.
- **Un savepoint per riga: la riga che il database rifiuta si annulla, le altre entrano.**
  *Alternativa:* Tutto o niente. *Motivo:* Con 400 righe una sola sbagliata non deve fermare le
  altre; l'esito la elenca con il messaggio.
- **Gli annunci passano da `inserisciAnnuncio` (`src/server/annunci.ts`), con l'agenzia come
  contatto nuovo trovato o creato con la regola dei doppioni.** *Alternativa:* Un insert proprio.
  *Motivo:* Le regole di «Nuovo annuncio» e dello strumento MCP restano una sola: reimportare lo
  stesso foglio non crea niente.
- **Semaforo, Perché e Note AI del foglio vanno in una nota AI firmata «Importazione dal foglio»,
  con la riga d'origine. Le Note mie entrano solo dall'amministratore; per il socio restano fuori
  con un avviso.** *Alternativa:* Colonne nuove per il semaforo. *Motivo:* Nessuna migrazione, e il
  semaforo oggi è un giudizio del Radar, non un dato dell'immobile.
- **Un valore che non si capisce non si inventa: prezzo, superficie, data, occupazione o categoria
  restano vuoti, stato e struttura prendono il valore di partenza («Da chiamare», «Da decidere»),
  il motivo sconosciuto diventa «Altro», sempre con un avviso sulla riga.** *Alternativa:* Scartare
  la riga. *Motivo:* La riga serve lo stesso; l'avviso dice che cosa sistemare a mano.
- **La riga delle intestazioni si trova da sola (la prima, tra le prime 15, con tre colonne
  riconosciute e Immobile o Comune). Le colonne non usate si elencano. La mappatura non si sceglie
  ancora a mano.** *Alternativa:* La mappatura a tendine, come per gli estratti conto. *Motivo:* I
  fogli sono i nostri e hanno intestazioni fisse; la scelta a mano arriva con i preset dei fogli
  meno ordinati.
- **I Lotti vivi delle aste si importano con `creaLottoIn`, il corpo di `creaLotto` dentro una
  transazione già aperta: doppioni per link, indirizzo e procedura come in «Nuovo lotto». Il max
  veloce non si calcola all'importazione.** *Alternativa:* Chiamare `creaLotto`, che apre la sua
  transazione. *Motivo:* La prova senza scrivere e il savepoint per riga vogliono una transazione
  sola; l'offerta max la decide il Calcolo ROI, non un'importazione con i parametri d'esempio.
- **Nel foglio delle aste: le righe sotto il banner «WATCHLIST» e quelle con stato «Watchlist» vanno
  in Watchlist, le altre sono promosse. Il tribunale si scrive solo se la procedura lo dice
  («Trib. Novara»). Il contatto del delegato resta nella nota, non diventa una scheda in rubrica.
  Una data senza ora vale le 00:00 (l'asta) o le 12:00 (il termine), e l'asta non viene mai prima del
  termine.** *Alternativa:* Indovinare tribunale e delegato. *Motivo:* Nella colonna Contatto
  stanno più persone e numeri insieme («Delegata … · IVG …»): una scheda sbagliata in rubrica costa
  più di una scritta a mano.

## D-062 · Importazione: censimento, rubrica, cassa e prezziario

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Censimento: entrano Nuovo, Promosso e Watchlist; Chiuso e Scartato restano nel foglio.**
  *Alternativa:* Importare tutto in Archivio esiti. *Motivo:* Un chiuso senza esito e prezzo di
  aggiudicazione falserebbe le statistiche dell'Archivio esiti; ha il suo preset (da fare).
- **Rubrica: con il file Excel si leggono di fila le sei schede di persone; la categoria viene dal
  nome della scheda o dal titolo, se no dal nome della colonna dell'azienda.** *Alternativa:* Un
  preset per scheda. *Motivo:* Sei caricamenti dello stesso file per avere una rubrica sola; e
  chi sta in due schede (un investitore che è anche avvocato) deve diventare una persona sola.
- **Chi c'è già in rubrica (regola di cercaContattoEsistente) prende la categoria nuova e i
  recapiti che gli mancavano; le note no.** *Alternativa:* Saltarlo. *Motivo:* Saltarlo perde la
  seconda categoria; riscrivere le note cancellerebbe quello che si è scritto nel gestionale.
  Cosa fa, voto, stato, come l'ho conosciuto e ultimo contatto del foglio vanno nelle note: la
  rubrica non ha quei campi, e l'ultimo contatto del foglio lo calcolava lo Storico.
- **Movimenti: il salvadanaio si cerca per nome e deve esserci già; il movimento passa da
  inserisciMovimento.** *Alternativa:* Creare il salvadanaio che manca. *Motivo:* Un salvadanaio
  di persona va legato alla scheda della persona e uno d'operazione all'operazione: inventarli
  dal nome sbaglia i conti per sempre. Le voci della scheda LISTE vanno sulle voci del Calcolo
  ROI; IMU va in «Comune e catasto», le spese di vendita in «Provvigione di vendita», le imposte
  sul risultato in «Altro» con la voce del foglio nelle note.
- **Lo stesso movimento (data, salvadanaio, tipo, importo, descrizione) e lo stesso prezzo
  (lavorazione, unità, prezzo, impresa, data) non entrano due volte.** *Alternativa:* Nessun
  controllo, come in «Nuovo movimento». *Motivo:* Reimportare il foglio dopo averci aggiunto
  righe è il caso normale; due movimenti davvero uguali lo stesso giorno sono rari, e si
  scrivono a mano.
- **Prezziario: l'impresa si cerca in rubrica (nome o azienda, prima imprese e impiantisti);
  se non c'è la riga si scarta.** *Alternativa:* Crearla. *Motivo:* La Rubrica si importa prima e
  porta l'impresa con i suoi dati; un'impresa nata da un nome sarebbe un doppione. Cantiere e
  Prezzario Sardegna vanno nelle note: il cantiere del foglio è un indirizzo, non sempre un
  cantiere del gestionale.
- **Archivio esiti: ogni riga è un lotto chiuso con l'esito della sua ultima asta; senza esito il
  lotto entra scartato, con la nota come motivo.** *Alternativa:* Passare da registraEsito.
  *Motivo:* registraEsito vuole un lotto in corsa e lo porta all'esperimento dopo; l'archivio è
  storia già chiusa. «Estinta», un esito da verificare o un'aggiudicata senza prezzo entrano
  chiusi senza esito (il database vuole il prezzo per un'aggiudicata), con l'esito del foglio
  nella nota. «Noi» dice che cosa abbiamo fatto; «vinta» vale aggiudicato a noi.
- **Niente preset per Clienti Renovation e Check list.** *Alternativa:* Farli come gli altri.
  *Motivo:* Al 21/12 il foglio dei clienti ha una riga sola e la Check list è un modello da
  duplicare, senza dati: si scrivono a mano in un minuto.

## D-063 · Il sito pubblico dentro il gestionale

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Richieste: senza filtro si vedono solo quelle da lavorare (nuove, contattate, in corso).**
  *Alternativa:* Tutte, le ultime in cima. *Motivo:* Le chiuse e lo spam crescono e coprono
  quelle da richiamare; sono a un tocco nelle scorciatoie per stato.
- **«Aggiungi in rubrica» usa la regola dei doppioni della rubrica; una persona nuova entra
  venditore (proposta di vendita) o cliente (le altre), con il messaggio nelle note.**
  *Alternativa:* Creare sempre. *Motivo:* Chi scrive due volte dal sito è la stessa persona;
  la richiesta non ha una colonna per il contatto, e la scheda lo ritrova con la stessa regola.
- **Lo slug nasce dal titolo e poi non cambia da solo; con -2, -3 se è già preso.**
  *Alternativa:* Rifarlo a ogni cambio di titolo. *Motivo:* Un link mandato a un cliente o
  indicizzato smetterebbe di funzionare; si cambia solo scrivendolo a mano, con l'avviso.
- **Prima testi e pubblicazione, le foto dopo.** *Alternativa:* Tutto insieme. *Motivo:* Le foto
  vanno nel bucket pubblico `foto` con ridimensionamento e testo alternativo: è un pezzo a sé, e
  intanto il sito di oggi legge ancora gli immobili da `src/content`.

## D-064 · Le foto della vetrina e il sito che legge dal gestionale

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Le foto si riducono nel browser (2400 px, JPEG, senza i dati dello scatto) e salgono una alla
  volta dal server, con il tipo controllato sui byte.** *Alternativa:* Link firmato diretto al
  bucket, come i documenti grandi. *Motivo:* Ridotta, una foto del telefono sta sotto i 4 MB del
  server; il server può controllare che sia davvero un'immagine prima del bucket pubblico, e
  toglie la posizione GPS che una foto di casa non deve portare sul sito.
- **Il file entra nel bucket dentro la stessa transazione della riga.** *Alternativa:* Prima il
  file, poi la riga. *Motivo:* Se il bucket non risponde non resta una riga senza foto; un file
  rimasto senza riga è innocuo, una riga senza file è un buco sul sito.
- **La prima foto è la copertina; l'ordine si cambia con «Prima» e «Dopo».** *Alternativa:*
  Trascinamento, o un campo copertina. *Motivo:* Funziona dal telefono e senza JavaScript, e non
  serve una colonna in più.
- **Il sito resta statico e legge la vetrina al build, con la chiave pubblica.** *Alternativa:*
  Pagine lette dal database a ogni visita, o la chiave segreta. *Motivo:* Pagine veloci e foto
  ridotte da Astro come le altre; con la chiave pubblica la policy dà solo le schede pubblicate,
  quindi una bozza non può uscire nemmeno per un errore del codice.
- **Le schede del database si aggiungono ai file di `src/content`, nelle stesse collezioni.**
  *Alternativa:* Togliere i file. *Motivo:* Le pagine non cambiano, gli esempi restano per lo
  sviluppo, e senza database configurato il sito si costruisce come prima.
- **Database configurato che non risponde = build fermo.** *Alternativa:* Build senza vetrina.
  *Motivo:* Su Vercel resta online il sito di prima, invece di uno senza immobili.
- **Il sito si aggiorna con il Deploy Hook di Vercel: da solo con «Metti online» e «Togli dal
  sito», a mano con «Aggiorna il sito» dopo un cambio di testi o foto.** *Alternativa:* Un build a
  ogni salvataggio o a ogni foto. *Motivo:* Dieci foto caricate farebbero dieci build; chi sistema
  una scheda già online decide quando è pronta.

## D-065 · L'area del cliente di Ragoni Renovation

Ogni riga: la scelta, l'alternativa scartata, il motivo.

- **Nessuna migrazione: l'area legge con l'identità del cliente le funzioni del modulo Cantieri
  (`leggiCantiere`, `salDi`, `variantiDi`, `pagamentiDi`, `cronoprogrammaCliente`, `diarioDi`).**
  *Alternativa:* Una funzione `area_cantiere()` security definer come `area_operazioni()`.
  *Motivo:* Le policy per il cliente ci sono già (0005, 0008, 0020) e sono provate; una funzione
  nuova sarebbe un secondo posto dove decidere che cosa vede. Il modulo sceglie solo i campi da
  mostrare: niente note, nota del direttore, ritenute.
- **L'avanzamento si calcola dal cronoprogramma visibile al cliente con la regola di
  `avanzamento_lavori` (0036).** *Alternativa:* Un numero scritto a mano. *Motivo:* Lo stesso
  numero che vedono gli investitori sui cantieri delle operazioni, senza un dato in più da tenere.
- **Preventivo approvato = budget lavori del cantiere; totale = più le varianti approvate; da
  pagare = totale meno i pagamenti fatti.** *Alternativa:* Il preventivo scelto dell'impresa.
  *Motivo:* Il budget è quello approvato dal committente (anche più imprese); senza budget non si
  scrive un totale inventato.
- **Il SAL si legge, non si approva dall'area: «In controllo dal direttore dei lavori»,
  «Approvato, da pagare», «Approvato e pagato».** *Alternativa:* Il bottone «Controlla e approva»
  della specifica. *Motivo:* Se il bottone basta come approvazione formale lo decidono Luca e
  l'avvocato (specifica §8); oggi il SAL lo approva il direttore dei lavori.
- **Con più cantieri si apre il primo in corso, e gli altri sono link (`?c=`). Un id che non è suo
  riporta al suo.** *Alternativa:* Un elenco prima del cantiere. *Motivo:* Quasi sempre il
  cliente ha un cantiere solo; un id d'altri non dice che quel cantiere esiste.

## D-066 · Calcolo ROI: due scenari, TARGET e BEST, come i fogli

Supera D-011 e D-013, aggiorna D-012.

- **Scelta:** il motore riproduce il foglio «Calcolo ROI definitivo» cella per cella. Gli scenari sono
  due: TARGET (il prezzo di chiusura realistico) e BEST (se va meglio delle attese). Esito, offerta
  max e prezzo limite si giudicano sul **TARGET**; l'esito parla come il foglio (PASSA, BORDERLINE,
  SOTTO TARGET).
- **Alternative:** tenere il terzo scenario, il peggiore, e giudicare lì (D-011).
- **Motivo:** è la regola di Luca per il flipping ed è come sono fatti i suoi fogli. Nel gestionale
  deve poter lavorare al posto dei fogli e trovare gli stessi numeri: una differenza anche piccola gli
  farebbe rifare il conto altrove.
- **Che cosa cambia nei conti.** L'acconto opere vale sul cantiere (opere, imprevisti, tecnico), in
  percentuale o in euro; gli oneri finanziari girano solo su quello che si anticipa; SERVONO =
  anticipato + oneri; offerta max e prezzo limite sono in forma chiusa, come nel foglio. La bisezione
  non serve più: senza rendita il foglio stima le imposte senza il minimo, e l'unico regime col minimo
  sul prezzo (la società, che il foglio non ha) si risolve in due passi. Le formule, riga per riga,
  sono in `src/conti/LEGGIMI.md`.
- **Imposte, provvigioni e oneri non si scrivono più a mano.** Per un caso diverso dal solito si
  cambiano i parametri di quel calcolo (D-068).
- **Lo scenario peggiore** resta solo nelle stime scritte per gli investitori (D-033, D-039). I
  calcoli salvati a tre scenari si leggono ancora; la colonna `calcoli.roi_peggiore` resta nel
  database ma non si scrive più.
- **Come si prova.** Le prove di accettazione confrontano il motore con i fogli: entro mezzo centesimo
  sugli importi e 1e-9 sui rapporti, su sette casi inventati (nel repository) e sui casi veri (file
  locale, escluso da git). Se un caso non torna si corregge il motore, mai gli attesi.

## D-067 · Il BEST: vuoto vale come il TARGET, e per le unità si calcola o si scrive

- **Scelta:** nel modulo, per prezzo d'acquisto, durata e voci di spesa la colonna BEST lasciata vuota
  vale come la colonna TARGET. Per le unità finali il BEST è il prezzo per il fattore, arrotondato per
  eccesso al multiplo, oppure il numero scritto a mano; un BEST scritto a mano più basso del TARGET dà
  un avviso.
- **Alternative:** far scrivere due volte ogni valore; BEST delle unità solo calcolato.
- **Motivo:** nel foglio la colonna BEST parte uguale alla colonna TARGET e si tocca solo dove cambia
  qualcosa, e sopra la formula del BEST si scrive spesso un numero a mano. Meno da scrivere, stessi numeri.

## D-068 · Ogni calcolo può avere i suoi parametri

- **Scelta:** i parametri di Impostazioni sono i predefiniti. Ogni Calcolo ROI può cambiare per sé i
  nove parametri del foglio (provvigione d'acquisto e di vendita, tasso del denaro, acconto opere in
  percentuale o in euro, ROI dell'offerta max e del prezzo limite, imposta sull'utile, soglia dei
  lavori al mq). Si salvano con i dati del calcolo, e il risultato dice sempre con quali è stato fatto.
- **Alternative:** parametri solo generali, con imposte, provvigioni e oneri riscrivibili a mano nel risultato.
- **Motivo:** ogni caso è a sé: la provvigione cambia da un'operazione all'altra, l'acconto opere
  dipende dall'impresa. È come cambiare le celle PARAMETRI nella copia del foglio di un immobile. Un
  parametro cambiato si vede e si spiega; un risultato riscritto a mano no.
- **Soglie.** Le soglie del ROI le cambia solo Luca: nel calcolo si vedono accanto al risultato, così
  un numero diverso dal solito non passa inosservato.

## D-069 · Cessione del preliminare: lo stesso calcolo, due viste

- **Scelta:** la cessione non è un calcolo a parte. Sono quattro celle in più sullo stesso Calcolo ROI
  (prezzo scritto nel preliminare, caparra, notaio e registrazione, utile minimo) e la schermata ha due
  viste, «Acquisto» e «Cessione del preliminare». Il motore rifà il conto al prezzo del preliminare e
  sopra mette il blocco della cessione e «Se la cessione salta e compriamo noi», come il secondo foglio
  dei file. Il prezzo max del preliminare è in forma chiusa.
- **Alternative:** un secondo calcolo con i costi ricopiati; il modello di prima, con il prezzo totale
  pagato da chi subentra e la ricerca per bisezione.
- **Motivo:** costi, uscite e parametri si cambiano in un posto solo, e le due letture non possono
  dire cose diverse. Senza caparra il blocco resta vuoto, come nel foglio.

## D-070 · L'aspetto: struttura da software di lavoro, pelle di Ragoni Group

- **Scelta:** barra laterale color cementina con le icone, intestazione fissa con la ricerca, pannelli
  bianchi con angoli morbidi su un fondo color pietra, numeri grandi. Un carattere solo, Mona Sans
  variabile (nei testi le cifre arrivano da Hanken Grotesk: larghe uguali, zero pulito). Il rosso
  cementina sta solo nella barra; verde, ambra e rosso dicono solo gli esiti; il giallo vuol dire «qui
  scrivi tu» e sta solo nei moduli dei conti; un pulsante principale per schermata, color inchiostro.
- **Alternative:** l'aspetto di prima (bianco e nero, filetti, tre caratteri con le grazie, niente
  ombre né angoli); un tema scuro; copiare la pelle di un altro prodotto.
- **Motivo:** Luca vuole lavorarci ogni giorno al posto dei fogli, e ha chiesto uno stile moderno. La
  struttura è quella dei software di lavoro che si usano tutto il giorno; i colori e il carattere sono
  quelli del sito pubblico, così resta casa sua. Nel repository non c'è codice, testo o grafica presi
  da altri prodotti.
- **Regole che ne vengono** (in `src/ui/LEGGIMI.md`): niente etichette tutte in maiuscolo, niente
  caratteri a spaziatura fissa, niente frecce nei link, niente righe di dati unite da puntini; un
  pannello dentro un pannello si appiattisce da solo. Le pagine più vecchie hanno ancora qualche riga
  con i puntini: si tolgono quando si ripassano.

## D-071 · Si entra da «/founder», e la prima pagina si chiama «Oggi»

- **Scelta:** `/founder` è l'ingresso riservato: non sta in nessun menu del sito, porta alla pagina di
  accesso e da lì, per chi ha già la sessione, alla sua pagina d'inizio. La pagina d'inizio degli
  interni si chiama «Oggi» e mostra prima quello che c'è da fare.
- **Alternative:** un link «Area riservata» nel menu del sito; un indirizzo segreto senza accesso.
- **Motivo:** richiesta di Luca. `/founder` non è una protezione, è solo un indirizzo comodo: la
  protezione resta l'accesso con la seconda verifica (D-049, D-050). Il rimando da
  `ragonigroup.com/founder` al dominio del gestionale va messo nel sito pubblico, che ha il suo ramo.

## D-072 · Scadenzario come un'agenda, operazioni come un tabellone

- **Scelta:** le scadenze si leggono per settimana, da lunedì a domenica: prima quelle già passate, poi
  questa settimana, la prossima e le seguenti, con il giorno scritto in parole. Le operazioni stanno su
  un tabellone con una colonna per stato, nell'ordine del percorso: gli stati vuoti restano stretti,
  così il percorso si vede intero senza scorrere di lato. Sul telefono un gruppo per stato.
- **Alternative:** tabelle con filtri, come nei fogli.
- **Motivo:** sono le due schermate che si aprono ogni mattina: devono rispondere a «che cosa scade» e
  «a che punto siamo» senza leggere righe. Le tabelle restano nelle pagine di dettaglio.

## D-073 · La ricerca risponde in parole

- **Scelta:** nei risultati di «Cerca» i valori interni diventano parole (lo stato «in_lavori» si legge
  «In lavori», il canale e le categorie con i loro nomi), e ogni tipo di risultato ha il suo pannello.
  La traduzione sta nella pagina (`cerca/valori.ts`), con le sue prove.
- **Alternative:** cambiare la vista `ricerca_globale` nel database.
- **Motivo:** la vista sta nelle migrazioni, fuori da `gestionale/`, e questo giro non le tocca. Quando
  si farà una migrazione per altro, conviene portare lì le parole e togliere la traduzione dalla pagina.
- **Dopo:** fatto con la migrazione 0047 (D-074): le parole escono dalla vista e la pagina non traduce
  più. Di questa scelta restano i pannelli per tipo di risultato.

## D-074 · «Impresa IVA 4%» e le parole della ricerca passano nel database (migrazione 0047)

- **Scelta:** una migrazione nuova, `0047_gestionale_ricerca_in_parole_iva_4.sql`, per due cose che fin
  qui completava il codice.
  - **Imposte.** Aggiunge una versione del gruppo di parametri «imposte» uguale a quella in vigore, più
    il regime «Impresa IVA 4%»: la regola di «Impresa IVA 10%» che c'è nel database, con l'IVA al 4%.
    Stessa data di validità e stesso «esempio», ora di creazione più tarda. Non scrive se il regime c'è
    già, se manca «Impresa IVA 10%» o se non c'è una versione in vigore; rifarla non crea doppioni. Le
    altre versioni restano come sono e il motore continua a ricavare il regime dove manca
    (`regolaDelRegime`): i conti danno gli stessi numeri prima e dopo.
  - **Ricerca.** Ridefinisce la vista `ricerca_globale` partendo dalla 0041: il dettaglio di immobili,
    operazioni, cantieri, persone e documenti esce in parole («In lavori», «Agente immobiliare,
    Impresa», «Avviso di vendita»). Le categorie di una persona escono nell'ordine della rubrica, ognuna
    una volta; senza categorie il dettaglio è null. Fatture, offerte e incarichi restano come nella
    0041. Colonne, ordine, tipi e `security_invoker` non cambiano. La pagina «Cerca» non traduce più:
    `cerca/valori.ts` separa solo titolo e controparte di fatture, offerte e incarichi.
- **Alternative:** lasciare tutto nel codice (D-073 e `completaParametriImposte`); correggere la riga
  della 0011; una tabella dei nomi o una funzione nel database, lette dalla vista.
- **Motivo:** chi apre Impostazioni deve trovare tra i parametri i cinque regimi del foglio, e le parole
  servono a chiunque legga la vista, non solo alla pagina. Le migrazioni già scritte non si cambiano e i
  parametri non si modificano mai (0004): per questo una versione nuova, che parte da quello che c'è nel
  database e non da numeri scritti nella migrazione. La vista non può leggere il codice, quindi ripete
  i nomi del gestionale: una tabella o una funzione sarebbero un oggetto in più da proteggere per una
  cinquantina di parole.
- **Prove:** `test/db/ricerca.test.ts` confronta la vista con i nomi del gestionale per ogni valore che i
  vincoli del database accettano: chi aggiunge un canale, uno stato, una categoria o un tipo di
  documento e dimentica la vista lo scopre lì. `test/db/parametri.test.ts` esegue la migrazione su un
  database fermo alla 0041: parametri iniziali, imposte già cambiate a mano, una versione futura, regime
  già scritto, «Impresa IVA 10%» mancante.
- **Numero:** 0047, il primo dopo quelli che D-046 teneva (0042–0046) e che non sono serviti. Da qui in
  poi una migrazione nuova prende il numero dopo l'ultima scritta: la prossima è la 0048.
- **Stato:** provata su PGlite, non applicata a nessun database. Si applica con le altre
  (DA_FARE_LUCA.md, punto 3).

## D-075 · Righe d'esempio sempre di fantasia, nella forma dei fogli

- **Scelta:** quello che D-002 dice dei parametri vale per ogni riga d'esempio. Nelle prove, nei commenti,
  nei dati dimostrativi, nei testi d'aiuto e nei documenti non entrano immobili, annunci, lotti,
  procedure, persone, agenzie, telefoni o importi presi da un foglio: si scrivono righe di fantasia con
  la stessa forma delle celle (`Comune - Via … civico (zona)`, `RGE n/anno · lotto`, `gg/mm/aa hh:mm`),
  che è quello che le prove dei preset devono coprire. Delle schede restano titoli, istruzioni e
  intestazioni, perché i preset li riconoscono. Le prove dell'importazione
  (`src/app/(interno)/importa/_lib/preset.test.ts`, `test/db/moduli/importa.test.ts`) e i commenti di
  `_lib/preset.ts` sono scritti così; l'invito della pagina Sito › Progetti non nomina un indirizzo.
- **Alternative:** un elenco di parole vietate dentro il repository (l'elenco stesso direbbe quello che
  non deve dire); nessuna guardia.
- **Motivo:** un foglio racconta che cosa si sta valutando e con chi. Alle prove serve la forma delle
  celle, non il contenuto. Vale anche quando il repository sarà privato: ci entreranno collaboratori e
  strumenti.
- **Prove:** `src/riservatezza.test.ts` fallisce se un file del gestionale o una migrazione porta alla
  pagina di un annuncio o di un lotto su un portale: il collegamento è il segno più riconoscibile di
  una riga copiata da un foglio. Nomi, telefoni e importi non si riconoscono da una regola: restano
  all'attenzione di chi scrive (SVILUPPO.md, §12).

## D-076 · La seconda verifica la dice Supabase e la fa valere il database (C23, migrazione 0048)

- **Scelta:** se una persona ha un'app di autenticazione attiva lo dice un dato verificato, e vale in
  tre posti.
  1. Nel server. `leggiSessione` (`src/server/auth/supabase.ts`) non chiama più
     `mfa.getAuthenticatorAssuranceLevel()` senza token: quella funzione conta i fattori scritti nei
     dati dell'utente che il cookie porta accanto al token, e quei dati non sono firmati. Con `aal2`
     nel token firmato l'app c'è, senza altre richieste. Con `aal1` si chiede l'utente a Supabase
     Auth (`getUser()`, cioè `GET /user` con il token) e si guardano i fattori confermati della
     risposta. Se Supabase non riconosce più la sessione, per il gestionale non c'è nessuna sessione;
     se non risponde è un guasto (`GuastoSupabase`), non un «no». `accedi` legge i fattori dalla
     risposta di Supabase a quell'accesso.
  2. Nel database. `claimsDi` (`src/server/db/tipi.ts`) aggiunge ai claims `seconda_verifica`
     (`attiva` o `assente`), che come `canale` scrive solo il server. Con la migrazione 0048
     `ruolo_attivo()` dà il ruolo a collaboratori, investitori e clienti con `aal1` solo se il server
     dice `assente`: con `attiva`, con un'altra parola o senza il claim, nessun ruolo. Per
     amministratore e soci non cambia niente: senza `aal2` nessun ruolo, qualunque cosa dica il
     claim.
  3. Nei passi dell'attivazione. `iniziaAttivazione` e `confermaAttivazione`
     (`src/server/auth/accesso.ts`) rifiutano chi ha già un'app, non solo la pagina `/accesso/mfa`:
     con la sola password non si aggiunge una seconda app, nemmeno chiamando l'azione da fuori.
  L'uscita (`esci`, `esciOvunque`) riesce anche se Supabase non risponde: l'evento non si scrive,
  perché non si sa chi sta uscendo, ma la sessione si chiude.
- **Alternative:**
  - Una colonna `profili.seconda_verifica`, scritta all'attivazione e all'azzeramento. Sarebbe una
    copia del dato di Supabase, e le copie si disallineano: quando un fattore si toglie dal pannello
    di Supabase (il ripristino previsto per l'unico amministratore, DA_FARE 8, passo 4) la colonna
    direbbe ancora «attiva» e la persona resterebbe fuori.
  - `ruolo_attivo()` che legge `auth.mfa_factors`. È una tabella interna di Supabase Auth: i
    permessi per leggerla da una funzione di `public` qui non si possono provare (PGlite non ha
    Supabase Auth), e un errore lì fermerebbe ogni query di tutti al primo rilascio.
  - `getUser()` a ogni richiesta anche con `aal2`. Chiuderebbe anche C8, ma aggiunge una chiamata a
    Supabase a ogni pagina di chi lavora nel gestionale tutto il giorno, per una risposta che con
    `aal2` è già nel token firmato.
- **Motivo:** una decisione di sicurezza presa su dati che il browser può riscrivere non vale. Il
  dato vero sta in Supabase Auth: lo si legge lì, quando serve, senza tenerne una copia. Il database
  chiude per difetto: se il server non dice niente (una versione vecchia, un'identità costruita
  male), chi ha solo la password non vede niente invece di vedere troppo.
- **Costi:** per le sessioni `aal1` (chi non ha un'app, e chiunque tra la password e il codice) una
  richiesta a Supabase in più a ogni lettura della sessione. Se Supabase Auth non risponde queste
  persone vedono la pagina d'errore, mentre chi è già a `aal2` continua a lavorare. In cambio, per le
  stesse sessioni un'uscita fatta da un altro dispositivo vale subito (C8, chiusa in parte).
- **Ordine di rilascio:** la 0048 si applica insieme alla versione del gestionale che scrive il
  claim. Con il server di prima e la funzione nuova, collaboratori, investitori e clienti non vedono
  niente finché il server non è aggiornato (si chiude, non si apre). Con il server nuovo e la
  funzione di prima tutto funziona come prima.
- **Prove:** `src/server/auth/supabase.test.ts` (con `aal2` nessuna richiesta in più; con `aal1`
  decide la risposta di Supabase; i fattori del cookie non si leggono mai; guasto, sessione non più
  riconosciuta, utente diverso); `test/db/permessi.test.ts` (sette identità con la sola password
  nella matrice, 22 in tutto; per ogni funzione di `FUNZIONI` niente con l'app attiva o senza il
  claim, e la controprova per chi non ha un'app; senza la 0048 falliscono 44 prove);
  `test/db/accesso.test.ts` (attivazione rifiutata a chi ha già un'app, uscita con Supabase fermo);
  `test/db/sessioni.test.ts` e `test/db/moduli/area.test.ts` (l'investitore tra la password e il
  codice non legge niente di suo); `e2e/accesso.spec.ts` (tra la password e il codice l'area non si
  apre). Le persone di prova dei moduli (`utenteDiProva`) entrano ora come in produzione: con `aal2`
  chi ha l'app, con la sola password chi non ce l'ha.
- **Resta:** la seconda verifica obbligatoria per tutti (C5) è una scelta di Luca (DA_FARE 21). Il
  controllo a mano con un cookie modificato, contro Supabase vero, è nel §7 di SICUREZZA.md (punto
  16) e si fa su staging prima del lancio.

## D-077 · La password senza quella attuale si sceglie solo dopo un link dell'email (C24)

- **Scelta:** senza scrivere la password attuale la password si sceglie in due soli casi, il
  recupero e l'invito, e solo nella sessione che il link dell'email ha appena aperto.
  1. Il permesso. Quando il pulsante della pagina del link apre la sessione (`apriDaLink` in
     `src/server/auth/accesso.ts`), il server scrive il cookie `rg_permesso_password`
     (`src/server/auth/permesso-password.ts`): HttpOnly, firmato con `GESTIONALE_SEGRETO`, legato al
     tipo di link, alla persona e all'id della sessione appena aperta, con la scadenza dentro la
     firma. Vale 15 minuti dopo il recupero e un'ora dopo l'invito. `scegliPassword` e
     `accettaInvito` lo chiedono, e così le loro pagine; senza, niente cambio e una riga
     `permesso_negato` nel registro, al massimo una ogni 10 minuti per persona.
  2. Chi può. Il recupero è per chi ha un profilo attivo, l'invito per chi non ha ancora un
     profilo: agli altri la sessione appena aperta si chiude, con la risposta di un link scaduto e
     `accesso_negato` nel registro. Chi ha già un profilo non cambia la password dall'invito,
     nemmeno con un invito in attesa per la sua email.
  3. Dopo. Salvata la password il permesso si toglie, si esce da tutti i dispositivi, anche da
     quello del link, e si rientra con email e password nuova. La sessione aperta da un link serve
     a scegliere la password, non a lavorare.
  4. Il registro. La sessione aperta da un link lascia `accesso` con il metodo (`invito` o
     `recupero`): prima non lasciava niente.
  5. Supabase. La conferma del link (`confermaLink`) dice la persona e l'id della sessione, letti
     dalla risposta di Supabase a quella richiesta. Il cambio da Sicurezza manda a Supabase anche
     la password attuale (`current_password`), così nel progetto si può accendere «Require current
     password when updating» (DA_FARE 4, passo 1; SICUREZZA.md, K12).
- **Alternative:**
  - Decidere dal claim `amr` del token («questa sessione viene da un link»). Per ogni link
    confermato con il suo codice Supabase Auth scrive lo stesso metodo, `otp`: invito, recupero e
    link magico non si distinguono, e una sessione nata da un link resterebbe «di recupero» per
    tutta la sua vita (fino a 12 ore), non per un quarto d'ora.
  - Una tabella nel database con i permessi aperti. Vuole una migrazione e una pulizia, per un dato
    che vive pochi minuti e che il cookie firmato porta da sé; la revoca non serve, perché il
    permesso muore con la sessione a cui è legato.
  - Legare il permesso alla sola persona, non alla sessione. Chi ha in mano un'altra sessione della
    stessa persona userebbe il permesso aperto da lei in quei minuti.
  - Tenere la sessione del link dopo la scelta, chiudendo solo le altre (come prima per il
    recupero). L'invitato entrerebbe subito, senza un secondo accesso. Ma resterebbe in vita una
    sessione che per Supabase è un recupero, cioè una da cui la password si cambia di nuovo senza
    quella attuale chiamando Supabase direttamente, e il permesso non varrebbe più una volta sola.
  - Lo stesso tempo per i due link. Un invito lasciato a metà si rifà solo con l'amministratore, un
    recupero lo richiede la persona da sé in un minuto: per questo l'invito ha un'ora (quanto la
    sessione resta aperta senza attività) e il recupero un quarto d'ora.
- **Motivo:** «c'è una sessione» non dice da dove viene. Con una sessione rubata, o trovata su un
  computer lasciato aperto, bastava chiamare una delle due azioni per cambiare la password e
  lasciare fuori la persona; l'invito lo faceva anche senza codice e senza chiudere le altre
  sessioni. Il link dell'email prova che chi lo apre ha la casella di posta: il permesso lega quella
  prova alla sessione che il link ha aperto, per poco, e a nient'altro.
- **Costi:** dopo la scelta della password c'è un accesso in più, una volta: l'invitato scrive email
  e password appena scelte (amministratori e soci attivano lì la seconda verifica). Chi apre il link
  del recupero e aspetta più di 15 minuti ne chiede uno nuovo; chi apre l'invito e aspetta più di
  un'ora deve farsi invitare di nuovo. Chi durante il recupero era dentro da un altro dispositivo
  esce anche da lì.
- **Prove:** `src/server/auth/permesso-password.test.ts`; «la password senza quella attuale si
  sceglie solo dopo il link (C24)» in `test/db/accesso.test.ts`; «i link dell'email (invito e
  recupero)» e «cambio della password» in `src/server/auth/supabase.test.ts`; `src/proxy.test.ts`;
  nel browser `e2e/password.spec.ts`. Vitest: 2764 prove verdi in 151 file.
- **Resta:** l'impostazione di Supabase è di Luca (K12). Una sessione aperta da un link di recupero
  vale ancora come una nata dalla password per chi non ha un'app di autenticazione (C38): si chiude
  subito dopo, nello stesso giro. `apriDaLink` non ha un limite per IP (C13). Se Supabase non
  risponde proprio mentre si esce da tutti i dispositivi, la password è già cambiata e la sessione
  del link resta aperta su quel dispositivo (C31). Il controllo a mano contro Supabase vero è nel §7
  di SICUREZZA.md, punto 17.
- **Dopo:** C38 è chiusa (`73de7de`, D-078): la sessione aperta da un link nel gestionale non
  entra. All'accesso si chiude anche la sessione che il browser aveva prima (`cd93506`, D-079).

## D-078 · Nel gestionale si entra solo con una sessione nata dalla password (C38)

- **Scelta:** una sessione di lavoro nasce dalla password. Quella che il link di un'email apre
  serve a scegliere la password, e a nient'altro.
  1. Come nasce una sessione. `SessioneAccesso.conPassword` (`src/server/auth/tipi.ts`) lo dice da
     un dato verificato: nel claim `amr` del token firmato c'è il metodo `password`
     (`conPasswordDaAmr` in `src/server/auth/scadenza.ts`). Supabase Auth lo scrive quando la
     sessione nasce e lo tiene dopo il codice dell'app e a ogni rinnovo del token; per il link di
     un invito, di un recupero o di un link magico scrive `otp`. Senza claim, o con un'altra
     forma, la sessione non è nata dalla password: nel dubbio si resta fuori. In demo lo dice la
     colonna `con_password` della sessione.
  2. Chi lavora. `utenteCorrente` (`src/server/contesto.ts`) dà una persona solo a una sessione
     nata dalla password. Da lì passano le pagine, le azioni e l'identità con cui si legge il
     database: la sessione di un link non vede niente, nemmeno dopo il codice. `richiediUtente`
     la manda all'accesso come chi non è entrato e lascia `permesso_negato` nel registro, con il
     motivo «sessione nata da un link», al massimo una riga ogni 10 minuti per persona.
  3. I passi dell'accesso, che la sessione la leggono da sé. La sessione di un link sceglie la
     password con il suo permesso (`scegliPassword`, `accettaInvito`: D-077). Durante il
     recupero chi ha l'app scrive il codice finché vale il permesso, e dopo il codice torna alla
     scelta della password, qualunque destinazione porti la richiesta (`verificaSecondoPasso`).
     Esce, da quel dispositivo e da tutti. Non attiva un'app di autenticazione
     (`iniziaAttivazione`, `confermaAttivazione`) e non cambia la password da Sicurezza
     (`cambiaPasswordDaDentro`). Il permesso è solo della sessione nata dal link: una nata dalla
     password non lo ha, nemmeno se il cookie del permesso porta il suo id.
  4. Quando non serve più. Senza permesso, o con il permesso scaduto, la sessione di un link si
     chiude al primo passo dell'accesso che prova (la scelta della password, il codice): cookie
     tolti e sessione chiusa su Supabase. Una pagina non la chiude, perché da una pagina i cookie
     non si scrivono: lì viene solo rifiutata, e finisce alla scadenza, al primo accesso con la
     password da quel browser (D-079) o quando la password viene scelta.
  5. Nessuna migrazione. Il database non cambia: la sessione di un link non arriva a chiedergli
     niente, perché `utenteCorrente` non le dà un'identità.
- **Alternative:**
  - Decidere nel proxy. Il proxy rinnova le sessioni e guarda scadenze e origini; chi è una
    persona lo decide `utenteCorrente`, che costruisce anche l'identità per il database. Nel
    proxy servirebbe l'elenco delle pagine che la sessione di un link può aprire, da tenere uguale
    a quello che le azioni decidono già, e `utenteCorrente` dovrebbe rifiutarla lo stesso: due
    posti per una regola.
  - Un claim scritto dal server e controllato dal database, come per la seconda verifica (0048).
    Lì serviva perché il database doveva distinguere due sessioni che il server lasciava entrare
    tutte e due. Qui la sessione di un link non riceve un'identità e al database non arriva:
    sarebbe una migrazione in più per una regola che ha un solo punto di passaggio.
  - Dalla pagina dell'accesso, rimandare la sessione di un link alla scelta della password. Chi
    ha lasciato il recupero a metà lo ritroverebbe da solo. Ma la pagina dell'accesso deve
    restare quella dove si entra con la password: chi a metà del recupero si ricorda la password,
    o un'altra persona su quel computer, non arriverebbe più al modulo finché il permesso vale.
  - Accettare link più codice dell'app come un accesso completo. Sono due prove, ma nessuna è la
    password: il blocco dopo cinque errori protegge la password, e chi legge la casella di posta
    e ha il telefono entrerebbe senza passarci mai. A chi lavora non si toglie niente: la
    password la scrive comunque a ogni accesso.
  - Chiudere la sessione di un link appena chiede una pagina del gestionale. Da una pagina i
    cookie non si scrivono: servirebbe una rotta in più da cui far passare ogni rifiuto, e chi a
    metà del recupero apre per sbaglio un'altra pagina lo perderebbe.
  - Usare `amr` per dare il permesso di scegliere la password (scartata in D-077). Resta
    scartata: il permesso è il cookie firmato, che vale pochi minuti. Qui `amr` serve al
    contrario, a negare il lavoro, e per negare basta sapere che la password non c'è stata.
- **Motivo:** il link di un'email prova che chi lo apre legge quella casella di posta, non che sa
  la password. A collaboratori, investitori e clienti senza app bastava il link di recupero per
  entrare, senza cambiare niente e senza che la persona se ne accorgesse; con un link magico
  chiesto a Supabase direttamente non restava nemmeno una riga nel registro. E da quella sessione
  si poteva mettere la propria app di autenticazione sull'accesso di un altro.
- **Costi:** nessuno per chi usa il gestionale come previsto: dopo un invito o un recupero si
  rientrava già con la password nuova (D-077). Chi lascia il recupero a metà e apre un'altra
  pagina trova l'accesso; la scelta della password resta aperta finché vale il permesso. Il
  gestionale dipende dal claim `amr` di Supabase: se un giorno un accesso normale non portasse
  più il metodo `password` non entrerebbe nessuno, e si vedrebbe subito (SICUREZZA.md, §7, punto
  25, passo 3).
- **Prove:** «la sessione è nata dalla password? Lo dice «amr»» in
  `src/server/auth/scadenza.test.ts`; «com'è nata la sessione lo dice «amr» nel token firmato» in
  `src/server/auth/supabase.test.ts`; «una sessione nata da un link dell'email non entra nel
  gestionale (C38)» in `test/db/sessioni.test.ts` (senza il controllo in `utenteCorrente`
  falliscono 5 prove); «una sessione nata da un link serve solo a scegliere la password (C38)» in
  `test/db/accesso.test.ts`; nel browser `e2e/password.spec.ts`, anche con il recupero di chi ha
  l'app. Vitest: 2783 prove verdi in 151 file; nel browser 45, su computer e telefono.
- **Resta:** un recupero lasciato a metà in un browser che non torna lascia su Supabase una
  sessione che il gestionale non accetta ma che lì vale ancora: la limitano «Secure password
  change» (K13, di Luca) e il time-box delle sessioni (K2, piano Pro). Attivare la prima app non
  chiede di nuovo la password (C40, più avanti in questo giro). Il controllo a mano contro
  Supabase vero è nel §7 di SICUREZZA.md, punto 25.

## D-079 · All'accesso si chiude la sessione che il browser aveva prima (C39)

- **Scelta:** dopo una password giusta `accedi` (`src/server/auth/supabase.ts`) chiude su Supabase
  la sessione che il browser aveva fino a quel momento, e solo quella.
  1. Quale. Prima di mandare la password il server legge dal cookie il token d'accesso della
     sessione in uso (`tokenInUso`). Se l'accesso riesce, e il token nuovo è un altro, chiede a
     Supabase di chiudere la sessione di quel token (`chiudiSessioneDi`: `POST /logout` con
     `scope` `local`, la stessa chiamata di «Esci»). Gli altri dispositivi della persona restano
     dentro.
  2. Quando no. Con una password sbagliata, o se Supabase non risponde, la sessione di prima
     resta com'è: chi sbaglia la password a metà di un recupero non perde il recupero.
  3. Se non riesce. L'accesso vale lo stesso: una persona con la password giusta non resta
     fuori perché Supabase ha rifiutato un'altra chiamata. Nei log resta lo stato della risposta,
     senza token e senza email; 401, 403 e 404 vogliono dire che era già chiusa, e non lasciano
     niente.
  4. Il cookie. È l'unico punto dove il server usa `getSession()`, cioè legge la sessione dal
     cookie senza verificarla: prende il token e nient'altro, non ci decide niente, e Supabase il
     token lo ricontrolla da sé. I dati dell'utente che il cookie porta accanto non si leggono
     (D-076).
  5. In demo `accedi` chiude la riga della sessione di prima, così le prove nel browser vedono lo
     stesso comportamento.
- **Alternative:**
  - Uscire prima di mandare la password. Più semplice, ma una password sbagliata chiuderebbe la
    sessione di un recupero in corso, e la persona dovrebbe chiedere un altro link.
  - Provare la password con un client senza cookie, uscire, e rifare l'accesso. Due accessi a
    Supabase per ogni ingresso, cioè il doppio contro i suoi limiti di frequenza (K10), e due
    sessioni aperte per chiuderne una.
  - Dopo l'accesso, uscire dalle altre sessioni (`scope` `others`). Chiuderebbe a ogni accesso
    anche il telefono e l'altro computer della persona: è la scelta giusta per un cambio di
    password, non per un ingresso.
  - Lasciare com'era e contare sulla scadenza. Nel gestionale quella sessione non dava già
    niente (D-076, D-078); ma su Supabase restava aperta, e da una sessione nata da un link la
    password si cambia senza quella attuale.
- **Motivo:** ASVS V7.2.4 chiede che a ogni autenticazione nasca un token nuovo e quello di prima
  finisca. I token nuovi c'erano; quello di prima restava valido per chi aveva copiato i cookie.
  Contava poco per le sessioni complete, che «Esci» chiude, e di più per quelle lasciate a metà,
  dove nessuno preme «Esci»: tra la password e il codice, o dopo un link di recupero.
- **Costi:** una chiamata in più a Supabase, solo quando il browser aveva già una sessione: chi
  entra da un browser pulito non la fa.
- **Prove:** «la sessione che il browser aveva prima» in `src/server/auth/supabase.test.ts`
  (chiusa dopo un accesso riuscito, con il suo token e `scope` `local`; lasciata dopo una
  password sbagliata o un guasto; niente da chiudere senza sessione o senza token; l'accesso
  vale anche se la chiusura fallisce; i dati dell'utente del cookie non si leggono);
  `e2e/accesso.spec.ts` («rientrando con la password, la sessione che il browser aveva prima si
  chiude»). Vitest: 2792 prove verdi in 151 file; nel browser le 29 di accesso, password, uscita
  e area dell'investitore.
- **Resta:** la chiusura è provata con un client finto e in demo, non contro Supabase vero
  (SICUREZZA.md, §7, punto 25, passo 4). Un browser che non torna non chiude niente: per quelle
  sessioni restano K13 e K2.
