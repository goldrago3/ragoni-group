# Invio delle fatture allo SDI

Il gestionale genera l'XML della fattura (`src/server/fatturapa`) e lo manda allo SDI, il Sistema di
Interscambio dell'Agenzia delle Entrate, tramite un **intermediario accreditato**. Quale intermediario
usare lo sceglie Luca: qui non ne è stato scelto nessuno. Finché manca, c'è solo la simulazione.

## Com'è fatto

| File | Che cosa fa |
| --- | --- |
| `tipi.ts` | L'interfaccia `InvioSdi` (`invia`, `stato`), gli stati e le ricevute. |
| `finto.ts` | La simulazione, `creaSdiFinto()`: nessun file esce dal server. |
| `scegli.ts` | `scegliInvioSdi()`: l'implementazione da usare, secondo `SDI_FORNITORE`; `sdiFinto()`: la simulazione condivisa. |
| `stati.ts` | `statoFatturaDopoInvio()`: dallo stato dell'invio allo stato della fattura (`fatture.stato`). |

```ts
import { generaFatturaPA, validaFatturaPA } from "@/server/fatturapa";
import { scegliInvioSdi, statoFatturaDopoInvio } from "@/server/sdi";

const { xml, nomeFile } = generaFatturaPA(fattura, cedente);
// Controllo con lo schema ufficiale; in produzione, se lo schema manca, lancia un errore.
const controllo = await validaFatturaPA(xml);
if (!controllo.valida) throw new Error(controllo.errori.join("\n"));
const sdi = scegliInvioSdi(); // SDI_FORNITORE, «finto» se manca (mai in produzione)
const { identificativo, stato } = await sdi.invia({ xml, nomeFile });
// Più tardi, o quando arriva una notifica dall'intermediario:
const esito = await sdi.stato(identificativo); // { stato, ricevute }
const statoFattura = statoFatturaDopoInvio(esito.stato, statoAttuale); // per fatture.stato
```

`identificativo` e `stato` vanno in `fatture.sdi_identificativo` e `fatture.sdi_stato`
(migrazione `0009_gestionale_fatture.sql`): `sdi_stato` tiene lo stato dell'invio così com'è,
`fatture.stato` quello che dà `statoFatturaDopoInvio()` (tabella sotto). Uno scarto non è
un'eccezione: è lo stato `scartata` con la sua ricevuta. Le eccezioni (`ErroreSdi`) sono per i
problemi dell'invio in sé: intermediario non configurato, credenziali sbagliate, identificativo
sconosciuto.

## Stati e ricevute

| Ricevuta | Stato dell'invio (`sdi_stato`) | Stato della fattura (`fatture.stato`) | Che cosa vuol dire |
| --- | --- | --- | --- |
| nessuna | `inviata` | `inviata` | Il file è partito, si aspetta l'esito dello SDI. |
| NS, notifica di scarto | `scartata` | `scartata` | Il file ha errori e la fattura **non è emessa**. Si corregge e si rimanda con lo stesso numero e la stessa data, ma con un nome di file nuovo (nuovo progressivo). |
| RC, ricevuta di consegna | `consegnata` | `consegnata` | Recapitata al cliente. |
| MC, mancata consegna | `non_consegnata` | `emessa` | Lo SDI non è riuscito a recapitarla (per esempio un privato senza codice destinatario né PEC). La fattura **è comunque emessa** e **non va rimandata** (sarebbe un doppione): il cliente la trova nella sua area riservata del sito dell'Agenzia, conviene mandargliene una copia. «Emessa» con `sdi_stato` vuoto vuol dire invece «non ancora inviata». |
| NE, DT, AT | `accettata`, `rifiutata`, `decorrenza_termini` | `consegnata` | Solo per la pubblica amministrazione (formato FPA12, che il gestionale oggi non produce). Un rifiuto si sistema con una nota di credito, non con un nuovo invio. |

Una fattura già `pagata` o `annullata` resta tale qualunque esito arrivi dopo: l'esito si legge in
`sdi_stato` (per esempio uno scarto, da sistemare comunque). Di solito lo SDI risponde in pochi
minuti, ma può metterci anche alcuni giorni.

## La simulazione

Si usa con `SDI_FORNITORE=finto` o senza la variabile, **solo fuori produzione**. `sdiFinto()` dà la
simulazione condivisa da tutto il processo, la stessa che restituisce `scegliInvioSdi()`;
`creaSdiFinto()` ne crea una a parte, per le prove.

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
  fatture mai partite, in produzione `scegliInvioSdi()` e `sdiFinto()` la rifiutano con un errore.

Nelle prove si usa `creaSdiFinto()` con un orologio finto, senza timer veri:

```ts
let adesso = new Date("2026-12-07T10:00:00Z");
const sdi = creaSdiFinto({ orologio: () => adesso, attesaConsegnaMs: 60_000 });
```

## Che cosa serve per un intermediario vero

Lo SDI riceve i file da quattro canali: la **PEC**, il portale **«Fatture e Corrispettivi»**
dell'Agenzia delle Entrate (caricamento a mano), il servizio web **SDICoop** e **SDIFTP**. PEC e
portale non chiedono accreditamento ma non si prestano a un invio automatico dal gestionale (con la
PEC le ricevute arrivano come messaggi da leggere e abbinare a mano o quasi); SDICoop e SDIFTP sono
fatti per i programmi ma richiedono l'accreditamento presso lo SDI (pratica tecnica, certificati,
prove), che non conviene fare in proprio. Per questo si passa da un intermediario accreditato: offre
un'API REST, riceve l'XML, lo trasmette allo SDI e restituisce le notifiche. Quelli presi in
considerazione, in ordine alfabetico e senza preferenze: **A-Cube**, **Aruba**, **Fatture in Cloud**,
**Openapi**.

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
   `scartata`. Prima di trasmettere, `invia()` controlla il file con `validaFatturaPA` (come fa la
   simulazione) e non lo manda se non è valido: in produzione, se sul server manca lo schema
   ufficiale, `validaFatturaPA` lancia un errore invece di ripiegare sul controllo ridotto. Per
   questo la pagina o la route da cui si invia deve avere gli XSD nel pacchetto del server
   (`outputFileTracingIncludes` in `next.config.ts`, vedi `src/server/fatturapa/schema/LEGGIMI.md`).
2. In `scegli.ts` il caso con il suo nome, che oggi risponde «non ancora collegato».
3. Prove con un `fetch` finto (nelle prove nessuna chiamata vera) e una prova a mano nell'ambiente di
   prova dell'intermediario.
4. La rotta delle notifiche descritta sopra.
