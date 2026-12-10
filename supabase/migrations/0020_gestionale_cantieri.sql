-- Ragoni Group · Gestionale, cantieri: le persone di un cantiere e le colonne interne che
-- collaboratori e clienti non devono leggere.
--
-- La RLS sceglie le righe, non le colonne. Con le policy della migrazione 0005 collaboratori e
-- clienti leggevano, con la riga di una persona o di un'attività dei loro cantieri, anche dati
-- interni: note, categorie, indirizzo, partita IVA e creato_da dei contatti; le note dei
-- collegamenti; note e responsabile delle attività (il cliente). Qui:
--
-- 1. persone_cantiere(p_cantiere): nome e ruolo degli utenti del cantiere (assegnati, chi ha
--    scritto nel diario, chi ha approvato un SAL). I collaboratori e i clienti leggono solo il
--    proprio profilo (policy profili_lettura, 0004): senza questa funzione vedrebbero «—» al
--    posto di chi ha scritto una voce del diario o approvato un SAL.
-- 2. contatti: la rubrica la usano anche mercato, aste e il server MCP, quindi le colonne restano
--    dove sono. Agli esterni si toglie la lettura diretta (policy contatti_lettura_cantiere) e si
--    dà contatti_cantiere(p_cantiere): le persone del cantiere con i soli campi che servono per
--    lavorare insieme (nome, ruoli nel cantiere, telefono, email), con le stesse regole delle
--    policy delle tabelle da cui vengono (l'impresa non vede le imprese concorrenti dei preventivi).
-- 3. collegamenti: agli esterni serviva solo sapere chi lavora nel cantiere, e lo dice
--    contatti_cantiere. Niente più lettura diretta: le note dei collegamenti restano agli interni.
-- 4. attivita: i collaboratori assegnati continuano a leggere tutte le attività dei loro cantieri,
--    note comprese (sono le note di cantiere, che scrivono anche loro con
--    aggiorna_attivita_cantiere). Il cliente non le legge più dalla tabella: il suo cronoprogramma
--    arriva da cronoprogramma_cliente(p_cantiere), senza note né responsabile.
-- 5. computo_voci: il prezzo di riferimento di ogni voce è la nostra stima dei lavori. Lo leggono
--    tecnico, direttore dei lavori e cliente (lavorano dalla parte del committente), non le
--    imprese, che sul computo fanno il loro prezzo: a loro lavorazioni_cantiere(p_cantiere), con
--    categoria, descrizione, unità e quantità, senza prezzi né importi.
-- 6. cantieri: il budget dei lavori è del committente. Lo leggono interni, tecnico, direttore dei
--    lavori e cliente; l'impresa no (ci fa il suo prezzo). La policy cantieri_lettura_assegnati non
--    dà più la riga all'impresa, che legge i suoi cantieri da cantieri_impresa(), senza il budget.
--    La policy beni_lettura_cantiere cercava i cantieri con i permessi di chi chiede: ora lo fa
--    bene_dei_miei_cantieri() (security definer), così l'impresa continua a leggere il bene.
--    Effetto collaterale: la ricerca globale (vista ricerca_globale, 0010) non trova più i cantieri
--    per l'impresa, che li ha nell'elenco /cantieri.
-- 7. varianti: l'impresa legge solo le sue (come preventivi, SAL e pagamenti), non quelle e gli
--    importi delle altre imprese del cantiere.
--
-- In contatti_cantiere la squadra segue i dati vivi: un collegamento (tecnico, direttore dei lavori,
-- impresa) che i dati smentiscono non si mostra più, e le imprese scelte arrivano dai preventivi.
--
-- vede_contatto() (0005) resta definita ma nessuna policy la usa più.

-- ---------------------------------------------------------------------------------------
-- 1. Gli utenti del cantiere, con il nome
-- ---------------------------------------------------------------------------------------

create function public.persone_cantiere(p_cantiere uuid)
  returns table (utente_id uuid, nome text, ruolo text, contatto_id uuid)
  language sql stable security definer set search_path = ''
  as $$
    with chi as (
      select public.e_interno() or public.assegnato_cantiere(p_cantiere) as squadra,
        public.cliente_cantiere(p_cantiere) as cliente
    )
    select p.id, p.nome, a.ruolo, p.contatto_id
    from public.cantieri_assegnazioni a
    join public.profili p on p.id = a.utente_id
    cross join chi
    where a.cantiere_id = p_cantiere and (chi.squadra or chi.cliente)
    union
    select p.id, p.nome, null::text, p.contatto_id
    from public.profili p
    cross join chi
    where (chi.squadra or chi.cliente)
      and not exists (
        select 1 from public.cantieri_assegnazioni a
        where a.cantiere_id = p_cantiere and a.utente_id = p.id)
      and (
        -- Il cliente vede il nome solo di chi ha scritto le voci e approvato i SAL che legge.
        exists (select 1 from public.diario d
          where d.cantiere_id = p_cantiere and d.autore_id = p.id and (chi.squadra or d.visibile_cliente))
        or exists (select 1 from public.sal s
          where s.cantiere_id = p_cantiere and s.approvato_da = p.id and (chi.squadra or s.stato <> 'bozza')))
  $$;

revoke execute on function public.persone_cantiere(uuid) from public, anon;
grant execute on function public.persone_cantiere(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. Le persone della rubrica di un cantiere, senza i dati interni
-- ---------------------------------------------------------------------------------------

drop policy contatti_lettura_cantiere on public.contatti;

/**
 * Chi lavora in un cantiere, dalla rubrica: committente, collaboratori assegnati, collegati,
 * imprese di preventivi, SAL e varianti, chi riceve i pagamenti, responsabili delle attività.
 * Ognuno con le regole della tabella da cui viene: tecnico e direttore dei lavori vedono tutte le
 * imprese, l'impresa vede sé stessa e le imprese scelte (non le concorrenti in gara), il cliente
 * quelle dei preventivi che gli mostriamo, quelle scelte, quelle dei SAL che legge e chi riceve i
 * suoi pagamenti. Solo nome, ruoli nel cantiere, telefono ed email: note, categorie, indirizzo e
 * dati fiscali restano agli interni.
 *
 * La squadra segue i dati vivi, non la storia: un collegamento con un tecnico, un direttore dei
 * lavori o un'impresa che i dati smentiscono non conta più. Smentito vuol dire: la persona ha un
 * accesso da collaboratore ma nel cantiere non è (più) assegnata con quel ruolo, o è disattivata;
 * oppure l'impresa ha un preventivo nel cantiere che non è (più) scelto. Un collegamento con chi
 * non usa il gestionale (un direttore dei lavori senza accesso) resta, finché Ragoni lo toglie.
 */
create function public.contatti_cantiere(p_cantiere uuid)
  returns table (contatto_id uuid, nome text, ruoli text[], telefono text, email text)
  language sql stable security definer set search_path = ''
  as $$
    with chi as (
      select
        public.e_interno() as interno,
        public.assegnato_cantiere(p_cantiere) as assegnato,
        public.assegnato_cantiere(p_cantiere, 'tecnico')
          or public.assegnato_cantiere(p_cantiere, 'direttore_lavori') as tecnico,
        public.cliente_cantiere(p_cantiere) as cliente,
        public.mio_contatto() as io
    ),
    persone (id, ruolo) as (
      -- La squadra: committente, collaboratori assegnati con l'accesso attivo, collegati.
      select c.cliente_id, 'cliente'::text from public.cantieri c cross join chi
        where c.id = p_cantiere and c.cliente_id is not null and (chi.interno or chi.assegnato or chi.cliente)
      union all
      select p.contatto_id, a.ruolo from public.cantieri_assegnazioni a
        join public.profili p on p.id = a.utente_id cross join chi
        where a.cantiere_id = p_cantiere and p.contatto_id is not null and p.attivo
          and (chi.interno or chi.assegnato or chi.cliente)
      union all
      select l.contatto_id, l.ruolo from public.collegamenti l cross join chi
        where l.cantiere_id = p_cantiere and (chi.interno or chi.assegnato or chi.cliente)
          and not (
            l.ruolo in ('tecnico', 'direttore_lavori', 'impresa')
            -- non è assegnato con quel ruolo (con l'accesso attivo)…
            and not exists (
              select 1 from public.cantieri_assegnazioni a join public.profili p on p.id = a.utente_id
              where a.cantiere_id = p_cantiere and a.ruolo = l.ruolo and p.contatto_id = l.contatto_id and p.attivo)
            -- …né, se è un'impresa, ha un preventivo scelto…
            and not (l.ruolo = 'impresa' and exists (
              select 1 from public.preventivi r
              where r.cantiere_id = p_cantiere and r.impresa_id = l.contatto_id and r.stato = 'scelto'))
            -- …e i dati lo dicono: ha un accesso da collaboratore, o un preventivo nel cantiere.
            and (
              exists (select 1 from public.profili p where p.contatto_id = l.contatto_id and p.ruolo = 'collaboratore')
              or (l.ruolo = 'impresa' and exists (
                select 1 from public.preventivi r where r.cantiere_id = p_cantiere and r.impresa_id = l.contatto_id))))
      union all
      -- Le imprese dei preventivi (policy preventivi_*), più quelle scelte per tutta la squadra.
      select r.impresa_id, 'impresa' from public.preventivi r cross join chi
        where r.cantiere_id = p_cantiere and (chi.interno or chi.tecnico
          or (chi.assegnato and (r.impresa_id = chi.io or r.stato = 'scelto'))
          or (chi.cliente and (r.visibile_cliente or r.stato = 'scelto')))
      union all
      select s.impresa_id, 'impresa' from public.sal s cross join chi
        where s.cantiere_id = p_cantiere and (chi.interno or chi.tecnico
          or (chi.assegnato and s.impresa_id = chi.io) or (chi.cliente and s.stato <> 'bozza'))
      union all
      -- Le varianti come nelle policy varianti_* (sezione 7): l'impresa solo le sue.
      select v.impresa_id, 'impresa' from public.varianti v cross join chi
        where v.cantiere_id = p_cantiere and v.impresa_id is not null
          and (chi.interno or chi.tecnico or (chi.assegnato and v.impresa_id = chi.io) or chi.cliente)
      union all
      -- Chi riceve i pagamenti (policy pagamenti_*), e i responsabili delle attività: non al
      -- cliente, il suo cronoprogramma non li mostra.
      select g.beneficiario_id, null::text from public.pagamenti g cross join chi
        where g.cantiere_id = p_cantiere and (chi.interno or chi.tecnico
          or (chi.assegnato and g.beneficiario_id = chi.io) or (chi.cliente and g.stato <> 'annullato'))
      union all
      select t.responsabile_id, null::text from public.attivita t cross join chi
        where t.cantiere_id = p_cantiere and t.responsabile_id is not null and (chi.interno or chi.assegnato)
    )
    select k.id, k.nome,
      coalesce(array_agg(distinct p.ruolo) filter (where p.ruolo is not null), '{}'::text[]),
      k.telefono, k.email
    from persone p
    join public.contatti k on k.id = p.id
    group by k.id, k.nome, k.telefono, k.email
  $$;

revoke execute on function public.contatti_cantiere(uuid) from public, anon;
grant execute on function public.contatti_cantiere(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 3. Collegamenti: solo interni (agli esterni basta contatti_cantiere)
-- ---------------------------------------------------------------------------------------

drop policy collegamenti_lettura_cantiere on public.collegamenti;

-- ---------------------------------------------------------------------------------------
-- 4. Attività: i collaboratori dalla tabella, il cliente dalla funzione
-- ---------------------------------------------------------------------------------------

drop policy attivita_lettura_cantiere on public.attivita;
create policy attivita_lettura_cantiere on public.attivita for select to authenticated
  using (cantiere_id is not null and public.assegnato_cantiere(cantiere_id));

/** Il cronoprogramma che vede il cliente: le attività visibili a lui, senza note né responsabile. */
create function public.cronoprogramma_cliente(p_cantiere uuid)
  returns table (id uuid, titolo text, fase text, inizio date, fine date, completamento smallint, stato text, posizione smallint)
  language sql stable security definer set search_path = ''
  as $$
    select a.id, a.titolo, a.fase, a.inizio, a.fine, a.completamento, a.stato, a.posizione
    from public.attivita a
    where a.cantiere_id = p_cantiere and a.visibile_cliente
      and (public.e_interno() or public.cliente_cantiere(p_cantiere))
    order by a.posizione, a.inizio nulls last, a.titolo
  $$;

revoke execute on function public.cronoprogramma_cliente(uuid) from public, anon;
grant execute on function public.cronoprogramma_cliente(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 5. Computo: le quantità a tutto il cantiere, i prezzi di riferimento non alle imprese
-- ---------------------------------------------------------------------------------------

drop policy computo_voci_collaboratori on public.computo_voci;
create policy computo_voci_collaboratori on public.computo_voci for select to authenticated
  using (public.assegnato_cantiere(cantiere_id, 'tecnico') or public.assegnato_cantiere(cantiere_id, 'direttore_lavori'));

/**
 * Le lavorazioni del computo senza prezzo di riferimento né importo: quello che serve a
 * un'impresa per fare il suo preventivo e preparare i SAL. Per chi vede il cantiere.
 */
create function public.lavorazioni_cantiere(p_cantiere uuid)
  returns table (id uuid, codice text, categoria text, descrizione text, unita_misura text, quantita numeric, posizione smallint)
  language sql stable security definer set search_path = ''
  as $$
    select v.id, v.codice, v.categoria, v.descrizione, v.unita_misura, v.quantita, v.posizione
    from public.computo_voci v
    where v.cantiere_id = p_cantiere and public.vede_cantiere(p_cantiere)
    order by v.posizione, v.categoria, v.creato_il
  $$;

revoke execute on function public.lavorazioni_cantiere(uuid) from public, anon;
grant execute on function public.lavorazioni_cantiere(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 6. Cantieri: il budget dei lavori non all'impresa
-- ---------------------------------------------------------------------------------------

-- Tecnico, direttore dei lavori e cliente leggono la riga intera (il budget compreso: lavorano
-- dalla parte del committente). L'impresa no: i suoi cantieri arrivano da cantieri_impresa().
drop policy cantieri_lettura_assegnati on public.cantieri;
create policy cantieri_lettura_assegnati on public.cantieri for select to authenticated
  using ((select public.e_collaboratore() or public.e_cliente()) and (
    public.assegnato_cantiere(id, 'tecnico')
    or public.assegnato_cantiere(id, 'direttore_lavori')
    or public.cliente_cantiere(id)));

/**
 * I cantieri dell'impresa assegnata, con tutto quello che le serve per lavorare tranne il budget
 * dei lavori del committente. Chi nello stesso cantiere è anche tecnico o direttore dei lavori lo
 * legge già dalla tabella: qui non torna due volte.
 */
create function public.cantieri_impresa()
  returns table (
    id uuid, codice text, nome text, stato text, bene_id uuid, operazione_id uuid, cliente_id uuid,
    inizio_previsto date, fine_prevista date, inizio_effettivo date, fine_effettiva date,
    descrizione text, testo_ricerca text, creato_il timestamptz, aggiornato_il timestamptz)
  language sql stable security definer set search_path = ''
  as $$
    select c.id, c.codice, c.nome, c.stato, c.bene_id, c.operazione_id, c.cliente_id,
      c.inizio_previsto, c.fine_prevista, c.inizio_effettivo, c.fine_effettiva,
      c.descrizione, c.testo_ricerca, c.creato_il, c.aggiornato_il
    from public.cantieri c
    where (select public.e_collaboratore())
      and exists (
        select 1 from public.cantieri_assegnazioni a
        where a.cantiere_id = c.id and a.utente_id = (select auth.uid()) and a.ruolo = 'impresa')
      and not exists (
        select 1 from public.cantieri_assegnazioni a
        where a.cantiere_id = c.id and a.utente_id = (select auth.uid()) and a.ruolo in ('tecnico', 'direttore_lavori'))
  $$;

revoke execute on function public.cantieri_impresa() from public, anon;
grant execute on function public.cantieri_impresa() to authenticated;

/**
 * Il bene è di un cantiere che chi chiede vede? Lo stesso controllo della policy
 * beni_lettura_cantiere (0005), ma senza passare dalla RLS di cantieri, che all'impresa non dà
 * più la riga: senza, l'impresa perderebbe il bene del suo cantiere.
 */
create function public.bene_dei_miei_cantieri(p_bene uuid) returns boolean
  language sql stable security definer set search_path = ''
  as $$
    select exists (select 1 from public.cantieri c where c.bene_id = p_bene and public.vede_cantiere(c.id))
  $$;

revoke execute on function public.bene_dei_miei_cantieri(uuid) from public, anon;
grant execute on function public.bene_dei_miei_cantieri(uuid) to authenticated;

drop policy beni_lettura_cantiere on public.beni;
create policy beni_lettura_cantiere on public.beni for select to authenticated
  using ((select public.e_collaboratore() or public.e_cliente()) and public.bene_dei_miei_cantieri(id));

-- ---------------------------------------------------------------------------------------
-- 7. Varianti: l'impresa legge solo le sue
-- ---------------------------------------------------------------------------------------

drop policy varianti_collaboratori on public.varianti;
create policy varianti_collaboratori on public.varianti for select to authenticated
  using (public.assegnato_cantiere(cantiere_id, 'tecnico')
    or public.assegnato_cantiere(cantiere_id, 'direttore_lavori')
    or (public.assegnato_cantiere(cantiere_id, 'impresa') and impresa_id = (select public.mio_contatto())));
