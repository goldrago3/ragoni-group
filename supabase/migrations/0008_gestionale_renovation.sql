-- Ragoni Group · Gestionale, Ragoni Renovation e cantieri: clienti, offerte, incarichi e
-- fee, preventivi delle imprese a confronto, computo metrico, prezziario con storico, SAL
-- con approvazione del direttore lavori, varianti, pagamenti per SAL e diario di cantiere.
--
-- Ragoni Renovation è consulente: non è impresa né direttore lavori. Imprese e direttore
-- lavori lavorano e fatturano direttamente al cliente: i loro SAL, le varianti e i pagamenti
-- sono del cliente (pagatore «cliente»); le nostre fatture sono solo la nostra fee.
--
-- Chi può fare cosa:
-- - amministratore e soci (con MFA): tutto;
-- - collaboratori assegnati a un cantiere: leggono computo, SAL, varianti, pagamenti e
--   diario di quel cantiere (un'impresa vede solo i suoi preventivi e i suoi pagamenti);
--   scrivono il diario; l'impresa presenta i suoi SAL e il direttore lavori li approva,
--   sempre da funzioni che controllano chi sono e su quale cantiere;
-- - il cliente vede del suo cantiere SAL presentati, varianti, pagamenti, il diario e i
--   preventivi segnati visibili, la sua offerta e il suo incarico;
-- - investitori: niente.

-- ---------------------------------------------------------------------------------------
-- Clienti di Ragoni Renovation (i dati della persona stanno in rubrica).
-- ---------------------------------------------------------------------------------------

create table public.clienti_renovation (
  id uuid primary key default gen_random_uuid(),
  contatto_id uuid not null unique references public.contatti (id) on delete restrict,
  primo_contatto date not null default current_date,
  come_ci_ha_conosciuti text check (char_length(come_ci_ha_conosciuti) <= 120),
  -- Il partner che l'ha segnalato: 10% della nostra fee per 12 mesi (listino).
  partner_id uuid references public.contatti (id) on delete set null,
  profilo text check (char_length(profilo) <= 1000),
  cosa_cerca text check (char_length(cosa_cerca) <= 1000),
  zona text check (char_length(zona) <= 120),
  budget numeric(14, 2) check (budget >= 0),
  servizio text check (servizio in (
    'call', 'advisory', 'pacchetto_preventivi', 'project_management', 'programma_investitori')),
  stato text not null default 'nuovo' check (stato in (
    'nuovo', 'call_fissata', 'call_fatta', 'offerta_inviata', 'advisory', 'preventivi',
    'incarico_firmato', 'in_cantiere', 'concluso', 'perso')),
  prossimo_passo text check (char_length(prossimo_passo) <= 300),
  quando date,
  note text check (char_length(note) <= 8000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index clienti_renovation_stato_idx on public.clienti_renovation (stato, quando);

create trigger clienti_renovation_aggiornato before update on public.clienti_renovation
  for each row execute function public.tocca_aggiornato_il();

-- Offerte al cliente, a righe dal listino (i prezzi del listino sono parametri).
create table public.offerte_renovation (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clienti_renovation (id) on delete cascade,
  numero text not null unique check (numero ~ '^[0-9]{4}-[0-9]{3,}$'),
  data date not null default current_date,
  valida_fino date,
  stato text not null default 'bozza'
    check (stato in ('bozza', 'inviata', 'accettata', 'rifiutata', 'scaduta')),
  -- Budget lavori su cui si calcola la fee di project management.
  budget_lavori numeric(14, 2) check (budget_lavori >= 0),
  imponibile numeric(14, 2) not null default 0 check (imponibile >= 0),
  note text check (char_length(note) <= 4000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

create trigger offerte_renovation_aggiornato before update on public.offerte_renovation
  for each row execute function public.tocca_aggiornato_il();

create table public.offerte_righe (
  id uuid primary key default gen_random_uuid(),
  offerta_id uuid not null references public.offerte_renovation (id) on delete cascade,
  servizio text not null check (servizio in (
    'call', 'advisory', 'pacchetto_preventivi', 'project_management', 'programma_investitori', 'altro')),
  descrizione text not null check (char_length(descrizione) between 1 and 500),
  importo numeric(14, 2) not null check (importo >= 0),
  -- Advisory e pacchetto preventivi si scalano dalla fee se il cliente firma.
  scalabile boolean not null default false,
  posizione smallint not null default 0
);

-- Incarico firmato: la fee e le sue tranche.
create table public.incarichi (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clienti_renovation (id) on delete restrict,
  offerta_id uuid references public.offerte_renovation (id) on delete set null,
  cantiere_id uuid references public.cantieri (id) on delete set null,
  servizio text not null check (servizio in (
    'advisory', 'pacchetto_preventivi', 'project_management', 'programma_investitori')),
  data_firma date,
  budget_lavori numeric(14, 2) check (budget_lavori >= 0),
  -- Per il programma investitori: il prezzo di vendita finale.
  prezzo_vendita numeric(14, 2) check (prezzo_vendita >= 0),
  fee_calcolata numeric(14, 2) check (fee_calcolata >= 0),
  -- Quanto si scala (advisory e pacchetto già pagati).
  scomputo numeric(14, 2) not null default 0 check (scomputo >= 0),
  fee_concordata numeric(14, 2) check (fee_concordata >= 0),
  stato text not null default 'attivo' check (stato in ('bozza', 'attivo', 'concluso', 'annullato')),
  contratto_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 4000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

create trigger incarichi_aggiornato before update on public.incarichi
  for each row execute function public.tocca_aggiornato_il();

create table public.incarichi_tranche (
  id uuid primary key default gen_random_uuid(),
  incarico_id uuid not null references public.incarichi (id) on delete cascade,
  numero smallint not null check (numero between 1 and 12),
  descrizione text not null check (char_length(descrizione) between 1 and 200),
  percentuale numeric(7, 6) check (percentuale between 0 and 1),
  importo numeric(14, 2) not null check (importo >= 0),
  scadenza date,
  stato text not null default 'da_fatturare' check (stato in ('da_fatturare', 'fatturata', 'incassata')),
  fattura_id uuid,
  unique (incarico_id, numero)
);

-- ---------------------------------------------------------------------------------------
-- Computo metrico del cantiere e preventivi delle imprese a confronto.
-- ---------------------------------------------------------------------------------------

create table public.computo_voci (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  -- Codice del Prezzario regionale, se la voce ne ha uno.
  codice text check (char_length(codice) <= 40),
  categoria text not null check (char_length(categoria) between 1 and 80),
  descrizione text not null check (char_length(descrizione) between 1 and 1000),
  unita_misura text not null check (char_length(unita_misura) between 1 and 12),
  quantita numeric(12, 3) not null check (quantita >= 0),
  prezzo_riferimento numeric(12, 2) check (prezzo_riferimento >= 0),
  importo numeric(14, 2) generated always as (round(quantita * coalesce(prezzo_riferimento, 0), 2)) stored,
  posizione smallint not null default 0,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index computo_voci_cantiere_idx on public.computo_voci (cantiere_id, posizione);

create trigger computo_voci_aggiornato before update on public.computo_voci
  for each row execute function public.tocca_aggiornato_il();

create table public.preventivi (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  impresa_id uuid not null references public.contatti (id) on delete restrict,
  numero text check (char_length(numero) <= 40),
  data date,
  -- Totale dei lavori, IVA esclusa.
  importo numeric(14, 2) not null default 0 check (importo >= 0),
  stato text not null default 'richiesto'
    check (stato in ('richiesto', 'ricevuto', 'scelto', 'scartato')),
  visibile_cliente boolean not null default false,
  documento_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index preventivi_cantiere_idx on public.preventivi (cantiere_id);

create trigger preventivi_aggiornato before update on public.preventivi
  for each row execute function public.tocca_aggiornato_il();

create table public.preventivi_voci (
  id uuid primary key default gen_random_uuid(),
  preventivo_id uuid not null references public.preventivi (id) on delete cascade,
  -- La voce di computo a cui corrisponde: serve al confronto tra imprese.
  computo_voce_id uuid references public.computo_voci (id) on delete set null,
  descrizione text not null check (char_length(descrizione) between 1 and 1000),
  unita_misura text check (char_length(unita_misura) <= 12),
  quantita numeric(12, 3) check (quantita >= 0),
  prezzo_unitario numeric(12, 2) check (prezzo_unitario >= 0),
  importo numeric(14, 2) not null check (importo >= 0),
  posizione smallint not null default 0
);
create index preventivi_voci_preventivo_idx on public.preventivi_voci (preventivo_id);

-- Prezziario: prezzi unitari IVA esclusa, una riga per lavorazione e impresa. Non si
-- sovrascrive mai: un prezzo nuovo è una riga nuova, e lo storico resta.
create table public.prezziario (
  id uuid primary key default gen_random_uuid(),
  lavorazione text not null check (char_length(lavorazione) between 1 and 300),
  categoria text not null check (char_length(categoria) between 1 and 80),
  unita_misura text not null check (char_length(unita_misura) between 1 and 12),
  prezzo_unitario numeric(12, 2) not null check (prezzo_unitario >= 0),
  -- L'impresa che l'ha praticato; vuoto per il Prezzario regionale di riferimento.
  impresa_id uuid references public.contatti (id) on delete set null,
  fonte text not null check (fonte in ('preventivo', 'fattura', 'prezzario_regionale', 'altro')),
  codice_regionale text check (char_length(codice_regionale) <= 40),
  data date not null default current_date,
  preventivo_id uuid references public.preventivi (id) on delete set null,
  cantiere_id uuid references public.cantieri (id) on delete set null,
  note text check (char_length(note) <= 500),
  testo_ricerca text not null default '',
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now()
);
create index prezziario_lavorazione_idx on public.prezziario (categoria, lavorazione, data desc);

create function public.prepara_prezzo() returns trigger
  language plpgsql set search_path = ''
  as $$
    begin
      new.testo_ricerca := public.normalizza(concat_ws(' ', new.lavorazione, new.categoria, new.codice_regionale));
      return new;
    end
  $$;

create trigger prezziario_prepara before insert on public.prezziario
  for each row execute function public.prepara_prezzo();

-- ---------------------------------------------------------------------------------------
-- SAL, varianti e pagamenti per SAL.
-- ---------------------------------------------------------------------------------------

create table public.sal (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  impresa_id uuid not null references public.contatti (id) on delete restrict,
  numero smallint not null check (numero between 1 and 99),
  data date not null default current_date,
  periodo_dal date,
  periodo_al date,
  -- Lavori eseguiti in questo SAL, IVA esclusa.
  importo numeric(14, 2) not null check (importo >= 0),
  -- Ritenuta di garanzia trattenuta su questo SAL.
  ritenuta numeric(14, 2) not null default 0 check (ritenuta >= 0),
  stato text not null default 'bozza'
    check (stato in ('bozza', 'presentato', 'approvato', 'respinto', 'pagato')),
  presentato_il timestamptz,
  approvato_da uuid references auth.users (id) on delete set null,
  approvato_il timestamptz,
  nota_direttore text check (char_length(nota_direttore) <= 2000),
  documento_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  unique (cantiere_id, impresa_id, numero),
  check (ritenuta <= importo),
  check ((stato in ('approvato', 'pagato')) = (approvato_il is not null))
);
create index sal_cantiere_idx on public.sal (cantiere_id, data);

create trigger sal_aggiornato before update on public.sal
  for each row execute function public.tocca_aggiornato_il();

create table public.sal_voci (
  id uuid primary key default gen_random_uuid(),
  sal_id uuid not null references public.sal (id) on delete cascade,
  computo_voce_id uuid references public.computo_voci (id) on delete set null,
  descrizione text not null check (char_length(descrizione) between 1 and 1000),
  -- Avanzamento cumulato della voce a questo SAL.
  percentuale numeric(5, 2) check (percentuale between 0 and 100),
  importo numeric(14, 2) not null check (importo >= 0),
  posizione smallint not null default 0
);
create index sal_voci_sal_idx on public.sal_voci (sal_id);

create table public.varianti (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  impresa_id uuid references public.contatti (id) on delete set null,
  numero smallint not null check (numero between 1 and 99),
  data date not null default current_date,
  descrizione text not null check (char_length(descrizione) between 1 and 2000),
  -- Differenza sul budget lavori: positiva costa di più, negativa risparmia.
  importo numeric(14, 2) not null,
  giorni smallint not null default 0,
  stato text not null default 'proposta' check (stato in ('proposta', 'approvata', 'respinta')),
  approvata_il date,
  documento_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 2000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  unique (cantiere_id, numero)
);

create trigger varianti_aggiornato before update on public.varianti
  for each row execute function public.tocca_aggiornato_il();

create table public.pagamenti (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  sal_id uuid references public.sal (id) on delete set null,
  -- Chi riceve: impresa, direttore lavori, tecnico, fornitore.
  beneficiario_id uuid not null references public.contatti (id) on delete restrict,
  -- Chi paga: il cliente (cantieri di Ragoni Renovation) o noi (cantieri delle nostre operazioni).
  pagatore text not null check (pagatore in ('cliente', 'ragoni')),
  descrizione text not null check (char_length(descrizione) between 1 and 300),
  importo numeric(14, 2) not null check (importo > 0),
  data_prevista date,
  data_pagamento date,
  stato text not null default 'previsto' check (stato in ('previsto', 'pagato', 'annullato')),
  -- Per i pagamenti nostri, il movimento di cassa.
  movimento_id uuid references public.movimenti (id) on delete set null,
  documento_id uuid references public.documenti (id) on delete set null,
  note text check (char_length(note) <= 1000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check ((stato = 'pagato') = (data_pagamento is not null)),
  check (pagatore = 'ragoni' or movimento_id is null)
);
create index pagamenti_cantiere_idx on public.pagamenti (cantiere_id, data_prevista);

create trigger pagamenti_aggiornato before update on public.pagamenti
  for each row execute function public.tocca_aggiornato_il();

/** Sul cantiere di un cliente paga il cliente; su quello di una nostra operazione paghiamo noi. */
create function public.controlla_pagatore() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_cliente uuid;
    begin
      select cliente_id into v_cliente from public.cantieri where id = new.cantiere_id;
      if v_cliente is not null and new.pagatore <> 'cliente' then
        raise exception 'Sul cantiere di un cliente imprese e tecnici li paga il cliente.' using errcode = '22023';
      end if;
      if v_cliente is null and new.pagatore <> 'ragoni' then
        raise exception 'Sul cantiere di una nostra operazione paghiamo noi.' using errcode = '22023';
      end if;
      return new;
    end
  $$;
revoke execute on function public.controlla_pagatore() from public, anon, authenticated;

create trigger pagamenti_pagatore before insert or update on public.pagamenti
  for each row execute function public.controlla_pagatore();

-- ---------------------------------------------------------------------------------------
-- Diario di cantiere (le foto sono documenti collegati alla voce del diario).
-- ---------------------------------------------------------------------------------------

create table public.diario (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  data date not null default current_date,
  testo text not null check (char_length(testo) between 1 and 8000),
  meteo text check (char_length(meteo) <= 60),
  presenze text check (char_length(presenze) <= 500),
  visibile_cliente boolean not null default false,
  autore_id uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index diario_cantiere_idx on public.diario (cantiere_id, data desc);

create trigger diario_aggiornato before update on public.diario
  for each row execute function public.tocca_aggiornato_il();

alter table public.documenti
  add column diario_id uuid references public.diario (id) on delete set null;
create index documenti_diario_idx on public.documenti (diario_id);

-- ---------------------------------------------------------------------------------------
-- Funzioni per collaboratori: l'impresa presenta un SAL, il direttore lavori lo approva.
-- ---------------------------------------------------------------------------------------

/** L'impresa assegnata presenta un SAL (o lo salva in bozza): una riga per voce lavorata. */
create function public.presenta_sal(
  p_cantiere uuid, p_numero smallint, p_data date, p_periodo_dal date, p_periodo_al date,
  p_importo numeric, p_voci jsonb, p_presenta boolean
) returns uuid
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_impresa uuid := public.mio_contatto();
      v_sal uuid;
      v_voce jsonb;
      v_posizione smallint := 0;
    begin
      if not public.assegnato_cantiere(p_cantiere, 'impresa') or v_impresa is null then
        raise exception 'Solo un''impresa assegnata al cantiere presenta un SAL.' using errcode = '42501';
      end if;
      if jsonb_typeof(p_voci) <> 'array' or jsonb_array_length(p_voci) > 200 then
        raise exception 'Le voci del SAL non sono valide.' using errcode = '22023';
      end if;
      select id into v_sal from public.sal
        where cantiere_id = p_cantiere and impresa_id = v_impresa and numero = p_numero;
      if v_sal is not null then
        if (select stato from public.sal where id = v_sal) <> 'bozza' then
          raise exception 'Questo SAL è già stato presentato.' using errcode = '22023';
        end if;
        update public.sal set data = p_data, periodo_dal = p_periodo_dal, periodo_al = p_periodo_al,
          importo = p_importo,
          stato = case when p_presenta then 'presentato' else 'bozza' end,
          presentato_il = case when p_presenta then now() else null end
          where id = v_sal;
        delete from public.sal_voci where sal_id = v_sal;
      else
        insert into public.sal (cantiere_id, impresa_id, numero, data, periodo_dal, periodo_al, importo, stato, presentato_il)
        values (p_cantiere, v_impresa, p_numero, p_data, p_periodo_dal, p_periodo_al, p_importo,
          case when p_presenta then 'presentato' else 'bozza' end,
          case when p_presenta then now() else null end)
        returning id into v_sal;
      end if;
      for v_voce in select * from jsonb_array_elements(p_voci) loop
        v_posizione := v_posizione + 1;
        insert into public.sal_voci (sal_id, computo_voce_id, descrizione, percentuale, importo, posizione)
        values (
          v_sal,
          (select c.id from public.computo_voci c
            where c.id = nullif(v_voce ->> 'computo_voce_id', '')::uuid and c.cantiere_id = p_cantiere),
          v_voce ->> 'descrizione',
          nullif(v_voce ->> 'percentuale', '')::numeric,
          (v_voce ->> 'importo')::numeric,
          v_posizione);
      end loop;
      return v_sal;
    end
  $$;
revoke execute on function public.presenta_sal(uuid, smallint, date, date, date, numeric, jsonb, boolean) from public, anon;
grant execute on function public.presenta_sal(uuid, smallint, date, date, date, numeric, jsonb, boolean) to authenticated;

/** Il direttore lavori del cantiere (o un interno) approva o respinge un SAL presentato. */
create function public.approva_sal(p_sal uuid, p_approva boolean, p_nota text) returns void
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_sal public.sal;
    begin
      select * into v_sal from public.sal where id = p_sal for update;
      if v_sal.id is null
        or not (public.e_interno() or public.assegnato_cantiere(v_sal.cantiere_id, 'direttore_lavori')) then
        raise exception 'Solo il direttore lavori del cantiere approva i SAL.' using errcode = '42501';
      end if;
      if v_sal.stato <> 'presentato' then
        raise exception 'Si approva o respinge solo un SAL presentato.' using errcode = '22023';
      end if;
      if p_nota is not null and char_length(p_nota) > 2000 then
        raise exception 'La nota è troppo lunga.' using errcode = '22023';
      end if;
      update public.sal set
        stato = case when p_approva then 'approvato' else 'respinto' end,
        approvato_da = case when p_approva then (select auth.uid()) else null end,
        approvato_il = case when p_approva then now() else null end,
        nota_direttore = p_nota
      where id = p_sal;
    end
  $$;
revoke execute on function public.approva_sal(uuid, boolean, text) from public, anon;
grant execute on function public.approva_sal(uuid, boolean, text) to authenticated;

/** Un SAL respinto torna in bozza all'impresa, che lo corregge e lo ripresenta. */
create function public.riapri_sal(p_sal uuid) returns void
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_sal public.sal;
    begin
      select * into v_sal from public.sal where id = p_sal for update;
      if v_sal.id is null or not (
        public.e_interno()
        or (public.assegnato_cantiere(v_sal.cantiere_id, 'impresa') and v_sal.impresa_id = public.mio_contatto())) then
        raise exception 'Non puoi riaprire questo SAL.' using errcode = '42501';
      end if;
      if v_sal.stato <> 'respinto' then
        raise exception 'Si riapre solo un SAL respinto.' using errcode = '22023';
      end if;
      update public.sal set stato = 'bozza', presentato_il = null where id = p_sal;
    end
  $$;
revoke execute on function public.riapri_sal(uuid) from public, anon;
grant execute on function public.riapri_sal(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------------------------

alter table public.clienti_renovation enable row level security;
alter table public.offerte_renovation enable row level security;
alter table public.offerte_righe enable row level security;
alter table public.incarichi enable row level security;
alter table public.incarichi_tranche enable row level security;
alter table public.computo_voci enable row level security;
alter table public.preventivi enable row level security;
alter table public.preventivi_voci enable row level security;
alter table public.prezziario enable row level security;
alter table public.sal enable row level security;
alter table public.sal_voci enable row level security;
alter table public.varianti enable row level security;
alter table public.pagamenti enable row level security;
alter table public.diario enable row level security;

revoke all on public.clienti_renovation, public.offerte_renovation, public.offerte_righe,
  public.incarichi, public.incarichi_tranche, public.computo_voci, public.preventivi,
  public.preventivi_voci, public.prezziario, public.sal, public.sal_voci, public.varianti,
  public.pagamenti, public.diario from anon, authenticated;

grant select, insert, update, delete on public.clienti_renovation, public.offerte_renovation,
  public.offerte_righe, public.incarichi, public.incarichi_tranche, public.computo_voci,
  public.preventivi, public.preventivi_voci, public.sal, public.sal_voci, public.varianti,
  public.pagamenti, public.diario to authenticated;
-- Il prezziario si aggiunge e basta (la cancellazione resta per un errore di battitura).
grant select, insert, delete on public.prezziario to authenticated;

-- Interni: tutto.
create policy clienti_renovation_interni on public.clienti_renovation for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy offerte_renovation_interni on public.offerte_renovation for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy offerte_righe_interni on public.offerte_righe for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy incarichi_interni on public.incarichi for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy incarichi_tranche_interni on public.incarichi_tranche for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy computo_voci_interni on public.computo_voci for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy preventivi_interni on public.preventivi for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy preventivi_voci_interni on public.preventivi_voci for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy prezziario_interni on public.prezziario for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy sal_interni on public.sal for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy sal_voci_interni on public.sal_voci for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy varianti_interni on public.varianti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy pagamenti_interni on public.pagamenti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy diario_interni on public.diario for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

-- Collaboratori assegnati: computo, SAL, varianti e diario del cantiere. Un'impresa vede
-- solo i suoi preventivi e i suoi pagamenti; tecnico e direttore lavori tutti.
create policy computo_voci_collaboratori on public.computo_voci for select to authenticated
  using (public.assegnato_cantiere(cantiere_id));
create policy preventivi_collaboratori on public.preventivi for select to authenticated
  using (public.assegnato_cantiere(cantiere_id, 'tecnico')
    or public.assegnato_cantiere(cantiere_id, 'direttore_lavori')
    or (public.assegnato_cantiere(cantiere_id, 'impresa') and impresa_id = (select public.mio_contatto())));
create policy preventivi_voci_collaboratori on public.preventivi_voci for select to authenticated
  using (exists (select 1 from public.preventivi p where p.id = preventivo_id));
create policy sal_collaboratori on public.sal for select to authenticated
  using (public.assegnato_cantiere(cantiere_id, 'tecnico')
    or public.assegnato_cantiere(cantiere_id, 'direttore_lavori')
    or (public.assegnato_cantiere(cantiere_id, 'impresa') and impresa_id = (select public.mio_contatto())));
create policy sal_voci_collaboratori on public.sal_voci for select to authenticated
  using (exists (select 1 from public.sal s where s.id = sal_id));
create policy varianti_collaboratori on public.varianti for select to authenticated
  using (public.assegnato_cantiere(cantiere_id));
create policy pagamenti_collaboratori on public.pagamenti for select to authenticated
  using (public.assegnato_cantiere(cantiere_id, 'tecnico')
    or public.assegnato_cantiere(cantiere_id, 'direttore_lavori')
    or (public.assegnato_cantiere(cantiere_id, 'impresa') and beneficiario_id = (select public.mio_contatto())));
create policy diario_collaboratori on public.diario for select to authenticated
  using (public.assegnato_cantiere(cantiere_id));
-- Il collaboratore scrive nel diario del suo cantiere; cosa vede il cliente lo decidiamo noi.
create policy diario_scrittura_collaboratori on public.diario for insert to authenticated
  with check (public.assegnato_cantiere(cantiere_id) and autore_id = (select auth.uid()) and not visibile_cliente);
create policy diario_modifica_collaboratori on public.diario for update to authenticated
  using (public.assegnato_cantiere(cantiere_id) and autore_id = (select auth.uid()) and not visibile_cliente)
  with check (public.assegnato_cantiere(cantiere_id) and autore_id = (select auth.uid()) and not visibile_cliente);

-- Il cliente: il suo cantiere.
create policy clienti_renovation_cliente on public.clienti_renovation for select to authenticated
  using ((select public.e_cliente()) and contatto_id = (select public.mio_contatto()));
create policy offerte_renovation_cliente on public.offerte_renovation for select to authenticated
  using (stato <> 'bozza' and exists (select 1 from public.clienti_renovation c where c.id = cliente_id));
create policy offerte_righe_cliente on public.offerte_righe for select to authenticated
  using (exists (select 1 from public.offerte_renovation o where o.id = offerta_id));
create policy incarichi_cliente on public.incarichi for select to authenticated
  using (stato <> 'bozza' and exists (select 1 from public.clienti_renovation c where c.id = cliente_id));
create policy incarichi_tranche_cliente on public.incarichi_tranche for select to authenticated
  using (exists (select 1 from public.incarichi i where i.id = incarico_id));
create policy computo_voci_cliente on public.computo_voci for select to authenticated
  using (public.cliente_cantiere(cantiere_id));
create policy preventivi_cliente on public.preventivi for select to authenticated
  using (visibile_cliente and public.cliente_cantiere(cantiere_id));
create policy sal_cliente on public.sal for select to authenticated
  using (stato <> 'bozza' and public.cliente_cantiere(cantiere_id));
create policy varianti_cliente on public.varianti for select to authenticated
  using (public.cliente_cantiere(cantiere_id));
create policy pagamenti_cliente on public.pagamenti for select to authenticated
  using (stato <> 'annullato' and public.cliente_cantiere(cantiere_id));
create policy diario_cliente on public.diario for select to authenticated
  using (visibile_cliente and public.cliente_cantiere(cantiere_id));

-- ---------------------------------------------------------------------------------------
-- Registro
-- ---------------------------------------------------------------------------------------

create trigger clienti_renovation_registro after insert or update or delete on public.clienti_renovation
  for each row execute function public.registra_modifica('profilo', 'cosa_cerca', 'note');
create trigger offerte_renovation_registro after insert or update or delete on public.offerte_renovation
  for each row execute function public.registra_modifica();
create trigger offerte_righe_registro after insert or update or delete on public.offerte_righe
  for each row execute function public.registra_modifica();
create trigger incarichi_registro after insert or update or delete on public.incarichi
  for each row execute function public.registra_modifica();
create trigger incarichi_tranche_registro after insert or update or delete on public.incarichi_tranche
  for each row execute function public.registra_modifica();
create trigger computo_voci_registro after insert or update or delete on public.computo_voci
  for each row execute function public.registra_modifica();
create trigger preventivi_registro after insert or update or delete on public.preventivi
  for each row execute function public.registra_modifica();
create trigger preventivi_voci_registro after insert or update or delete on public.preventivi_voci
  for each row execute function public.registra_modifica();
create trigger prezziario_registro after insert or update or delete on public.prezziario
  for each row execute function public.registra_modifica();
create trigger sal_registro after insert or update or delete on public.sal
  for each row execute function public.registra_modifica();
create trigger sal_voci_registro after insert or update or delete on public.sal_voci
  for each row execute function public.registra_modifica();
create trigger varianti_registro after insert or update or delete on public.varianti
  for each row execute function public.registra_modifica();
create trigger pagamenti_registro after insert or update or delete on public.pagamenti
  for each row execute function public.registra_modifica();
create trigger diario_registro after insert or update or delete on public.diario
  for each row execute function public.registra_modifica();
