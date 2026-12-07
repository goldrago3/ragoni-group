-- Ragoni Group · Gestionale, fondamenta: chi entra, con quale ruolo, che cosa resta scritto.
--
-- Il gestionale (app.ragonigroup.com, cartella gestionale/) usa lo stesso progetto Supabase
-- del sito. Il suo server esegue ogni richiesta con il ruolo `authenticated` e i claims del
-- token dell'utente (gestionale/src/server/db): queste policy valgono come per Supabase.
--
-- Chi può fare cosa, in generale:
-- - si entra solo su invito; il ruolo sta in `profili`: amministratore, socio, collaboratore
--   (tecnico, direttore lavori, impresa), investitore, cliente di Ragoni Renovation;
-- - amministratore e soci contano solo con la seconda verifica (MFA TOTP): senza `aal2` nel
--   token le funzioni dei ruoli rispondono «nessun ruolo» e le policy non aprono nulla;
-- - ogni modifica ai dati finisce nel `registro`, in sola aggiunta, con una catena di impronte
--   che rende visibile una riga cambiata o tolta;
-- - i parametri dei conti hanno una data di validità e non si sovrascrivono mai;
-- - `service_role` (solo dal server, mai dal browser) tiene tentativi di accesso e contatori.

-- ---------------------------------------------------------------------------------------
-- Profili e ruoli
-- ---------------------------------------------------------------------------------------

create table public.profili (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  ruolo text not null
    check (ruolo in ('amministratore', 'socio', 'collaboratore', 'investitore', 'cliente')),
  lingua text not null default 'it' check (lingua in ('it', 'en')),
  -- false = accesso sospeso: il profilo resta per lo storico, ma non apre più nulla.
  attivo boolean not null default true,
  -- La scheda della persona in rubrica: il vincolo arriva con la migrazione 0005.
  contatto_id uuid,
  invitato_da uuid references auth.users (id) on delete set null,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create unique index profili_email_idx on public.profili (email);

create trigger profili_aggiornato before update on public.profili
  for each row execute function public.tocca_aggiornato_il();

/** Il ruolo di chi sta chiedendo, oppure null: senza profilo attivo, o admin e soci senza MFA. */
create function public.ruolo_attivo() returns text
  language sql stable security definer set search_path = ''
  as $$
    select case
      when p.ruolo in ('amministratore', 'socio')
        and coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then null
      else p.ruolo
    end
    from public.profili p
    where p.id = (select auth.uid()) and p.attivo
  $$;

-- L'amministratore resta quello della tabella `amministratori` (migrazione 0001, usata dalle
-- policy del sito), ma da adesso conta solo con la seconda verifica e con il profilo attivo.
create or replace function public.e_admin() returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select exists (select 1 from public.amministratori a where a.id = (select auth.uid()))
      and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      and not exists (
        select 1 from public.profili p where p.id = (select auth.uid()) and not p.attivo
      )
  $$;

/** Amministratore o socio, con MFA: chi lavora nel gestionale e vede i dati dell'attività. */
create function public.e_interno() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select coalesce(public.ruolo_attivo() in ('amministratore', 'socio'), false) $$;

create function public.e_collaboratore() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select coalesce(public.ruolo_attivo() = 'collaboratore', false) $$;

create function public.e_investitore() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select coalesce(public.ruolo_attivo() = 'investitore', false) $$;

create function public.e_cliente() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select coalesce(public.ruolo_attivo() = 'cliente', false) $$;

/** La scheda in rubrica di chi sta chiedendo (investitori e clienti vedono solo ciò che è loro). */
create function public.mio_contatto() returns uuid
  language sql stable security definer set search_path = ''
  as $$
    select p.contatto_id from public.profili p
    where p.id = (select auth.uid()) and p.attivo and public.ruolo_attivo() is not null
  $$;

revoke execute on function public.ruolo_attivo(), public.e_interno(), public.e_collaboratore(),
  public.e_investitore(), public.e_cliente(), public.mio_contatto() from public, anon;
grant execute on function public.ruolo_attivo(), public.e_interno(), public.e_collaboratore(),
  public.e_investitore(), public.e_cliente(), public.mio_contatto() to authenticated, service_role;

