-- Ragoni Group · Fase 3: l'archivio delle fotografie di immobili e progetti.
--
-- Un bucket pubblico: le foto pubblicate si leggono dal loro indirizzo, senza login.
-- Caricare, sostituire e cancellare: solo un utente in `amministratori`.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'foto',
  'foto',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
on conflict (id) do nothing;

create policy foto_inserimento_admin on storage.objects
  for insert to authenticated
  with check (bucket_id = 'foto' and (select public.e_admin()));

create policy foto_modifica_admin on storage.objects
  for update to authenticated
  using (bucket_id = 'foto' and (select public.e_admin()))
  with check (bucket_id = 'foto' and (select public.e_admin()));

create policy foto_cancellazione_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'foto' and (select public.e_admin()));
