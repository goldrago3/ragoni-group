-- Ragoni Group · Fase 1: le richieste che arrivano dai moduli del sito e gli
-- iscritti alla lista degli immobili.
--
-- Chi può fare cosa:
-- - il sito scrive solo dal server, con la chiave segreta (src/pages/api/richiesta.ts),
--   dopo aver controllato i dati; la chiave segreta non passa dalle policy;
-- - chi visita il sito (ruolo `anon`) non legge e non scrive nulla;
-- - un utente con una riga in `amministratori` legge tutto e aggiorna stato e note;
-- - `e_admin()` dice alle policy chi sta chiedendo.

-- Chi può entrare nel pannello (quando ci sarà): una riga per utente di Supabase Auth.
-- Le righe si aggiungono a mano dalla dashboard di Supabase.
create table public.amministratori (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120),
  creato_il timestamptz not null default now()
);

-- `security definer` perché la policy di `amministratori` usa questa stessa funzione:
-- letta con i permessi del chiamante andrebbe in ciclo.
create function public.e_admin() returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select exists (
      select 1 from public.amministratori where id = (select auth.uid())
    )
  $$;

revoke execute on function public.e_admin() from public, anon;
grant execute on function public.e_admin() to authenticated;

-- Tiene aggiornata la colonna `aggiornato_il` a ogni modifica.
create function public.tocca_aggiornato_il() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      new.aggiornato_il = now();
      return new;
    end
  $$;

-- Richiamata, messaggio dai contatti, proposta di vendita di un immobile.
create table public.richieste (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('richiamata', 'contatto', 'vendita')),
  -- Lavorazione interna: si cambia dalla dashboard.
  stato text not null default 'nuova'
    check (stato in ('nuova', 'contattata', 'in_corso', 'chiusa', 'spam')),
  nome text not null check (char_length(nome) between 1 and 120),
  telefono text check (char_length(telefono) <= 30),
  email text check (char_length(email) <= 254),
  messaggio text check (char_length(messaggio) <= 4000),
  -- Servizio o argomento da cui parte la richiesta (casa, ristrutturazioni, aste, …).
  interesse text check (char_length(interesse) <= 40),
  -- Scheda immobile da cui parte la richiesta: è il nome del file in src/content/immobili.
  immobile_slug text check (char_length(immobile_slug) <= 120),
  -- Solo per le proposte di vendita.
  indirizzo text check (char_length(indirizzo) <= 200),
  stato_immobile text
    check (stato_immobile in ('da_ristrutturare', 'abitabile', 'ristrutturato', 'altro')),
  mq numeric(8, 2) check (mq > 0),
  lingua text not null default 'it' check (lingua in ('it', 'en')),
  -- Pagina del sito da cui è partito il modulo.
  pagina text check (char_length(pagina) <= 300),
  -- Versione dell'informativa privacy mostrata sotto il modulo.
  informativa_versione text check (char_length(informativa_versione) <= 60),
  -- Impronta non reversibile dell'indirizzo IP: serve solo al limite di invii.
  ip_impronta text check (char_length(ip_impronta) <= 64),
  user_agent text check (char_length(user_agent) <= 300),
  -- true = inviata a meno di un secondo e mezzo dalla comparsa del modulo.
  sospetta boolean not null default false,
  note text,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  constraint richieste_recapito check (telefono is not null or email is not null)
);
create index richieste_creato_idx on public.richieste (creato_il desc);
create index richieste_stato_idx on public.richieste (stato, creato_il desc);
create index richieste_impronta_idx on public.richieste (ip_impronta, creato_il desc);

create trigger richieste_aggiornato before update on public.richieste
  for each row execute function public.tocca_aggiornato_il();

-- Chi vuole sapere per primo quando un immobile arriva sul mercato.
-- Il consenso è esplicito (casella nel modulo) e si può revocare: `disiscritto_il`.
create table public.iscritti (
  id uuid primary key default gen_random_uuid(),
  -- Sempre in minuscolo: una persona, una riga.
  email text not null unique
    check (email = lower(email) and char_length(email) between 3 and 254),
  cerco text not null default 'entrambi' check (cerco in ('entrambi', 'vendita', 'affitto')),
  lingua text not null default 'it' check (lingua in ('it', 'en')),
  consenso_il timestamptz not null default now(),
  informativa_versione text check (char_length(informativa_versione) <= 60),
  disiscritto_il timestamptz,
  ip_impronta text check (char_length(ip_impronta) <= 64),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index iscritti_impronta_idx on public.iscritti (ip_impronta, aggiornato_il desc);

create trigger iscritti_aggiornato before update on public.iscritti
  for each row execute function public.tocca_aggiornato_il();

alter table public.amministratori enable row level security;
alter table public.richieste enable row level security;
alter table public.iscritti enable row level security;

-- Permessi di tabella: niente per chi non ha fatto il login.
revoke all on public.amministratori, public.richieste, public.iscritti from anon, authenticated;
grant select on public.amministratori, public.richieste, public.iscritti to authenticated;
-- L'admin cambia solo la lavorazione: i dati scritti dalle persone non si toccano.
grant update (stato, note) on public.richieste to authenticated;
grant update (disiscritto_il) on public.iscritti to authenticated;

create policy amministratori_lettura on public.amministratori
  for select to authenticated
  using (id = (select auth.uid()) or (select public.e_admin()));

create policy richieste_lettura_admin on public.richieste
  for select to authenticated
  using ((select public.e_admin()));

create policy richieste_modifica_admin on public.richieste
  for update to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));

create policy iscritti_lettura_admin on public.iscritti
  for select to authenticated
  using ((select public.e_admin()));

create policy iscritti_modifica_admin on public.iscritti
  for update to authenticated
  using ((select public.e_admin()))
  with check ((select public.e_admin()));
