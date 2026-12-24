# Come si scrive un modulo del gestionale

Guida per chi costruisce un modulo: pagine, azioni, funzioni server, prove. I nomi sono verificati
sui sorgenti; se qualcosa non torna vale il codice (scrivilo nel resoconto). Si legge a pezzi, da
`gestionale/`: `grep -n '^#' docs/SVILUPPO.md`, poi `sed -n '120,180p' docs/SVILUPPO.md`.

Gli esempi sono un modulo finto, **esempio**, sulla tabella vera `public.beni` (gli immobili). Il
commento in testa a ogni blocco dice dove starebbe il file (percorsi da `gestionale/`); i file
completi sono stati compilati e provati così come sono. Altro: `docs/MODELLO_DATI.md` (tabelle),
`docs/DECISIONI.md` (D-0xx), `src/ui/LEGGIMI.md`, `src/conti/LEGGIMI.md`, il kit
`src/app/kit/(gestionale)/` (pipeline, scheda, modulo).

## 1. In breve: le 10 regole

1. **Accesso in ogni `page.tsx` e in ogni azione**: prima riga `richiediInterno()`, `richiediAdmin()` o `richiediUtente({ ruoli })`. Il layout non basta: un'azione si chiama anche senza la pagina.
2. **Dati solo con `comeUtente(utente, (tx) => …)`**: la RLS decide cosa si vede e cosa si scrive. Mai `db()`, `come()` o `servizio()` di `@/server/db` in un modulo.
3. **SQL solo col tag `sql`**: i valori diventano parametri, mai testo concatenato. Una colonna scelta dall'utente passa da `sql.colonna`.
4. **Niente `style` né `dangerouslySetInnerHTML`**: la CSP blocca gli stili in linea ed ESLint ferma `style`. Usa un modulo CSS.
5. **Un file `"use server"` esporta solo funzioni `async`**: schemi, costanti e oggetti vanno in `tipi.ts` o `valori.ts`.
6. **I parametri economici vengono da `parametriInVigore(tx)`**, mai da costanti nel codice (provvigioni, imposte, soglie, listini).
7. **Ogni stima fiscale porta l'etichetta** `<EtichettaStima />`: «Stima, da validare col commercialista».
8. **Mancante non è zero**: `null` = il dato manca, si mostra `<Assente />` («—»); `0` = vale zero. Mai `?? 0` su un importo.
9. **Nome leggibile e codice breve uguali dappertutto**: si leggono dalle colonne `nome` e `codice`, mai ricomposti a mano.
10. **Telefono prima di tutto**: ogni pagina si usa a 360 px con una mano. Un solo comando principale (`azionePrincipale`), comandi alti 44 px, colonne con l'opzione `telefono`.

## 2. Dove stanno i file di un modulo

```text
src/app/(interno)/<modulo>/      cartella = indirizzo, in italiano (/rubrica, /cantieri)
  page.tsx  [id]/page.tsx        elenco e scheda (server); [id]/modifica/ o nuovo/ per i moduli
  azioni.ts                      "use server": le azioni
  tipi.ts  valori.ts  _lib/      nomi dei campi, costanti, funzioni pure (+ prove .test.ts accanto)
  <modulo>.module.css            gli stili
  Modulo<Cosa>.tsx               "use client", solo per useActionState
src/server/moduli/<modulo>.ts    query e scritture (prima riga import "server-only")
test/db/moduli/<modulo>.test.ts  prove sul database in memoria
../supabase/migrations/00NN_gestionale_<modulo>.sql   solo per tabelle nuove
```

Le cartelle con `_` davanti non diventano indirizzi. Il file server può importare costanti pure
del modulo (`from "@/app/(interno)/<modulo>/valori"`). `src/app/(interno)/layout.tsx` fa già il
guscio, lascia entrare amministratore, socio e collaboratore e mostra la striscia «Parametri di
esempio».

### Perimetro

Scrivi solo i file del tuo modulo. Il resto (`src/ui`, `src/lib`, `src/conti`, `src/server` fuori
dal tuo file, `src/app/(interno)/_parti`, gli altri moduli, i layout, `src/ui/navigazione.ts`) lo
importi e non lo modifichi; un cambio lì va nel resoconto. Eccezione: una tabella nuova vuole la
sua riga nella `MATRICE` di `test/db/permessi.test.ts`, se no fallisce la prova «ogni tabella
dello schema public è nella matrice e ha la RLS attiva».

### Migrazione nuova

Il numero lo assegna chi coordina (oggi ci sono 0001–0012, 0019, 0020, 0030). Le prove caricano da sole
tutte le migrazioni di `../supabase/migrations`.

```sql
-- ../supabase/migrations/00NN_gestionale_esempio.sql
create table public.esempi (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null references public.beni (id) on delete cascade,
  titolo text not null check (char_length(titolo) between 1 and 200),
  importo numeric(14, 2) check (importo >= 0),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
alter table public.esempi enable row level security;
revoke all on public.esempi from anon, authenticated;
grant select, insert, update, delete on public.esempi to authenticated;
create policy esempi_interni on public.esempi for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create trigger esempi_aggiornato before update on public.esempi for each row execute function public.tocca_aggiornato_il();
create trigger esempi_registro after insert or update or delete on public.esempi for each row execute function public.registra_modifica();
```

Nelle policy, sempre `(select public.…())`: `e_admin()`, `e_interno()`, `e_collaboratore()`,
`e_investitore()`, `e_cliente()`, `mio_contatto()`, `vede_cantiere(id)`,
`assegnato_cantiere(id, ruolo)`, `cliente_cantiere(id)`, `vede_contatto(id)`,
`mia_posizione(id)`, `mia_operazione(id)`. Funzioni `security definer` con
`set search_path = ''` e `revoke execute`; viste `with (security_invoker = true)` (modello: la
0020). Errore per l'utente: `raise exception 'Testo chiaro.' using errcode = '22023';`.

Una policy o una funzione nuova non decide con `auth.uid()` da solo (lo fa soltanto
`profili_lettura`, per il proprio profilo): passa da queste funzioni, che si basano tutte su
`ruolo_attivo()`. È lì che il database controlla il canale del server, il profilo attivo e la
seconda verifica (0031, 0048): chi ha un'app di autenticazione ed è entrato con la sola password
non ha nessun ruolo finché non scrive il codice.

## 3. Accesso e utente

```ts
import { comeUtente, richiediAdmin, richiediInterno, richiediUtente, utenteCorrente, type Utente } from "@/server/contesto";

richiediUtente(requisiti: Requisiti = {}, da?: string): Promise<Utente>  // Requisiti = { ruoli?: readonly Ruolo[]; admin?: boolean }
richiediInterno(da?: string): Promise<Utente>  // amministratore o socio
richiediAdmin(da?: string): Promise<Utente>    // amministratore con eAdmin
utenteCorrente(): Promise<Utente | null>       // senza rimandi: per generateMetadata
comeUtente<T>(utente: Utente, lavoro: (tx: Transazione) => Promise<T>): Promise<T>
```

`richiediUtente` controlla in ordine (ogni «→» è un `redirect`): nessuna sessione, o una nata dal
link di un'email invece che dalla password → `/accesso` (con `?da=` se lo passi); amministratore o
socio senza MFA → `/accesso/mfa`; MFA attiva ma sessione `aal1` → `/accesso/verifica`;
`admin: true` senza `eAdmin`, o ruolo fuori da `ruoli` → la sua pagina di casa (`casaDi`: `/`
interni, `/cantieri` collaboratore, `/area` investitore e cliente). `comeUtente` apre una
transazione con l'identità dell'utente: le query vedono solo ciò che le policy permettono; se il
lavoro lancia un errore, tutto si annulla.

`Utente`: `id`, `email`, `nome`, `ruolo`, `lingua` (`"it"`, `"en"`), `contattoId` (o `null`),
`aal` (`"aal1"`, `"aal2"` = secondo fattore dato), `mfaAttiva` (ha un'app di autenticazione
confermata: lo dice Supabase Auth, non il cookie), `eAdmin` (amministratore col permesso admin),
`sessioneId`, `identita`. Da `@/server/ruoli`: `RUOLI`, `NOMI_RUOLI`, `eInterno(ruolo)`,
`eEsterno(ruolo)`, `casaDi(ruolo)`.

