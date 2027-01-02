-- Synthèse de l'accueil. Les listes et pièces restent dans leurs modules respectifs.
-- Une seule réponse, sans noms, identifiants de documents, texte libre ni montants.
create function private.sf142_service_priorities()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
 me uuid:=auth.uid();
 today date:=(now() at time zone 'Europe/Brussels')::date;
 dep text;
 note_teams text[]:='{}';
 repair_teams text[]:='{}';
 stock_teams text[]:='{}';
 readers text[]:='{}';
 work jsonb:='{}'::jsonb;
 checks jsonb:='{}'::jsonb;
 result jsonb:=jsonb_build_object('day',today);
begin
 if me is null or private.pilot_account_active(me) is not true then
   raise exception 'Accès refusé' using errcode='42501';
 end if;

 foreach dep in array array['cuisine','salle'] loop
   if private.has_permission('journal.use',dep) then note_teams:=array_append(note_teams,dep);end if;
   if private.has_permission('repairs.use',dep) then repair_teams:=array_append(repair_teams,dep);end if;
   if private.has_permission('checklists.run',dep) then
     checks:=checks||jsonb_build_object(dep,(select count(*) from public.checklist_runs r
       where r.department=dep and r.performed_by=me and r.status='en_cours'));
   end if;
   if private.has_permission('inventory.use',dep) then
     stock_teams:=array_append(stock_teams,dep);
     if private.has_permission('orders.manage',dep) or private.has_permission('articles.manage',dep) then
       readers:=array_append(readers,dep);
     end if;
   end if;
 end loop;

 if cardinality(note_teams)>0 then
    result:=result||jsonb_build_object('notes',(select count(*) from private.sf141_entries e
       where kind='journal' and state<>'done' and day<=today and (team='both' or team=any(note_teams))
       and not exists(select from private.sf141_reads r where r.entry=e.id and r.reader=me)));
 end if;
 if cardinality(repair_teams)>0 then
    result:=result||jsonb_build_object('urgent',(select count(*) from private.sf141_entries e
       where kind='repairs' and state<>'done' and urgent and (team='both' or team=any(repair_teams))));
 end if;
 if private.has_permission('temperatures.readings.use','cuisine') then
    -- Deux minuits locaux, même lors d'un changement d'heure.
    result:=result||jsonb_build_object('temperatures',(
      select case when count(*)>0 then count(*) filter(where not exists(
        select from public.temperature_readings r where r.department='cuisine' and r.equipment_id=e.id
        and r.recorded_at>=today::timestamp at time zone 'Europe/Brussels'
        and r.recorded_at<(today+1)::timestamp at time zone 'Europe/Brussels'
      )) end from public.temperature_equipment e where e.active and e.department='cuisine'));
 end if;

 if cardinality(stock_teams)>0 then
   -- Comme la liste de réception, respecter le droit sur chaque service de la pièce
   -- et l'identité de son auteur. Un même bon mixte ne remonte qu'une seule fois.
   with eligible as (
     select (select dpt from unnest(stock_teams) dpt
       where dpt=any(d.departments) and (d.author_id=me or dpt=any(readers))
       order by array_position(stock_teams,dpt) limit 1) as first_team
     from public.pilot_trade_documents d
     where d.kind='delivery' and d.discarded_at is null and d.departments && stock_teams
       and d.receipt_state in ('awaiting_control','draft','pdf_pending')
       and d.phase<>'applied' and private.pilot_document_access(d.id)
   )
   select coalesce(jsonb_object_agg(first_team,total),'{}'::jsonb) into work
     from (select first_team,count(*) as total from eligible where first_team is not null group by first_team) counts;
 end if;
 return result||jsonb_build_object('checklists',checks,'deliveries',work);
end
$$;
revoke all on function private.sf142_service_priorities() from public,anon,authenticated;
grant execute on function private.sf142_service_priorities() to authenticated;
create function public.pilot_service_priorities() returns jsonb language sql stable security invoker
 set search_path='' as $$select private.sf142_service_priorities()$$;
revoke all on function public.pilot_service_priorities() from public,anon,authenticated;
grant execute on function public.pilot_service_priorities() to authenticated;
