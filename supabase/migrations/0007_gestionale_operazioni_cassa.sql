-- Ragoni Group · Gestionale, operazioni e soldi: gate della scheda, unità in vendita,
-- prospetto di ripartizione, cassa (salvadanai, movimenti, quadratura, estratti conto),
-- capitale di soci e investitori per operazione e calendario di rimborsi e distribuzioni.
--
-- Chi può fare cosa:
-- - amministratore e soci (con MFA) leggono e scrivono tutto;
-- - un investitore legge solo le sue posizioni e i loro flussi (e, dalle funzioni
--   dell'area riservata, un riepilogo delle sue operazioni): mai i dati di un altro;
-- - collaboratori e clienti non vedono nulla di queste tabelle.
-- - Nessun paniere: ogni posizione è il capitale di una persona in una sola operazione.

-- ---------------------------------------------------------------------------------------
-- Gate della scheda operazione: aperto, chiuso o condizione sospensiva, con chi lo chiude.
-- ---------------------------------------------------------------------------------------

create table public.operazioni_gate (
  id uuid primary key default gen_random_uuid(),
  operazione_id uuid not null references public.operazioni (id) on delete cascade,
  gate text not null check (gate in (
    'conformita', 'frazionabilita', 'occupazione', 'titolo_vincoli', 'condominio')),
  stato text not null default 'aperto' check (stato in ('aperto', 'chiuso', 'condizione_sospensiva')),
  -- Chi lo deve chiudere (tecnico, notaio, avvocato, amministratore di condominio, …).
  responsabile_id uuid references public.contatti (id) on delete set null,
  -- Chi l'ha segnato chiuso (o sospensivo) e quando: li scrive il trigger.
  chiuso_da uuid references auth.users (id) on delete set null,
  chiuso_il timestamptz,
  note text check (char_length(note) <= 2000),
  aggiornato_il timestamptz not null default now(),
  unique (operazione_id, gate)
);

create function public.prepara_gate() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      if new.stato = 'aperto' then
        new.chiuso_da := null;
        new.chiuso_il := null;
      elsif tg_op = 'INSERT' or new.stato is distinct from old.stato then
        new.chiuso_da := (select auth.uid());
        new.chiuso_il := now();
      end if;
      return new;
    end
  $$;

create trigger operazioni_gate_prepara before insert or update on public.operazioni_gate
  for each row execute function public.prepara_gate();
create trigger operazioni_gate_aggiornato before update on public.operazioni_gate
  for each row execute function public.tocca_aggiornato_il();

-- Ogni operazione nasce con i suoi cinque gate aperti.
create function public.crea_gate_operazione() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      insert into public.operazioni_gate (operazione_id, gate)
      select new.id, g from unnest(array[
        'conformita', 'frazionabilita', 'occupazione', 'titolo_vincoli', 'condominio']) as g
      on conflict do nothing;
      return new;
    end
  $$;
revoke execute on function public.crea_gate_operazione() from public, anon, authenticated;

create trigger operazioni_crea_gate after insert on public.operazioni
  for each row execute function public.crea_gate_operazione();

-- ---------------------------------------------------------------------------------------
-- Unità finali in vendita, una per una.
-- ---------------------------------------------------------------------------------------

create table public.unita (
  id uuid primary key default gen_random_uuid(),
  operazione_id uuid not null references public.operazioni (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  mq numeric(8, 2) check (mq > 0),
  prezzo_atteso numeric(14, 2) check (prezzo_atteso > 0),
  prezzo_listino numeric(14, 2) check (prezzo_listino > 0),
  stato text not null default 'progetto' check (stato in (
    'progetto', 'in_vendita', 'proposta', 'preliminare', 'venduta')),
  prezzo_vendita numeric(14, 2) check (prezzo_vendita > 0),
  acquirente_id uuid references public.contatti (id) on delete set null,
  data_proposta date,
  data_preliminare date,
  data_rogito date,
  -- L'annuncio sul sito pubblico, se c'è.
  immobile_sito_id uuid references public.immobili (id) on delete set null,
  note text check (char_length(note) <= 2000),
  posizione smallint not null default 0,
  aggiornato_il timestamptz not null default now(),
  unique (operazione_id, nome),
  check (stato <> 'venduta' or prezzo_vendita is not null)
);

create trigger unita_aggiornato before update on public.unita
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Prospetto di ripartizione alla chiusura: prima si restituiscono i capitali, poi si
-- divide l'utile secondo le quote. Lo calcola il server (src/conti/ripartizione.ts); qui
-- si conserva la versione approvata.
-- ---------------------------------------------------------------------------------------

create table public.ripartizioni (
  id uuid primary key default gen_random_uuid(),
  operazione_id uuid not null references public.operazioni (id) on delete cascade,
  versione smallint not null check (versione > 0),
  prospetto jsonb not null check (jsonb_typeof(prospetto) = 'object' and pg_column_size(prospetto) <= 100000),
  ricavi numeric(14, 2) not null,
  costi numeric(14, 2) not null,
  utile numeric(14, 2) not null,
  stato text not null default 'bozza' check (stato in ('bozza', 'approvata')),
  approvata_da uuid references auth.users (id) on delete set null,
  approvata_il timestamptz,
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  unique (operazione_id, versione),
  check ((stato = 'approvata') = (approvata_il is not null))
);

-- ---------------------------------------------------------------------------------------
-- Cassa. Il conto comune è uno solo e i suoi soldi sono divisi in salvadanai: uno per
-- persona (i suoi soldi non ancora messi in un'operazione) e uno per operazione. La somma
-- dei saldi deve coincidere con il saldo della banca (quadratura).
-- ---------------------------------------------------------------------------------------

create table public.salvadanai (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('persona', 'operazione', 'generale')),
  nome text not null unique check (char_length(nome) between 1 and 120),
  contatto_id uuid unique references public.contatti (id) on delete restrict,
  operazione_id uuid unique references public.operazioni (id) on delete restrict,
  -- Budget dell'operazione: quanto si prevede di spendere in tutto.
  budget numeric(14, 2) check (budget >= 0),
  attivo boolean not null default true,
  note text check (char_length(note) <= 2000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check ((tipo = 'persona') = (contatto_id is not null)),
  check ((tipo = 'operazione') = (operazione_id is not null)),
  check (tipo = 'operazione' or budget is null)
);

create trigger salvadanai_aggiornato before update on public.salvadanai
  for each row execute function public.tocca_aggiornato_il();

create table public.movimenti (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  salvadanaio_id uuid not null references public.salvadanai (id) on delete restrict,
  tipo text not null check (tipo in ('versamento', 'restituzione', 'spesa', 'incasso', 'spostamento')),
  -- Solo per gli spostamenti: il salvadanaio che riceve.
  verso_salvadanaio_id uuid references public.salvadanai (id) on delete restrict,
  -- Solo per spese e incassi: le stesse voci del Calcolo ROI, per il consuntivo.
  voce text check (voce in (
    'acquisto', 'imposte', 'provvigione_acquisto', 'notaio', 'oneri_asta', 'opere', 'imprevisti',
    'tecnico', 'condominio', 'comune_catasto', 'mutuo', 'utenze', 'assicurazione', 'avvocato',
    'staging', 'provvigione_vendita', 'interessi', 'compenso_gestione', 'caparra', 'vendita',
    'cessione_preliminare', 'rimborso', 'altro')),
  descrizione text not null check (char_length(descrizione) between 1 and 300),
  -- Sempre positivo: il verso lo dà il tipo.
  importo numeric(14, 2) not null check (importo > 0),
  -- La persona: chi versa o riceve (se il salvadanaio è di un'operazione) e chi ha pagato
  -- di tasca una spesa fuori dal conto.
  contatto_id uuid references public.contatti (id) on delete restrict,
  -- Pagata fuori dal conto (contanti, di tasca): non tocca la banca ed è un prestito della
  -- persona all'operazione.
  fuori_banca boolean not null default false,
  -- Impegno non ancora pagato: non tocca saldo e banca, conta come «bloccato».
  previsto boolean not null default false,
  documento_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  -- L'effetto sul conto in banca, calcolato.
  effetto_banca numeric(14, 2) generated always as (
    case
      when previsto then 0
      when tipo in ('versamento', 'incasso') then importo
      when tipo = 'restituzione' then -importo
      when tipo = 'spesa' and not fuori_banca then -importo
      else 0
    end
  ) stored,
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check ((tipo = 'spostamento') = (verso_salvadanaio_id is not null)),
  check (verso_salvadanaio_id is null or verso_salvadanaio_id <> salvadanaio_id),
  check ((tipo in ('spesa', 'incasso')) = (voce is not null)),
  check (not fuori_banca or (tipo = 'spesa' and contatto_id is not null)),
  check (not (fuori_banca and previsto))
);
create index movimenti_salvadanaio_idx on public.movimenti (salvadanaio_id, data);
create index movimenti_verso_idx on public.movimenti (verso_salvadanaio_id, data);
create index movimenti_data_idx on public.movimenti (data desc);

/** Versamenti e restituzioni sul salvadanaio di un'operazione dicono di chi sono i soldi. */
create function public.controlla_movimento() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_tipo text;
    begin
      select tipo into v_tipo from public.salvadanai where id = new.salvadanaio_id;
      if new.tipo in ('versamento', 'restituzione') and v_tipo <> 'persona' and new.contatto_id is null then
        raise exception 'Indica la persona che versa o riceve i soldi.' using errcode = '22023';
      end if;
      if new.tipo in ('versamento', 'restituzione') and v_tipo = 'persona' then
        new.contatto_id := (select contatto_id from public.salvadanai where id = new.salvadanaio_id);
      end if;
      return new;
    end
  $$;
revoke execute on function public.controlla_movimento() from public, anon, authenticated;

create trigger movimenti_controlla before insert or update on public.movimenti
  for each row execute function public.controlla_movimento();
create trigger movimenti_aggiornato before update on public.movimenti
  for each row execute function public.tocca_aggiornato_il();

/** L'effetto di un movimento sul saldo di un salvadanaio (sorgente o destinazione). */
create function public.effetto_salvadanaio(p_movimento public.movimenti, p_salvadanaio uuid) returns numeric
  language sql immutable set search_path = ''
  as $$
    select case
      when p_movimento.previsto then 0
      when p_movimento.tipo = 'spostamento' and p_movimento.verso_salvadanaio_id = p_salvadanaio then p_movimento.importo
      when p_movimento.salvadanaio_id <> p_salvadanaio then 0
      when p_movimento.tipo in ('versamento', 'incasso') then p_movimento.importo
      when p_movimento.tipo in ('restituzione', 'spostamento') then -p_movimento.importo
      when p_movimento.tipo = 'spesa' and not p_movimento.fuori_banca then -p_movimento.importo
      else 0
    end
  $$;

/**
 * Saldo di ogni salvadanaio a una data, con le spese previste («bloccato»). Gira con i
 * permessi di chi chiede (security invoker): un utente senza accesso alla cassa vede zero.
 */
create function public.saldi_salvadanai(p_data date default current_date)
  returns table (salvadanaio_id uuid, saldo numeric, bloccato numeric, ultimo_movimento date)
  language sql stable set search_path = ''
  as $$
    select s.id,
      coalesce(sum(public.effetto_salvadanaio(m, s.id)), 0)::numeric(14, 2),
      coalesce(sum(m.importo) filter (where m.previsto and m.tipo = 'spesa' and m.salvadanaio_id = s.id), 0)::numeric(14, 2),
      max(m.data) filter (where not m.previsto)
    from public.salvadanai s
    left join public.movimenti m
      on (m.salvadanaio_id = s.id or m.verso_salvadanaio_id = s.id) and m.data <= p_data
    group by s.id
  $$;
revoke execute on function public.saldi_salvadanai(date) from public, anon;
grant execute on function public.saldi_salvadanai(date) to authenticated, service_role;

create table public.quadrature (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  saldo_banca numeric(14, 2) not null,
  -- La somma dei saldi dei salvadanai a quella data: la calcola il trigger.
  somma_salvadanai numeric(14, 2) not null default 0,
  differenza numeric(14, 2) generated always as (saldo_banca - somma_salvadanai) stored,
  note text check (char_length(note) <= 2000),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now()
);
create index quadrature_data_idx on public.quadrature (data desc, creato_il desc);

create function public.prepara_quadratura() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      new.somma_salvadanai := coalesce((
        select sum(m.effetto_banca) from public.movimenti m where m.data <= new.data), 0);
      return new;
    end
  $$;
revoke execute on function public.prepara_quadratura() from public, anon, authenticated;

create trigger quadrature_prepara before insert or update on public.quadrature
  for each row execute function public.prepara_quadratura();

-- Estratti conto importati in CSV, riga per riga, da abbinare ai movimenti.
create table public.estratti_conto (
  id uuid primary key default gen_random_uuid(),
  nome_file text not null check (char_length(nome_file) between 1 and 200),
  banca text check (char_length(banca) <= 80),
  dal date,
  al date,
  righe integer not null default 0 check (righe >= 0),
  saldo_finale numeric(14, 2),
  documento_id uuid references public.documenti (id) on delete set null,
  importato_da uuid references auth.users (id) on delete set null default auth.uid(),
  importato_il timestamptz not null default now()
);

create table public.righe_estratto (
  id uuid primary key default gen_random_uuid(),
  estratto_id uuid not null references public.estratti_conto (id) on delete cascade,
  data date not null,
  data_valuta date,
  descrizione text not null check (char_length(descrizione) <= 500),
  -- Con il segno della banca: positivo entra, negativo esce.
  importo numeric(14, 2) not null check (importo <> 0),
  -- Impronta di data, importo e descrizione (più l'ordine in giornata): la stessa riga
  -- importata due volte è un doppione.
  impronta text not null unique check (impronta ~ '^[0-9a-f]{64}$'),
  movimento_id uuid references public.movimenti (id) on delete set null,
  stato text not null default 'da_abbinare' check (stato in ('da_abbinare', 'abbinata', 'ignorata')),
  note text check (char_length(note) <= 500),
  check ((stato = 'abbinata') = (movimento_id is not null))
);
create index righe_estratto_stato_idx on public.righe_estratto (stato, data);
create unique index righe_estratto_movimento_idx on public.righe_estratto (movimento_id) where movimento_id is not null;

-- ---------------------------------------------------------------------------------------
-- Soci e investitori: capitale per operazione, con tre formule.
-- - prestito: rendimento fisso annuo sul capitale;
-- - quota_utile: una quota dell'utile dell'operazione;
-- - conto_investitore: operazione per conto dell'investitore, a noi il compenso di gestione.
-- ---------------------------------------------------------------------------------------

create table public.posizioni (
  id uuid primary key default gen_random_uuid(),
  operazione_id uuid not null references public.operazioni (id) on delete restrict,
  contatto_id uuid not null references public.contatti (id) on delete restrict,
  formula text not null check (formula in ('prestito', 'quota_utile', 'conto_investitore')),
  capitale numeric(14, 2) not null check (capitale > 0),
  tasso_annuo numeric(7, 6) check (tasso_annuo between 0 and 1),
  quota_utile numeric(7, 6) check (quota_utile between 0 and 1),
  compenso_percentuale numeric(7, 6) check (compenso_percentuale between 0 and 1),
  compenso_fisso numeric(14, 2) check (compenso_fisso >= 0),
  data_inizio date,
  scadenza date,
  stato text not null default 'bozza' check (stato in ('bozza', 'attiva', 'rimborsata', 'chiusa')),
  contratto_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  unique (operazione_id, contatto_id, formula),
  check (formula <> 'prestito' or tasso_annuo is not null),
  check (formula <> 'quota_utile' or quota_utile is not null),
  check (formula <> 'conto_investitore' or compenso_percentuale is not null or compenso_fisso is not null),
  check (scadenza is null or data_inizio is null or scadenza >= data_inizio)
);
create index posizioni_contatto_idx on public.posizioni (contatto_id);
create index posizioni_operazione_idx on public.posizioni (operazione_id);

create trigger posizioni_aggiornato before update on public.posizioni
  for each row execute function public.tocca_aggiornato_il();

-- Calendario di versamenti, rimborsi e distribuzioni di ogni posizione.
create table public.flussi (
  id uuid primary key default gen_random_uuid(),
  posizione_id uuid not null references public.posizioni (id) on delete cascade,
  tipo text not null check (tipo in (
    'versamento', 'rimborso_capitale', 'interessi', 'distribuzione_utile', 'compenso_gestione')),
  data_prevista date not null,
  importo_previsto numeric(14, 2) not null check (importo_previsto > 0),
  data_effettiva date,
  importo_effettivo numeric(14, 2) check (importo_effettivo > 0),
  movimento_id uuid references public.movimenti (id) on delete set null,
  note text check (char_length(note) <= 500),
  aggiornato_il timestamptz not null default now(),
  check ((data_effettiva is null) = (importo_effettivo is null))
);
create index flussi_posizione_idx on public.flussi (posizione_id, data_prevista);
create index flussi_data_idx on public.flussi (data_prevista) where data_effettiva is null;

create trigger flussi_aggiornato before update on public.flussi
  for each row execute function public.tocca_aggiornato_il();

/** La posizione appartiene all'investitore che sta chiedendo? */
create function public.mia_posizione(p_posizione uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select public.e_investitore() and exists (
      select 1 from public.posizioni p
      where p.id = p_posizione and p.contatto_id = public.mio_contatto() and p.stato <> 'bozza')
  $$;

/** L'investitore che sta chiedendo ha una posizione in questa operazione? */
create function public.mia_operazione(p_operazione uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select public.e_investitore() and exists (
      select 1 from public.posizioni p
      where p.operazione_id = p_operazione and p.contatto_id = public.mio_contatto() and p.stato <> 'bozza')
  $$;

revoke execute on function public.mia_posizione(uuid), public.mia_operazione(uuid) from public, anon;
grant execute on function public.mia_posizione(uuid), public.mia_operazione(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------------------------

alter table public.operazioni_gate enable row level security;
alter table public.unita enable row level security;
alter table public.ripartizioni enable row level security;
alter table public.salvadanai enable row level security;
alter table public.movimenti enable row level security;
alter table public.quadrature enable row level security;
alter table public.estratti_conto enable row level security;
alter table public.righe_estratto enable row level security;
alter table public.posizioni enable row level security;
alter table public.flussi enable row level security;

revoke all on public.operazioni_gate, public.unita, public.ripartizioni, public.salvadanai,
  public.movimenti, public.quadrature, public.estratti_conto, public.righe_estratto,
  public.posizioni, public.flussi from anon, authenticated;

grant select, insert, update, delete on public.unita, public.ripartizioni, public.salvadanai,
  public.movimenti, public.estratti_conto, public.righe_estratto, public.posizioni, public.flussi
  to authenticated;
-- I gate nascono con l'operazione: si aggiornano, non si creano né si cancellano a mano.
grant select, update on public.operazioni_gate to authenticated;
-- Una quadratura è una fotografia: non si modifica.
grant select, insert, delete on public.quadrature to authenticated;

create policy operazioni_gate_interni on public.operazioni_gate for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy unita_interni on public.unita for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy ripartizioni_interni on public.ripartizioni for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy salvadanai_interni on public.salvadanai for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy movimenti_interni on public.movimenti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy quadrature_interni on public.quadrature for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy estratti_conto_interni on public.estratti_conto for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy righe_estratto_interni on public.righe_estratto for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy posizioni_interni on public.posizioni for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy flussi_interni on public.flussi for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

-- L'investitore: solo le sue posizioni (non le bozze) e i loro flussi.
create policy posizioni_investitore on public.posizioni for select to authenticated
  using ((select public.e_investitore()) and contatto_id = (select public.mio_contatto()) and stato <> 'bozza');
create policy flussi_investitore on public.flussi for select to authenticated
  using (public.mia_posizione(posizione_id));

-- L'investitore legge i documenti segnati per gli investitori delle sue operazioni.
create policy documenti_investitore on public.documenti for select to authenticated
  using (visibile_investitori and operazione_id is not null and public.mia_operazione(operazione_id));

-- ---------------------------------------------------------------------------------------
-- Registro
-- ---------------------------------------------------------------------------------------

create trigger operazioni_gate_registro after insert or update or delete on public.operazioni_gate
  for each row execute function public.registra_modifica();
create trigger unita_registro after insert or update or delete on public.unita
  for each row execute function public.registra_modifica();
create trigger ripartizioni_registro after insert or update or delete on public.ripartizioni
  for each row execute function public.registra_modifica();
create trigger salvadanai_registro after insert or update or delete on public.salvadanai
  for each row execute function public.registra_modifica();
create trigger movimenti_registro after insert or update or delete on public.movimenti
  for each row execute function public.registra_modifica();
create trigger quadrature_registro after insert or update or delete on public.quadrature
  for each row execute function public.registra_modifica();
create trigger estratti_conto_registro after insert or update or delete on public.estratti_conto
  for each row execute function public.registra_modifica();
create trigger righe_estratto_registro after insert or update or delete on public.righe_estratto
  for each row execute function public.registra_modifica('descrizione');
create trigger posizioni_registro after insert or update or delete on public.posizioni
  for each row execute function public.registra_modifica();
create trigger flussi_registro after insert or update or delete on public.flussi
  for each row execute function public.registra_modifica();
