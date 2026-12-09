# Schema XSD della fattura elettronica (FatturaPA)

Lo schema con cui `valida.ts` controlla ogni fattura prima dell'invio allo SDI.

| File | Che cosa | SHA-256 |
|---|---|---|
| `Schema_VFPR12_v1.2.3.xsd` | Schema FatturaPA **1.2.3** (formati FPR12 e FPA12) dell'Agenzia delle Entrate | `152944f6eef9f5d69ef6e955ee173b32142b00a8c1c5222fc97dfab5910e8a8c` |
| `xmldsig-core-schema.xsd` | Schema della firma XML del W3C, importato dallo schema FatturaPA | `35cf8197da812c85e40d57891b35c94187569ed474a2dac813ce5090dafcd35c` |

- **Versione:** schema 1.2.3, in vigore dal 1° aprile 2025 (Allegato A alle specifiche tecniche 1.9,
  specifiche del formato FatturaPA 1.4). Rispetto alla 1.2.2 aggiunge il tipo documento `TD29` e il
  regime fiscale `RF20`.
- **Scaricati il:** 07/12/2026. Confronto con la copia indipendente della 1.2.2: 09/12/2026.
- **Da ricontrollare:** appena fatturapa.gov.it è raggiungibile, scaricare lo schema ufficiale e
  confrontarne l'impronta con quella della tabella (passi più sotto). Finché non è fatto, questi
  file sono copie pubbliche confrontate fra loro, non file presi alla fonte.
- **I file sono copie esatte, da non modificare.** L'import di xmldsig punta all'indirizzo del W3C:
  `valida.ts` lo fa puntare al file locale solo in memoria, al momento della validazione.
  `.gitattributes` impedisce a git di cambiare i fine riga (lo schema ufficiale ha CRLF e BOM).
- **Licenze:** lo schema FatturaPA è un documento pubblico dell'Agenzia delle Entrate; xmldsig è
  distribuito con la W3C Software License, richiamata nel file stesso.

## Da dove vengono

I siti ufficiali (fatturapa.gov.it, agenziaentrate.gov.it, w3.org) non erano raggiungibili dalla rete
in cui è stato fatto il lavoro. I file vengono da copie pubbliche, confrontate fra loro.

Schema FatturaPA 1.2.3, da due fonti:

1. <https://raw.githubusercontent.com/nicorini/fattura-elettronica-ts/main/specs/fatturapa-1.2.3/Schema_VFPR12_v1.2.3.xsd>
   (libreria fattura-elettronica-ts, che lo dichiara copia esatta di
   <https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Schema_VFPR12_v1.2.3.xsd>,
   con la stessa impronta riportata qui sopra). È il file salvato qui.
2. <https://raw.githubusercontent.com/invopop/gobl.fatturapa/main/schemas/FatturaPA_v1.2.3.xsd>
   (libreria gobl.fatturapa di Invopop). Differisce solo nella riga 8, dove Invopop ha cambiato
   l'indirizzo dell'import di xmldsig in un file locale: rimessa la riga originale, l'impronta
   coincide byte per byte con la fonte 1.

Le due fonti però potrebbero non essere indipendenti: la libreria della fonte 1 è recente (il
pacchetto npm `fattura-elettronica-ts` è stato pubblicato la prima volta il 05/11/2026) e potrebbe
aver preso il file dalla fonte 2, che ha gli stessi fine riga (CRLF) e lo stesso BOM. Che le due copie
coincidano dice che sono lo stesso file, non che sia quello dell'Agenzia.

Per questo c'è un terzo confronto, con una fonte davvero indipendente e molto più vecchia: la copia
della versione **1.2.2** nel repository della comunità Odoo Italia (OCA), ramo 12.0:
<https://raw.githubusercontent.com/OCA/l10n-italy/12.0/l10n_it_fatturapa/bindings/xsd/Schema_del_file_xml_FatturaPA_versione_1.2.2.xsd>
(SHA-256 `56dd2dc2accdbc3b991c614abf06508e801d99a4b5c93f48df707a376a2dc3f0`). Messi i due file con
gli stessi fine riga e senza BOM, le sole differenze sono quelle attese dalla 1.2.2 alla 1.2.3:

- la versione (attributo `version` e testo della documentazione iniziale);
- il nuovo tipo documento `TD29`;
- il nuovo regime fiscale `RF20` (e `RF18` spostato prima di `RF19`);
- il testo della documentazione di `TD20`;
- spazi in due righe vuote.

Elementi, tipi, lunghezze, pattern ed elenchi di valori sono per il resto identici, e anche la riga
dell'import di xmldsig coincide.

`xmldsig-core-schema.xsd`, da tre fonti con la stessa impronta:

1. <https://raw.githubusercontent.com/nicorini/fattura-elettronica-ts/main/specs/fatturapa-1.2.3/xmldsig-core-schema.xsd>
   (copia dichiarata di <https://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd>).
   È il file salvato qui.
2. <https://raw.githubusercontent.com/invopop/gobl.fatturapa/main/schemas/xmldsig-core.xsd>
3. il pacchetto npm `fatturapa` 0.1.5, file `resources/xmldsig-core-schema.xsd`
   (<https://registry.npmjs.org/fatturapa/-/fatturapa-0.1.5.tgz>).

## Come sostituirli con quelli ufficiali

1. Dalla pagina <https://www.fatturapa.gov.it/it/norme-e-regole/documentazione-fattura-elettronica/formato-fatturapa/>
   scarica lo schema XSD in vigore per le fatture ordinarie (FPR12) e lo schema xmldsig da
   <https://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd>.
2. Calcola le impronte: `sha256sum *.xsd` (su Mac: `shasum -a 256 *.xsd`).
   Se la versione è ancora la 1.2.3 e l'impronta coincide con quella della tabella, i file sono già
   quelli ufficiali e non c'è altro da fare.
3. Se la versione è nuova: metti qui il nuovo schema (il nome deve cominciare con `Schema_VFPR12`) e
   togli quello vecchio. `valida.ts` usa l'unico file `Schema_VFPR12*.xsd` che trova nella cartella.
4. Aggiorna la tabella qui sopra: versione, data, fonte, impronte. La prova `schema.test.ts`
   controlla che le impronte scritte qui siano quelle dei file presenti.
5. Esegui le prove: `npx vitest run src/server/fatturapa` dalla cartella `gestionale`.
   Se una nuova versione aggiunge codici (tipi documento, nature, regimi) o elementi, vanno aggiunti
   anche negli elenchi del controllo di ripiego (`strutturale.ts`) e, se il gestionale li deve usare,
   in `tipi.ts`.

## Dove li cerca `valida.ts`

Nella cartella indicata da `FATTURAPA_CARTELLA_SCHEMA`, se c'è, altrimenti in
`src/server/fatturapa/schema` a partire dalla cartella da cui parte il server (`gestionale`).
Se non trova lo schema:

- **in produzione** (`NODE_ENV=production`) `validaFatturaPA` lancia un errore: una fattura va allo
  SDI solo dopo il controllo con lo schema ufficiale;
- **in sviluppo e nelle prove** fa il controllo strutturale di ripiego (`strutturale.ts`), più
  limitato, e lo dice nel risultato con `schemaUfficiale: false`.

L'opzione `ripiegoSenzaSchema` di `validaFatturaPA` cambia questo comportamento caso per caso.

Next.js non copia da solo questi file nel pacchetto del server, perché si leggono da disco al momento
della validazione: `next.config.ts` li include con `outputFileTracingIncludes` per la pagina
`/fatture`. Se la validazione si fa anche da altre route (sottopagine come `/fatture/[id]`, una route
per le notifiche dell'intermediario), la chiave va allargata, per esempio a `/fatture/**`; se mancano,
in produzione l'errore di `validaFatturaPA` lo dice subito.

`FATTURAPA_CARTELLA_SCHEMA` si legge direttamente da `process.env`: non è ancora tra le variabili di
`src/server/ambiente.ts` né in `.env.example`, da aggiungere lì se la si usa.
