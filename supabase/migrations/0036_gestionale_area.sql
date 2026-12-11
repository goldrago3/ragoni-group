-- 0036 · Area riservata degli investitori: avvisi, aggiornamenti dal cantiere, documenti personali,
-- profilo e riepilogo delle operazioni (design/area-investitori/SPEC.md del ramo area-riservata).
--
-- Che cosa c'è:
-- 1. avvisi: le novità sulle operazioni di un investitore (lavori, unità venduta, pagamento).
--    Nascono da trigger su flussi, unita e attivita, mai scritte a mano: chi registra il fatto non
--    deve ricordarsi di avvisare. Nella riga c'è il fatto e il numero (dettagli), non la frase: la
--    compone l'area nella lingua di chi legge. L'investitore legge e segna come letti solo i suoi.
-- 2. profili.avvisi_email: i tipi di avviso per cui l'investitore vuole anche un'email (scelta sua,
--    con imposta_miei_avvisi_email). Le email non partono ancora: la scelta resta pronta.
-- 3. diario.visibile_investitori: gli aggiornamenti dal cantiere che vede l'investitore («Dal
--    cantiere»). Li decidono gli interni, come visibile_cliente: un collaboratore non li segna.
-- 4. registra_evento accetta «richiesta_dati»: la richiesta dei propri dati (GDPR, art. 15 e 20)
--    fatta dall'area. L'archivio lo prepara l'amministratore (esporta_dati_contatto).
-- 5. documenti_investitore: un documento di un'operazione legato a una persona (il contratto di
--    un investitore) lo vede solo quella persona, non gli altri investitori della stessa
--    operazione; e l'investitore vede i suoi documenti personali (contratti, ricevute) segnati per
--    lui anche senza operazione. I documenti d'identità restano fuori comunque.
-- 6. area_operazioni(): per l'investitore, le sue operazioni con lavori, unità e aggiornamenti
--    (mai i prezzi attesi interni, mai i costi); area_mio_profilo(): i dati del suo contatto, con
--    codice fiscale e IBAN solo come «c'è o non c'è» e le ultime tre cifre dell'IBAN.
--
-- Le funzioni security definer decidono con e_investitore(), mia_operazione(), mio_contatto() e
-- ruolo_attivo(): vogliono il canale del server (0031), quindi con il token di Supabase non
-- rispondono niente. Le funzioni dei trigger e gli aiuti interni non li esegue nessuno da fuori.

-- ---------------------------------------------------------------------------------------
-- 1. Avvisi
-- ---------------------------------------------------------------------------------------

create table public.avvisi (
  id uuid primary key default gen_random_uuid(),
  contatto_id uuid not null references public.contatti (id) on delete cascade,
  operazione_id uuid not null references public.operazioni (id) on delete cascade,
  tipo text not null check (tipo in ('lavori', 'venduta', 'pagamento')),
  -- Il giorno del fatto: il pagamento registrato, il rogito, l'aggiornamento dei lavori.
  data date not null default current_date,
  -- Il fatto e il numero: pagamento {movimento, importo}; venduta {unita, mq, prezzo};
  -- lavori {realizzato, previsto}. Mai nomi di persone né note interne.
  dettagli jsonb not null default '{}'::jsonb
    check (jsonb_typeof(dettagli) = 'object' and pg_column_size(dettagli) <= 2000),
  flusso_id uuid references public.flussi (id) on delete cascade,
  unita_id uuid references public.unita (id) on delete cascade,
  letto_il timestamptz,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check ((tipo = 'pagamento') = (flusso_id is not null)),
  check ((tipo = 'venduta') = (unita_id is not null))
);
-- Un pagamento, un avviso; un'unità venduta, un avviso per persona.
create unique index avvisi_flusso_idx on public.avvisi (flusso_id) where flusso_id is not null;
create unique index avvisi_unita_idx on public.avvisi (contatto_id, unita_id) where unita_id is not null;
create index avvisi_contatto_idx on public.avvisi (contatto_id, data desc);
create index avvisi_operazione_idx on public.avvisi (operazione_id);

create trigger avvisi_aggiornato before update on public.avvisi
  for each row execute function public.tocca_aggiornato_il();
create trigger avvisi_registro after insert or update or delete on public.avvisi
  for each row execute function public.registra_modifica();

