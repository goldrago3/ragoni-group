-- Ragoni Group · Gestionale, scouting: mercato libero (Pipeline, Chiamate, Archivio), aste
-- (Censimento, Lotti vivi, Archivio esiti), Calcolo ROI salvato, check list documentale e
-- sopralluoghi da telefono.
--
-- Chi può fare cosa: solo amministratore e soci, con MFA. Collaboratori, investitori e
-- clienti non vedono lo scouting. Le «Note mie» stanno sul bene (migrazione 0005) e le
-- scrive solo l'amministratore; Claude scrive le note AI, in coda.

-- ---------------------------------------------------------------------------------------
-- Mercato libero: una riga di Pipeline per ogni bene trovato sul mercato.
-- Link, MQ, Occupazione, Offerta max e Prezzo limite sono dati del bene: non si ripetono.
-- ---------------------------------------------------------------------------------------

create table public.annunci (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null unique references public.beni (id) on delete cascade,
  -- Agente o proprietario da chiamare.
  contatto_id uuid references public.contatti (id) on delete set null,
  prezzo_richiesto numeric(14, 2) check (prezzo_richiesto > 0),
  struttura text not null default 'da_decidere'
    check (struttura in ('acquisto', 'cessione_preliminare', 'da_decidere')),
  stato text not null default 'da_chiamare' check (stato in (
    'da_chiamare', 'da_vedere', 'da_offrire', 'offerta_fatta', 'trattativa', 'archiviato')),
  motivo text check (motivo in (
    'prezzo_numeri', 'venduto_ritirato', 'occupato', 'urbanistica', 'luce_distribuzione', 'zona',
    'capitale', 'fuori_modello', 'non_convince', 'in_pausa', 'chiuso_senza_esito', 'altro')),
  prossima_mossa text check (char_length(prossima_mossa) <= 300),
  quando date,
  categoria text check (categoria in ('fraz', 'cambio_uso', 'occasione')),
  -- Da dove arriva: portale, agenzia, passaparola, …
  fonte text check (char_length(fonte) <= 80),
  -- L'archivio: data, motivo e fin dove eravamo arrivati, per poterlo rimettere in Pipeline.
  archiviato_il timestamptz,
  stato_prima text check (stato_prima in (
    'da_chiamare', 'da_vedere', 'da_offrire', 'offerta_fatta', 'trattativa')),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  -- Archiviato vuole un motivo; il motivo c'è solo per gli archiviati.
  constraint annunci_motivo check ((stato = 'archiviato') = (motivo is not null))
);
create index annunci_stato_idx on public.annunci (stato, quando);
create index annunci_contatto_idx on public.annunci (contatto_id);

/** Archiviare ricorda da dove si veniva; rimettere in Pipeline riparte da lì. */
create function public.prepara_annuncio() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      if new.stato = 'archiviato' and (tg_op = 'INSERT' or old.stato <> 'archiviato') then
        new.archiviato_il := now();
        new.stato_prima := case when tg_op = 'UPDATE' then old.stato else null end;
      elsif new.stato <> 'archiviato' and tg_op = 'UPDATE' and old.stato = 'archiviato' then
        new.archiviato_il := null;
        new.motivo := null;
      end if;
      return new;
    end
  $$;

create trigger annunci_prepara before insert or update on public.annunci
  for each row execute function public.prepara_annuncio();
create trigger annunci_aggiornato before update on public.annunci
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Aste: un lotto per bene. Il Censimento è l'elenco di tutti i lotti nel perimetro; quelli
-- promossi sono i Lotti vivi. Ogni esperimento d'asta concluso lascia un esito.
-- ---------------------------------------------------------------------------------------

