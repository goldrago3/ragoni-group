-- Ragoni Group · Fase 2: immobili e progetti nel database.
--
-- Oggi il sito li legge dai file di src/content. Queste tabelle hanno gli stessi
-- campi (vedi src/content.config.ts): servono il giorno in cui gli immobili si
-- gestiranno da un pannello invece che dai file.
--
-- Chi può fare cosa:
-- - chiunque legge solo le righe con `pubblicato = true`;
-- - un utente in `amministratori` legge e scrive tutto;
-- - le fotografie seguono la riga a cui appartengono.

create table public.immobili (
  id uuid primary key default gen_random_uuid(),
  -- Diventa l'indirizzo della pagina: /immobili/<slug>
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  pubblicato boolean not null default false,
  titolo text not null check (char_length(titolo) between 1 and 200),
  titolo_en text check (char_length(titolo_en) <= 200),
  contratto text not null check (contratto in ('vendita', 'affitto')),
  stato text not null default 'disponibile'
    check (stato in ('disponibile', 'in_trattativa', 'venduto', 'affittato')),
  citta text not null check (char_length(citta) between 1 and 80),
  zona text check (char_length(zona) <= 80),
  indirizzo text check (char_length(indirizzo) <= 200),
  tipo text not null
    check (tipo in ('appartamento', 'casa', 'villa', 'locale_commerciale', 'ufficio', 'terreno', 'box')),
  mq numeric(8, 2) not null check (mq > 0),
  locali smallint check (locali > 0),
  bagni smallint check (bagni > 0),
  piano text check (char_length(piano) <= 40),
  classe_energetica text check (char_length(classe_energetica) <= 10),
  -- In euro. Per l'affitto è il canone mensile. Vuoto = «Prezzo su richiesta».
  prezzo numeric(12, 2) check (prezzo > 0),
  sintesi text not null check (char_length(sintesi) between 1 and 400),
  sintesi_en text check (char_length(sintesi_en) <= 400),
  testo text,
  testo_en text,
  pubblicato_il date not null default current_date,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index immobili_elenco_idx on public.immobili (pubblicato, pubblicato_il desc);

create trigger immobili_aggiornato before update on public.immobili
  for each row execute function public.tocca_aggiornato_il();

create table public.immobili_foto (
  id uuid primary key default gen_random_uuid(),
  immobile_id uuid not null references public.immobili (id) on delete cascade,
  -- Percorso del file nel bucket `foto` (migrazione 0003).
  percorso text not null check (char_length(percorso) between 1 and 300),
  alt text not null default '' check (char_length(alt) <= 200),
  alt_en text check (char_length(alt_en) <= 200),
  posizione smallint not null default 0,
  creato_il timestamptz not null default now()
);
create index immobili_foto_immobile_idx on public.immobili_foto (immobile_id, posizione);

create table public.progetti (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  pubblicato boolean not null default false,
  titolo text not null check (char_length(titolo) between 1 and 200),
  titolo_en text check (char_length(titolo_en) <= 200),
  citta text not null check (char_length(citta) between 1 and 80),
  intervento text not null
    check (intervento in ('frazionamento', 'cambio_destinazione_uso', 'ristrutturazione_completa', 'ristrutturazione_parziale')),
  mq numeric(8, 2) not null check (mq > 0),
  durata_mesi numeric(4, 1) not null check (durata_mesi > 0),
  anno smallint not null check (anno between 2000 and 2100),
  -- Solo per i frazionamenti: quante unità prima e dopo.
  unita_prima smallint check (unita_prima > 0),
  unita_dopo smallint check (unita_dopo > 0),
  sintesi text not null check (char_length(sintesi) between 1 and 400),
  sintesi_en text check (char_length(sintesi_en) <= 400),
  testo text,
  testo_en text,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index progetti_elenco_idx on public.progetti (pubblicato, anno desc);

create trigger progetti_aggiornato before update on public.progetti
  for each row execute function public.tocca_aggiornato_il();

create table public.progetti_foto (
  id uuid primary key default gen_random_uuid(),
  progetto_id uuid not null references public.progetti (id) on delete cascade,
  percorso text not null check (char_length(percorso) between 1 and 300),
  -- Prima dei lavori, dopo, oppure una foto qualsiasi della galleria.
  momento text not null default 'galleria' check (momento in ('prima', 'dopo', 'galleria')),
  alt text not null default '' check (char_length(alt) <= 200),
  alt_en text check (char_length(alt_en) <= 200),
  posizione smallint not null default 0,
  creato_il timestamptz not null default now()
);
create index progetti_foto_progetto_idx on public.progetti_foto (progetto_id, posizione);

alter table public.immobili enable row level security;
alter table public.immobili_foto enable row level security;
alter table public.progetti enable row level security;
alter table public.progetti_foto enable row level security;

revoke all on public.immobili, public.immobili_foto, public.progetti, public.progetti_foto
  from anon, authenticated;
grant select on public.immobili, public.immobili_foto, public.progetti, public.progetti_foto
  to anon, authenticated;
grant insert, update, delete on public.immobili, public.immobili_foto, public.progetti, public.progetti_foto
  to authenticated;

-- Lettura pubblica: solo ciò che è pubblicato.
create policy immobili_lettura_pubblica on public.immobili
  for select to anon, authenticated
  using (pubblicato);

create policy immobili_foto_lettura_pubblica on public.immobili_foto
  for select to anon, authenticated
  using (exists (select 1 from public.immobili i where i.id = immobile_id and i.pubblicato));

create policy progetti_lettura_pubblica on public.progetti
  for select to anon, authenticated
  using (pubblicato);

create policy progetti_foto_lettura_pubblica on public.progetti_foto
  for select to anon, authenticated
  using (exists (select 1 from public.progetti p where p.id = progetto_id and p.pubblicato));

-- L'admin vede anche le bozze e scrive tutto.
create policy immobili_admin on public.immobili
  for all to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));

create policy immobili_foto_admin on public.immobili_foto
  for all to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));

create policy progetti_admin on public.progetti
  for all to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));

create policy progetti_foto_admin on public.progetti_foto
  for all to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));
