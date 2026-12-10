-- 0035 · Integrazione di rubrica e sopralluogo: quali dati riservati ci sono, per i soci; i file
-- mandati all'archivio e mai confermati, per la pulizia notturna.
--
-- Dati riservati presenti. Codice fiscale, IBAN e documento d'identità stanno cifrati in
-- contatti_riservati (0005), che la RLS fa leggere al solo amministratore. Il socio, nella scheda
-- della rubrica, non sapeva nemmeno se ci sono: per un contratto o un bonifico chiedeva a vuoto.
-- riservati_presenti() dice soltanto sì o no per ciascuno, mai il dato (nemmeno cifrato) e mai le
-- ultime cifre dell'IBAN, e solo agli interni: e_interno() vuole la seconda verifica e il canale
-- del server (0031), quindi con il token di Supabase non risponde niente. Nessuna riga se della
-- persona non c'è niente. La firma è quella della prima stesura della 0033 (che la definiva così):
-- dove quella è già passata, «create or replace» la riscrive uguale invece di fallire.
--
-- File mai confermati. Il caricamento diretto (src/server/documenti.ts) dà al browser un link
-- firmato per mandare il file all'archivio e una ricevuta da confermare entro un quarto d'ora; solo
-- la conferma scrive la scheda in documenti. Un file mandato e mai confermato (telefono spento,
-- rete persa, pagina chiusa) resta nell'archivio senza scheda e nessuno lo vede più. La pulizia
-- di conservazione (/api/conservazione, col ruolo di servizio) chiede qui quali sono e li toglie
-- con l'API dello Storage (le righe di storage.objects non si cancellano a mano). Un file conta
-- solo se tutto dice che è un caricamento mai confermato:
-- - è nel bucket «archivio» da più di un giorno (la ricevuta scade in un quarto d'ora; il link di
--   caricamento dello Storage in due ore);
-- - il percorso è quello dei documenti: ambito/id/id del documento/nome del file;
-- - nessuna scheda in documenti ha quel percorso;
-- - nel registro non c'è niente per quel documento: una scheda tolta a mano dal database lascia
--   il suo file, che si guarda prima di decidere.
-- Al massimo mille per volta, i più vecchi prima. Solo il ruolo di servizio la esegue.

create or replace function public.riservati_presenti(p_contatto uuid)
  returns table (codice_fiscale boolean, iban boolean, documento boolean)
  language sql stable security definer set search_path = ''
  as $$
    select r.codice_fiscale_cifrato is not null, r.iban_cifrato is not null, r.documento_cifrato is not null
    from public.contatti_riservati r
    where r.contatto_id = p_contatto and (select public.e_interno())
  $$;
revoke execute on function public.riservati_presenti(uuid) from public, anon;
grant execute on function public.riservati_presenti(uuid) to authenticated;

comment on function public.riservati_presenti(uuid) is
  'Quali dati riservati della persona ci sono (sì o no, mai il dato): solo per gli interni dal server.';

create function public.file_mai_confermati(p_quanti integer default 200)
  returns table (percorso text)
  language sql stable security definer set search_path = ''
  as $$
    select o.name
    from storage.objects o
    where o.bucket_id = 'archivio'
      and o.created_at < now() - interval '1 day'
      and o.name ~ '^[a-z]+/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$'
      and not exists (select 1 from public.documenti d where d.percorso = o.name)
      and not exists (
        select 1 from public.registro r
        where r.tabella = 'documenti' and r.riga_id = split_part(o.name, '/', 3)
      )
    order by o.created_at, o.name
    limit least(greatest(coalesce(p_quanti, 0), 0), 1000)
  $$;
revoke execute on function public.file_mai_confermati(integer) from public, anon, authenticated;
grant execute on function public.file_mai_confermati(integer) to service_role;

comment on function public.file_mai_confermati(integer) is
  'I file dell''archivio mandati con il link firmato e mai confermati (nessuna scheda, mai): per la pulizia notturna.';
