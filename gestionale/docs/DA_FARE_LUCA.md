# Da fare (Luca)

> **IL REPOSITORY È PUBBLICO.** `goldrago3/ragoni-group` è visibile a chiunque su GitHub (ricontrollato
> il 23 dicembre 2026). Per questo nel codice i parametri economici sono valori di esempio (DECISIONI.md, D-002).
> Rendilo privato prima di tutto il resto: punto 1.

Le cose che solo tu puoi fare, in ordine di priorità, con i passi esatti. Nessuno di questi passi è
stato fatto da me: niente deploy, niente account, niente email, niente dati veri.

Legenda: **[prima del lancio]** serve per usare il gestionale; **[dopo]** si può fare con calma.

---

## 1. Rendere privato il repository [prima del lancio]

1. GitHub → `goldrago3/ragoni-group` → **Settings** → **General**.
2. In fondo, **Danger Zone** → **Change repository visibility** → **Make private** → conferma.
3. Il collegamento con Vercel continua a funzionare: Vercel legge i repository privati dell'account collegato.

Quello che è stato pubblico finora (il codice del sito) può essere già stato copiato. Nel ramo
`gestionale-v1` non ci sono segreti né dati veri.

Da privato, GitHub Actions ha un tetto gratuito di minuti al mese (2.000 sul piano Free). Ogni push sul
ramo fa girare i controlli (circa 10-15 minuti in tutto): se il tetto si avvicina, in
`.github/workflows/controlli.yml` togli `gestionale-v1` da `on.push.branches` e tieni solo le pull request.

## 2. Unire i rami in `main` [prima del lancio]

Ci sono due rami pronti a entrare in `main`: `gestionale-v1` (questo) e `area-riservata` (il design
dell'area investitori, di un'altra sessione).

