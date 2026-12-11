-- Ragoni Group · Gestionale, modulo Renovation: la scheda di trattativa del cliente è solo nostra;
-- offerte e incarichi il cliente li vede da mio_cliente_renovation().
--
-- Perché. La RLS sceglie le righe, non le colonne (D-041). Dalla 0008 il cliente leggeva la sua riga
-- di clienti_renovation (policy clienti_renovation_cliente) e con lei il nostro profilo commerciale su
-- di lui: profilo, cosa cerca, note, come ci ha conosciuti, zona, budget, il partner che l'ha
-- segnalato, il prossimo passo con la sua data e lo stato della trattativa («perso» compreso). Il
-- gestionale non gliele mostra, ma con il suo token, passando dal server (un'area riservata, uno
-- strumento MCP, una funzione che fa select *), una query bastava a dargliele.
--
-- Nessuna colonna di quella riga serve al cliente: è la nostra scheda di trattativa su di lui. Per
-- questo invece della tabella accanto (lo schema di beni_riservati, 0030) qui si prende l'altra strada
-- di D-041: il cliente non legge più la tabella. Con la tabella accanto gli resterebbe una riga con
-- id, persona, servizio e stato, e andrebbero spostate quasi tutte le colonne, che oggi scrivono anche
-- i dati di prova (test/db/aiuto.ts), i dati dimostrativi (src/server/demo/dati.ts), le prove della
-- privacy e le funzioni esporta_dati_contatto e cancella_dati_contatto; restano invece tutte dove sono,
-- con il trigger del registro della 0024 che ne maschera i valori.
--
-- Il cliente continua a vedere le sue offerte e i suoi incarichi (non in bozza), con le loro righe e
-- tranche. Le policy a catena della 0008 passavano dalla riga di clienti_renovation, che il cliente
-- non legge più: ora passano da mio_cliente_renovation(), security definer, che dal server dà l'id
-- della scheda del cliente che chiede e senza il canale null (0031: e_cliente() e mio_contatto() si
-- basano su ruolo_attivo()). Le policy di offerte_righe e incarichi_tranche restano come sono: vanno
-- a catena su offerte e incarichi.
--
-- Le colonne che il cliente legge in offerte, righe, incarichi e tranche sono quelle dei documenti
-- che riceve: numero, date, stato, budget, voci, importi, fee, scomputo, tranche e le note, che il
-- gestionale presenta come «Note per il cliente» (come le note condivise dei cantieri, D-044: le note
-- interne stanno nella scheda del cliente). Il partner che ha segnalato il cliente e il suo compenso
-- non stanno in queste tabelle: il gestionale li calcola dalla scheda del cliente e non li salva.
--
-- In più:
-- - un'offerta dà al massimo un incarico (indice unico): un doppio clic su «Crea l'incarico» non ne
--   fa due;
-- - gli indici sulle chiavi esterne che la 0008 non aveva (offerte e incarichi di un cliente, righe di
--   un'offerta, incarichi di un cantiere, clienti di un partner).
--
-- Chi legge e scrive (prove in test/db/permessi.test.ts e test/db/moduli/renovation.test.ts):
-- - amministratore e soci con aal2: tutto, come prima;
-- - cliente: le sue offerte e i suoi incarichi non in bozza, con righe e tranche; la sua scheda di
--   trattativa no, né quella degli altri clienti;
-- - collaboratori e investitori: niente, come prima.

-- ---------------------------------------------------------------------------------------
-- 1. La scheda di trattativa: solo interni
-- ---------------------------------------------------------------------------------------

drop policy clienti_renovation_cliente on public.clienti_renovation;

/**
 * L'id della scheda Renovation del cliente che sta chiedendo; null per chi non è un cliente, per un
 * cliente senza scheda e per ogni richiesta che non arriva dal server. Security definer: legge
 * clienti_renovation, che il cliente non legge più.
 */
create function public.mio_cliente_renovation() returns uuid
  language sql stable security definer set search_path = ''
  as $$
    select c.id from public.clienti_renovation c
    where public.e_cliente() and c.contatto_id = public.mio_contatto()
  $$;

revoke execute on function public.mio_cliente_renovation() from public, anon;
grant execute on function public.mio_cliente_renovation() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 2. Offerte e incarichi del cliente, senza passare dalla sua scheda
-- ---------------------------------------------------------------------------------------

drop policy offerte_renovation_cliente on public.offerte_renovation;
create policy offerte_renovation_cliente on public.offerte_renovation for select to authenticated
  using (stato <> 'bozza' and cliente_id = (select public.mio_cliente_renovation()));

drop policy incarichi_cliente on public.incarichi;
create policy incarichi_cliente on public.incarichi for select to authenticated
  using (stato <> 'bozza' and cliente_id = (select public.mio_cliente_renovation()));

-- ---------------------------------------------------------------------------------------
-- 3. Un incarico per offerta, e gli indici delle chiavi esterne
-- ---------------------------------------------------------------------------------------

create unique index incarichi_offerta_unica on public.incarichi (offerta_id) where offerta_id is not null;

create index offerte_renovation_cliente_idx on public.offerte_renovation (cliente_id, data desc);
create index offerte_righe_offerta_idx on public.offerte_righe (offerta_id, posizione);
create index incarichi_cliente_idx on public.incarichi (cliente_id);
create index incarichi_cantiere_idx on public.incarichi (cantiere_id) where cantiere_id is not null;
create index clienti_renovation_partner_idx on public.clienti_renovation (partner_id) where partner_id is not null;
