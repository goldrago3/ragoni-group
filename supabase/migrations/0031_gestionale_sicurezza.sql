-- Ragoni Group · Gestionale, sicurezza: il database risponde alle persone solo attraverso il
-- server del gestionale.
--
-- Perché. Il browser non parla mai con il database: ogni richiesta passa dal server, che la
-- controlla (schemi Zod, ruoli, limiti di frequenza) e poi la esegue con il ruolo `authenticated`,
-- i claims della persona e in più il claim «canale» ('web' o 'mcp', vedi
-- gestionale/src/server/db/tipi.ts e DECISIONI.md, D-003). Supabase però accetta anche richieste
-- dirette con il token della persona: la Data API (PostgREST) e GraphQL eseguono le query con lo
-- stesso ruolo e quasi gli stessi claims, e saltano tutti i controlli del server. Valevano RLS,
-- grant e vincoli, ma per esempio chi aveva un account poteva scrivere eventi finti nel registro,
-- che non si cancella più (SICUREZZA.md, lacune C1 e C2).
--
-- Il claim «canale» lo mette solo il server: un token emesso da Supabase Auth non ce l'ha, e la
-- persona non può aggiungerlo (il token è firmato; i dati che può scrivere da sé stanno dentro
-- user_metadata, non al primo livello dei claims). Da qui:
--
-- 1. canale_valido(): vero solo se la richiesta arriva dal server (canale 'web' o 'mcp').
-- 2. Su ogni tabella di public con la RLS, la policy restrittiva «solo_dal_server»: senza canale
--    non si legge e non si scrive nessuna riga, qualunque cosa aprano le altre policy, che restano
--    come sono (una policy restrittiva si somma in «e» alle permissive). Una tabella nuova la deve
--    avere anche lei: gestionale/test/db/permessi.test.ts fallisce se manca. Si aggiunge così:
--      create policy solo_dal_server on public.<tabella> as restrictive for all to authenticated
--        using ((select public.canale_valido())) with check ((select public.canale_valido()));
-- 3. ruolo_attivo() ed e_admin() rispondono null e false senza canale. Le funzioni security
--    definer non passano dalla RLS: decidono chi può fare cosa con queste due, direttamente o
--    attraverso e_interno(), e_collaboratore(), e_investitore(), e_cliente(), mio_contatto(),
--    vede_cantiere(), assegnato_cantiere(), cliente_cantiere(), vede_contatto(), mia_operazione(),
--    mia_posizione() e bene_dei_miei_cantieri(), che si basano tutte su ruolo_attivo(). Così anche
--    quelle eseguibili da `authenticated` non aprono nulla a una chiamata diretta.
-- 4. registra_evento rifiuta chi non arriva dal server né dal ruolo di servizio (42501).
--
-- Chi non cambia. Il sito pubblico scrive richieste e iscritti con la chiave segreta (service_role,
-- che non passa dalla RLS: src/lib/server/archivio.ts alla radice) e non legge come persona; anon
-- resta com'era (immobili e progetti pubblicati, policy solo per authenticated). Il server del
-- gestionale usa service_role per ciò che non appartiene a una persona (tentativi di accesso,
-- contatori, lavori pianificati) e il canale per tutto il resto.
--
-- Una conseguenza da sapere: le policy di Storage del bucket «foto» del sito (0003) usano e_admin(),
-- quindi un amministratore non carica più foto con il suo token direttamente dalla Storage API.
-- Le foto si caricano dal pannello di Supabase o, quando ci sarà, dal gestionale (dal server).

-- ---------------------------------------------------------------------------------------
-- 1. Il canale del server
-- ---------------------------------------------------------------------------------------

/**
 * Vero solo se la richiesta arriva dal server del gestionale: il claim «canale» al primo livello
 * dei claims, che un token di Supabase Auth non ha. I valori sono quelli di
 * gestionale/src/server/db/tipi.ts. Non serve security definer: legge solo i claims.
 */
create function public.canale_valido() returns boolean
  language sql stable set search_path = ''
  as $$ select coalesce((select auth.jwt()) ->> 'canale', '') in ('web', 'mcp') $$;