1. Apri una pull request di `gestionale-v1` verso `main` e aspetta i controlli verdi (sito e gestionale).
2. Unisci. Poi apri e unisci quella di `area-riservata`.
3. Conflitti attesi: nessuno su `src/lib/config.ts` (la costante `AREA_RISERVATA_URL` è scritta identica
   nei due rami, D-031). Se git ne segnala in `src/lib/contenuti/it.ts` o `en.ts`, tieni entrambe le
   aggiunte: `piede.areaRiservata` (questo ramo) e il blocco `areaRiservata` (l'altro).
4. Il design dell'area investitori va integrato nel gestionale quando sul ramo `area-riservata` la parte 5
   del PROGRESSO è chiusa (D-030): se a quel punto il lavoro non è finito, scrivi «continua».

## 3. Applicare le migrazioni del database [prima del lancio]

Le migrazioni `0004` e successive creano il gestionale nello stesso progetto Supabase del sito. Si
applicano con lo stesso strumento del sito, prima su staging e poi su produzione.

1. Supabase, progetto di **staging** → **Database → Settings → SSL Configuration** → **Download
   certificate**. Salva il file fuori dal repository (per esempio in una cartella `certificati` del tuo
   computer). È lo stesso certificato del punto 5, passo 3.
2. Nella cartella principale del repository, file `.env.local` (non va mai nel repository) con
   `SUPABASE_URL` e `SUPABASE_DB_PASSWORD` del progetto di **staging**, più
   `SUPABASE_CA_CERT_FILE` = il percorso completo del file del passo 1 (per esempio
   `/Users/<nome>/certificati/supabase-staging.crt`; `~` non vale). Lo script delle migrazioni
   verifica il server con quel certificato: se manca si ferma con «Manca il certificato della CA di
   Supabase…», prima di mandare la password. Se risponde «Connessione al database non riuscita
   (SELF_SIGNED_CERT_IN_CHAIN)» o un altro codice di certificato, riscarica il certificato dal
   progetto giusto; non togliere la verifica.
3. `npm run db:migra -- --stato`: elenca le migrazioni già applicate e quelle da applicare, senza
   applicarne nessuna. Dalla `0031_gestionale_sicurezza.sql` in poi devono risultare tutte
   **da applicare**. Poi Supabase → **SQL Editor**: questa query, che vede anche i nomi che tra i
   file non ci sono più, deve tornare vuota.
   `select nome, applicata_il from public._migrazioni where nome >= '0031' order by nome;`
   Se torna qualcosa, fermati e scrivimelo («continua» con l'elenco). `db:migra` salta un file con
   un nome già applicato, e alcune di queste migrazioni sono state sul ramo anche in una versione
   diversa con lo stesso nome: della `0031` le modifiche più recenti non girerebbero e quattro
   eventi del registro fallirebbero; la prima stesura della `0033` e della `0034` aveva altre
   funzioni e colonne (per esempio `sopralluoghi.stato` invece di `in_corso`). La `0035` prima si
   chiamava `0038_gestionale_integrazione_rubrica_sopralluogo.sql`: anche quel nome non deve
   comparire. In tutti questi casi sistemo io, con una migrazione nuova. Dopo la
   `0036_gestionale_area.sql` non ci sono la `0037` e la `0038`: non sono servite (D-057), non
   mancano. Lo stesso per i numeri da `0042` a `0046`: dopo la `0041` vengono la
   `0047_gestionale_ricerca_in_parole_iva_4.sql` (D-074) e la
   `0048_gestionale_seconda_verifica.sql` (D-076), che è l'ultima.
   La `0048` va applicata insieme alla versione del gestionale che la conosce. Al primo lancio
   succede da sé, perché il gestionale online parte già da quella versione. Se un giorno la
   applicassi a un database con un gestionale più vecchio ancora online, collaboratori, investitori
   e clienti non vedrebbero niente finché non lo aggiorni: non si rompe nulla, ma restano fermi.
4. `npm run db:migra`: le applica in ordine, ognuna in una transazione.
5. Supabase → **Advisors → Security Advisor**: gli avvisi su Auth (password violate, scadenza dei
   codici) si risolvono al punto 4; gli altri scrivimeli («continua» con il testo dell'avviso).
6. Supabase → **Database → Extensions** → cerca `pg_graphql` e, se è attiva, spegnila: né il
   gestionale né il sito usano GraphQL. **Non** spegnere la Data API: il sito la usa con la chiave
   segreta per richieste e iscritti. Dopo la `0031` chi usa il proprio token direttamente con la Data
   API non legge e non scrive niente (DECISIONI.md, D-049).
7. Prova il gestionale contro staging (punti 4-8 con i valori di staging). Su staging entra anche con
   tre utenti di prova di un cantiere (un'impresa, un tecnico, un cliente) e controlla la `0020`:
   l'impresa vede il computo senza prezzi e non vede il budget; il tecnico vede la squadra con
   telefono ed email; il cliente vede il cronoprogramma senza note.
   Controlla anche la `0048`, con due investitori di prova. Il primo senza app di autenticazione:
   entra con la sola password e vede la sua area. Il secondo attiva la seconda verifica dal suo
   profilo, esce e rientra: tra la password e il codice la sua area non si apre, torna sempre alla
   pagina del codice; dopo il codice la vede. Se il primo non vede niente, scrivimelo («continua»):
   vuol dire che il database è avanti rispetto al gestionale. La prova con il cookie modificato è in
   SICUREZZA.md, §7, punto 16.
   Prova anche la cancellazione dei dati di una persona di prova: in Rubrica aggiungile una voce di
   storico e un collegamento con una nota, poi Impostazioni → Privacy → la persona →
   «Cancella i dati». Nella sua scheda storico e nota non ci sono più, e in testa c'è
   «Dati personali cancellati il …».
8. Sempre su staging, dopo aver caricato almeno un documento o una foto, Supabase → **SQL Editor**.
   Questa deve dare un numero più grande di 0:
   `select count(*) from storage.objects where bucket_id = 'archivio';`
   e questa un numero (anche 0), non un errore:
   `select count(*) from public.file_mai_confermati(1000);`
   Se no, scrivimelo («continua» con quello che vedi): la pulizia notturna non toglierebbe i file
   caricati e mai confermati (`0035`). Non fa danni, ma quei file resterebbero nell'archivio.
9. Solo dopo ripeti i passi 1-6 con il certificato e i valori di **produzione**, e il passo 8 dopo
   il primo documento caricato.

Le migrazioni `0001`-`0003` (quelle del sito) non sono state toccate. Dalla `0031`, però, le foto del
sito nel bucket `foto` non si caricano più con il token dell'amministratore: caricale da Supabase →
**Storage** → `foto` → **Upload file**.

## 4. Impostazioni di Supabase Auth [prima del lancio]

Nel pannello di Supabase del progetto (prima staging, poi produzione):

1. **Authentication → Sign In / Providers**:
   - «Allow new users to sign up»: **spento** (si entra solo su invito).
   - Email: attiva; «Minimum password length» **12** (la stessa regola del gestionale);
     «Password Requirements» **senza caratteri obbligatori** (il gestionale non li chiede: conta la
     lunghezza).
   - Email: «Prevent use of leaked passwords» **acceso** (serve il piano Pro). Supabase rifiuta le
     password già uscite da violazioni note, anche quando qualcuno cambia la password chiamando
     Supabase direttamente; il gestionale controlla solo le 10.000 più comuni (SICUREZZA.md, K3). Se
     resti sul piano gratuito, la lacuna resta aperta.
   - Email: «Require current password when updating» **acceso** (c'è anche nel piano gratuito). Il
     gestionale chiede già la password attuale per cambiarla da Sicurezza, e la manda a Supabase;
     con questa impostazione la pretende anche Supabase da chi lo chiama direttamente con una
     sessione presa a qualcuno (SICUREZZA.md, K12). Inviti e recupero continuano a funzionare: a chi
     arriva da un link dell'email Supabase non la chiede. Dopo averla accesa, su staging prova un
     cambio da Sicurezza, un invito e un recupero (SICUREZZA.md, §7, punto 17).
   - Email: «Secure password change» **acceso** (nella documentazione di Supabase si chiama
     «Require reauthentication when changing password»). A una sessione nata più di 24 ore prima
     Supabase chiede un codice mandato per email prima di cambiare la password. Lavorando nel
     gestionale non te ne accorgi: lì una sessione dura al massimo 12 ore. Serve per le sessioni
     che il gestionale non vede più, come un recupero lasciato a metà su un computer non tuo
     (SICUREZZA.md, K13). Dopo averla accesa, su staging riprova un cambio da Sicurezza, un
     invito e un recupero (SICUREZZA.md, §7, punto 25).
   - Email: «Email OTP Expiration» **3600** (secondi: un'ora; il massimo è 86400). È la durata dei
     link d'invito e di recupero; Supabase consiglia di non superare l'ora, e il Security Advisor
     segnala i valori più alti. L'invito del gestionale vale 7 giorni, il link solo un'ora: chi lo
     apre tardi vede «Il link dell'invito non è valido o è scaduto». Allora da Impostazioni → Utenti
     e inviti premi «Revoca» sull'invito e poi «Invita una persona» di nuovo.
2. **Authentication → URL Configuration**:
   - Site URL: `https://app.ragonigroup.com`
   - Redirect URLs: `https://app.ragonigroup.com/**`
3. **Authentication → Emails → Templates**:
   - **Invite user**, nel link del messaggio:
     `https://app.ragonigroup.com/accesso/invito?token_hash={{ .TokenHash }}&type=invite`
   - **Reset password**, nel link del messaggio:
     `https://app.ragonigroup.com/accesso/nuova-password?token_hash={{ .TokenHash }}&type=recovery`
   - Il link porta a una pagina con un bottone: i programmi di posta che aprono i link da soli non
     consumano l'invito (D-024).
4. **Authentication → Multi-Factor**: TOTP **attivo** (è obbligatorio per amministratori e soci).
5. **Authentication → Emails → SMTP Settings**: il servizio di Supabase manda pochissime email
   l'ora. Per gli inviti veri serve un SMTP tuo (un fornitore europeo con un piano gratuito basta
   per i volumi di un gestionale interno). È una scelta tua: io non ho creato account. Lo stesso
   fornitore servirà agli avvisi dell'area dell'investitore: oggi, in «Avvisi», l'investitore
   sceglie quali vuole anche per email («Mandami un'email per»: «Nuovo avanzamento lavori», «Unità
   venduta», «Pagamento effettuato») e la scelta si salva, ma non parte nessuna email (DECISIONI.md,
   D-055). Quando hai scelto il fornitore, scrivimi quale e da quale indirizzo devono partire
   («continua»): collego l'invio.
6. **Authentication → Rate Limits** (SICUREZZA.md, K10): sono l'unica difesa contro chi prova
   password e codici chiamando Supabase direttamente, senza passare dal gestionale. Il gestionale
   arriva a Supabase sempre dagli indirizzi di Vercel, quindi questi limiti contano tutte le persone
   del gestionale insieme. Lascia i valori predefiniti; se abbassi quelli degli accessi e delle
   verifiche, non scendere sotto, per esempio, 30 ogni 5 minuti. Alcuni non si cambiano (i codici
   della seconda verifica: 15 al minuto per indirizzo). Se un limite scatta, il gestionale mostra
   «Qualcosa non ha funzionato. Riprova tra poco.» e il tentativo non conta come password sbagliata.
7. Facoltativo, piano Pro: **Authentication → Sessions**, «Time-box user sessions» **12 ore** e
   «Inactivity timeout» **2 ore**. La scadenza la fa già il gestionale (60 minuti senza attività, 12
   ore al massimo, DECISIONI.md, D-050): questo è un secondo livello. Non mettere 1 ora
   d'inattività: Supabase la conta dall'ultimo rinnovo del token, che avviene circa una volta l'ora,
   e chiuderebbe anche la sessione di chi sta lavorando.

## 5. Utente del database dedicato al gestionale [prima del lancio]

Il server del gestionale si collega con un utente che da solo non legge niente e che, a ogni richiesta,
prende il ruolo della persona (D-003): così le policy valgono sempre.

1. Supabase → **SQL Editor** (produzione), una volta:

   ```sql
   create role gestionale_server with login password 'UNA-PASSWORD-LUNGA-CASUALE' noinherit;
   grant authenticated to gestionale_server;
   grant service_role to gestionale_server;
   ```

   La password generala con `openssl rand -base64 32` e tienila solo nel gestore di password.
   Se Supabase rifiuta il secondo `grant`, scrivimelo («continua» con il messaggio d'errore).
2. Supabase → **Connect** → **Transaction pooler** (porta **6543**): copia l'indirizzo e sostituisci
   l'utente `postgres.<ref>` con `gestionale_server.<ref>` e la password con quella del passo 1. È il
   valore di `DATABASE_URL`. Non aggiungere parametri del TLS (`ssl`, `sslmode`, `sslrootcert`,
   `sslcert`, `sslkey`, `sslnegotiation`, `uselibpqcompat`; per esempio niente `?sslmode=require` in
   fondo): li decide il gestionale, e in produzione si ferma con «DATABASE_URL non deve avere …».
3. Supabase → **Database → Settings → SSL Configuration** → **Download certificate**: il contenuto del
   file (tutto il PEM, da `-----BEGIN CERTIFICATE-----` alla fine) è il valore di `DATABASE_CA_CERT`.
   È lo stesso file che hai scaricato al punto 3, passo 1, per quel progetto. In produzione è
   obbligatorio: senza, il gestionale si ferma al primo uso e nei log di Vercel compare il nome
   `DATABASE_CA_CERT`.

## 6. Segreti del gestionale [prima del lancio]

Da generare sul tuo computer, una volta per ambiente (staging e produzione hanno valori diversi):

```bash
openssl rand -base64 48
```

È `GESTIONALE_SEGRETO` (firma i link, le impronte di email e IP e il cookie dell'ultima attività, che fa
scadere le sessioni). In produzione è obbligatorio: senza, il gestionale chiude ogni sessione e non si
resta dentro. Se lo cambi, chi è entrato da più di 60 minuti deve rientrare.

```bash
echo "1:$(openssl rand -base64 32)"
```

È `GESTIONALE_CHIAVI_CIFRATURA` (cifra codice fiscale, IBAN e dati del documento d'identità delle
persone; le scansioni dei documenti caricate come file no: quelle restano cifrate solo come tutto il
resto sui dischi di Supabase, SICUREZZA.md, C6).

```bash
openssl rand -base64 48
```

È `CRON_SECRET`: Vercel lo manda ogni notte alla pulizia di conservazione (`gestionale/vercel.json`,
`/api/conservazione`). Senza, la pulizia non parte da sola e va lanciata a mano da Impostazioni →
Privacy → «Applica adesso».

**Salva una copia di `GESTIONALE_CHIAVI_CIFRATURA` fuori da Vercel** (gestore di password o carta in
cassaforte): se la perdi, i dati cifrati non si leggono più. Per cambiarla: aggiungi la nuova con il
numero successivo (per esempio `1:VECCHIA,2:NUOVA`) e rifai il deploy; poi Impostazioni → **Chiavi di
cifratura** → «Ricifra con la chiave attiva» → «Ricifra»; quando la vecchia risulta «Non usata: si può
togliere», toglila dalla variabile. I passi completi sono in SICUREZZA.md, §6.

**Chi entra nei pannelli** (SICUREZZA.md, K5). Chi entra in GitHub, Vercel o Supabase può leggere o
cambiare questi segreti e il database:

1. GitHub → la tua foto in alto a destra → **Settings → Password and authentication** → **Enable
   two-factor authentication**, con un'app di autenticazione. Salva i codici di recupero nel gestore
   di password.
2. Vercel → **Account Settings → Authentication**: attiva la verifica in due passaggi
   (Two-Factor Authentication) con un'app di autenticazione. Se entri in Vercel con GitHub, conta
   anche quella di GitHub.
3. Supabase → **Account settings → Security**: aggiungi un'app di autenticazione. Supabase non dà
   codici di recupero: registra una seconda app, su un altro dispositivo. Con il piano Pro, in
   **Organization → Security** accendi «Require MFA to access organization»: vale per tutti i membri.
4. Nei tre pannelli tieni solo le persone che servono. Scrivi in una nota del gestore di password chi
   vede i segreti e chi è proprietario dei progetti; quando qualcuno esce, toglilo e cambia i segreti
   che ha visto (SICUREZZA.md, §6).

## 7. Progetto Vercel del gestionale [prima del lancio]

1. Vercel → **Add New → Project** → importa `goldrago3/ragoni-group` una seconda volta.
2. **Root Directory**: `gestionale`. Framework: Next.js (lo trova da solo). Regione: `fra1` (è già in
   `gestionale/vercel.json`).
3. **Environment Variables**, per **Production** e per **Preview** (le anteprime con i valori di
   staging); i nomi sono in `gestionale/.env.example`. Le anteprime girano come la produzione: se in
   Preview manca `DATABASE_CA_CERT` o `NEXT_PUBLIC_SUPABASE_URL` non è in https, il gestionale si
   ferma al primo uso; se manca `GESTIONALE_SEGRETO`, chiude ogni sessione.
   - `GESTIONALE_URL` = `https://app.ragonigroup.com`
   - `GESTIONALE_SEGRETO`, `GESTIONALE_CHIAVI_CIFRATURA`, `CRON_SECRET` (punto 6)
   - `DATABASE_URL`, `DATABASE_CA_CERT` (punto 5; il PEM si incolla così com'è, su più righe)
   - `NEXT_PUBLIC_SUPABASE_URL` (per esempio `https://<progetto>.supabase.co`, sempre in https),
     `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Supabase → Project Settings → API Keys: la chiave
     «publishable»)
   - `SUPABASE_SECRET_KEY` (la chiave «secret», `sb_secret_…`: solo qui, mai altrove)
   - `SDI_FORNITORE` = `finto` (finché non scegli il fornitore, punto 11)
   - **Non** mettere `GESTIONALE_DEMO`: il build si fermerebbe apposta.
4. **Settings → Domains**: aggiungi `app.ragonigroup.com` e crea il record DNS che Vercel indica.
5. Primo deploy. Controllo: `https://app.ragonigroup.com/api/salute` risponde, e
   `https://app.ragonigroup.com/` porta all'accesso. Poi controlla le intestazioni di sicurezza sul
   dominio vero, dal Terminale:
   - `curl -sI https://app.ragonigroup.com/accesso`: la riga `content-security-policy` contiene
     `'nonce-`, `frame-ancestors 'none'` e, in `connect-src`, l'indirizzo di Supabase
     (`https://<progetto>.supabase.co`): senza, foto del sopralluogo e file grandi non si caricano.
   - Su un file statico:
     `curl -sI "https://app.ragonigroup.com$(curl -s https://app.ragonigroup.com/accesso | grep -o '/_next/static/[^"]*\.js' | head -1)"`:
     c'è `content-security-policy: frame-ancestors 'none'`.
   - Nel browser: entra, apri gli strumenti per sviluppatori → **Network**, premi «Esci» e apri la
     richiesta `esci`: tra le intestazioni della risposta c'è `clear-site-data: "cache", "cookies",
     "storage"`. Alla scadenza della sessione (60 minuti senza attività) la prima pagina che apri
     rimanda all'accesso con `clear-site-data: "cache", "cookies"`, senza "storage": è voluto, così
     foto e bozze del sopralluogo restano sul telefono (D-054).
   - Una foto, sull'anteprima: /sopralluogo → un immobile di prova → «Inizia il sopralluogo», poi
     «Scegli dalla galleria» (dal computer va bene). La foto va dal browser direttamente
     all'archivio di Supabase, con un link firmato: sotto deve comparire «Caricata». Se resta ferma
     o dà errore, scrivimelo («continua» con il testo sotto la foto e l'errore in rosso negli
     strumenti per sviluppatori → **Console**, per esempio di CSP o di CORS). In produzione guarda
     la stessa cosa al primo sopralluogo vero.
   Se una manca, scrivimelo («continua» con quello che vedi). Conviene guardare le stesse intestazioni
   già sulla prima anteprima (Preview), prima del dominio vero: è il primo posto dove si vede come
   Vercel le applica. Le anteprime sono protette dall'accesso di Vercel, quindi lì guardale dal
   browser in cui sei entrato in Vercel (strumenti per sviluppatori → **Network** → la richiesta della
   pagina o del file → intestazioni della risposta) invece che con `curl`.
6. **Settings → Cron Jobs**: c'è «/api/conservazione» ogni notte. Il giorno dopo, in Impostazioni →
   Registro, filtro «Eventi», trovi l'esito della pulizia. La parte dei file caricati e mai
   confermati non scrive nel registro: se non riesce, nei log di Vercel (**Logs**) c'è la riga
   «[conservazione] file mai confermati non tolti». Se la vedi, scrivimelo.
7. `GESTIONALE_URL` deve essere l'indirizzo vero: le istruzioni dei token MCP (Impostazioni → Token)
   mostrano da lì l'indirizzo di `/api/mcp` da dare a Claude.

## 8. Il primo amministratore [prima del lancio]

Gli altri li inviterai tu dal gestionale (Impostazioni → Utenti); il primo si crea a mano.

1. Supabase → **Authentication → Users → Add user → Create new user**: la tua email, una password di
   almeno 12 caratteri, «Auto Confirm User» acceso.
2. Supabase → **SQL Editor**:

   ```sql
   insert into public.profili (id, nome, email, ruolo, lingua)
   select id, 'NOME E COGNOME', email, 'amministratore', 'it'
   from auth.users where email = 'LA-TUA-EMAIL';
   ```

   (Il trigger aggiunge la stessa persona alla tabella `amministratori` del sito.)
3. Entra su `https://app.ragonigroup.com/accesso`: al primo accesso il gestionale chiede di attivare la
   seconda verifica con un'app di autenticazione (codice di 6 cifre). Senza, non si entra.
4. **Un secondo amministratore, o la procedura scritta.** Azzerare la seconda verifica di un
   amministratore lo può fare solo un altro amministratore. Con uno solo, se perdi il telefono il
   recupero si fa dal pannello: Supabase → Authentication → Users → la persona → togliere il fattore
   MFA; poi al primo accesso la riattivi.

## 9. Parametri veri e dati della società [prima del lancio]

Nel codice ci sono solo valori di esempio (repository pubblico). Anche le due soglie del Calcolo ROI
(«ROI per l'offerta massima» e «ROI per il prezzo limite», nel gruppo «calcolo») sono inventate:
finché non scrivi le tue, offerta max e prezzo limite non sono i tuoi numeri. Dopo il primo accesso:

1. **Impostazioni → Parametri**: per ogni gruppo («calcolo», «vendite», «imposte», «max_veloce»,
   «aste», «renovation», «conservazione») scrivi i valori veri con la data da cui valgono. Ogni modifica è
   una versione nuova: lo storico resta. Finché un gruppo è di esempio, il gestionale lo dice in alto.
2. Gruppo **«societa»**: ragione sociale, partita IVA, codice fiscale, regime fiscale, sede, PEC, IBAN
   ed email per la privacy di Ragoni Group e di Ragoni Renovation. Servono alle fatture elettroniche e
   alle informative (il titolare si legge da lì; dove manca un dato compare «[da completare nei
   parametri]»).
3. Aliquote, imposte e regimi sono stime da validare col commercialista (punto 12): il gestionale lo
   scrive accanto a ogni numero fiscale.
4. Gruppo **«max_veloce»**: le uscite €/mq per zona usano i nomi di zona che scriverete su immobili e
   lotti. Con una zona che non è nei parametri il max veloce non si calcola.
5. Gruppo **«aste»**: frazione dell'offerta minima sulla base (di norma 0,75, art. 571 c.p.c.) e ribasso
   a ogni asta deserta (fino a un quarto, art. 591 c.p.c.). Chiedi ai delegati se nei vostri tribunali
   il ribasso è sempre lo stesso: il triage ne usa uno solo.
6. Gruppo **«conservazione»**: dopo la revisione dell'avvocato (punto 12) scrivi i tempi confermati,
   con data di partenza e nota. Finché non lo fai sono valori di esempio, e il gestionale lo dice.
7. Con i parametri veri, riapri i Calcoli ROI salvati con quelli di esempio (sono segnati «parametri di
   esempio»): **Nuova versione**, poi **Salva il calcolo**. Il server ricalcola e aggiorna offerta max e
   prezzo limite dell'immobile.
8. Un'operazione che fa caso a sé (una provvigione di vendita diversa, un altro costo del denaro) non
   chiede di cambiare i parametri: nel Calcolo ROI, in fondo, c'è «Parametri di questo calcolo», che
   vale solo per quel calcolo (DECISIONI.md, D-068).

## 10. Prova d'accettazione del Calcolo ROI con i numeri veri [fatta il 23/12/2026]

Il motore fa i conti come i tuoi fogli (DECISIONI.md, D-066): due scenari, Target e Best, offerta max
e prezzo limite sul Target, cessione del preliminare con il «se salta». Nel repository è provato al
centesimo su sette casi inventati (acquisto, cessione, preventivo). I fogli veri non possono stare in
un repository pubblico, quindi il confronto con quelli si fa con un file che resta fuori.

Fatto il 23/12/2026: sei casi veri (tre operazioni, per ognuna acquisto e cessione), tutti uguali al
foglio al centesimo. Il file sta tra i file del progetto di lavoro, in
`gestionale/verifica-conti/casi-veri.json`, insieme a una seconda copia indipendente delle formule.

Si rifà quando cambia il template, o per aggiungere un'operazione:

1. Copia quel file in `gestionale/src/conti/prove/accettazione.locale.json` (il nome `*.locale.json` è
   escluso da git: non finisce nel repository).
2. Per un caso nuovo aggiungi una voce in `casi`: gli ingressi come sono scritti nel foglio e gli
   attesi letti dalle sue celle. Il formato è in `gestionale/src/conti/LEGGIMI.md`, «Le prove».
3. In `gestionale/`: `npm run prova:conti`. I casi locali girano insieme agli altri, con la stessa
   tolleranza (mezzo centesimo).

Il foglio «Calcolo ROI preventivo» è già nel motore, ma non ha ancora la sua schermata: finché non c'è,
nel gestionale un calcolo salvato come «Preventivo» usa le stesse voci del definitivo.

## 11. Fornitore per l'invio allo SDI [dopo]

Le fatture elettroniche si generano, si validano contro lo schema ufficiale e si scaricano già. L'invio
allo SDI passa da un intermediario accreditato, che scegli tu (`src/server/sdi/LEGGIMI.md`).

1. Scegli il fornitore (servono un contratto e le sue credenziali API).
2. Dimmi quale: scrivo l'implementazione dietro l'interfaccia `InvioSdi` (quella finta resta per le prove).
3. Poi `SDI_FORNITORE` su Vercel passa da `finto` al nome del fornitore.

## 12. Revisioni di commercialista e avvocato [prima del lancio per i testi legali]

Da far vedere al **commercialista**:
- imposte d'acquisto (seconda casa, prima casa: il gestionale usa 115,5 come coefficiente prudente, D-012;
  regimi da impresa e società), imposta sull'utile, ROE netto;
- fatture: bollo virtuale (2 € sopra 77,47 € di operazioni senza IVA, nature soggette), split payment,
  dichiarazioni d'intento, ritenute;
- riepilogo annuale per gli investitori (resta «Bozza, da validare col commercialista» finché non lo
  conferma) e trattamento fiscale di interessi dei prestiti, quota dell'utile, operazioni per conto e
  compenso di gestione: oggi gli importi sono lordi, nessuna ritenuta è calcolata. Per farglielo
  vedere: Soci e investitori → una persona → «Riepilogo annuale» in PDF.

Da far vedere all'**avvocato** (in Impostazioni → Privacy sono marcati BOZZA):
- informative per investitori e clienti di Ragoni Renovation, registro dei trattamenti, tempi di
  conservazione;
- che cosa resta nel registro attività dopo una cancellazione (DECISIONI.md, D-045): nomi, recapiti,
  azienda, indirizzo e note sono «nascosti», restano leggibili categorie, partita IVA e date. Il
  registro non si cancella mai: va bene così, o serve una scadenza?
- sopralluogo e rubrica (DECISIONI.md, D-052-D-054): «Chi c'era» contiene nomi di terzi (agente,
  proprietario, custode), è testo libero e la cancellazione dei dati di una persona non lo tocca; le
  foto possono ritrarre persone o documenti di chi abita l'immobile; sul telefono le foto non
  caricate restano fino a 14 giorni e le bozze del taccuino fino a 7, e su un telefono usato da più
  persone «Esci» cancella anche il lavoro degli altri; i file caricati e mai confermati si tolgono
  dall'archivio dopo un giorno; storico dei contatti e note dei collegamenti parlano di terzi
  (agenti, imprese, venditori) e la cancellazione dei dati di una persona li toglie. Servono
  informative o tempi diversi?
- i contratti di trattamento dei dati (DPA) con Supabase e Vercel: si accettano dai loro pannelli
  (Supabase: Organization → Legal Documents; Vercel: Settings → Legal);
- le frasi dell'area riservata: «non è un'offerta di investimento»; Ragoni Renovation consulente, non
  impresa né direttore dei lavori;
- i testi dell'area dell'investitore, in italiano e in inglese (D-055): «Non sono una promessa»
  sotto «Risultato previsto delle operazioni aperte», la nota del riepilogo annuale in Documenti
  («…è una bozza: prima di usarlo fallo controllare al tuo commercialista.») e la risposta a
  «Richiedi i tuoi dati» («Prepariamo l'archivio e ti scriviamo quando è pronto.»). Vale la regola
  dell'ultima voce: niente che sembri un'offerta o una promessa di rendimento;
- **prima di inserire posizioni vere:** se il modo in cui raccogliete capitale da soci e investitori
  rispetta le regole sulla raccolta del risparmio, e i contratti delle tre formule (prestito a
  rendimento fisso, quota dell'utile, operazione per conto dell'investitore). Nei testi delle pagine e
  del riepilogo annuale nulla deve sembrare un'offerta o una promessa di rendimento.

## 13. Backup [prima del lancio]

Sul piano gratuito Supabase non fa backup del database. Due strade, scegli tu:
- **Piano Pro di Supabase**: backup giornalieri tenuti 7 giorni (e, a pagamento, il ripristino a un
  minuto qualsiasi). È la strada più semplice.
- **Copia settimanale fatta da te**: `pg_dump` del database con l'utente `postgres`, cifrata (per
  esempio `gpg --symmetric`), tenuta in UE. Contiene dati personali: mai su un disco non cifrato.

Il ripristino è descritto in SICUREZZA.md. I file (bucket `archivio`) vanno copiati a parte.

## 14. Content Security Policy del sito [fatto il 23/12/2026]

Attiva: Astro scrive in ogni pagina le impronte di script e stili (`astro.config.mjs`), le regole che
restano sono in `vercel.json`. Provate tutte le pagine senza errori. Niente da fare.

## 15. Il sito legge immobili e progetti dal database [fatto il 21/12/2026]

Il codice c'è (D-064). I passi che restano a te sono al punto 26.

## 16. Dipendenze del sito con vulnerabilità note [in attesa di un aggiornamento]

Fatto `npm audit fix` il 23/12/2026. Quelle che restano sono negli strumenti del build (Vercel e Astro), non
nel sito pubblicato, e si chiudono quando esce una versione nuova di `@astrojs/vercel`: allora
`npm update @astrojs/vercel`. La CI le segnala senza bloccare; per il gestionale l'audit è bloccante.

Per il gestionale la CI salva anche la distinta dei componenti (SBOM, formato CycloneDX) di ogni
esecuzione: GitHub → **Actions** → «Controlli» → un'esecuzione → **Artifacts** → `sbom-gestionale`
(resta 90 giorni). Non c'è niente da configurare: serve quando esce una vulnerabilità e vuoi sapere
se una versione era dentro il gestionale.

## 17. Collegare Claude al gestionale [dopo il lancio]

Il gestionale ha un server MCP: Claude legge e scrive con i tuoi stessi permessi, e non scrive mai le
Note mie.

1. Gestionale → **Impostazioni → Token** → nuovo token (nome, «scrittura» se le routine devono scrivere,
   durata). Il token `rg_…` si vede una sola volta: copialo.
2. In Claude Code:

   ```bash
   claude mcp add --transport http ragoni https://app.ragonigroup.com/api/mcp --header "Authorization: Bearer rg_IL-TUO-TOKEN"
   ```

3. Nelle routine che oggi scrivono sui fogli Google, sostituisci la scrittura sul foglio con gli strumenti
   del gestionale (cerca immobile, aggiungi annuncio da link, aggiorna immobile, archivia con motivo,
   aggiungi nota AI, calcola max veloce, calcola ROI, registra movimento, scadenze della settimana).
4. Un token si revoca da Impostazioni → Token; ogni uso finisce nel registro attività.

## 18. Importare i dati veri [dopo il lancio]

Gestionale → **Importa**: carichi il file (Excel o CSV) o incolli le righe da Google Sheets, scegli il
preset del foglio (Pipeline, Lotti vivi, Censimento, Archivio esiti, Movimenti, Clienti Renovation,
Rubrica, Prezziario, Check list), controlli la mappatura delle colonne, fai la **prova senza scrivere**
e solo dopo importi. I doppioni (stesso link o stesso indirizzo) vengono saltati e segnalati.

Poi, a mano:
1. **Rubrica**: categoria «socio» o «investitore» e lingua del profilo (it o en) alle persone giuste;
   delegati e custodi delle aste con categoria «delegato» o «custode» e telefono, così compaiono
   nell'elenco del modulo del lotto.
2. **Soci e investitori**: Nuova posizione (nasce in bozza). Poi carica il contratto firmato, tipo
   «Contratto»: per chi entrerà nell'area dell'investitore dalla scheda dell'operazione →
   **Documenti**, con la persona (punto 24, passo 3); per gli altri anche dalla pagina della
   persona, dove i documenti restano interni. Poi «Modifica le condizioni» (collega il contratto) →
   Firma, con le stime all'avvio (peggiore e target). Per i prestiti: «Metti in calendario il
   piano», poi segna i pagamenti quando avvengono davvero.
3. **Accesso degli investitori**: i passi sono al punto 24. Solo con l'accesso legato alla sua
   scheda in rubrica l'investitore vede le sue posizioni firmate e scarica il riepilogo annuale.
4. Gli annunci nuovi della Pipeline entrano da Mercato → Nuovo annuncio oppure dal tuo Claude con lo
   strumento `aggiungi_annuncio`: il controllo dei doppioni è lo stesso.
5. **Imprese dei cantieri**: ogni utente di un'impresa va collegato al contatto della sua impresa in
   rubrica, nell'invito (campo «Scheda in rubrica»): dopo l'invito il collegamento non si cambia dal
   gestionale, quindi se manca scrivimelo. Senza, l'impresa non può preparare né presentare un SAL,
   e la pagina glielo dice.
6. **Prezziario**: i prezzi di riferimento del Prezzario regionale (fonte «Prezzario regionale», con
   codice e data) per le lavorazioni più usate, così il confronto con le imprese ha una base.

## 19. HSTS del dominio [dopo]

Il sito e il gestionale mandano `Strict-Transport-Security` per due anni con `includeSubDomains`: da
quel momento ogni sottodominio di `ragonigroup.com` deve avere HTTPS valido (Vercel lo dà da solo). Il
gestionale chiede anche `preload`: l'iscrizione alla lista dei browser (hstspreload.org) è facoltativa e
difficile da togliere, quindi falla solo se sei sicuro che tutti i sottodomini resteranno su HTTPS.

## 20. Protezione dei rami su GitHub [dopo]

GitHub → Settings → Branches → regola per `main`: pull request obbligatoria e controlli «Sito»,
«Gestionale» e «Gestionale nel browser» verdi prima di unire. Così niente arriva in `main` senza prove.

## 21. Scelte da confermare e prove dal telefono [quando vuoi]

Ho deciso io per non fermare il lavoro (DECISIONI.md, D-036-D-057). Se una non va, dimmelo: sono
modifiche piccole.

1. **Chi elimina una versione di un Calcolo ROI**: oggi amministratore e soci, come per salvare. Se
   deve poterlo fare solo l'amministratore, è un controllo in `eliminaCalcolo`.
2. **Note mie**: le scrive solo l'amministratore, mai Claude o le automazioni; oggi le leggono anche i
   soci. Se vanno nascoste ai soci serve una migrazione.
3. **Firma di una posizione**: oggi servono tutte le voci di stima della formula, con peggiore e
   target. Se volete firmare con meno voci, la regola si allenta.
4. **Indirizzo per le domande degli investitori** nel riepilogo annuale: oggi info@ragonigroup.com.
   Confermalo o dammi quello giusto.
5. **Voci tipiche della check list** (da 3 a 4 per sezione, `VOCI_TIPICHE` in
   `src/app/(interno)/immobili/valori.ts`): le ho proposte io, dimmi cosa aggiungere o togliere.
6. **Budget dei lavori**: lo leggono interni, tecnico, direttore dei lavori e cliente; l'impresa no
   (D-044). Se anche il cliente non deve vederlo, si sposta in una tabella riservata.
7. **Note condivise dei cantieri** (preventivi, SAL, varianti, pagamenti, descrizione): le leggono
   impresa, direttore e cliente, e i moduli lo scrivono accanto al campo. Rileggi le etichette: chi
   scrive deve saperlo.
8. **Dal tuo iPhone**, appena il gestionale gira: Mercato → Chiamate (il tocco sul numero apre il
   telefono, il cambio di stato riporta alla stessa pagina) e Aste (inserimento rapido, calendario,
   registrazione di un esito); Cantieri → Diario → nuova voce con una foto dalla fotocamera, anche
   grande (oltre 3,5 MB va col caricamento diretto e il link firmato: serve `NEXT_PUBLIC_SUPABASE_URL`,
   che la CSP usa per permettere lo storage). Le prove automatiche non aprono il telefono vero.
   Per il sopralluogo c'è una prova a parte, la 16.
9. **Regole delle operazioni** (D-047): per segnare l'acquisto servono tutti e 5 i gate chiusi, e una
   condizione sospensiva blocca; un'operazione si abbandona solo prima dell'acquisto; il prospetto di
   ripartizione si approva solo a operazione chiusa e solo l'amministratore annulla l'approvazione.
10. **Durata delle sessioni** (D-050): si esce dopo 60 minuti senza attività e comunque 12 ore dopo
    l'accesso (`src/server/auth/scadenza.ts`). Se per chi lavora in cantiere sono pochi, o troppi per
    i dati che vedete, dimmi i valori. Dimmi anche se a una persona basta una sessione alla volta:
    oggi può essere dentro dal telefono e dal computer insieme.
11. **Uscita, scadenza e cookie del dominio** (D-050, D-054): quando premi «Esci», anche con la
    sessione già scaduta, il browser cancella cookie, cache e memoria del sito, quindi anche le foto
    e le bozze del sopralluogo non inviate. Alla scadenza della sessione cancella solo cookie e
    cache, così chi ha lavorato senza rete le ritrova dopo essere rientrato. I cookie cancellati
    sono quelli di tutto `ragonigroup.com`, sottodomini compresi; oggi nessun altro servizio sul
    dominio ne usa. Se il sito o un altro servizio ne useranno (per esempio un banner dei cookie),
    avvisami: si toglie «cookies» da Clear-Site-Data.
12. **Seconda verifica per collaboratori, investitori e clienti** (D-051, SICUREZZA.md, C5): oggi è
    facoltativa, e con la sola password vedono cantieri, documenti e posizioni d'investimento.
    Decidi tu: obbligatoria per tutti (al primo accesso la attivano, come amministratori e soci),
    oppure facoltativa con il motivo scritto in SICUREZZA.md. Chi la attiva da sé non la salta più:
    dal 24/12/2026 il codice gli serve sempre, e lo pretende anche il database (D-076).
13. **Foto e bozze del sopralluogo, un telefono per persona** (D-054): se la sessione scade, le foto
    non ancora caricate e le bozze del taccuino restano sul telefono (le foto fino a 14 giorni, le
    bozze fino a 7); quando rientri e riapri il sopralluogo, le foto ripartono e le bozze ci sono.
    Se premi «Esci», prima un dialogo dice quante sono («Aspetta» o «Esci lo stesso»), poi si
    cancellano. Su un telefono usato da più persone, «Esci» cancella foto e bozze di tutte: il
    dialogo lo ricorda, ma compare solo se chi esce ha qualcosa di suo in sospeso. Dillo a chi fa i
    sopralluoghi: un telefono per persona; se un telefono passa a un'altra persona, prima si
    caricano le foto e si salva il taccuino. Se preferisci un'altra regola, dimmelo.
14. **Dati riservati e soci** (D-054): nella scheda della rubrica i soci vedono se codice fiscale,
    IBAN e documento d'identità ci sono («Presente»), mai il dato, che legge solo l'amministratore.
    Se i soci non devono nemmeno saperlo, dimmelo.
15. **Scansioni dei documenti d'identità** (SICUREZZA.md, C6): un file di tipo
    «Documento d'identità» nei documenti di una persona oggi lo vedono tutti gli interni, soci
    compresi (regola della `0005`), mentre gli stessi dati in «Dati riservati» li legge solo
    l'amministratore. Se le scansioni devono essere solo dell'amministratore, dimmelo: serve una
    regola in più per i documenti.
16. **Dal telefono, il sopralluogo** (iPhone con Safari e Android con Chrome, su staging): le prove
    automatiche girano su un telefono simulato, queste vanno fatte su quelli veri. Se un passo non
    va, scrivimelo con il telefono e il numero del passo.
    1. Apri /sopralluogo, scegli un immobile e tocca «Inizia il sopralluogo».
    2. «Scatta foto» apre la fotocamera posteriore; «Scegli dalla galleria» lascia sceglierne più di
       una.
    3. A metà caricamento metti la modalità aereo: compare «Senza rete». Togli la modalità aereo: le
       foto ripartono da sole. Chiudi e riapri la pagina con foto ancora in coda: ricompaiono e
       ripartono.
    4. Sessione scaduta: in modalità aereo scatta 3 foto e scrivi due righe nel taccuino, poi lascia
       il telefono fermo più di 60 minuti. Togli la modalità aereo e apri il gestionale: rientri
       dall'accesso. Riapri il sopralluogo: le 3 foto ripartono e le due righe ci sono.
    5. Uscita: in modalità aereo scatta una foto e chiudi la scheda del browser. Togli la modalità
       aereo, riapri il gestionale e premi «Esci» nel menu: il dialogo dice 1 foto. «Aspetta» lascia
       tutto com'è; «Esci lo stesso» esce. Rientra e apri /sopralluogo: la foto non c'è più, ed è
       giusto così.
    6. Con la rete, mentre le foto salgono, vai in un'altra pagina: sotto l'intestazione compare
       «N foto in caricamento», e un tocco riporta al sopralluogo.
    7. Concludi il sopralluogo e guarda il riepilogo con la galleria.
17. **Dopo un link dell'email si rientra con la password** (D-077): chi sceglie la password da un
    invito o da un recupero poi scrive email e password nella pagina d'accesso, una volta in più.
    L'invito aperto vale un'ora, il recupero 15 minuti: oltre, serve un link nuovo (per l'invito,
    «Revoca» e «Invita una persona» di nuovo). Se preferisci tempi diversi, dimmeli. Finché la
    password non è scelta il gestionale non si apre: chi a metà apre un'altra pagina trova
    l'accesso. Per finire torna indietro alla pagina della password, finché il tempo non è
    scaduto; dopo, serve un link nuovo (D-078).

## 22. Dopo la cancellazione dei dati di una persona [quando capita]

Impostazioni → Privacy → la persona → «Cancella i dati» fa tutto quello che il database può fare.
Restano due cose a mano:
1. Se la persona aveva un accesso, resta sospeso con nome ed email: se non serve più, Supabase →
   Authentication → Users → la persona → Delete user (il profilo si cancella con lui).
2. I file dei suoi documenti restano nell'archivio finché il modulo Documenti non saprà cancellarli:
   se non servono per legge, Supabase → Storage → bucket dei documenti → toglili a mano. La pagina
   della cancellazione dice quanti sono.

## 23. Operazioni e cassa con i dati veri [al primo uso]

1. **Parametri fiscali**: l'imposta sull'utile e gli altri parametri del prospetto di ripartizione,
   validati dal commercialista, in Impostazioni → Parametri con la data da cui valgono. Finché sono di
   esempio, Riepilogo e Ripartizione lo dicono con un avviso.
2. **Migrazione 0016**: prima di applicarla a staging e produzione, questa query deve tornare vuota
   (con le tabelle vuote di oggi lo è):
   `select operazione_id, count(*) from public.ripartizioni where stato = 'approvata' group by 1 having count(*) > 1;`
3. **Salvadanai**: Cassa → Salvadanai, uno per ogni socio o finanziatore e uno per ogni operazione
   attiva, con il suo budget. La scheda dell'operazione crea il suo già collegato.
4. **Saldo di partenza**: registrare i movimenti di apertura (versamenti già fatti, spese già pagate)
   finché la somma dei salvadanai è uguale al saldo del conto, poi la prima quadratura (Cassa →
   Quadratura) con il saldo letto in banca. Ogni mese: estratto CSV, abbinamenti, quadratura.
5. **Un estratto vero**: dall'home banking esportare i movimenti in CSV (se la banca dà solo Excel,
   salvarlo come CSV) e controllare nell'anteprima di Cassa → Estratti → Importa separatore e colonne.
6. **Prima del primo prospetto**: ogni persona che ha versato deve avere una posizione firmata (Cassa e
   soci segnala il capitale senza posizione) e il libro cassa deve coincidere con l'estratto.
7. **Commercialista**: come trattare le spese pagate di tasca dai soci (finanziamento soci da
   restituire o versamento in conto capitale). Il gestionale le registra come prestito della persona
   all'operazione e le restituisce per prime alla chiusura, ma non decide il trattamento fiscale.
8. **Estratti nell'archivio**: oggi il CSV di un estratto e la ricevuta di un movimento su un
   salvadanaio generale non vanno nell'archivio documenti, che vuole un immobile, un'operazione, un
   cantiere o una persona. Se vuoi conservarli lì, si aggiunge il legame al salvadanaio.
9. **Dal telefono e dal computer**: il tabellone, una scheda, un passaggio di stato, un gate, un
   movimento da «Cassa e soci», la stampa su A4 di un prospetto di ripartizione.

## 24. Area dell'investitore, prima di aprirla [prima di dare l'accesso al primo investitore]

L'area è costruita e provata con i dati dimostrativi (DECISIONI.md, D-055 e D-057). Prima di
invitare il primo investitore vero, in quest'ordine. Come si usa ogni giorno è in GUIDA.md, «L'area
dell'investitore».

1. **Migrazioni**: la `0036_gestionale_area.sql` si applica con le altre, al punto 3 (prima staging,
   poi produzione).
2. **Stime**: a ogni rendiconto, per ogni posizione firmata, Soci e investitori → la persona → la
   posizione → «Aggiorna le stime», con scenario peggiore e target di ogni voce. L'area mostra le
   stime in vigore: finché non le aggiorni, quelle all'avvio.
3. **Contratti, ricevute ed estratti conto**: dalla scheda dell'operazione → **Documenti** → «Carica
   un documento», con «Visibile agli investitori dell'operazione» e, in «Di quale investitore è», la
   persona. La scelta compare solo se l'operazione ha almeno una posizione, anche in bozza: crea
   prima la posizione (punto 18, passo 2). Se l'operazione ha già investitori, il gestionale rifiuta
   questi documenti senza persona; se non ne ha ancora nessuno, li accetta, e poi li vedono tutti
   gli investitori dell'operazione, anche chi entra dopo (SICUREZZA.md, C33).
4. **I documenti caricati prima**: nella scheda Documenti di ogni operazione guarda l'etichetta dei
   documenti visibili agli investitori. Un contratto, una ricevuta o un estratto conto con
   «Investitori» invece di «Solo per <nome>» lo leggono tutti: caricalo di nuovo con la persona, poi
   scrivimi titolo e operazione («continua») e ti dico come togliere quello vecchio.
5. **Foto, diario e lavori**: le foto si caricano nella stessa scheda Documenti, tipo «Foto», con
   «Visibile agli investitori dell'operazione»; la «Data del documento» decide se stanno in «Prima»,
   «Durante» o «Dopo». Nel diario dei cantieri dell'operazione spunta «Visibile agli investitori»
   sulle voci da raccontare: nell'area, in «Dal cantiere», si leggono giorno e testo, non foto né
   presenze. L'avanzamento dei lavori viene dalle attività del cronoprogramma segnate «Visibile al
   cliente».
6. **Mai numeri interni nei testi**: nelle note delle stime e nelle voci del diario per gli
   investitori non scrivere prezzi attesi, offerte max o altri numeri interni. L'investitore legge
   il testo così com'è, e nessun controllo lo ferma (SICUREZZA.md, C34).
7. **Inviti**: Impostazioni → «Utenti e inviti» → «Invita una persona»: ruolo «Investitore», la sua
   lingua e la sua «Scheda in rubrica» (per questo ruolo è obbligatoria) → «Manda l'invito». Dopo
   l'invito la scheda non si cambia dal gestionale: se è sbagliata, scrivimelo.
8. **Conti che tornano**: in Soci e investitori → la persona non deve comparire «Nella sua area i
   conti non tornano». Se compare, l'investitore vedrebbe un capitale diverso da quello dei
   contratti: l'avviso dà le tre cifre, e di solito manca un versamento o un rimborso non segnato
   come fatto. Sistemalo prima dell'invito.
9. **Testi e riepilogo annuale**: con l'avvocato e il commercialista, al punto 12.
10. **Richieste dei propri dati**: decidi chi risponde. Non arriva nessuna email: le richieste si
    vedono solo in Impostazioni → «Registro attività» → «Richieste dei propri dati», e solo
    dall'amministratore, quindi guardalo una volta alla settimana. Per ognuna, entro 30 giorni: «Vai
    a Privacy» → «Cerca in rubrica» → la persona → «Esporta i dati (JSON)», e consegna il file in
    modo sicuro (di persona o con un link protetto), non per email in chiaro. Il gestionale non
    segna le richieste evase: tieni tu la data (SICUREZZA.md, C35).
11. **Avvisi via email**: al punto 4, passo 5.
12. **Prova su staging, dal computer e dal telefono**: il controllo a mano 22 di SICUREZZA.md, §7,
    con due investitori di prova. Poi, con uno dei due, guarda Panoramica, una scheda, Movimenti,
    Documenti («Scarica»), Avvisi e «Profilo e sicurezza», anche in inglese. Se qualcosa non torna,
    scrivimelo («continua» con la pagina e quello che vedi).
13. **Una persona sia investitore sia cliente di Ragoni Renovation: come la vuoi?** Oggi un accesso
    ha un ruolo solo: con «Investitore» vede le sue operazioni, con «Cliente Renovation» il suo
    cantiere (l'area del cliente è in costruzione). Proposta: un accesso solo, legato alla stessa
    scheda in rubrica, con le due parti nella stessa area. Due accessi separati vorrebbero due email
    diverse. Dimmi se la proposta va bene.
14. I collegamenti «Scrivici» e «Privacy» dell'area portano alle pagine del sito: li controlla già
    una prova, non c'è niente da fare.

## 25. La pagina «Oggi» con i dati veri [al primo uso]

«Oggi», la prima pagina, non ha niente da impostare: legge le scadenze e i numeri degli altri moduli,
quindi è giusta quando lo sono i loro dati (DECISIONI.md, D-056 e D-071). Come si legge è in GUIDA.md,
«Oggi».

1. **ROI e ROE**: finché i parametri sono di esempio, il riquadro «ROI e ROE delle operazioni» lo
   dice con l'avviso «Parametri di esempio». Con i parametri veri rifai i Calcoli ROI come al punto
   9, passo 7. I previsti contengono imposte stimate («Stima, da validare col commercialista»): si
   controllano con il commercialista, al punto 12.
2. **Cassa**: «Somma dei salvadanai» dice «mai controllata» finché non c'è una quadratura con la
   banca. Saldo di partenza e prima quadratura come al punto 23, passo 4; da «Oggi» c'è anche
   «Registra» → «Quadratura con la banca».
3. **Esiti delle aste**: prima di registrare l'esito di un'asta (la scheda del lotto → «Registra
   l'esito»), il lotto deve avere il nostro max, dal max veloce o dal Calcolo ROI. L'esito lo tiene
   com'è quel giorno, e «Il nostro max avrebbe vinto» conta solo le aste aggiudicate con il max
   registrato.
4. Se un collegamento di «Oggi» porta a «Pagina non trovata», scrivimelo («continua» con il
   collegamento).

## 26. Vetrina del sito dal gestionale [quando il sito va online]

Il sito legge immobili e progetti pubblicati dal gestionale quando si costruisce (D-064). Senza
questi passi resta com'è oggi, con le schede dei file.

1. **Nel progetto Vercel del sito** (non del gestionale): Settings → Environment Variables →
   `SUPABASE_URL` (l'indirizzo del progetto Supabase) e `SUPABASE_PUBLISHABLE_KEY` (la chiave
   pubblica, `sb_publishable_…`). Mai la chiave segreta: con quella pubblica il sito legge solo
   quello che è online.
2. **Deploy Hook**: sempre nel progetto del sito, Settings → Git → Deploy Hooks → «Create Hook»
   sul ramo `main`. Copia l'indirizzo e mettilo nel progetto del gestionale come
   `SITO_DEPLOY_HOOK`. Da lì «Metti online», «Togli dal sito» e «Aggiorna il sito» rifanno il
   sito in qualche minuto.
3. **Prova**: nel gestionale, Sito → Immobili → una scheda con due foto → «Metti online». Dopo
   qualche minuto la trovi sul sito alla pagina scritta nella scheda.

## 27. Area del cliente di Ragoni Renovation [prima di invitare un cliente]

1. **Approvazione del SAL**: oggi il cliente vede lo stato del SAL ma non lo approva dall'area (lo
   approva il direttore dei lavori). Se vuoi il bottone «Controlla e approva» della specifica,
   chiedi all'avvocato se basta come approvazione formale o serve la firma sul verbale (D-065).
2. **Che cosa vede**: nella scheda del cantiere metti «visibile al cliente» solo sulle voci del
   diario, sulle attività del cronoprogramma e sui documenti che deve vedere; il budget lavori del
   cantiere è il «Preventivo approvato» che legge.

## 28. Mettere online il sito [quando vuoi]

Il sito è finito (23/12/2026). Mancano solo cose tue:

1. **Dominio**: `ragonigroup.com` e `ragonigroup.it` il 23/12/2026 erano liberi. Il .com costa 11,90 $
   l'anno su Vercel; comprandolo lì si collega da solo al progetto del sito.
2. **Dati obbligatori**: ragione sociale, partita IVA, indirizzo della sede, email (il telefono è
   facoltativo). Vanno in `src/lib/config.ts`: finché sono vuoti il sito non li mostra.
3. **Due righe su chi sei**, per «Chi siamo» (`chiSiamo.fondatore` in `it.ts` e `en.ts`). Facoltative.
4. **Supabase per i moduli**: senza, i moduli online rispondono con un errore visibile (punto 3 e
   README del sito).
5. **Avvocato**: informativa privacy (24 mesi di conservazione è una proposta) e «Casa chiavi in mano»
   (cercare casa per conto di altri dietro compenso può essere mediazione, L. 39/1989).
6. Poi il ramo va su `main` e si mette `INDICIZZABILE = true`: se manca un dato obbligatorio il build
   si ferma e dice quale.

## 29. Ingresso da «/founder» [quando il gestionale va online]

Nel gestionale `/founder` porta all'accesso e, per chi è già entrato, a «Oggi» (DECISIONI.md, D-071).
Non è in nessun menu del sito.

1. Quando il gestionale ha il suo indirizzo (punto 7), nel progetto del sito va aggiunto il rimando da
   `ragonigroup.com/founder` a quell'indirizzo. È una riga nel ramo del sito: scrivimi «continua» e
   la preparo.
2. `/founder` è solo un indirizzo comodo, non una protezione: chi lo conosce trova la pagina di
   accesso, e senza password e seconda verifica non entra.