create table public.lotti (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null unique references public.beni (id) on delete cascade,
  tribunale text check (char_length(tribunale) <= 80),
  -- Procedura: RGE (per esempio 123/2024) e numero del lotto.
  rge text check (char_length(rge) <= 40),
  numero_lotto text check (char_length(numero_lotto) <= 20),
  delegato_id uuid references public.contatti (id) on delete set null,
  custode_id uuid references public.contatti (id) on delete set null,
  esperimento smallint not null default 1 check (esperimento between 1 and 30),
  prezzo_base numeric(14, 2) check (prezzo_base > 0),
  offerta_minima numeric(14, 2) check (offerta_minima > 0),
  rilancio_minimo numeric(12, 2) check (rilancio_minimo > 0),
  cauzione_percentuale numeric(5, 2) check (cauzione_percentuale between 0 and 100),
  termine_offerte timestamptz,
  data_asta timestamptz,
  modalita text check (modalita in ('telematica', 'sincrona_mista', 'presenza')),
  visita_entro date,
  visita timestamptz,
  censimento text not null default 'nuovo'
    check (censimento in ('nuovo', 'promosso', 'watchlist', 'scartato', 'chiuso')),
  stato text not null default 'da_studiare' check (stato in (
    'da_studiare', 'visita_da_chiedere', 'visita_fissata', 'visitato', 'offerta_in_preparazione',
    'offerta_depositata', 'aggiudicato', 'non_aggiudicato', 'rinviata', 'abbandonato')),
  prossima_mossa text check (char_length(prossima_mossa) <= 300),
  quando date,
  motivo_scarto text check (char_length(motivo_scarto) <= 300),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check (offerta_minima is null or prezzo_base is null or offerta_minima <= prezzo_base),
  check (termine_offerte is null or data_asta is null or termine_offerte <= data_asta)
);
create index lotti_censimento_idx on public.lotti (censimento, data_asta);
create unique index lotti_procedura_idx on public.lotti (tribunale, rge, numero_lotto)
  where rge is not null and numero_lotto is not null;

create trigger lotti_aggiornato before update on public.lotti
  for each row execute function public.tocca_aggiornato_il();

create table public.esiti_asta (
  id uuid primary key default gen_random_uuid(),
  lotto_id uuid not null references public.lotti (id) on delete cascade,
  esperimento smallint not null check (esperimento between 1 and 30),
  data_asta date not null,
  prezzo_base numeric(14, 2) check (prezzo_base > 0),
  offerta_minima numeric(14, 2) check (offerta_minima > 0),
  -- Il nostro max a quella data (copia: il max del bene cambia nel tempo).
  nostro_max numeric(14, 2) check (nostro_max >= 0),
  nostro_limite numeric(14, 2) check (nostro_limite >= 0),
  cosa_abbiamo_fatto text not null default 'niente'
    check (cosa_abbiamo_fatto in ('niente', 'studiato', 'visitato', 'offerta', 'gara')),
  nostra_offerta numeric(14, 2) check (nostra_offerta > 0),
  esito text not null check (esito in ('aggiudicato_noi', 'aggiudicato_altri', 'deserta', 'rinviata', 'sospesa')),
  prezzo_aggiudicazione numeric(14, 2) check (prezzo_aggiudicazione > 0),
  offerenti smallint check (offerenti >= 0),
  mq numeric(8, 2) check (mq > 0),
  note text check (char_length(note) <= 2000),
  creato_il timestamptz not null default now(),
  unique (lotto_id, esperimento),
  check ((esito in ('aggiudicato_noi', 'aggiudicato_altri')) = (prezzo_aggiudicazione is not null))
);
create index esiti_asta_data_idx on public.esiti_asta (data_asta desc);

-- ---------------------------------------------------------------------------------------
-- Calcolo ROI: ogni versione salvata (Preventivo o Definitivo) con i dati, i parametri
-- usati e i risultati. I conti li fa il server con src/conti; qui si conserva cosa si è
-- deciso e con quali numeri. Una versione salvata non si modifica: se ne salva un'altra.
-- ---------------------------------------------------------------------------------------

create table public.calcoli (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null references public.beni (id) on delete cascade,
  tipo text not null check (tipo in ('veloce', 'preventivo', 'definitivo')),
  versione smallint not null check (versione > 0),
  titolo text check (char_length(titolo) <= 120),
  dati jsonb not null check (jsonb_typeof(dati) = 'object' and pg_column_size(dati) <= 200000),
  parametri jsonb not null check (jsonb_typeof(parametri) = 'object'),
  -- Calcolato con parametri di esempio (non quelli veri): la pagina lo dice chiaramente.
  parametri_esempio boolean not null default false,
  risultato jsonb not null check (jsonb_typeof(risultato) = 'object'),
  -- I numeri chiave, per elenchi e cruscotto senza rileggere il JSON.
  offerta_max numeric(14, 2),
  prezzo_limite numeric(14, 2),
  roi_peggiore numeric(9, 6),
  roi_target numeric(9, 6),
  roe_target numeric(9, 6),
  esito text check (esito in ('in_target', 'borderline', 'sotto_target')),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  unique (bene_id, tipo, versione)
);
create index calcoli_bene_idx on public.calcoli (bene_id, creato_il desc);

