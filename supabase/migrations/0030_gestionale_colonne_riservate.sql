-- Ragoni Group · Gestionale, colonne riservate degli immobili: offerta max, prezzo limite e Note
-- mie in una tabella che leggono solo gli interni.
--
-- Perché. La RLS sceglie le righe, non le colonne. Collaboratori e clienti leggono i beni dei
-- cantieri che vedono (policy beni_lettura_cantiere, migrazione 0005) e con la riga leggevano
-- anche colonne che sono solo nostre: l'offerta massima e il prezzo limite (quanto siamo disposti
-- a pagare un immobile, cioè la nostra posizione in una trattativa), da dove vengono e quando sono
-- cambiati, e le Note mie dell'amministratore (D-006). Le pagine del gestionale non le mostrano a
-- chi non è interno, ma con il suo token un collaboratore o un cliente può interrogare il database
-- direttamente. Le colonne passano quindi in beni_riservati, una riga per bene con la stessa
-- chiave, che leggono e scrivono solo amministratore e soci (con MFA); da beni si tolgono, dopo
-- averne copiato i dati. È la stessa soluzione delle note interne di posizioni e flussi (0019).
--
-- Le altre tabelle che un esterno legge (matrice in docs/MODELLO_DATI.md, 2.2) sono di moduli
-- ancora in costruzione (rubrica, cantieri, Renovation, documenti, area riservata): le loro
-- colonne interne restano dove sono, finché quei moduli non decidono come mostrarle.
--
-- Regole che restano uguali:
-- - le Note mie le scrive solo l'amministratore, dal gestionale: il trigger proteggi_note_mie
--   (0005) passa da beni a beni_riservati, uguale;
-- - offerta max e prezzo limite li scrivono il Calcolo ROI, il max veloce o chi li corregge a
--   mano, con le stesse precedenze di prima (fonte_max): le applica il server;
-- - nessuno cancella una riga a mano (niente grant di delete), così le Note mie non si tolgono
--   cancellando la riga: si svuotano, e solo l'amministratore può farlo. La riga se ne va con il
--   suo bene (on delete cascade).
--
-- Chi legge e scrive (prove in test/db/permessi.test.ts):
-- - amministratore e soci con aal2: leggono, aggiungono e modificano;
-- - collaboratori, investitori e clienti: niente, nemmeno per i beni che leggono.

create table public.beni_riservati (
  id uuid primary key references public.beni (id) on delete cascade,
  -- Offerta max e prezzo limite dell'ultimo calcolo (o del max veloce, o scritti a mano).
  offerta_max numeric(14, 2) check (offerta_max >= 0),
  prezzo_limite numeric(14, 2) check (prezzo_limite >= 0),
  fonte_max text check (fonte_max in ('veloce', 'calcolo', 'manuale')),
  max_aggiornato_il timestamptz,
  -- Le «Note mie»: le scrive solo l'amministratore, dal gestionale (trigger più sotto).
  note_mie text check (char_length(note_mie) <= 8000),
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

-- I dati: passano così come sono, solo per i beni che ne hanno, prima dei trigger (il registro
-- ha già ogni valore nelle righe di beni, e le Note mie ci sono già: non si riscrivono).
insert into public.beni_riservati (id, offerta_max, prezzo_limite, fonte_max, max_aggiornato_il, note_mie)
  select b.id, b.offerta_max, b.prezzo_limite, b.fonte_max, b.max_aggiornato_il, b.note_mie
  from public.beni b
  where num_nonnulls(b.offerta_max, b.prezzo_limite, b.fonte_max, b.max_aggiornato_il, b.note_mie) > 0;

drop trigger beni_note_mie on public.beni;
alter table public.beni
  drop column offerta_max,
  drop column prezzo_limite,
  drop column fonte_max,
  drop column max_aggiornato_il,
  drop column note_mie;

alter table public.beni_riservati enable row level security;
revoke all on public.beni_riservati from anon, authenticated;
grant select, insert, update on public.beni_riservati to authenticated;

-- Solo gli interni. Nessuna policy per collaboratori, investitori e clienti: per loro la tabella
-- è vuota, anche per i beni dei cantieri che vedono.
create policy beni_riservati_interni on public.beni_riservati for all to authenticated
  using ((select public.e_interno())) with check ((select public.e_interno()));

create trigger beni_riservati_note_mie before insert or update on public.beni_riservati
  for each row execute function public.proteggi_note_mie();
create trigger beni_riservati_aggiornato before update on public.beni_riservati
  for each row execute function public.tocca_aggiornato_il();
-- Come le colonne di prima su beni (0005): nel registro i valori restano leggibili agli interni.
create trigger beni_riservati_registro after insert or update or delete on public.beni_riservati
  for each row execute function public.registra_modifica();