alter table public.avvisi enable row level security;
revoke all on public.avvisi from anon, authenticated;
-- Si legge e si segna come letto; si scrive solo dai trigger qui sotto.
grant select on public.avvisi to authenticated;
grant update (letto_il) on public.avvisi to authenticated;

create policy avvisi_interni on public.avvisi for select to authenticated
  using ((select public.e_interno()));
create policy avvisi_investitore on public.avvisi for select to authenticated
  using ((select public.e_investitore()) and contatto_id = (select public.mio_contatto()));
create policy avvisi_letti on public.avvisi for update to authenticated
  using ((select public.e_investitore()) and contatto_id = (select public.mio_contatto()))
  with check ((select public.e_investitore()) and contatto_id = (select public.mio_contatto()));
create policy solo_dal_server on public.avvisi as restrictive for all to authenticated
  using ((select public.canale_valido())) with check ((select public.canale_valido()));

/**
 * Pagamento: quando registriamo un incasso dell'investitore (rimborso del capitale, interessi,
 * utile) di una posizione firmata. Se il pagamento si annulla o cambia tipo, l'avviso sparisce;
 * se cambiano data o importo, si aggiorna e torna da leggere. I versamenti non avvisano: li fa
 * l'investitore stesso.
 */
create function public.avviso_da_flusso() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_posizione public.posizioni;
    begin
      if new.data_effettiva is null or new.importo_effettivo is null
        or new.tipo not in ('rimborso_capitale', 'interessi', 'distribuzione_utile') then
        delete from public.avvisi where flusso_id = new.id;
        return null;
      end if;
      select * into v_posizione from public.posizioni where id = new.posizione_id;
      if not found or v_posizione.stato = 'bozza' then
        return null;
      end if;
      insert into public.avvisi as a (contatto_id, operazione_id, tipo, data, dettagli, flusso_id)
        values (v_posizione.contatto_id, v_posizione.operazione_id, 'pagamento', new.data_effettiva,
          jsonb_build_object('movimento', new.tipo, 'importo', new.importo_effettivo), new.id)
        on conflict (flusso_id) where flusso_id is not null do update
          set data = excluded.data, dettagli = excluded.dettagli, letto_il = null
          where a.data is distinct from excluded.data or a.dettagli is distinct from excluded.dettagli;
      return null;
    end
  $$;
revoke execute on function public.avviso_da_flusso() from public, anon, authenticated;

create trigger flussi_avvisi after insert or update of tipo, data_effettiva, importo_effettivo on public.flussi
  for each row execute function public.avviso_da_flusso();

/**
 * Unità venduta: al rogito (stato «venduta»), un avviso a ogni investitore con una posizione
 * attiva nell'operazione. Se l'unità torna indietro (vendita annullata), gli avvisi spariscono.
 * Il prezzo è quello di vendita, che l'investitore vede anche nella scheda; mai l'acquirente.
 */
create function public.avviso_da_unita() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if new.stato <> 'venduta' then
        delete from public.avvisi where unita_id = new.id;
        return null;
      end if;
      insert into public.avvisi as a (contatto_id, operazione_id, tipo, data, dettagli, unita_id)
        select distinct p.contatto_id, new.operazione_id, 'venduta', coalesce(new.data_rogito, current_date),
          jsonb_build_object('unita', new.nome, 'mq', new.mq, 'prezzo', new.prezzo_vendita), new.id
        from public.posizioni p
        where p.operazione_id = new.operazione_id and p.stato = 'attiva'
        on conflict (contatto_id, unita_id) where unita_id is not null do update
          set data = excluded.data, dettagli = excluded.dettagli
          where a.data is distinct from excluded.data or a.dettagli is distinct from excluded.dettagli;
      return null;
    end
  $$;
revoke execute on function public.avviso_da_unita() from public, anon, authenticated;

create trigger unita_avvisi after insert or update of stato, nome, mq, prezzo_vendita, data_rogito on public.unita
  for each row execute function public.avviso_da_unita();

/**
 * L'avanzamento dei lavori di un'operazione, come lo vede l'investitore: le attività
 * dell'operazione e dei suoi cantieri, tranne quelle segnate come non visibili fuori.
 * - realizzato: media del completamento (100 se fatta), pesata sui giorni di ogni attività
 *   quando tutte hanno inizio e fine, altrimenti alla pari;
 * - previsto a oggi: la stessa media sul cronoprogramma (0 prima dell'inizio, 100 dopo la fine,
 *   in proporzione nel mezzo); solo se tutte le attività hanno le date, se no non si sa;
 * - prossima tappa: la prima attività non finita, per data di fine.
 * Null se l'operazione non ha attività da mostrare. Solo per le funzioni di questa migrazione.
 */
