-- Ragoni Group · Gestionale, documenti, fatture e scadenzario: le correzioni che servono al modulo.
--
-- 1. Le note interne delle fatture escono dalla riga che legge il cliente. La RLS sceglie le righe,
--    non le colonne: il cliente legge le fatture attive che gli abbiamo emesso (fatture_cliente,
--    0009) e con la riga leggeva anche fatture.note («paga sempre in ritardo», «sollecitare»). La
--    nota passa in fatture_interne, con la stessa chiave della fattura e solo per gli interni, come
--    posizioni_note (0019) e beni_riservati (0030); lì sta anche l'ultimo messaggio dello SDI
--    (motivi di uno scarto, consigli dopo una mancata consegna), che serve a noi e non al cliente.
--    Le altre colonne di testo che il cliente legge restano dov'erano perché sono sue:
--    fatture.descrizione è la causale, che va nel file FatturaPA mandato a lui;
--    fatture_righe.descrizione è il testo delle righe, idem. I documenti non hanno colonne di note:
--    titolo e nome del file sono quelli che il documento ha per chi lo vede (le visibilità le
--    decidono gli interni). Nel registro il testo della nota entra come «***», come le note delle
--    posizioni (0024): può parlare della persona.
--    L'esportazione dei dati di una persona (esporta_dati_contatto, ultima versione 0019) resta
--    completa: la nota esce accanto alla sua fattura, con la chiave «note» di prima.
--    Le righe delle fatture prendono il riferimento normativo (fatture_righe.riferimento_normativo):
--    nel file FatturaPA va scritto per le righe senza IVA (natura N1…N7), ed è del cliente come il
--    resto della riga.
-- 2. Il progressivo d'invio allo SDI: fatture.sdi_progressivo (5 lettere o cifre) dà il nome al file
--    FatturaPA (IT<partita IVA>_<progressivo>.xml). Lo SDI non accetta due volte lo stesso nome,
--    neanche dopo uno scarto: ogni progressivo viene da una sequenza e non torna più, con
--    prossimo_progressivo_sdi() (solo interni, con il canale del server); a uno scarto il server ne
--    dà subito uno nuovo alla fattura, così anche il file scaricato per correggerla ha un nome mai
--    usato. Un invio alla volta: fatture.sdi_invio_dal segna l'invio in corso (vedi sotto).
-- 3. I documenti d'identità li legge solo l'amministratore: per tutti gli altri, soci compresi, la
--    riga non esiste (policy restrittiva su lettura, inserimento, modifica e cancellazione). La
--    rubrica dice ai soci solo se c'è un documento tra i dati riservati (riservati_presenti, 0035),
--    che è un'altra cosa e non cambia.
-- 4. Un documento lo cancella solo l'amministratore (il server toglie anche il file dall'archivio):
--    prima lo poteva fare ogni interno con documenti_interni. La cancellazione resta nel registro.
--
-- I file caricati con un link firmato e mai confermati li toglie già la pulizia notturna
-- (file_mai_confermati, 0035, e togliFileMaiConfermati in src/server/documenti.ts): qui niente.

-- ---------------------------------------------------------------------------------------
-- 1. Note interne delle fatture
-- ---------------------------------------------------------------------------------------

/**
 * Quello che delle fatture sappiamo solo noi: la nota interna (solleciti, accordi sul pagamento) e
 * l'ultimo messaggio dello SDI. Una riga per fattura, con la stessa chiave, così lo storico della
 * scheda la ritrova con l'id della fattura; si toglie con la sua fattura.
 */
