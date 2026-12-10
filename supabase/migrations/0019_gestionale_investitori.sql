-- Ragoni Group · Gestionale, soci e investitori: periodicità degli interessi dei prestiti,
-- stime delle posizioni, note interne di posizioni e flussi in tabelle solo per gli interni.
--
-- Perché le note interne cambiano posto. Con la 0007 l'investitore legge le righe delle sue
-- posizioni e dei loro flussi (policy posizioni_investitore e flussi_investitore), e la RLS
-- sceglie le righe, non le colonne: con la riga leggeva anche la colonna note, che è interna
-- (accordi, solleciti, impressioni su chi investe). Il server del gestionale la metteva a null
-- prima di mostrarla, ma con il suo token un investitore può interrogare il database
-- direttamente, scavalcando il server. Le note passano quindi in due tabelle nuove,
-- posizioni_note e flussi_note, che leggono e scrivono solo amministratore e soci (con MFA);
-- le colonne note di posizioni e flussi si tolgono, dopo averne copiato i dati.
--
-- - posizioni.periodicita_interessi: quando si pagano gli interessi di un prestito (alla
--   scadenza, ogni trimestre, ogni semestre, ogni anno). Serve al piano del prestito del
--   motore dei conti (pianoPrestito); vuota per quote dell'utile e operazioni per conto.
-- - Una posizione firmata (attiva, rimborsata, chiusa) non torna in bozza: l'investitore la
--   vede già e la sua stima all'avvio è ferma.
-- - stime_posizioni: le stime che l'investitore vede nell'area riservata (interessi ancora da
--   ricevere, utile, rimborso, rientro, chiusura, durata). Sempre due valori, il peggiore e il
--   target: mai il solo target (D-033 e specifica dell'area, §1 e §3). Il valore ha il tipo
--   della voce: euro per interessi, utile e rimborso; mese 'AAAA-MM' per rientro e chiusura;
--   mesi interi per la durata. Ogni aggiornamento è una riga nuova: quella in vigore per ogni
--   voce è l'ultima scritta, le altre restano come storico. La stima all'avvio si scrive fino
--   alla firma (posizione in bozza) e poi non si tocca più.
--
-- Chi può fare cosa:
-- - amministratore e soci (con MFA) leggono le stime e ne aggiungono di nuove;
-- - nessuno modifica o cancella una stima: si aggiunge una riga nuova. Le stime se ne vanno
--   solo con la loro posizione (on delete cascade), e il registro tiene traccia di tutto;
-- - un investitore legge le stime delle sue posizioni non in bozza (mia_posizione), mai quelle
--   di un altro;
-- - le note interne di posizioni e flussi le leggono e le scrivono solo amministratore e soci:
--   nessun esterno, nemmeno l'investitore della posizione;
-- - collaboratori e clienti non vedono nulla.

-- ---------------------------------------------------------------------------------------
-- Posizioni: periodicità degli interessi, niente ritorno in bozza dopo la firma.
-- ---------------------------------------------------------------------------------------

alter table public.posizioni
  add column periodicita_interessi text
    check (periodicita_interessi in ('scadenza', 'trimestrale', 'semestrale', 'annuale'));
alter table public.posizioni
  add constraint posizioni_periodicita_solo_prestito
    check (formula = 'prestito' or periodicita_interessi is null);

create function public.proteggi_firma_posizione() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      if old.stato <> 'bozza' and new.stato = 'bozza' then
        raise exception 'Una posizione firmata non torna in bozza: l''investitore la vede già e la stima all''avvio è ferma.'
          using errcode = '22023';
      end if;
      return new;
    end
  $$;
revoke execute on function public.proteggi_firma_posizione() from public, anon, authenticated;

create trigger posizioni_firma before update of stato on public.posizioni
  for each row execute function public.proteggi_firma_posizione();

-- ---------------------------------------------------------------------------------------
-- Stime delle posizioni
-- ---------------------------------------------------------------------------------------

/**
 * Peggiore e target di una stima hanno il tipo della voce e stanno nell'ordine giusto:
 * - euro (interessi_da_ricevere, rimborso, utile): al centesimo, il peggiore non supera il
 *   target; solo l'utile può essere negativo (una perdita nello scenario peggiore);
 * - mese 'AAAA-MM' (rientro, chiusura): il peggiore non viene prima del target (più tardi è peggio);
 * - durata in mesi interi, da 1 a 999: il peggiore non è più corto del target.
 */
create function public.stima_coerente(p_voce text, p_peggiore text, p_target text) returns boolean
  language plpgsql immutable set search_path = ''
  as $$
    begin
      if p_voce is null or p_peggiore is null or p_target is null then
        return false;
      end if;
      if p_voce in ('interessi_da_ricevere', 'rimborso', 'utile') then
        if p_peggiore !~ '^-?[0-9]{1,12}(\.[0-9]{1,2})?$' or p_target !~ '^-?[0-9]{1,12}(\.[0-9]{1,2})?$' then
          return false;
        end if;
        if p_voce <> 'utile' and (p_peggiore::numeric < 0 or p_target::numeric < 0) then
          return false;
        end if;
        return p_peggiore::numeric <= p_target::numeric;
      elsif p_voce in ('rientro', 'chiusura') then
        if p_peggiore !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_target !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
          return false;
        end if;
        return p_peggiore >= p_target;
      elsif p_voce = 'durata' then
        if p_peggiore !~ '^[1-9][0-9]{0,2}$' or p_target !~ '^[1-9][0-9]{0,2}$' then
          return false;
        end if;
        return p_peggiore::integer >= p_target::integer;
      end if;
      return false;
    end
  $$;
-- Serve al vincolo della tabella, che si controlla con i permessi di chi scrive.
revoke execute on function public.stima_coerente(text, text, text) from public, anon;
grant execute on function public.stima_coerente(text, text, text) to authenticated, service_role;

create table public.stime_posizioni (
  id uuid primary key default gen_random_uuid(),
  posizione_id uuid not null references public.posizioni (id) on delete cascade,
  voce text not null check (voce in (
    'interessi_da_ricevere', 'utile', 'rimborso', 'rientro', 'chiusura', 'durata')),
  valore_peggiore text not null,
  valore_target text not null,
  -- La stima all'avvio: si scrive fino alla firma, poi resta com'è.
  avvio boolean not null default false,
  -- La data a cui si riferisce la stima (di solito quella del rendiconto).
  valida_dal date not null default current_date,
  -- La vede anche l'investitore, accanto alla stima.
  nota text check (char_length(nota) <= 1000),
  scritta_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  constraint stime_posizioni_valori_coerenti check (public.stima_coerente(voce, valore_peggiore, valore_target))
);
create index stime_posizioni_posizione_idx on public.stime_posizioni (posizione_id, voce, creato_il desc);

/**
 * Le stime si aggiungono e basta:
 * - una stima non si modifica e non si cancella (se ne aggiunge una nuova); se ne va solo
 *   insieme alla sua posizione;
 * - la stima all'avvio si scrive solo finché la posizione è in bozza;
 * - chi scrive e quando li mette il database: per una persona sempre lei, adesso.
 */
create function public.proteggi_stima_posizione() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_stato text;
    begin
      if tg_op = 'UPDATE' then
        raise exception 'Una stima non si modifica: aggiungi una stima nuova, quella di prima resta nello storico.'
          using errcode = '22023';
      elsif tg_op = 'DELETE' then
        -- Nella cancellazione a cascata la posizione non c'è già più.
        if exists (select 1 from public.posizioni p where p.id = old.posizione_id) then
          raise exception 'Una stima non si cancella: aggiungi una stima nuova, quella di prima resta nello storico.'
            using errcode = '22023';
        end if;
        return old;
      end if;

      select p.stato into v_stato from public.posizioni p where p.id = new.posizione_id;
      if new.avvio and v_stato is distinct from 'bozza' then
        raise exception 'La stima all''avvio si scrive fino alla firma: dopo non cambia più. Aggiungi una stima aggiornata.'
          using errcode = '22023';
      end if;
      -- Un giorno di tolleranza: il database conta i giorni in UTC, Roma è avanti di una o due ore.
      if new.valida_dal > current_date + 1 then
        raise exception 'La data della stima non può essere nel futuro.' using errcode = '22023';
      end if;
      new.scritta_da := coalesce((select auth.uid()), new.scritta_da);
      new.creato_il := now();
      return new;
    end
  $$;
revoke execute on function public.proteggi_stima_posizione() from public, anon, authenticated;

create trigger stime_posizioni_proteggi before insert or update or delete on public.stime_posizioni
  for each row execute function public.proteggi_stima_posizione();

-- ---------------------------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------------------------

alter table public.stime_posizioni enable row level security;
revoke all on public.stime_posizioni from anon, authenticated;
-- Né update né delete: una stima si aggiunge, non si cambia.
grant select, insert on public.stime_posizioni to authenticated;

create policy stime_posizioni_lettura_interni on public.stime_posizioni for select to authenticated
  using ((select public.e_interno()));
create policy stime_posizioni_aggiunta_interni on public.stime_posizioni for insert to authenticated
  with check ((select public.e_interno()));
-- L'investitore: solo le stime delle sue posizioni, e non delle bozze.
create policy stime_posizioni_investitore on public.stime_posizioni for select to authenticated
  using (public.mia_posizione(posizione_id));

-- ---------------------------------------------------------------------------------------
-- Registro
-- ---------------------------------------------------------------------------------------

create trigger stime_posizioni_registro after insert or update or delete on public.stime_posizioni
  for each row execute function public.registra_modifica();

-- ---------------------------------------------------------------------------------------
-- Note interne di posizioni e flussi: fuori dalle righe che legge l'investitore
-- ---------------------------------------------------------------------------------------

/**
 * La nota interna di una posizione (accordi, preferenze, solleciti): una per posizione, con la
 * stessa chiave della posizione, così il registro la ritrova con l'id della posizione. Si toglie
 * con la sua posizione. Una nota vuota non è una nota: si cancella la riga.
 */
create table public.posizioni_note (
  id uuid primary key references public.posizioni (id) on delete cascade,
  testo text not null check (btrim(testo) <> '' and char_length(testo) <= 2000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

/** La nota interna di un flusso (sollecito, accordo sul pagamento): una per flusso, stessa chiave. */
create table public.flussi_note (
  id uuid primary key references public.flussi (id) on delete cascade,
  testo text not null check (btrim(testo) <> '' and char_length(testo) <= 500),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

-- I dati: le note che c'erano passano così come sono (una nota di soli spazi non dice niente),
-- prima dei trigger del registro, che ha già ogni nota nelle righe di posizioni e flussi.
insert into public.posizioni_note (id, testo)
  select p.id, p.note from public.posizioni p where p.note is not null and btrim(p.note) <> '';
insert into public.flussi_note (id, testo)
  select f.id, f.note from public.flussi f where f.note is not null and btrim(f.note) <> '';

alter table public.posizioni drop column note;
alter table public.flussi drop column note;

alter table public.posizioni_note enable row level security;
alter table public.flussi_note enable row level security;
revoke all on public.posizioni_note, public.flussi_note from anon, authenticated;
grant select, insert, update, delete on public.posizioni_note, public.flussi_note to authenticated;

-- Solo gli interni. Nessuna policy per investitori, clienti e collaboratori: per loro queste
-- tabelle sono vuote, anche per le posizioni che sono loro.
create policy posizioni_note_interni on public.posizioni_note for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy flussi_note_interni on public.flussi_note for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

create trigger posizioni_note_aggiornato before update on public.posizioni_note
  for each row execute function public.tocca_aggiornato_il();
create trigger flussi_note_aggiornato before update on public.flussi_note
  for each row execute function public.tocca_aggiornato_il();
-- Come le colonne di prima (0007): nel registro il testo resta leggibile agli interni.
create trigger posizioni_note_registro after insert or update or delete on public.posizioni_note
  for each row execute function public.registra_modifica();
create trigger flussi_note_registro after insert or update or delete on public.flussi_note
  for each row execute function public.registra_modifica();

/**
 * L'esportazione dei dati di una persona (GDPR, migrazione 0010) resta completa: le note
 * interne di posizioni e flussi escono accanto alle loro righe, con la stessa chiave «note» di
 * prima. Il resto è uguale alla 0010.
 */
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
              from public.flussi f where f.posizione_id = p.id), '[]'::jsonb)))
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