create function public.avanzamento_lavori(p_operazione uuid)
  returns table (realizzato smallint, previsto smallint, prossima text, prossima_data date)
  language sql stable security definer set search_path = ''
  as $$
    with base as (
      select a.titolo, a.inizio, a.fine, a.posizione,
        (case when a.stato = 'fatta' then 100 else a.completamento end)::numeric as fatto,
        bool_and(a.inizio is not null and a.fine is not null) over () as datate
      from public.attivita a
      where a.visibile_cliente
        and (a.operazione_id = p_operazione
          or a.cantiere_id in (select c.id from public.cantieri c where c.operazione_id = p_operazione))
    ),
    voci as (
      select b.*, (case when b.datate then b.fine - b.inizio + 1 else 1 end)::numeric as peso from base b
    )
    select
      (select round(sum(v.fatto * v.peso) / sum(v.peso))::smallint from voci v),
      (select case when count(*) > 0 and bool_and(v.datate) then
          round(sum(v.peso * case
            when current_date < v.inizio then 0
            when current_date >= v.fine then 100
            else 100.0 * (current_date - v.inizio + 1) / v.peso end) / sum(v.peso))::smallint
        end from voci v),
      t.titolo, coalesce(t.fine, t.inizio)
    from (select 1) uno
    left join lateral (
      select v.titolo, v.inizio, v.fine from voci v where v.fatto < 100
      order by coalesce(v.fine, v.inizio) nulls last, v.posizione, v.titolo limit 1
    ) t on true
  $$;
revoke execute on function public.avanzamento_lavori(uuid) from public, anon, authenticated;

/**
 * Avviso dei lavori: quando cambia la percentuale fatta, un avviso a ogni investitore con una
 * posizione attiva. Più aggiornamenti nello stesso giorno restano un avviso solo (l'ultimo
 * numero); nessun avviso finché i lavori sono a zero.
 */
create function public.avvisa_lavori(p_operazione uuid) returns void
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_realizzato smallint;
      v_previsto smallint;
      v_persona record;
      v_ultimo public.avvisi;
      v_dettagli jsonb;
    begin
      if p_operazione is null then
        return;
      end if;
      select l.realizzato, l.previsto into v_realizzato, v_previsto from public.avanzamento_lavori(p_operazione) l;
      if v_realizzato is null then
        return;
      end if;
      v_dettagli := jsonb_build_object('realizzato', v_realizzato, 'previsto', v_previsto);
      for v_persona in
        select distinct p.contatto_id from public.posizioni p
        where p.operazione_id = p_operazione and p.stato = 'attiva'
      loop
        select * into v_ultimo from public.avvisi a
          where a.contatto_id = v_persona.contatto_id and a.operazione_id = p_operazione and a.tipo = 'lavori'
          order by a.data desc, a.creato_il desc limit 1;
        if found then
          continue when (v_ultimo.dettagli ->> 'realizzato')::smallint = v_realizzato;
          if v_ultimo.data = current_date then
            update public.avvisi set dettagli = v_dettagli, letto_il = null where id = v_ultimo.id;
            continue;
          end if;
        elsif v_realizzato = 0 then
          continue;
        end if;
        insert into public.avvisi (contatto_id, operazione_id, tipo, data, dettagli)
          values (v_persona.contatto_id, p_operazione, 'lavori', current_date, v_dettagli);
      end loop;
    end
  $$;
revoke execute on function public.avvisa_lavori(uuid) from public, anon, authenticated;

create function public.avviso_da_attivita() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_operazione uuid;
    begin
      if tg_op = 'DELETE' then
        v_operazione := coalesce(old.operazione_id, (select c.operazione_id from public.cantieri c where c.id = old.cantiere_id));
      else
        v_operazione := coalesce(new.operazione_id, (select c.operazione_id from public.cantieri c where c.id = new.cantiere_id));
      end if;
      perform public.avvisa_lavori(v_operazione);
      return null;
    end
  $$;
revoke execute on function public.avviso_da_attivita() from public, anon, authenticated;

create trigger attivita_avvisi
  after insert or update of completamento, stato, visibile_cliente, inizio, fine or delete on public.attivita
  for each row execute function public.avviso_da_attivita();