| ruolo | chi è | cosa vede |
|---|---|---|
| `amministratore` | il titolare | tutto; le cose solo-admin (Note mie, dati riservati, nuovi parametri) con `eAdmin` |
| `socio` | interno | quasi tutto, lettura e scrittura; non le cose solo-admin |
| `collaboratore` | tecnico, direttore dei lavori, impresa | solo i cantieri a cui è assegnato (`/cantieri`) |
| `investitore` | esterno | area riservata `/area`: solo le sue posizioni |
| `cliente` | esterno, «Cliente Renovation» | area riservata: solo i suoi cantieri |

Amministratore e socio contano solo in `aal2`: in `aal1` `public.ruolo_attivo()` è null e non
leggono niente. Collaboratori, investitori e clienti possono lavorare in `aal1`, ma solo se non
hanno un'app di autenticazione: chi l'ha attivata conta solo in `aal2`, anche per il database
(0048, D-076). L'identità (`utente.identita`) porta `aal` e `mfaAttiva`, e `comeUtente` li passa al
database: chi costruisce un'identità a mano, fuori da `richiediUtente`, deve dire `mfaAttiva` da un
dato verificato. Un profilo disattivato non conta mai. E nemmeno la sessione che il link di un
invito o di un recupero apre: per `utenteCorrente` non è una persona, e serve solo ai passi
dell'accesso che fanno scegliere la password (D-078; SICUREZZA.md, §5.3).

## 4. Database

```ts
import { ErroreDati, sql, type Frammento, type Transazione } from "@/server/db";

sql`select b.nome from public.beni b where b.id = ${id}`  // ${id} diventa $1; undefined diventa null
sql`select b.nome from public.beni b where ${frammento}`  // un Frammento si annida così com'è
sql.unisci(frammenti, " and ")   // lista vuota = sql.vuoto, il frammento vuoto
sql.colonna(nome, permesse)      // una colonna tra quelle permesse; se no la prima
sql.direzione(verso)             // "desc" se verso è "desc", se no "asc"
sql.grezzo("current_date")       // SQL fisso scritto da te, mai dall'utente
```

Liste: `= any(${ids}::uuid[])`. JSON: `${JSON.stringify(dati)}::jsonb`. Il driver non converte
i tipi (`numeric` e `bigint` arrivano come stringhe, le date come `Date`): converti nel SQL,
importi `::float8`, conteggi `count(*)::int`, date `::text` (una `date` esce `'AAAA-MM-GG'`). Più
filtri: frammenti in un array, poi `where` seguito da `sql.unisci(condizioni, " and ")`.

### Transazione e RLS

`tx.righe<T>(q): Promise<T[]>`, `tx.una<T>(q): Promise<T | null>` (la prima riga),
`tx.esegui(q): Promise<number>` (righe toccate). `T` è un `type`, non un'`interface`: deve stare
in `Riga` (`Record<string, unknown>`), se no tsc dice «does not satisfy the constraint 'Riga'».
Nella stessa transazione le query vanno in fila; `Promise.all` solo tra `comeUtente` diversi.

La RLS: le righe non visibili non tornano, senza errore. Un `insert` vietato dà `ErroreDati` con
codice `permesso`. Un `update` o `delete` vietato tocca 0 righe senza errore: usa `returning` e
`tx.una` e, se è `null`, lancia `new ErroreDati("non_trovato", "Immobile non trovato.")`.

### ErroreDati

Gli errori di Postgres arrivano già come `ErroreDati` (`.codice`, `.message`; costruttore
`new ErroreDati(codice, messaggio?, vincolo?)`). Codici: `permesso` (42501), `doppione` (23505),
`collegamento` (23503), `vincolo` (23502, 23514, 22001, 22003, 22007, 22008, 22P02), `regola`
(22023, P0001), `non_disponibile` (connessione persa), `non_trovato` (lo lanci tu),
`sconosciuto` (il resto). Nelle azioni `messaggioDa(errore)` dà il testo per l'utente: ogni
codice ha il suo messaggio in italiano; `regola` mostra il testo dell'eccezione, se è breve e non
tecnico.

Convenzioni: nomi in italiano, `snake_case` (`creato_il`, `aggiornato_il`, `creato_da`);
immobili = `public.beni` (alias `b`; offerta max, prezzo limite e Note mie sono in
`public.beni_riservati`, alias `br`, con `CON_RISERVATI`); ricerca a parole con la colonna
`testo_ricerca`, `preparaRicerca` e `modelloLike` (`@/lib/ricerca`).

### Esempio completo: il file server

```ts
// src/server/moduli/esempio.ts
import "server-only";
import { modelloLike, preparaRicerca } from "@/lib/ricerca";
import { CON_RISERVATI } from "@/server/beni-riservati";
import { comeUtente, type Utente } from "@/server/contesto";
import { ErroreDati, sql, type Frammento } from "@/server/db";

/** Chiave nell'indirizzo (?ordina=) → colonna SQL. Solo queste. */
export const ORDINI = { codice: "b.codice", mq: "b.mq_commerciali", aggiornato: "b.aggiornato_il" } as const;
export type Ordine = keyof typeof ORDINI;
export interface FiltriBeni { testo?: string; ordina: Ordine; verso: "asc" | "desc"; pagina: number; perPagina: number }
/** Un type, non un'interface: tx.righe<T> vuole T assegnabile a Riga. */
export type RigaBene = { id: string; codice: string; nome: string; zona: string | null; mq: number | null; offerta_max: number | null; aggiornato_il: string };

// offerta_max sta in beni_riservati (br, con CON_RISERVATI): per chi non è interno è null.
const COLONNE = sql`b.id, b.codice, b.nome, b.zona, b.mq_commerciali::float8 as mq, br.offerta_max::float8 as offerta_max, b.aggiornato_il::text as aggiornato_il`;

function dove(testo: string | undefined): Frammento {
  if (!testo) return sql.vuoto;
  const { termini, codice } = preparaRicerca(testo); // «ml31» diventa il codice «ML-031»
  const perParole = termini.length > 0 ? sql.unisci(termini.map((t) => sql`b.testo_ricerca like ${modelloLike(t)}`), " and ") : null;
  const perCodice = codice ? sql`b.codice = ${codice}` : null;
  const condizione = perParole && perCodice ? sql`(${perCodice} or (${perParole}))` : (perCodice ?? perParole);
  return condizione ? sql`where ${condizione}` : sql.vuoto;
}

/** Una pagina e il totale. La RLS filtra già: niente controlli di ruolo qui. */
export async function elencoBeni(utente: Utente, f: FiltriBeni): Promise<{ righe: RigaBene[]; totale: number }> {
  const perPagina = Math.min(Math.max(Math.trunc(f.perPagina), 1), 200);
  const pagina = Math.max(Math.trunc(f.pagina), 1);
  const filtro = dove(f.testo);
  const ordine = sql.colonna(ORDINI[f.ordina], Object.values(ORDINI));
  return comeUtente(utente, async (tx) => {
    const conteggio = await tx.una<{ totale: number }>(sql`select count(*)::int as totale from public.beni b ${filtro}`);
    const righe = await tx.righe<RigaBene>(sql`select ${COLONNE} from public.beni b ${CON_RISERVATI} ${filtro}
      order by ${ordine} ${sql.direzione(f.verso)} nulls last, b.codice limit ${perPagina} offset ${(pagina - 1) * perPagina}`);
    return { righe, totale: conteggio?.totale ?? 0 };
  });
}

/** Una riga, o null se non esiste o se la RLS non la fa vedere. */
export async function schedaBene(utente: Utente, id: string): Promise<RigaBene | null> {
  return comeUtente(utente, (tx) => tx.una<RigaBene>(sql`select ${COLONNE} from public.beni b ${CON_RISERVATI} where b.id = ${id}`));
}

/** Se la RLS non lo permette, l'update tocca 0 righe senza errore: lo diciamo noi. */
export async function salvaZona(utente: Utente, id: string, zona: string | undefined): Promise<{ codice: string; nome: string }> {
  const riga = await comeUtente(utente, (tx) =>
    tx.una<{ codice: string; nome: string }>(sql`update public.beni set zona = ${zona} where id = ${id} returning codice, nome`),
  );
  if (!riga) throw new ErroreDati("non_trovato", "Immobile non trovato.");
  return riga;
}
```

## 5. Azioni server

