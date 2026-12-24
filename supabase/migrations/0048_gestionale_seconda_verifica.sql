-- Ragoni Group · Gestionale, sicurezza: chi ha attivato la seconda verifica non ha nessun ruolo
-- finché non scrive il codice, per il database come per le pagine (SICUREZZA.md, lacuna C23;
-- DECISIONI.md, D-076).
--
-- Com'era. Amministratore e soci contano solo con la seconda verifica fatta: senza `aal2` nei
-- claims ruolo_attivo() risponde null e le policy non aprono nulla (0004, 0031). Collaboratori,
-- investitori e clienti la seconda verifica possono attivarla, ma per il database non cambiava
-- niente: con la sola password (`aal1`) avevano comunque il loro ruolo, e a chiedere il codice
-- era soltanto il server, prima di arrivare qui.
--
-- Com'è. In ogni richiesta il server dice al database se la persona ha un'app di autenticazione
-- attiva: il claim «seconda_verifica» al primo livello, accanto a «canale»
-- (gestionale/src/server/db/tipi.ts). Come il canale lo scrive solo il server: un token di
-- Supabase Auth non ce l'ha e la persona non può aggiungerlo. Il dato è verificato: il server lo
-- chiede a Supabase Auth con il token della persona, non lo legge dai dati dell'utente che il
-- browser porta nel cookie accanto al token, che non sono firmati
-- (gestionale/src/server/auth/supabase.ts).
--
-- La regola di ruolo_attivo(), dalla più forte:
-- 1. con `aal2`: il ruolo del profilo, per tutti. Il codice è stato scritto in questa sessione.
-- 2. senza `aal2`, amministratore e soci: nessun ruolo, come prima.
-- 3. senza `aal2`, gli altri: il ruolo solo se il server dice «assente», cioè che la persona non
--    ha un'app attiva. Con «attiva», con qualunque altra parola o senza il claim: nessun ruolo.
--    Si chiude per difetto: se il server non lo dice, la persona non vede niente invece di
--    vedere troppo.
--
-- Il resto viene da qui: e_interno(), e_collaboratore(), e_investitore(), e_cliente(),
-- mio_contatto() e le funzioni che le usano si basano su ruolo_attivo(). e_admin() chiedeva già
-- `aal2` e non cambia. Senza ruolo resta leggibile solo quello che lo era già per amministratore
-- e soci prima del codice: il proprio profilo, che serve al server per sapere dove mandare la
-- persona, e gli immobili e i progetti pubblicati sul sito.
--
-- L'ordine con il server. Questa migrazione si applica insieme alla versione del gestionale che
-- scrive il claim. Con il server di prima e la funzione nuova, collaboratori, investitori e
-- clienti non vedono niente finché il server non è aggiornato (si chiude, non si apre); con il
-- server nuovo e la funzione di prima tutto funziona come prima di questa migrazione.
--
-- Non cambia nessuna tabella e non tocca nessun dato: solo la funzione. I permessi di chi la può
-- eseguire restano quelli della 0004.

-- Uguale alla 0031, più la regola per chi ha attivato la seconda verifica.
create or replace function public.ruolo_attivo() returns text
  language sql stable security definer set search_path = ''
  as $$
    select case
      when coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2' then p.ruolo
      when p.ruolo in ('amministratore', 'socio') then null
      when coalesce((select auth.jwt()) ->> 'seconda_verifica', '') = 'assente' then p.ruolo
      else null
    end
    from public.profili p
    where p.id = (select auth.uid()) and p.attivo and (select public.canale_valido())
  $$;