-- Il ruolo amministratore in `profili` tiene allineata la tabella `amministratori`.
create function public.allinea_amministratori() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if tg_op = 'DELETE' then
        delete from public.amministratori where id = old.id;
        return old;
      end if;
      if new.ruolo = 'amministratore' and new.attivo then
        insert into public.amministratori (id, nome) values (new.id, new.nome)
        on conflict (id) do update set nome = excluded.nome;
      else
        delete from public.amministratori where id = new.id;
      end if;
      return new;
    end
  $$;
revoke execute on function public.allinea_amministratori() from public, anon, authenticated;

create trigger profili_amministratori after insert or update or delete on public.profili
  for each row execute function public.allinea_amministratori();

alter table public.profili enable row level security;
revoke all on public.profili from anon, authenticated;
grant select on public.profili to authenticated;
grant insert, update, delete on public.profili to authenticated;

-- Ognuno vede il suo profilo; amministratore e soci vedono tutti (servono nomi e ruoli).
create policy profili_lettura on public.profili
  for select to authenticated
  using (id = (select auth.uid()) or (select public.e_interno()));

-- Ruoli e accessi li cambia solo l'amministratore.
create policy profili_scrittura_admin on public.profili
  for all to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));

-- La lingua la sceglie ognuno per sé. Passa da una funzione: un permesso di modifica sulla
-- colonna varrebbe per tutte le righe che la policy apre, ruolo compreso.
create function public.imposta_mia_lingua(p_lingua text) returns void
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if p_lingua not in ('it', 'en') then
        raise exception 'Lingua non prevista' using errcode = '22023';
      end if;
      if public.ruolo_attivo() is null then
        raise exception 'Accesso non consentito' using errcode = '42501';
      end if;
      update public.profili set lingua = p_lingua where id = (select auth.uid());
    end
  $$;
revoke execute on function public.imposta_mia_lingua(text) from public, anon;
grant execute on function public.imposta_mia_lingua(text) to authenticated;

-- ---------------------------------------------------------------------------------------
-- Inviti: si entra solo così. L'invito lo manda l'amministratore; l'accettazione la
-- registra il server (service_role) quando la persona sceglie la password.
-- ---------------------------------------------------------------------------------------

create table public.inviti (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  nome text not null check (char_length(nome) between 1 and 120),
  ruolo text not null
    check (ruolo in ('amministratore', 'socio', 'collaboratore', 'investitore', 'cliente')),
  lingua text not null default 'it' check (lingua in ('it', 'en')),
  -- Scheda in rubrica da collegare al profilo (investitori, clienti, collaboratori).
  contatto_id uuid,
  invitato_da uuid references auth.users (id) on delete set null default auth.uid(),
  utente_id uuid references auth.users (id) on delete set null,
  creato_il timestamptz not null default now(),
  scade_il timestamptz not null default now() + interval '7 days',
  accettato_il timestamptz,
  revocato_il timestamptz,
  check (scade_il > creato_il)
);
create index inviti_email_idx on public.inviti (email, creato_il desc);

alter table public.inviti enable row level security;
revoke all on public.inviti from anon, authenticated;
grant select, insert on public.inviti to authenticated;
grant update (revocato_il) on public.inviti to authenticated;

create policy inviti_admin on public.inviti
  for all to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));

-- ---------------------------------------------------------------------------------------
-- Tentativi di accesso e limiti di frequenza: solo il server, con service_role.
-- ---------------------------------------------------------------------------------------

create table public.tentativi_accesso (
  id bigint generated always as identity primary key,
  -- Impronte non reversibili (HMAC con un segreto del server): email e IP non si salvano.
  email_impronta text not null check (char_length(email_impronta) <= 64),
  ip_impronta text check (char_length(ip_impronta) <= 64),
  fase text not null check (fase in ('password', 'mfa', 'recupero')),
  riuscito boolean not null,
  quando timestamptz not null default now()
);
create index tentativi_email_idx on public.tentativi_accesso (email_impronta, quando desc);
create index tentativi_ip_idx on public.tentativi_accesso (ip_impronta, quando desc);

alter table public.tentativi_accesso enable row level security;
revoke all on public.tentativi_accesso from anon, authenticated;

create table public.contatori_frequenza (
  chiave text primary key check (char_length(chiave) <= 200),
  finestra_inizio timestamptz not null,
  conteggio integer not null check (conteggio >= 0)
);

alter table public.contatori_frequenza enable row level security;
revoke all on public.contatori_frequenza from anon, authenticated;

