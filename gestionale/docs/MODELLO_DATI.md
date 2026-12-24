# Modello dei dati del gestionale

Il database del gestionale di Ragoni Group, tabella per tabella. Fonte: le migrazioni
`supabase/migrations/0001`–`0012`, che sono la verità: se questo documento e il SQL non
coincidono, vale il SQL (e va corretto il documento). Le migrazioni dalla `0013` in su sono
dei moduli in costruzione: sono solo elencate nella sezione 9. Eccezioni, descritte già nelle
sezioni 2–6 perché il codice non cerchi colonne o permessi che non ci sono più: le colonne interne
che la `0019` e la `0030` spostano in tabelle solo per gli interni (`posizioni_note`, `flussi_note`,
`beni_riservati`); i permessi dei cantieri che la `0020` toglie agli esterni, con le funzioni che
danno loro solo i campi che servono (§2.5); i dati personali che la `0024` nasconde nel registro
(§4.1, `registro`); il claim `canale` che dalla `0031` serve per leggere e scrivere qualunque cosa
(policy `solo_dal_server` su ogni tabella, `canale_valido()`, `ruolo_attivo()`, `e_admin()`,
`registra_evento`: §1, §2.1, §4.0, §6); l'area dell'investitore della `0036`: la tabella `avvisi`
(§4.12), le colonne `profili.avvisi_email` e `diario.visibile_investitori`, la policy
`documenti_investitore` più stretta e le funzioni dell'area (§2, §3, §4, §6); la vista
`ricerca_globale` com'è dopo la `0041` e la `0047` (§5) e il regime «Impresa IVA 4%» che la `0047`
aggiunge ai parametri delle imposte (§4.1, `parametri`); il claim `seconda_verifica` che dalla `0048`
decide, con `ruolo_attivo()`, che cosa vede chi è entrato con la sola password (§1, §2.1, §6).

Come leggerlo a pezzi:

```sh
grep -n '^#' gestionale/docs/MODELLO_DATI.md             # l'indice dei titoli, con i numeri di riga
grep -n '^### `beni`' gestionale/docs/MODELLO_DATI.md    # dove inizia una tabella o una vista
sed -n '300,360p' gestionale/docs/MODELLO_DATI.md        # leggi da lì fino al titolo successivo
grep -n 'nome_colonna' gestionale/docs/MODELLO_DATI.md   # dove compare una colonna e i suoi valori
```

Sezioni: 1 In breve · 2 Ruoli e permessi · 3 Mappa per modulo · 4 Tabelle (4.0 convenzioni,
4.1–4.12 per area) · 5 Viste · 6 Funzioni e trigger · 7 Codici brevi e nomi leggibili ·
8 Storage · 9 Migrazioni dei moduli (in costruzione).

## 1. In breve

- **Dove.** Stesso progetto Supabase del sito, con regione nell'Unione europea (README del
  repository). Tutto nello schema `public`. Nomi di tabelle, colonne e valori in italiano,
  senza accenti (`attivita`, `unita`, `societa`).
- **RLS su ogni tabella.** La prova `gestionale/test/db/permessi.test.ts` fallisce se una
  tabella di `public` non ha la RLS attiva, non ha la policy restrittiva `solo_dal_server` (0031)
  o non ha la sua riga nella matrice dei permessi, e se una vista non è `security_invoker`.
- **Permessi tolti a tutti e ridati uno per uno.** Supabase dà per difetto tutti i permessi su
  tabelle e funzioni nuove ad `anon`, `authenticated` e `service_role`. Ogni migrazione li toglie
  (`revoke all on … from anon, authenticated`; per le funzioni
  `revoke execute … from public, anon`) e ridà solo quelli che servono, a volte su singole colonne
  (`grant update (stato, note)`).
- **Scritture solo dal server.** Il browser non parla mai con il database. Il server del
  gestionale esegue SQL (driver `pg`; PGlite in demo e nelle prove) dentro una transazione con
  `set local role authenticated` e i claims dell'utente in `request.jwt.claims`: `sub`, `role`,
  `aal`, `seconda_verifica` (`attiva` o `assente`, dalla 0048), `canale` (`web` o `mcp`),
  `session_id` (`src/server/db/tipi.ts`, decisione D-003). Così
  `auth.uid()`, `auth.jwt()` e le policy valgono come per una chiamata a Supabase. Dalla 0031 il
  database lo pretende (D-049): il claim `canale` lo mette solo il server, un token emesso da
  Supabase Auth non ce l'ha, e senza quel claim nessuna tabella dà righe (policy `solo_dal_server`),
  `ruolo_attivo()` dà null, `e_admin()` false e `registra_evento` risponde 42501. Chi usa il
  proprio token con la Data API o GraphQL non legge e non scrive niente. Il ruolo
  `service_role` si usa solo dal server, per ciò che non appartiene a un utente: tentativi di
  accesso, contatori, accettazione degli inviti, conservazione (anche dei file dell'archivio mai
  confermati, 0035). Il sito scrive `richieste` e `iscritti` dal suo server, con la chiave
  segreta.
- **Ruoli e seconda verifica.** Il ruolo sta in `profili.ruolo`: `amministratore`, `socio`,
  `collaboratore`, `investitore`, `cliente`. Amministratore e socio contano solo con la seconda
  verifica (MFA TOTP, claim `aal = 'aal2'`): senza, `ruolo_attivo()` dà null e le policy non
  aprono nulla. Collaboratore, investitore e cliente possono entrare con la sola password, ma solo
  se non hanno un'app di autenticazione: chi l'ha attivata conta solo con `aal2` (0048, D-076). Lo
  dice il claim `seconda_verifica`, che come `canale` scrive solo il server, dopo averlo chiesto a
  Supabase Auth: con `aal1` il ruolo c'è solo se il claim è `assente`; con `attiva`, con un'altra
  parola o senza il claim `ruolo_attivo()` dà null. Un profilo con `attivo = false` non apre nulla.
- **Registro attività.** Quasi ogni tabella ha il trigger `<tabella>_registro` →
  `registra_modifica()`: scrive in `registro` chi, quando, da quale canale, valore prima e
  dopo. Il registro è in sola aggiunta (trigger che bloccano update, delete e truncate, anche per
  `service_role`) e ogni riga porta l'impronta SHA-256 della precedente: una riga cambiata o
  tolta si vede con `verifica_registro()`. I dati personali compaiono come «***».
- **Codici brevi e nomi leggibili.** Ogni bene ha un codice stabile (`ML-031`, `AS-010`,
  `RR-004`, `IM-002`) e un nome unico «Comune - Via civico (zona)». Operazioni e cantieri li
  copiano dal bene (sezione 7).
- **Parametri.** Aliquote, provvigioni, soglie e listino stanno in `parametri`, con data di
  validità: non si modificano, si aggiunge una versione. Nel repository (pubblico) ci sono solo
  valori di esempio (`esempio = true`).

### Regole pratiche per chi scrive codice

- **Colonne che riempie il database.** `codice`, `nome` e `testo_ricerca` di `beni`,
  `operazioni`, `cantieri`; `testo_ricerca` di `contatti`, `documenti`, `fatture`, `prezziario`;
  `aggiornato_il` ovunque; `chiuso_da`/`chiuso_il` dei gate; `archiviato_il`/`stato_prima` degli
  annunci; `somma_salvadanai` delle quadrature; le colonne generate (`effetto_banca`,
  `differenza`, `totale`, `importo` di `computo_voci` e `fatture_righe`). Non passarle.
- **Chi ha creato.** `creato_da`, `autore_id`, `caricato_da`, `importato_da`, `invitato_da`,
  `utente_id` (di `token_mcp` e `note_ai`) hanno `default auth.uid()`. Alcune policy lo
  pretendono uguale a `auth.uid()` (note AI, importazioni, diario, documenti dei collaboratori).
- **Soldi.** `numeric(14,2)` in euro. Nei movimenti di cassa l'importo è sempre positivo: il verso
  lo dà il tipo. Nelle righe degli estratti conto l'importo ha il segno della banca.
- **Quote e percentuali: attenzione all'unità.** Frazioni da 0 a 1: `posizioni.tasso_annuo`,
  `quota_utile`, `compenso_percentuale`, `incarichi_tranche.percentuale` (`numeric(7,6)`);
  `calcoli.roi_peggiore`, `roi_target`, `roe_target` (`numeric(9,6)`). Percento da 0 a 100:
  `lotti.cauzione_percentuale`, `sal_voci.percentuale`, `fatture_righe.aliquota_iva`
  (`numeric(5,2)`), `attivita.completamento` (intero).
- **Valori ammessi.** Sempre colonne `text` con `check (… in (…))`, mai tipi enum di Postgres.
  I valori esatti sono nella sezione 4, tabella per tabella.
- **Errori del database.** `42501` permesso negato (manca il grant, la riga nuova non passa la
  policy, oppure una funzione rifiuta chi chiama); `22023` dato non valido (funzioni e trigger);
  `P0002` non trovato (privacy); `23505` unicità; `23514` check; `23503` chiave esterna.
  Un update o un delete su righe che la policy non mostra non dà errore: tocca 0 righe.
- **Policy «a catena».** Diverse policy dei figli dicono solo `exists (select 1 from <padre> …)`:
  la riga figlia si vede se si vede il padre, perché la sottoquery passa dalla RLS del padre.
  Succede per `offerte_righe`, `preventivi_voci`, `sal_voci`, `fatture_righe`,
  `incarichi_tranche`, `offerte_renovation` e `incarichi` (sul cliente). Il nome della policy può
  ingannare: `preventivi_voci_collaboratori` apre anche al cliente le voci dei preventivi che vede.
- **Viste.** Sono `security_invoker`: ognuno vede solo le righe delle tabelle che può leggere.
- **Ruoli esterni che scrivono.** Ciò che collaboratori e utenti non possono fare sulle tabelle
  passa da funzioni `security definer` che controllano ruolo e cantiere: `presenta_sal`,
  `approva_sal`, `riapri_sal`, `aggiorna_attivita_cantiere`, `imposta_mia_lingua`.
- **Cancellare.** Molte chiavi esterne sono `on delete restrict` (una persona con movimenti,
  fatture o posizioni; un bene con operazione o cantiere). Per la privacy si anonimizza con
  `cancella_dati_contatto()`, non si cancella la riga.
- **Colonne interne in tabelle che legge un esterno.** La RLS sceglie le righe, non le colonne:
  chi legge una riga ne legge tutte le colonne, e basta una pagina, uno strumento MCP o una
  funzione che fa `select *` per mostrargliele (fino alla 0031 bastava anche il suo token, senza
  passare dal server). Una colonna solo nostra (valutazioni, note, accordi) in una
  tabella che legge un collaboratore, un investitore o un cliente va in una tabella sorella con la
  stessa chiave (`id` → padre, `on delete cascade`) e la sola policy `<tabella>_interni`:
  `beni_riservati` (0030), `posizioni_note` e `flussi_note` (0019). Il registro trova le sue righe
  con l'id del padre.
