-- Ragoni Group · Gestionale, viste e funzioni trasversali: ricerca globale, scadenzario,
-- area riservata degli investitori, privacy (esportazione, cancellazione, conservazione)
-- e archivio privato dei file.
--
-- Le viste girano con i permessi di chi chiede (security_invoker): ognuno trova solo ciò
-- che le policy delle tabelle gli mostrano. Le funzioni dell'area riservata e della privacy
-- controllano il ruolo prima di fare qualsiasi cosa.

-- ---------------------------------------------------------------------------------------
-- Ricerca globale: parole in qualsiasi ordine sul testo normalizzato (il server toglie via,
-- di, del, … e riconosce le varianti: «quarto» trova Quartu).
-- ---------------------------------------------------------------------------------------

create view public.ricerca_globale with (security_invoker = true) as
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
  select 'fattura', f.id, f.numero, 'Fattura ' || f.numero || ' del ' || to_char(f.data, 'DD/MM/YYYY'),
    f.direzione, f.testo_ricerca, f.aggiornato_il
  from public.fatture f;

revoke all on public.ricerca_globale from anon, authenticated;
grant select on public.ricerca_globale to authenticated;

-- ---------------------------------------------------------------------------------------
-- Scadenzario: tutte le date che contano, da ogni modulo, in un solo elenco.
-- ---------------------------------------------------------------------------------------