/**
 * Conta una richiesta nella finestra di `p_secondi` secondi per `p_chiave` (per esempio
 * «mcp:<token>» o «file:<utente>»). true = entro il limite; false = limite superato.
 */
create function public.consuma_frequenza(p_chiave text, p_limite integer, p_secondi integer)
  returns boolean
  language plpgsql security definer set search_path = ''
  as $$
    declare
      riga public.contatori_frequenza;
    begin
      insert into public.contatori_frequenza as c (chiave, finestra_inizio, conteggio)
      values (p_chiave, now(), 1)
      on conflict (chiave) do update set
        finestra_inizio = case
          when c.finestra_inizio < now() - make_interval(secs => p_secondi) then now()
          else c.finestra_inizio end,
        conteggio = case
          when c.finestra_inizio < now() - make_interval(secs => p_secondi) then 1
          else c.conteggio + 1 end
      returning * into riga;
      return riga.conteggio <= p_limite;
    end
  $$;
revoke execute on function public.consuma_frequenza(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consuma_frequenza(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------------------
-- Registro attività: chi, che cosa, quando, valore prima e dopo. In sola aggiunta, anche
-- per l'amministratore e per il server. Ogni riga porta l'impronta SHA-256 della precedente.
-- ---------------------------------------------------------------------------------------

create table public.registro (
  id bigint generated always as identity primary key,
  quando timestamptz not null default clock_timestamp(),
  utente_id uuid,
  ruolo text,
  -- Da dove arriva la modifica: il gestionale nel browser, Claude tramite MCP, il sistema.
  canale text not null check (canale in ('web', 'mcp', 'sistema')),
  tabella text not null check (char_length(tabella) <= 63),
  riga_id text check (char_length(riga_id) <= 64),
  azione text not null check (azione in ('inserimento', 'modifica', 'cancellazione', 'evento')),
  evento text check (char_length(evento) <= 60),
  prima jsonb,
  dopo jsonb,
  impronta text not null check (impronta ~ '^[0-9a-f]{64}$')
);
create index registro_quando_idx on public.registro (quando desc);
create index registro_riga_idx on public.registro (tabella, riga_id, id desc);
create index registro_utente_idx on public.registro (utente_id, id desc);

/** Il testo su cui si calcola l'impronta di una riga: lo stesso alla scrittura e alla verifica. */
create function public.contenuto_registro(
  p_precedente text, p_quando timestamptz, p_utente uuid, p_ruolo text, p_canale text,
  p_tabella text, p_riga_id text, p_azione text, p_evento text, p_prima jsonb, p_dopo jsonb
) returns text
  language sql immutable set search_path = ''
  as $$
    select concat_ws('|',
      coalesce(p_precedente, 'inizio'),
      (extract(epoch from p_quando) * 1000000)::bigint::text,
      coalesce(p_utente::text, ''), coalesce(p_ruolo, ''), p_canale, p_tabella,
      coalesce(p_riga_id, ''), p_azione, coalesce(p_evento, ''),
      coalesce(p_prima::text, ''), coalesce(p_dopo::text, ''))
  $$;

create function public.scrivi_registro(
  p_tabella text, p_riga_id text, p_azione text, p_evento text, p_prima jsonb, p_dopo jsonb
) returns void
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_claims jsonb := (select auth.jwt());
      v_utente uuid := (select auth.uid());
      v_ruolo text;
      v_canale text;
      v_quando timestamptz := clock_timestamp();
      v_precedente text;
    begin
      v_canale := coalesce(v_claims ->> 'canale', case when v_utente is null then 'sistema' else 'web' end);
      if v_canale not in ('web', 'mcp', 'sistema') then
        v_canale := 'sistema';
      end if;
      select p.ruolo into v_ruolo from public.profili p where p.id = v_utente;
      -- Una scrittura alla volta: la catena delle impronte non si biforca.
      perform pg_advisory_xact_lock(724070401);
      select r.impronta into v_precedente from public.registro r order by r.id desc limit 1;
      insert into public.registro
        (quando, utente_id, ruolo, canale, tabella, riga_id, azione, evento, prima, dopo, impronta)
      values (
        v_quando, v_utente, v_ruolo, v_canale, p_tabella, p_riga_id, p_azione, p_evento, p_prima, p_dopo,
        encode(sha256(convert_to(public.contenuto_registro(
          v_precedente, v_quando, v_utente, v_ruolo, v_canale, p_tabella, p_riga_id, p_azione,
          p_evento, p_prima, p_dopo), 'UTF8')), 'hex')
      );
    end
  $$;
revoke execute on function public.scrivi_registro(text, text, text, text, jsonb, jsonb) from public, anon, authenticated;

/**
 * Trigger generico: scrive nel registro ogni inserimento, modifica e cancellazione.
 * Gli argomenti del trigger sono le colonne con dati personali: nel registro compare solo
 * che sono cambiate («***»), mai il valore. Così una cancellazione per il GDPR non trova
 * copie dei dati nel registro, che non si può cancellare.
 */
create function public.registra_modifica() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_vecchio jsonb;
      v_nuovo jsonb;
      v_prima jsonb := '{}'::jsonb;
      v_dopo jsonb := '{}'::jsonb;
      v_chiave text;
      v_escluse text[] := array['aggiornato_il', 'testo_ricerca'];
      v_personali text[] := coalesce(tg_argv, array[]::text[]);
    begin
      if tg_op in ('UPDATE', 'DELETE') then
        v_vecchio := to_jsonb(old) - v_escluse;
      end if;
      if tg_op in ('INSERT', 'UPDATE') then
        v_nuovo := to_jsonb(new) - v_escluse;
      end if;
      -- I dati personali non entrano nel registro.
      foreach v_chiave in array v_personali loop
        if v_vecchio ? v_chiave and v_vecchio -> v_chiave <> 'null'::jsonb then
          v_vecchio := jsonb_set(v_vecchio, array[v_chiave], '"***"');
        end if;
        if v_nuovo ? v_chiave and v_nuovo -> v_chiave <> 'null'::jsonb then
          v_nuovo := jsonb_set(v_nuovo, array[v_chiave], '"***"');
        end if;
      end loop;

      if tg_op = 'INSERT' then
        perform public.scrivi_registro(tg_table_name, v_nuovo ->> 'id', 'inserimento', null, null, v_nuovo);
        return new;
      elsif tg_op = 'UPDATE' then
        for v_chiave in select jsonb_object_keys(v_nuovo) loop
          if (v_vecchio -> v_chiave) is distinct from (v_nuovo -> v_chiave)
            or (v_chiave = any (v_personali)
                and (to_jsonb(old) -> v_chiave) is distinct from (to_jsonb(new) -> v_chiave)) then
            v_prima := v_prima || jsonb_build_object(v_chiave, v_vecchio -> v_chiave);
            v_dopo := v_dopo || jsonb_build_object(v_chiave, v_nuovo -> v_chiave);
          end if;
        end loop;
        if v_dopo <> '{}'::jsonb then
          perform public.scrivi_registro(tg_table_name, v_nuovo ->> 'id', 'modifica', null, v_prima, v_dopo);
        end if;
        return new;
      else
        perform public.scrivi_registro(tg_table_name, v_vecchio ->> 'id', 'cancellazione', null, v_vecchio, null);
        return old;
      end if;
    end
  $$;
revoke execute on function public.registra_modifica() from public, anon, authenticated;

/** Eventi che non sono modifiche a una tabella: accessi, esportazioni, token, inviti. */
create function public.registra_evento(p_evento text, p_dettagli jsonb default null) returns void
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if p_evento not in (
        'accesso', 'accesso_negato', 'uscita', 'uscita_ovunque', 'mfa_attivata', 'mfa_verificata',
        'password_cambiata', 'invito_inviato', 'invito_accettato', 'token_creato', 'token_revocato',
        'esportazione_dati', 'cancellazione_dati', 'file_scaricato', 'importazione', 'blocco_accesso'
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

create function public.registro_immutabile() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      raise exception 'Il registro attività è in sola aggiunta: non si modifica e non si cancella.'
        using errcode = '42501';
    end
  $$;

create trigger registro_niente_modifiche before update or delete on public.registro
  for each row execute function public.registro_immutabile();
create trigger registro_niente_svuotamento before truncate on public.registro
  for each statement execute function public.registro_immutabile();

alter table public.registro enable row level security;
revoke all on public.registro from anon, authenticated, service_role;
grant select on public.registro to authenticated, service_role;

create policy registro_lettura_interni on public.registro
  for select to authenticated
  using ((select public.e_interno()));

/**
 * Ricalcola la catena delle impronte. Restituisce quante righe ha controllato e la prima
 * riga che non torna (null = tutto integro). Solo l'amministratore.
 */
create function public.verifica_registro() returns table (righe bigint, prima_rotta bigint, ultima_impronta text)
  language plpgsql stable security definer set search_path = ''
  as $$
    declare
      r record;
      v_precedente text := null;
      v_conta bigint := 0;
    begin
      if not public.e_admin() and coalesce((select auth.role()), '') <> 'service_role' then
        raise exception 'Solo l''amministratore verifica il registro.' using errcode = '42501';
      end if;
      for r in select * from public.registro order by id loop
        v_conta := v_conta + 1;
        if encode(sha256(convert_to(public.contenuto_registro(
            v_precedente, r.quando, r.utente_id, r.ruolo, r.canale, r.tabella, r.riga_id,
            r.azione, r.evento, r.prima, r.dopo), 'UTF8')), 'hex') <> r.impronta then
          righe := v_conta; prima_rotta := r.id; ultima_impronta := v_precedente;
          return next;
          return;
        end if;
        v_precedente := r.impronta;
      end loop;
      righe := v_conta; prima_rotta := null; ultima_impronta := v_precedente;
      return next;
    end
  $$;
revoke execute on function public.verifica_registro() from public, anon;
grant execute on function public.verifica_registro() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Parametri: aliquote, provvigioni, soglie, listino. Un gruppo per chiave (per esempio
-- «calcolo» o «imposte»), con data di validità. Non si modificano: si aggiunge una versione.
-- ---------------------------------------------------------------------------------------

create table public.parametri (
  id uuid primary key default gen_random_uuid(),
  chiave text not null check (chiave ~ '^[a-z][a-z0-9_]{0,59}$'),
  valore jsonb not null check (jsonb_typeof(valore) = 'object'),
  valido_dal date not null,
  -- true = valore di esempio messo dalla migrazione (il repository è pubblico): da sostituire.
  esempio boolean not null default false,
  nota text check (char_length(nota) <= 500),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now()
);
create index parametri_chiave_idx on public.parametri (chiave, valido_dal desc, creato_il desc);

alter table public.parametri enable row level security;
revoke all on public.parametri from anon, authenticated;
grant select, insert on public.parametri to authenticated;

create policy parametri_lettura on public.parametri
  for select to authenticated
  using ((select public.e_interno()));

create policy parametri_nuova_versione_admin on public.parametri
  for insert to authenticated
  with check ((select public.e_admin()) and not esempio);

/** Il valore di un gruppo di parametri valido a una data (oggi, se non indicata). */
create function public.parametro(p_chiave text, p_data date default current_date) returns jsonb
  language sql stable set search_path = ''
  as $$
    select p.valore from public.parametri p
    where p.chiave = p_chiave and p.valido_dal <= p_data
    order by p.valido_dal desc, p.creato_il desc
    limit 1
  $$;
revoke execute on function public.parametro(text, date) from public, anon;
grant execute on function public.parametro(text, date) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Codici brevi stabili (ML-031, AS-010, RR-004): un contatore per prefisso.
-- ---------------------------------------------------------------------------------------

create table public.contatori_codici (
  prefisso text primary key check (prefisso ~ '^[A-Z]{2}$'),
  ultimo integer not null check (ultimo >= 0)
);

alter table public.contatori_codici enable row level security;
revoke all on public.contatori_codici from anon, authenticated;

create function public.nuovo_codice(p_prefisso text) returns text
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_numero integer;
    begin
      if p_prefisso !~ '^[A-Z]{2}$' then
        raise exception 'Prefisso di codice non valido: %', p_prefisso using errcode = '22023';
      end if;
      insert into public.contatori_codici as c (prefisso, ultimo) values (p_prefisso, 1)
      on conflict (prefisso) do update set ultimo = c.ultimo + 1
      returning ultimo into v_numero;
      return p_prefisso || '-' || lpad(v_numero::text, 3, '0');
    end
  $$;
revoke execute on function public.nuovo_codice(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- Ricerca: testo normalizzato (minuscole, senza accenti né punteggiatura). Parole da
-- ignorare e varianti («quarto» → Quartu) le gestisce il gestionale prima della query.
-- ---------------------------------------------------------------------------------------

create function public.normalizza(p_testo text) returns text
  language sql immutable parallel safe set search_path = ''
  as $$
    select trim(regexp_replace(
      translate(lower(coalesce(p_testo, '')),
        'àáâäãåāèéêëēìíîïīòóôöõøōùúûüūçñ''’`´',
        'aaaaaaaeeeeeiiiiiooooooouuuuucn    '),
      '[^a-z0-9]+', ' ', 'g'))
  $$;

-- ---------------------------------------------------------------------------------------
-- Token personali per il server MCP: Claude lavora con gli stessi permessi di chi li crea.
-- ---------------------------------------------------------------------------------------

create table public.token_mcp (
  id uuid primary key default gen_random_uuid(),
  utente_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  nome text not null check (char_length(nome) between 1 and 80),
  -- Il token non si salva mai: solo l'impronta SHA-256 e l'inizio per riconoscerlo.
  impronta text not null unique check (impronta ~ '^[0-9a-f]{64}$'),
  inizio text not null check (char_length(inizio) between 4 and 16),
  permesso text not null default 'scrittura' check (permesso in ('lettura', 'scrittura')),
  scade_il timestamptz not null,
  revocato_il timestamptz,
  ultimo_uso_il timestamptz,
  creato_il timestamptz not null default now(),
  check (scade_il > creato_il and scade_il <= creato_il + interval '366 days')
);
create index token_mcp_utente_idx on public.token_mcp (utente_id, creato_il desc);

alter table public.token_mcp enable row level security;
revoke all on public.token_mcp from anon, authenticated;
grant select, insert on public.token_mcp to authenticated;
grant update (revocato_il) on public.token_mcp to authenticated;

-- Un token lo creano solo amministratore e soci, per sé; lo vedono e lo revocano loro.
create policy token_mcp_lettura on public.token_mcp
  for select to authenticated
  using ((utente_id = (select auth.uid()) and (select public.e_interno())) or (select public.e_admin()));

create policy token_mcp_creazione on public.token_mcp
  for insert to authenticated
  with check (utente_id = (select auth.uid()) and (select public.e_interno()) and revocato_il is null);

create policy token_mcp_revoca on public.token_mcp
  for update to authenticated
  using ((utente_id = (select auth.uid()) and (select public.e_interno())) or (select public.e_admin()))
  with check (revocato_il is not null);

-- ---------------------------------------------------------------------------------------
-- Il sito pubblico dentro il gestionale: anche i soci lavorano richieste e iscritti e
-- gestiscono immobili e progetti (prima lo poteva fare solo l'amministratore).
-- ---------------------------------------------------------------------------------------

create policy richieste_lettura_interni on public.richieste
  for select to authenticated using ((select public.e_interno()));
create policy richieste_modifica_interni on public.richieste
  for update to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy iscritti_lettura_interni on public.iscritti
  for select to authenticated using ((select public.e_interno()));
create policy iscritti_modifica_interni on public.iscritti
  for update to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy immobili_interni on public.immobili
  for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy immobili_foto_interni on public.immobili_foto
  for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy progetti_interni on public.progetti
  for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy progetti_foto_interni on public.progetti_foto
  for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

-- ---------------------------------------------------------------------------------------
-- Registro: le tabelle di questa migrazione e quelle del sito. Tra parentesi le colonne
-- con dati personali, che nel registro compaiono come «***».
-- ---------------------------------------------------------------------------------------

create trigger profili_registro after insert or update or delete on public.profili
  for each row execute function public.registra_modifica('nome', 'email');
create trigger inviti_registro after insert or update or delete on public.inviti
  for each row execute function public.registra_modifica('nome', 'email');
create trigger parametri_registro after insert or update or delete on public.parametri
  for each row execute function public.registra_modifica();
create trigger token_mcp_registro after insert or update or delete on public.token_mcp
  for each row execute function public.registra_modifica('impronta');
create trigger richieste_registro after insert or update or delete on public.richieste
  for each row execute function public.registra_modifica(
    'nome', 'telefono', 'email', 'messaggio', 'indirizzo', 'note', 'ip_impronta', 'user_agent');
create trigger iscritti_registro after insert or update or delete on public.iscritti
  for each row execute function public.registra_modifica('email', 'ip_impronta');
create trigger immobili_registro after insert or update or delete on public.immobili
  for each row execute function public.registra_modifica();
create trigger progetti_registro after insert or update or delete on public.progetti
  for each row execute function public.registra_modifica();
