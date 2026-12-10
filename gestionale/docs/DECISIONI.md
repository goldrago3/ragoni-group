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
  correzione), nell'ordine conti e mercato; operazioni e cassa; aste e investitori; impostazioni e
  cantieri; rubrica e sopralluogo; area investitori e cruscotto; Renovation e documenti; area del
  cliente e importazione; sito. Ogni coppia si integra (tipi, prove, lint, build, commit) prima della
  successiva. Gli agenti leggono `docs/SVILUPPO.md` e le sezioni che servono di
  `docs/MODELLO_DATI.md` invece di circa 350 KB di sorgenti, e lavorano in poche chiamate. Sostituisce
  i tre gruppi in parallelo di D-034; resta l'ordine «prima tutti i moduli in piedi, poi la
  profondità».
- **Alternative:** tre gruppi da 4-6 agenti in parallelo (D-034); un modulo alla volta.
- **Motivo:** il limite di utilizzo si azzera ogni 5 ore ed è condiviso con le altre sessioni. Con
  otto agenti insieme la finestra finiva in 20 minuti e il limite fermava tutti a metà: ogni agente
  interrotto perdeva il contesto e il successivo rileggeva tutto. Con due agenti alla volta se ne
  interrompono meno, e la guida dimezza il costo di ogni chiamata.