create view public.scadenzario with (security_invoker = true) as
  -- Scadenze scritte a mano.
  select s.data, null::timestamptz as ora, s.tipo, s.titolo, s.importo,
    coalesce(o.codice, c.codice, b.codice) as codice,
    case when s.operazione_id is not null then 'operazione'
      when s.cantiere_id is not null then 'cantiere'
      when s.bene_id is not null then 'bene' else 'scadenza' end as riferimento,
    coalesce(s.operazione_id, s.cantiere_id, s.bene_id, s.id) as riferimento_id,
    'scadenze'::text as fonte, s.id as fonte_id
  from public.scadenze s
  left join public.operazioni o on o.id = s.operazione_id
  left join public.cantieri c on c.id = s.cantiere_id
  left join public.beni b on b.id = s.bene_id
  where s.stato = 'aperta'
  union all
  -- Fatture da incassare o da pagare.
  select f.scadenza, null, case when f.direzione = 'attiva' then 'incasso' else 'pagamento' end,
    'Fattura ' || f.numero || ' · ' || k.nome, f.imponibile + f.iva - f.ritenuta,
    null, 'fattura', f.id, 'fatture', f.id
  from public.fatture f
  join public.contatti k on k.id = f.controparte_id
  where f.scadenza is not null and f.stato not in ('bozza', 'pagata', 'annullata')
  union all
  -- Versamenti, rimborsi e distribuzioni del calendario investitori.
  select fl.data_prevista, null,
    case when fl.tipo = 'versamento' then 'incasso' else 'pagamento' end,
    case fl.tipo
      when 'versamento' then 'Versamento di '
      when 'rimborso_capitale' then 'Rimborso del capitale a '
      when 'interessi' then 'Interessi a '
      when 'distribuzione_utile' then 'Distribuzione dell''utile a '
      else 'Compenso di gestione da ' end || k.nome,
    fl.importo_previsto, o.codice, 'operazione', o.id, 'flussi', fl.id
  from public.flussi fl
  join public.posizioni p on p.id = fl.posizione_id
  join public.contatti k on k.id = p.contatto_id
  join public.operazioni o on o.id = p.operazione_id
  where fl.data_effettiva is null
  union all
  -- Aste: termine per le offerte, gara, visita fissata, visita da chiedere entro.
  select l.termine_offerte::date, l.termine_offerte, 'asta_termine', 'Termine offerte · ' || b.nome,
    l.offerta_minima, b.codice, 'bene', b.id, 'lotti', l.id
  from public.lotti l join public.beni b on b.id = l.bene_id
  where l.termine_offerte is not null and l.censimento = 'promosso'
    and l.stato not in ('aggiudicato', 'non_aggiudicato', 'abbandonato')
  union all
  select l.data_asta::date, l.data_asta, 'asta_gara', 'Asta · ' || b.nome,
    l.offerta_minima, b.codice, 'bene', b.id, 'lotti', l.id
  from public.lotti l join public.beni b on b.id = l.bene_id
  where l.data_asta is not null and l.censimento = 'promosso'
    and l.stato not in ('aggiudicato', 'non_aggiudicato', 'abbandonato')
  union all
  select l.visita::date, l.visita, 'visita', 'Visita · ' || b.nome, null, b.codice, 'bene', b.id, 'lotti', l.id
  from public.lotti l join public.beni b on b.id = l.bene_id
  where l.visita is not null and l.stato in ('visita_fissata')
  union all
  select l.visita_entro, null, 'visita', 'Chiedere la visita entro oggi · ' || b.nome, null,
    b.codice, 'bene', b.id, 'lotti', l.id
  from public.lotti l join public.beni b on b.id = l.bene_id
  where l.visita_entro is not null and l.visita is null and l.censimento = 'promosso'
    and l.stato in ('da_studiare', 'visita_da_chiedere')
  union all
  -- Prossime mosse di Pipeline e lotti.
  select a.quando, null, 'prossima_mossa', coalesce(a.prossima_mossa, 'Prossima mossa') || ' · ' || b.nome,
    null, b.codice, 'bene', b.id, 'annunci', a.id
  from public.annunci a join public.beni b on b.id = a.bene_id
  where a.quando is not null and a.stato <> 'archiviato'
  union all
  select l.quando, null, 'prossima_mossa', coalesce(l.prossima_mossa, 'Prossima mossa') || ' · ' || b.nome,
    null, b.codice, 'bene', b.id, 'lotti', l.id
  from public.lotti l join public.beni b on b.id = l.bene_id
  where l.quando is not null and l.censimento in ('promosso', 'watchlist')
    and l.stato not in ('aggiudicato', 'non_aggiudicato', 'abbandonato')
  union all
  -- Cronoprogramma: attività che devono finire.
  select t.fine, null, 'attivita', t.titolo || ' · ' || coalesce(o.nome, c.nome), null,
    coalesce(o.codice, c.codice),
    case when t.operazione_id is not null then 'operazione' else 'cantiere' end,
    coalesce(t.operazione_id, t.cantiere_id), 'attivita', t.id
  from public.attivita t
  left join public.operazioni o on o.id = t.operazione_id
  left join public.cantieri c on c.id = t.cantiere_id
  where t.fine is not null and t.stato <> 'fatta'
  union all
  -- Pagamenti previsti nei cantieri.
  select pg.data_prevista, null, 'pagamento', pg.descrizione || ' · ' || c.nome, pg.importo,
    c.codice, 'cantiere', c.id, 'pagamenti', pg.id
  from public.pagamenti pg join public.cantieri c on c.id = pg.cantiere_id
  where pg.data_prevista is not null and pg.stato = 'previsto'
  union all
  -- Tranche della fee di Renovation da fatturare.
  select tr.scadenza, null, 'incasso', 'Tranche ' || tr.numero || ' · ' || k.nome, tr.importo,
    null, 'incarico', i.id, 'incarichi_tranche', tr.id
  from public.incarichi_tranche tr
  join public.incarichi i on i.id = tr.incarico_id
  join public.clienti_renovation cr on cr.id = i.cliente_id
  join public.contatti k on k.id = cr.contatto_id
  where tr.scadenza is not null and tr.stato = 'da_fatturare'
  union all
  -- Prossimi passi con i clienti di Renovation.
  select cr.quando, null, 'prossima_mossa', coalesce(cr.prossimo_passo, 'Prossimo passo') || ' · ' || k.nome,
    null, null, 'cliente', cr.id, 'clienti_renovation', cr.id
  from public.clienti_renovation cr join public.contatti k on k.id = cr.contatto_id
  where cr.quando is not null and cr.stato not in ('concluso', 'perso');