```ts
"use server";
// src/app/(interno)/esempio/azioni.ts
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { campo, type StatoAzione } from "@/lib/moduli";
import { richiediInterno } from "@/server/contesto";
import { leggiModulo, messaggioDa } from "@/server/moduli/azioni";
import { salvaZona } from "@/server/moduli/esempio";
import { scriviFlash } from "@/ui/server";

const schemaZona = z.object({
  bene: campo.id({ obbligatorio: "Immobile mancante: riapri la scheda e riprova." }),
  zona: campo.testo({ massimo: 60 }),
});

/** Per un modulo con useActionState: riceve lo stato di prima e il FormData. */
export async function salvaZonaAzione(_prima: StatoAzione, dati: FormData): Promise<StatoAzione> {
  const utente = await richiediInterno(); // 1. chi è: sempre, anche se la pagina l'ha già fatto
  const letto = leggiModulo(dati, schemaZona); // 2. che cosa ha scritto
  if (!letto.ok) return letto.stato; // errori per campo e valori da ripresentare
  const { bene, zona } = letto.dati;
  let esito;
  try {
    esito = await salvaZona(utente, bene, zona); // 3. scrive con i suoi permessi
  } catch (errore) {
    return { messaggio: messaggioDa(errore), valori: letto.valori };
  }
  revalidatePath("/esempio", "layout"); // 4. ridisegna elenco e schede
  await scriviFlash({ tipo: "successo", testo: `Zona di ${esito.codice} salvata.`, dettaglio: esito.nome });
  redirect(`/esempio/${bene}`); // 5. fuori dal try: redirect lancia
}
```

```ts
// src/app/(interno)/esempio/tipi.ts
/** Il nome leggibile di ogni campo, per il riepilogo degli errori. Qui, non in azioni.ts. */
export const NOMI_CAMPI_ZONA = { zona: "Zona" } as const;
```

Comando di riga senza JavaScript (un pulsante in una riga): l'azione prende solo `FormData`,
scrive un flash anche per gli errori e finisce sempre con `redirect(torna, RedirectType.replace)`.
Modello vero: `cambiaStatoAzione` in `src/app/(interno)/mercato/azioni.ts`. Nella pagina:
`<form action={azione}>` con `<input type="hidden" name="bene" value={id} />` e un
`<Pulsante type="submit">`; in un menu, `VoceAzione` con `type="submit"` e `formAction`.

### leggiModulo e i campi

`leggiModulo(dati: FormData, schema, extra = {})` (da `@/server/moduli/azioni`) dà
`{ ok: true, dati, valori }` o `{ ok: false, stato }`. `dati`: valori puliti e tipizzati dallo
schema Zod. `valori`: il testo scritto, da ripresentare (le password no). `stato`: `{ messaggio:
"Controlla i campi segnati.", errori: { campo: "messaggio" }, valori }`. `extra`: valori che non
vengono dal modulo, controllati insieme ai campi.

I campi (`campo` da `@/lib/moduli`). Un campo vuoto vale `undefined`, mai `""` né `0`. Con
`obbligatorio: "messaggio"` il campo è obbligatorio e quel testo è l'errore.

| campo | l'utente scrive | ottieni |
|---|---|---|
| `campo.testo({ obbligatorio?, massimo = 500, minimo? })` | testo (spazi ai bordi tolti) | `string` |
| `campo.importo({ obbligatorio?, minimo = 0, massimo = 1e9 })` | «185.000», «1.250,50» | `number`, 2 decimali |
| `campo.numero(opzioni?, decimali = null)`, `campo.intero(opzioni?)` | «12,5», «3» | `number` |
| `campo.percentuale({ minimo = 0, massimo = 100 })` | «4,75» | `0.0475` (frazione) |
| `campo.data(opzioni?)` | una data | `"AAAA-MM-GG"` |
| `campo.casella()` | casella spuntata o no | `true` o `false` |
| `campo.scelta(valori, opzioni?)` | una delle opzioni | il valore, tipizzato |
| `campo.id()`, `campo.link()`, `campo.email()` (con `opzioni?`) | campo nascosto, sito, email | uuid, `http(s)://…`, `string` |

`StatoAzione` (da `@/lib/moduli`) = `{ messaggio?, errori?, valori?, ok?, conferma? }`, stato
iniziale `STATO_VUOTO`. Nel modulo client: `errore={stato.errori?.zona}`,
`defaultValue={stato.valori?.zona ?? zona}` e `RiepilogoErrori` in testa.

### Messaggi, redirect, pagine da ridisegnare

- `messaggioDa(errore): string`: il testo per l'utente (`ErroreDati`, `ParametriMancanti`, Zod;
  gli errori inattesi vanno nel log col solo nome). Chiama `unstable_rethrow(errore)`, così un
  `redirect()` o `notFound()` lanciato nel `try` passa oltre. Un `catch` senza `messaggioDa`
  comincia con `unstable_rethrow(errore)` (da `next/navigation`).
- `scriviFlash({ tipo, testo, dettaglio? })` (da `@/ui/server`; `tipo`: `"info"`, `"successo"`,
  `"attenzione"`, `"errore"`): un messaggio che sopravvive al `redirect` (cookie di un minuto).
  Solo in azioni e route handler, prima del `redirect`.
- `redirect(percorso)` lancia: fuori dal `try`. Per tornare alla stessa pagina senza allungare la
  storia: `redirect(percorso, RedirectType.replace)`.
- `revalidatePath(percorso, tipo?)` (da `next/cache`): con `"layout"` ridisegna il percorso e ciò
  che sta sotto. Per un percorso con segmento (`"/esempio/[id]"`) il `tipo` è obbligatorio.

## 6. Pagine

- `params` e `searchParams` sono `Promise`: `{ params: Promise<{ id: string }>; searchParams:
  Promise<Parametri> }` (`Parametri` da `@/ui`). Niente tipi globali `PageProps` (li genera `next dev`).
- Id malformato o riga invisibile: `notFound()` (da `next/navigation`); l'id si controlla prima
  della query con `z.uuid().safeParse(id).success`.
- Titolo: `export const metadata: Metadata = { title: "…" }`, o `generateMetadata` con `utenteCorrente()`.
- Indirizzo (da `@/ui`): `parametro(parametri, nome)` → `string | undefined`;
  `parametroTra(parametri, nome, permessi, predefinito?)` → solo un valore permesso;
  `paginaDa(parametri, nome = "pagina")` → numero da 1; `conParametri(percorso, parametri,
  modifiche)` → nuovo indirizzo (`null`, `undefined` o `""` tolgono il parametro);
  `leggiOrdinamento(parametri, { percorso, consentite, predefinito })` → `{ chiave, verso,
  href(chiave, verso) }` (legge `ordina` e `verso`). Numeri a mano: `leggiNumero(testo)` (`@/lib/formato`).
- `azionePrincipale` è l'unico comando principale: sul telefono diventa una banda fissa in basso.
  Gli altri in `azioni` o in un `MenuAzioni`. Stato vuoto: `<Vuoto titolo="…" azione={…}>`.
- `MessaggioFlash` (da `@/ui/server`) in testa: mostra il flash dell'azione, o `?esito=<chiave>`
  tradotto da `messaggi={{ chiave: { tipo, testo } }}`.

### Elenco

Filtri, ordine e pagina stanno nell'indirizzo (GET): la pagina si salva e si manda. I campi dei
filtri (`Selezione`, `CampoImporto`…) vanno dentro `<Filtri>` come figli.