-- ---------------------------------------------------------------------------------------
-- 2. Avvisi via email: la scelta dell'investitore
-- ---------------------------------------------------------------------------------------

alter table public.profili add column avvisi_email text[] not null default '{}'
  check (avvisi_email <@ array['lavori', 'venduta', 'pagamento']::text[]);

/** L'investitore sceglie per quali avvisi vuole anche un'email. Solo per sé. */
create function public.imposta_miei_avvisi_email(p_tipi text[]) returns void
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if not public.e_investitore() then
        raise exception 'Gli avvisi via email li sceglie l''investitore, per sé.' using errcode = '42501';
      end if;
      if p_tipi is null or not (p_tipi <@ array['lavori', 'venduta', 'pagamento']::text[]) then
        raise exception 'Tipo di avviso non previsto.' using errcode = '22023';
      end if;
      update public.profili
        set avvisi_email = array(select distinct t from unnest(p_tipi) as t order by t)
        where id = (select auth.uid()) and contatto_id = public.mio_contatto();
    end
  $$;
revoke execute on function public.imposta_miei_avvisi_email(text[]) from public, anon;
grant execute on function public.imposta_miei_avvisi_email(text[]) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 3. Diario: gli aggiornamenti per gli investitori
-- ---------------------------------------------------------------------------------------

alter table public.diario add column visibile_investitori boolean not null default false;

-- Come per il cliente: che cosa vede l'investitore lo decidiamo noi, non il collaboratore.
drop policy diario_scrittura_collaboratori on public.diario;
create policy diario_scrittura_collaboratori on public.diario for insert to authenticated
  with check (public.assegnato_cantiere(cantiere_id) and autore_id = (select auth.uid())
    and not visibile_cliente and not visibile_investitori);
drop policy diario_modifica_collaboratori on public.diario;
create policy diario_modifica_collaboratori on public.diario for update to authenticated
  using (public.assegnato_cantiere(cantiere_id) and autore_id = (select auth.uid())
    and not visibile_cliente and not visibile_investitori)
  with check (public.assegnato_cantiere(cantiere_id) and autore_id = (select auth.uid())
    and not visibile_cliente and not visibile_investitori);