create table public.fatture_interne (
  id uuid primary key references public.fatture (id) on delete cascade,
  -- Una nota vuota non è una nota: null.
  note text check (btrim(note) <> '' and char_length(note) <= 2000),
  -- L'ultimo esito dello SDI in parole (ricevute e loro errori), come l'ha dato l'intermediario.
  sdi_messaggio text check (char_length(sdi_messaggio) <= 4000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

-- Le note che c'erano passano così come sono, prima del trigger del registro, che ha già ogni
-- nota nelle righe delle fatture.
insert into public.fatture_interne (id, note)
  select f.id, f.note from public.fatture f where f.note is not null and btrim(f.note) <> '';

alter table public.fatture drop column note;

alter table public.fatture_interne enable row level security;
revoke all on public.fatture_interne from anon, authenticated;
grant select, insert, update, delete on public.fatture_interne to authenticated;

-- Solo gli interni. Nessuna policy per clienti, investitori e collaboratori: per loro la tabella è
-- vuota, anche per le fatture che leggono.
create policy fatture_interne_interni on public.fatture_interne for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));
-- Come ogni tabella dalla 0031: senza il canale del server non si legge e non si scrive nulla.
create policy solo_dal_server on public.fatture_interne as restrictive for all to authenticated
  using ((select public.canale_valido())) with check ((select public.canale_valido()));

create trigger fatture_interne_aggiornato before update on public.fatture_interne
  for each row execute function public.tocca_aggiornato_il();
create trigger fatture_interne_registro after insert or update or delete on public.fatture_interne
  for each row execute function public.registra_modifica('note');

-- Il riferimento normativo di una riga senza IVA («Esente art. 10 DPR 633/72»): al massimo 100
-- caratteri, come nel tracciato FatturaPA.
alter table public.fatture_righe
  add column riferimento_normativo text check (btrim(riferimento_normativo) <> '' and char_length(riferimento_normativo) <= 100);

/**
 * L'esportazione dei dati di una persona resta completa: la nota interna di ogni sua fattura esce
 * accanto alla fattura, con la chiave «note» che aveva quando era una colonna. Il resto è uguale
 * alla 0019.
 */
create or replace function public.esporta_dati_contatto(p_contatto uuid) returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
    declare
      v_esito jsonb;
    begin
      if not public.e_admin() then
        raise exception 'Solo l''amministratore esporta i dati di una persona.' using errcode = '42501';
      end if;
      select jsonb_build_object(
        'contatto', to_jsonb(k) - 'testo_ricerca',
        'riservati', (select to_jsonb(r) from public.contatti_riservati r where r.contatto_id = k.id),
        'profilo', (select to_jsonb(p) from public.profili p where p.contatto_id = k.id),
        'storico', coalesce((select jsonb_agg(to_jsonb(s) order by s.quando) from public.contatti_storico s where s.contatto_id = k.id), '[]'::jsonb),
        'collegamenti', coalesce((select jsonb_agg(to_jsonb(c)) from public.collegamenti c where c.contatto_id = k.id), '[]'::jsonb),
        'posizioni', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
            'note', (select n.testo from public.posizioni_note n where n.id = p.id),
            'flussi', coalesce((select jsonb_agg(to_jsonb(f) || jsonb_build_object(
                'note', (select n.testo from public.flussi_note n where n.id = f.id)) order by f.data_prevista)
              from public.flussi f where f.posizione_id = p.id), '[]'::jsonb)))
          from public.posizioni p where p.contatto_id = k.id), '[]'::jsonb),
        'cliente_renovation', (select to_jsonb(c) from public.clienti_renovation c where c.contatto_id = k.id),
        'fatture', coalesce((select jsonb_agg((to_jsonb(f) - 'testo_ricerca') || jsonb_build_object(
            'note', (select n.note from public.fatture_interne n where n.id = f.id)) order by f.data)
          from public.fatture f where f.controparte_id = k.id), '[]'::jsonb),
        'movimenti', coalesce((select jsonb_agg(to_jsonb(m) order by m.data) from public.movimenti m where m.contatto_id = k.id), '[]'::jsonb),
        'documenti', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'titolo', d.titolo, 'tipo', d.tipo, 'nome_file', d.nome_file, 'data', d.data_documento))
          from public.documenti d where d.contatto_id = k.id), '[]'::jsonb),
        'esportato_il', now()
      ) into v_esito
      from public.contatti k where k.id = p_contatto;
      if v_esito is null then
        raise exception 'Persona non trovata.' using errcode = 'P0002';
      end if;
      perform public.registra_evento('esportazione_dati', jsonb_build_object('contatto_id', p_contatto));
      return v_esito;
    end
  $$;