revoke all on public.scadenzario from anon, authenticated;
grant select on public.scadenzario to authenticated;

-- ---------------------------------------------------------------------------------------
-- Area riservata degli investitori: il riepilogo delle loro operazioni, con le sole cose
-- che li riguardano. Posizioni, flussi e documenti condivisi li leggono dalle tabelle,
-- dove le policy mostrano solo i loro.
-- ---------------------------------------------------------------------------------------

create function public.area_mie_operazioni()
  returns table (
    operazione_id uuid, codice text, nome text, stato text, tipo text, comune text,
    data_acquisto date, data_chiusura date, durata_prevista_mesi smallint,
    costi_sostenuti numeric, ricavi_incassati numeric, unita_totali bigint, unita_vendute bigint
  )
  language sql stable security definer set search_path = ''
  as $$
    select o.id, o.codice, o.nome, o.stato, o.tipo, b.comune, o.data_acquisto, o.data_chiusura,
      o.durata_prevista_mesi,
      coalesce((select sum(m.importo) from public.movimenti m join public.salvadanai s on s.id = m.salvadanaio_id
        where s.operazione_id = o.id and m.tipo = 'spesa' and not m.previsto), 0)::numeric(14, 2),
      coalesce((select sum(m.importo) from public.movimenti m join public.salvadanai s on s.id = m.salvadanaio_id
        where s.operazione_id = o.id and m.tipo = 'incasso' and not m.previsto), 0)::numeric(14, 2),
      (select count(*) from public.unita u where u.operazione_id = o.id),
      (select count(*) from public.unita u where u.operazione_id = o.id and u.stato = 'venduta')
    from public.operazioni o
    join public.beni b on b.id = o.bene_id
    where public.mia_operazione(o.id)
    order by o.codice
  $$;
revoke execute on function public.area_mie_operazioni() from public, anon;
grant execute on function public.area_mie_operazioni() to authenticated;

-- ---------------------------------------------------------------------------------------
-- Privacy (GDPR): esportazione e cancellazione dei dati di una persona, conservazione.
-- Le fatture si conservano per legge (dieci anni): per chi ne ha, la cancellazione toglie
-- tutto tranne i dati che servono alle fatture.
-- ---------------------------------------------------------------------------------------

/** Tutti i dati di una persona, in un oggetto (i campi cifrati restano cifrati: li apre il server). */
create function public.esporta_dati_contatto(p_contatto uuid) returns jsonb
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
            'flussi', coalesce((select jsonb_agg(to_jsonb(f) order by f.data_prevista) from public.flussi f where f.posizione_id = p.id), '[]'::jsonb)))
          from public.posizioni p where p.contatto_id = k.id), '[]'::jsonb),
        'cliente_renovation', (select to_jsonb(c) from public.clienti_renovation c where c.contatto_id = k.id),
        'fatture', coalesce((select jsonb_agg(to_jsonb(f) - 'testo_ricerca' order by f.data) from public.fatture f where f.controparte_id = k.id), '[]'::jsonb),
        'movimenti', coalesce((select jsonb_agg(to_jsonb(m) order by m.data) from public.movimenti m where m.contatto_id = k.id), '[]'::jsonb),
        'documenti', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'titolo', d.titolo, 'tipo', d.tipo, 'nome_file', d.nome_file, 'data', d.data_documento))
          from public.documenti d where d.contatto_id = k.id), '[]'::jsonb),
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

/**
 * Cancella i dati di una persona. Restituisce 'completa' oppure 'parziale' (se ci sono
 * fatture da conservare o posizioni ancora aperte: restano nome, indirizzo e dati fiscali).
 * I file collegati alla persona li cancella il server dall'archivio.
 */
