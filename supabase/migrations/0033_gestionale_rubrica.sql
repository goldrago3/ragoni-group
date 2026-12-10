-- Ragoni Group · Gestionale, rubrica: le note dei collegamenti sono dati della persona. Non
-- restano nel registro e se ne vanno con la cancellazione dei suoi dati.
--
-- Le note dei collegamenti («cugino del venditore, richiamare dopo le 18») parlano della persona:
-- 1. come il testo dello storico (0005) e le note della scheda (0024), nel registro entrano come
--    «***»: il trigger collegamenti_registro passa la colonna note a registra_modifica();
-- 2. la cancellazione dei dati di una persona le svuota: cancella_dati_contatto() riparte dalla sua
--    ultima versione (0024) e in più toglie le note dei collegamenti della persona, sia nella
--    cancellazione completa sia in quella parziale. Il collegamento e il suo ruolo (agente,
--    impresa…) restano: dicono quale parte ha avuto la persona in un immobile, un'operazione o un
--    cantiere, non chi è. Il resto della funzione, controlli e grant compresi, è identico alla 0024.
--
-- Nessuna tabella, colonna, policy o funzione nuova. I dati riservati (contatti_riservati) restano
-- come sono (0005, D-007): li legge e li scrive solo l'amministratore, e la rubrica non apre ai soci
-- nemmeno il sapere quali ci sono.

-- ---------------------------------------------------------------------------------------
-- Registro: la nota di un collegamento è un dato personale
-- ---------------------------------------------------------------------------------------

drop trigger collegamenti_registro on public.collegamenti;
create trigger collegamenti_registro after insert or update or delete on public.collegamenti
  for each row execute function public.registra_modifica('note');

-- ---------------------------------------------------------------------------------------
-- Privacy: la cancellazione toglie anche le note dei collegamenti (ultima versione: 0024)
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
          where p.contatto_id = p_contatto and p.stato in ('bozza', 'attiva'));

      delete from public.contatti_storico where contatto_id = p_contatto;
      -- 0033: le note dei collegamenti parlano della persona; il ruolo (agente, impresa…) resta.
      update public.collegamenti set note = null where contatto_id = p_contatto and note is not null;
      update public.clienti_renovation
        set profilo = null, cosa_cerca = null, note = null, come_ci_ha_conosciuti = null,
            zona = null, budget = null, prossimo_passo = null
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
      perform public.registra_evento('cancellazione_dati', jsonb_build_object('contatto_id', p_contatto, 'esito', 'completa'));
      return 'completa';
    end
  $$;
revoke execute on function public.cancella_dati_contatto(uuid) from public, anon;
grant execute on function public.cancella_dati_contatto(uuid) to authenticated;