revoke execute on function public.esporta_dati_contatto(uuid) from public, anon;
grant execute on function public.esporta_dati_contatto(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------
-- 2. Progressivo d'invio allo SDI
-- ---------------------------------------------------------------------------------------

-- Il progressivo del file della fattura (IT<partita IVA>_<progressivo>.xml): cinque cifre
-- esadecimali maiuscole, uno nuovo per ogni invio dopo uno scarto. Unico: lo SDI scarta un nome di
-- file già usato (codice 00002).
alter table public.fatture
  add column sdi_progressivo text check (sdi_progressivo ~ '^[0-9A-F]{5}$');
create unique index fatture_sdi_progressivo_idx on public.fatture (sdi_progressivo) where sdi_progressivo is not null;

-- Un invio alla volta per fattura. Quando un invio parte, il server segna l'ora (sdi_invio_dal) con
-- un update condizionato e la toglie salvando l'esito: intanto un secondo invio (due persone, un
-- doppio tocco), una correzione, un annullamento o un ritorno in bozza non passano. Se il server cade
-- a metà il segno resta, ma dopo dieci minuti non vale più: un invio dura pochi secondi. Sta nella
-- riga della fattura perché le condizioni degli update la leggano nella riga stessa, senza corse. Il
-- cliente che legge la sua fattura la trova vuota, tranne nei secondi dell'invio, e non dice niente
-- di interno: solo che la fattura sta partendo.
alter table public.fatture add column sdi_invio_dal timestamptz;

-- 1.048.575 file prima di finire: si ferma con un errore invece di ricominciare (no cycle).
create sequence public.fatture_progressivi_sdi as integer minvalue 1 maxvalue 1048575 no cycle;
revoke all on sequence public.fatture_progressivi_sdi from public, anon, authenticated;

/**
 * Il prossimo progressivo d'invio, mai usato prima: «00001», «00002»… «0000A». Lo chiede il server
 * quando una fattura attiva è emessa o va rimandata dopo uno scarto. Solo amministratore e soci
 * (con la seconda verifica e il canale del server, e_interno()): per gli altri 42501.
 */
create function public.prossimo_progressivo_sdi() returns text
  language plpgsql volatile security definer set search_path = ''
  as $$
    begin
      if not coalesce(public.e_interno(), false) then
        raise exception 'Il progressivo d''invio lo assegnano amministratore e soci.' using errcode = '42501';
      end if;
      return upper(lpad(to_hex(nextval('public.fatture_progressivi_sdi')), 5, '0'));
    end
  $$;
revoke execute on function public.prossimo_progressivo_sdi() from public, anon;
grant execute on function public.prossimo_progressivo_sdi() to authenticated;

-- ---------------------------------------------------------------------------------------
-- 3. Documenti d'identità solo per l'amministratore
-- ---------------------------------------------------------------------------------------

-- Restrittiva: vale insieme alle altre policy di documenti (interni, cantiere, investitore,
-- caricamento dei collaboratori). Un socio non legge, non carica e non trasforma in «identita» un
-- documento; un collaboratore non ne carica nel cantiere. L'amministratore è interno: le policy
-- permissive glielo lasciano fare, questa non lo ferma.
create policy documenti_identita_solo_admin on public.documenti as restrictive for all to authenticated
  using (tipo <> 'identita' or (select public.e_admin()))
  with check (tipo <> 'identita' or (select public.e_admin()));

-- ---------------------------------------------------------------------------------------
-- 4. Cancellazione dei documenti solo per l'amministratore
-- ---------------------------------------------------------------------------------------

-- Per gli altri il delete tocca zero righe, senza errore (come ogni policy): il server lo dice.
create policy documenti_cancellazione_solo_admin on public.documenti as restrictive for delete to authenticated
  using ((select public.e_admin()));