create function public.cancella_dati_contatto(p_contatto uuid) returns text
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
          where p.contatto_id = p_contatto and p.stato in ('bozza', 'attiva'));

      delete from public.contatti_storico where contatto_id = p_contatto;
      update public.clienti_renovation
        set profilo = null, cosa_cerca = null, note = null, come_ci_ha_conosciuti = null
        where contatto_id = p_contatto;
      update public.profili set attivo = false where contatto_id = p_contatto;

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

      delete from public.contatti_riservati where contatto_id = p_contatto;
      update public.contatti
        set nome = 'Persona cancellata ' || left(p_contatto::text, 8), telefono = null, email = null,
            pec = null, linkedin = null, sito = null, azienda = null, ruolo_aziendale = null,
            indirizzo = null, cap = null, comune = null, provincia = null, nazionalita = null,
            note = null, archiviato = true, anonimizzato_il = now()
        where id = p_contatto;
      perform public.registra_evento('cancellazione_dati', jsonb_build_object('contatto_id', p_contatto, 'esito', 'completa'));
      return 'completa';
    end
  $$;
revoke execute on function public.cancella_dati_contatto(uuid) from public, anon;
grant execute on function public.cancella_dati_contatto(uuid) to authenticated;

/** Cancella richieste e iscrizioni arrivate dal sito con un'email (diritto all'oblio). */
create function public.cancella_dati_sito(p_email text) returns integer
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_richieste integer;
      v_iscritti integer;
    begin
      if not public.e_admin() then
        raise exception 'Solo l''amministratore cancella i dati di una persona.' using errcode = '42501';
      end if;
      delete from public.richieste where lower(email) = lower(trim(p_email));
      get diagnostics v_richieste = row_count;
      delete from public.iscritti where email = lower(trim(p_email));
      get diagnostics v_iscritti = row_count;
      perform public.registra_evento('cancellazione_dati', jsonb_build_object(
        'fonte', 'sito', 'richieste', v_richieste, 'iscritti', v_iscritti));
      return v_richieste + v_iscritti;
    end
  $$;
revoke execute on function public.cancella_dati_sito(text) from public, anon;
grant execute on function public.cancella_dati_sito(text) to authenticated;

/**
 * Tempi di conservazione (parametro «conservazione»): cancella ciò che è scaduto. La lancia
 * il server una volta al giorno con il ruolo di servizio, oppure l'amministratore a mano.
 */
create function public.applica_conservazione() returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_regole jsonb := coalesce(public.parametro('conservazione'), '{}'::jsonb);
      v_richieste integer;
      v_iscritti integer;
      v_tentativi integer;
      v_contatori integer;
    begin
      if not (public.e_admin() or coalesce((select auth.jwt()) ->> 'role', '') = 'service_role') then
        raise exception 'Non consentito.' using errcode = '42501';
      end if;
      delete from public.richieste
        where stato in ('chiusa', 'spam')
          and aggiornato_il < now() - make_interval(months => coalesce((v_regole ->> 'richiesteMesi')::integer, 24));
      get diagnostics v_richieste = row_count;
      delete from public.iscritti
        where disiscritto_il is not null
          and disiscritto_il < now() - make_interval(months => coalesce((v_regole ->> 'iscrittiDisiscrittiMesi')::integer, 1));
      get diagnostics v_iscritti = row_count;
      delete from public.tentativi_accesso
        where quando < now() - make_interval(days => coalesce((v_regole ->> 'tentativiGiorni')::integer, 90));
      get diagnostics v_tentativi = row_count;
      delete from public.contatori_frequenza where finestra_inizio < now() - interval '1 day';
      get diagnostics v_contatori = row_count;
      return jsonb_build_object('richieste', v_richieste, 'iscritti', v_iscritti,
        'tentativi', v_tentativi, 'contatori', v_contatori);
    end
  $$;
revoke execute on function public.applica_conservazione() from public, anon;
grant execute on function public.applica_conservazione() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Archivio dei file: un bucket privato. Nessuna policy per gli utenti: si passa sempre dal
-- server, che controlla la scheda del documento con l'identità di chi chiede e poi firma
-- un link di breve durata.
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'archivio',
  'archivio',
  false,
  52428800,
  array[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/xml', 'text/xml', 'text/csv', 'text/plain'
  ]
)
on conflict (id) do nothing;
