-- Ragoni Group · Gestionale, anagrafiche: persone e società (rubrica), beni (gli immobili
-- che seguiamo), operazioni, cantieri, documenti, cronoprogrammi.
--
-- Chi può fare cosa:
-- - amministratore e soci (con MFA) leggono e scrivono tutto;
-- - un collaboratore (tecnico, direttore lavori, impresa) vede solo i cantieri a cui è
--   assegnato, con il loro bene, le loro attività e i loro documenti; scrive il diario e
--   carica documenti di quei cantieri; il resto passa da funzioni che controllano il ruolo;
-- - un cliente di Ragoni Renovation vede solo il suo cantiere e ciò che è segnato visibile
--   al cliente;
-- - un investitore non legge queste tabelle direttamente: vede le sue operazioni dalle
--   viste dell'area riservata (migrazione 0010), che mostrano solo ciò che lo riguarda.
-- - I dati sensibili (codice fiscale, IBAN, documento d'identità) stanno in una tabella a
--   parte, cifrati dal server (AES-256-GCM): il database non vede mai il testo in chiaro, e
--   li legge solo l'amministratore.

-- ---------------------------------------------------------------------------------------
-- Rubrica
-- ---------------------------------------------------------------------------------------

create table public.contatti (
  id uuid primary key default gen_random_uuid(),
  tipo text not null default 'persona' check (tipo in ('persona', 'societa')),
  -- Nome e cognome, oppure ragione sociale.
  nome text not null check (char_length(nome) between 1 and 160),
  categorie text[] not null default '{}'
    check (categorie <@ array[
      'socio', 'investitore', 'agente', 'impresa', 'impiantista', 'tecnico', 'professionista',
      'cliente', 'delegato', 'custode', 'notaio', 'venditore', 'fornitore', 'partner', 'altro'
    ]::text[]),
  telefono text check (char_length(telefono) <= 40),
  email text check (email = lower(email) and char_length(email) between 3 and 254),
  pec text check (pec = lower(pec) and char_length(pec) between 3 and 254),
  sito text check (char_length(sito) <= 300),
  linkedin text check (char_length(linkedin) <= 300),
  -- Per una persona: l'agenzia, l'impresa o lo studio per cui lavora, e il suo ruolo.
  azienda text check (char_length(azienda) <= 160),
  ruolo_aziendale text check (char_length(ruolo_aziendale) <= 80),
  -- Dati pubblici di un'impresa: servono alle fatture.
  partita_iva text check (partita_iva ~ '^[0-9]{11}$'),
  codice_destinatario text check (codice_destinatario ~ '^[A-Z0-9]{7}$'),
  indirizzo text check (char_length(indirizzo) <= 200),
  cap text check (cap ~ '^[0-9A-Z -]{3,10}$'),
  comune text check (char_length(comune) <= 80),
  provincia text check (char_length(provincia) <= 40),
  nazione text not null default 'IT' check (nazione ~ '^[A-Z]{2}$'),
  nazionalita text check (char_length(nazionalita) <= 60),
  note text check (char_length(note) <= 8000),
  archiviato boolean not null default false,
  -- GDPR: data in cui i dati personali sono stati cancellati (resta la riga, senza dati).
  anonimizzato_il timestamptz,
  testo_ricerca text not null default '',
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index contatti_nome_idx on public.contatti (lower(nome));
create index contatti_categorie_idx on public.contatti using gin (categorie);

alter table public.profili
  add constraint profili_contatto_fk foreign key (contatto_id) references public.contatti (id) on delete set null;
alter table public.inviti
  add constraint inviti_contatto_fk foreign key (contatto_id) references public.contatti (id) on delete set null;

create table public.contatti_riservati (
  contatto_id uuid primary key references public.contatti (id) on delete cascade,
  -- Testo cifrato dal server (formato v1:<iv>:<tag>:<dati>, base64): mai il dato in chiaro.
  codice_fiscale_cifrato text check (char_length(codice_fiscale_cifrato) <= 600),
  iban_cifrato text check (char_length(iban_cifrato) <= 600),
  documento_cifrato text check (char_length(documento_cifrato) <= 2000),
  -- Le ultime quattro cifre dell'IBAN, per riconoscerlo senza decifrarlo.
  iban_finale text check (iban_finale ~ '^[0-9A-Z]{4}$'),
  -- Versione della chiave usata: serve alla rotazione (SICUREZZA.md).
  chiave_versione smallint not null default 1 check (chiave_versione > 0),
  aggiornato_il timestamptz not null default now()
);

create table public.contatti_storico (
  id uuid primary key default gen_random_uuid(),
  contatto_id uuid not null references public.contatti (id) on delete cascade,
  quando timestamptz not null default now(),
  tipo text not null default 'nota'
    check (tipo in ('chiamata', 'messaggio', 'email', 'incontro', 'sopralluogo', 'nota')),
  testo text not null check (char_length(testo) between 1 and 4000),
  -- A che cosa si riferisce il contatto (facoltativo): i vincoli arrivano più sotto.
  bene_id uuid,
  operazione_id uuid,
  cantiere_id uuid,
  autore_id uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now()
);
create index contatti_storico_idx on public.contatti_storico (contatto_id, quando desc);

-- ---------------------------------------------------------------------------------------
-- Beni: ogni immobile che seguiamo. Nome leggibile «Comune - Via civico (zona)», unico e
-- uguale ovunque, e codice breve stabile: ML (mercato libero), AS (asta), RR (cliente di
-- Ragoni Renovation), IM (altro).
-- ---------------------------------------------------------------------------------------

create table public.beni (
  id uuid primary key default gen_random_uuid(),
  codice text not null unique check (codice ~ '^[A-Z]{2}-[0-9]{3,}$'),
  canale text not null check (canale in ('mercato', 'asta', 'cliente', 'altro')),
  comune text not null check (char_length(comune) between 1 and 80),
  via text check (char_length(via) <= 120),
  civico text check (char_length(civico) <= 20),
  -- Scala, piano o interno: distingue due unità allo stesso civico.
  interno text check (char_length(interno) <= 40),
  zona text check (char_length(zona) <= 60),
  provincia text check (char_length(provincia) <= 40),
  cap text check (cap ~ '^[0-9]{5}$'),
  nome text not null unique check (char_length(nome) between 3 and 320),
  tipologia text check (tipologia in (
    'appartamento', 'casa', 'villa', 'locale_commerciale', 'ufficio', 'magazzino', 'terreno',
    'box', 'edificio', 'altro')),
  piano text check (char_length(piano) <= 40),
  mq_commerciali numeric(8, 2) check (mq_commerciali > 0),
  mq_netti numeric(8, 2) check (mq_netti > 0),
  mq_balconi numeric(8, 2) check (mq_balconi >= 0),
  mq_lordi numeric(8, 2) check (mq_lordi > 0),
  mq_giardino numeric(9, 2) check (mq_giardino >= 0),
  unita_iniziali smallint check (unita_iniziali > 0),
  foglio text check (char_length(foglio) <= 20),
  particella text check (char_length(particella) <= 20),
  subalterno text check (char_length(subalterno) <= 40),
  categoria_catastale text check (categoria_catastale ~ '^[A-F]/[0-9]{1,2}$'),
  rendita numeric(10, 2) check (rendita >= 0),
  occupazione text check (occupazione in ('libero', 'libero_al_rogito', 'occupato', 'locato', 'da_chiedere')),
  -- Indirizzo dell'annuncio o della scheda della procedura, normalizzato dal gestionale
  -- (senza parametri di tracciamento): due beni con lo stesso link sono un doppione.
  link text check (char_length(link) <= 600),
  -- Offerta max e prezzo limite dell'ultimo calcolo (o del max veloce).
  offerta_max numeric(14, 2) check (offerta_max >= 0),
  prezzo_limite numeric(14, 2) check (prezzo_limite >= 0),
  fonte_max text check (fonte_max in ('veloce', 'calcolo', 'manuale')),
  max_aggiornato_il timestamptz,
  -- Le «Note mie»: le scrive solo l'amministratore, dal gestionale (trigger più sotto).
  -- Claude e le automazioni scrivono nelle note AI, in coda.
  note_mie text check (char_length(note_mie) <= 8000),
  testo_ricerca text not null default '',
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create unique index beni_link_idx on public.beni (link) where link is not null;
create index beni_comune_idx on public.beni (comune, via);

/** Il nome leggibile di un bene, sempre nella stessa forma. */
create function public.nome_bene(p_comune text, p_via text, p_civico text, p_interno text, p_zona text)
  returns text
  language sql immutable set search_path = ''
  as $$
    select trim(p_comune)
      || ' - '
      || coalesce(nullif(trim(concat_ws(' ', nullif(trim(p_via), ''), nullif(trim(p_civico), ''))), ''), 'senza indirizzo')
      || coalesce(' ' || nullif(trim(p_interno), ''), '')
      || coalesce(' (' || nullif(trim(p_zona), '') || ')', '')
  $$;

create function public.prepara_bene() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if tg_op = 'INSERT' and new.codice is null then
        new.codice := public.nuovo_codice(case new.canale
          when 'mercato' then 'ML' when 'asta' then 'AS' when 'cliente' then 'RR' else 'IM' end);
      end if;
      if tg_op = 'UPDATE' and new.codice <> old.codice then
        raise exception 'Il codice di un bene non cambia mai.' using errcode = '22023';
      end if;
      new.nome := public.nome_bene(new.comune, new.via, new.civico, new.interno, new.zona);
      new.testo_ricerca := public.normalizza(concat_ws(' ',
        new.codice, replace(new.codice, '-', ''), new.nome, new.provincia, new.cap, new.link,
        new.foglio, new.particella));
      return new;
    end
  $$;
revoke execute on function public.prepara_bene() from public, anon, authenticated;

create trigger beni_prepara before insert or update on public.beni
  for each row execute function public.prepara_bene();

/**
 * Le Note mie non le scrive nessuna automazione e nessun agente: solo l'amministratore,
 * con la seconda verifica, da una pagina del gestionale (canale «web»). Il server MCP
 * lavora con canale «mcp» e il ruolo di servizio non ha canale: entrambi sono respinti.
 */
create function public.proteggi_note_mie() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if (tg_op = 'INSERT' and new.note_mie is not null)
        or (tg_op = 'UPDATE' and new.note_mie is distinct from old.note_mie) then
        if not public.e_admin() or coalesce((select auth.jwt()) ->> 'canale', '') <> 'web' then
          raise exception 'Le Note mie le scrive solo l''amministratore, dal gestionale.'
            using errcode = '42501';
        end if;
      end if;
      return new;
    end
  $$;
revoke execute on function public.proteggi_note_mie() from public, anon, authenticated;

create trigger beni_note_mie before insert or update on public.beni
  for each row execute function public.proteggi_note_mie();
create trigger beni_aggiornato before update on public.beni
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Operazioni: da «Da offrire» a «Chiusa». Un'operazione nasce da un bene e ne porta lo
-- stesso codice e lo stesso nome (DECISIONI.md, D-005).
-- ---------------------------------------------------------------------------------------

create table public.operazioni (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid not null unique references public.beni (id) on delete restrict,
  codice text not null unique,
  nome text not null,
  stato text not null default 'da_offrire' check (stato in (
    'da_offrire', 'offerta_fatta', 'accettata', 'acquistata', 'in_lavori', 'in_vendita',
    'chiusa', 'abbandonata')),
  struttura text not null default 'acquisto'
    check (struttura in ('acquisto', 'cessione_preliminare', 'da_decidere')),
  tipo text check (tipo in ('frazionamento', 'cambio_uso', 'ristrutturazione', 'rivendita', 'altro')),
  data_offerta date,
  importo_offerta numeric(14, 2) check (importo_offerta > 0),
  data_preliminare date,
  data_acquisto date,
  data_chiusura date,
  prezzo_acquisto numeric(14, 2) check (prezzo_acquisto > 0),
  durata_prevista_mesi smallint check (durata_prevista_mesi > 0),
  note text check (char_length(note) <= 8000),
  testo_ricerca text not null default '',
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index operazioni_stato_idx on public.operazioni (stato);

create function public.prepara_operazione() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_bene public.beni;
    begin
      select * into v_bene from public.beni where id = new.bene_id;
      new.codice := v_bene.codice;
      new.nome := v_bene.nome;
      new.testo_ricerca := public.normalizza(concat_ws(' ', new.codice, replace(new.codice, '-', ''), new.nome, new.note));
      if new.stato = 'chiusa' and new.data_chiusura is null then
        new.data_chiusura := current_date;
      end if;
      return new;
    end
  $$;
revoke execute on function public.prepara_operazione() from public, anon, authenticated;

create trigger operazioni_prepara before insert or update on public.operazioni
  for each row execute function public.prepara_operazione();
create trigger operazioni_aggiornato before update on public.operazioni
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Cantieri: di una nostra operazione oppure di un cliente di Ragoni Renovation. Ragoni
-- Renovation è consulente: imprese e direttore lavori lavorano e fatturano al cliente.
-- ---------------------------------------------------------------------------------------

create table public.cantieri (
  id uuid primary key default gen_random_uuid(),
  codice text not null unique,
  nome text not null,
  bene_id uuid not null references public.beni (id) on delete restrict,
  operazione_id uuid references public.operazioni (id) on delete set null,
  -- Il committente quando non siamo noi: il cliente di Ragoni Renovation.
  cliente_id uuid references public.contatti (id) on delete restrict,
  stato text not null default 'preparazione'
    check (stato in ('preparazione', 'in_corso', 'sospeso', 'chiuso')),
  inizio_previsto date,
  fine_prevista date,
  inizio_effettivo date,
  fine_effettiva date,
  -- Budget dei lavori approvato dal committente (base della nostra fee per i clienti).
  budget_lavori numeric(14, 2) check (budget_lavori >= 0),
  descrizione text check (char_length(descrizione) <= 4000),
  testo_ricerca text not null default '',
  creato_da uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check (operazione_id is not null or cliente_id is not null),
  check (fine_prevista is null or inizio_previsto is null or fine_prevista >= inizio_previsto)
);
create index cantieri_cliente_idx on public.cantieri (cliente_id);
create index cantieri_operazione_idx on public.cantieri (operazione_id);

create function public.prepara_cantiere() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_bene public.beni;
      v_altri integer;
    begin
      select * into v_bene from public.beni where id = new.bene_id;
      if tg_op = 'INSERT' then
        -- Il cantiere porta il codice del suo bene; un secondo cantiere sullo stesso bene /2.
        select count(*) into v_altri from public.cantieri where bene_id = new.bene_id;
        new.codice := v_bene.codice || case when v_altri > 0 then '/' || (v_altri + 1)::text else '' end;
      end if;
      new.nome := v_bene.nome;
      new.testo_ricerca := public.normalizza(concat_ws(' ', new.codice, replace(new.codice, '-', ''), new.nome, new.descrizione));
      return new;
    end
  $$;
revoke execute on function public.prepara_cantiere() from public, anon, authenticated;

create trigger cantieri_prepara before insert or update on public.cantieri
  for each row execute function public.prepara_cantiere();
create trigger cantieri_aggiornato before update on public.cantieri
  for each row execute function public.tocca_aggiornato_il();

-- Quando cambia l'indirizzo di un bene, operazione e cantieri ne seguono il nome.
create function public.propaga_nome_bene() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      if new.nome is distinct from old.nome then
        update public.operazioni set nome = new.nome where bene_id = new.id;
        update public.cantieri set nome = new.nome where bene_id = new.id;
      end if;
      return new;
    end
  $$;
revoke execute on function public.propaga_nome_bene() from public, anon, authenticated;

create trigger beni_propaga_nome after update of comune, via, civico, interno, zona on public.beni
  for each row execute function public.propaga_nome_bene();

create table public.cantieri_assegnazioni (
  id uuid primary key default gen_random_uuid(),
  cantiere_id uuid not null references public.cantieri (id) on delete cascade,
  utente_id uuid not null references auth.users (id) on delete cascade,
  ruolo text not null check (ruolo in ('tecnico', 'direttore_lavori', 'impresa')),
  creato_il timestamptz not null default now(),
  unique (cantiere_id, utente_id, ruolo)
);
create index cantieri_assegnazioni_utente_idx on public.cantieri_assegnazioni (utente_id);

/** Chi sta chiedendo vede questo cantiere? Interni sì; collaboratori se assegnati; il cliente se è suo. */
create function public.vede_cantiere(p_cantiere uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select public.e_interno()
      or (public.e_collaboratore() and exists (
        select 1 from public.cantieri_assegnazioni a
        where a.cantiere_id = p_cantiere and a.utente_id = (select auth.uid())))
      or (public.e_cliente() and exists (
        select 1 from public.cantieri c
        where c.id = p_cantiere and c.cliente_id is not null and c.cliente_id = public.mio_contatto()))
  $$;

/** Chi sta chiedendo è un collaboratore assegnato a questo cantiere (con un certo ruolo)? */
create function public.assegnato_cantiere(p_cantiere uuid, p_ruolo text default null) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select public.e_collaboratore() and exists (
      select 1 from public.cantieri_assegnazioni a
      where a.cantiere_id = p_cantiere and a.utente_id = (select auth.uid())
        and (p_ruolo is null or a.ruolo = p_ruolo))
  $$;

/** Il cliente che sta chiedendo è il committente di questo cantiere? */
create function public.cliente_cantiere(p_cantiere uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select public.e_cliente() and exists (
      select 1 from public.cantieri c
      where c.id = p_cantiere and c.cliente_id is not null and c.cliente_id = public.mio_contatto())
  $$;

revoke execute on function public.vede_cantiere(uuid), public.assegnato_cantiere(uuid, text),
  public.cliente_cantiere(uuid) from public, anon;
grant execute on function public.vede_cantiere(uuid), public.assegnato_cantiere(uuid, text),
  public.cliente_cantiere(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- Collegamenti tra la rubrica e beni, operazioni, cantieri (agente, venditore, delegato,
-- custode, impresa, direttore lavori, acquirente, …).
-- ---------------------------------------------------------------------------------------

create table public.collegamenti (
  id uuid primary key default gen_random_uuid(),
  contatto_id uuid not null references public.contatti (id) on delete cascade,
  bene_id uuid references public.beni (id) on delete cascade,
  operazione_id uuid references public.operazioni (id) on delete cascade,
  cantiere_id uuid references public.cantieri (id) on delete cascade,
  ruolo text not null check (ruolo in (
    'agente', 'venditore', 'proprietario', 'delegato', 'custode', 'notaio', 'impresa',
    'impiantista', 'tecnico', 'direttore_lavori', 'investitore', 'acquirente', 'cliente',
    'partner', 'altro')),
  note text check (char_length(note) <= 1000),
  creato_il timestamptz not null default now(),
  check (num_nonnulls(bene_id, operazione_id, cantiere_id) = 1)
);
create index collegamenti_contatto_idx on public.collegamenti (contatto_id);
create index collegamenti_bene_idx on public.collegamenti (bene_id);
create index collegamenti_operazione_idx on public.collegamenti (operazione_id);
create index collegamenti_cantiere_idx on public.collegamenti (cantiere_id);

alter table public.contatti_storico
  add constraint contatti_storico_bene_fk foreign key (bene_id) references public.beni (id) on delete set null,
  add constraint contatti_storico_operazione_fk foreign key (operazione_id) references public.operazioni (id) on delete set null,
  add constraint contatti_storico_cantiere_fk foreign key (cantiere_id) references public.cantieri (id) on delete set null;

/** Un contatto che un collaboratore o un cliente può vedere: chi lavora nei suoi cantieri, e sé stesso. */
create function public.vede_contatto(p_contatto uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select public.e_interno()
      or p_contatto = public.mio_contatto()
      or ((public.e_collaboratore() or public.e_cliente()) and exists (
        select 1 from public.collegamenti l
        where l.contatto_id = p_contatto and l.cantiere_id is not null
          and public.vede_cantiere(l.cantiere_id)))
      or (public.e_collaboratore() and exists (
        select 1 from public.cantieri c
        where c.cliente_id = p_contatto and public.vede_cantiere(c.id)))
  $$;
revoke execute on function public.vede_contatto(uuid) from public, anon;
grant execute on function public.vede_contatto(uuid) to authenticated, service_role;

create function public.prepara_contatto() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      new.testo_ricerca := public.normalizza(concat_ws(' ',
        new.nome, new.azienda, new.email, new.pec, new.telefono,
        regexp_replace(coalesce(new.telefono, ''), '[^0-9]', '', 'g'),
        new.comune, array_to_string(new.categorie, ' '), new.partita_iva));
      return new;
    end
  $$;
revoke execute on function public.prepara_contatto() from public, anon, authenticated;

create trigger contatti_prepara before insert or update on public.contatti
  for each row execute function public.prepara_contatto();
create trigger contatti_aggiornato before update on public.contatti
  for each row execute function public.tocca_aggiornato_il();
create trigger contatti_riservati_aggiornato before update on public.contatti_riservati
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Documenti: i file stanno nel bucket privato «archivio» di Supabase Storage; qui la
-- scheda. Il server crea link firmati di breve durata solo dopo aver letto la scheda con
-- l'identità dell'utente: se le policy non gliela mostrano, il file non esiste per lui.
-- ---------------------------------------------------------------------------------------

create table public.documenti (
  id uuid primary key default gen_random_uuid(),
  titolo text not null check (char_length(titolo) between 1 and 200),
  tipo text not null check (tipo in (
    'contratto', 'preliminare', 'rogito', 'perizia', 'avviso_vendita', 'visura', 'planimetria',
    'ape', 'titolo_edilizio', 'condominio', 'preventivo', 'computo', 'sal', 'variante',
    'fattura', 'ricevuta', 'foto', 'identita', 'estratto_conto', 'rendiconto', 'corrispondenza',
    'altro')),
  percorso text not null unique check (char_length(percorso) between 3 and 400),
  nome_file text not null check (char_length(nome_file) between 1 and 200),
  mime text not null check (mime in (
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/xml', 'text/xml', 'text/csv', 'text/plain')),
  dimensione bigint not null check (dimensione > 0 and dimensione <= 52428800),
  impronta text not null check (impronta ~ '^[0-9a-f]{64}$'),
  data_documento date,
  bene_id uuid references public.beni (id) on delete set null,
  operazione_id uuid references public.operazioni (id) on delete set null,
  cantiere_id uuid references public.cantieri (id) on delete set null,
  contatto_id uuid references public.contatti (id) on delete set null,
  visibile_cliente boolean not null default false,
  visibile_investitori boolean not null default false,
  visibile_collaboratori boolean not null default true,
  caricato_da uuid references auth.users (id) on delete set null default auth.uid(),
  testo_ricerca text not null default '',
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);
create index documenti_bene_idx on public.documenti (bene_id);
create index documenti_operazione_idx on public.documenti (operazione_id);
create index documenti_cantiere_idx on public.documenti (cantiere_id);
create index documenti_contatto_idx on public.documenti (contatto_id);

create function public.prepara_documento() returns trigger
  language plpgsql security definer set search_path = ''
  as $$
    begin
      new.testo_ricerca := public.normalizza(concat_ws(' ', new.titolo, new.nome_file, new.tipo));
      return new;
    end
  $$;
revoke execute on function public.prepara_documento() from public, anon, authenticated;

create trigger documenti_prepara before insert or update on public.documenti
  for each row execute function public.prepara_documento();
create trigger documenti_aggiornato before update on public.documenti
  for each row execute function public.tocca_aggiornato_il();

-- ---------------------------------------------------------------------------------------
-- Note AI: le scrive Claude (server MCP) solo in coda, con data. Non si modificano e non si
-- cancellano. Le «Note mie» sono un'altra cosa e Claude non le scrive mai.
-- ---------------------------------------------------------------------------------------

create table public.note_ai (
  id uuid primary key default gen_random_uuid(),
  bene_id uuid references public.beni (id) on delete cascade,
  operazione_id uuid references public.operazioni (id) on delete cascade,
  cantiere_id uuid references public.cantieri (id) on delete cascade,
  contatto_id uuid references public.contatti (id) on delete cascade,
  testo text not null check (char_length(testo) between 1 and 4000),
  -- Chi l'ha scritta: il nome del token o della routine.
  autore text not null check (char_length(autore) between 1 and 80),
  utente_id uuid references auth.users (id) on delete set null default auth.uid(),
  creato_il timestamptz not null default now(),
  check (num_nonnulls(bene_id, operazione_id, cantiere_id, contatto_id) = 1)
);
create index note_ai_bene_idx on public.note_ai (bene_id, creato_il);

-- ---------------------------------------------------------------------------------------
-- Cronoprogramma: attività di un'operazione o di un cantiere.
-- ---------------------------------------------------------------------------------------

create table public.attivita (
  id uuid primary key default gen_random_uuid(),
  operazione_id uuid references public.operazioni (id) on delete cascade,
  cantiere_id uuid references public.cantieri (id) on delete cascade,
  titolo text not null check (char_length(titolo) between 1 and 160),
  fase text check (char_length(fase) <= 80),
  inizio date,
  fine date,
  completamento smallint not null default 0 check (completamento between 0 and 100),
  stato text not null default 'da_fare' check (stato in ('da_fare', 'in_corso', 'fatta', 'bloccata')),
  -- Chi la esegue (un'impresa o una persona della rubrica).
  responsabile_id uuid references public.contatti (id) on delete set null,
  dipende_da uuid references public.attivita (id) on delete set null,
  posizione smallint not null default 0,
  visibile_cliente boolean not null default true,
  note text check (char_length(note) <= 2000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now(),
  check (num_nonnulls(operazione_id, cantiere_id) = 1),
  check (fine is null or inizio is null or fine >= inizio)
);
create index attivita_operazione_idx on public.attivita (operazione_id, posizione);
create index attivita_cantiere_idx on public.attivita (cantiere_id, posizione);

create trigger attivita_aggiornato before update on public.attivita
  for each row execute function public.tocca_aggiornato_il();

/** Un collaboratore assegnato aggiorna stato, avanzamento e note di un'attività del suo cantiere. */
create function public.aggiorna_attivita_cantiere(
  p_attivita uuid, p_stato text, p_completamento smallint, p_note text
) returns void
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_cantiere uuid;
    begin
      select cantiere_id into v_cantiere from public.attivita where id = p_attivita;
      if v_cantiere is null or not (public.e_interno() or public.assegnato_cantiere(v_cantiere)) then
        raise exception 'Non puoi aggiornare questa attività.' using errcode = '42501';
      end if;
      update public.attivita
        set stato = p_stato, completamento = p_completamento, note = p_note
        where id = p_attivita;
    end
  $$;
revoke execute on function public.aggiorna_attivita_cantiere(uuid, text, smallint, text) from public, anon;
grant execute on function public.aggiorna_attivita_cantiere(uuid, text, smallint, text) to authenticated;

-- ---------------------------------------------------------------------------------------
-- Permessi
-- ---------------------------------------------------------------------------------------

alter table public.contatti enable row level security;
alter table public.contatti_riservati enable row level security;
alter table public.contatti_storico enable row level security;
alter table public.beni enable row level security;
alter table public.operazioni enable row level security;
alter table public.cantieri enable row level security;
alter table public.cantieri_assegnazioni enable row level security;
alter table public.collegamenti enable row level security;
alter table public.documenti enable row level security;
alter table public.note_ai enable row level security;
alter table public.attivita enable row level security;

revoke all on public.contatti, public.contatti_riservati, public.contatti_storico, public.beni,
  public.operazioni, public.cantieri, public.cantieri_assegnazioni, public.collegamenti,
  public.documenti, public.note_ai, public.attivita
  from anon, authenticated;

grant select, insert, update, delete on public.contatti, public.contatti_riservati,
  public.contatti_storico, public.beni, public.operazioni, public.cantieri,
  public.cantieri_assegnazioni, public.collegamenti, public.documenti, public.attivita
  to authenticated;
-- Le note AI si aggiungono e basta.
grant select, insert on public.note_ai to authenticated;

-- Interni: tutto.
create policy contatti_interni on public.contatti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
-- I dati sensibili (cifrati) li legge e li scrive solo l'amministratore: ai soci non servono.
create policy contatti_riservati_admin on public.contatti_riservati for all to authenticated
  using ((select public.e_admin())) with check ((select public.e_admin()));
create policy contatti_storico_interni on public.contatti_storico for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy beni_interni on public.beni for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy operazioni_interni on public.operazioni for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy cantieri_interni on public.cantieri for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy cantieri_assegnazioni_interni on public.cantieri_assegnazioni for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy collegamenti_interni on public.collegamenti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy documenti_interni on public.documenti for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
create policy note_ai_lettura_interni on public.note_ai for select to authenticated
  using ((select public.e_interno()));
create policy note_ai_aggiunta_interni on public.note_ai for insert to authenticated
  with check ((select public.e_interno()) and utente_id = (select auth.uid()));
create policy attivita_interni on public.attivita for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

-- Collaboratori e clienti: solo ciò che riguarda i loro cantieri.
create policy contatti_lettura_cantiere on public.contatti for select to authenticated
  using ((select public.e_collaboratore() or public.e_cliente()) and public.vede_contatto(id));

create policy beni_lettura_cantiere on public.beni for select to authenticated
  using ((select public.e_collaboratore() or public.e_cliente()) and exists (
    select 1 from public.cantieri c where c.bene_id = beni.id and public.vede_cantiere(c.id)));

create policy cantieri_lettura_assegnati on public.cantieri for select to authenticated
  using ((select public.e_collaboratore() or public.e_cliente()) and public.vede_cantiere(id));

create policy cantieri_assegnazioni_proprie on public.cantieri_assegnazioni for select to authenticated
  using (utente_id = (select auth.uid()) and (select public.e_collaboratore()));

create policy collegamenti_lettura_cantiere on public.collegamenti for select to authenticated
  using ((select public.e_collaboratore() or public.e_cliente())
    and cantiere_id is not null and public.vede_cantiere(cantiere_id));

create policy attivita_lettura_cantiere on public.attivita for select to authenticated
  using (cantiere_id is not null and (
    (public.assegnato_cantiere(cantiere_id))
    or (visibile_cliente and public.cliente_cantiere(cantiere_id))));

create policy documenti_lettura_cantiere on public.documenti for select to authenticated
  using (cantiere_id is not null and (
    (visibile_collaboratori and public.assegnato_cantiere(cantiere_id))
    or (visibile_cliente and public.cliente_cantiere(cantiere_id))));

-- Il collaboratore carica documenti e foto dei suoi cantieri (solo per il cantiere).
create policy documenti_caricamento_collaboratori on public.documenti for insert to authenticated
  with check (cantiere_id is not null and bene_id is null and operazione_id is null and contatto_id is null
    and public.assegnato_cantiere(cantiere_id) and caricato_da = (select auth.uid())
    and visibile_collaboratori and not visibile_cliente and not visibile_investitori);

-- ---------------------------------------------------------------------------------------
-- Registro
-- ---------------------------------------------------------------------------------------

create trigger contatti_registro after insert or update or delete on public.contatti
  for each row execute function public.registra_modifica(
    'nome', 'telefono', 'email', 'pec', 'linkedin', 'indirizzo', 'note', 'nazionalita');
create trigger contatti_riservati_registro after insert or update or delete on public.contatti_riservati
  for each row execute function public.registra_modifica(
    'codice_fiscale_cifrato', 'iban_cifrato', 'documento_cifrato', 'iban_finale');
create trigger contatti_storico_registro after insert or update or delete on public.contatti_storico
  for each row execute function public.registra_modifica('testo');
create trigger beni_registro after insert or update or delete on public.beni
  for each row execute function public.registra_modifica();
create trigger operazioni_registro after insert or update or delete on public.operazioni
  for each row execute function public.registra_modifica();
create trigger cantieri_registro after insert or update or delete on public.cantieri
  for each row execute function public.registra_modifica();
create trigger cantieri_assegnazioni_registro after insert or update or delete on public.cantieri_assegnazioni
  for each row execute function public.registra_modifica();
create trigger collegamenti_registro after insert or update or delete on public.collegamenti
  for each row execute function public.registra_modifica();
create trigger documenti_registro after insert or update or delete on public.documenti
  for each row execute function public.registra_modifica();
create trigger note_ai_registro after insert or update or delete on public.note_ai
  for each row execute function public.registra_modifica();
create trigger attivita_registro after insert or update or delete on public.attivita
  for each row execute function public.registra_modifica();
