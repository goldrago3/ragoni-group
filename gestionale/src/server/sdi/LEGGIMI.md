# Invio delle fatture allo SDI

Il gestionale genera l'XML della fattura (`src/server/fatturapa`) e lo manda allo SDI, il Sistema di
Interscambio dell'Agenzia delle Entrate, tramite un **intermediario accreditato**. Quale intermediario
usare lo sceglie Luca: qui non ne è stato scelto nessuno. Finché manca, c'è solo la simulazione.

## Com'è fatto

| File | Che cosa fa |
| --- | --- |
| `tipi.ts` | L'interfaccia `InvioSdi` (`invia`, `stato`), gli stati e le ricevute. |
| `finto.ts` | La simulazione, `creaSdiFinto()`: nessun file esce dal server. |
| `scegli.ts` | `scegliInvioSdi()`: l'implementazione da usare, secondo `SDI_FORNITORE`. |

```ts
import { generaFatturaPA, validaFatturaPA } from "@/server/fatturapa";
import { scegliInvioSdi } from "@/server/sdi";

const { xml, nomeFile } = generaFatturaPA(fattura, cedente);
const sdi = scegliInvioSdi(); // SDI_FORNITORE, «finto» se manca (mai in produzione)
const { identificativo, stato } = await sdi.invia({ xml, nomeFile });
// Più tardi, o quando arriva una notifica dall'intermediario:
const esito = await sdi.stato(identificativo); // { stato, ricevute }
```

`identificativo` e `stato` vanno in `fatture.sdi_identificativo` e `fatture.sdi_stato`
(migrazione `0009_gestionale_fatture.sql`). Uno scarto non è un'eccezione: è lo stato `scartata` con
la sua ricevuta. Le eccezioni (`ErroreSdi`) sono per i problemi dell'invio in sé: intermediario non
configurato, credenziali sbagliate, identificativo sconosciuto.

## Stati e ricevute

| Ricevuta | Stato | Che cosa vuol dire |
| --- | --- | --- |
| nessuna | `inviata` | Il file è partito, si aspetta l'esito dello SDI. |
| NS, notifica di scarto | `scartata` | Il file ha errori e la fattura **non è emessa**. Si corregge e si rimanda con lo stesso numero e la stessa data, ma con un nome di file nuovo (nuovo progressivo). |
| RC, ricevuta di consegna | `consegnata` | Recapitata al cliente. |
| MC, mancata consegna | `non_consegnata` | Lo SDI non è riuscito a recapitarla (per esempio un privato senza codice destinatario né PEC). La fattura **è comunque emessa** e il cliente la trova nella sua area riservata del sito dell'Agenzia: conviene mandargliene una copia. |
| NE, DT, AT | `accettata`, `rifiutata`, `decorrenza_termini` | Solo per la pubblica amministrazione (formato FPA12, che il gestionale oggi non produce). |

Di solito lo SDI risponde in pochi minuti, ma può metterci anche alcuni giorni.

## La simulazione

Si usa con `SDI_FORNITORE=finto` o senza la variabile, **solo fuori produzione**.

- Controlla il nome del file (scarto 00001), i nomi già usati (00002: come per lo SDI, un nome non si
  riusa neanche dopo uno scarto), la dimensione oltre 5 MB (00003) e l'XML con `validaFatturaPA`, cioè
  con lo schema ufficiale (00200, con gli errori uno per uno).
- Se il file è buono risponde `inviata`; passata l'attesa (`attesaConsegnaMs`, un minuto se non
  indicata) il primo `stato()` trova la RC. Con codice destinatario `0000000` senza PEC, o `XXXXXXX`
  (cliente estero), trova invece la MC.
- Gli identificativi sono `FINTO-000001`, `FINTO-000002`...; i messaggi delle ricevute cominciano con
  «[Simulazione]».