```tsx
// src/app/(interno)/esempio/page.tsx
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { elencoBeni, ORDINI, type Ordine, type RigaBene } from "@/server/moduli/esempio";
import {
  conParametri, Filtri, Importo, IntestazionePagina, leggiOrdinamento, MenuOrdina, Paginazione, paginaDa, parametro, Pulsante,
  Superficie, Tabella, Vuoto, type Colonna, type FiltroAttivo, type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import stili from "./esempio.module.css";

export const metadata: Metadata = { title: "Esempio" };
const PERCORSO = "/esempio";
const PER_PAGINA = 25;
const CHIAVI = Object.keys(ORDINI) as Ordine[];
const COLONNE: Colonna<RigaBene>[] = [
  { chiave: "nome", titolo: "Immobile", principale: true, larghezza: "larga", cella: (r) => `${r.codice} · ${r.nome}` },
  { chiave: "mq", titolo: "Superficie", tipo: "numero", ordinabile: true, cella: (r) => <Superficie mq={r.mq} /> },
  { chiave: "max", titolo: "Prezzo max", tipo: "numero", telefono: "nascondi", cella: (r) => <Importo valore={r.offerta_max} decimali={0} /> },
];

export default async function PaginaEsempio({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const testo = parametro(parametri, "q")?.trim() ?? "";
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: CHIAVI, predefinito: { chiave: "aggiornato", verso: "desc" } });
  const ordina = CHIAVI.find((c) => c === ordinamento.chiave) ?? "aggiornato";
  const pagina = paginaDa(parametri);
  const { righe, totale } = await elencoBeni(utente, { testo, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA });
  const senzaFiltri = conParametri(PERCORSO, parametri, { q: null, pagina: null });
  const attivi: FiltroAttivo[] = testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: senzaFiltri }] : [];
  return (
    <>
      <IntestazionePagina titolo="Esempio" azionePrincipale={<Pulsante href="/esempio/nuovo" icona="piu">Nuovo immobile</Pulsante>} />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Filtri
          azione={PERCORSO} etichetta="Filtra l'elenco" ricerca={{ etichetta: "Cerca per indirizzo o codice", valore: testo }} attivi={attivi} azzera={senzaFiltri}
          conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }} risultati={`${totale} immobili`}
        />
        <MenuOrdina ordinamento={ordinamento} opzioni={[{ chiave: "aggiornato", verso: "desc", etichetta: "Aggiornati di recente" }, { chiave: "mq", verso: "desc", etichetta: "Più grandi" }]} />
        <Tabella
          didascalia={`Immobili, pagina ${pagina}`} colonne={COLONNE} righe={righe} chiave={(r) => r.id} ordinamento={ordinamento} collegamento={(r) => `/esempio/${r.id}`}
          vuoto={<Vuoto titolo="Nessun immobile con questi filtri" azione={<Pulsante href={senzaFiltri} variante="secondario">Azzera i filtri</Pulsante>} />}
        />
        <Paginazione pagina={pagina} totale={totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["immobile", "immobili"]} />
      </div>
    </>
  );
}
```

### Scheda

```tsx
// src/app/(interno)/esempio/[id]/page.tsx
import { notFound } from "next/navigation";
import { z } from "zod";
import { richiediInterno } from "@/server/contesto";
import { schedaBene } from "@/server/moduli/esempio";
import { Assente, Dato, ElencoDati, IntestazionePagina, Pila, Pulsante, Sezione } from "@/ui";
import { NoteAi } from "../../_parti/NoteAi";
import { Storico } from "../../_parti/Storico";
import { SezioneDocumenti } from "../../_parti/documenti/SezioneDocumenti";

export default async function SchedaEsempio({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const bene = z.uuid().safeParse(id).success ? await schedaBene(utente, id) : null;
  if (!bene) notFound(); // non esiste, o la RLS non lo fa vedere: per l'utente è uguale
  const percorso = `/esempio/${bene.id}`;
  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Esempio", href: "/esempio" }]} sopratitolo={bene.codice} titolo={bene.nome}
        azionePrincipale={<Pulsante href={`${percorso}/modifica`} icona="matita">Modifica la zona</Pulsante>}
      />
      <Pila spazio="sezioni">
        <Sezione titolo="Dati">
          <ElencoDati><Dato termine="Zona">{bene.zona ?? <Assente />}</Dato></ElencoDati>
        </Sezione>
        <NoteAi utente={utente} legame={{ beneId: bene.id }} />
        <SezioneDocumenti utente={utente} legame={{ beneId: bene.id }} percorso={percorso} tipoPredefinito="visura" />
        <Storico utente={utente} tabella="beni" rigaId={bene.id} nomi={{ zona: "Zona" }} />
      </Pila>
    </>
  );
}
```

Scheda lunga? Ogni scheda è una sottocartella (`[id]/documenti/page.tsx`, che ripete accesso e
lettura) e le `Schede` vanno come figli di `IntestazionePagina`:
`<Schede etichetta="Parti della scheda" attiva={percorso} schede={[{ etichetta: "Dati", href: percorso }, { etichetta: "Documenti", href: `${percorso}/documenti` }]} />`.

### Modulo (form)

La pagina `[id]/modifica/page.tsx` è come la scheda (accesso, `await params`, `schedaBene`,
`notFound()`), poi `<IntestazionePagina … />` e `<ModuloZona beneId={bene.id} zona={bene.zona ?? ""} />`.
Il modulo è un piccolo componente client, solo per `useActionState`:

```tsx
"use client";
// src/app/(interno)/esempio/[id]/modifica/ModuloZona.tsx
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../_parti/valori";
import { salvaZonaAzione } from "../../azioni";
import { NOMI_CAMPI_ZONA } from "../../tipi";
import stili from "../../esempio.module.css";

export function ModuloZona({ beneId, zona }: { beneId: string; zona: string }) {
  const [stato, invia, inAttesa] = useActionState(salvaZonaAzione, STATO_VUOTO);
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="bene" value={beneId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_ZONA} />
      <Campo
        id={idCampo("zona")} etichetta="Zona" nome="zona" defaultValue={stato.valori?.zona ?? zona} errore={stato.errori?.zona}
        maxLength={60} aiuto="Per esempio Centro. Vuoto = nessuna zona." facoltativo
      />
      <BarraAzioni>
        <Pulsante href={`/esempio/${beneId}`} variante="secondario">Annulla</Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>{inAttesa ? "Salvataggio…" : "Salva"}</Pulsante>
      </BarraAzioni>
    </form>
  );
}
```

`RiepilogoErrori({ stato, nomi, azioni?, tipo? })` (`_parti/RiepilogoErrori.tsx`) e `idCampo(campo)`
(`_parti/valori.ts`, dà `campo-<nome>`) sono parti condivise (sezione 8): importali, non copiarli.
Un comando distruttivo chiede conferma in un `Dialogo` col pulsante `variante="pericolo"` (vedi il
kit, `scheda`).

```css
/* src/app/(interno)/esempio/esempio.module.css */
.pagina { display: grid; gap: var(--spazio-6); }
.modulo { display: grid; gap: var(--spazio-5); max-width: 40rem; }
.voce[data-stato="chiuso"] { color: var(--grigio); } /* una variante dai dati: data-*, mai style */
@media (max-width: 699px) { .pagina { gap: var(--spazio-5); } }
```

## 7. Componenti di @/ui

Tutti da `@/ui`, tranne `MessaggioFlash` (`@/ui/server`). «base» = props dei campi: `etichetta`,
`nome`, `aiuto?`, `errore?`, `facoltativo?`, `larghezza?` (`piena`, `meta`, `terzo`, `due-terzi`,
`quarto`), `id?`, più gli attributi HTML (`defaultValue`, `maxLength`…). Tipi esatti:
`grep -n "export function" src/ui/<File>.tsx`.

