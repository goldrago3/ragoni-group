# Schema XSD della fattura elettronica (FatturaPA)

Lo schema con cui `valida.ts` controlla ogni fattura prima dell'invio allo SDI.

| File | Che cosa | SHA-256 |
|---|---|---|
| `Schema_VFPR12_v1.2.3.xsd` | Schema FatturaPA **1.2.3** (formati FPR12 e FPA12) dell'Agenzia delle Entrate | `152944f6eef9f5d69ef6e955ee173b32142b00a8c1c5222fc97dfab5910e8a8c` |
| `xmldsig-core-schema.xsd` | Schema della firma XML del W3C, importato dallo schema FatturaPA | `35cf8197da812c85e40d57891b35c94187569ed474a2dac813ce5090dafcd35c` |

- **Versione:** schema 1.2.3, in vigore dal 1° aprile 2025 (Allegato A alle specifiche tecniche 1.9,
  specifiche del formato FatturaPA 1.4). Rispetto alla 1.2.2 aggiunge il tipo documento `TD29` e il
  regime fiscale `RF20`.
- **Scaricati il:** 07/12/2026.
- **I file sono copie esatte, da non modificare.** L'import di xmldsig punta all'indirizzo del W3C:
  `valida.ts` lo fa puntare al file locale solo in memoria, al momento della validazione.
  `.gitattributes` impedisce a git di cambiare i fine riga (lo schema ufficiale ha CRLF e BOM).
- **Licenze:** lo schema FatturaPA è un documento pubblico dell'Agenzia delle Entrate; xmldsig è
  distribuito con la W3C Software License, richiamata nel file stesso.

## Da dove vengono

I siti ufficiali (fatturapa.gov.it, agenziaentrate.gov.it, w3.org) non erano raggiungibili dalla rete
in cui è stato fatto il lavoro. I file vengono da copie pubbliche, confrontate fra loro.

Schema FatturaPA 1.2.3, da due fonti indipendenti:

1. <https://raw.githubusercontent.com/nicorini/fattura-elettronica-ts/main/specs/fatturapa-1.2.3/Schema_VFPR12_v1.2.3.xsd>
   (libreria fattura-elettronica-ts, che lo dichiara copia esatta di
   <https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Schema_VFPR12_v1.2.3.xsd>,
   con la stessa impronta riportata qui sopra). È il file salvato qui.
2. <https://raw.githubusercontent.com/invopop/gobl.fatturapa/main/schemas/FatturaPA_v1.2.3.xsd>
   (libreria gobl.fatturapa di Invopop). Differisce solo nella riga 8, dove Invopop ha cambiato
   l'indirizzo dell'import di xmldsig in un file locale: rimessa la riga originale, l'impronta
   coincide byte per byte con la fonte 1.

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
Se non trova lo schema non si ferma: fa il controllo strutturale di ripiego (`strutturale.ts`),
più limitato, e lo dice nel risultato con `schemaUfficiale: false`.

In produzione Next.js non copia da solo questi file nel pacchetto del server: va aggiunto in
`next.config.ts` qualcosa come
`outputFileTracingIncludes: { "/**": ["./src/server/fatturapa/schema/*.xsd"] }`, e conviene
controllare che le fatture inviate siano state validate con `schemaUfficiale: true`.