- **Una tabella nuova** (migrazione di un modulo) segue lo stesso schema delle altre:
  `alter table … enable row level security`; `revoke all on … from anon, authenticated`;
  `grant` solo dei comandi che servono ad `authenticated`; policy `<tabella>_interni` `for all`
  con `(select public.e_interno())` più le policy di lettura dei ruoli esterni; la policy
  restrittiva `solo_dal_server` (la riga da copiare è in testa alla 0031, che l'ha messa solo
  sulle tabelle che c'erano già); trigger `<tabella>_aggiornato` (se ha `aggiornato_il`) e
  `<tabella>_registro` (con le colonne personali come argomenti); una riga nella matrice di
  `test/db/permessi.test.ts`.
- **Una funzione nuova** eseguibile da `authenticated` ha la sua riga nel catalogo `FUNZIONI` di
  `test/db/permessi.test.ts`, che controlla cosa dà con e senza il canale del server, e con la sola
  password a chi ha un'app di autenticazione; se è `security definer` decide chi chiama con
  `ruolo_attivo()`, `e_admin()` o le funzioni che ne derivano (§2.1), così senza canale, o prima
  del codice, non apre nulla. Le due sole che rispondono anche senza ruolo (`canale_valido()` e
  `registra_evento`) stanno nell'elenco `ANCHE_SENZA_RUOLO` della stessa prova, con il motivo. Un
  evento nuovo del registro va nell'elenco di `registra_evento` (§6.2) con una migrazione.

## 2. Ruoli e permessi

### 2.1 Come si decide il ruolo

| funzione | dà | regola |
|---|---|---|
| `canale_valido()` | boolean | il claim `canale`, al primo livello dei claims, è `web` o `mcp`. Lo mette solo il server del gestionale (`src/server/db/tipi.ts`): un token emesso da Supabase Auth non ce l'ha e la persona non può aggiungerlo (il token è firmato, e i dati che scrive da sé stanno in `user_metadata`). Lo usano la policy `solo_dal_server` di ogni tabella, le due funzioni qui sotto e `registra_evento` (0031) |
| `ruolo_attivo()` | text o null | il `ruolo` del profilo di `auth.uid()` se `attivo`; null se manca il profilo, se è disattivato, per tutti senza `canale_valido()` (0031), per amministratore e socio senza `aal2`, e per collaboratore, investitore e cliente senza `aal2` quando il claim `seconda_verifica` non è `assente` (0048: chi ha un'app di autenticazione conta solo dopo il codice; se il server non dice niente, nessun ruolo) |
| `e_admin()` | boolean | `canale_valido()` (0031), c'è una riga in `amministratori` per `auth.uid()`, il token ha `aal2`, e non c'è un profilo disattivato |
| `e_interno()` | boolean | `ruolo_attivo()` è `amministratore` o `socio` |
| `e_collaboratore()`, `e_investitore()`, `e_cliente()` | boolean | `ruolo_attivo()` è quel ruolo |
| `mio_contatto()` | uuid o null | `profili.contatto_id` di chi chiede (profilo attivo e ruolo attivo non null) |
| `vede_cantiere(id)` | boolean | interno; oppure collaboratore assegnato; oppure cliente con `cantieri.cliente_id = mio_contatto()` |
| `assegnato_cantiere(id, ruolo)` | boolean | collaboratore con una riga in `cantieri_assegnazioni` (con quel ruolo, se indicato) |
| `cliente_cantiere(id)` | boolean | cliente committente del cantiere |
| `vede_contatto(id)` | boolean | interno; sé stesso; per collaboratore e cliente le persone collegate (`collegamenti`) a un cantiere che vede; per il collaboratore anche il cliente dei suoi cantieri |
| `mia_posizione(id)`, `mia_operazione(id)` | boolean | investitore con quella posizione, o con una posizione in quell'operazione, non in bozza |

Le policy chiamano quelle senza argomenti dentro un `select`, per esempio
`(select public.e_interno())`, così Postgres le valuta una volta per query. Sono tutte `security definer` (leggono `profili` e `cantieri_assegnazioni` senza passare
dalla RLS), tranne `canale_valido()`, che legge solo i claims. Tutte le altre si basano su
`ruolo_attivo()` o `e_admin()`: senza il canale del server non aprono nulla, e dalla 0048 nemmeno
a chi ha un'app di autenticazione ed è entrato con la sola password.

| ruolo | chi è | dove entra (`src/server/ruoli.ts`, `casaDi`) | cosa fa |
|---|---|---|---|
| `amministratore` | chi amministra il gestionale | `/` | tutto, con `aal2`; in più degli altri: ruoli e accessi (`profili`, `inviti`), dati cifrati (`contatti_riservati`), nuove versioni dei `parametri`, «Note mie» dei beni, token MCP di tutti, `verifica_registro()`, esportazione e cancellazione dei dati personali |
| `socio` | i soci | `/` | come l'amministratore, tranne le cose elencate sopra; dei dati cifrati della rubrica sa solo se ci sono (`riservati_presenti`, 0035) |
| `collaboratore` | tecnico, direttore lavori, impresa | `/cantieri` | solo i cantieri a cui è assegnato (2.3) |
| `investitore` | chi mette capitale | `/area` | area riservata: le sue posizioni non in bozza, i loro flussi, i documenti segnati per gli investitori (non quelli legati a un'altra persona, 0036), i suoi avvisi (0036), `area_mie_operazioni()`, `area_operazioni()` e `area_mio_profilo()` (0036) |
| `cliente` | cliente di Ragoni Renovation («Cliente Renovation») | `/area` | area riservata: il suo cantiere, ciò che è segnato visibile al cliente, la sua offerta, il suo incarico, le fatture che gli abbiamo emesso; i dati del suo contatto da `area_mio_profilo()` (0036) |

Casi limite (dalla matrice delle prove): amministratore e socio senza `aal2`, e un profilo
disattivato, leggono solo la propria riga di `profili` (l'amministratore senza `aal2` anche la sua
di `amministratori`); un utente senza profilo legge solo immobili e progetti pubblicati; un token
di Supabase senza canale, di chiunque (amministratore compreso), non legge e non scrive nessuna
riga (0031).

### 2.2 Matrice tabella × ruolo

L = legge, S = scrive (inserisce, modifica e cancella, se la nota non restringe), — = niente.
Amministratore e socio solo con `aal2`. Tutto vale per le richieste che arrivano dal server, con
il claim `canale`: senza, nessuno legge o scrive niente (0031). Ricavata dalle policy; i numeri di
righe per ruolo sono in `test/db/permessi.test.ts`.

| tabella | amm. | socio | collab. | invest. | cliente | note |
|---|---|---|---|---|---|---|
| `amministratori` | L | — | — | — | — | nessuno scrive: la allinea il trigger di `profili` |
| `profili` | L S | L | L | L | L | collab., invest., cliente: solo la propria riga; la lingua con `imposta_mia_lingua()` (tutti); gli avvisi via email con `imposta_miei_avvisi_email()` (solo l'investitore, 0036) |
| `inviti` | L S | — | — | — | — | S = insert e update di `revocato_il`; l'accettazione la scrive il server (`service_role`) |
| `tentativi_accesso`, `contatori_frequenza`, `contatori_codici` | — | — | — | — | — | solo `service_role` e funzioni `security definer` |
| `registro` | L | L | — | — | — | nessuno scrive a mano: solo trigger e `registra_evento()` |
| `parametri` | L S | L | — | — | — | S = solo insert di una versione nuova con `esempio = false` |
| `token_mcp` | L S | L S | — | — | — | insert solo per sé; il socio vede e revoca i suoi, l'amministratore tutti; S = insert e update di `revocato_il` |
| `contatti` | L S | L S | — | — | — | 0020: collab. e cliente non leggono la tabella; le persone dei loro cantieri da `contatti_cantiere()` (§2.5) |
| `contatti_riservati` | L S | — | — | — | — | dati cifrati; il socio sa solo se ci sono, con `riservati_presenti()` (0035) |
| `contatti_storico` | L S | L S | — | — | — | |
| `collegamenti` | L S | L S | — | — | — | 0020: solo interni (le note dei collegamenti sono interne) |
| `note_ai` | L S | L S | — | — | — | S = solo insert |
| `beni` | L S | L S | L | — | L | collab. e cliente: i beni dei cantieri che vedono (offerta max, prezzo limite e Note mie non sono qui: `beni_riservati`) |
| `beni_riservati` | L S | L S | — | — | — | 0030; S = insert e update, niente delete; `note_mie` solo l'amministratore dal web; collab. e cliente non leggono nemmeno le righe dei beni che vedono |
| `annunci`, `checklist_voci`, `sopralluoghi` | L S | L S | — | — | — | |
| `lotti`, `esiti_asta` | L S | L S | — | — | — | |
| `calcoli` | L S | L S | — | — | — | S = insert e delete, niente update |
| `operazioni` | L S | L S | — | — | — | l'investitore vede un riepilogo da `area_mie_operazioni()` e, con lavori, unità e aggiornamenti dal cantiere, da `area_operazioni()` (0036) |
| `operazioni_gate` | L S | L S | — | — | — | S = solo update (nascono con l'operazione) |
| `unita`, `ripartizioni` | L S | L S | — | — | — | |
| `attivita` | L S | L S | L S | — | — | collab.: tutte le attività dei suoi cantieri, S = `aggiorna_attivita_cantiere()`; cliente (0020): solo `cronoprogramma_cliente()`, senza note né responsabile |
| `salvadanai`, `movimenti`, `estratti_conto`, `righe_estratto` | L S | L S | — | — | — | |
| `quadrature` | L S | L S | — | — | — | S = insert e delete, niente update |
| `posizioni` | L S | L S | — | L | — | invest.: le sue, non in bozza |
| `flussi` | L S | L S | — | L | — | invest.: delle sue posizioni non in bozza |
| `posizioni_note`, `flussi_note` | L S | L S | — | — | — | 0019: le note interne; l'investitore non le legge, nemmeno delle sue posizioni |
| `cantieri` | L S | L S | L | — | L | tecnico e direttore: assegnati; cliente: i suoi; impresa (0020): niente riga, i suoi cantieri da `cantieri_impresa()` senza il budget |
| `cantieri_assegnazioni` | L S | L S | L | — | — | collab.: solo le proprie righe |
| `clienti_renovation` | L S | L S | — | — | L | cliente: la sua riga |
| `offerte_renovation`, `incarichi` | L S | L S | — | — | L | cliente: i suoi, non in bozza |
| `offerte_righe`, `incarichi_tranche` | L S | L S | — | — | L | a catena: righe delle offerte e degli incarichi che vede |
| `computo_voci` | L S | L S | L | — | L | tecnico, direttore e cliente: tutte quelle dei loro cantieri; impresa (0020): niente, le lavorazioni senza prezzi da `lavorazioni_cantiere()` |
| `varianti` | L S | L S | L | — | L | tutte quelle dei cantieri che vedono; impresa (0020): solo le sue |
| `preventivi`, `preventivi_voci` | L S | L S | L | — | L | impresa: solo i suoi; cliente: `visibile_cliente` |
| `prezziario` | L S | L S | — | — | — | S = insert e delete, niente update |
| `sal`, `sal_voci` | L S | L S | L S | — | L | impresa: solo i suoi; S solo da funzione (`presenta_sal`, `riapri_sal`; il direttore lavori `approva_sal`); cliente: non in bozza |
| `pagamenti` | L S | L S | L | — | L | impresa: dove è beneficiaria; cliente: non annullati |
| `diario` | L S | L S | L S | — | L | collab.: S = insert e update delle sue voci non visibili al cliente né agli investitori (0036); cliente: `visibile_cliente`; l'investitore non legge la tabella: giorno e testo delle voci `visibile_investitori` da `area_operazioni()` (0036) |
| `documenti` | L S | L S | L S | L | L | collab.: `visibile_collaboratori` dei suoi cantieri, S = carica nei suoi cantieri; invest. (0036): `visibile_investitori` delle sue operazioni, senza persona o legati a lui, più i suoi documenti personali senza operazione, mai `identita`; cliente: `visibile_cliente` del suo cantiere |
| `fatture`, `fatture_righe` | L S | L S | — | — | L | cliente: le attive a lui, non `bozza` né `annullata` |
| `scadenze` | L S | L S | — | — | — | |
| `importazioni` | L S | L S | — | — | — | S = solo insert, con `creato_da = auth.uid()` |
| `richieste` | L S | L S | — | — | — | S = update di `stato` e `note`; inserisce il sito (`service_role`) |
| `iscritti` | L S | L S | — | — | — | S = update di `stato`, `note`, `disiscritto_il` |
| `immobili`, `immobili_foto`, `progetti`, `progetti_foto` | L S | L S | L | L | L | chiunque, anche `anon`: solo ciò che è pubblicato |
| `avvisi` | L | L | — | L S | — | 0036: le scrivono solo i trigger (nessun insert né delete per nessuno); invest.: i suoi (`contatto_id = mio_contatto()`), S = solo update di `letto_il` |
| viste `ricerca_globale`, `scadenzario` | L | L | L | L | L | `security_invoker`: le righe delle tabelle che il ruolo legge |

### 2.3 Collaboratori: tecnico, direttore lavori, impresa

Il ruolo di un collaboratore vale per cantiere: è `cantieri_assegnazioni.ruolo`. Per l'impresa
conta anche il suo contatto (`profili.contatto_id`), che deve essere l'`impresa_id` di preventivi
e SAL o il `beneficiario_id` dei pagamenti.

| cosa | tecnico | direttore_lavori | impresa |
|---|---|---|---|
| cantiere | la riga (budget compreso) | idem | da `cantieri_impresa()`, senza il budget |
| bene, diario, attività | tutto il cantiere | tutto il cantiere | tutto il cantiere (il bene con `bene_dei_miei_cantieri()`) |
| computo | tutte le voci | idem | `lavorazioni_cantiere()`: senza prezzi né importi |
| varianti | tutte | tutte | solo le sue |
| persone del cantiere | `contatti_cantiere()`, `persone_cantiere()` | idem | idem (le imprese concorrenti no) |
| `preventivi` e voci, `sal` e voci | tutti | tutti | solo i suoi (`impresa_id = mio_contatto()`) |
| `pagamenti` | tutti | tutti | solo dove è `beneficiario_id` |
| `documenti` | quelli con `visibile_collaboratori` | idem | idem |
| scrive con le tabelle | diario (sue voci), documenti (carica) | idem | idem |
| scrive con le funzioni | `aggiorna_attivita_cantiere` | `aggiorna_attivita_cantiere`, `approva_sal` | `aggiorna_attivita_cantiere`, `presenta_sal`, `riapri_sal` |

### 2.5 Funzioni per le persone e i dati dei cantieri (0020)

La RLS sceglie le righe, non le colonne: dove un esterno deve vedere solo alcuni campi di una riga,
la 0020 gli toglie la lettura della tabella e gli dà una funzione `security definer` che controlla
il cantiere (assegnato, o del cliente) e restituisce solo quei campi. Per l'area del cliente e per
le pagine dei cantieri lette da un esterno si usano queste, non le tabelle (che per loro sono vuote).

| funzione | restituisce | per chi |
|---|---|---|
| `persone_cantiere(p_cantiere)` | utente, nome e ruolo di chi lavora nel cantiere (assegnati, autori del diario, chi ha approvato un SAL) | chi vede il cantiere |
| `contatti_cantiere(p_cantiere)` | `contatto_id`, nome, ruoli nel cantiere, telefono ed email; mai note, categorie, indirizzo o dati fiscali. Segue i dati vivi: un collegamento smentito non compare, le imprese scelte arrivano dai preventivi | chi vede il cantiere; l'impresa non vede le imprese concorrenti |
| `cronoprogramma_cliente(p_cantiere)` | le attività `visibile_cliente`, senza note né responsabile | il cliente del cantiere |
| `lavorazioni_cantiere(p_cantiere)` | categoria, descrizione, unità e quantità del computo, senza prezzi | l'impresa assegnata |
| `cantieri_impresa()` | i cantieri dell'impresa, senza `budget_lavori` | l'impresa |
| `bene_dei_miei_cantieri(p_bene)` | vero se il bene è di un cantiere assegnato (usata dalla policy `beni_lettura_cantiere`) | policy |

`vede_contatto()` (0005) resta definita ma nessuna policy la usa più: si può togliere in una
migrazione futura. La vista `ricerca_globale` (0010) legge `cantieri` con i permessi di chi cerca,
quindi l'impresa non vi trova i suoi cantieri (li ha nell'elenco /cantieri).

### 2.4 Ruoli di Postgres e grant

- `anon` (chi visita il sito senza login): solo `select` su `immobili`, `immobili_foto`,
  `progetti`, `progetti_foto`, e la policy mostra solo il pubblicato. Nessuna funzione dei ruoli o
  dei moduli; restano eseguibili da tutti solo le funzioni pure senza `revoke` (`normalizza`,
  `nome_bene`, `contenuto_registro`, `effetto_salvadanaio`) e le funzioni dei trigger, che però
  non si possono chiamare da sole.
- `authenticated`: i grant di ogni tabella (sezione 4); le policy filtrano le righe. Dalla 0031
  la policy restrittiva `solo_dal_server` toglie tutto a chi arriva senza il claim `canale`: in
  pratica `authenticated` vale solo per le richieste del server del gestionale, non per la Data
  API o GraphQL chiamate con il token della persona. Le funzioni eseguibili da `authenticated` si
  chiamano anche dalla Data API (`/rest/v1/rpc/…`): senza canale rifiutano (42501) o danno null,
  false o nessuna riga; le funzioni pure calcolano solo dagli argomenti, senza leggere dati (prova
  in `permessi.test.ts`, catalogo `FUNZIONI`).
- `service_role`: per i privilegi predefiniti di Supabase ha tutti i permessi su ogni tabella e
  funzione, e salta la RLS (`bypassrls`). Eccezione: su `registro` solo `select`. Le funzioni che
  controllano il ruolo (per esempio `presenta_sal`) con `service_role` falliscono, perché non c'è
  un utente.

## 3. Mappa per modulo

| area | tabelle | viste, funzioni, storage |
|---|---|---|
| Fondamenta e impostazioni | `profili`, `amministratori`, `inviti`, `tentativi_accesso`, `contatori_frequenza`, `registro`, `parametri`, `contatori_codici`, `token_mcp` (+ `_migrazioni`, dello strumento delle migrazioni) | `ruolo_attivo`, `e_admin`, `e_interno`, `e_collaboratore`, `e_investitore`, `e_cliente`, `mio_contatto`, `allinea_amministratori`, `imposta_mia_lingua`, `consuma_frequenza`, `contenuto_registro`, `scrivi_registro`, `registra_modifica`, `registra_evento`, `registro_immutabile`, `verifica_registro`, `parametro`, `nuovo_codice`, `normalizza`, `tocca_aggiornato_il`, `applica_conservazione` |
| Anagrafiche e rubrica | `contatti`, `contatti_riservati`, `contatti_storico`, `collegamenti`, `note_ai` | `prepara_contatto`, `vede_contatto`, `riservati_presenti`, `esporta_dati_contatto`, `cancella_dati_contatto`; vista `ricerca_globale` |
| Mercato libero e immobili | `beni`, `beni_riservati`, `annunci`, `checklist_voci`, `sopralluoghi` | `nome_bene`, `prepara_bene`, `proteggi_note_mie`, `propaga_nome_bene`, `prepara_annuncio`, `nuovo_codice`; vista `scadenzario` (prossime mosse) |
| Aste | `lotti`, `esiti_asta` (+ `beni`) | parametri `aste`; vista `scadenzario` (termini, gare, visite) |
| Calcoli | `calcoli` (+ `beni_riservati.offerta_max`, `prezzo_limite`, `fonte_max`, `max_aggiornato_il`) | parametri `calcolo`, `vendite`, `imposte`, `max_veloce`; i conti li fa `src/conti` |
| Operazioni | `operazioni`, `operazioni_gate`, `unita`, `ripartizioni`, `attivita` | `prepara_operazione`, `crea_gate_operazione`, `prepara_gate`, `aggiorna_attivita_cantiere` |
| Cassa | `salvadanai`, `movimenti`, `quadrature`, `estratti_conto`, `righe_estratto` | `controlla_movimento`, `effetto_salvadanaio`, `saldi_salvadanai`, `prepara_quadratura` |
| Investitori | `posizioni`, `posizioni_note`, `flussi`, `flussi_note` (+ `documenti.visibile_investitori`, `diario.visibile_investitori`, `profili.avvisi_email`, `avvisi`) | `mia_posizione`, `mia_operazione`, `area_mie_operazioni`, `area_operazioni`, `area_mio_profilo`, `imposta_miei_avvisi_email`, `avanzamento_lavori` (0036); vista `scadenzario` (flussi) |
| Renovation e cantieri | `cantieri`, `cantieri_assegnazioni`, `clienti_renovation`, `offerte_renovation`, `offerte_righe`, `incarichi`, `incarichi_tranche`, `computo_voci`, `preventivi`, `preventivi_voci`, `prezziario`, `sal`, `sal_voci`, `varianti`, `pagamenti`, `diario` (+ `attivita` di cantiere) | `prepara_cantiere`, `vede_cantiere`, `assegnato_cantiere`, `cliente_cantiere`, `presenta_sal`, `approva_sal`, `riapri_sal`, `controlla_pagatore`, `prepara_prezzo`; parametri `renovation` |
| Documenti e fatture | `documenti`, `fatture`, `fatture_righe`, `scadenze`, `importazioni` | `prepara_documento`, `prepara_fattura`, `file_mai_confermati`; viste `scadenzario`, `ricerca_globale`; bucket `archivio`; parametri `societa` |
| Sito pubblico | `richieste`, `iscritti`, `immobili`, `immobili_foto`, `progetti`, `progetti_foto` | `cancella_dati_sito`, `applica_conservazione`; bucket `foto`; parametri `conservazione` |
| Eventi e avvisi | `avvisi` (0036); gli eventi stanno in `registro` | `registra_evento` (elenco degli eventi in 6.2); avvisi dell'investitore da `avviso_da_flusso`, `avviso_da_unita`, `avviso_da_attivita` e `avvisa_lavori` (0036); avvisi di date nella vista `scadenzario`; avviso «parametri di esempio» da `parametri.esempio` |

## 4. Tabelle

### 4.0 Convenzioni di questa sezione

- Ogni tabella: a cosa serve, migrazione, colonne, vincoli e indici, permessi, trigger.
- Colonne: `| colonna | tipo | obbl. / pred. | note |`. «sì» = `not null`; «pred.» = valore
  predefinito (`default`); cella vuota = facoltativa (può essere null). «generata» = colonna
  `generated always … stored`, non si scrive.
- Note: `len a–b` = lunghezza (`char_length`) tra a e b; `≤ n` = al massimo n caratteri;
  i valori ammessi sono scritti per intero; `→ tabella (cascade / set null / restrict)` = chiave
  esterna e cosa succede quando si cancella la riga di arrivo; `auth.users` = utenti di Supabase
  Auth; «personale» = colonna che nel registro compare come «***».
- Colonne jsonb: «oggetto» / «array» = check `jsonb_typeof(colonna) = 'object'` / `'array'`;
  «≤ n byte» = `pg_column_size(colonna) <= n`.
- **Grant standard** = `revoke all … from anon, authenticated` e poi
  `grant select, insert, update, delete … to authenticated`; `anon` niente; `service_role` tutto
  (2.4). Se una tabella ha grant diversi, sono scritti.
- **interni (all)** = policy `<tabella>_interni` `for all to authenticated` con `using` e
  `with check` uguali a `(select public.e_interno())`: amministratore e soci con `aal2` leggono e
  scrivono tutto.
- **solo dal server** (0031) = policy restrittiva `solo_dal_server` `for all to authenticated`
  con `using` e `with check` uguali a `(select public.canale_valido())`. Ce l'ha ogni tabella con
  la RLS e qui non è ripetuta tabella per tabella. Si somma in «e» alle altre policy: senza il
  claim `canale` nessuna riga; con il canale decidono le policy scritte qui.
- **registro** = trigger `<tabella>_registro` `after insert or update or delete for each row` →
  `registra_modifica(<colonne personali>)`. **aggiornato** = trigger `<tabella>_aggiornato`
  `before update` → `tocca_aggiornato_il()`.
- Le colonne `id uuid` hanno sempre `default gen_random_uuid()`; i `creato_il` e gli
  `aggiornato_il` sono sempre `timestamptz not null default now()`.

## 4.1 Tabelle · Fondamenta e impostazioni

### `profili`

Una riga per ogni utente del gestionale: nome, email, ruolo, lingua, accesso attivo o sospeso,
scheda in rubrica. Migrazione 0004 (chiave esterna su `contatti` nella 0005, `avvisi_email` nella
0036).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | → `auth.users` (cascade) |
| `nome` | text | sì | len 1–120; personale |
| `email` | text | sì | minuscola (`email = lower(email)`), len 3–254; unica (`profili_email_idx`); personale |
| `ruolo` | text | sì | `amministratore`, `socio`, `collaboratore`, `investitore`, `cliente` |
| `lingua` | text | sì, pred. `'it'` | `it`, `en` |
| `attivo` | boolean | sì, pred. true | false = accesso sospeso: il profilo resta per lo storico ma non apre nulla |
| `contatto_id` | uuid | | → `contatti` (set null), vincolo `profili_contatto_fk`: la scheda in rubrica (serve a `mio_contatto()`) |
| `invitato_da` | uuid | | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |
| `avvisi_email` | text[] | sì, pred. `'{}'` | 0036: i tipi di avviso per cui l'investitore vuole anche un'email, tra `lavori`, `venduta`, `pagamento` (check `avvisi_email <@ array[…]`). La scrive `imposta_miei_avvisi_email()`. Le email non partono ancora: la scelta resta salvata |

**Permessi.** Grant standard. `profili_lettura` (select): la propria riga (`id = auth.uid()`, senza
altre condizioni) oppure `e_interno()`. `profili_scrittura_admin` (all): `e_admin()`. Ognuno
cambia la propria lingua solo con `imposta_mia_lingua(p_lingua)`; l'investitore sceglie i suoi avvisi
via email solo con `imposta_miei_avvisi_email(p_tipi)` (0036).

**Trigger.** aggiornato; `profili_amministratori` (after insert/update/delete →
`allinea_amministratori`: ruolo `amministratore` e `attivo` ⇒ riga in `amministratori`, se no la
toglie); registro (personali: `nome`, `email`).

### `amministratori`

Chi è amministratore. La usano `e_admin()` e le policy del sito. Dalla 0004 la tiene allineata il
trigger di `profili`; nella 0001 le righe si aggiungevano a mano dalla dashboard. Migrazione 0001.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | → `auth.users` (cascade) |
| `nome` | text | sì | len 1–120 |
| `creato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant: authenticated solo `select`. `amministratori_lettura` (select): la propria riga
o `e_admin()`. Nessuno scrive: solo il trigger `allinea_amministratori` (`security definer`).

**Trigger.** Nessuno (niente registro).

### `inviti`

Si entra solo su invito: l'amministratore lo crea, il server (`service_role`) registra
l'accettazione quando la persona sceglie la password. Migrazione 0004.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `email` | text | sì | minuscola, len 3–254; personale |
| `nome` | text | sì | len 1–120; personale |
| `ruolo` | text | sì | `amministratore`, `socio`, `collaboratore`, `investitore`, `cliente` |
| `lingua` | text | sì, pred. `'it'` | `it`, `en` |
| `contatto_id` | uuid | | → `contatti` (set null), vincolo `inviti_contatto_fk`: la scheda da collegare al profilo |
| `invitato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `utente_id` | uuid | | → `auth.users` (set null): l'utente nato dall'invito |
| `creato_il` | timestamptz | sì, pred. now() | |
| `scade_il` | timestamptz | sì, pred. now() + 7 giorni | check `scade_il > creato_il` |
| `accettato_il` | timestamptz | | |
| `revocato_il` | timestamptz | | |

Indice `inviti_email_idx` (email, creato_il desc).

**Permessi.** Grant: authenticated `select`, `insert`, `update (revocato_il)`. `inviti_admin` (all):
`e_admin()`. Il resto (`accettato_il`, `utente_id`) lo scrive `service_role`.

**Trigger.** Registro (personali: `nome`, `email`). Niente `aggiornato_il`.

### `tentativi_accesso`

Ogni tentativo di accesso, per limiti e blocchi. Lo usa solo il server, con `service_role`.
Migrazione 0004.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | bigint | pk, `generated always as identity` | |
| `email_impronta` | text | sì | ≤ 64: HMAC dell'email con un segreto del server (l'email non si salva) |
| `ip_impronta` | text | | ≤ 64: HMAC dell'IP |
| `fase` | text | sì | `password`, `mfa`, `recupero` |
| `riuscito` | boolean | sì | |
| `quando` | timestamptz | sì, pred. now() | |

Indici `tentativi_email_idx` (email_impronta, quando desc), `tentativi_ip_idx` (ip_impronta, quando
desc). `applica_conservazione()` toglie le righe più vecchie di `tentativiGiorni` (90 se il parametro
manca). Il server prenota il tentativo prima di provare password o codice, sotto un lucchetto
consultivo per email e fase (`prenotaTentativo` in `src/server/auth/accesso.ts`), così le richieste
in parallelo non scavalcano il limite; se la prova si rompe perché Supabase non risponde, la riga
prenotata si cancella (D-049).

**Permessi.** Nessun grant ad anon e authenticated, nessuna policy: solo `service_role`.

**Trigger.** Nessuno (niente registro).

### `contatori_frequenza`

Limiti di frequenza per chiave (per esempio «mcp:<token>», «file:<utente>»). La usa solo
`consuma_frequenza()`. Migrazione 0004.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `chiave` | text | pk | ≤ 200 |
| `finestra_inizio` | timestamptz | sì | |
| `conteggio` | integer | sì | ≥ 0 |

`applica_conservazione()` toglie le finestre iniziate da più di un giorno.

**Permessi.** Nessun grant ad anon e authenticated, nessuna policy: solo `service_role`, di solito
tramite `consuma_frequenza()` (che esegue solo `service_role`).

**Trigger.** Nessuno (niente registro).

### `contatori_codici`

Un contatore per prefisso dei codici brevi dei beni (sezione 7). Lo usa solo `nuovo_codice()`.
Migrazione 0004.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `prefisso` | text | pk | `^[A-Z]{2}$` |
| `ultimo` | integer | sì | ≥ 0: l'ultimo numero dato |

**Permessi.** Nessun grant ad anon e authenticated, nessuna policy: solo `service_role` e
`nuovo_codice()` (definer, che esegue solo `service_role`).

**Trigger.** Nessuno (niente registro).

### `registro`

Registro attività: ogni modifica ai dati e ogni evento (accessi, esportazioni, token…). In sola
aggiunta, anche per amministratore e server, con una catena di impronte. Migrazione 0004.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | bigint | pk, `generated always as identity` | l'ordine della catena |
| `quando` | timestamptz | sì, pred. `clock_timestamp()` | |
| `utente_id` | uuid | | `auth.uid()`; nessuna chiave esterna (la riga resta anche se l'utente sparisce) |
| `ruolo` | text | | `profili.ruolo` di chi scrive in quel momento |
| `canale` | text | sì | `web`, `mcp`, `sistema`: dal claim `canale`; senza utente `sistema`; valori diversi diventano `sistema` |
| `tabella` | text | sì | ≤ 63: la tabella modificata, oppure `eventi` |
| `riga_id` | text | | ≤ 64: la colonna `id` della riga; null per gli eventi e per `contatti_riservati` (che non ha `id`) |
| `azione` | text | sì | `inserimento`, `modifica`, `cancellazione`, `evento` |
| `evento` | text | | ≤ 60: il nome dell'evento (6.2) |
| `prima` | jsonb | | modifica: solo le colonne cambiate; cancellazione: la riga intera |
| `dopo` | jsonb | | inserimento: la riga intera; modifica: le colonne cambiate; evento: i dettagli |
| `impronta` | text | sì | `^[0-9a-f]{64}$`: SHA-256 di `contenuto_registro(impronta precedente, …)` |

Indici `registro_quando_idx` (quando desc), `registro_riga_idx` (tabella, riga_id, id desc),
`registro_utente_idx` (utente_id, id desc). In `prima` e `dopo` mancano sempre `aggiornato_il` e
`testo_ricerca`; le colonne personali con un valore diventano `"***"` (in una modifica compaiono
con `"***"` prima e dopo: il campo è cambiato, il valore non si scrive).

**Colonne personali** (argomenti di `registra_modifica` nei trigger; 0024, 0033 e 0034 per le
ultime): `contatti` nome, telefono, email, pec, linkedin, sito, azienda, ruolo_aziendale, indirizzo,
cap, comune, provincia, nazionalita, note; `contatti_riservati` i dati cifrati; `contatti_storico`
il testo; `collegamenti` le note (0033); `sopralluoghi` chi c'era, `presenti` (0034);
`clienti_renovation` profilo, cosa_cerca, note, come_ci_ha_conosciuti, zona, budget, prossimo_passo;
`posizioni_note` e `flussi_note` il testo. Il registro non si cancella mai, nemmeno dopo una
richiesta di cancellazione: per questo un dato che la cancellazione toglie non deve entrarci
(D-045). Una tabella nuova con testo libero su una persona passa le sue colonne al trigger.

**Permessi.** `revoke all` anche a `service_role`; grant `select` ad authenticated e
`service_role`. `registro_lettura_interni` (select): `e_interno()`. Scrive solo
`scrivi_registro()` (`security definer`), chiamata da `registra_modifica()` e `registra_evento()`.

**Trigger.** `registro_niente_modifiche` (before update/delete) e `registro_niente_svuotamento`
(before truncate) → `registro_immutabile()`: errore 42501. Integrità: `verifica_registro()`.

### `parametri`

Gruppi di parametri dei conti e delle impostazioni: una chiave, un oggetto JSON, una data di
validità. Non si modificano: chi li cambia (Impostazioni → Parametri) aggiunge una versione e lo
storico resta. Migrazione 0004; valori iniziali 0011.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `chiave` | text | sì | `^[a-z][a-z0-9_]{0,59}$` |
| `valore` | jsonb | sì | deve essere un oggetto (`jsonb_typeof = 'object'`) |
| `valido_dal` | date | sì | |
| `esempio` | boolean | sì, pred. false | true = valore di esempio messo da una migrazione (il repository è pubblico): da sostituire |
| `nota` | text | | ≤ 500 |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `parametri_chiave_idx` (chiave, valido_dal desc, creato_il desc). Il valore in vigore a una
data lo dà `parametro(chiave, data)`: la riga con `valido_dal` più recente non oltre la data (a
parità, la più recente).

**Permessi.** Grant: authenticated `select`, `insert`. `parametri_lettura` (select): `e_interno()`.
`parametri_nuova_versione_admin` (insert): `e_admin()` e `esempio = false`. Nessuno modifica o
cancella.

**Trigger.** Registro.

Chiavi inserite dalla 0011, tutte con `valido_dal = '2026-01-01'` (i numeri non si riportano: sono
nella migrazione e coincidono con `gestionale/src/conti/parametri-esempio.ts`, lo controlla
`test/db/parametri.test.ts`):

| chiave | esempio | campi dell'oggetto |
|---|---|---|
| `calcolo` | true | `provvigioneAcquisto`, `provvigioneVendita`, `tassoDenaroAnnuo`, `accontoOpere` {`tipo`, `valore`}, `roiOffertaMax`, `roiPrezzoLimite`, `impostaUtile`, `sogliaLavoriEuroMq`, `obiettivoRoi`, `obiettivoRoeAnnuo` |
| `vendite` | true | `coefficientePeggiore`, `arrotondamentoPeggiore`, `coefficienteListino`, `arrotondamentoListino` |
| `imposte` | false (di legge) | `regimi` con `privato_seconda_casa`, `privato_prima_casa`, `impresa_iva`, `societa` e, dalla 0047, `impresa_iva_4`; ognuno: `descrizione`, `base` (`valore_catastale` o `prezzo`), `aliquota`, `coefficienteCatastale`, `minimo`, `fisse` [{`nome`, `importo`}], `iva` |
| `max_veloce` | true | `roiMax`, `roiLimite`, `imprevisti`, `forfait`, `provvigioneVendita`, `imposte`, `provvigioneAcquisto`, `lavoriEuroMq` {`minimo`, `massimo`}, `uscitePerZona` {`Centro`, `Semicentro`, `Periferia`, `Hinterland`} |
| `renovation` | true | `iva`, `advisoryPreliminare`, `pacchettoPreventiviComputo`, `projectManagement` {`scaglioni` [{`fino`, `aliquota`}], `minimo`}, `tranche` [frazioni], `programmaInvestitori`, `partner` {`percentuale`, `mesi`} |
| `aste` | false (di legge) | `offertaMinima`, `ribasso` (artt. 571 e 591 c.p.c.) |
| `conservazione` | true | `richiesteMesi`, `iscrittiDisiscrittiMesi`, `tentativiGiorni`, `fattureAnni`, `documentiOperazioneAnni` |
| `societa` | true | `group` e `renovation`, ognuna: `denominazione`, `partitaIva`, `regimeFiscale`, `sede` {`indirizzo`, `numeroCivico`, `cap`, `comune`, `provincia`, `nazione`}, `rea` {`ufficio`, `numero`, `capitaleSociale`, `socioUnico`, `inLiquidazione`}, `contatti` {`email`}, `pagamento` {`iban`, `istitutoFinanziario`}, `prefissoNumero` |

La 0047 aggiunge una seconda versione di `imposte`, con la stessa data di validità: quella in vigore
più il regime `impresa_iva_4` («Impresa IVA 4%»), cioè la regola di `impresa_iva` con `iva` 0.04 e la
sua descrizione. Non scrive se il regime c'è già, se manca `impresa_iva` o se non c'è una versione in
vigore (D-074). Nelle versioni dove manca lo ricava il motore dei conti (`regolaDelRegime`, in
`gestionale/src/conti/parametri.ts`), con la stessa regola.

### `token_mcp`

Token personali per il server MCP: Claude lavora con gli stessi permessi di chi crea il token.
Migrazione 0004.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `utente_id` | uuid | sì, pred. `auth.uid()` | → `auth.users` (cascade) |
| `nome` | text | sì | len 1–80 |
| `impronta` | text | sì, unica | `^[0-9a-f]{64}$`: SHA-256 del token, che non si salva mai; personale |
| `inizio` | text | sì | len 4–16: i primi caratteri, per riconoscerlo |
| `permesso` | text | sì, pred. `'scrittura'` | `lettura`, `scrittura` |
| `scade_il` | timestamptz | sì | check: dopo `creato_il` e al massimo `creato_il + 366 giorni` |
| `revocato_il` | timestamptz | | |
| `ultimo_uso_il` | timestamptz | | la può scrivere solo `service_role` |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `token_mcp_utente_idx` (utente_id, creato_il desc).

**Permessi.** Grant: authenticated `select`, `insert`, `update (revocato_il)`.
`token_mcp_lettura` (select): i propri se interno, tutti se `e_admin()`. `token_mcp_creazione`
(insert): `utente_id = auth.uid()`, `e_interno()`, `revocato_il` vuoto. `token_mcp_revoca`
(update): i propri se interno, tutti se `e_admin()`; dopo l'update `revocato_il` deve essere pieno.

**Trigger.** Registro (personale: `impronta`).

### `_migrazioni`

Le migrazioni già applicate, una riga per file. Non la crea una migrazione ma lo strumento che le
applica, con la RLS accesa: in Supabase `npm run db:migra` (`scripts/migra.mjs` alla radice, lo
stesso del sito; anche con `--stato`), nel database PGlite di prove e demo
`src/server/db/pglite.ts`. DA_FARE 3 la interroga per i nomi già applicati. Nessuna policy la apre
alle persone (dalla 0031 ha anche `solo_dal_server`): è nella matrice dei permessi (nessuno la
legge).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `nome` | text | pk | nome del file della migrazione |
| `applicata_il` | timestamptz | sì, pred. now() | |

## 4.2 Tabelle · Anagrafiche e rubrica

### `contatti`

La rubrica: persone e società (agenti, imprese, tecnici, clienti, investitori, soci…). Ogni
profilo può puntare alla sua scheda. Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `tipo` | text | sì, pred. `'persona'` | `persona`, `societa` |
| `nome` | text | sì | len 1–160: nome e cognome o ragione sociale; personale |
| `categorie` | text[] | sì, pred. `'{}'` | sottoinsieme di `socio`, `investitore`, `agente`, `impresa`, `impiantista`, `tecnico`, `professionista`, `cliente`, `delegato`, `custode`, `notaio`, `venditore`, `fornitore`, `partner`, `altro` |
| `telefono` | text | | ≤ 40; personale |
| `email` | text | | minuscola, len 3–254; personale |
| `pec` | text | | minuscola, len 3–254; personale |
| `sito` | text | | ≤ 300 |
| `linkedin` | text | | ≤ 300; personale |
| `azienda` | text | | ≤ 160: per una persona, l'agenzia, l'impresa o lo studio |
| `ruolo_aziendale` | text | | ≤ 80 |
| `partita_iva` | text | | `^[0-9]{11}$` |
| `codice_destinatario` | text | | `^[A-Z0-9]{7}$` (fatturazione elettronica) |
| `indirizzo` | text | | ≤ 200; personale |
| `cap` | text | | `^[0-9A-Z -]{3,10}$` |
| `comune` | text | | ≤ 80 |
| `provincia` | text | | ≤ 40 |
| `nazione` | text | sì, pred. `'IT'` | `^[A-Z]{2}$` |
| `nazionalita` | text | | ≤ 60; personale |
| `note` | text | | ≤ 8000; personale |
| `archiviato` | boolean | sì, pred. false | |
| `anonimizzato_il` | timestamptz | | privacy: dati personali cancellati, la riga resta |
| `testo_ricerca` | text | sì, pred. `''` | trigger |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indici `contatti_nome_idx` (lower(nome)), `contatti_categorie_idx` gin (categorie). Molte chiavi
esterne verso `contatti` sono `restrict` (cantieri, salvadanai, movimenti, posizioni,
clienti_renovation, preventivi, sal, pagamenti, fatture): per la privacy si usa
`cancella_dati_contatto()`.

**Permessi.** Grant standard. Interni (all). Collaboratori e clienti non leggono la tabella: la 0020
ha tolto `contatti_lettura_cantiere` (0005), e le persone dei loro cantieri arrivano da
`contatti_cantiere()` (2.5). L'investitore non legge la rubrica.

**Trigger.** `contatti_prepara` (before insert/update → `prepara_contatto`: `testo_ricerca` da nome,
azienda, email, pec, telefono, telefono con le sole cifre, comune, categorie, partita IVA);
aggiornato; registro (personali: `nome`, `telefono`, `email`, `pec`, `linkedin`, `indirizzo`,
`note`, `nazionalita` e, dalla 0024, `sito`, `azienda`, `ruolo_aziendale`, `cap`, `comune`,
`provincia`).

### `contatti_riservati`

Dati sensibili di una persona, cifrati dal server (AES-256-GCM): il database non vede mai il
testo in chiaro. Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `contatto_id` | uuid | pk | → `contatti` (cascade) |
| `codice_fiscale_cifrato` | text | | ≤ 600; formato `v1:<iv>:<tag>:<dati>` in base64; personale |
| `iban_cifrato` | text | | ≤ 600; personale |
| `documento_cifrato` | text | | ≤ 2000: documento d'identità; personale |
| `iban_finale` | text | | `^[0-9A-Z]{4}$`: le ultime quattro cifre in chiaro, per riconoscerlo; personale |
| `chiave_versione` | smallint | sì, pred. 1 | > 0: versione della chiave, per la rotazione |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant standard. `contatti_riservati_admin` (all): `e_admin()`. I soci non li leggono:
sanno solo se ci sono, con `riservati_presenti()` (0035, sezione 6.3).

**Trigger.** Aggiornato; registro (personali: tutte e quattro le colonne di dati; `riga_id` resta
null perché la tabella non ha `id`).

### `contatti_storico`

Lo storico dei contatti con una persona: chiamate, messaggi, incontri. Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `contatto_id` | uuid | sì | → `contatti` (cascade) |
| `quando` | timestamptz | sì, pred. now() | |
| `tipo` | text | sì, pred. `'nota'` | `chiamata`, `messaggio`, `email`, `incontro`, `sopralluogo`, `nota` |
| `testo` | text | sì | len 1–4000; personale |
| `bene_id` | uuid | | → `beni` (set null) |
| `operazione_id` | uuid | | → `operazioni` (set null) |
| `cantiere_id` | uuid | | → `cantieri` (set null) |
| `autore_id` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `contatti_storico_idx` (contatto_id, quando desc). `cancella_dati_contatto()` lo cancella.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Registro (personale: `testo`).

### `collegamenti`

Chi fa cosa su un bene, un'operazione o un cantiere: agente, venditore, delegato, impresa,
direttore lavori, acquirente… Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `contatto_id` | uuid | sì | → `contatti` (cascade) |
| `bene_id` | uuid | | → `beni` (cascade) |
| `operazione_id` | uuid | | → `operazioni` (cascade) |
| `cantiere_id` | uuid | | → `cantieri` (cascade) |
| `ruolo` | text | sì | `agente`, `venditore`, `proprietario`, `delegato`, `custode`, `notaio`, `impresa`, `impiantista`, `tecnico`, `direttore_lavori`, `investitore`, `acquirente`, `cliente`, `partner`, `altro` |
| `note` | text | | ≤ 1000; personale (nel registro «***», dalla 0033); la cancellazione dei dati della persona la svuota |
| `creato_il` | timestamptz | sì, pred. now() | |

Check: esattamente uno tra `bene_id`, `operazione_id`, `cantiere_id` (`num_nonnulls(…) = 1`).
Nessuna unicità nel database: lo stesso ruolo due volte sullo stesso oggetto lo rifiuta la rubrica
(`src/server/moduli/rubrica.ts`). Indici `collegamenti_contatto_idx`, `collegamenti_bene_idx`,
`collegamenti_operazione_idx`, `collegamenti_cantiere_idx`.

**Permessi.** Grant standard. Interni (all). Collaboratori e clienti non leggono la tabella: la 0020
ha tolto `collegamenti_lettura_cantiere` (0005); i ruoli delle persone dei loro cantieri arrivano da
`contatti_cantiere()` (2.5).

**Trigger.** Registro (personale: `note`, dalla 0033).

### `note_ai`

Le note che scrive Claude (server MCP) o una routine: solo in coda, con data; non si modificano e
non si cancellano. Sono un'altra cosa rispetto alle «Note mie» (`beni_riservati.note_mie`). Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | | → `beni` (cascade) |
| `operazione_id` | uuid | | → `operazioni` (cascade) |
| `cantiere_id` | uuid | | → `cantieri` (cascade) |
| `contatto_id` | uuid | | → `contatti` (cascade) |
| `testo` | text | sì | len 1–4000 |
| `autore` | text | sì | len 1–80: il nome del token o della routine |
| `utente_id` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Check: esattamente uno dei quattro riferimenti. Indice `note_ai_bene_idx` (bene_id, creato_il).

**Permessi.** Grant: authenticated `select`, `insert`. `note_ai_lettura_interni` (select):
`e_interno()`. `note_ai_aggiunta_interni` (insert): `e_interno()` e `utente_id = auth.uid()`.

**Trigger.** Registro.

## 4.3 Tabelle · Mercato libero e immobili

### `beni`

Ogni immobile che seguiamo, da qualsiasi canale: mercato libero, asta, cliente di Ragoni
Renovation, altro. È il centro del modello: annunci, lotti, calcoli, operazione e cantieri
partono da qui. Gli annunci del sito sono un'altra tabella (`immobili`, decisione D-004).
Migrazione 0005. Offerta max, prezzo limite, la loro fonte e data e le «Note mie» stavano qui:
dalla 0030 sono in `beni_riservati`, perché collaboratori e clienti leggono le righe dei beni dei
loro cantieri.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `codice` | text | sì, unico | `^[A-Z]{2}-[0-9]{3,}$`; se manca all'insert lo genera il trigger; non cambia mai (sezione 7) |
| `canale` | text | sì | `mercato`, `asta`, `cliente`, `altro`: decide il prefisso (`ML`, `AS`, `RR`, `IM`) |
| `comune` | text | sì | len 1–80 |
| `via` | text | | ≤ 120 |
| `civico` | text | | ≤ 20 |
| `interno` | text | | ≤ 40: scala, piano o interno; distingue due unità allo stesso civico |
| `zona` | text | | ≤ 60 |
| `provincia` | text | | ≤ 40 |
| `cap` | text | | `^[0-9]{5}$` |
| `nome` | text | sì, unico | len 3–320; lo calcola sempre il trigger con `nome_bene()` |
| `tipologia` | text | | `appartamento`, `casa`, `villa`, `locale_commerciale`, `ufficio`, `magazzino`, `terreno`, `box`, `edificio`, `altro` |
| `piano` | text | | ≤ 40 |
| `mq_commerciali` | numeric(8,2) | | > 0 |
| `mq_netti` | numeric(8,2) | | > 0 |
| `mq_balconi` | numeric(8,2) | | ≥ 0 |
| `mq_lordi` | numeric(8,2) | | > 0 |
| `mq_giardino` | numeric(9,2) | | ≥ 0 |
| `unita_iniziali` | smallint | | > 0 |
| `foglio` | text | | ≤ 20 (catasto) |
| `particella` | text | | ≤ 20 |
| `subalterno` | text | | ≤ 40 |
| `categoria_catastale` | text | | `^[A-F]/[0-9]{1,2}$` (per esempio `A/2`) |
| `rendita` | numeric(10,2) | | ≥ 0 |
| `occupazione` | text | | `libero`, `libero_al_rogito`, `occupato`, `locato`, `da_chiedere` |
| `link` | text | | ≤ 600: annuncio o scheda della procedura, normalizzato dal gestionale (senza parametri di tracciamento); unico se presente: due beni con lo stesso link sono un doppione |
| `testo_ricerca` | text | sì, pred. `''` | trigger |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indici `beni_link_idx` unico (link) dove `link` non è null; `beni_comune_idx` (comune, via).
Cancellare un bene: bloccato da operazione e cantieri (`restrict`); a cascata se ne vanno i dati
riservati (`beni_riservati`), annunci, lotti, calcoli, check list, sopralluoghi, collegamenti,
note AI, scadenze; documenti e storico dei contatti restano senza bene.

**Permessi.** Grant standard. `beni_interni` (all). `beni_lettura_cantiere` (select): collaboratore
o cliente, se il bene ha un cantiere che `vede_cantiere()`.

**Trigger.** `beni_prepara` (before insert/update → `prepara_bene`): all'insert, se `codice` è
null, `nuovo_codice(prefisso del canale)`; vieta di cambiare il codice (22023); ricalcola `nome` e
`testo_ricerca` (codice, codice senza trattino, nome, provincia, cap, link, foglio, particella).
Aggiornato. `beni_propaga_nome` (after update di `comune`, `via`, `civico`, `interno`, `zona` →
`propaga_nome_bene`: il nuovo nome passa a operazione e cantieri). Registro (niente personali).

### `beni_riservati`

Le colonne del bene che sono solo nostre: offerta max e prezzo limite (quanto siamo disposti a
pagare, cioè la nostra posizione in una trattativa), da dove vengono e quando sono cambiati, e le
«Note mie» dell'amministratore. Una riga per bene, con la chiave del bene; nasce alla prima
scrittura (il server fa `insert … on conflict (id) do update`). Migrazione 0030.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk, senza default | → `beni` (cascade): è l'id del bene |
| `offerta_max` | numeric(14,2) | | ≥ 0: dell'ultimo calcolo, del max veloce o scritta a mano |
| `prezzo_limite` | numeric(14,2) | | ≥ 0 |
| `fonte_max` | text | | `veloce`, `calcolo`, `manuale` |
| `max_aggiornato_il` | timestamptz | | |
| `note_mie` | text | | ≤ 8000: le «Note mie», solo l'amministratore dal web (trigger `beni_riservati_note_mie`) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Nessun trigger copia qui i numeri dei calcoli: li scrive il codice, con le funzioni di
`src/server/beni-riservati.ts` (`scriviMax` con le precedenze di `fonte_max`: il Calcolo ROI non
copre un valore `manuale`, il max veloce scrive solo dove non c'è un'altra fonte;
`scriviNoteMie`, `aggiungiNoteMie`; per leggere, `CON_RISERVATI` = `left join` sul bene). La riga
se ne va con il suo bene.

**Permessi.** Grant: authenticated `select`, `insert`, `update` (niente `delete`: le Note mie si
svuotano, e solo l'amministratore può farlo; non si tolgono cancellando la riga). Interni (all).
Nessuna policy per collaboratori, investitori e clienti: per loro la tabella è vuota, anche per i
beni che leggono.

**Trigger.** `beni_riservati_note_mie` (before insert/update → `proteggi_note_mie`): se `note_mie`
cambia (all'insert: se non è null) e chi scrive non è `e_admin()` con claim `canale = 'web'`,
errore 42501 (vale anche per MCP, soci e `service_role`). Aggiornato. Registro (niente personali,
come le colonne di prima su `beni`).

### `annunci`

Mercato libero: una riga di Pipeline per ogni bene trovato sul mercato (Pipeline, Chiamate,
Archivio). Link, mq e occupazione stanno sul bene; offerta max e prezzo limite in
`beni_riservati`. Migrazione 0006.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | sì, unico | → `beni` (cascade) |
| `contatto_id` | uuid | | → `contatti` (set null): agente o proprietario da chiamare |
| `prezzo_richiesto` | numeric(14,2) | | > 0 |
| `struttura` | text | sì, pred. `'da_decidere'` | `acquisto`, `cessione_preliminare`, `da_decidere` |
| `stato` | text | sì, pred. `'da_chiamare'` | `da_chiamare`, `da_vedere`, `da_offrire`, `offerta_fatta`, `trattativa`, `archiviato` |
| `motivo` | text | | solo se archiviato: `prezzo_numeri`, `venduto_ritirato`, `occupato`, `urbanistica`, `luce_distribuzione`, `zona`, `capitale`, `fuori_modello`, `non_convince`, `in_pausa`, `chiuso_senza_esito`, `altro` |
| `prossima_mossa` | text | | ≤ 300 |
| `quando` | date | | data della prossima mossa (va nello `scadenzario`) |
| `categoria` | text | | `fraz`, `cambio_uso`, `occasione` |
| `fonte` | text | | ≤ 80: portale, agenzia, passaparola… |
| `archiviato_il` | timestamptz | | trigger |
| `stato_prima` | text | | `da_chiamare`, `da_vedere`, `da_offrire`, `offerta_fatta`, `trattativa`: lo stato prima di archiviare (trigger) |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Vincolo `annunci_motivo`: `(stato = 'archiviato') = (motivo is not null)`. Indici
`annunci_stato_idx` (stato, quando), `annunci_contatto_idx` (contatto_id).

**Permessi.** Grant standard. Interni (all).

**Trigger.** `annunci_prepara` (before insert/update → `prepara_annuncio`, invoker): quando lo stato
diventa `archiviato` scrive `archiviato_il = now()` e `stato_prima` (lo stato di prima; null
all'insert); quando esce da `archiviato` svuota `archiviato_il` e `motivo` (per rimettere in
Pipeline basta cambiare `stato`, di solito con `stato_prima`). Aggiornato. Registro.

### `checklist_voci`

La check list documentale del bene, a sezioni. Migrazione 0006.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | sì | → `beni` (cascade) |
| `sezione` | text | sì | `catasto`, `urbanistica`, `provenienza`, `impianti`, `condominio`, `fiscale` |
| `voce` | text | sì | len 1–200 |
| `stato` | text | sì, pred. `'da_chiedere'` | `da_chiedere`, `richiesto`, `ricevuto`, `verificato`, `problema`, `non_serve` |
| `data` | date | | |
| `fornitore_id` | uuid | | → `contatti` (set null): chi la fornisce, dalla rubrica |
| `fornitore` | text | | ≤ 80: chi la fornisce, a parole (venditore, tecnico…) |
| `documento_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 2000 |
| `posizione` | smallint | sì, pred. 0 | ordine |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Unica (bene_id, sezione, voce). Niente `creato_il`.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Aggiornato. Registro.

### `sopralluoghi`

Sopralluoghi da telefono: note, check list rapida, giudizio, chi c'era. Le foto sono `documenti` con
`sopralluogo_id`. Migrazione 0006; in corso, fine e chi c'era dalla 0034.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | sì | → `beni` (cascade) |
| `quando` | timestamptz | sì, pred. now() | |
| `verifiche` | jsonb | sì, pred. `'[]'` | array, ≤ 20000 byte: `[{voce, chiave, esito, valore, nota}]`; `voce` c'è sempre; `chiave` (la voce della check list rapida, per esempio `impianto_elettrico`) e `valore` (il testo breve scelto, per esempio «Da rifare») dalla 0034; `esito` uno tra `ok`, `ko`, `da_verificare`, assente se della voce c'è solo la nota (non controllato dal database) |
| `note` | text | | ≤ 8000 |
| `giudizio` | text | | `promosso`, `dubbio`, `bocciato` |
| `in_corso` | boolean | sì, pred. false | 0034: iniziato dal telefono e non ancora concluso; al massimo uno per immobile (`sopralluoghi_un_solo_in_corso`); quelli scritti a cose fatte restano false |
| `fine` | timestamptz | | 0034: ora di fine; non prima di `quando` (`sopralluoghi_fine`); null mentre è in corso (`sopralluoghi_in_corso`) e nei sopralluoghi scritti senza |
| `presenti` | text | | 0034: ≤ 500, chi c'era, a parole; personale (nel registro «***») |
| `autore_id` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Check `sopralluoghi_fine` (`fine` null o non prima di `quando`) e `sopralluoghi_in_corso` (in corso
solo senza `fine`), dalla 0034. Indici `sopralluoghi_bene_idx` (bene_id, quando desc) e
`sopralluoghi_un_solo_in_corso` (bene_id) where in_corso, unico (0034).

**Permessi.** Grant standard. Interni (all).

**Trigger.** Aggiornato. Registro (personale: `presenti`, dalla 0034).

## 4.4 Tabelle · Aste

### `lotti`

Un lotto d'asta per bene. Il Censimento è l'elenco di tutti i lotti nel perimetro; quelli con
`censimento = 'promosso'` sono i Lotti vivi. Migrazione 0006.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | sì, unico | → `beni` (cascade) |
| `tribunale` | text | | ≤ 80 |
| `rge` | text | | ≤ 40: numero di procedura (per esempio 123/2024) |
| `numero_lotto` | text | | ≤ 20 |
| `delegato_id` | uuid | | → `contatti` (set null) |
| `custode_id` | uuid | | → `contatti` (set null) |
| `esperimento` | smallint | sì, pred. 1 | 1–30 |
| `prezzo_base` | numeric(14,2) | | > 0 |
| `offerta_minima` | numeric(14,2) | | > 0; non oltre `prezzo_base` |
| `rilancio_minimo` | numeric(12,2) | | > 0 |
| `cauzione_percentuale` | numeric(5,2) | | 0–100, in percento |
| `termine_offerte` | timestamptz | | non dopo `data_asta` |
| `data_asta` | timestamptz | | |
| `modalita` | text | | `telematica`, `sincrona_mista`, `presenza` |
| `visita_entro` | date | | |
| `visita` | timestamptz | | |
| `censimento` | text | sì, pred. `'nuovo'` | `nuovo`, `promosso`, `watchlist`, `scartato`, `chiuso` |
| `stato` | text | sì, pred. `'da_studiare'` | `da_studiare`, `visita_da_chiedere`, `visita_fissata`, `visitato`, `offerta_in_preparazione`, `offerta_depositata`, `aggiudicato`, `non_aggiudicato`, `rinviata`, `abbandonato` |
| `prossima_mossa` | text | | ≤ 300 |
| `quando` | date | | |
| `motivo_scarto` | text | | ≤ 300 |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Check: `offerta_minima ≤ prezzo_base` e `termine_offerte ≤ data_asta` (quando ci sono entrambi).
Indici `lotti_censimento_idx` (censimento, data_asta); `lotti_procedura_idx` unico (tribunale, rge,
numero_lotto) dove `rge` e `numero_lotto` non sono null.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Aggiornato. Registro.

### `esiti_asta`

L'esito di ogni esperimento d'asta concluso (Archivio esiti). Migrazione 0006.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `lotto_id` | uuid | sì | → `lotti` (cascade) |
| `esperimento` | smallint | sì | 1–30 |
| `data_asta` | date | sì | |
| `prezzo_base` | numeric(14,2) | | > 0 |
| `offerta_minima` | numeric(14,2) | | > 0 |
| `nostro_max` | numeric(14,2) | | ≥ 0: copia del max del bene a quella data |
| `nostro_limite` | numeric(14,2) | | ≥ 0 |
| `cosa_abbiamo_fatto` | text | sì, pred. `'niente'` | `niente`, `studiato`, `visitato`, `offerta`, `gara` |
| `nostra_offerta` | numeric(14,2) | | > 0 |
| `esito` | text | sì | `aggiudicato_noi`, `aggiudicato_altri`, `deserta`, `rinviata`, `sospesa` |
| `prezzo_aggiudicazione` | numeric(14,2) | | > 0; c'è se e solo se l'esito è `aggiudicato_noi` o `aggiudicato_altri` |
| `offerenti` | smallint | | ≥ 0 |
| `mq` | numeric(8,2) | | > 0 |
| `note` | text | | ≤ 2000 |
| `creato_il` | timestamptz | sì, pred. now() | |

Unico (lotto_id, esperimento). Indice `esiti_asta_data_idx` (data_asta desc).

**Permessi.** Grant standard. Interni (all).

**Trigger.** Registro. Niente `aggiornato_il`.

## 4.5 Tabelle · Calcoli

### `calcoli`

Ogni versione salvata del Calcolo ROI (veloce, Preventivo, Definitivo) con dati, parametri usati e
risultati. I conti li fa il server (`src/conti`); qui si conserva cosa si è deciso e con quali
numeri. Una versione salvata non si modifica: se ne salva un'altra. Migrazione 0006.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | sì | → `beni` (cascade) |
| `tipo` | text | sì | `veloce`, `preventivo`, `definitivo` |
| `versione` | smallint | sì | > 0 |
| `titolo` | text | | ≤ 120 |
| `dati` | jsonb | sì | oggetto, ≤ 200000 byte: i dati inseriti. Per il Calcolo ROI è l'input del motore (`InputCalcoloRoi`, con i parametri cambiati per quel calcolo in `parametri`) più, se c'è, `cessione` (le celle della cessione del preliminare, D-069) |
| `parametri` | jsonb | sì | oggetto: i parametri usati |
| `parametri_esempio` | boolean | sì, pred. false | true = calcolato con parametri di esempio (la pagina lo dice) |
| `risultato` | jsonb | sì | oggetto: il risultato del motore; per il Calcolo ROI anche `cessione` (null se non c'è). I calcoli vecchi hanno tre scenari, quelli nuovi `target` e `migliore` |
| `offerta_max` | numeric(14,2) | | numeri chiave per elenchi e cruscotto |
| `prezzo_limite` | numeric(14,2) | | |
| `roi_peggiore` | numeric(9,6) | | frazione. Non si scrive più: il Calcolo ROI ha due scenari, TARGET e BEST (D-066). Resta per i calcoli vecchi |
| `roi_target` | numeric(9,6) | | frazione |
| `roe_target` | numeric(9,6) | | frazione |
| `esito` | text | | `in_target`, `borderline`, `sotto_target` |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Unico (bene_id, tipo, versione): la versione successiva la calcola il codice. Indice
`calcoli_bene_idx` (bene_id, creato_il desc).

**Permessi.** Grant: authenticated `select`, `insert`, `delete` (niente `update`). Interni (all).

**Trigger.** Registro.

## 4.6 Tabelle · Operazioni

### `operazioni`

Un'operazione nostra, da «Da offrire» a «Chiusa». Nasce da un bene (uno a uno) e ne porta lo
stesso codice e lo stesso nome (D-005). Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `bene_id` | uuid | sì, unico | → `beni` (restrict): un'operazione per bene |
| `codice` | text | sì, unico | = codice del bene (trigger, a ogni scrittura) |
| `nome` | text | sì | = nome del bene (trigger) |
| `stato` | text | sì, pred. `'da_offrire'` | `da_offrire`, `offerta_fatta`, `accettata`, `acquistata`, `in_lavori`, `in_vendita`, `chiusa`, `abbandonata` |
| `struttura` | text | sì, pred. `'acquisto'` | `acquisto`, `cessione_preliminare`, `da_decidere` |
| `tipo` | text | | `frazionamento`, `cambio_uso`, `ristrutturazione`, `rivendita`, `altro` |
| `data_offerta` | date | | |
| `importo_offerta` | numeric(14,2) | | > 0 |
| `data_preliminare` | date | | |
| `data_acquisto` | date | | |
| `data_chiusura` | date | | se lo stato è `chiusa` e la data manca, il trigger mette oggi |
| `prezzo_acquisto` | numeric(14,2) | | > 0 |
| `durata_prevista_mesi` | smallint | | > 0 |
| `note` | text | | ≤ 8000 (entrano in `testo_ricerca`) |
| `testo_ricerca` | text | sì, pred. `''` | trigger |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `operazioni_stato_idx` (stato). Per inserire basta `bene_id` (più i campi che servono):
codice e nome arrivano dal bene. Cancellare: bloccato da salvadanaio e posizioni (`restrict`) e da
un cantiere senza cliente (il `set null` violerebbe il suo check); a cascata se ne vanno gate,
unità, ripartizioni, attività, collegamenti, note AI, scadenze.

**Permessi.** Grant standard. `operazioni_interni` (all). L'investitore non legge la tabella: ha
`area_mie_operazioni()`.

**Trigger.** `operazioni_prepara` (before insert/update → `prepara_operazione`: codice e nome dal
bene, `testo_ricerca` da codice, codice senza trattino, nome, note; `data_chiusura`). Aggiornato.
`operazioni_crea_gate` (after insert → `crea_gate_operazione`: i cinque gate aperti). Registro.

### `operazioni_gate`

I cinque gate della scheda operazione: aperto, chiuso o condizione sospensiva, con chi lo chiude.
Nascono con l'operazione. Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `operazione_id` | uuid | sì | → `operazioni` (cascade) |
| `gate` | text | sì | `conformita`, `frazionabilita`, `occupazione`, `titolo_vincoli`, `condominio` |
| `stato` | text | sì, pred. `'aperto'` | `aperto`, `chiuso`, `condizione_sospensiva` |
| `responsabile_id` | uuid | | → `contatti` (set null): chi lo deve chiudere (tecnico, notaio, avvocato…) |
| `chiuso_da` | uuid | | → `auth.users` (set null); trigger |
| `chiuso_il` | timestamptz | | trigger |
| `note` | text | | ≤ 2000 |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Unico (operazione_id, gate).

**Permessi.** Grant: authenticated `select`, `update` (niente insert né delete). Interni (all).

**Trigger.** `operazioni_gate_prepara` (before insert/update → `prepara_gate`, invoker): stato
`aperto` svuota `chiuso_da` e `chiuso_il`; un altro stato, se cambia, li scrive con `auth.uid()` e
now(). Aggiornato. Registro.

### `unita`

Le unità finali in vendita di un'operazione, una per una. Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `operazione_id` | uuid | sì | → `operazioni` (cascade) |
| `nome` | text | sì | len 1–80; unico nell'operazione |
| `mq` | numeric(8,2) | | > 0 |
| `prezzo_atteso` | numeric(14,2) | | > 0 |
| `prezzo_listino` | numeric(14,2) | | > 0 |
| `stato` | text | sì, pred. `'progetto'` | `progetto`, `in_vendita`, `proposta`, `preliminare`, `venduta` |
| `prezzo_vendita` | numeric(14,2) | | > 0; obbligatorio se `venduta` |
| `acquirente_id` | uuid | | → `contatti` (set null) |
| `data_proposta` | date | | |
| `data_preliminare` | date | | |
| `data_rogito` | date | | |
| `immobile_sito_id` | uuid | | → `immobili` (set null): l'annuncio sul sito, se c'è |
| `note` | text | | ≤ 2000 |
| `posizione` | smallint | sì, pred. 0 | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Unico (operazione_id, nome); check `stato <> 'venduta' or prezzo_vendita is not null`. Niente
`creato_il`.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Aggiornato. Registro. `unita_avvisi` (0036; after insert, update di `stato`, `nome`,
`mq`, `prezzo_vendita`, `data_rogito` → `avviso_da_unita`): un'unità `venduta` dà un avviso a chi ha
una posizione attiva nell'operazione (4.12, `avvisi`).

### `ripartizioni`

Il prospetto di ripartizione alla chiusura (prima i capitali, poi l'utile secondo le quote).
Lo calcola il server (`src/conti/ripartizione.ts`); qui la versione salvata e approvata.
Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `operazione_id` | uuid | sì | → `operazioni` (cascade) |
| `versione` | smallint | sì | > 0 |
| `prospetto` | jsonb | sì | oggetto, ≤ 100000 byte |
| `ricavi` | numeric(14,2) | sì | |
| `costi` | numeric(14,2) | sì | |
| `utile` | numeric(14,2) | sì | |
| `stato` | text | sì, pred. `'bozza'` | `bozza`, `approvata` |
| `approvata_da` | uuid | | → `auth.users` (set null) |
| `approvata_il` | timestamptz | | c'è se e solo se `approvata` |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Unico (operazione_id, versione).

**Permessi.** Grant standard (anche update). Interni (all).

**Trigger.** Registro. Niente `aggiornato_il`.

### `attivita`

Il cronoprogramma: attività di un'operazione oppure di un cantiere. Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `operazione_id` | uuid | | → `operazioni` (cascade) |
| `cantiere_id` | uuid | | → `cantieri` (cascade) |
| `titolo` | text | sì | len 1–160 |
| `fase` | text | | ≤ 80 |
| `inizio` | date | | |
| `fine` | date | | non prima di `inizio` |
| `completamento` | smallint | sì, pred. 0 | 0–100 (percento) |
| `stato` | text | sì, pred. `'da_fare'` | `da_fare`, `in_corso`, `fatta`, `bloccata` |
| `responsabile_id` | uuid | | → `contatti` (set null): chi la esegue |
| `dipende_da` | uuid | | → `attivita` (set null) |
| `posizione` | smallint | sì, pred. 0 | |
| `visibile_cliente` | boolean | sì, pred. **true** | |
| `note` | text | | ≤ 2000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Check: esattamente uno tra `operazione_id` e `cantiere_id`; `fine ≥ inizio`. Indici
`attivita_operazione_idx` (operazione_id, posizione), `attivita_cantiere_idx` (cantiere_id,
posizione).

**Permessi.** Grant standard. Interni (all). `attivita_lettura_cantiere` (select): solo attività di
cantiere; il collaboratore assegnato (qualsiasi ruolo) le vede tutte, il cliente del cantiere
quelle con `visibile_cliente`. Il collaboratore aggiorna stato, completamento e note con
`aggiorna_attivita_cantiere()`.

**Trigger.** Aggiornato. Registro. `attivita_avvisi` (0036; after insert, delete, update di
`completamento`, `stato`, `visibile_cliente`, `inizio`, `fine` → `avviso_da_attivita`): ricalcola
l'avanzamento dei lavori dell'operazione e avvisa gli investitori (4.12, `avvisi`). Le attività
`visibile_cliente` fanno anche l'avanzamento dei lavori che l'investitore vede (`avanzamento_lavori`,
6.5).

## 4.7 Tabelle · Cassa

### `salvadanai`

Il conto comune è uno solo; i suoi soldi sono divisi in salvadanai: uno per persona (i soldi non
ancora messi in un'operazione), uno per operazione, ed eventualmente generali. La somma dei saldi
deve coincidere con la banca (quadratura). Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `tipo` | text | sì | `persona`, `operazione`, `generale` |
| `nome` | text | sì, unico | len 1–120 |
| `contatto_id` | uuid | unico | → `contatti` (restrict); c'è se e solo se `tipo = 'persona'` |
| `operazione_id` | uuid | unico | → `operazioni` (restrict); c'è se e solo se `tipo = 'operazione'` |
| `budget` | numeric(14,2) | | ≥ 0; solo per `operazione` (quanto si prevede di spendere) |
| `attivo` | boolean | sì, pred. true | |
| `note` | text | | ≤ 2000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

I saldi non sono colonne: li dà `saldi_salvadanai(data)`.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Aggiornato. Registro.

### `movimenti`

Ogni movimento di cassa su un salvadanaio. Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `data` | date | sì | |
| `salvadanaio_id` | uuid | sì | → `salvadanai` (restrict) |
| `tipo` | text | sì | `versamento`, `restituzione`, `spesa`, `incasso`, `spostamento` |
| `verso_salvadanaio_id` | uuid | | → `salvadanai` (restrict): chi riceve; c'è se e solo se `spostamento`; diverso da `salvadanaio_id` |
| `voce` | text | | c'è se e solo se `spesa` o `incasso` (le voci del Calcolo ROI): `acquisto`, `imposte`, `provvigione_acquisto`, `notaio`, `oneri_asta`, `opere`, `imprevisti`, `tecnico`, `condominio`, `comune_catasto`, `mutuo`, `utenze`, `assicurazione`, `avvocato`, `staging`, `provvigione_vendita`, `interessi`, `compenso_gestione`, `caparra`, `vendita`, `cessione_preliminare`, `rimborso`, `altro` |
| `descrizione` | text | sì | len 1–300 |
| `importo` | numeric(14,2) | sì | > 0 sempre: il verso lo dà `tipo` |
| `contatto_id` | uuid | | → `contatti` (restrict): chi versa o riceve; chi ha pagato di tasca |
| `fuori_banca` | boolean | sì, pred. false | spesa pagata fuori dal conto (contanti, di tasca): non tocca la banca, è un prestito della persona all'operazione; solo `spesa` con `contatto_id` |
| `previsto` | boolean | sì, pred. false | impegno non ancora pagato: non tocca saldo e banca, conta come «bloccato»; mai insieme a `fuori_banca` |
| `documento_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 2000 |
| `effetto_banca` | numeric(14,2) | generata | `previsto` → 0; `versamento`, `incasso` → +importo; `restituzione` → −importo; `spesa` non fuori banca → −importo; il resto (spostamenti, spese fuori banca) → 0 |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indici `movimenti_salvadanaio_idx` (salvadanaio_id, data), `movimenti_verso_idx`
(verso_salvadanaio_id, data), `movimenti_data_idx` (data desc). Un movimento abbinato a una riga
di estratto conto non si cancella finché c'è l'abbinamento (il `set null` violerebbe il check di
`righe_estratto`).

**Permessi.** Grant standard. Interni (all).

**Trigger.** `movimenti_controlla` (before insert/update → `controlla_movimento`): un versamento o
una restituzione su un salvadanaio che non è di una persona vuole `contatto_id` (22023); su un
salvadanaio di persona `contatto_id` diventa la persona del salvadanaio. Aggiornato. Registro.

### `quadrature`

La fotografia della quadratura a una data: saldo della banca contro somma dei salvadanai. Non si
modifica. Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `data` | date | sì | |
| `saldo_banca` | numeric(14,2) | sì | |
| `somma_salvadanai` | numeric(14,2) | sì, pred. 0 | la calcola il trigger: somma di `movimenti.effetto_banca` con `data` fino a quella della quadratura |
| `differenza` | numeric(14,2) | generata | `saldo_banca - somma_salvadanai` |
| `note` | text | | ≤ 2000 |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `quadrature_data_idx` (data desc, creato_il desc).

**Permessi.** Grant: authenticated `select`, `insert`, `delete` (niente update). Interni (all).

**Trigger.** `quadrature_prepara` (before insert/update → `prepara_quadratura`, definer: legge tutti
i movimenti). Registro.

### `estratti_conto`

Un estratto conto importato in CSV (la testata). Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `nome_file` | text | sì | len 1–200 |
| `banca` | text | | ≤ 80 |
| `dal` | date | | |
| `al` | date | | |
| `righe` | integer | sì, pred. 0 | ≥ 0 |
| `saldo_finale` | numeric(14,2) | | |
| `documento_id` | uuid | | → `documenti` (set null): il file |
| `importato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `importato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant standard. Interni (all).

**Trigger.** Registro.

### `righe_estratto`

Le righe di un estratto conto, da abbinare ai movimenti. Migrazione 0007.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `estratto_id` | uuid | sì | → `estratti_conto` (cascade) |
| `data` | date | sì | |
| `data_valuta` | date | | |
| `descrizione` | text | sì | ≤ 500; personale |
| `importo` | numeric(14,2) | sì | ≠ 0, con il segno della banca: positivo entra, negativo esce |
| `impronta` | text | sì, unica | `^[0-9a-f]{64}$`: impronta di data, importo, descrizione e ordine in giornata; la stessa riga importata due volte è un doppione |
| `movimento_id` | uuid | | → `movimenti` (set null); unico se presente |
| `stato` | text | sì, pred. `'da_abbinare'` | `da_abbinare`, `abbinata`, `ignorata`; `abbinata` se e solo se c'è `movimento_id` |
| `note` | text | | ≤ 500 |

Indici `righe_estratto_stato_idx` (stato, data), `righe_estratto_movimento_idx` unico (movimento_id)
dove non è null.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Registro (personale: `descrizione`).

## 4.8 Tabelle · Investitori

### `posizioni`

Il capitale di una persona (socio o investitore) in una sola operazione, con una di tre formule.
Nessun paniere. Migrazione 0007. La nota interna non è qui: `posizioni_note` (0019).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `operazione_id` | uuid | sì | → `operazioni` (restrict) |
| `contatto_id` | uuid | sì | → `contatti` (restrict) |
| `formula` | text | sì | `prestito` (rendimento fisso annuo sul capitale), `quota_utile` (quota dell'utile), `conto_investitore` (operazione per conto dell'investitore, a noi il compenso di gestione) |
| `capitale` | numeric(14,2) | sì | > 0 |
| `tasso_annuo` | numeric(7,6) | | 0–1; obbligatorio per `prestito` |
| `quota_utile` | numeric(7,6) | | 0–1; obbligatoria per `quota_utile` |
| `compenso_percentuale` | numeric(7,6) | | 0–1 |
| `compenso_fisso` | numeric(14,2) | | ≥ 0; per `conto_investitore` serve almeno uno dei due compensi |
| `data_inizio` | date | | |
| `scadenza` | date | | non prima di `data_inizio` |
| `stato` | text | sì, pred. `'bozza'` | `bozza`, `attiva`, `rimborsata`, `chiusa`; l'investitore non vede le bozze |
| `contratto_id` | uuid | | → `documenti` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Unico (operazione_id, contatto_id, formula). Indici `posizioni_contatto_idx`,
`posizioni_operazione_idx`. La migrazione 0019 (in costruzione, sezione 9) aggiunge
`periodicita_interessi`, vieta il ritorno in bozza e sposta la colonna `note` in `posizioni_note`.

**Permessi.** Grant standard. Interni (all). `posizioni_investitore` (select): `e_investitore()`,
`contatto_id = mio_contatto()`, stato diverso da `bozza`. L'investitore legge tutta la riga: per
questo qui non c'è niente di solo nostro.

**Trigger.** Aggiornato. Registro.

### `flussi`

Il calendario di versamenti, rimborsi e distribuzioni di ogni posizione: previsto ed effettivo.
Migrazione 0007. La nota interna non è qui: `flussi_note` (0019).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `posizione_id` | uuid | sì | → `posizioni` (cascade) |
| `tipo` | text | sì | `versamento`, `rimborso_capitale`, `interessi`, `distribuzione_utile`, `compenso_gestione` |
| `data_prevista` | date | sì | |
| `importo_previsto` | numeric(14,2) | sì | > 0 |
| `data_effettiva` | date | | piena se e solo se è pieno `importo_effettivo` |
| `importo_effettivo` | numeric(14,2) | | > 0 |
| `movimento_id` | uuid | | → `movimenti` (set null) |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indici `flussi_posizione_idx` (posizione_id, data_prevista), `flussi_data_idx` (data_prevista) dove
`data_effettiva` è null. Niente `creato_il`.

**Permessi.** Grant standard. Interni (all). `flussi_investitore` (select):
`mia_posizione(posizione_id)`. Come per le posizioni, l'investitore legge tutta la riga.

**Trigger.** Aggiornato. Registro. `flussi_avvisi` (0036; after insert, update di `tipo`,
`data_effettiva`, `importo_effettivo` → `avviso_da_flusso`): un pagamento all'investitore fatto dà un
avviso (4.12, `avvisi`).

### `posizioni_note` e `flussi_note`

Le note interne (accordi, preferenze, solleciti): una per posizione in `posizioni_note`, una per
flusso in `flussi_note`, con la chiave della posizione o del flusso. Stanno qui perché
l'investitore legge le righe delle sue posizioni e dei loro flussi. Una nota vuota non è una
nota: il server cancella la riga. Migrazione 0019, che ci ha copiato le colonne `note` di prima.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk, senza default | `posizioni_note` → `posizioni` (cascade); `flussi_note` → `flussi` (cascade): è l'id della posizione o del flusso |
| `testo` | text | sì | non di soli spazi; ≤ 2000 in `posizioni_note`, ≤ 500 in `flussi_note` |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant standard. Interni (all): `posizioni_note_interni`, `flussi_note_interni`.
Nessuna policy per gli esterni: per l'investitore le tabelle sono vuote, anche per le sue posizioni
(prova in `test/db/permessi.test.ts`). `esporta_dati_contatto()` rimette le note
nell'esportazione, alla chiave `note` di posizioni e flussi.

**Trigger.** Aggiornato. Registro (niente personali, come la colonna di prima). Lo storico della
scheda le mostra come modifiche della posizione: `storicoDi(utente, ["posizioni",
"posizioni_note"], id)`.

## 4.9 Tabelle · Renovation e cantieri

Ragoni Renovation è consulente, non impresa né direttore lavori: imprese e direttore lavori
lavorano e fatturano direttamente al cliente. Sui cantieri dei clienti SAL, varianti e pagamenti
sono del cliente (`pagatore = 'cliente'`); le nostre fatture sono solo la nostra fee.

### `cantieri`

Un cantiere: di una nostra operazione oppure di un cliente di Ragoni Renovation. Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `codice` | text | sì, unico | il codice del bene; dal secondo cantiere sullo stesso bene `/2`, `/3`… (trigger, solo all'insert) |
| `nome` | text | sì | = nome del bene (trigger) |
| `bene_id` | uuid | sì | → `beni` (restrict) |
| `operazione_id` | uuid | | → `operazioni` (set null): cantiere di una nostra operazione |
| `cliente_id` | uuid | | → `contatti` (restrict): il committente cliente di Renovation (punta a `contatti`, non a `clienti_renovation`) |
| `stato` | text | sì, pred. `'preparazione'` | `preparazione`, `in_corso`, `sospeso`, `chiuso` |
| `inizio_previsto` | date | | |
| `fine_prevista` | date | | non prima di `inizio_previsto` |
| `inizio_effettivo` | date | | |
| `fine_effettiva` | date | | |
| `budget_lavori` | numeric(14,2) | | ≥ 0: budget approvato dal committente (base della fee per i clienti) |
| `descrizione` | text | | ≤ 4000 |
| `testo_ricerca` | text | sì, pred. `''` | trigger |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Check: almeno uno tra `operazione_id` e `cliente_id`; `fine_prevista ≥ inizio_previsto`. Indici
`cantieri_cliente_idx` (cliente_id), `cantieri_operazione_idx` (operazione_id).

**Permessi.** Grant standard. Interni (all). `cantieri_lettura_assegnati` (select): collaboratore o
cliente con `vede_cantiere(id)`.

**Trigger.** `cantieri_prepara` (before insert/update → `prepara_cantiere`: codice all'insert,
`nome` dal bene, `testo_ricerca` da codice, codice senza trattino, nome, descrizione). Aggiornato.
Registro.

### `cantieri_assegnazioni`

Quali collaboratori lavorano in quale cantiere, e con quale ruolo. Migrazione 0005.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `utente_id` | uuid | sì | → `auth.users` (cascade) |
| `ruolo` | text | sì | `tecnico`, `direttore_lavori`, `impresa` |
| `creato_il` | timestamptz | sì, pred. now() | |

Unico (cantiere_id, utente_id, ruolo). Indice `cantieri_assegnazioni_utente_idx` (utente_id).

**Permessi.** Grant standard. Interni (all). `cantieri_assegnazioni_proprie` (select): le proprie
righe, se collaboratore.

**Trigger.** Registro.

### `clienti_renovation`

Un cliente di Ragoni Renovation e la sua trattativa; i dati della persona stanno in rubrica.
Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `contatto_id` | uuid | sì, unico | → `contatti` (restrict) |
| `primo_contatto` | date | sì, pred. current_date | |
| `come_ci_ha_conosciuti` | text | | ≤ 120 |
| `partner_id` | uuid | | → `contatti` (set null): il partner che l'ha segnalato (la sua quota sta nel listino) |
| `profilo` | text | | ≤ 1000; personale |
| `cosa_cerca` | text | | ≤ 1000; personale |
| `zona` | text | | ≤ 120 |
| `budget` | numeric(14,2) | | ≥ 0 |
| `servizio` | text | | `call`, `advisory`, `pacchetto_preventivi`, `project_management`, `programma_investitori` |
| `stato` | text | sì, pred. `'nuovo'` | `nuovo`, `call_fissata`, `call_fatta`, `offerta_inviata`, `advisory`, `preventivi`, `incarico_firmato`, `in_cantiere`, `concluso`, `perso` |
| `prossimo_passo` | text | | ≤ 300 |
| `quando` | date | | data del prossimo passo (va nello `scadenzario`) |
| `note` | text | | ≤ 8000; personale |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `clienti_renovation_stato_idx` (stato, quando).

**Permessi.** Grant standard. Interni (all). `clienti_renovation_cliente` (select): `e_cliente()` e
`contatto_id = mio_contatto()`.

**Trigger.** Aggiornato. Registro (personali: `profilo`, `cosa_cerca`, `note`).

### `offerte_renovation`

Le offerte al cliente, a righe dal listino (i prezzi del listino sono parametri). Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cliente_id` | uuid | sì | → `clienti_renovation` (cascade) |
| `numero` | text | sì, unico | `^[0-9]{4}-[0-9]{3,}$` (anno e progressivo, per esempio `2026-001`); lo sceglie il codice, nessun contatore nel database |
| `data` | date | sì, pred. current_date | |
| `valida_fino` | date | | |
| `stato` | text | sì, pred. `'bozza'` | `bozza`, `inviata`, `accettata`, `rifiutata`, `scaduta` |
| `budget_lavori` | numeric(14,2) | | ≥ 0: base della fee di project management |
| `imponibile` | numeric(14,2) | sì, pred. 0 | ≥ 0 |
| `note` | text | | ≤ 4000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant standard. Interni (all). `offerte_renovation_cliente` (select): stato diverso da
`bozza` ed esiste la riga del cliente in `clienti_renovation` (a catena: il cliente vede solo la sua).

**Trigger.** Aggiornato. Registro.

### `offerte_righe`

Le righe di un'offerta. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `offerta_id` | uuid | sì | → `offerte_renovation` (cascade) |
| `servizio` | text | sì | `call`, `advisory`, `pacchetto_preventivi`, `project_management`, `programma_investitori`, `altro` |
| `descrizione` | text | sì | len 1–500 |
| `importo` | numeric(14,2) | sì | ≥ 0 |
| `scalabile` | boolean | sì, pred. false | advisory e pacchetto preventivi si scalano dalla fee se il cliente firma |
| `posizione` | smallint | sì, pred. 0 | |

**Permessi.** Grant standard. Interni (all). `offerte_righe_cliente` (select): righe delle offerte
che chi chiede vede (a catena).

**Trigger.** Registro. Niente date.

### `incarichi`

L'incarico firmato: servizio, fee e collegamento al cantiere. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cliente_id` | uuid | sì | → `clienti_renovation` (restrict) |
| `offerta_id` | uuid | | → `offerte_renovation` (set null) |
| `cantiere_id` | uuid | | → `cantieri` (set null) |
| `servizio` | text | sì | `advisory`, `pacchetto_preventivi`, `project_management`, `programma_investitori` |
| `data_firma` | date | | |
| `budget_lavori` | numeric(14,2) | | ≥ 0 |
| `prezzo_vendita` | numeric(14,2) | | ≥ 0: per il programma investitori, il prezzo di vendita finale |
| `fee_calcolata` | numeric(14,2) | | ≥ 0 |
| `scomputo` | numeric(14,2) | sì, pred. 0 | ≥ 0: quanto si scala (advisory e pacchetto già pagati) |
| `fee_concordata` | numeric(14,2) | | ≥ 0 |
| `stato` | text | sì, pred. **`'attivo'`** | `bozza`, `attivo`, `concluso`, `annullato` |
| `contratto_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 4000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant standard. Interni (all). `incarichi_cliente` (select): stato diverso da `bozza`
e cliente visibile in `clienti_renovation` (a catena).

**Trigger.** Aggiornato. Registro.

### `incarichi_tranche`

Le tranche della fee di un incarico, da fatturare. Migrazione 0008 (chiave esterna su `fatture`
nella 0009).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `incarico_id` | uuid | sì | → `incarichi` (cascade) |
| `numero` | smallint | sì | 1–12 |
| `descrizione` | text | sì | len 1–200 |
| `percentuale` | numeric(7,6) | | 0–1: frazione della fee |
| `importo` | numeric(14,2) | sì | ≥ 0 |
| `scadenza` | date | | |
| `stato` | text | sì, pred. `'da_fatturare'` | `da_fatturare`, `fatturata`, `incassata` |
| `fattura_id` | uuid | | → `fatture` (set null), vincolo `incarichi_tranche_fattura_fk` |

Unico (incarico_id, numero).

**Permessi.** Grant standard. Interni (all). `incarichi_tranche_cliente` (select): tranche degli
incarichi che chi chiede vede (a catena).

**Trigger.** Registro.

### `computo_voci`

Il computo metrico del cantiere. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `codice` | text | | ≤ 40: codice del Prezzario regionale, se c'è |
| `categoria` | text | sì | len 1–80 |
| `descrizione` | text | sì | len 1–1000 |
| `unita_misura` | text | sì | len 1–12 |
| `quantita` | numeric(12,3) | sì | ≥ 0 |
| `prezzo_riferimento` | numeric(12,2) | | ≥ 0 |
| `importo` | numeric(14,2) | generata | `round(quantita * coalesce(prezzo_riferimento, 0), 2)` |
| `posizione` | smallint | sì, pred. 0 | |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `computo_voci_cantiere_idx` (cantiere_id, posizione).

**Permessi.** Grant standard. Interni (all). `computo_voci_collaboratori` (select): assegnato al
cantiere, qualsiasi ruolo. `computo_voci_cliente` (select): `cliente_cantiere(cantiere_id)`.

**Trigger.** Aggiornato. Registro.

### `preventivi`

I preventivi delle imprese per un cantiere, da confrontare. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `impresa_id` | uuid | sì | → `contatti` (restrict) |
| `numero` | text | | ≤ 40 |
| `data` | date | | |
| `importo` | numeric(14,2) | sì, pred. 0 | ≥ 0: totale lavori, IVA esclusa |
| `stato` | text | sì, pred. `'richiesto'` | `richiesto`, `ricevuto`, `scelto`, `scartato` |
| `visibile_cliente` | boolean | sì, pred. false | |
| `documento_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 2000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `preventivi_cantiere_idx` (cantiere_id).

**Permessi.** Grant standard. Interni (all). `preventivi_collaboratori` (select): tecnico e
direttore lavori assegnati vedono tutti; l'impresa assegnata solo i suoi
(`impresa_id = mio_contatto()`). `preventivi_cliente` (select): `visibile_cliente` e cliente del cantiere.

**Trigger.** Aggiornato. Registro.

### `preventivi_voci`

Le voci di un preventivo, collegate al computo per il confronto tra imprese. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `preventivo_id` | uuid | sì | → `preventivi` (cascade) |
| `computo_voce_id` | uuid | | → `computo_voci` (set null) |
| `descrizione` | text | sì | len 1–1000 |
| `unita_misura` | text | | ≤ 12 |
| `quantita` | numeric(12,3) | | ≥ 0 |
| `prezzo_unitario` | numeric(12,2) | | ≥ 0 |
| `importo` | numeric(14,2) | sì | ≥ 0 (non generata: la scrive il codice) |
| `posizione` | smallint | sì, pred. 0 | |

Indice `preventivi_voci_preventivo_idx` (preventivo_id).

**Permessi.** Grant standard. Interni (all). `preventivi_voci_collaboratori` (select): le voci dei
preventivi che chi chiede vede (a catena: vale anche per il cliente).

**Trigger.** Registro.

### `prezziario`

Prezzi unitari IVA esclusa, una riga per lavorazione e impresa. Non si sovrascrive: un prezzo
nuovo è una riga nuova e lo storico resta. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `lavorazione` | text | sì | len 1–300 |
| `categoria` | text | sì | len 1–80 |
| `unita_misura` | text | sì | len 1–12 |
| `prezzo_unitario` | numeric(12,2) | sì | ≥ 0 |
| `impresa_id` | uuid | | → `contatti` (set null): chi l'ha praticato; vuoto = Prezzario regionale |
| `fonte` | text | sì | `preventivo`, `fattura`, `prezzario_regionale`, `altro` |
| `codice_regionale` | text | | ≤ 40 |
| `data` | date | sì, pred. current_date | |
| `preventivo_id` | uuid | | → `preventivi` (set null) |
| `cantiere_id` | uuid | | → `cantieri` (set null) |
| `note` | text | | ≤ 500 |
| `testo_ricerca` | text | sì, pred. `''` | trigger, solo all'insert |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `prezziario_lavorazione_idx` (categoria, lavorazione, data desc).

**Permessi.** Grant: authenticated `select`, `insert`, `delete` (niente update; il delete serve per
gli errori di battitura). Interni (all).

**Trigger.** `prezziario_prepara` (before insert → `prepara_prezzo`, invoker: `testo_ricerca` da
lavorazione, categoria, codice regionale). Registro.

### `sal`

Gli stati di avanzamento lavori di un'impresa in un cantiere, con l'approvazione del direttore
lavori. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `impresa_id` | uuid | sì | → `contatti` (restrict) |
| `numero` | smallint | sì | 1–99 |
| `data` | date | sì, pred. current_date | |
| `periodo_dal` | date | | |
| `periodo_al` | date | | |
| `importo` | numeric(14,2) | sì | ≥ 0: lavori del SAL, IVA esclusa |
| `ritenuta` | numeric(14,2) | sì, pred. 0 | ≥ 0 e non oltre `importo`: ritenuta di garanzia |
| `stato` | text | sì, pred. `'bozza'` | `bozza`, `presentato`, `approvato`, `respinto`, `pagato` |
| `presentato_il` | timestamptz | | |
| `approvato_da` | uuid | | → `auth.users` (set null) |
| `approvato_il` | timestamptz | | c'è se e solo se lo stato è `approvato` o `pagato` |
| `nota_direttore` | text | | ≤ 2000 |
| `documento_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 2000 |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Unico (cantiere_id, impresa_id, numero). Indice `sal_cantiere_idx` (cantiere_id, data). Ciclo:
`bozza` → `presentato` (`presenta_sal`) → `approvato` o `respinto` (`approva_sal`); `respinto` →
`bozza` (`riapri_sal`); `pagato` lo segnano gli interni.

**Permessi.** Grant standard. Interni (all). `sal_collaboratori` (select): tecnico e direttore
lavori vedono tutti i SAL del cantiere, l'impresa solo i suoi. `sal_cliente` (select): stato
diverso da `bozza` e cliente del cantiere. I collaboratori scrivono solo con le funzioni.

**Trigger.** Aggiornato. Registro.

### `sal_voci`

Le voci lavorate di un SAL. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `sal_id` | uuid | sì | → `sal` (cascade) |
| `computo_voce_id` | uuid | | → `computo_voci` (set null) |
| `descrizione` | text | sì | len 1–1000 |
| `percentuale` | numeric(5,2) | | 0–100: avanzamento cumulato della voce a questo SAL |
| `importo` | numeric(14,2) | sì | ≥ 0 |
| `posizione` | smallint | sì, pred. 0 | |

Indice `sal_voci_sal_idx` (sal_id). `presenta_sal` riscrive tutte le voci a ogni salvataggio.

**Permessi.** Grant standard. Interni (all). `sal_voci_collaboratori` (select): voci dei SAL che chi
chiede vede (a catena: vale anche per il cliente).

**Trigger.** Registro.

### `varianti`

Le varianti al progetto di un cantiere, con costo e giorni in più o in meno. Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `impresa_id` | uuid | | → `contatti` (set null) |
| `numero` | smallint | sì | 1–99 |
| `data` | date | sì, pred. current_date | |
| `descrizione` | text | sì | len 1–2000 |
| `importo` | numeric(14,2) | sì | differenza sul budget lavori: positiva costa di più, negativa risparmia |
| `giorni` | smallint | sì, pred. 0 | |
| `stato` | text | sì, pred. `'proposta'` | `proposta`, `approvata`, `respinta` |
| `approvata_il` | date | | |
| `documento_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 2000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Unico (cantiere_id, numero).

**Permessi.** Grant standard. Interni (all). `varianti_collaboratori` (select): assegnati, qualsiasi
ruolo. `varianti_cliente` (select): cliente del cantiere (tutte, anche le proposte).

**Trigger.** Aggiornato. Registro.

### `pagamenti`

I pagamenti di un cantiere, per SAL o no: a imprese, direttore lavori, tecnici, fornitori.
Migrazione 0008.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `sal_id` | uuid | | → `sal` (set null) |
| `beneficiario_id` | uuid | sì | → `contatti` (restrict): chi riceve |
| `pagatore` | text | sì | `cliente`, `ragoni`: sul cantiere di un cliente deve essere `cliente`, su quello di una nostra operazione `ragoni` (trigger) |
| `descrizione` | text | sì | len 1–300 |
| `importo` | numeric(14,2) | sì | > 0 |
| `data_prevista` | date | | |
| `data_pagamento` | date | | c'è se e solo se `pagato` |
| `stato` | text | sì, pred. `'previsto'` | `previsto`, `pagato`, `annullato` |
| `movimento_id` | uuid | | → `movimenti` (set null): solo se `pagatore = 'ragoni'` |
| `documento_id` | uuid | | → `documenti` (set null) |
| `note` | text | | ≤ 1000 |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `pagamenti_cantiere_idx` (cantiere_id, data_prevista).

**Permessi.** Grant standard. Interni (all). `pagamenti_collaboratori` (select): tecnico e
direttore lavori tutti; l'impresa dove `beneficiario_id = mio_contatto()`. `pagamenti_cliente`
(select): stato diverso da `annullato` e cliente del cantiere.

**Trigger.** Aggiornato. `pagamenti_pagatore` (before insert/update → `controlla_pagatore`: 22023 se
il pagatore non corrisponde al cantiere). Registro.

### `diario`

Il diario di cantiere. Le foto sono `documenti` con `diario_id`. Migrazione 0008
(`visibile_investitori` nella 0036).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `cantiere_id` | uuid | sì | → `cantieri` (cascade) |
| `data` | date | sì, pred. current_date | |
| `testo` | text | sì | len 1–8000 |
| `meteo` | text | | ≤ 60 |
| `presenze` | text | | ≤ 500 |
| `visibile_cliente` | boolean | sì, pred. false | lo decidono gli interni |
| `autore_id` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `visibile_investitori` | boolean | sì, pred. false | 0036: lo decidono gli interni; giorno e testo delle ultime 20 voci dei cantieri di un'operazione li legge l'investitore da `area_operazioni()` («Dal cantiere»); foto e presenze no |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `diario_cantiere_idx` (cantiere_id, data desc).

**Permessi.** Grant standard. Interni (all). `diario_collaboratori` (select): assegnati, tutte le
voci. `diario_scrittura_collaboratori` (insert) e `diario_modifica_collaboratori` (update):
assegnato al cantiere, `autore_id = auth.uid()`, `visibile_cliente = false` e, dalla 0036,
`visibile_investitori = false`, prima e dopo (un collaboratore che prova riceve 42501; il server
ignora già il suo valore, `salvaVoceDiario`). Nessuna policy di delete per i collaboratori.
`diario_cliente` (select): `visibile_cliente` e cliente del cantiere. I nomi di chi ha scritto:
`persone_cantiere()` (migrazione 0020, sezione 9).

**Trigger.** Aggiornato. Registro.

## 4.10 Tabelle · Documenti e fatture

### `documenti`

La scheda di ogni file. Il file sta nel bucket privato `archivio` (sezione 8): il server legge la
scheda con l'identità di chi chiede e solo allora firma un link breve. Se le policy non mostrano
la scheda, il file non esiste per quell'utente. Migrazione 0005 (`sopralluogo_id` nella 0006,
`diario_id` nella 0008).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `titolo` | text | sì | len 1–200 |
| `tipo` | text | sì | `contratto`, `preliminare`, `rogito`, `perizia`, `avviso_vendita`, `visura`, `planimetria`, `ape`, `titolo_edilizio`, `condominio`, `preventivo`, `computo`, `sal`, `variante`, `fattura`, `ricevuta`, `foto`, `identita`, `estratto_conto`, `rendiconto`, `corrispondenza`, `altro` |
| `percorso` | text | sì, unico | len 3–400: il percorso nel bucket `archivio` |
| `nome_file` | text | sì | len 1–200 |
| `mime` | text | sì | `application/pdf`, `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `application/xml`, `text/xml`, `text/csv`, `text/plain` |
| `dimensione` | bigint | sì | > 0 e ≤ 52428800 byte (50 MB) |
| `impronta` | text | sì | `^[0-9a-f]{64}$`: SHA-256 del file |
| `data_documento` | date | | |
| `bene_id` | uuid | | → `beni` (set null) |
| `operazione_id` | uuid | | → `operazioni` (set null) |
| `cantiere_id` | uuid | | → `cantieri` (set null) |
| `contatto_id` | uuid | | → `contatti` (set null) |
| `visibile_cliente` | boolean | sì, pred. false | |
| `visibile_investitori` | boolean | sì, pred. false | |
| `visibile_collaboratori` | boolean | sì, pred. **true** | |
| `caricato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `testo_ricerca` | text | sì, pred. `''` | trigger |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |
| `sopralluogo_id` | uuid | | → `sopralluoghi` (set null) |
| `diario_id` | uuid | | → `diario` (set null) |

I riferimenti sono tutti facoltativi e senza check: un documento può stare su più cose o su
nessuna. Indici `documenti_bene_idx`, `documenti_operazione_idx`, `documenti_cantiere_idx`,
`documenti_contatto_idx`, `documenti_sopralluogo_idx`, `documenti_diario_idx`.

**Permessi.** Grant standard. `documenti_interni` (all). `documenti_lettura_cantiere` (select):
documenti con `cantiere_id`; il collaboratore assegnato se `visibile_collaboratori`, il cliente del
cantiere se `visibile_cliente`. `documenti_investitore` (select; 0007, riscritta nella 0036):
`visibile_investitori` e `tipo` diverso da `identita`, e poi una delle due: `operazione_id` di
un'operazione dove l'investitore ha una posizione non in bozza (`mia_operazione`) e `contatto_id`
vuoto o suo (`mio_contatto()`); oppure nessuna operazione, `contatto_id` suo ed `e_investitore()`.
Così il contratto di un investitore non lo vede un altro della stessa operazione.
`documenti_caricamento_collaboratori` (insert): solo `cantiere_id` (bene,
operazione e contatto vuoti), collaboratore assegnato al cantiere, `caricato_da = auth.uid()`,
`visibile_collaboratori = true`, `visibile_cliente = false`, `visibile_investitori = false`.

Le foto del sopralluogo sono documenti `tipo = 'foto'` con `bene_id` e `sopralluogo_id`, senza
cantiere, operazione o contatto e con le tre visibilità a false: le vedono solo gli interni (D-053).
Con il caricamento diretto (link firmato, `preparaCaricamento` e `confermaCaricamento` in
`src/server/documenti.ts`) la scheda la scrive solo la conferma, che si può ripetere; i file mandati
e mai confermati li toglie la pulizia notturna (`file_mai_confermati`, 6.4).

Regola del caricamento per gli investitori (nel server, non nel database; D-057): un documento di
un'operazione di tipo `contratto`, `ricevuta` o `estratto_conto` con `visibile_investitori` va legato
a una persona (`contatto_id`) con una posizione nell'operazione, anche in bozza, se l'operazione ne
ha almeno una; una persona scelta senza posizione è rifiutata. La controlla `erroreInvestitore`
(`src/app/(interno)/_parti/documenti/valori.ts`) in `caricaDocumentoAzione` e
`preparaCaricamentoAzione`, prima della scheda e prima del link firmato. Le schede scritte prima non
cambiano. Le foto dell'area sono documenti `tipo = 'foto'` di un'operazione con
`visibile_investitori` (immagini): la fase (prima, durante, dopo) la calcola l'area dalla data della
foto (`data_documento`, o il giorno del caricamento) rispetto alle date dei lavori.

**Trigger.** `documenti_prepara` (before insert/update → `prepara_documento`: `testo_ricerca` da
titolo, nome del file, tipo). Aggiornato. Registro.

### `fatture`

Fatture attive (emesse da noi) e passive (ricevute). La XML FatturaPA la genera e la valida il
server. Migrazione 0009.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `direzione` | text | sì | `attiva`, `passiva` |
| `societa` | text | sì, pred. `'group'` | `group`, `renovation`: quale nostra società emette o riceve (i dati sono nel parametro `societa`) |
| `tipo_documento` | text | sì, pred. `'TD01'` | `^TD[0-9]{2}$` (TD01 fattura, TD04 nota di credito, TD06 parcella…) |
| `numero` | text | sì | len 1–20 |
| `data` | date | sì | |
| `controparte_id` | uuid | sì | → `contatti` (restrict): cliente o fornitore |
| `operazione_id` | uuid | | → `operazioni` (set null) |
| `cantiere_id` | uuid | | → `cantieri` (set null) |
| `incarico_id` | uuid | | → `incarichi` (set null) |
| `descrizione` | text | | ≤ 1000 |
| `imponibile` | numeric(14,2) | sì, pred. 0 | nessun check di segno |
| `iva` | numeric(14,2) | sì, pred. 0 | |
| `ritenuta` | numeric(14,2) | sì, pred. 0 | ≥ 0: ritenuta d'acconto |
| `totale` | numeric(14,2) | generata | `imponibile + iva` |
| `scadenza` | date | | |
| `stato` | text | sì, pred. `'bozza'` | `bozza`, `emessa`, `inviata`, `consegnata`, `scartata`, `ricevuta`, `pagata`, `annullata`; per le passive solo `bozza`, `ricevuta`, `pagata`, `annullata` |
| `pagata_il` | date | | c'è se e solo se `pagata` |
| `sdi_identificativo` | text | | ≤ 60: invio allo SDI (attive) |
| `sdi_stato` | text | | ≤ 40: ultimo stato comunicato dal provider |
| `sdi_aggiornato_il` | timestamptz | | |
| `xml_documento_id` | uuid | | → `documenti` (set null) |
| `pdf_documento_id` | uuid | | → `documenti` (set null) |
| `movimento_id` | uuid | | → `movimenti` (set null) |
| `note` | text | | ≤ 2000 |
| `testo_ricerca` | text | sì, pred. `''` | trigger |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indici: `fatture_attive_numero_idx` unico (societa, anno di `data`, numero) dove
`direzione = 'attiva'`; `fatture_passive_numero_idx` unico (controparte_id, anno di `data`, numero)
dove `direzione = 'passiva'`;
`fatture_scadenza_idx` (scadenza) dove lo stato non è `pagata` né `annullata`;
`fatture_controparte_idx` (controparte_id). Il prefisso dei numeri per società sta nel parametro
`societa` (`prefissoNumero`).

**Permessi.** Grant standard. Interni (all). `fatture_cliente` (select): `e_cliente()`, direzione
`attiva`, stato non `bozza` né `annullata`, `controparte_id = mio_contatto()`.

**Trigger.** `fatture_prepara` (before insert/update → `prepara_fattura`, definer: `testo_ricerca`
da «fattura», numero, descrizione e nome della controparte). Aggiornato. Registro.

### `fatture_righe`

Le righe di una fattura. Migrazione 0009.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `fattura_id` | uuid | sì | → `fatture` (cascade) |
| `numero_linea` | smallint | sì | 1–9999 |
| `descrizione` | text | sì | len 1–1000 |
| `quantita` | numeric(12,3) | sì, pred. 1 | > 0 |
| `unita_misura` | text | | ≤ 10 |
| `prezzo_unitario` | numeric(14,2) | sì | nessun check di segno |
| `aliquota_iva` | numeric(5,2) | sì | 0–100, in percento (22, 10, 4, 0) |
| `natura` | text | | `^N[1-7](\.[0-9])?$`; c'è se e solo se l'aliquota è 0 |
| `importo` | numeric(14,2) | generata | `round(quantita * prezzo_unitario, 2)` |

Unico (fattura_id, numero_linea). Totali e IVA della testata non si calcolano dalle righe: li
scrive il codice.

**Permessi.** Grant standard. Interni (all). `fatture_righe_cliente` (select): righe delle fatture
che chi chiede vede (a catena).

**Trigger.** Registro.

### `scadenze`

Scadenze scritte a mano; le altre date arrivano da sole nello `scadenzario`. Migrazione 0009.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `titolo` | text | sì | len 1–200 |
| `data` | date | sì | |
| `tipo` | text | sì, pred. `'altro'` | `pagamento`, `incasso`, `fiscale`, `documento`, `appuntamento`, `altro` |
| `importo` | numeric(14,2) | | ≥ 0 |
| `bene_id` | uuid | | → `beni` (cascade) |
| `operazione_id` | uuid | | → `operazioni` (cascade) |
| `cantiere_id` | uuid | | → `cantieri` (cascade) |
| `stato` | text | sì, pred. `'aperta'` | `aperta`, `fatta`, `annullata` |
| `note` | text | | ≤ 1000 |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `scadenze_data_idx` (data) dove `stato = 'aperta'`.

**Permessi.** Grant standard. Interni (all).

**Trigger.** Aggiornato. Registro.

### `importazioni`

Ogni prova e ogni importazione da Google Sheets o Excel, con l'esito. Lo storico non si riscrive.
Migrazione 0009.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `preset` | text | sì | `pipeline`, `lotti`, `censimento`, `esiti`, `movimenti`, `rubrica`, `clienti_renovation`, `prezziario`, `estratto_conto`, `libero` |
| `nome_file` | text | sì | len 1–200 |
| `mappatura` | jsonb | sì | oggetto {colonna del foglio: campo del gestionale} |
| `prova` | boolean | sì | true = solo prova, niente scritto |
| `righe_lette` | integer | sì, pred. 0 | |
| `righe_importate` | integer | sì, pred. 0 | |
| `doppioni` | integer | sì, pred. 0 | |
| `scartate` | integer | sì, pred. 0 | |
| `errori` | jsonb | sì, pred. `'[]'` | array, ≤ 50000 byte: i primi errori riga per riga, mai i dati delle righe |
| `creato_da` | uuid | pred. `auth.uid()` | → `auth.users` (set null) |
| `creato_il` | timestamptz | sì, pred. now() | |

**Permessi.** Grant: authenticated `select`, `insert`. `importazioni_interni` (all): `e_interno()`;
all'insert anche `creato_da = auth.uid()`.

**Trigger.** Registro.

## 4.11 Tabelle · Sito pubblico

### `richieste`

Le richieste dai moduli del sito: richiamata, contatto, proposta di vendita. Le scrive il server
del sito (`src/pages/api/richiesta.ts`) con la chiave segreta; nel gestionale si lavorano.
Migrazione 0001.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `tipo` | text | sì | `richiamata`, `contatto`, `vendita` |
| `stato` | text | sì, pred. `'nuova'` | `nuova`, `contattata`, `in_corso`, `chiusa`, `spam` |
| `nome` | text | sì | len 1–120; personale |
| `telefono` | text | | ≤ 30; personale |
| `email` | text | | ≤ 254 (non forzata in minuscolo); personale |
| `messaggio` | text | | ≤ 4000; personale |
| `interesse` | text | | ≤ 40: servizio o argomento (casa, ristrutturazioni, aste…) |
| `immobile_slug` | text | | ≤ 120: la scheda immobile del sito da cui parte (file in `src/content/immobili`) |
| `indirizzo` | text | | ≤ 200: solo proposte di vendita; personale |
| `stato_immobile` | text | | `da_ristrutturare`, `abitabile`, `ristrutturato`, `altro` |
| `mq` | numeric(8,2) | | > 0 |
| `lingua` | text | sì, pred. `'it'` | `it`, `en` |
| `pagina` | text | | ≤ 300: pagina del sito del modulo |
| `informativa_versione` | text | | ≤ 60 |
| `ip_impronta` | text | | ≤ 64: impronta non reversibile dell'IP, per il limite di invii; personale |
| `user_agent` | text | | ≤ 300; personale |
| `sospetta` | boolean | sì, pred. false | true = inviata meno di un secondo e mezzo dopo la comparsa del modulo |
| `note` | text | | senza limite; personale |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Vincolo `richieste_recapito`: telefono o email. Indici `richieste_creato_idx` (creato_il desc),
`richieste_stato_idx` (stato, creato_il desc), `richieste_impronta_idx` (ip_impronta, creato_il
desc).

**Permessi.** Grant: authenticated `select`, `update (stato, note)`; niente insert né delete (anon
niente). `richieste_lettura_admin` (select) e `richieste_modifica_admin` (update), della 0001,
con `e_admin()`; `richieste_lettura_interni` (select) e `richieste_modifica_interni` (update), della
0004, con `e_interno()`. Cancellano solo
`cancella_dati_sito()` e `applica_conservazione()` (le chiuse e lo spam dopo `richiesteMesi`, 24 se
il parametro manca, dall'ultimo aggiornamento).

**Trigger.** Aggiornato. Registro (personali: `nome`, `telefono`, `email`, `messaggio`,
`indirizzo`, `note`, `ip_impronta`, `user_agent`).

### `iscritti`

Chi vuole sapere per primo quando un immobile arriva sul mercato. Consenso esplicito, revocabile.
Migrazione 0001 (`stato` e `note` nella 0009).

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `email` | text | sì, unica | minuscola, len 3–254: una persona, una riga; personale |
| `cerco` | text | sì, pred. `'entrambi'` | `entrambi`, `vendita`, `affitto` |
| `lingua` | text | sì, pred. `'it'` | `it`, `en` |
| `consenso_il` | timestamptz | sì, pred. now() | |
| `informativa_versione` | text | | ≤ 60 |
| `disiscritto_il` | timestamptz | | revoca del consenso |
| `ip_impronta` | text | | ≤ 64; personale |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |
| `stato` | text | sì, pred. `'nuovo'` | `nuovo`, `contattato`, `cliente`, `archiviato` |
| `note` | text | | ≤ 4000; personale |

Indice `iscritti_impronta_idx` (ip_impronta, aggiornato_il desc).

**Permessi.** Grant: authenticated `select`, `update (disiscritto_il, stato, note)`. Policy
`iscritti_lettura_admin` (select) e `iscritti_modifica_admin` (update) con `e_admin()`;
`iscritti_lettura_interni` (select) e `iscritti_modifica_interni` (update) con `e_interno()`. `applica_conservazione()` cancella i disiscritti dopo
`iscrittiDisiscrittiMesi` (1 se il parametro manca); `cancella_dati_sito()` per email.

**Trigger.** Aggiornato. Registro (personali: `email`, `ip_impronta`, `note`; ricreato nella 0009).

### `immobili`

Gli annunci del sito (vendita e affitto). Oggi il sito li legge ancora dai file di `src/content`:
la tabella ha gli stessi campi e serve quando gli annunci si gestiranno dal gestionale.
`unita.immobile_sito_id` vi punta. Migrazione 0002.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `slug` | text | sì, unico | `^[a-z0-9-]{1,120}$`: l'indirizzo `/immobili/<slug>` |
| `pubblicato` | boolean | sì, pred. false | |
| `titolo` | text | sì | len 1–200 |
| `titolo_en` | text | | ≤ 200 |
| `contratto` | text | sì | `vendita`, `affitto` |
| `stato` | text | sì, pred. `'disponibile'` | `disponibile`, `in_trattativa`, `venduto`, `affittato` |
| `citta` | text | sì | len 1–80 |
| `zona` | text | | ≤ 80 |
| `indirizzo` | text | | ≤ 200 |
| `tipo` | text | sì | `appartamento`, `casa`, `villa`, `locale_commerciale`, `ufficio`, `terreno`, `box` |
| `mq` | numeric(8,2) | sì | > 0 |
| `locali` | smallint | | > 0 |
| `bagni` | smallint | | > 0 |
| `piano` | text | | ≤ 40 |
| `classe_energetica` | text | | ≤ 10 |
| `prezzo` | numeric(12,2) | | > 0; per l'affitto il canone mensile; vuoto = «Prezzo su richiesta» |
| `sintesi` | text | sì | len 1–400 |
| `sintesi_en` | text | | ≤ 400 |
| `testo` | text | | |
| `testo_en` | text | | |
| `pubblicato_il` | date | sì, pred. current_date | |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `immobili_elenco_idx` (pubblicato, pubblicato_il desc).

**Permessi.** Grant: anon `select`; authenticated `select`, `insert`, `update`, `delete`.
`immobili_lettura_pubblica` (select, anon e authenticated): `pubblicato`. `immobili_admin` (all,
`e_admin()`). `immobili_interni` (all, `e_interno()`).

**Trigger.** Aggiornato. Registro.

### `immobili_foto`

Le foto di un annuncio, nel bucket pubblico `foto`. Migrazione 0002.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `immobile_id` | uuid | sì | → `immobili` (cascade) |
| `percorso` | text | sì | len 1–300: il file nel bucket `foto` |
| `alt` | text | sì, pred. `''` | ≤ 200 |
| `alt_en` | text | | ≤ 200 |
| `posizione` | smallint | sì, pred. 0 | |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `immobili_foto_immobile_idx` (immobile_id, posizione).

**Permessi.** Grant: anon `select`; authenticated `select`, `insert`, `update`, `delete`. `immobili_foto_lettura_pubblica` (select, anon e authenticated):
l'immobile è pubblicato. `immobili_foto_admin` (all, `e_admin()`). `immobili_foto_interni` (all,
`e_interno()`).

**Trigger.** Nessuno (niente registro).

### `progetti`

I lavori fatti, mostrati sul sito. Migrazione 0002.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `slug` | text | sì, unico | `^[a-z0-9-]{1,120}$` |
| `pubblicato` | boolean | sì, pred. false | |
| `titolo` | text | sì | len 1–200 |
| `titolo_en` | text | | ≤ 200 |
| `citta` | text | sì | len 1–80 |
| `intervento` | text | sì | `frazionamento`, `cambio_destinazione_uso`, `ristrutturazione_completa`, `ristrutturazione_parziale` |
| `mq` | numeric(8,2) | sì | > 0 |
| `durata_mesi` | numeric(4,1) | sì | > 0 |
| `anno` | smallint | sì | 2000–2100 |
| `unita_prima` | smallint | | > 0: solo frazionamenti |
| `unita_dopo` | smallint | | > 0 |
| `sintesi` | text | sì | len 1–400 |
| `sintesi_en` | text | | ≤ 400 |
| `testo` | text | | |
| `testo_en` | text | | |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Indice `progetti_elenco_idx` (pubblicato, anno desc).

**Permessi.** Grant: anon `select`; authenticated `select`, `insert`, `update`, `delete`. `progetti_lettura_pubblica` (select, anon e authenticated):
`pubblicato`. `progetti_admin` (all, `e_admin()`). `progetti_interni` (all, `e_interno()`).

**Trigger.** Aggiornato. Registro.

### `progetti_foto`

Le foto di un progetto (prima, dopo, galleria), nel bucket `foto`. Migrazione 0002.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `progetto_id` | uuid | sì | → `progetti` (cascade) |
| `percorso` | text | sì | len 1–300: il file nel bucket `foto` |
| `momento` | text | sì, pred. `'galleria'` | `prima`, `dopo`, `galleria` |
| `alt` | text | sì, pred. `''` | ≤ 200 |
| `alt_en` | text | | ≤ 200 |
| `posizione` | smallint | sì, pred. 0 | |
| `creato_il` | timestamptz | sì, pred. now() | |

Indice `progetti_foto_progetto_idx` (progetto_id, posizione).

**Permessi.** Grant: anon `select`; authenticated `select`, `insert`, `update`, `delete`. `progetti_foto_lettura_pubblica` (select, anon e
authenticated): il progetto è pubblicato. `progetti_foto_admin` (all, `e_admin()`). `progetti_foto_interni` (all, `e_interno()`).

**Trigger.** Nessuno (niente registro).

## 4.12 Tabelle · Eventi e avvisi

Nelle migrazioni 0001–0012 nessuna tabella propria; la 0036 aggiunge `avvisi`, qui sotto:

- gli **eventi** (accessi, uscite, MFA, inviti, token, esportazioni, cancellazioni, file
  scaricati, importazioni; dalla 0031 anche chiavi ricifrate, codici sbagliati, token MCP
  rifiutati e permessi negati) sono righe di `registro` con `tabella = 'eventi'`,
  `azione = 'evento'`, `evento` = il nome e i dettagli in `dopo`; si scrivono con
  `registra_evento()`, solo dal server (elenco in 6.2);
- gli **avvisi di date** (scadenze, aste, visite, flussi, pagamenti, prossime mosse) vengono dalla
  vista `scadenzario`;
- l'avviso **«parametri di esempio»** vale finché è in vigore una riga di `parametri` con
  `esempio = true`;
- gli **avvisi dell'investitore** (lavori, unità venduta, pagamento) sono righe di `avvisi` (0036).

### `avvisi`

Le novità sulle operazioni di un investitore, per «Avvisi» nella sua area: avanzamento dei lavori,
unità venduta, pagamento fatto. Le scrivono solo i trigger su `flussi`, `unita` e `attivita` (6.6),
mai a mano. Nella riga ci sono il fatto e i numeri; la frase la compone l'area nella lingua di chi
legge. Migrazione 0036.

| colonna | tipo | obbl. / pred. | note |
|---|---|---|---|
| `id` | uuid | pk | |
| `contatto_id` | uuid | sì | → `contatti` (cascade): l'investitore avvisato |
| `operazione_id` | uuid | sì | → `operazioni` (cascade) |
| `tipo` | text | sì | `lavori`, `venduta`, `pagamento` |
| `data` | date | sì, pred. current_date | il giorno del fatto: pagamento registrato, rogito, aggiornamento dei lavori |
| `dettagli` | jsonb | sì, pred. `'{}'` | oggetto, ≤ 2000 byte: `pagamento` {`movimento`, `importo`}; `venduta` {`unita`, `mq`, `prezzo`}; `lavori` {`realizzato`, `previsto`}. Mai nomi di persone né note interne |
| `flusso_id` | uuid | | → `flussi` (cascade); c'è solo per `pagamento` |
| `unita_id` | uuid | | → `unita` (cascade); c'è solo per `venduta` |
| `letto_il` | timestamptz | | null = da leggere |
| `creato_il` | timestamptz | sì, pred. now() | |
| `aggiornato_il` | timestamptz | sì, pred. now() | |

Check `(tipo = 'pagamento') = (flusso_id is not null)` e `(tipo = 'venduta') = (unita_id is not
null)`. Indici: `avvisi_flusso_idx` unico parziale su `flusso_id` (un avviso per pagamento),
`avvisi_unita_idx` unico parziale su (`contatto_id`, `unita_id`) (un avviso per persona e unità),
`avvisi_contatto_idx` (`contatto_id`, `data desc`), `avvisi_operazione_idx`.

**Permessi.** `revoke all … from anon, authenticated`, poi ad `authenticated` solo `select` e
`update (letto_il)`: nessuno inserisce o cancella. `avvisi_interni` (select): `e_interno()`.
`avvisi_investitore` (select) e `avvisi_letti` (update, `using` e `with check` uguali):
`e_investitore()` e `contatto_id = mio_contatto()`. Il cliente non legge la tabella.

**Quando nasce un avviso.** L'avviso nasce per il contatto: lo legge chi entra come investitore
con quella scheda in rubrica.

- `pagamento`: un flusso `rimborso_capitale`, `interessi` o `distribuzione_utile` con data e
  importo effettivi, di una posizione non in bozza. Se il pagamento perde data o importo, o cambia
  tipo, l'avviso sparisce; se cambiano data o importo, si aggiorna e torna da leggere. I versamenti
  non avvisano.
- `venduta`: un'unità passa a `venduta`. Un avviso a ogni contatto con una posizione `attiva`
  nell'operazione, con la data del rogito (o di oggi) e il prezzo di vendita. Se l'unità torna
  indietro, gli avvisi spariscono.
- `lavori`: cambia la percentuale fatta (`avanzamento_lavori`, 6.5) dopo una modifica alle attività
  dell'operazione o dei suoi cantieri. Un avviso a ogni contatto con una posizione `attiva`. Più
  cambi nello stesso giorno restano un avviso solo, che torna da leggere; nessun avviso finché i
  lavori sono a zero, né se la percentuale non cambia.

**Trigger.** Aggiornato. Registro.

## 5. Viste

Due viste, tutte e due della migrazione 0010, create `with (security_invoker = true)`: girano con
i permessi di chi chiede, quindi ognuno vede solo le righe delle tabelle (di origine e unite) che
le policy gli mostrano. `ricerca_globale` è stata ridefinita dalla 0041 e dalla 0047, con le stesse
colonne: qui sotto è descritta com'è dopo la 0047. Grant: `revoke all … from anon, authenticated`, poi `select` ad
authenticated; `anon` niente. La prova dei permessi controlla che ogni vista di `public` sia
`security_invoker`.

### `ricerca_globale`

La ricerca globale: una riga per ogni bene, operazione, cantiere, persona, documento, fattura e,
dalla 0041, offerta e incarico di Renovation. La usa `src/server/ricerca.ts`: ogni parola
normalizzata diventa una condizione `testo_ricerca like …` (tutte in «e»); se l'utente scrive un
codice, cerca anche `codice = X or codice like 'X/%'` (i cantieri `/2`).

| colonna | tipo | note |
|---|---|---|
| `tipo` | text | `bene`, `operazione`, `cantiere`, `contatto`, `documento`, `fattura`, `offerta`, `incarico` |
| `id` | uuid | l'id nella tabella di origine |
| `codice` | text | vedi sotto |
| `titolo` | text | vedi sotto |
| `dettaglio` | text | vedi sotto |
| `testo_ricerca` | text | la colonna `testo_ricerca` della tabella di origine; per offerte e incarichi lo costruisce la vista con `normalizza()` |
| `aggiornato_il` | timestamptz | |

| `tipo` | da | `codice` | `titolo` | `dettaglio` |
|---|---|---|---|---|
| `bene` | `beni` | codice | nome | il canale in parole («Mercato libero») |
| `operazione` | `operazioni` | codice | nome | lo stato in parole («In lavori») |
| `cantiere` | `cantieri` | codice | nome | lo stato in parole («In corso») |
| `contatto` | `contatti`, solo se `anonimizzato_il` è null | null | nome | le categorie con il loro nome, nell'ordine della rubrica, separate da virgola («Agente immobiliare, Impresa»); null se non ne ha |
| `documento` | `documenti` | null | titolo | il tipo in parole («Avviso di vendita») |
| `fattura` | `fatture`, con la controparte da `contatti` | numero | «Fattura <numero> · <controparte>» (senza controparte solo «Fattura <numero>») | «Emessa il <GG/MM/AAAA>» o «Ricevuta il <GG/MM/AAAA>» |
| `offerta` | `offerte_renovation`, con il cliente | numero | «Offerta <numero> · <cliente>» | lo stato in parole e la data, separati da « · » |
| `incarico` | `incarichi`, con cliente, offerta e cantiere | null | «Incarico di <servizio> · <cliente>» | lo stato in parole e, se ci sono, «firmato il <GG/MM/AAAA>» e il codice del cantiere, separati da « · » |

Le parole del dettaglio (0047, D-074) sono le stesse che il gestionale usa nelle sue pagine
(`NOMI_CANALI`, `NOMI_STATI_OPERAZIONE`, `NOMI_STATI_CANTIERE`, `NOMI_CATEGORIE`,
`NOMI_TIPI_DOCUMENTO`): la vista le ripete, e `test/db/ricerca.test.ts` le confronta valore per
valore. Chi aggiunge un valore a uno di quegli elenchi ridefinisce la vista in una migrazione nuova,
partendo dalla 0047; un valore che la vista non conosce esce com'è salvato.

### `scadenzario`

Tutte le date che contano, da ogni modulo, in un solo elenco (senza ordine: lo ordina chi
interroga).

| colonna | tipo | note |
|---|---|---|
| `data` | date | il giorno |
| `ora` | timestamptz | solo per termini d'asta, gare e visite fissate; altrimenti null |
| `tipo` | text | `pagamento`, `incasso`, `fiscale`, `documento`, `appuntamento`, `altro` (dalle scadenze), `asta_termine`, `asta_gara`, `visita`, `prossima_mossa`, `attivita` |
| `titolo` | text | testo pronto da mostrare |
| `importo` | numeric | se c'è |
| `codice` | text | codice di bene, operazione o cantiere, se c'è |
| `riferimento` | text | `operazione`, `cantiere`, `bene`, `scadenza`, `fattura`, `incarico`, `cliente` |
| `riferimento_id` | uuid | l'id della cosa a cui portare l'utente |
| `fonte` | text | la tabella di origine: `scadenze`, `fatture`, `flussi`, `lotti`, `annunci`, `attivita`, `pagamenti`, `incarichi_tranche`, `clienti_renovation` |
| `fonte_id` | uuid | l'id della riga di origine |

| fonte | righe | `data` (`ora`) | `tipo` | `titolo` | `importo` | `riferimento` |
|---|---|---|---|---|---|---|
| `scadenze` | `stato = 'aperta'` | data | il tipo della scadenza | titolo | importo | `operazione`, `cantiere` o `bene` (il primo pieno, in quest'ordine), altrimenti `scadenza` con l'id della scadenza; `codice` del riferimento |
| `fatture` (+ `contatti`) | `scadenza` piena, stato non `bozza`, `pagata`, `annullata` | scadenza | `incasso` (attive), `pagamento` (passive) | «Fattura N · controparte» | imponibile + iva − ritenuta | `fattura` |
| `flussi` (+ `posizioni`, `contatti`, `operazioni`) | `data_effettiva` vuota | data_prevista | `incasso` per `versamento`, `pagamento` per tutti gli altri tipi (anche `compenso_gestione`) | «Versamento di…», «Rimborso del capitale a…», «Interessi a…», «Distribuzione dell'utile a…», «Compenso di gestione da…» + nome | importo previsto | `operazione` |
| `lotti` (+ `beni`) | termine pieno, `censimento = 'promosso'`, stato non `aggiudicato`, `non_aggiudicato`, `abbandonato` | termine_offerte (sì) | `asta_termine` | «Termine offerte · bene» | offerta minima | `bene` |
| `lotti` | `data_asta` piena, stesse condizioni | data_asta (sì) | `asta_gara` | «Asta · bene» | offerta minima | `bene` |
| `lotti` | `visita` piena e `stato = 'visita_fissata'` | visita (sì) | `visita` | «Visita · bene» | | `bene` |
| `lotti` | `visita_entro` pieno, `visita` vuota, `promosso`, stato `da_studiare` o `visita_da_chiedere` | visita_entro | `visita` | «Chiedere la visita entro oggi · bene» | | `bene` |
| `annunci` | `quando` pieno, stato non `archiviato` | quando | `prossima_mossa` | prossima mossa (o «Prossima mossa») · bene | | `bene` |
| `lotti` | `quando` pieno, censimento `promosso` o `watchlist`, stato non concluso | quando | `prossima_mossa` | prossima mossa · bene | | `bene` |
| `attivita` | `fine` piena, stato non `fatta` | fine | `attivita` | titolo · nome di operazione o cantiere | | `operazione` o `cantiere` |
| `pagamenti` (+ `cantieri`) | `data_prevista` piena, `stato = 'previsto'` | data_prevista | `pagamento` | descrizione · cantiere | importo | `cantiere` |
| `incarichi_tranche` (+ `incarichi`, `clienti_renovation`, `contatti`) | `scadenza` piena, `stato = 'da_fatturare'` | scadenza | `incasso` | «Tranche N · cliente» | importo | `incarico` |
| `clienti_renovation` (+ `contatti`) | `quando` pieno, stato non `concluso` né `perso` | quando | `prossima_mossa` | prossimo passo (o «Prossimo passo») · nome | | `cliente` |

Per i ruoli esterni contano anche le tabelle unite: l'investitore, per esempio, non vede qui i suoi
flussi (non legge `operazioni` né `contatti`) e li legge da `flussi`.

## 6. Funzioni e trigger del database

Tutte in `public`, tutte con `set search_path = ''` (nel corpo i nomi sono sempre `public.…`).
«Definer» = `security definer`: gira con i permessi del proprietario e salta la RLS, quindi
controlla da sé chi chiama. «Invoker» = gira con i permessi di chi chiama. «Esegue» = chi ha il
permesso `execute`: «tutti» = `public` (quindi anche `anon`); `service_role` lo ha sempre per i
privilegi predefiniti di Supabase (2.4). Dalla 0031 le funzioni definer che decidono con
`ruolo_attivo()` o `e_admin()` non aprono nulla senza il claim `canale`, e dalla 0048 nemmeno a chi
ha un'app di autenticazione ed è entrato con la sola password; la prova «funzioni
eseguibili da authenticated» di `test/db/permessi.test.ts` (catalogo `FUNZIONI`) chiama ognuna con
e senza canale, e con la sola password a chi ha l'app attiva (le pure e quelle dei trigger le
controlla a parte: invoker e immutabili, o solo trigger), e fallisce se una funzione eseguibile da
`authenticated` non ha la sua riga.

### 6.1 Ruoli e visibilità

| funzione | dà | tipo | esegue | cosa fa |
|---|---|---|---|---|
| `canale_valido()` | boolean | invoker, stable | authenticated, service_role | 2.1 (0031): legge solo il claim `canale` |
| `ruolo_attivo()` | text | definer, stable | authenticated | 2.1 (0004; riscritta nella 0031 con il canale e nella 0048 con la seconda verifica). Chi la ridefinisce parte dalla 0048 |
| `e_admin()` | boolean | definer, stable | authenticated | 2.1 (0001; riscritta nella 0004 con `aal2` e profilo attivo, e nella 0031 con il canale) |
| `e_interno()` | boolean | definer, stable | authenticated | 2.1 |
| `e_collaboratore()` | boolean | definer, stable | authenticated | 2.1 |
| `e_investitore()` | boolean | definer, stable | authenticated | 2.1 |
| `e_cliente()` | boolean | definer, stable | authenticated | 2.1 |
| `mio_contatto()` | uuid | definer, stable | authenticated | 2.1 |
| `vede_cantiere(p_cantiere uuid)` | boolean | definer, stable | authenticated | 2.1 (0005) |
| `assegnato_cantiere(p_cantiere uuid, p_ruolo text default null)` | boolean | definer, stable | authenticated | 2.1; `p_ruolo` `tecnico`, `direttore_lavori` o `impresa` |
| `cliente_cantiere(p_cantiere uuid)` | boolean | definer, stable | authenticated | 2.1 |
| `vede_contatto(p_contatto uuid)` | boolean | definer, stable | authenticated | 2.1 |
| `mia_posizione(p_posizione uuid)` | boolean | definer, stable | authenticated | 2.1 (0007) |
| `mia_operazione(p_operazione uuid)` | boolean | definer, stable | authenticated | 2.1 (0007) |

### 6.2 Registro ed eventi

| funzione | dà | tipo | esegue | cosa fa |
|---|---|---|---|---|
| `registra_modifica()` | trigger | definer | solo `service_role` (funzione trigger: non si chiama da sola) | scrive in `registro` ogni insert, update, delete della riga (dettagli sotto) |
| `scrivi_registro(p_tabella text, p_riga_id text, p_azione text, p_evento text, p_prima jsonb, p_dopo jsonb)` | void | definer | solo `service_role` (`revoke` a public, anon, authenticated) | legge canale e utente dal token, prende un lucchetto (`pg_advisory_xact_lock(724070401)`) perché la catena non si biforchi, calcola l'impronta e inserisce la riga |
| `contenuto_registro(p_precedente text, p_quando timestamptz, p_utente uuid, p_ruolo text, p_canale text, p_tabella text, p_riga_id text, p_azione text, p_evento text, p_prima jsonb, p_dopo jsonb)` | text | invoker, immutable | tutti | il testo su cui si calcola l'impronta (dettagli sotto) |
| `registra_evento(p_evento text, p_dettagli jsonb default null)` | void | definer | authenticated e service_role (dentro: `canale_valido()` o claim `role = 'service_role'`, se no 42501) | per primo controlla chi chiama: solo il server del gestionale (claim `canale`) o il ruolo di servizio, se no 42501, prima di guardare il nome dell'evento e di prendere il lucchetto del registro; poi nome tra quelli ammessi (sotto) o errore 22023; dettagli al massimo 4000 byte (22023). Non controlla il ruolo: dal server, ogni persona entrata può scrivere un evento. Riscritta nella 0012, nella 0031, che ne lascia una definizione sola, e nella 0036, che parte da quella e aggiunge `richiesta_dati` |
| `registro_immutabile()` | trigger | invoker | tutti (funzione trigger: non si chiama da sola) | errore 42501 «Il registro attività è in sola aggiunta» |
| `verifica_registro()` | table (`righe` bigint, `prima_rotta` bigint, `ultima_impronta` text) | definer, stable | authenticated (dentro: solo `e_admin()` o `auth.role() = 'service_role'`, se no 42501) | ricalcola la catena: righe controllate, id della prima riga che non torna (null = integro), ultima impronta buona |

Come lavora `registra_modifica()`:

- gli argomenti del trigger sono le colonne personali: se hanno un valore, nel registro diventano
  `"***"`; le colonne `aggiornato_il` e `testo_ricerca` non entrano mai;
- insert → `azione = 'inserimento'`, `dopo` = la riga; delete → `'cancellazione'`, `prima` = la
  riga; update → `'modifica'` con solo le colonne cambiate in `prima` e `dopo` (una colonna
  personale cambiata compare come `"***"`); un update che non cambia nulla non scrive niente;
- `riga_id` = la colonna `id` della riga (null se la tabella non ha `id`);
- `utente_id` = `auth.uid()`; `ruolo` = `profili.ruolo`; `canale` = claim `canale`, altrimenti
  `web` con un utente e `sistema` senza.

L'impronta: `encode(sha256(convert_to(contenuto_registro(…), 'UTF8')), 'hex')`.
`contenuto_registro` unisce con `concat_ws('|', …)`: impronta precedente (`inizio` per la prima
riga), `quando` in microsecondi dall'epoca, utente, ruolo, canale, tabella, riga_id, azione,
evento, `prima::text`, `dopo::text` (i null diventano testo vuoto).

Eventi ammessi da `registra_evento` (migrazioni 0012, 0031 e 0036, 22 in tutto): `accesso`,
`accesso_negato`, `uscita`, `uscita_ovunque`, `mfa_attivata`, `mfa_verificata`,
`password_cambiata`, `invito_inviato`, `invito_accettato`, `token_creato`, `token_revocato`,
`esportazione_dati`, `cancellazione_dati`, `file_scaricato`, `importazione`, `blocco_accesso`,
`mfa_azzerata` (l'amministratore azzera la seconda verifica di una persona; aggiunto dalla 0012).
Aggiunti dalla 0031:

- `chiavi_ricifrate`: l'amministratore ha riscritto i dati riservati con la chiave di cifratura
  attiva (Impostazioni › Chiavi di cifratura); nei dettagli righe e versione, mai i dati;
- `mfa_negata`: un codice sbagliato della seconda verifica, all'accesso o all'attivazione, con
  l'inizio dell'impronta dell'email come `accesso_negato`;
- `token_rifiutato`: un token MCP scritto bene ma sconosciuto, revocato, scaduto o di una persona
  non più attiva, con l'inizio del token. Il server ne segna al massimo venti l'ora in tutto per
  quelli sconosciuti e uno ogni dieci minuti per ciascun token che esiste;
- `permesso_negato`: una persona entrata ha chiesto una pagina o un'azione che il suo ruolo non
  apre; con il percorso senza la query, al massimo una volta ogni dieci minuti per persona.

Aggiunto dalla 0036:

- `richiesta_dati`: un investitore o un cliente chiede i suoi dati dall'area («Richiedi i tuoi
  dati», GDPR, articoli 15 e 20); nei dettagli il suo contatto. Al massimo una al giorno per
  persona: il limite lo tiene il server con `consuma_frequenza`. L'archivio lo prepara
  l'amministratore con `esporta_dati_contatto` (6.4); nel registro le trova con il comando «Richieste
  dei propri dati». Il nome di ogni evento sta anche in `NOMI_EVENTI`
  (`src/app/(interno)/impostazioni/_parti/valori.ts`), e una prova lo confronta con l'ultima
  `registra_evento` delle migrazioni.

Nel registro: `tabella = 'eventi'`, `riga_id` null, `azione = 'evento'`, `evento` = il nome,
`dopo` = i dettagli.

### 6.3 Funzioni per i moduli

| funzione | dà | tipo | esegue | cosa fa |
|---|---|---|---|---|
| `imposta_mia_lingua(p_lingua text)` | void | definer | authenticated | 22023 se non è `it` o `en`; 42501 se `ruolo_attivo()` è null; cambia `profili.lingua` di chi chiama |
| `aggiorna_attivita_cantiere(p_attivita uuid, p_stato text, p_completamento smallint, p_note text)` | void | definer | authenticated | solo attività di cantiere, per interni o collaboratori assegnati (qualsiasi ruolo), se no 42501; scrive `stato`, `completamento`, `note` (i valori li controllano i check della tabella) |
| `presenta_sal(p_cantiere uuid, p_numero smallint, p_data date, p_periodo_dal date, p_periodo_al date, p_importo numeric, p_voci jsonb, p_presenta boolean)` | uuid del SAL | definer | authenticated | solo un'impresa assegnata al cantiere con `mio_contatto()` (42501); `p_voci` = array di al massimo 200 oggetti {`computo_voce_id`, `descrizione`, `percentuale`, `importo`} (22023); il SAL (cantiere, impresa, numero) se esiste deve essere `bozza` (22023) e viene riscritto con tutte le voci; `p_presenta` true → `presentato` con `presentato_il = now()`, false → `bozza`; un `computo_voce_id` di un altro cantiere diventa null |
| `approva_sal(p_sal uuid, p_approva boolean, p_nota text)` | void | definer | authenticated | interni o direttore lavori assegnato (42501); solo un SAL `presentato` (22023); nota al massimo 2000 caratteri; approva → `approvato`, `approvato_da = auth.uid()`, `approvato_il = now()`; respinge → `respinto` e li svuota; `nota_direttore = p_nota` |
| `riapri_sal(p_sal uuid)` | void | definer | authenticated | interni o l'impresa assegnata titolare del SAL (42501); solo da `respinto` (22023) → `bozza`, `presentato_il` null |
| `area_mie_operazioni()` | table (`operazione_id` uuid, `codice` text, `nome` text, `stato` text, `tipo` text, `comune` text, `data_acquisto` date, `data_chiusura` date, `durata_prevista_mesi` smallint, `costi_sostenuti` numeric, `ricavi_incassati` numeric, `unita_totali` bigint, `unita_vendute` bigint) | definer, stable | authenticated | le operazioni dove chi chiama ha una posizione non in bozza (`mia_operazione`), in ordine di codice; costi = spese non previste del salvadanaio dell'operazione, ricavi = incassi non previsti, unità totali e vendute; nessun dato di altri investitori |
| `area_operazioni(p_operazione uuid default null)` | table (`operazione_id` uuid, `codice` text, `nome` text, `stato` text, `tipo` text, `canale` text, `comune` text, `data_acquisto` date, `data_chiusura` date, `durata_prevista_mesi` smallint, `inizio_lavori` date, `fine_lavori` date, `lavori_realizzato` smallint, `lavori_previsto` smallint, `prossima_tappa` text, `prossima_data` date, `unita` jsonb, `aggiornamenti` jsonb) | definer, stable | authenticated | 0036. Le operazioni dove chi chiama ha una posizione non in bozza (`mia_operazione`), tutte o quella data, in ordine di codice; nessuna riga per un'operazione non sua. Inizio lavori = il primo inizio (effettivo, se no previsto) dei cantieri; fine = l'ultima fine effettiva, solo se tutti i cantieri sono finiti. Lavori da `avanzamento_lavori` (6.5). `unita` = [{`nome`, `mq`, `stato`, `prezzo`, `data`}]: il prezzo di vendita delle vendute, quello di listino di quelle in vendita, in proposta o in preliminare, mai il prezzo atteso interno; la data è il rogito. `aggiornamenti` = le ultime 20 voci `visibile_investitori` del diario dei suoi cantieri, solo {`data`, `testo`}. Nessun costo, nessun acquirente |
| `area_mio_profilo()` | table (`nome` text, `email` text, `telefono` text, `indirizzo` text, `cap` text, `comune` text, `provincia` text, `nazione` text, `codice_fiscale` boolean, `iban` boolean, `iban_ultime` text) | definer, stable | authenticated | 0036. I dati del contatto di chi chiama (`mio_contatto()`), solo per investitore e cliente (`ruolo_attivo()`): codice fiscale e IBAN solo come «c'è o non c'è», dell'IBAN le ultime tre cifre (da `iban_finale`). Il dato cifrato non esce mai |
| `imposta_miei_avvisi_email(p_tipi text[])` | void | definer | authenticated | 0036. 42501 se chi chiama non è `e_investitore()`; 22023 se `p_tipi` è null o ha un tipo fuori da `lavori`, `venduta`, `pagamento`; scrive in `profili.avvisi_email` i tipi senza doppioni e in ordine, solo nella riga di chi chiama (`id = auth.uid()` e `contatto_id = mio_contatto()`) |
| `saldi_salvadanai(p_data date default current_date)` | table (`salvadanaio_id` uuid, `saldo` numeric, `bloccato` numeric, `ultimo_movimento` date) | invoker, stable | authenticated | per ogni salvadanaio visibile: saldo alla data (somma di `effetto_salvadanaio`), bloccato = spese previste, data dell'ultimo movimento non previsto; chi non vede la cassa non ha righe |
| `effetto_salvadanaio(p_movimento movimenti, p_salvadanaio uuid)` | numeric | invoker, immutable | tutti | l'effetto di un movimento sul saldo di un salvadanaio: previsto 0; spostamento +importo per chi riceve, −importo per chi manda; versamento e incasso +; restituzione −; spesa non fuori banca −; spesa fuori banca 0 |
| `parametro(p_chiave text, p_data date default current_date)` | jsonb | invoker, stable | authenticated | il valore in vigore del gruppo alla data; passa dalla RLS di `parametri`, quindi un utente non interno riceve null |
| `riservati_presenti(p_contatto uuid)` | table (`codice_fiscale` boolean, `iban` boolean, `documento` boolean) | definer, stable | authenticated | 0035. Per la scheda della rubrica dei soci: se nella riga di `contatti_riservati` della persona ci sono il codice fiscale, l'IBAN e il documento d'identità (colonne cifrate non null), mai il dato né le ultime cifre dell'IBAN. Solo con `e_interno()` (seconda verifica e canale del server): altrimenti nessuna riga, come quando della persona non c'è niente. Riga in `FUNZIONI` di `permessi.test.ts` |

### 6.4 Privacy e conservazione

| funzione | dà | tipo | esegue | cosa fa |
|---|---|---|---|---|
| `esporta_dati_contatto(p_contatto uuid)` | jsonb | definer | authenticated (dentro: solo `e_admin()`, se no 42501) | tutti i dati di una persona: `contatto` (senza `testo_ricerca`), `riservati` (restano cifrati: li apre il server), `profilo`, `storico`, `collegamenti`, `posizioni` con i loro `flussi` (alla chiave `note` le note interne di `posizioni_note` e `flussi_note`: ridefinita nella 0019), `cliente_renovation`, `fatture`, `movimenti`, `documenti` (id, titolo, tipo, nome del file, data), `esportato_il`; P0002 se la persona non c'è; evento `esportazione_dati` |
| `cancella_dati_contatto(p_contatto uuid)` | text: `completa` o `parziale` | definer | authenticated (solo `e_admin()`) | sempre: cancella `contatti_storico`, svuota le note dei `collegamenti` della persona (dalla 0033; collegamento e ruolo restano), svuota `profilo`, `cosa_cerca`, `note`, `come_ci_ha_conosciuti`, `zona`, `budget`, `prossimo_passo` di `clienti_renovation` (gli ultimi tre dalla 0024), disattiva i profili collegati. Se ci sono fatture degli ultimi `fattureAnni` (10 se il parametro manca) o posizioni in `bozza`/`attiva` → **parziale**: svuota telefono, email, pec, linkedin, sito, nazionalità, note e IBAN e documento cifrati (restano nome, indirizzo, dati fiscali e codice fiscale). Se no → **completa**: cancella le note interne delle sue posizioni e dei loro flussi (`posizioni_note`, `flussi_note`, dalla 0024), cancella `contatti_riservati`, nome «Persona cancellata <primi 8 caratteri dell'id>», svuota gli altri dati, `archiviato = true`, `anonimizzato_il = now()`. Evento `cancellazione_dati` con l'esito. I file li cancella il server. P0002 se la persona non c'è. Ultima versione nella 0033: chi la ridefinisce parte da lì |
| `cancella_dati_sito(p_email text)` | integer (righe cancellate) | definer | authenticated (solo `e_admin()`) | cancella le `richieste` con quell'email (senza badare a maiuscole) e l'`iscritto`; evento `cancellazione_dati` con `fonte = 'sito'` e i conteggi |
| `applica_conservazione()` | jsonb {`richieste`, `iscritti`, `tentativi`, `contatori`} | definer | authenticated e service_role (dentro: `e_admin()` o claim `role = 'service_role'`, se no 42501) | secondo il parametro `conservazione`: richieste `chiusa`/`spam` non aggiornate da `richiesteMesi` (24), iscritti disiscritti da più di `iscrittiDisiscrittiMesi` (1), tentativi più vecchi di `tentativiGiorni` (90), contatori con finestra di più di un giorno. Tra parentesi i valori usati se il parametro manca. La lancia il server una volta al giorno; subito dopo il server toglie i file mai confermati (riga sotto) |
| `file_mai_confermati(p_quanti integer default 200)` | table (`percorso` text) | definer, stable | solo service_role | 0035. I file del bucket `archivio` caricati da più di un giorno, con il percorso dei documenti (`ambito/id/id del documento/nome`), senza una scheda in `documenti` con quel percorso e senza righe del registro per quel documento; i più vecchi prima, al massimo `p_quanti` (tetto 1000). Li toglie con l'API dello Storage la pulizia notturna (`/api/conservazione`, `togliFileMaiConfermati` in `src/server/documenti.ts`, 200 per notte) |

### 6.5 Servizio e utilità

| funzione | dà | tipo | esegue | cosa fa |
|---|---|---|---|---|
| `consuma_frequenza(p_chiave text, p_limite integer, p_secondi integer)` | boolean | definer | solo service_role | conta una richiesta nella finestra di `p_secondi` per la chiave (la finestra riparte quando è scaduta); true = entro il limite |
| `nuovo_codice(p_prefisso text)` | text | definer | solo `service_role` (lo chiama `prepara_bene()`, definer) | sezione 7 |
| `nome_bene(p_comune text, p_via text, p_civico text, p_interno text, p_zona text)` | text | invoker, immutable | tutti | sezione 7 |
| `normalizza(p_testo text)` | text | invoker, immutable, parallel safe | tutti | minuscole; lettere accentate senza accento (à→a, ç→c, ñ→n…); apostrofi e accenti tipografici diventano spazi; ogni gruppo di caratteri fuori da `a-z0-9` diventa uno spazio; spazi tolti ai lati. Parole da ignorare e varianti dei nomi le gestisce il server prima della query |
| `tocca_aggiornato_il()` | trigger | invoker | tutti (funzione trigger: non si chiama da sola) | `new.aggiornato_il = now()` |
| `avanzamento_lavori(p_operazione uuid)` | table (`realizzato` smallint, `previsto` smallint, `prossima` text, `prossima_data` date) | definer, stable | solo `service_role` (la chiamano `area_operazioni` e `avvisa_lavori`, definer) | 0036. L'avanzamento dei lavori come lo vede l'investitore, dalle attività `visibile_cliente` dell'operazione e dei suoi cantieri: realizzato = media del completamento (100 se `fatta`), pesata sui giorni quando tutte hanno inizio e fine, se no alla pari; previsto a oggi = la stessa media sul cronoprogramma, solo se tutte hanno le date; prossima tappa = la prima attività non finita, per data. Null senza attività |
| `avvisa_lavori(p_operazione uuid)` | void | definer | solo `service_role` (la chiama `avviso_da_attivita`) | 0036. Per ogni contatto con una posizione `attiva`: se la percentuale fatta non è cambiata, niente; se l'ultimo avviso dei lavori è di oggi, lo aggiorna e lo rimette da leggere; se no un avviso nuovo, ma il primo non a zero |

### 6.6 Funzioni dei trigger e tabelle

Tutti i trigger sono `for each row`, tranne `registro_niente_svuotamento` (`for each statement`).

Le funzioni dei trigger non hanno argomenti e danno `trigger`. Quelle definer hanno
`revoke execute … from public, anon, authenticated`; quelle invoker no. I dettagli sono nel paragrafo **Trigger.**
di ogni tabella.

| funzione | tabella (trigger) | quando | cosa fa | tipo | esegue |
|---|---|---|---|---|---|
| `tocca_aggiornato_il()` | ogni tabella con `aggiornato_il` (`<tabella>_aggiornato`) | before update | `aggiornato_il = now()` | invoker | tutti |
| `registra_modifica()` | ogni tabella tranne `amministratori`, `immobili_foto`, `progetti_foto`, `tentativi_accesso`, `contatori_frequenza`, `contatori_codici`, `registro` (`<tabella>_registro`) | after insert, update, delete | una riga nel registro (6.2) | definer | `service_role` |
| `registro_immutabile()` | `registro` (`registro_niente_modifiche`; `registro_niente_svuotamento`) | before update, delete; before truncate | errore 42501 | invoker | tutti |
| `allinea_amministratori()` | `profili` (`profili_amministratori`) | after insert, update, delete | ruolo `amministratore` e `attivo` ⇒ riga in `amministratori`, se no la toglie | definer | `service_role` |
| `prepara_bene()` | `beni` (`beni_prepara`) | before insert, update | codice all'insert e poi fisso, `nome`, `testo_ricerca` | definer | `service_role` |
| `proteggi_note_mie()` | `beni_riservati` (`beni_riservati_note_mie`; fino alla 0030 era `beni_note_mie` su `beni`) | before insert, update | `note_mie` solo da `e_admin()` sul canale `web` (42501) | definer | `service_role` |
| `propaga_nome_bene()` | `beni` (`beni_propaga_nome`) | after update of `comune`, `via`, `civico`, `interno`, `zona` | il nuovo nome passa a operazione e cantieri | definer | `service_role` |
| `prepara_operazione()` | `operazioni` (`operazioni_prepara`) | before insert, update | codice e nome dal bene, `testo_ricerca`, `data_chiusura` | definer | `service_role` |
| `crea_gate_operazione()` | `operazioni` (`operazioni_crea_gate`) | after insert | i cinque gate, aperti | definer | `service_role` |
| `prepara_cantiere()` | `cantieri` (`cantieri_prepara`) | before insert, update | codice all'insert, nome dal bene, `testo_ricerca` | definer | `service_role` |
| `prepara_contatto()` | `contatti` (`contatti_prepara`) | before insert, update | `testo_ricerca` | definer | `service_role` |
| `prepara_documento()` | `documenti` (`documenti_prepara`) | before insert, update | `testo_ricerca` | definer | `service_role` |
| `prepara_annuncio()` | `annunci` (`annunci_prepara`) | before insert, update | `archiviato_il`, `stato_prima`, `motivo` quando si archivia o si riapre | invoker | tutti |
| `prepara_gate()` | `operazioni_gate` (`operazioni_gate_prepara`) | before insert, update | `chiuso_da`, `chiuso_il` | invoker | tutti |
| `controlla_movimento()` | `movimenti` (`movimenti_controlla`) | before insert, update | `contatto_id` di versamenti e restituzioni (22023) | definer | `service_role` |
| `prepara_quadratura()` | `quadrature` (`quadrature_prepara`) | before insert, update | calcola `somma_salvadanai` | definer | `service_role` |
| `prepara_prezzo()` | `prezziario` (`prezziario_prepara`) | before insert | `testo_ricerca` | invoker | tutti |
| `controlla_pagatore()` | `pagamenti` (`pagamenti_pagatore`) | before insert, update | il pagatore deve corrispondere al cantiere (22023) | definer | `service_role` |
| `prepara_fattura()` | `fatture` (`fatture_prepara`) | before insert, update | `testo_ricerca` | definer | `service_role` |
| `avviso_da_flusso()` | `flussi` (`flussi_avvisi`) | after insert, update di `tipo`, `data_effettiva`, `importo_effettivo` | avviso `pagamento`: lo scrive, lo aggiorna o lo toglie (4.12) | definer | `service_role` |
| `avviso_da_unita()` | `unita` (`unita_avvisi`) | after insert, update di `stato`, `nome`, `mq`, `prezzo_vendita`, `data_rogito` | avvisi `venduta` per chi ha una posizione attiva; li toglie se l'unità non è più venduta (4.12) | definer | `service_role` |
| `avviso_da_attivita()` | `attivita` (`attivita_avvisi`) | after insert, delete, update di `completamento`, `stato`, `visibile_cliente`, `inizio`, `fine` | chiama `avvisa_lavori` per l'operazione dell'attività o del suo cantiere | definer | `service_role` |

## 7. Codici brevi e nomi leggibili

### Codice breve del bene

- Lo genera `nuovo_codice(p_prefisso)`, chiamata dal trigger `prepara_bene` all'insert di un bene
  senza codice. Prefisso dal canale: `mercato` → `ML`, `asta` → `AS`, `cliente` → `RR`,
  `altro` → `IM`. Sono gli unici prefissi usati nelle migrazioni 0001–0012.
- Il contatore sta in `contatori_codici` (una riga per prefisso, `ultimo`), aggiornato in modo
  atomico (`insert … on conflict do update set ultimo = ultimo + 1`). Prefisso non valido
  (non `^[A-Z]{2}$`) → 22023.
- Forma: prefisso, trattino, numero con almeno tre cifre: `ML-001`, `AS-010`, `RR-004`.
  **Attenzione, limite attuale:** la funzione usa `lpad(numero, 3, '0')`, che oltre 999 tronca
  (`lpad('1000', 3, '0')` = `'100'`): il millesimo codice di un prefisso tornerebbe `ML-100`, già
  usato, e l'insert fallirebbe per unicità. Il check di `beni.codice` (`^[A-Z]{2}-[0-9]{3,}$`)
  accetterebbe invece quattro cifre.
- Il codice non cambia mai (il trigger rifiuta con 22023), neanche se cambiano indirizzo o canale.
- Si può inserire un bene con un codice già scelto (per esempio da un foglio vecchio): il trigger
  lo tiene, ma il contatore non avanza; quando il contatore arriverà a quel numero, l'insert
  fallirà per unicità. Chi importa codici deve allineare `contatori_codici`.
- In `testo_ricerca` il codice c'è con e senza trattino: si trova scrivendo `ML-031`, `ml031`,
  `ML 031`.

### Codici di operazioni, cantieri e altri numeri

- **Operazione**: stesso codice del bene (`ML-031`); un codice proprio `OP-…` è stato scartato
  (D-005). Il trigger lo ricopia a ogni scrittura.
- **Cantiere**: il codice del bene; dal secondo cantiere sullo stesso bene `ML-031/2`, `ML-031/3`
  (il numero è quanti cantieri ha già il bene, più uno). Fissato all'insert. Se si cancella un
  cantiere che non è l'ultimo, il conteggio può ridare un codice già usato e l'insert fallisce.
- **Offerte di Renovation**: `numero` nella forma `AAAA-NNN` (per esempio `2026-001`), unico; lo
  sceglie il codice, nessun contatore nel database.
- **Fatture**: `numero` testo libero di 1–20 caratteri, unico per società e anno (attive) o per
  fornitore e anno (passive); il prefisso per società è `prefissoNumero` nel parametro `societa`.
- **Numeri progressivi locali** (scelti dal codice, unici nel loro ambito): `sal.numero` 1–99 per
  cantiere e impresa; `varianti.numero` 1–99 per cantiere; `incarichi_tranche.numero` 1–12 per
  incarico; `fatture_righe.numero_linea` 1–9999 per fattura; `calcoli.versione` per bene e tipo;
  `ripartizioni.versione` per operazione.

### Nome leggibile «Comune - Via civico (zona)»

- Lo calcola `nome_bene(p_comune, p_via, p_civico, p_interno, p_zona)`: comune, ` - `, via e
  civico (o `senza indirizzo` se mancano tutti e due), poi l'interno se c'è, poi la zona tra
  parentesi se c'è. I pezzi vuoti o di soli spazi si saltano; gli spazi ai lati si tolgono.
- Esempi (finti): `nome_bene('Borgofinto', 'Via Esempio', '12', 'int. 3', 'Centro')` →
  `Borgofinto - Via Esempio 12 int. 3 (Centro)`; senza via né civico →
  `Borgofinto - senza indirizzo`; con zona vuota → `Borgofinto - Via Esempio`.
- Sta in `beni.nome` (unico: due unità allo stesso civico si distinguono con `interno`) ed è
  copiato in `operazioni.nome` e `cantieri.nome`. Quando cambiano comune, via, civico, interno o
  zona del bene, `propaga_nome_bene` aggiorna operazione e cantieri.
- È uguale ovunque: pagine, ricerca, scadenzario, conversazioni con Claude.

## 8. Storage

| bucket | migrazione | pubblico | limite | tipi ammessi | chi carica e cancella | chi legge |
|---|---|---|---|---|---|---|
| `foto` | 0003 | sì | 10485760 byte (10 MB) | `image/jpeg`, `image/png`, `image/webp`, `image/avif` | policy su `storage.objects` `foto_inserimento_admin` (insert), `foto_modifica_admin` (update), `foto_cancellazione_admin` (delete): `bucket_id = 'foto'` e `e_admin()`. Solo l'amministratore: nessuna policy per i soci. Dalla 0031 `e_admin()` è falso senza il claim `canale`, che le chiamate alla Storage API con il token della persona non hanno: le foto si caricano dal pannello di Supabase o, quando ci sarà, dal server del gestionale | chiunque, dall'indirizzo pubblico del file (nessuna policy di select) |
| `archivio` | 0010 | no | 52428800 byte (50 MB) | gli stessi undici di `documenti.mime` | nessuna policy per gli utenti: solo il server, con `service_role`, o il browser con un link firmato dal server (caricamento diretto). I file mandati e mai confermati (nessuna scheda e niente nel registro) li toglie la pulizia notturna dopo un giorno (`file_mai_confermati`, 0035) | solo dai link firmati dal server, dopo aver letto la scheda in `documenti` con l'identità di chi chiede |

Percorsi:

- `foto`: il percorso del file è `immobili_foto.percorso` o `progetti_foto.percorso` (fino a 300
  caratteri). Le migrazioni non fissano una forma.
- `archivio`: il percorso è `documenti.percorso` (unico, 3–400 caratteri) nella forma
  `ambito/<id dell'ambito>/<id del documento>/<nome del file>`, con `ambito` tra `beni`,
  `operazioni`, `cantieri`, `contatti`, `fatture`, `sopralluoghi`, `diario`, `estratti`
  (`percorsoDocumento` in `gestionale/src/server/archivio/index.ts`; gli id devono essere uuid, il
  nome del file passa da `nomeFileSicuro`). Durata dei link firmati (`DURATA_LINK`): 60 secondi per
  scaricare, 600 per mostrare in pagina. Per il caricamento diretto (i documenti oltre 4 MB, le foto
  del diario oltre 3,5 MB e ogni foto del sopralluogo) i 300 secondi di `DURATA_LINK.carica` valgono
  per la ricevuta, che si conferma fino a 15 minuti dopo; il link per caricare di Supabase vale 2
  ore (SICUREZZA.md, C26). In modalità dimostrativa i file stanno in `.demo/archivio`.

## 9. Migrazioni dei moduli (in costruzione)

Cambieranno: non sono descritte colonna per colonna. Prima di usarle, leggere il SQL. Situazione al
2026-12-11: rubrica (0033) e sopralluogo (0034) sono chiusi, con le correzioni d'integrazione nella
0035; l'area dell'investitore (0036) è chiusa e integrata, ed è descritta anche nelle sezioni 2, 3,
4 e 6. La 0037 (cruscotto) e la 0038 (integrazione di area e cruscotto) non esistono: non sono
servite (D-056, D-057). Renovation ha usato la 0039, documenti e fatture la 0040, la loro
integrazione la 0041 (D-046). Area del cliente, importazione e sito sono stati costruiti senza
migrazioni: i numeri tenuti per loro e per le integrazioni (0042-0046) non sono serviti e non si
usano più. L'ultima migrazione è la 0048 (D-076); una nuova prende il numero dopo l'ultima scritta,
quindi la prossima è la 0049. 0013-0015, 0017, 0018, 0021-0023 e 0025-0029 non si usano. La 0031 è delle correzioni
di sicurezza (D-049): non è di un modulo, vale per tutto il database ed è descritta anche nelle
sezioni 1, 2, 4.0, 4.12, 6 e 8. Anche la 0048 è di sicurezza (D-076) e vale per tutto il database:
è descritta nelle sezioni 1, 2.1 e 6.

| file | cosa aggiunge |
|---|---|
| `0016_gestionale_operazioni.sql` | indice unico parziale `ripartizioni_una_approvata` (al massimo una versione approvata per operazione) e trigger `ripartizioni_prepara` (`prepara_ripartizione`): si approva solo a operazione chiusa, chi approva e quando li scrive il database, una versione approvata non cambia e non si cancella (salvo a cascata con l'operazione), solo l'amministratore la riporta a bozza |
| `0019_gestionale_investitori.sql` | colonna `posizioni.periodicita_interessi` (`scadenza`, `trimestrale`, `semestrale`, `annuale`; solo per `prestito`); trigger `posizioni_firma` (`proteggi_firma_posizione`: una posizione firmata non torna in `bozza`); tabella `stime_posizioni` (stime peggiore e target per voce, in sola aggiunta, che l'investitore legge per le sue posizioni) con le funzioni `stima_coerente` e `proteggi_stima_posizione`; `stime_posizioni` è già nella matrice delle prove; le note interne di posizioni e flussi passano dalle colonne `note` (tolte) alle tabelle `posizioni_note` e `flussi_note`, solo per gli interni (descritte in 4.8), ed `esporta_dati_contatto` le rimette nell'esportazione |
| `0020_gestionale_cantieri.sql` | i permessi dei cantieri per gli esterni e le funzioni che danno loro solo i campi che servono (descritti in 2.2, 2.3 e 2.5): `persone_cantiere`, `contatti_cantiere`, `cronoprogramma_cliente`, `lavorazioni_cantiere`, `cantieri_impresa`, `bene_dei_miei_cantieri`; tolte le letture dirette di `contatti` e `collegamenti` agli esterni, `attivita` al cliente, `computo_voci` e il budget di `cantieri` all'impresa; varianti dell'impresa solo sue |
| `0024_gestionale_impostazioni.sql` | nessuna tabella: più colonne personali nei trigger del registro (`contatti`, `clienti_renovation`, `posizioni_note`, `flussi_note`; descritte in 4.1, `registro`) e `cancella_dati_contatto` che toglie anche zona, budget e prossimo passo del cliente Renovation e, se completa, le note interne delle posizioni (D-045) |
| `0030_gestionale_colonne_riservate.sql` | tabella `beni_riservati` (descritta in 4.3): offerta max, prezzo limite, fonte, data e Note mie escono da `beni`, che collaboratori e clienti leggono per i loro cantieri, e passano in una tabella solo per gli interni; il trigger `proteggi_note_mie` passa sulla tabella nuova |
| `0031_gestionale_sicurezza.sql` | nessuna tabella: il database risponde alle persone solo attraverso il server. Funzione `canale_valido()` (vero solo con il claim `canale` `web` o `mcp`, che mette solo il server); policy restrittiva `solo_dal_server` su ogni tabella di `public` con la RLS, aggiunta con un ciclo sul catalogo (le tabelle delle migrazioni successive la aggiungono da sé, con la riga in testa al file); `ruolo_attivo()` ed `e_admin()` danno null e false senza canale, e con loro tutte le funzioni che ne derivano; `registra_evento` solo dal server o dal ruolo di servizio (42501), con una definizione sola e 21 eventi (nuovi `chiavi_ricifrate`, `mfa_negata`, `token_rifiutato`, `permesso_negato`). Effetto da sapere: le policy del bucket `foto` (0003) usano `e_admin()`, quindi nessuno carica più foto con il proprio token (§8) |
| `0032_gestionale_cassa_indici.sql` | indice `righe_estratto_estratto_idx` su `righe_estratto (estratto_id, data)`, per la scheda di un estratto e la cancellazione a cascata |
| `0033_gestionale_rubrica.sql` | nessuna tabella: la nota di un collegamento entra nel registro come «***» (trigger `collegamenti_registro` ricreato con `registra_modifica('note')`); `cancella_dati_contatto()` riparte dalla versione della 0024 e toglie anche le note dei collegamenti della persona, nella cancellazione completa e in quella parziale (collegamento e ruolo restano). Chi la ridefinisce in una migrazione nuova parte da questa versione, non dalla 0024 |
| `0034_gestionale_sopralluogo.sql` | colonne `sopralluoghi.in_corso`, `fine` e `presenti` (descritte in 4.3), vincoli `sopralluoghi_fine` e `sopralluoghi_in_corso`, indice unico parziale `sopralluoghi_un_solo_in_corso` (al massimo un sopralluogo in corso per immobile); trigger del registro ricreato con `presenti` nascosto («***»). In `verifiche` ogni voce può avere anche `chiave` e `valore` |
| `0035_gestionale_integrazione_rubrica_sopralluogo.sql` | nessuna tabella: le funzioni `riservati_presenti(uuid)` (per i soci, quali dati riservati di una persona ci sono, mai il dato) e `file_mai_confermati(integer)` (i file dell'archivio mai confermati, per la pulizia notturna; solo ruolo di servizio), descritte in 6.3 e 6.4. Numero riservato alle correzioni d'integrazione di rubrica e sopralluogo (D-046, D-054) |
| `0036_gestionale_area.sql` | l'area dell'investitore. Tabella `avvisi` (descritta in 4.12) con i trigger `flussi_avvisi`, `unita_avvisi`, `attivita_avvisi` e le funzioni `avviso_da_flusso`, `avviso_da_unita`, `avviso_da_attivita`, `avvisa_lavori`, `avanzamento_lavori`; colonna `profili.avvisi_email` con `imposta_miei_avvisi_email`; colonna `diario.visibile_investitori`, che le policy di scrittura dei collaboratori vogliono false; `registra_evento` con l'evento `richiesta_dati` (22 eventi: chi la ridefinisce parte da questa versione); `documenti_investitore` più stretta (il documento di un'operazione legato a una persona lo vede solo lei; i documenti personali senza operazione il titolare; mai quelli d'identità); `area_operazioni` e `area_mio_profilo` per le pagine dell'area. Descritta nelle sezioni 2, 3, 4 e 6 |
| `0037`, `0038` | non esistono. Il cruscotto legge le tabelle che ci sono già (D-056) e l'integrazione di area e cruscotto non ha cambiato il database (D-057): i due numeri restano vuoti |
| `0039_gestionale_renovation.sql`, `0040_gestionale_fatture.sql`, `0041_gestionale_integrazione_renovation_documenti.sql` | Ragoni Renovation, documenti e fatture, e la loro integrazione: descritte in DECISIONI.md (D-058, D-059, D-060) e in SICUREZZA.md |
| `0042`-`0046` | non esistono: erano tenuti per area del cliente, importazione, sito e le loro integrazioni, che non hanno avuto bisogno di migrazioni. Non si usano più (D-074) |
| `0047_gestionale_ricerca_in_parole_iva_4.sql` | nessuna tabella, funzione, policy o grant nuovi. Una versione nuova del gruppo di parametri `imposte` con il regime `impresa_iva_4` (descritta in 4.1, `parametri`); la vista `ricerca_globale` ridefinita dalla 0041 con il dettaglio in parole (descritta in 5). Chi ridefinisce la vista parte da questa versione (D-074) |
| `0048_gestionale_seconda_verifica.sql` | nessuna tabella, policy o grant nuovi, nessun dato toccato. `ruolo_attivo()` ridefinita dalla 0031: collaboratori, investitori e clienti con la sola password hanno il ruolo solo se il claim `seconda_verifica`, che scrive il server, dice `assente`; con `attiva`, con un'altra parola o senza il claim, nessun ruolo. Per amministratore e soci non cambia niente. Si applica insieme alla versione del gestionale che scrive il claim (D-076) |
