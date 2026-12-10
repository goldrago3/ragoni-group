-- 0016 · Operazioni: il prospetto di ripartizione approvato.
--
-- Il prospetto di ripartizione si prepara dalla scheda dell'operazione e si conserva in versioni
-- (tabella ripartizioni, migrazione 0007). Quello approvato è la base dei pagamenti a soci e
-- investitori, e l'area riservata ne mostra i numeri: qui il database garantisce che
-- 1. per ogni operazione ci sia al massimo una versione approvata (indice unico parziale);
-- 2. si approvi solo a operazione chiusa, e che chi approva e quando li scriva il database
--    (come per i gate, con prepara_gate);
-- 3. una versione approvata non cambi e non si cancelli: si annulla prima l'approvazione;
-- 4. l'approvazione la annulli solo l'amministratore.
-- Nessuna tabella nuova: permessi, policy e matrice dei permessi restano quelli della 0007.

create unique index ripartizioni_una_approvata on public.ripartizioni (operazione_id)
  where stato = 'approvata';

create function public.prepara_ripartizione() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      if tg_op = 'DELETE' then
        -- Con l'operazione (cancellazione a cascata) se ne va anche la versione approvata.
        if old.stato = 'approvata' and exists (select 1 from public.operazioni o where o.id = old.operazione_id) then
          raise exception 'La versione approvata del prospetto non si elimina: annulla prima l''approvazione.';
        end if;
        return old;
      end if;

      if tg_op = 'UPDATE' and old.stato = 'approvata' then
        if new.stato = 'approvata' then
          if (new.operazione_id, new.versione, new.prospetto, new.ricavi, new.costi, new.utile, new.approvata_da, new.approvata_il)
            is distinct from
            (old.operazione_id, old.versione, old.prospetto, old.ricavi, old.costi, old.utile, old.approvata_da, old.approvata_il) then
            raise exception 'La versione approvata del prospetto non cambia: annulla prima l''approvazione.';
          end if;
          return new;
        end if;
        if not public.e_admin() then
          raise exception 'L''approvazione del prospetto la annulla solo l''amministratore.' using errcode = '42501';
        end if;
        new.approvata_da := null;
        new.approvata_il := null;
        return new;
      end if;

      if new.stato = 'approvata' then
        if not exists (select 1 from public.operazioni o where o.id = new.operazione_id and o.stato = 'chiusa') then
          raise exception 'Il prospetto si approva a operazione chiusa.';
        end if;
        new.approvata_da := (select auth.uid());
        new.approvata_il := now();
      else
        new.approvata_da := null;
        new.approvata_il := null;
      end if;
      return new;
    end
  $$;
revoke execute on function public.prepara_ripartizione() from public, anon, authenticated;

create trigger ripartizioni_prepara before insert or update or delete on public.ripartizioni
  for each row execute function public.prepara_ripartizione();
