-- Ragoni Group · Gestionale, fatture e scadenze: fatture attive e passive con le loro righe
-- (la XML FatturaPA la genera e la valida il server), scadenzario, importazioni da fogli di
-- calcolo e lavorazione degli iscritti del sito.
--
-- Chi può fare cosa:
-- - amministratore e soci (con MFA): tutto;
-- - il cliente di Ragoni Renovation legge le fatture che gli abbiamo emesso (la nostra fee);
-- - gli altri ruoli: niente.

-- ---------------------------------------------------------------------------------------
-- Fatture
-- ---------------------------------------------------------------------------------------

create table public.fatture (
  id uuid primary key default gen_random_uuid(),
  direzione text not null check (direzione in ('attiva', 'passiva')),
  -- Chi emette (attive) o chi riceve (passive) fra le nostre società: i dati sono parametri.
  societa text not null default 'group' check (societa in ('group', 'renovation')),
  -- TD01 fattura, TD04 nota di credito, TD06 parcella, …
  tipo_documento text not null default 'TD01' check (tipo_documento ~ '^TD[0-9]{2}$'),
  numero text not null check (char_length(numero) between 1 and 20),
  data date not null,
  controparte_id uuid not null references public.contatti (id) on delete restrict,
  operazione_id uuid references public.operazioni (id) on delete set null,
  cantiere_id uuid references public.cantieri (id) on delete set null,
  incarico_id uuid references public.incarichi (id) on delete set null,
  descrizione text check (char_length(descrizione) <= 1000),
  imponibile numeric(14, 2) not null default 0,
  iva numeric(14, 2) not null default 0,
  -- Ritenuta d'acconto, se c'è.
  ritenuta numeric(14, 2) not null default 0 check (ritenuta >= 0),
  totale numeric(14, 2) generated always as (imponibile + iva) stored,
  scadenza date,
  stato text not null default 'bozza' check (stato in (
    'bozza', 'emessa', 'inviata', 'consegnata', 'scartata', 'ricevuta', 'pagata', 'annullata')),
  pagata_il date,
  -- Invio allo SDI (per le attive): identificativo e ultimo stato comunicato dal provider.
  sdi_identificativo text check (char_length(sdi_identificativo) <= 60),
  sdi_stato text check (char_length(sdi_stato) <= 40),
  sdi_aggiornato_il timestamptz,
  xml_documento_id uuid references public.documenti (id) on delete set null,
  pdf_documento_id uuid references public.documenti (id) on delete set null,
  movimento_id uuid references public.movimenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  testo_ricerca text not null default '',
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check ((stato = 'pagata') = (pagata_il is not null)),
  check (direzione = 'attiva' or stato in ('ricevuta', 'pagata', 'annullata', 'bozza'))
);
-- Il numero è unico per società, anno e direzione (le passive per fornitore).
create unique index fatture_attive_numero_idx on public.fatture (societa, extract(year from data), numero)
  where direzione = 'attiva';
create unique index fatture_passive_numero_idx on public.fatture (controparte_id, extract(year from data), numero)
  where direzione = 'passiva';
create index fatture_scadenza_idx on public.fatture (scadenza) where stato not in ('pagata', 'annullata');
create index fatture_controparte_idx on public.fatture (controparte_id);

create function public.prepara_fattura() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      new.testo_ricerca := public.normalizza(concat_ws(' ',
        'fattura', new.numero, new.descrizione,
        (select c.nome from public.contatti c where c.id = new.controparte_id)));
      return new;
    end
  $$;
revoke execute on function public.prepara_fattura() from public, anon, authenticated;

create trigger fatture_prepara before insert or update on public.fatture
  for each row execute function public.prepara_fattura();
create trigger fatture_aggiornato before update on public.fatture
  for each row execute function public.tocca_aggiornato_il();

create table public.fatture_righe (
  id uuid primary key default gen_random_uuid(),
  fattura_id uuid not null references public.fatture (id) on delete cascade,
  numero_linea smallint not null check (numero_linea between 1 and 9999),
  descrizione text not null check (char_length(descrizione) between 1 and 1000),
  quantita numeric(12, 3) not null default 1 check (quantita > 0),
  unita_misura text check (char_length(unita_misura) <= 10),
  prezzo_unitario numeric(14, 2) not null,
  -- Aliquota IVA in percento (22, 10, 4, 0); con 0 serve la natura dell'operazione.
  aliquota_iva numeric(5, 2) not null check (aliquota_iva between 0 and 100),
  natura text check (natura ~ '^N[1-7](\.[0-9])?$'),
  importo numeric(14, 2) generated always as (round(quantita * prezzo_unitario, 2)) stored,
  unique (fattura_id, numero_linea),
  check ((aliquota_iva = 0) = (natura is not null))
);