- Non sa quello che controlla solo lo SDI vero: se le partite IVA e i codici fiscali esistono in
  Anagrafe tributaria, se la fattura è un doppione (stesso cedente, tipo, numero e data), la firma.
- L'archivio è in memoria: si svuota a ogni riavvio e non è condiviso tra istanze diverse del server
  (su Vercel ogni funzione ha la sua). Anche per questo, e soprattutto perché farebbe credere inviate
  fatture mai partite, in produzione `scegliInvioSdi()` la rifiuta con un errore.

Nelle prove si usa `creaSdiFinto()` con un orologio finto, senza timer veri:

```ts
let adesso = new Date("2026-12-07T10:00:00Z");
const sdi = creaSdiFinto({ orologio: () => adesso, attesaConsegnaMs: 60_000 });
```

## Che cosa serve per un intermediario vero

Lo SDI riceve i file solo da canali accreditati (servizio web SDICoop o SFTP), che non conviene
attivare in proprio. Gli intermediari offrono un'API REST: ricevono l'XML, lo trasmettono allo SDI e
restituiscono le notifiche. Quelli presi in considerazione, in ordine alfabetico e senza preferenze:
**A-Cube**, **Aruba**, **Fatture in Cloud**, **Openapi**.

Da confrontare prima di scegliere:

- costo (a fattura, a pacchetto, canone) e ambiente di prova (sandbox) gratuito;
- notifiche con webhook o solo interrogando l'API;
- se trasmettono a nome proprio: in quel caso riscrivono `IdTrasmittente`, `ProgressivoInvio` e il
  nome del file, oppure chiedono di usare i loro (`generaFatturaPA` accetta `opzioni.trasmittente` e
  `opzioni.progressivoFile`);
- firma del file (per le fatture tra privati non è obbligatoria);
- ricezione delle fatture passive e conservazione a norma, se sono comprese.

Una volta scelto, servono:

1. **Contratto e adempimenti** indicati dall'intermediario. Di solito per trasmettere basta il
   contratto; per ricevere le fatture passive si registra il suo codice destinatario nel portale
   «Fatture e Corrispettivi» dell'Agenzia delle Entrate; per consultare e scaricare le fatture
   dell'area riservata gli si conferisce una delega in quel portale. Da verificare con lui.
2. **Credenziali come variabili d'ambiente**, solo su Vercel e mai nel repository: `SDI_FORNITORE`
   (già prevista in `src/server/ambiente.ts`) più quelle dell'intermediario, per esempio
   `SDI_API_URL`, `SDI_API_CHIAVE` e `SDI_WEBHOOK_SEGRETO`. I nomi definitivi si decidono con
   l'intermediario e vanno aggiunti ad `ambiente.ts` e a `.env.example`.
3. **Notifiche**: una rotta (per esempio `src/app/api/sdi/notifiche/route.ts`) che riceve le
   notifiche dell'intermediario, ne verifica l'autenticità (firma HMAC del corpo o segreto condiviso,
   confrontati a tempo costante), accetta la stessa notifica più volte senza effetti doppi, aggiorna
   `sdi_stato`, `sdi_aggiornato_il` e lo stato della fattura e archivia l'XML della ricevuta tra i
   documenti. In alternativa, o in più, un controllo periodico che chiama `stato()` per le fatture
   ancora `inviata`.

## Come si aggiunge un intermediario

1. Un file `src/server/sdi/<nome>.ts` con una funzione che crea un `InvioSdi`: legge le credenziali
   da `ambiente()`, traduce gli stati dell'intermediario in `StatoInvio` e le sue notifiche in
   `Ricevuta`. Gli errori di rete e di credenziali sono `ErroreSdi`; gli scarti sono lo stato
   `scartata`.
2. In `scegli.ts` il caso con il suo nome, che oggi risponde «non ancora collegato».
3. Prove con un `fetch` finto (nelle prove nessuna chiamata vera) e una prova a mano nell'ambiente di
   prova dell'intermediario.
4. La rotta delle notifiche descritta sopra.