revoke execute on function public.canale_valido() from public, anon;
grant execute on function public.canale_valido() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 2. Solo dal server, su ogni tabella con la RLS
-- ---------------------------------------------------------------------------------------

-- Dal catalogo, non da un elenco scritto a mano: vale anche per le tabelle dei moduli in
-- costruzione che esistono già. La policy è restrittiva: le permissive di ogni tabella restano le
-- stesse e continuano a decidere chi vede cosa; questa toglie tutto a chi arriva senza canale.
-- `(select …)` fa calcolare la funzione una volta per query, non una per riga.
do $$
  declare
    v_tabella text;
  begin
    for v_tabella in
      select c.relname
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
      order by c.relname
    loop
      execute format('drop policy if exists solo_dal_server on public.%I', v_tabella);
      execute format(
        'create policy solo_dal_server on public.%I as restrictive for all to authenticated '
          || 'using ((select public.canale_valido())) with check ((select public.canale_valido()))',
        v_tabella);
    end loop;
  end
$$;

-- ---------------------------------------------------------------------------------------
-- 3. Le funzioni dei ruoli: niente ruolo senza canale
-- ---------------------------------------------------------------------------------------

-- Uguale alla 0004, più il canale.
create or replace function public.ruolo_attivo() returns text
  language sql stable security definer set search_path = ''
  as $$
    select case
      when p.ruolo in ('amministratore', 'socio')
        and coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then null
      else p.ruolo
    end
    from public.profili p
    where p.id = (select auth.uid()) and p.attivo and (select public.canale_valido())
  $$;

-- Uguale alla 0004, più il canale. Vale anche per le policy del sito (0001-0003) e di Storage.
create or replace function public.e_admin() returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select (select public.canale_valido())
      and exists (select 1 from public.amministratori a where a.id = (select auth.uid()))
      and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      and not exists (
        select 1 from public.profili p where p.id = (select auth.uid()) and not p.attivo
      )
  $$;

-- ---------------------------------------------------------------------------------------
-- 4. Gli eventi del registro: solo dal server
-- ---------------------------------------------------------------------------------------

-- Uguale alla 0012, più il controllo di chi chiama, prima di tutto il resto: una chiamata diretta
-- con il token di Supabase si ferma qui, senza conoscere gli eventi ammessi e senza prendere il
-- blocco del registro (che rallenterebbe tutti). Il ruolo di servizio passa: il server scrive come
-- «sistema» gli eventi senza una persona (per esempio i tentativi di accesso respinti).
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

-- ---------------------------------------------------------------------------------------
-- 5. Eventi in più: rotazione delle chiavi e tentativi respinti (ASVS V11.1.1, V16.3.1-V16.3.3)
-- ---------------------------------------------------------------------------------------

-- Uguale alla definizione del punto 4, con quattro eventi in più che scrive solo il server:
-- - chiavi_ricifrate: l'amministratore ha riscritto i dati riservati con la chiave di cifratura
--   attiva (Impostazioni › Chiavi di cifratura); nei dettagli righe e versione, mai i dati;
-- - mfa_negata: un codice sbagliato della seconda verifica, all'accesso o all'attivazione. Con
--   l'inizio dell'impronta dell'email, come accesso_negato; ne restano pochi, perché dopo
--   cinque codici sbagliati il gestionale blocca (blocco_accesso);
-- - token_rifiutato: un token MCP scritto bene ma sconosciuto, revocato, scaduto o di una persona
--   non più attiva. Con l'inizio del token, che si confronta con l'elenco dei token; il server ne
--   scrive al massimo qualcuno l'ora, perché chiunque può provarne;
-- - permesso_negato: una persona entrata ha chiesto una pagina o un'azione che il suo ruolo non
--   apre. Con il percorso; il server lo scrive al massimo una volta ogni dieci minuti per persona.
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
        'mfa_azzerata', 'chiavi_ricifrate', 'mfa_negata', 'token_rifiutato', 'permesso_negato'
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