-- ---------------------------------------------------------------------------------------
-- 4. Eventi: la richiesta dei propri dati (dall'ultima versione, 0031, con un evento in più)
-- ---------------------------------------------------------------------------------------

create or replace function public.registra_evento(p_evento text, p_dettagli jsonb default null) returns void
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if not public.canale_valido() and coalesce((select auth.jwt()) ->> 'role', '') <> 'service_role' then
        raise exception 'Gli eventi del registro li scrive solo il server del gestionale.' using errcode = '42501';
      end if;
      if p_evento not in (
        'accesso', 'accesso_negato', 'uscita', 'uscita_ovunque', 'mfa_attivata', 'mfa_verificata',
        'password_cambiata', 'invito_inviato', 'invito_accettato', 'token_creato', 'token_revocato',
        'esportazione_dati', 'cancellazione_dati', 'file_scaricato', 'importazione', 'blocco_accesso',
        'mfa_azzerata', 'chiavi_ricifrate', 'mfa_negata', 'token_rifiutato', 'permesso_negato',
        'richiesta_dati'
      ) then
        raise exception 'Evento non previsto: %', p_evento using errcode = '22023';
      end if;
      if p_dettagli is not null and pg_column_size(p_dettagli) > 4000 then
        raise exception 'Dettagli dell''evento troppo lunghi' using errcode = '22023';
      end if;
      perform public.scrivi_registro('eventi', null, 'evento', p_evento, null, p_dettagli);
    end
  $$;
revoke execute on function public.registra_evento(text, jsonb) from public, anon;
grant execute on function public.registra_evento(text, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 5. Documenti dell'investitore
-- ---------------------------------------------------------------------------------------

drop policy documenti_investitore on public.documenti;
create policy documenti_investitore on public.documenti for select to authenticated
  using (
    visibile_investitori and tipo <> 'identita' and (
      -- Dell'operazione: tutti i suoi investitori, se non è di una persona; se è di una persona,
      -- solo lei (il contratto di un investitore non lo vede l'altro).
      (operazione_id is not null and public.mia_operazione(operazione_id)
        and (contatto_id is null or contatto_id = (select public.mio_contatto())))
      -- Della persona, senza operazione: i suoi contratti e le sue ricevute.
      or (operazione_id is null and contatto_id is not null and (select public.e_investitore())
        and contatto_id = (select public.mio_contatto()))
    )
  );

-- ---------------------------------------------------------------------------------------
-- 6. Letture dell'area
-- ---------------------------------------------------------------------------------------

/**
 * Le operazioni dell'investitore che chiede (tutte, o quella data), con quello che l'area
 * mostra: stato, date, lavori, unità e aggiornamenti dal cantiere. Delle unità il prezzo di
 * vendita (vendute) o quello richiesto (in vendita), mai il prezzo atteso interno; nessun costo,
 * nessun acquirente. Nessuna riga per un'operazione che non è sua: la pagina risponde 404.
 */
create function public.area_operazioni(p_operazione uuid default null)
  returns table (
    operazione_id uuid, codice text, nome text, stato text, tipo text, canale text, comune text,
    data_acquisto date, data_chiusura date, durata_prevista_mesi smallint,
    inizio_lavori date, fine_lavori date,
    lavori_realizzato smallint, lavori_previsto smallint, prossima_tappa text, prossima_data date,
    unita jsonb, aggiornamenti jsonb
  )
  language sql stable security definer set search_path = ''
  as $$
    select o.id, o.codice, o.nome, o.stato, o.tipo, b.canale, b.comune, o.data_acquisto, o.data_chiusura,
      o.durata_prevista_mesi, k.inizio, k.fine,
      l.realizzato, l.previsto, l.prossima, l.prossima_data,
      coalesce((
        select jsonb_agg(jsonb_build_object(
            'nome', u.nome,
            'mq', u.mq,
            'stato', u.stato,
            'prezzo', case
              when u.stato = 'venduta' then u.prezzo_vendita
              when u.stato in ('in_vendita', 'proposta', 'preliminare') then u.prezzo_listino
            end,
            'data', case when u.stato = 'venduta' then u.data_rogito end)
          order by u.posizione, u.nome)
        from public.unita u where u.operazione_id = o.id
      ), '[]'::jsonb),
      coalesce((
        select jsonb_agg(jsonb_build_object('data', d.data, 'testo', d.testo) order by d.data desc, d.creato_il desc)
        from (
          select d.data, d.testo, d.creato_il from public.diario d
          join public.cantieri c on c.id = d.cantiere_id
          where c.operazione_id = o.id and d.visibile_investitori
          order by d.data desc, d.creato_il desc
          limit 20
        ) d
      ), '[]'::jsonb)
    from public.operazioni o
    join public.beni b on b.id = o.bene_id
    cross join lateral (
      select min(coalesce(c.inizio_effettivo, c.inizio_previsto)) as inizio,
        case when count(*) > 0 and bool_and(c.fine_effettiva is not null) then max(c.fine_effettiva) end as fine
      from public.cantieri c where c.operazione_id = o.id
    ) k
    cross join lateral public.avanzamento_lavori(o.id) l
    where (p_operazione is null or o.id = p_operazione) and public.mia_operazione(o.id)
    order by o.codice
  $$;
revoke execute on function public.area_operazioni(uuid) from public, anon;
grant execute on function public.area_operazioni(uuid) to authenticated;

/**
 * I dati del contatto di chi chiede (investitore o cliente), per «Profilo e sicurezza»: si
 * leggono e basta. Codice fiscale e IBAN solo come «registrato o no»; dell'IBAN le ultime tre
 * cifre, per riconoscerlo. Il dato cifrato non esce mai.
 */
create function public.area_mio_profilo()
  returns table (
    nome text, email text, telefono text, indirizzo text, cap text, comune text, provincia text, nazione text,
    codice_fiscale boolean, iban boolean, iban_ultime text
  )
  language sql stable security definer set search_path = ''
  as $$
    select k.nome, k.email, k.telefono, k.indirizzo, k.cap, k.comune, k.provincia, k.nazione,
      coalesce(r.codice_fiscale_cifrato is not null, false),
      coalesce(r.iban_cifrato is not null, false),
      case when r.iban_cifrato is not null then right(r.iban_finale, 3) end
    from public.contatti k
    left join public.contatti_riservati r on r.contatto_id = k.id
    where k.id = public.mio_contatto() and public.ruolo_attivo() in ('investitore', 'cliente')
  $$;
revoke execute on function public.area_mio_profilo() from public, anon;
grant execute on function public.area_mio_profilo() to authenticated;
