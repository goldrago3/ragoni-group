-- Ragoni Group · Gestionale, cantieri: i nomi delle persone di un cantiere.
--
-- I collaboratori leggono solo il proprio profilo (policy profili_lettura, migrazione 0004):
-- nel diario e nella squadra di un cantiere vedrebbero «—» al posto di chi ha scritto una voce
-- o di chi ci lavora. Questa funzione dà nome e ruolo delle persone assegnate al cantiere, e
-- di chi ha scritto nel suo diario o ha approvato un suo SAL, solo a chi lavora in quel
-- cantiere: interni e collaboratori assegnati. Niente email né altri dati del profilo; clienti
-- e investitori non ricevono niente.

create function public.persone_cantiere(p_cantiere uuid)
  returns table (utente_id uuid, nome text, ruolo text, contatto_id uuid)
  language sql stable security definer set search_path = ''
  as $$
    select p.id, p.nome, a.ruolo, p.contatto_id
    from public.cantieri_assegnazioni a
    join public.profili p on p.id = a.utente_id
    where a.cantiere_id = p_cantiere
      and (public.e_interno() or public.assegnato_cantiere(p_cantiere))
    union
    select p.id, p.nome, null::text, p.contatto_id
    from public.profili p
    where (public.e_interno() or public.assegnato_cantiere(p_cantiere))
      and not exists (
        select 1 from public.cantieri_assegnazioni a
        where a.cantiere_id = p_cantiere and a.utente_id = p.id)
      and (
        exists (select 1 from public.diario d where d.cantiere_id = p_cantiere and d.autore_id = p.id)
        or exists (select 1 from public.sal s where s.cantiere_id = p_cantiere and s.approvato_da = p.id))
  $$;

revoke execute on function public.persone_cantiere(uuid) from public, anon;
grant execute on function public.persone_cantiere(uuid) to authenticated;