| componente | serve per | props essenziali |
|---|---|---|
| `IntestazionePagina` | testa della pagina | `titolo`, `briciole?` (`{ etichetta, href? }[]`), `sopratitolo?`, `sottotitolo?`, `azioni?`, `azionePrincipale?`, `children?` (Schede) |
| `Schede` | parti di una scheda (link) | `schede` (`{ etichetta, href, conteggio? }[]`), `attiva` (l'href), `etichetta` |
| `BarraAzioni` | pulsanti in fondo al modulo | `children`, `nota?` |
| `Sezione`, `Riquadro` | blocco con titolo; blocco a filo | `titolo`, `livello?`, `descrizione?`, `azioni?`; Riquadro anche `piede?`, `variante?` (`filo`, `carta`) |
| `Colonne`, `Pila`, `Fila` | impaginazione | `schema?` (`2-1`, `1-2`, `1-1`, `1-1-1`, `3-2`; sul telefono una sotto l'altra); `spazio?` (`stretto`, `medio`, `largo`, `sezioni`); `allinea?` (`inizio`, `fine`, `tra`) |
| `Paginazione` | pagine di un elenco | `pagina`, `totale`, `perPagina`, `percorso`, `parametri`, `cosa?` (`[uno, più]`) |
| `Pulsante` | pulsante; link se ha `href` | `variante?` (`principale`, `secondario`, `filo`, `pericolo`), `dimensione?` (`piccolo`), `icona?`, `pieno?`, attributi di button |
| `MenuAzioni`, `VoceAzione`, `SeparatoreAzioni` | menu «altre azioni» | voce: `href` (+ `scarica?`) o `type`, `formAction`, `name`, `value`; `icona?`, `pericolo?` |
| `Dialogo` (client) | conferma | `titolo`, `apri` (`{ etichetta, variante?, icona? }`), `children`, `descrizione?`, `azioni?` |
| `Icona`, `Segno` | icona; segno del tono | `nome`, `dimensione?`; `tono` |
| `EtichettaStato`, `EtichettaStima`, `EtichettaBozza` | stato; stima fiscale; «BOZZA» | `tono?`, `children`, `descrizione?`; `children?`; nessuna |
| `Importo`, `Percentuale`, `Numero`, `Superficie` | euro; % da frazione; numero; m² | `valore` (Percentuale `frazione`, Superficie `mq`), `decimali?` (Importo 2, 0 per i prezzi), `segno?`, `alMq?`, `soglie?` |
| `Data`, `DataRelativa`, `Assente` | data; «tra 3 giorni»; «—» | `valore`, `formato?` (`breve`, `estesa`, `mese`, `data-ora`…); `valore`, `tipo?` (`evento`, `scadenza`); nessuna |
| `GruppoKpi`, `Kpi` | numeri chiave in alto | `colonne?`; `etichetta`, `valore`, `nota?`, `tono?`, `giudizio?`, `href?`, `stima?` |
| `ElencoDati`, `Dato` | coppie nome–valore | `colonne?`; `termine`, `children`, `numero?` (a destra), `totale?`, `largo?` |
| `Tabella` | tabella; schede sul telefono | `didascalia`, `colonne`, `righe`, `chiave(r)`, `ordinamento?`, `collegamento?(r)`, `vuoto?`, `evidenzia?`, `totali?`, `suTelefono?`, `larga?` (più di 6 colonne o testi lunghi: scorre di lato anche sul computer invece di allargare la pagina a 1280 px) |
| `Filtri`, `MenuOrdina` | filtri in GET; scelta dell'ordine | `azione`, `etichetta`, `ricerca?`, `attivi?`, `azzera?`, `conservati?`, `risultati?`, `children`; `ordinamento`, `opzioni` |
| `BarraAvanzamento`, `GraficoBarre`, `Sparkline`, `Galleria` | avanzamento; grafici SVG; foto | `etichetta`, `valore`, `massimo?` (1); `titolo`, `dati`; `valori`, `etichetta`; `foto`, `etichetta` |
| `Avviso`, `Vuoto` | messaggio; niente da mostrare | `tipo?` (`info`, `successo`, `attenzione`, `errore`), `titolo?`, `variante?` (`riquadro`, `striscia`); `titolo`, `azione?` |
| `Campo`, `CampoImporto`, `CampoNumero`, `CampoData` | campi | base; `tipo?` (`email`, `tel`, `url`, `password`…), `prefisso?`, `suffisso?`; `decimali?`; `conOra?` |
| `Selezione`, `AreaTesto`, `Scelta` | tendina; testo lungo; radio | base, `opzioni` (`{ valore, etichetta }` o `{ gruppo, opzioni }`), `vuota?`; `righe?`; `legenda`, `nome`, `opzioni` |
| `Casella`, `Interruttore`, `Gruppo`, `GrigliaCampi` | sì o no; gruppo di campi; griglia | `etichetta`, `nome`, `defaultChecked`; `legenda`; `children` |
| `CaricaFile` (client) | scegliere file | `nome`, `etichetta`, `accetta?`, `multiplo?`, `fotocamera?` |
| `MessaggioFlash`; `Guscio`, `AreaGuscio` | mostra il flash; il guscio | `parametri?`, `messaggi?`; già nei layout: non usarli |

Funzioni: `classi(...nomi)`; `tonoDaSoglie(valore, { obiettivo, limite, meglio: "basso" | "alto" })`
→ un tono di `TONI` (`neutro`, `positivo`, `attenzione`, `negativo`, `spento`);
`tonoScadenza(giorni, preavviso = 7)`; `parolaTono(tono)`. Icone: cerca menu chiudi giu su destra
sinistra ordina piu matita puntini filtri esterno carica scarica cruscotto mercato aste
sopralluogo cantieri documenti calendario operazioni cassa utente esci.

### Tabella sul telefono

Sotto i 720 px ogni riga diventa una scheda. Per colonna (`Colonna<T>`): `principale: true` porta
il collegamento e fa da titolo (una sola, di norma la prima); `telefono` vale `"mostra"` (di
norma), `"nascondi"` o `"testa"` (in alto a destra: lo stato); `etichetta` è il nome nella scheda
se `titolo` non è testo; `tipo: "numero"` per cifre e importi, `"azioni"` per i comandi;
`ordinabile` e `primoVerso` fanno dell'intestazione un link di ordinamento. Sulla `Tabella`,
`suTelefono="scorri"` la fa scorrere di lato invece delle schede.

### CSS

- Ogni selettore ha una classe locale; per agganciare la pagina `:global(html):has(.x)`. Varianti
  dai dati: attributi `data-*`; misure dai dati: attributi SVG, `<progress>`, `<meter>`.
- Telefono `@media (max-width: 699px)`; tablet 700–1023 px; largo da 1024 px.
- Classi globali: `titolo-1`, `titolo-2`, `titolo-3`, `prosa`, `piccolo`, `grigio`, `cifre`, `solo-lettori`.
- Variabili (`src/ui/base.css`): colori `--nero`, `--bianco`, `--grigio`, `--grigio-chiaro` (solo
  linee), `--carta`, `--verde`, `--ambra`, `--rosso`, `--spento`; corpi `--t-micro`,
  `--t-piccolo`, `--t-tabella`, `--t-base`, `--t-campo`, `--t-medio`; spazi `--spazio-1` …
  `--spazio-8` (4, 8, 12, 16, 24, 32, 48, 64 px), `--margine`; `--tocco` (44 px), `--filo`,
  `--filo-nero`, `--anello` (fuoco), `--sopra-fisso` e `--sotto-fisso` (barre fisse).

## 8. Parti condivise delle schede

In `src/app/(interno)/_parti/` (D-028): componenti server che fanno da soli lettura e permessi
(uso: la scheda qui sopra). `legame` è uno tra `{ beneId }`, `{ operazioneId }`,
`{ cantiereId }`, `{ contattoId }`.

- **SezioneDocumenti** (`_parti/documenti/SezioneDocumenti.tsx`): i documenti legati e il modulo
  per caricarne. Props: `utente`, `legame`, `percorso` (la pagina da ridisegnare dopo un
  caricamento: `/` più lettere, cifre, `/`, `_`, `-`, massimo 200 caratteri), `titolo =
  "Documenti"`, `tipoPredefinito = "altro"` (tipi in `TIPI_DOCUMENTO`: visura, planimetria,
  preventivo, computo, sal, fattura, foto…), `carica = true` (`false` = solo elenco),
  `visibilita?: { cliente?, investitori? }` (caselle, solo per gli interni). Caricano
  amministratore, socio e collaboratore; fino a 4 MB dal server, fino a 50 MB con un link firmato
  (D-023). Un documento si apre da `/documenti/<id>/apri`.
- **Storico** (`_parti/Storico.tsx`): chi ha cambiato cosa e quando. Solo per gli interni, parte
  chiuso, salta le colonne tecniche. Props: `utente`, `tabella`, `rigaId`, `nomi = {}` (colonna →
  nome leggibile). Serve il trigger `registra_modifica` sulla tabella.
- **NoteAi** (`_parti/NoteAi.tsx`): le note di Claude, in sola lettura, dalla più vecchia. Props:
  `utente`, `legame`, `titolo = "Note AI"`.

Gli stessi dati in una funzione tua: `documentiDi` (`@/server/moduli/documenti`), `storicoDi`,
`noteAiDi`, `cambiTra` (`@/server/moduli/storico`).

Accanto, i pezzi senza dati né permessi che servono a più moduli (importali, non copiarli):

- **NomeImmobile** (`_parti/NomeImmobile.tsx`): codice e nome di un immobile, il codice porta alla
  scheda. Props: `beneId`, `codice`, `nome`, `collegamento = true` (`false` dove tutta la riga è già
  un collegamento).
- **Telefono** (`_parti/Telefono.tsx`): il numero come link `tel:`, il testo com'è se non è un
  numero. Props: `numero`, `grande = false` (il pulsante «Chiama»), `className?` (impaginato della pagina).
- **RiepilogoErrori** (`_parti/RiepilogoErrori.tsx`, client): in cima a un modulo, prende il fuoco e
  porta a ogni campo sbagliato (sezione 6, «Modulo»). Props: `stato`, `nomi`, `azioni?`, `tipo?`.
- `_parti/valori.ts`, funzioni pure provate in `valori.test.ts`: `idCampo(campo)` (l'id del campo,
  `campo-<nome>`) e `collegamentoTelefono(telefono)` (`tel:…`, o `null` se non è un numero).

## 9. Parametri e stime

```ts
import { calcolaRoi } from "@/conti";
import { gruppiDiEsempio, parametriInVigore } from "@/server/parametri";

const { parametri, esempio } = await comeUtente(utente, async (tx) => ({
  parametri: await parametriInVigore(tx), // in vigore oggi; parametriInVigore(tx, "AAAA-MM-GG") per un'altra data
  esempio: await gruppiDiEsempio(tx), // nomi leggibili dei gruppi ancora di esempio
}));
const risultato = calcolaRoi(input, parametri.conti);
```

`parametriInVigore(tx: Transazione, data?: string): Promise<ParametriInVigore>` dà `conti`
(`{ calcolo, vendite, imposte, maxVeloce, renovation }`, per `@/conti`), `aste` (`{ validiDal,
offertaMinima, ribasso }`; `offertaMinima` è una frazione del prezzo base), `diEsempio` (chiavi
dei gruppi ancora di esempio) e `grezzi` (ogni chiave con `{ valore, validoDal, esempio }`).
Gruppi: `calcolo`, `vendite`, `imposte`, `max_veloce`, `renovation`, `aste`, `conservazione`,
`societa` (`nomeGruppo(chiave)` dà il nome leggibile). Se manca un gruppo obbligatorio parte
`ParametriMancanti`, che `messaggioDa` spiega. I collaboratori non leggono i parametri (policy
solo interni): niente `parametriInVigore` nelle loro pagine.

Finché un gruppo è di esempio i numeri non sono veri. Il layout mostra già una striscia; accanto
ai conti ripetilo:
`{esempio.length > 0 && <Avviso tipo="attenzione" variante="striscia" titolo="Parametri di esempio">Valori di esempio per: {esempio.join(", ")}.</Avviso>}`.

Stime fiscali (imposte, IVA, utile netto, ROE netto): accanto `<EtichettaStima />`; nei testi
`TESTO_STIMA` (da `@/ui`) o `ETICHETTA_STIMA_FISCALE` (da `@/conti`), stesso testo. I risultati di
`@/conti` che sono stime portano `etichettaFiscale`; un `Kpi` stimato ha la prop `stima`. Mai nel
codice o nei documenti i valori veri dei parametri: il repository è pubblico.

## 10. Motore dei conti (@/conti)

**I conti passano tutti da qui** (ROI, imposte, vendite, cassa, rendimenti, fee): mai formule
nelle pagine o nel SQL. **`null` = mancante**: un dato `null` dà un controllo `dati_mancanti` e
un risultato `null`, mai uno zero inventato. I dati sbagliati non lanciano eccezioni: i problemi
stanno in `controlli: Controllo[]` (`{ codice, livello: "errore" | "avviso", messaggio,
scenario? }`) e `ciSonoErrori(controlli)` dice se fermarsi. Percentuali come frazioni, date
`'AAAA-MM-GG'`, arrotondamenti solo quando si mostra.

Tipi: `Importo` (`number | null`), `DataIso`, `Controllo`, `ParametriConti` e i suoi gruppi
(`ParametriCalcolo`, `ParametriVendite`, `ParametriImposte`, `ParametriMaxVeloce`,
`ParametriRenovation`). Sotto, `imposte`, `vendite`, `maxVeloce`, `renovation` = `parametri.conti.<gruppo>`.

Gli scenari sono di due specie (D-066). Il **Calcolo ROI** ne ha due: `ScenarioRoi` (`"target" |
"migliore"`), con `PerScenarioRoi<T>` e `ValoreScenariRoi<T>`; nelle schermate si chiamano TARGET e
BEST (`ETICHETTE_SCENARI_ROI`). Le stime per gli investitori ne hanno ancora tre: `Scenario`
(`"peggiore" | "target" | "migliore"`), con `PerScenario<T>` e `ValoreScenari<T>`.

| funzione | dà |
|---|---|
| `numeroValido(v)`, `statoNumero(v)` | `number \| null`; `"valido" \| "mancante" \| "non_valido"` |
| `arrotonda(v, decimali = 2)`, `arrotondaPerDifetto(v, multiplo)`, `arrotondaPerEccesso(v, multiplo)` | `number` |
| `centesimi`, `inCentesimi`, `daCentesimi`, `sommaImporti(valori)`, `ripartisciCentesimi(totale, pesi)`, `dividi(n, d)` | conti in centesimi; `dividi` dà `null` se non si può |
| `eDataIso`, `scomponiData`, `componiData`, `giorniNelMese`, `aggiungiMesi(data, mesi)`, `confrontaDate` | date |
| `SCENARI_ROI`, `perOgniScenarioRoi`, `espandiImportoRoi`, `eValorePerScenarioRoi`, `ugualeRoi`; `SCENARI`, `perOgniScenario`, `espandiImporto`, `eValorePerScenario`, `uguale` | scenari del Calcolo ROI (due); scenari a tre |
| `roiDa(utile, speseTotali)`, `annualizza(rendimento, mesi)`, `roeAnnuo(utile, cashOut, mesi)`, `utileNetto(utile, impostaUtile)`, `lavoriNonAnticipati(lavori, acconto)`, `oneriFinanziari(tassoAnnuo, capitale, mesi)` | formule base |
| `calcolaRoi(input, parametri.conti)` | `scenari` (`target`, `migliore`), `vendite`, `offertaMax`, `prezzoLimite`, `esito`, `obiettivi`, `controlliFoglio`, `parametri` (quelli usati), `controlli`, `etichettaFiscale` |
| `esitoDaRoi(roi, { roiOffertaMax, roiPrezzoLimite })`, `ETICHETTE_ESITO` | `in_target`, `borderline`, `sotto_target` (sul TARGET, D-066); PASSA, BORDERLINE, SOTTO TARGET |
| `parametriDelCalcolo(predefiniti, scritti, opzioni?)` | `{ usati, problemi }`: i parametri di un calcolo sopra i predefiniti (D-068) |
| `calcolaImposteAcquisto({ regime, prezzo, renditaCatastale }, imposte)`, `imposteSulPrezzo(regime, rendita, imposte)` | `RisultatoImposte` (`totale`, `avvisi`…); le imposte come retta sul prezzo |
| `calcolaVendite(unita, vendite)`, `prezzoMigliore(prezzo, vendite)` (lo stesso di `prezzoListino`) | `RisultatoVendite` (TARGET e BEST per unità); `number` |
| `calcolaPreventivo(input, parametri.conti)` | il foglio «Calcolo ROI preventivo»: `scenari`, `esito`, `controlli` |
| `calcolaCessionePreliminare(input, cessione, parametri.conti)` | `{ attiva, conto, scenari, controlli }`: per scenario il blocco della cessione e `seSalta` (D-069) |
| `calcolaMaxVeloce(input, maxVeloce)`, `formulaMaxVeloce(dati)` | `RisultatoMaxVeloce`; `number` |
| `triageAsta({ offertaMinima, prezzoLimite, ribasso? })` | `colore` (`verde`, `giallo`, `grigio`, `nd`), `ribassiNecessari`, `offertaMinimaAlRientro`… |
| `offertaMinimaDaBase(base, frazione)`, `baseDopoRibasso(base, ribasso)`, `offertaMinimaDopoRibassi(minima, ribasso, n)`, `prossimoEsperimento(dati)` | conti di legge di un esperimento d'asta, frazioni dai parametri (`number \| null`; `{ base, minima }`) |
| `analizzaEsitoAsta(esito)`, `statisticheEsitiAste(esiti)`, `euroMqAllaMinima(offertaMinima, mq)`, `mediana(valori)` | esiti delle aste |
| `vociListino(renovation)`, `feeProjectManagement(budgetLavori, renovation)`, `feeNetta(fee, pagati)`, `tranche(importo, percentuali)`, `totaliConIva(imponibile, aliquotaIva)` | Renovation |
| `feeProgrammaInvestitori(prezzoVenditaFinale, renovation)`, `compensoPartner(dati, renovation)`, `rientraNeiMesi(dataSegnalazione, dataFee, mesi)` | fee e partner |
| `ripartisciOperazione({ cassaFinale, partecipanti })` | `righe`, `utile`, `perditaTotale`, `controlli` (formule: `FORMULE_PARTECIPAZIONE`) |
| `effettoBanca(movimento)`, `saldiPerSalvadanaio(movimenti, salvadanai?)`, `quadratura(saldi, saldoBanca)`, `statoSalvadanaioOperazione(salvadanaio, movimenti)`, `chiHaMessoCosa(movimenti, salvadanai)`, `validaMovimento(movimento, salvadanai?)` | cassa e salvadanai (D-008) |
| `pianoPrestito(input)`, `rendimentoDaImporti(capitale, ricevuto, mesi)`, `rendimentoPosizione(posizione)` | investitori |
| `calcolaConsuntivo(input, { impostaUtile }, previsione?)` | consuntivo e scostamenti |
| `controllaParametriCalcoloRoi(p)`, `controllaParametriMaxVeloce(p)`, `controllaParametriRenovation(p)`, `scegliInVigore(storico, data)`, `completaParametriImposte(imposte)` | parametri |

Costanti: `CANALI`, `REGIMI_ACQUISTO`, `NOMI_REGIMI`, `VOCI_SPESA`, `NOMI_VOCI_SPESA`,
`VOCI_ALTRI_COSTI`, `NOMI_ALTRI_COSTI`, `VOCI_PREVENTIVO`, `NOMI_VOCI_PREVENTIVO`, `TIPI_MOVIMENTO`,
`PERIODICITA_INTERESSI`, `RIBASSI_MASSIMI`, `MESI_MASSIMI_PRESTITO`, `TASSO_ANNUO_MASSIMO`,
`PARAMETRI_ESEMPIO` (solo per le prove: le pagine usano i parametri in vigore).

## 11. Nomi e codici

- **Immobili** (`public.beni`, D-004): `codice` breve come «ML-031» (due lettere, trattino, tre
  cifre o più): ML mercato libero, AS asta, RR cliente Renovation, IM gli altri. Lo assegna il
  database alla creazione e non cambia più. `nome` = `public.nome_bene(comune, via, civico,
  interno, zona)`, per esempio «Città Esempio - Via delle Prove 1 (Centro)»; senza via né civico
  «senza indirizzo». Il trigger lo ricalcola quando cambia l'indirizzo.
- **Operazioni** (D-005): `codice` e `nome` del loro immobile. **Cantieri**: `codice`
  dell'immobile (il secondo sullo stesso immobile aggiunge «/2») e il suo `nome`.
- **Contatti**: nessun codice; si mostra `nome` col link a `/rubrica/<id>`. Il telefono è un link
  `tel:`: `collegamentoTelefono(telefono)` (`_parti/valori.ts`), `<Telefono numero={…} />`
  (`_parti/Telefono.tsx`).
- Un immobile si mostra con codice e nome insieme, il codice è il link alla scheda:
  `<NomeImmobile beneId={…} codice={…} nome={…} />` (`_parti/NomeImmobile.tsx`). La scheda
  `/immobili/<id>` accetta anche il codice (`/immobili/ML-031`).
- **Un link per riga.** Quando la riga di una tabella porta già a una scheda (`<Tabella
  collegamento={…}>`: la cella principale copre la riga), il codice dell'immobile non è un
  secondo link dentro la riga: si mostra senza, con `<NomeImmobile … collegamento={false} />`. Il
  link all'immobile lo dà la scheda di arrivo: `<NomeImmobile>` col link nel sopratitolo (e, se
  serve, una voce del menu «Apri l'immobile»). Se la riga non porta da nessuna parte, il codice
  resta il link. Lo stesso negli elenchi fatti a mano: se tutta la voce è un link (il calendario
  delle aste), il codice dentro è testo. Oggi: Pipeline e Archivio (riga → immobile), Lotti vivi,
  Censimento ed Esiti delle aste (riga → lotto o esito), Calcoli ROI (riga → calcolo) mostrano il
  codice senza link; Da chiamare e la scelta dell'immobile in Nuovo calcolo (righe senza link) lo
  tengono come link.
- Indirizzi delle schede: `indirizzoDi(tipo, id)` da `@/server/ricerca` (`/immobili/<id>`,
  `/operazioni/<id>`, `/cantieri/<id>`, `/rubrica/<id>`, `/documenti/<id>`, `/fatture/<id>`).
- Doppioni: confronta il nome calcolato (`nome = public.nome_bene(${comune}, …)`), non i pezzi.
  Per gli annunci del mercato la regola c'è già, comune al gestionale e allo strumento MCP:
  `cercaDoppione` e `trovaOCreaContatto` in `src/server/annunci.ts` (con la transazione di chi chiama).
- **Note mie** (D-006): colonna `beni_riservati.note_mie` (fino a 8.000 caratteri; migrazione
  0030, una riga per bene con la stessa chiave). Dal web le scrive solo l'amministratore (il
  trigger `proteggi_note_mie` ferma gli altri, Claude e automazioni comprese); i soci le leggono.
  Nella stessa tabella offerta max, prezzo limite, la loro fonte e la data: dati che solo gli
  interni leggono (collaboratori e clienti leggono i beni dei loro cantieri, non questi). Si
  leggono con `CON_RISERVATI` e si scrivono con `scriviMax`, `scriviNoteMie`, `aggiungiNoteMie`
  di `src/server/beni-riservati.ts`, che tengono le precedenze tra max veloce, Calcolo ROI e max
  scritto a mano.
- **Colonne interne in tabelle che legge un esterno**: la RLS sceglie le righe, non le colonne.
  Una nota, una valutazione o un dato di altre persone che un collaboratore, un investitore o un
  cliente non deve leggere non sta nella riga che legge: sta in una tabella accanto, con la
  stessa chiave e solo per gli interni (`posizioni_note`, `flussi_note`, `beni_riservati`). Lo
  storico della scheda le comprende: `<Storico tabella={["posizioni", "posizioni_note"]} …/>`.
- **Note AI**: tabella `public.note_ai`, legata a uno solo tra `bene_id`, `operazione_id`,
  `cantiere_id`, `contatto_id`; `testo` (1–4.000), `autore`, `creato_il`. Le scrive Claude dal
  canale MCP; sul web si leggono con `<NoteAi>`.

## 12. Prove

Ogni file di `test/db/moduli/` ha il suo Postgres in memoria (PGlite, circa 2 s) con tutte le
migrazioni e i dati finti di `test/db/aiuto.ts`. Le scritture restano per tutto il file: fai prove
che non dipendono dall'ordine, o usa dati tuoi.

```ts
// test/db/moduli/esempio.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { elencoBeni, salvaZona, type FiltriBeni } from "@/server/moduli/esempio";
import { BENI, come } from "../aiuto";
import { chiudiModuli, preparaModuli, utenteDiProva } from "./aiuto-moduli";

let pg: PGlite;
beforeAll(async () => {
  ({ pg } = await preparaModuli());
});
afterAll(chiudiModuli);

const TUTTI: FiltriBeni = { ordina: "codice", verso: "asc", pagina: 1, perPagina: 200 };

describe("elenco: ognuno vede solo ciò che può", () => {
  it("il socio vede tutto, il tecnico solo l'immobile del suo cantiere", async () => {
    expect((await elencoBeni(utenteDiProva("socio"), TUTTI)).righe.map((r) => r.id)).toEqual(expect.arrayContaining(Object.values(BENI)));
    expect((await elencoBeni(utenteDiProva("tecnico"), TUTTI)).righe.map((r) => r.id)).toEqual([BENI.clienteA]);
  });
  it("l'investitore, e il socio senza secondo fattore, non vedono niente", async () => {
    expect((await elencoBeni(utenteDiProva("investitore"), TUTTI)).totale).toBe(0);
    expect((await elencoBeni(utenteDiProva("socio", { aal: "aal1" }), TUTTI)).totale).toBe(0);
  });
  it("cerca a parole", async () => {
    expect((await elencoBeni(utenteDiProva("socio"), { ...TUTTI, testo: "prove" })).righe.map((r) => r.id)).toEqual([BENI.mercato]);
  });
});

describe("scrittura della zona", () => {
  it("il socio scrive e il nome si aggiorna da solo", async () => {
    const esito = await salvaZona(utenteDiProva("socio"), BENI.mercato, "Zona Finta");
    expect(esito.codice).toMatch(/^ML-\d{3}$/);
    expect(esito.nome).toContain("(Zona Finta)");
    const letto = await come<{ zona: string }>(pg, "admin", "select zona from public.beni where id = $1", [BENI.mercato]);
    expect(letto.righe[0]?.zona).toBe("Zona Finta");
  });
  it("chi non può scrivere riceve non_trovato", async () => {
    await expect(salvaZona(utenteDiProva("tecnico"), BENI.clienteA, "Altra")).rejects.toMatchObject({ codice: "non_trovato" });
    await expect(salvaZona(utenteDiProva("admin", { aal: "aal1" }), BENI.mercato, "Altra")).rejects.toMatchObject({ codice: "non_trovato" });
  });
});
```

- `preparaModuli(): Promise<{ pg, database }>` crea il database e lo fa usare a `comeUtente`;
  `chiudiModuli()` lo chiude.
- `utenteDiProva(chi, { aal?, canale? } = {}): Utente`: un utente vero del database di prova,
  canale `web`. Entra come entrerebbe in produzione: in `aal2` chi ha un'app di autenticazione
  (`admin`, `socio`, `investitore`, `disattivato`), con la sola password (`aal1`) gli altri.
- `come<T>(pg, chi, testo, parametri = [], opzioni = {})` → `{ righe, toccate, errore, codice }`:
  SQL diretto come `chi` (anche `"anon"` o `"servizio"`), poi annulla tutto. `comeEConferma(…)`
  conferma: serve a preparare i dati. Le opzioni: `aal` (di norma `aal2`), `canale`,
  `secondaVerifica` (`"attiva"`, `"assente"`, `"taciuta"`: che cosa dice il server dell'app della
  persona; di norma `attiva` con `aal2` e `assente` con `aal1`), `tokenSupabase`.
- `valoriAmmessi(pg, tabella, colonna): Promise<string[]>` (da `./aiuto-moduli`): i valori ammessi
  dal vincolo check della colonna, letti da `pg_constraint`, in ordine. Per la prova «i valori del
  codice sono quelli dei vincoli del database», senza copiarla:
  `expect(await valoriAmmessi(pg, "annunci", "stato")).toEqual([...STATI].sort())`.

I dati finti di `test/db/aiuto.ts` (usa le chiavi, mai uuid scritti a mano):

| costante | chiavi |
|---|---|
| `UTENTI` | `admin` (`eAdmin`), `socio`, `tecnico`, `direttore`, `impresa` (collaboratori del cantiere A), `tecnico_b` (del B), `investitore`, `investitore2`, `cliente` (cantiere A), `cliente2` (B), `disattivato` (socio spento), `estraneo` (senza profilo) |
| `CONTATTI` | i contatti di quegli utenti, più `impresa2`, `agente`, `partner`, `delegato` |
| `BENI` | `mercato` (ML, Via delle Prove 1), `asta` (AS), `operazione` (di O1 e del cantiere C), `clienteA` (RR, cantiere A), `clienteB` (cantiere B), `operazione2` (di O2) |
| `OPERAZIONI`, `CANTIERI` | `o1` (in lavori), `o2` (acquistata); `a` (di `cliente`: tecnico, direttore, impresa), `b` (di `cliente2`: tecnico_b), `c` (di O1, nessuno assegnato) |
| `POSIZIONI` | `socioO1`, `investitoreO1` (quote in O1), `investitore2O2` (prestito in O2), `investitoreBozzaO2` (prestito in bozza) |
| `SAL`, `SALVADANAI` | `aImpresa` (A, approvato), `aImpresa2` (A, bozza), `bImpresa2` (B, presentato); `socio`, `investitore`, `o1`, `o2` |

Cosa provare, per ruolo: `socio` (o `admin`) in `aal2` legge e scrive ciò che il modulo
promette; `socio` e `admin` con `{ aal: "aal1" }` non leggono niente (update `non_trovato`,
insert `permesso`), e nemmeno `investitore` con `{ aal: "aal1" }`, che ha l'app attiva e non ha
ancora scritto il codice; un investitore non vede mai i dati dell'altro (`investitore` contro
`investitore2`); i collaboratori vedono solo i cantieri assegnati (`tecnico` A, `tecnico_b` B,
nessuno C) e un'impresa solo i suoi preventivi, SAL e pagamenti; i clienti solo i loro cantieri;
`disattivato` ed `estraneo` niente.

