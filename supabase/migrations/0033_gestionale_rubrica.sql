-- Ragoni Group · Gestionale, rubrica (pagine /rubrica): due funzioni, nessuna tabella nuova.
--
-- 1. riservati_presenti(p_contatto): la scheda di una persona dice ai soci SE ci sono dati
--    riservati (codice fiscale, IBAN, documento d'identità), senza farli leggere. La tabella
--    contatti_riservati resta del solo amministratore (policy contatti_riservati_admin, 0005): da
--    questa funzione il socio riceve tre sì o no, mai il testo cifrato, le ultime cifre dell'IBAN
--    o la data dell'ultima modifica. Collaboratori, investitori e clienti non ricevono niente.
--
-- 2. contatto_eliminabile(p_contatto): vero se nessuna riga di nessuna tabella punta alla persona.
--    Un contatto creato per errore (per esempio un doppione appena scritto) si può eliminare; uno
--    con uno storico, un annuncio, un lotto, una posizione, un cantiere, una fattura, un
--    documento, un accesso o dati riservati no: si archivia, e per la privacy si anonimizza
--    (cancella_dati_contatto, 0024). Le chiavi esterne verso contatti si leggono dal catalogo, così
--    la tabella di un modulo futuro conta da sola. È security definer perché deve contare anche le
--    righe che chi chiama non vede (i dati riservati e gli inviti per un socio); restituisce solo
--    vero o falso, e solo agli interni.
--
-- Le tabelle della rubrica non cambiano: contatti, contatti_storico e collegamenti li leggono e li
-- scrivono solo gli interni (dalla 0020 gli esterni hanno contatti_cantiere(), con i soli campi
-- che servono), contatti_riservati il solo amministratore. Nessuna colonna interna da spostare.
--
-- Prove: gestionale/test/db/moduli/rubrica.test.ts.

create function public.riservati_presenti(p_contatto uuid)
  returns table (codice_fiscale boolean, iban boolean, documento boolean)
  language sql stable security definer set search_path = ''
  as $$
    select r.codice_fiscale_cifrato is not null, r.iban_cifrato is not null, r.documento_cifrato is not null
    from public.contatti_riservati r
    where r.contatto_id = p_contatto and public.e_interno()
  $$;
revoke execute on function public.riservati_presenti(uuid) from public, anon;
grant execute on function public.riservati_presenti(uuid) to authenticated;

create function public.contatto_eliminabile(p_contatto uuid) returns boolean
  language plpgsql stable security definer set search_path = ''
  as $$
    declare
      v_riferimento record;
      v_trovato boolean;
    begin
      if not coalesce(public.e_interno(), false) then
        return false;
      end if;
      -- Ogni colonna di ogni tabella con una chiave esterna verso contatti (profili, annunci,
      -- lotti, posizioni, cantieri, fatture, documenti, storico, collegamenti, riservati…).
      for v_riferimento in
        select c.conrelid::regclass as tabella, a.attname as colonna
        from pg_catalog.pg_constraint c
        join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
        where c.contype = 'f' and c.confrelid = 'public.contatti'::regclass
      loop
        execute format('select exists (select 1 from %s where %I = $1)', v_riferimento.tabella, v_riferimento.colonna)
          into v_trovato using p_contatto;
        if v_trovato then
          return false;
        end if;
      end loop;
      return true;
    end
  $$;
revoke execute on function public.contatto_eliminabile(uuid) from public, anon;
grant execute on function public.contatto_eliminabile(uuid) to authenticated;
