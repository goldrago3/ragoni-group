-- Ragoni Group · Gestionale, soci e investitori: periodicità degli interessi dei prestiti e
-- stime delle posizioni.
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
