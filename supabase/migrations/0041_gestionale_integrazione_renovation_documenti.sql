-- Ragoni Group · Gestionale, integrazione di Ragoni Renovation (0039) e di documenti, fatture e
-- scadenze (0040) con il resto del gestionale: la ricerca globale e i dati personali (D-060).
--
-- 1. Ricerca globale (vista ricerca_globale, 0010). Trova anche le offerte di Renovation per numero
--    («2026-004», che è anche il loro codice) e per cliente, e gli incarichi per servizio, cliente,
--    numero dell'offerta e cantiere. Le fatture si trovavano già per numero e controparte (il
--    trigger prepara_fattura della 0009 mette il nome nel testo): ora il titolo dice anche chi è la
--    controparte, e il dettaglio se la fattura è emessa o ricevuta e quando, al posto di
--    «attiva»/«passiva». Offerte e incarichi non hanno una colonna testo_ricerca: il testo si fa qui
--    con normalizza(), come lo fanno i trigger delle altre tabelle; sono poche righe, niente indice.
--    La vista resta security_invoker: chi cerca trova solo le righe che la RLS gli dà.
--    - Offerte e incarichi prendono il nome dalla scheda del cliente (clienti_renovation), che dalla
--      0039 leggono solo gli interni: il cliente non li trova nella ricerca (li vede nella sua area),
--      collaboratori e investitori non leggono né le une né gli altri.
--    - Le fatture: gli interni tutte, il cliente le sue emesse (fatture_cliente, 0009), come prima;
--      la controparte con un left join, così la riga non sparisce a chi legge la fattura ma non la
--      scheda.
--    - I documenti d'identità solo l'amministratore (policy restrittiva della 0040).
--    Le colonne sono quelle della 0010, nello stesso ordine: create or replace view non può
--    cambiarle né toglierle.
--
-- 2. Dati personali (diritto di accesso e diritto alla cancellazione).
--    cancella_dati_contatto, dall'ultima versione (0033), in più:
--    - la nota interna delle fatture della persona (fatture_interne.note, 0040: «paga sempre in
--      ritardo», «d'accordo per telefono») si toglie; la fattura resta per la conservazione, con il
--      messaggio dello SDI, che parla del file e non di lei. Nel registro la nota era già «***»;
--    - gli avvisi dell'area riservata (avvisi, 0036) si cancellano e la scelta degli avvisi via email
--      (profili.avvisi_email, 0036) torna vuota: l'accesso si sospende, non servono più. Con una
--      posizione ancora in corso (cancellazione parziale) i trigger della 0036 ne scrivono di nuovi
--      ai prossimi pagamenti: raccontano il suo investimento, che va avanti per contratto;
--    - le note AI sulla persona (note_ai con contatto_id, 0005) si cancellano: parlano di lei come
--      le note della scheda, che si toglievano già;
--    - gli obblighi che rendono la cancellazione parziale sono anche i contratti di Renovation non
--      chiusi e i lavori in corso: un incarico in bozza o attivo, o concluso con tranche ancora da
--      incassare (la prossima fattura va a lei, con i suoi dati), e un cantiere non chiuso di cui è
--      committente (cantieri.cliente_id). Prima la cancellazione era completa con un incarico attivo:
--      la tranche successiva si sarebbe fatturata a «Persona cancellata …». La stessa regola, detta
--      prima, sta in privacy.ts (obblighiDa e personaPrivacy);
--    - con la cancellazione completa il testo di ricerca delle sue fatture si rifà con il nome
--      nuovo: il trigger prepara_fattura (0009) ci mette il nome della controparte, ma solo quando
--      la fattura cambia, e il vecchio nome la ritrovava in /cerca accanto alla scheda cancellata;
--    - con la cancellazione completa si tolgono anche le note per il cliente delle sue offerte e
--      dei suoi incarichi (testo libero che parla di lei); offerte, righe, incarichi e tranche
--      restano per i conti, come le fatture vecchie.
--    Nel registro il testo delle note AI e le note di offerte e incarichi entrano come «***»
--    (sezioni 4 e 5), come il testo dello storico (0005) e le note dei collegamenti (0033): i
--    trigger della 0005 e della 0008 non mascheravano niente, e il testo di una nota su una persona
--    sarebbe rimasto per sempre nel registro, che non si cancella, anche dopo questa cancellazione
--    (che ne scrive la riga tolta o cambiata). Le righe del registro già scritte prima della 0041
--    restano come sono: vedi D-060.
--    esporta_dati_contatto, dall'ultima versione (0040), in più: gli avvisi, le note AI sulla
--    persona, le stime delle sue posizioni (stime_posizioni, 0019: le legge anche lei) e, per un
--    cliente di Renovation, le sue offerte con le righe e i suoi incarichi con le tranche (le
--    trattative e i contratti fatti con lei). Il partner che l'ha segnalato resta fuori: è un'altra
--    persona, e il suo compenso non si salva (0039). Per un partner, invece, i clienti che ha
--    segnalato (clienti_renovation.partner_id, come li mostra la sua scheda in rubrica): quale
--    scheda, servizio e stato, senza i dati personali di quelle persone.
--    Le altre tabelle e colonne nate dopo la 0019 non hanno dati legati a una persona della rubrica:
--    beni_riservati (0030) è del bene; i presenti di un sopralluogo (0034) sono un testo libero senza
--    legame con la rubrica; diario.visibile_investitori (0036) è una scelta sulla riga; le colonne
--    SDI e il riferimento normativo delle fatture (0040) sono del documento fiscale, che si conserva.
--    fatture_interne era già nell'esportazione, accanto alla sua fattura.
--
-- Prove: test/db/ricerca.test.ts e test/db/regole.test.ts (la ricerca con i permessi di ognuno),
-- test/db/moduli/privacy.test.ts (esportazione, cancellazione e registro). Nessuna funzione nuova: le due
-- ridefinite restano eseguibili da authenticated come prima, e controllano e_admin() per prime.

-- ---------------------------------------------------------------------------------------
-- 1. Ricerca globale
-- ---------------------------------------------------------------------------------------

create or replace view public.ricerca_globale with (security_invoker = true) as
  select 'bene'::text as tipo, b.id, b.codice, b.nome as titolo,
    b.canale as dettaglio, b.testo_ricerca, b.aggiornato_il
  from public.beni b
  union all
  select 'operazione', o.id, o.codice, o.nome, o.stato, o.testo_ricerca, o.aggiornato_il
  from public.operazioni o
  union all
  select 'cantiere', c.id, c.codice, c.nome, c.stato, c.testo_ricerca, c.aggiornato_il
  from public.cantieri c
  union all
  select 'contatto', k.id, null, k.nome, array_to_string(k.categorie, ', '), k.testo_ricerca, k.aggiornato_il
  from public.contatti k
  where k.anonimizzato_il is null
  union all
  select 'documento', d.id, null, d.titolo, d.tipo, d.testo_ricerca, d.aggiornato_il
  from public.documenti d
  union all
  -- 0041: chi è la controparte, e se la fattura è nostra o ricevuta.
  select 'fattura', f.id, f.numero, 'Fattura ' || f.numero || coalesce(' · ' || k.nome, ''),
    case when f.direzione = 'attiva' then 'Emessa il ' else 'Ricevuta il ' end || to_char(f.data, 'DD/MM/YYYY'),
    f.testo_ricerca, f.aggiornato_il
  from public.fatture f
  left join public.contatti k on k.id = f.controparte_id
  union all
  -- 0041: le offerte di Renovation, per numero e per cliente.
  select 'offerta', o.id, o.numero, 'Offerta ' || o.numero || ' · ' || k.nome,
    case o.stato when 'bozza' then 'In bozza' when 'inviata' then 'Inviata' when 'accettata' then 'Accettata'
      when 'rifiutata' then 'Rifiutata' else 'Scaduta' end || ' · ' || to_char(o.data, 'DD/MM/YYYY'),
    public.normalizza(concat_ws(' ', 'offerta', o.numero, k.nome)),
    o.aggiornato_il
  from public.offerte_renovation o
  join public.clienti_renovation cr on cr.id = o.cliente_id
  join public.contatti k on k.id = cr.contatto_id
  union all
  -- 0041: gli incarichi, per servizio, cliente, numero dell'offerta e cantiere (codice e nome).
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

revoke all on public.ricerca_globale from anon, authenticated;
grant select on public.ricerca_globale to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. Cancellazione dei dati di una persona (dalla 0033)
-- ---------------------------------------------------------------------------------------

create or replace function public.cancella_dati_contatto(p_contatto uuid) returns text
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_obblighi boolean;
      v_anni integer := coalesce((public.parametro('conservazione') ->> 'fattureAnni')::integer, 10);
    begin
      if not public.e_admin() then
        raise exception 'Solo l''amministratore cancella i dati di una persona.' using errcode = '42501';
      end if;
      if not exists (select 1 from public.contatti where id = p_contatto) then
        raise exception 'Persona non trovata.' using errcode = 'P0002';
      end if;
      v_obblighi := exists (
          select 1 from public.fatture f
          where f.controparte_id = p_contatto and f.data > current_date - make_interval(years => v_anni))
        or exists (
          select 1 from public.posizioni p
          where p.contatto_id = p_contatto and p.stato in ('bozza', 'attiva'))
        -- 0041: un incarico di Renovation non chiuso (in bozza, attivo, o concluso con tranche
        -- ancora da incassare): le prossime fatture vanno a lei.
        or exists (
          select 1 from public.incarichi i
          join public.clienti_renovation cr on cr.id = i.cliente_id
          where cr.contatto_id = p_contatto
            and (i.stato in ('bozza', 'attivo')
              or (i.stato = 'concluso' and exists (
                select 1 from public.incarichi_tranche t where t.incarico_id = i.id and t.stato <> 'incassata'))))
        -- 0041: un cantiere non chiuso di cui è committente: i lavori vanno avanti per lei.
        or exists (
          select 1 from public.cantieri c
          where c.cliente_id = p_contatto and c.stato <> 'chiuso');

      delete from public.contatti_storico where contatto_id = p_contatto;
      -- 0033: le note dei collegamenti parlano della persona; il ruolo (agente, impresa…) resta.
      update public.collegamenti set note = null where contatto_id = p_contatto and note is not null;
      update public.clienti_renovation
        set profilo = null, cosa_cerca = null, note = null, come_ci_ha_conosciuti = null,
            zona = null, budget = null, prossimo_passo = null
        where contatto_id = p_contatto;
      -- 0041: la nota interna delle sue fatture parla di lei; la fattura resta (conservazione).
      update public.fatture_interne set note = null
        where note is not null
          and id in (select f.id from public.fatture f where f.controparte_id = p_contatto);
      -- 0041: gli avvisi dell'area riservata e le note AI su di lei; la scelta delle email torna
      -- vuota con l'accesso sospeso.
      delete from public.avvisi where contatto_id = p_contatto;
      delete from public.note_ai where contatto_id = p_contatto;
      update public.profili set attivo = false, avvisi_email = '{}' where contatto_id = p_contatto;

      if v_obblighi then
        update public.contatti
          set telefono = null, email = null, pec = null, linkedin = null, sito = null,
              nazionalita = null, note = null
          where id = p_contatto;
        update public.contatti_riservati set iban_cifrato = null, documento_cifrato = null, iban_finale = null
          where contatto_id = p_contatto;
        perform public.registra_evento('cancellazione_dati', jsonb_build_object('contatto_id', p_contatto, 'esito', 'parziale'));
        return 'parziale';
      end if;

      delete from public.flussi_note
        where id in (
          select f.id from public.flussi f
          join public.posizioni p on p.id = f.posizione_id
          where p.contatto_id = p_contatto);
      delete from public.posizioni_note
        where id in (select p.id from public.posizioni p where p.contatto_id = p_contatto);
      delete from public.contatti_riservati where contatto_id = p_contatto;
      update public.contatti
        set nome = 'Persona cancellata ' || left(p_contatto::text, 8), telefono = null, email = null,
            pec = null, linkedin = null, sito = null, azienda = null, ruolo_aziendale = null,
            indirizzo = null, cap = null, comune = null, provincia = null, nazionalita = null,
            note = null, archiviato = true, anonimizzato_il = now()
        where id = p_contatto;
      -- 0041: il testo di ricerca delle sue fatture si rifà con il nome nuovo, dopo l'update qui
      -- sopra: lo riscrive il trigger prepara_fattura (0009), che con qualsiasi update lo ricalcola.
      -- Nel registro non entra niente: testo_ricerca e aggiornato_il ne sono esclusi (0004).
      update public.fatture set testo_ricerca = '' where controparte_id = p_contatto;
      -- 0041: le note per il cliente delle sue offerte e dei suoi incarichi parlano di lei; le righe
      -- restano per i conti. Nel registro la nota entra come «***» (sezione 5).
      update public.offerte_renovation set note = null
        where note is not null
          and cliente_id in (select cr.id from public.clienti_renovation cr where cr.contatto_id = p_contatto);
      update public.incarichi set note = null
        where note is not null
          and cliente_id in (select cr.id from public.clienti_renovation cr where cr.contatto_id = p_contatto);
      perform public.registra_evento('cancellazione_dati', jsonb_build_object('contatto_id', p_contatto, 'esito', 'completa'));
      return 'completa';
    end
  $$;
revoke execute on function public.cancella_dati_contatto(uuid) from public, anon;
grant execute on function public.cancella_dati_contatto(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 3. Esportazione dei dati di una persona (dalla 0040)
-- ---------------------------------------------------------------------------------------

create or replace function public.esporta_dati_contatto(p_contatto uuid) returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_esito jsonb;
    begin
      if not public.e_admin() then
        raise exception 'Solo l''amministratore esporta i dati di una persona.' using errcode = '42501';
      end if;
      select jsonb_build_object(
        'contatto', to_jsonb(k) - 'testo_ricerca',
        'riservati', (select to_jsonb(r) from public.contatti_riservati r where r.contatto_id = k.id),
        'profilo', (select to_jsonb(p) from public.profili p where p.contatto_id = k.id),
        'storico', coalesce((select jsonb_agg(to_jsonb(s) order by s.quando) from public.contatti_storico s where s.contatto_id = k.id), '[]'::jsonb),
        'collegamenti', coalesce((select jsonb_agg(to_jsonb(c)) from public.collegamenti c where c.contatto_id = k.id), '[]'::jsonb),
        'posizioni', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
            'note', (select n.testo from public.posizioni_note n where n.id = p.id),
            'flussi', coalesce((select jsonb_agg(to_jsonb(f) || jsonb_build_object(
                'note', (select n.testo from public.flussi_note n where n.id = f.id)) order by f.data_prevista)
              from public.flussi f where f.posizione_id = p.id), '[]'::jsonb),
            -- 0041: le stime della posizione, che la persona legge nella sua area.
            'stime', coalesce((select jsonb_agg(to_jsonb(s) order by s.valida_dal, s.creato_il)
              from public.stime_posizioni s where s.posizione_id = p.id), '[]'::jsonb)))
          from public.posizioni p where p.contatto_id = k.id), '[]'::jsonb),
        'cliente_renovation', (select to_jsonb(c) from public.clienti_renovation c where c.contatto_id = k.id),
        -- 0041: le offerte e gli incarichi di Renovation fatti con lei, con righe e tranche.
        'offerte_renovation', coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object(
            'righe', coalesce((select jsonb_agg(to_jsonb(r) order by r.posizione, r.id)
              from public.offerte_righe r where r.offerta_id = o.id), '[]'::jsonb)) order by o.data, o.numero)
          from public.offerte_renovation o
          join public.clienti_renovation c on c.id = o.cliente_id
          where c.contatto_id = k.id), '[]'::jsonb),
        'incarichi', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object(
            'tranche', coalesce((select jsonb_agg(to_jsonb(t) order by t.numero)
              from public.incarichi_tranche t where t.incarico_id = i.id), '[]'::jsonb)) order by i.data_firma nulls last, i.creato_il)
          from public.incarichi i
          join public.clienti_renovation c on c.id = i.cliente_id
          where c.contatto_id = k.id), '[]'::jsonb),
        -- 0041: per un partner, i clienti di Renovation che ha segnalato: quale scheda, servizio e
        -- stato, senza i dati personali di quelle persone (sono altre persone).
        'segnalati', coalesce((select jsonb_agg(jsonb_build_object(
            'cliente_renovation_id', c.id, 'servizio', c.servizio, 'stato', c.stato) order by c.primo_contatto, c.id)
          from public.clienti_renovation c where c.partner_id = k.id), '[]'::jsonb),
        'fatture', coalesce((select jsonb_agg((to_jsonb(f) - 'testo_ricerca') || jsonb_build_object(
            'note', (select n.note from public.fatture_interne n where n.id = f.id)) order by f.data)
          from public.fatture f where f.controparte_id = k.id), '[]'::jsonb),
        'movimenti', coalesce((select jsonb_agg(to_jsonb(m) order by m.data) from public.movimenti m where m.contatto_id = k.id), '[]'::jsonb),
        'documenti', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'titolo', d.titolo, 'tipo', d.tipo, 'nome_file', d.nome_file, 'data', d.data_documento))
          from public.documenti d where d.contatto_id = k.id), '[]'::jsonb),
        -- 0041: gli avvisi della sua area riservata (0036) e le note AI scritte su di lei.
        'avvisi', coalesce((select jsonb_agg(to_jsonb(a) order by a.data, a.creato_il)
          from public.avvisi a where a.contatto_id = k.id), '[]'::jsonb),
        'note_ai', coalesce((select jsonb_agg(to_jsonb(n) order by n.creato_il)
          from public.note_ai n where n.contatto_id = k.id), '[]'::jsonb),
        'esportato_il', now()
      ) into v_esito
      from public.contatti k where k.id = p_contatto;
      if v_esito is null then
        raise exception 'Persona non trovata.' using errcode = 'P0002';
      end if;
      perform public.registra_evento('esportazione_dati', jsonb_build_object('contatto_id', p_contatto));
      return v_esito;
    end
  $$;
revoke execute on function public.esporta_dati_contatto(uuid) from public, anon;
grant execute on function public.esporta_dati_contatto(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. Le note AI nel registro: il testo come «***» (il trigger è della 0005)
-- ---------------------------------------------------------------------------------------

drop trigger note_ai_registro on public.note_ai;
create trigger note_ai_registro after insert or update or delete on public.note_ai
  for each row execute function public.registra_modifica('testo');

-- ---------------------------------------------------------------------------------------
-- 5. Le note per il cliente di offerte e incarichi nel registro: «***» (i trigger sono della 0008)
-- ---------------------------------------------------------------------------------------

-- Sono testo libero che parla della persona («sopralluogo con la signora il martedì»), e la
-- cancellazione completa le toglie: nel registro, che non si cancella, resta solo che sono cambiate.
drop trigger offerte_renovation_registro on public.offerte_renovation;
create trigger offerte_renovation_registro after insert or update or delete on public.offerte_renovation
  for each row execute function public.registra_modifica('note');
drop trigger incarichi_registro on public.incarichi;
create trigger incarichi_registro after insert or update or delete on public.incarichi
  for each row execute function public.registra_modifica('note');