-- ---------------------------------------------------------------------------------------
-- Check list documentale del bene, a sezioni.
-- ---------------------------------------------------------------------------------------

create table public.checklist_voci (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null references public.beni (id) on delete cascade,
  sezione text not null check (sezione in (
    'catasto', 'urbanistica', 'provenienza', 'impianti', 'condominio', 'fiscale')),
  voce text not null check (char_length(voce) between 1 and 200),
  stato text not null default 'da_chiedere' check (stato in (
    'da_chiedere', 'richiesto', 'ricevuto', 'verificato', 'problema', 'non_serve')),
  data date,
  -- Chi la fornisce: una persona della rubrica o, in breve, a parole (venditore, tecnico, …).
  fornitore_id uuid references public.contatti (id) on delete set null,
  fornitore text check (char_length(fornitore) <= 80),
  documento_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  posizione smallint not null default 0,
  aggiornato_il timestamptz not null default now(),
  unique (bene_id, sezione, voce)
);

create trigger checklist_voci_aggiornato before update on public.checklist_voci
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Sopralluoghi da telefono: note, check list rapida e foto (le foto sono documenti).
-- ---------------------------------------------------------------------------------------

create table public.sopralluoghi (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null references public.beni (id) on delete cascade,
  quando timestamptz not null default now(),
  -- Le voci della check list rapida: [{voce, esito: ok|ko|da_verificare, nota}].
  verifiche jsonb not null default '[]'::jsonb
    check (jsonb_typeof(verifiche) = 'array' and pg_column_size(verifiche) <= 20000),
  note text check (char_length(note) <= 8000),
  giudizio text check (giudizio in ('promosso', 'dubbio', 'bocciato')),
  autore_id uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index sopralluoghi_bene_idx on public.sopralluoghi (bene_id, quando desc);

create trigger sopralluoghi_aggiornato before update on public.sopralluoghi
  for each row execute function public.tocca_aggiornato_il();

alter table public.documenti
  add column sopralluogo_id uuid references public.sopralluoghi (id) on delete set null;
create index documenti_sopralluogo_idx on public.documenti (sopralluogo_id);

-- ---------------------------------------------------------------------------------------
-- Permessi: solo interni.
-- ---------------------------------------------------------------------------------------

alter table public.annunci enable row level security;
alter table public.lotti enable row level security;
alter table public.esiti_asta enable row level security;
alter table public.calcoli enable row level security;
alter table public.checklist_voci enable row level security;
alter table public.sopralluoghi enable row level security;

revoke all on public.annunci, public.lotti, public.esiti_asta, public.calcoli,
  public.checklist_voci, public.sopralluoghi from anon, authenticated;
grant select, insert, update, delete on public.annunci, public.lotti, public.esiti_asta,
  public.checklist_voci, public.sopralluoghi to authenticated;
-- Un calcolo salvato non si riscrive: se ne salva una versione nuova (si può cancellare).
grant select, insert, delete on public.calcoli to authenticated;

create policy annunci_interni on public.annunci for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy lotti_interni on public.lotti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy esiti_asta_interni on public.esiti_asta for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy calcoli_interni on public.calcoli for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy checklist_voci_interni on public.checklist_voci for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy sopralluoghi_interni on public.sopralluoghi for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

create trigger annunci_registro after insert or update or delete on public.annunci
  for each row execute function public.registra_modifica();
create trigger lotti_registro after insert or update or delete on public.lotti
  for each row execute function public.registra_modifica();
create trigger esiti_asta_registro after insert or update or delete on public.esiti_asta
  for each row execute function public.registra_modifica();
create trigger calcoli_registro after insert or update or delete on public.calcoli
  for each row execute function public.registra_modifica();
create trigger checklist_voci_registro after insert or update or delete on public.checklist_voci
  for each row execute function public.registra_modifica();
create trigger sopralluoghi_registro after insert or update or delete on public.sopralluoghi
  for each row execute function public.registra_modifica();
