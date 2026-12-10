-- Gestionale Ragoni Group: sopralluogo da telefono (pagine /sopralluogo).
--
-- Il sopralluogo nasce «in corso» quando si apre dal telefono davanti all'immobile (l'ora di
-- inizio è la colonna quando, già esistente) e si chiude con il giudizio e l'ora di fine. In più
-- si scrive chi c'era. Le righe già scritte prima di questo modulo (dati dimostrativi, Claude
-- dal canale MCP) raccontano visite già fatte: valgono «concluso», con l'ora di fine mancante.
--
-- Permessi invariati: la tabella resta solo per gli interni (policy sopralluoghi_interni della
-- 0006). Le foto sono documenti con sopralluogo_id e bene_id, senza cantiere né operazione: le
-- policy dei documenti non le mostrano a collaboratori, investitori e clienti.
-- Registro invariato (sopralluoghi_registro, senza colonne mascherate, come il diario di
-- cantiere con le sue presenze).

alter table public.sopralluoghi
  add column stato text not null default 'concluso'
    constraint sopralluoghi_stato check (stato in ('in_corso', 'concluso')),
  add column fine timestamptz,
  add column presenti text
    constraint sopralluoghi_presenti check (char_length(presenti) <= 500);

-- Un sopralluogo in corso non ha ancora una fine; la fine non viene prima dell'inizio e una
-- visita non dura più di un giorno (uno dimenticato aperto si chiude scrivendo l'ora vera, o
-- lasciandola mancante).
alter table public.sopralluoghi
  add constraint sopralluoghi_orari check (
    (stato = 'concluso' or fine is null)
    and (fine is null or (fine >= quando and fine <= quando + interval '24 hours'))
  );

-- La pagina Sopralluogo mette in testa quelli ancora aperti.
create index sopralluoghi_in_corso_idx on public.sopralluoghi (quando desc) where stato = 'in_corso';