alter table public.incarichi_tranche
  add constraint incarichi_tranche_fattura_fk foreign key (fattura_id) references public.fatture (id) on delete set null;

-- ---------------------------------------------------------------------------------------
-- Scadenze scritte a mano (le altre arrivano dallo scadenzario, migrazione 0010).
-- ---------------------------------------------------------------------------------------

create table public.scadenze (
  id uuid primary key default gen_random_uuid(),
  titolo text not null check (char_length(titolo) between 1 and 200),
  data date not null,
  tipo text not null default 'altro' check (tipo in (
    'pagamento', 'incasso', 'fiscale', 'documento', 'appuntamento', 'altro')),
  importo numeric(14, 2) check (importo >= 0),
  bene_id uuid references public.beni (id) on delete cascade,
  operazione_id uuid references public.operazioni (id) on delete cascade,
  cantiere_id uuid references public.cantieri (id) on delete cascade,
  stato text not null default 'aperta' check (stato in ('aperta', 'fatta', 'annullata')),
  note text check (char_length(note) <= 1000),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index scadenze_data_idx on public.scadenze (data) where stato = 'aperta';

create trigger scadenze_aggiornato before update on public.scadenze
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Importazioni da Google Sheets ed Excel: ogni prova e ogni importazione, con l'esito.
-- ---------------------------------------------------------------------------------------

create table public.importazioni (
  id uuid primary key default gen_random_uuid(),
  preset text not null check (preset in (
    'pipeline', 'lotti', 'censimento', 'esiti', 'movimenti', 'rubrica', 'clienti_renovation',
    'prezziario', 'estratto_conto', 'libero')),
  nome_file text not null check (char_length(nome_file) between 1 and 200),
  -- La mappatura delle colonne usata: {colonna del foglio: campo del gestionale}.
  mappatura jsonb not null check (jsonb_typeof(mappatura) = 'object'),
  prova boolean not null,
  righe_lette integer not null default 0,
  righe_importate integer not null default 0,
  doppioni integer not null default 0,
  scartate integer not null default 0,
  -- I primi errori, riga per riga: mai i dati delle righe.
  errori jsonb not null default '[]'::jsonb check (jsonb_typeof(errori) = 'array' and pg_column_size(errori) <= 50000),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------
-- Iscritti del sito: lavorazione (stato e note), come per le richieste.
-- ---------------------------------------------------------------------------------------

alter table public.iscritti
  add column stato text not null default 'nuovo' check (stato in ('nuovo', 'contattato', 'cliente', 'archiviato')),
  add column note text check (char_length(note) <= 4000);
grant update (stato, note) on public.iscritti to authenticated;

-- Le note possono contenere dati della persona: nel registro compaiono come «***».
drop trigger iscritti_registro on public.iscritti;
create trigger iscritti_registro after insert or update or delete on public.iscritti
  for each row execute function public.registra_modifica('email', 'ip_impronta', 'note');

-- ---------------------------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------------------------

alter table public.fatture enable row level security;
alter table public.fatture_righe enable row level security;
alter table public.scadenze enable row level security;
alter table public.importazioni enable row level security;

revoke all on public.fatture, public.fatture_righe, public.scadenze, public.importazioni
  from anon, authenticated;
grant select, insert, update, delete on public.fatture, public.fatture_righe, public.scadenze
  to authenticated;
-- Lo storico delle importazioni non si riscrive.
grant select, insert on public.importazioni to authenticated;

create policy fatture_interni on public.fatture for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy fatture_righe_interni on public.fatture_righe for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy scadenze_interni on public.scadenze for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy importazioni_interni on public.importazioni for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()) and creato_da = (select auth.uid()));

-- Il cliente legge le fatture che gli abbiamo emesso.
create policy fatture_cliente on public.fatture for select to authenticated
  using ((select public.e_cliente()) and direzione = 'attiva' and stato not in ('bozza', 'annullata')
    and controparte_id = (select public.mio_contatto()));
create policy fatture_righe_cliente on public.fatture_righe for select to authenticated
  using (exists (select 1 from public.fatture f where f.id = fattura_id));

create trigger fatture_registro after insert or update or delete on public.fatture
  for each row execute function public.registra_modifica();
create trigger fatture_righe_registro after insert or update or delete on public.fatture_righe
  for each row execute function public.registra_modifica();
create trigger scadenze_registro after insert or update or delete on public.scadenze
  for each row execute function public.registra_modifica();
create trigger importazioni_registro after insert or update or delete on public.importazioni
  for each row execute function public.registra_modifica();
