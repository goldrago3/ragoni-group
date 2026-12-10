-- 0034 · Sopralluogo da telefono: in corso, ora di fine, chi c'era, uno solo in corso per immobile.
--
-- La modalità sopralluogo (/sopralluogo) inizia un sopralluogo sul posto e lo lascia «in corso»
-- finché non lo si conclude: concluderlo scrive l'ora di fine (non prima dell'inizio, che è
-- quando, già nella 0006). In corso è una colonna a sé, falsa di default: i sopralluoghi scritti
-- a cose fatte (quelli che ci sono già, i dati dimostrativi, un domani Claude) restano conclusi,
-- con la fine che manca, invece di comparire tutti come in corso. Un sopralluogo in corso non ha
-- ancora la fine.
--
-- Su un immobile c'è al massimo un sopralluogo in corso (indice unico parziale): chi arriva
-- mentre un altro l'ha già iniziato riprende quello, così foto, check list e note della stessa
-- visita stanno insieme; un sopralluogo concluso si riapre solo se sull'immobile non ce n'è un
-- altro in corso. Lo stesso indice serve alla pagina di scelta, che mostra quelli in corso.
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

comment on column public.sopralluoghi.in_corso is 'Iniziato dal telefono e non ancora concluso: al massimo uno per immobile.';
comment on column public.sopralluoghi.fine is 'Ora di fine: vuota mentre è in corso (e nei sopralluoghi scritti senza).';
comment on column public.sopralluoghi.presenti is 'Chi c''era, a parole (dato personale: nel registro «***»).';

create unique index sopralluoghi_un_solo_in_corso on public.sopralluoghi (bene_id) where in_corso;

drop trigger sopralluoghi_registro on public.sopralluoghi;
create trigger sopralluoghi_registro after insert or update or delete on public.sopralluoghi
  for each row execute function public.registra_modifica('presenti');
