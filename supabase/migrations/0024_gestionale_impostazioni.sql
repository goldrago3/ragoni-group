-- Gestionale, impostazioni e privacy: il registro attività non tiene i dati personali che la
-- cancellazione toglie dalle schede, e la cancellazione toglie anche il testo libero che restava.
--
-- Il registro non si modifica mai, nemmeno dopo una cancellazione (0004): quello che ci entra
-- resta per sempre. Per questo i trigger lo scrivono come «***». Fino a qui nascondevano nome,
-- recapiti, indirizzo, nazionalità e note della scheda; azienda, ruolo, sito, CAP, comune e
-- provincia restavano in chiaro, e con loro una persona si riconosce anche senza il nome.
-- Lo stesso per il testo libero dei clienti di Ragoni Renovation e per le note interne di
-- posizioni e flussi degli investitori.
--
-- Le voci già scritte restano come sono: il registro non si tocca. In produzione non ci sono
-- ancora dati veri, quindi da qui in avanti non entra niente di personale.

-- ---------------------------------------------------------------------------------------
-- Registro: più colonne personali
-- ---------------------------------------------------------------------------------------

drop trigger contatti_registro on public.contatti;
create trigger contatti_registro after insert or update or delete on public.contatti
  for each row execute function public.registra_modifica(
    'nome', 'telefono', 'email', 'pec', 'linkedin', 'indirizzo', 'note', 'nazionalita',
    'sito', 'azienda', 'ruolo_aziendale', 'cap', 'comune', 'provincia');

-- Del cliente restano leggibili servizio, stato, date e il partner che l'ha segnalato: servono
-- alla fee e alle provvigioni. Il resto è testo che parla della persona, o il suo budget.
drop trigger clienti_renovation_registro on public.clienti_renovation;
create trigger clienti_renovation_registro after insert or update or delete on public.clienti_renovation
  for each row execute function public.registra_modifica(
    'profilo', 'cosa_cerca', 'note', 'come_ci_ha_conosciuti', 'zona', 'budget', 'prossimo_passo');

-- Le note interne di posizioni e flussi parlano dell'investitore (solleciti, accordi): nel
-- registro resta che una nota è cambiata, non il testo (la 0019 lo lasciava leggibile).
drop trigger posizioni_note_registro on public.posizioni_note;
create trigger posizioni_note_registro after insert or update or delete on public.posizioni_note
  for each row execute function public.registra_modifica('testo');
drop trigger flussi_note_registro on public.flussi_note;
create trigger flussi_note_registro after insert or update or delete on public.flussi_note
  for each row execute function public.registra_modifica('testo');

-- ---------------------------------------------------------------------------------------
-- Cancellazione: anche zona, budget e prossimo passo del cliente, e le note delle posizioni
-- ---------------------------------------------------------------------------------------

/**
 * Cancella i dati di una persona. Restituisce 'completa' oppure 'parziale' (se ci sono
 * fatture da conservare o posizioni ancora aperte: restano nome, indirizzo e dati fiscali).
 * I file collegati alla persona li cancella il server dall'archivio.
 *
 * Rispetto alla 0010: del cliente Renovation si tolgono anche zona, budget e prossimo passo;
 * nella cancellazione completa spariscono le note interne delle sue posizioni e dei loro flussi
 * (con le posizioni aperte restano, come i contratti).
 */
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
