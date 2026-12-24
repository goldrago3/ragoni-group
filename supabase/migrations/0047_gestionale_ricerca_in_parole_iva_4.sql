-- Ragoni Group · Gestionale, due cose che fin qui completava il codice e che stanno meglio nel
-- database: il regime d'acquisto «Impresa IVA 4%» tra i parametri delle imposte, e i risultati
-- della ricerca in parole (D-074).
--
-- Il numero. La 0041 è l'ultima migrazione scritta prima di questa. I numeri 0042, 0043 e 0045
-- erano tenuti da D-046 per area del cliente, importazione e sito, costruiti fin qui senza
-- migrazioni; la 0044 e la 0046 per le loro integrazioni. Questa è scritta dopo e ridefinisce una
-- vista della 0041: prende il primo numero dopo quelli tenuti, così gira per ultima. Da qui in
-- poi quei numeri non si usano più: la prossima migrazione è la 0048 (D-074).
--
-- 1. Imposte d'acquisto: «Impresa IVA 4%».
--    Il foglio del Calcolo ROI ha cinque regimi d'acquisto; i parametri iniziali (0011) ne hanno
--    quattro, e il quinto lo ricava il motore dei conti quando legge (regolaDelRegime, in
--    gestionale/src/conti/parametri.ts): la regola di «Impresa IVA 10%» con l'IVA al 4%, stesse
--    imposte fisse. Qui la stessa regola diventa un dato: una versione nuova del gruppo «imposte»,
--    uguale a quella in vigore oggi più il regime che manca.
--    - I parametri non si modificano mai (0004): si aggiunge una versione. Ha la stessa data di
--      validità e lo stesso «esempio» di quella da cui nasce, e un'ora di creazione più tarda:
--      tra due versioni con la stessa data vale l'ultima scritta (parametro(), 0004).
--    - Il regime nasce dalla regola di «Impresa IVA 10%» che c'è nel database, non da valori
--      scritti qui: chi avesse già cambiato le imposte fisse ritrova le sue.
--    - Non aggiunge niente se il regime c'è già, se manca «Impresa IVA 10%» o se del gruppo
--      «imposte» non c'è nessuna versione in vigore: rifarla non crea doppioni.
--    - Le altre versioni (più vecchie, o con una data d'inizio futura) restano come sono. Il
--      motore continua a ricavare il regime dove manca, quindi i conti danno lo stesso risultato
--      prima e dopo.
--    Come tutte le imposte d'acquisto è una stima, da validare col commercialista.
--
-- 2. Ricerca globale (vista ricerca_globale, dall'ultima versione: 0041).
--    Il dettaglio di immobili, operazioni, cantieri, persone e documenti usciva com'è salvato
--    («in_lavori», «agente, impresa», «avviso_vendita») e lo metteva in chiaro la pagina. Ora
--    esce in parole già da qui, come usciva già per fatture, offerte e incarichi:
--    - immobili: il canale («Mercato libero»);
--    - operazioni e cantieri: lo stato («In lavori», «In corso»);
--    - persone: le categorie con il loro nome, nell'ordine della rubrica e senza ripetizioni
--      («Agente immobiliare, Impresa»); chi non ha categorie non ha dettaglio (null, prima era
--      un testo vuoto);
--    - documenti: il tipo («Avviso di vendita»).
--    Le parole sono le stesse del gestionale: NOMI_CANALI, NOMI_STATI_OPERAZIONE e
--    NOMI_STATI_CANTIERE (immobili/valori.ts), CATEGORIE e NOMI_CATEGORIE (rubrica/valori.ts),
--    NOMI_TIPI_DOCUMENTO (server/documenti.ts). Che coincidano lo controlla la prova
--    gestionale/test/db/ricerca.test.ts, valore per valore: chi aggiunge un valore a uno di quegli
--    elenchi lo aggiunge anche qui, in una migrazione nuova. Un valore che la vista non conosce
--    esce com'è salvato.
--    Fatture, offerte e incarichi restano come nella 0041. La vista resta security_invoker (chi
--    cerca trova solo le righe che la RLS gli dà), con le stesse tabelle e le stesse colonne,
--    nello stesso ordine e dello stesso tipo: create or replace view non può cambiarle.
--
-- Nessuna tabella, funzione, policy o grant nuovi. Prove: gestionale/test/db/parametri.test.ts e
-- gestionale/test/db/ricerca.test.ts.

-- ---------------------------------------------------------------------------------------
-- 1. Imposte d'acquisto: «Impresa IVA 4%»
-- ---------------------------------------------------------------------------------------

insert into public.parametri (chiave, valore, valido_dal, esempio, nota, creato_il)
select v.chiave,
  jsonb_set(
    v.valore,
    '{regimi,impresa_iva_4}',
    (v.valore #> '{regimi,impresa_iva}') || jsonb_build_object(
      'descrizione', 'IVA 4% sul prezzo, più registro, ipotecaria e catastale fisse',
      'iva', 0.04
    )
  ),
  v.valido_dal,
  v.esempio,
  'Aggiunto il regime «Impresa IVA 4%»: la regola di «Impresa IVA 10%» con l''IVA al 4%. Stima, da validare col commercialista.',
  -- Più tarda della versione da cui nasce, anche se fossero scritte nella stessa transazione.
  greatest(clock_timestamp(), v.creato_il + interval '1 millisecond')
from (
  select p.chiave, p.valore, p.valido_dal, p.esempio, p.creato_il
  from public.parametri p
  where p.chiave = 'imposte' and p.valido_dal <= current_date
  order by p.valido_dal desc, p.creato_il desc
  limit 1
) v
where jsonb_typeof(v.valore #> '{regimi,impresa_iva}') = 'object'
  and coalesce(jsonb_typeof(v.valore #> '{regimi,impresa_iva_4}'), 'null') = 'null';

-- ---------------------------------------------------------------------------------------
-- 2. Ricerca globale: il dettaglio in parole
-- ---------------------------------------------------------------------------------------

create or replace view public.ricerca_globale with (security_invoker = true) as
  select 'bene'::text as tipo, b.id, b.codice, b.nome as titolo,
    case b.canale
      when 'mercato' then 'Mercato libero'
      when 'asta' then 'Asta'
      when 'cliente' then 'Cliente di Ragoni Renovation'
      when 'altro' then 'Altro'
      else b.canale end as dettaglio,
    b.testo_ricerca, b.aggiornato_il
  from public.beni b
  union all
  select 'operazione', o.id, o.codice, o.nome,
    case o.stato
      when 'da_offrire' then 'Da offrire'
      when 'offerta_fatta' then 'Offerta fatta'
      when 'accettata' then 'Accettata'
      when 'acquistata' then 'Acquistata'
      when 'in_lavori' then 'In lavori'
      when 'in_vendita' then 'In vendita'
      when 'chiusa' then 'Chiusa'
      when 'abbandonata' then 'Abbandonata'
      else o.stato end,
    o.testo_ricerca, o.aggiornato_il
  from public.operazioni o
  union all
  select 'cantiere', c.id, c.codice, c.nome,
    case c.stato
      when 'preparazione' then 'In preparazione'
      when 'in_corso' then 'In corso'
      when 'sospeso' then 'Sospeso'
      when 'chiuso' then 'Chiuso'
      else c.stato end,
    c.testo_ricerca, c.aggiornato_il
  from public.cantieri c
  union all
  -- Le categorie nell'ordine della rubrica (CATEGORIE in rubrica/valori.ts), ognuna una volta.
  select 'contatto', k.id, null, k.nome,
    (select string_agg(n.nome, ', ' order by n.posto)
      from (values
        (1, 'investitore', 'Investitore'),
        (2, 'agente', 'Agente immobiliare'),
        (3, 'impresa', 'Impresa'),
        (4, 'impiantista', 'Impiantista'),
        (5, 'tecnico', 'Tecnico'),
        (6, 'professionista', 'Professionista'),
        (7, 'cliente', 'Cliente'),
        (8, 'venditore', 'Venditore privato'),
        (9, 'delegato', 'Delegato alla vendita'),
        (10, 'custode', 'Custode giudiziario'),
        (11, 'notaio', 'Notaio'),
        (12, 'fornitore', 'Fornitore'),
        (13, 'partner', 'Partner'),
        (14, 'socio', 'Socio'),
        (15, 'altro', 'Altro')
      ) as n (posto, categoria, nome)
      where n.categoria = any (k.categorie)),
    k.testo_ricerca, k.aggiornato_il
  from public.contatti k
  where k.anonimizzato_il is null
  union all
  select 'documento', d.id, null, d.titolo,
    case d.tipo
      when 'contratto' then 'Contratto'
      when 'preliminare' then 'Preliminare'
      when 'rogito' then 'Rogito'
      when 'perizia' then 'Perizia'
      when 'avviso_vendita' then 'Avviso di vendita'
      when 'visura' then 'Visura'
      when 'planimetria' then 'Planimetria'
      when 'ape' then 'APE'
      when 'titolo_edilizio' then 'Titolo edilizio'
      when 'condominio' then 'Condominio'
      when 'preventivo' then 'Preventivo'
      when 'computo' then 'Computo'
      when 'sal' then 'SAL'
      when 'variante' then 'Variante'
      when 'fattura' then 'Fattura'
      when 'ricevuta' then 'Ricevuta'
      when 'foto' then 'Foto'
      when 'identita' then 'Documento d''identità'
      when 'estratto_conto' then 'Estratto conto'
      when 'rendiconto' then 'Rendiconto'
      when 'corrispondenza' then 'Corrispondenza'
      when 'altro' then 'Altro'
      else d.tipo end,
    d.testo_ricerca, d.aggiornato_il
  from public.documenti d
  union all
  -- Da qui in giù come nella 0041.
  select 'fattura', f.id, f.numero, 'Fattura ' || f.numero || coalesce(' · ' || k.nome, ''),
    case when f.direzione = 'attiva' then 'Emessa il ' else 'Ricevuta il ' end || to_char(f.data, 'DD/MM/YYYY'),
    f.testo_ricerca, f.aggiornato_il
  from public.fatture f
  left join public.contatti k on k.id = f.controparte_id
  union all
  select 'offerta', o.id, o.numero, 'Offerta ' || o.numero || ' · ' || k.nome,
    case o.stato when 'bozza' then 'In bozza' when 'inviata' then 'Inviata' when 'accettata' then 'Accettata'
      when 'rifiutata' then 'Rifiutata' else 'Scaduta' end || ' · ' || to_char(o.data, 'DD/MM/YYYY'),
    public.normalizza(concat_ws(' ', 'offerta', o.numero, k.nome)),
    o.aggiornato_il
  from public.offerte_renovation o
  join public.clienti_renovation cr on cr.id = o.cliente_id
  join public.contatti k on k.id = cr.contatto_id
  union all
  select 'incarico', i.id, null, 'Incarico di ' || s.nome || ' · ' || k.nome,
    case i.stato when 'bozza' then 'In bozza' when 'attivo' then 'Attivo' when 'concluso' then 'Concluso'
      else 'Annullato' end
      || coalesce(' · firmato il ' || to_char(i.data_firma, 'DD/MM/YYYY'), '')
      || coalesce(' · ' || c.codice, ''),
    public.normalizza(concat_ws(' ', 'incarico', s.nome, k.nome, o.numero, c.codice, replace(c.codice, '-', ''), c.nome)),
    i.aggiornato_il
  from public.incarichi i
  -- I nomi dei servizi, come nel gestionale (NOMI_SERVIZI in renovation/valori.ts), in minuscolo.
  cross join lateral (select case i.servizio
      when 'advisory' then 'advisory preliminare'
      when 'pacchetto_preventivi' then 'pacchetto preventivi e computo'
      when 'project_management' then 'project management'
      else 'programma investitori' end as nome) s
  join public.clienti_renovation cr on cr.id = i.cliente_id
  join public.contatti k on k.id = cr.contatto_id
  left join public.offerte_renovation o on o.id = i.offerta_id
  left join public.cantieri c on c.id = i.cantiere_id;
