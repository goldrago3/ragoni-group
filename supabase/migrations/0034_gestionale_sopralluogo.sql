-- 0034 · Sopralluogo da telefono: in corso, ora di fine e chi c'era.
--
-- La modalità sopralluogo (/sopralluogo) inizia un sopralluogo sul posto e lo lascia «in corso»
-- finché non lo si conclude: concluderlo scrive l'ora di fine (non prima dell'inizio, che è
-- quando, già nella 0006). In corso è una colonna a sé, falsa di default: i sopralluoghi scritti
-- a cose fatte (quelli che ci sono già, i dati dimostrativi, un domani Claude) restano conclusi,
-- con la fine che manca, invece di comparire tutti come in corso. Un sopralluogo in corso non ha
-- ancora la fine.
--
-- «Chi c'era» è testo libero con i nomi delle persone presenti (noi, l'agente, il proprietario,
-- il custode): dati personali, quindi nel registro si scrive «***» come per gli altri campi che
-- parlano di una persona (D-045). Per questo il trigger del registro della 0006 si ricrea con la
-- colonna da nascondere.
--
-- Le verifiche (jsonb) restano com'erano: [{voce, esito, nota}]. La check list rapida aggiunge
-- a ogni voce la sua chiave («impianto_elettrico») e il valore breve scelto («Da rifare»);
-- esito manca se della voce c'è solo la nota. Nessuna tabella nuova, nessun permesso cambiato:
-- i sopralluoghi restano solo degli interni (sopralluoghi_interni) e le foto sono documenti con
-- sopralluogo_id e bene_id, senza cantiere né visibilità per gli esterni.

alter table public.sopralluoghi
  add column in_corso boolean not null default false,
  add column fine timestamptz,
  add column presenti text check (char_length(presenti) <= 500),
  add constraint sopralluoghi_fine check (fine is null or fine >= quando),
  add constraint sopralluoghi_in_corso check (not in_corso or fine is null);

comment on column public.sopralluoghi.in_corso is 'Iniziato dal telefono e non ancora concluso.';
comment on column public.sopralluoghi.fine is 'Ora di fine: vuota mentre è in corso (e nei sopralluoghi scritti senza).';
comment on column public.sopralluoghi.presenti is 'Chi c''era, a parole (dato personale: nel registro «***»).';

-- La pagina di scelta mostra i sopralluoghi in corso e gli immobili visti di recente.
create index sopralluoghi_quando_idx on public.sopralluoghi (quando desc);
create index sopralluoghi_in_corso_idx on public.sopralluoghi (quando desc) where in_corso;

drop trigger sopralluoghi_registro on public.sopralluoghi;
create trigger sopralluoghi_registro after insert or update or delete on public.sopralluoghi
  for each row execute function public.registra_modifica('presenti');
