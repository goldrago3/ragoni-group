-- Ragoni Group · Gestionale, eventi del registro.
--
-- Un evento in più nel registro attività: l'amministratore che azzera la seconda verifica di
-- una persona (telefono perso o cambiato). La persona deve riattivare l'app di autenticazione
-- al prossimo accesso; le sue sessioni aperte si chiudono. Il resto della funzione è identico
-- alla 0004.

create or replace function public.registra_evento(p_evento text, p_dettagli jsonb default null) returns void
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if p_evento not in (
        'accesso', 'accesso_negato', 'uscita', 'uscita_ovunque', 'mfa_attivata', 'mfa_verificata',
        'password_cambiata', 'invito_inviato', 'invito_accettato', 'token_creato', 'token_revocato',
        'esportazione_dati', 'cancellazione_dati', 'file_scaricato', 'importazione', 'blocco_accesso',
        'mfa_azzerata'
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