Funzioni pure: prove unitarie accanto al file (`src/app/(interno)/esempio/_lib/conti.test.ts`),
con `import { describe, expect, it } from "vitest";`.

Righe d'esempio: sempre di fantasia, nella forma delle celle del foglio (D-075). Nelle prove, nei
commenti, nei testi d'aiuto e nei documenti non entrano immobili, annunci, lotti, procedure,
persone, agenzie, telefoni o importi presi da un foglio: per i collegamenti usa
`https://esempio-annunci.it/…` e `https://aste.esempio.test/…`, per i nomi «Via delle Prove»,
«Agenzia delle Prove», «Custode Finto». `src/riservatezza.test.ts` ferma i collegamenti alla
pagina di un annuncio o di un lotto su un portale; il resto lo guardi tu.

Il giro delle pagine (`e2e/giro.ts`, `e2e/giro.spec.ts`, `e2e/telefono.spec.ts`) apre nel
browser ogni pagina raggiungibile dal menu, una per forma di indirizzo, partendo da ogni voce del
menu, dal computer (1280 px) e dal telefono: risposta sotto 400, un `h1`, nessun errore del
browser o del server, nessuna violazione della CSP, niente scorrimento di lato. Il tetto è di 400
pagine (`massimo` di `giro()`), e la prova chiede che non resti nessuna forma di pagina da aprire
(`rimaste` vuoto; D-057). Le prove con Vitest non aprono le pagine: un errore che si vede solo dal
server vero lo trova il giro. Lo lancia l'integrazione della coppia, non tu. Perché passi: ogni
pagina ha `IntestazionePagina` (l'`h1`), niente `style`, tabelle
larghe con `larga`, `notFound()` solo per id sbagliati o righe invisibili; quando il tuo modulo
arriva, l'integrazione toglie il suo prefisso da `NON_ANCORA` in `e2e/giro.ts`.

## 13. Comandi

Tutti da `gestionale/` (le prove cercano le migrazioni in `../supabase`). Altri agenti lavorano
in parallelo: controlla solo i tuoi percorsi.

```bash
# tipi, solo i tuoi file (incrementale: pochi secondi dopo la prima volta)
npx tsc --noEmit -p . 2>&1 | grep -F -e "src/app/(interno)/esempio" -e "src/server/moduli/esempio" -e "test/db/moduli/esempio" | head -40
npx eslint "src/app/(interno)/esempio" src/server/moduli/esempio.ts test/db/moduli/esempio.test.ts
npx vitest run test/db/moduli/esempio.test.ts      # prove sul database, circa 5 s
npx vitest run "src/app/(interno)/esempio"         # prove delle funzioni pure
```

Nessuna riga da `grep` = nessun errore nei tuoi file; gli errori di tsc in file altrui non sono
tuoi. Da non lanciare: `next build`, `next dev`, `npm run demo`, `npm run prova:e2e`
(Playwright), `npm run controlla` e `npm run prova` interi (lenti, e falliscono per i lavori in
corso di altri), `git commit`, `git push`.

## 14. Lavorare in poche chiamate

- Leggi questa guida a pezzi (`grep -n '^#'`, poi `sed -n`); non rileggere ciò che hai già letto.
- Più file in una chiamata (`cat a.ts b.ts c.ts`); per una firma basta `grep -n "export function" file.ts`.
- Filtra le uscite: `| head -40`, `| tail -20`, `grep -n`.
- Per una forma guarda un modulo vero: `mercato` (elenco, azioni, comandi di riga), `immobili`
  (scheda, Note mie), `cantieri` (ruoli esterni), `aste` (permessi nelle prove).
- Scrivi ogni file per intero in una volta, poi tutti i controlli in un comando solo:

```bash
cd gestionale && npx tsc --noEmit -p . 2>&1 | grep -F esempio | head -30; npx eslint "src/app/(interno)/esempio" src/server/moduli/esempio.ts test/db/moduli/esempio.test.ts; npx vitest run test/db/moduli/esempio.test.ts 2>&1 | tail -15
```

- Correggi ciò che è uscito e ripeti lo stesso comando una volta.
- Nel resoconto: file scritti, controlli passati, cambi che servirebbero fuori dal perimetro.
