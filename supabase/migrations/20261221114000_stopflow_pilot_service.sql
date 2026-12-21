-- Pilot: invoker privileges retain checklist RLS, including active-account policies.
-- Each template and each run is saved with its items in one transaction.
create function public.pilot_checklist_service(p_action text, p_payload jsonb)
returns uuid language plpgsql security invoker set search_path = ''
as $service$
declare
  actor uuid := auth.uid();
  dep text := p_payload->>'department';
  tid uuid := (p_payload->>'id')::uuid;
  rid uuid;
  t public.checklist_templates;
  r public.checklist_runs;
  title text := btrim(p_payload->>'name');
  tasks jsonb := p_payload->'tasks';
begin
  if actor is null or dep is null or dep not in ('cuisine','salle','nettoyage') or tid is null
     or not coalesce(private.has_permission(case when p_action='save' then 'checklists.templates.manage' else 'checklists.run' end,dep),false)
     then raise exception 'CHECKLIST_ACCESS' using errcode='42501'; end if;
  if p_action='finish' then
    select * into r from public.checklist_runs where id=tid and department=dep and performed_by=actor for update;
    if not found then raise exception 'CHECKLIST_ACCESS' using errcode='42501'; end if;
    if r.status='validee' then return r.id; end if;
    if r.status<>'en_cours' or not exists(select from public.checklist_run_items where run_id=r.id)
       or exists(select from public.checklist_run_items where run_id=r.id and required and checked is not true)
       then raise exception 'CHECKLIST_INCOMPLETE' using errcode='23514'; end if;
    update public.checklist_runs set status='validee',completed_at=now(),updated_at=now() where id=r.id returning id into strict rid;
    return rid;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sf.checklist:'||tid::text,0));
  select * into t from public.checklist_templates where id=tid and active and department=dep;
  if p_action='save' then
    if coalesce(length(title),0) not between 1 and 100 or jsonb_typeof(tasks) is distinct from 'array'
       or jsonb_array_length(tasks) not between 1 and 250
       or exists(select from jsonb_array_elements(tasks) j where jsonb_typeof(j)<>'string' or length(btrim(j#>>'{}')) not between 1 and 500)
       then raise exception 'CHECKLIST_FIELDS' using errcode='22023';end if;
    if t.id is null and (p_payload->>'version')::int=0 then
      insert into public.checklist_templates(id,name,department,checklist_type,version,created_by)
       values(tid,title,dep,'controle',1,actor);
    else
      if t.id is null or t.version is distinct from (p_payload->>'version')::int then
        raise exception 'CHECKLIST_CHANGED' using errcode='40001'; end if;
      -- Keep the underlying items referenced by earlier and in-progress runs.
      if exists(select from public.checklist_template_items where template_id=tid and active
         and (input_type<>'checkbox' or not required or coalesce(section_label,'')<>'' or coalesce(help_text,'')<>''))
         then raise exception 'CHECKLIST_ADVANCED' using errcode='23514';end if;
      update public.checklist_templates set name=title,version=version+1,updated_at=now()
       where id=tid and version=t.version returning * into t;
      if not found then raise exception 'CHECKLIST_CHANGED' using errcode='40001';end if;
      update public.checklist_template_items set active=false where template_id=tid and active;
    end if;
    insert into public.checklist_template_items(template_id,item_order,label,required,input_type)
      select tid,ord::int,btrim(v),true,'checkbox' from jsonb_array_elements_text(tasks) with ordinality as a(v,ord);
    return tid;
  elsif p_action='start' and t.id is not null then
    select id into rid from public.checklist_runs where template_id=tid and performed_by=actor
      and department=dep and status='en_cours' order by started_at desc limit 1;
    if found then return rid;end if;
    if t.version is distinct from (p_payload->>'version')::int then raise exception 'CHECKLIST_CHANGED' using errcode='40001'; end if;
    insert into public.checklist_runs(template_id,template_name,template_version,department,performed_by,performed_by_name)
      values(t.id,t.name,t.version,t.department,actor,coalesce((select concat_ws(' ',prenom,nom) from public.profiles where id=actor),'Équipe')) returning id into rid;
    insert into public.checklist_run_items(run_id,template_item_id,item_order,section_label,label,required,input_type)
      select rid,id,item_order,section_label,label,required,input_type from public.checklist_template_items
      where template_id=tid and active order by item_order,id;
    if not found then raise exception 'CHECKLIST_EMPTY' using errcode='23514';end if;
    return rid;
  end if;
  raise exception 'CHECKLIST_NOT_FOUND' using errcode='22023';
end
$service$;
revoke all on function public.pilot_checklist_service(text,jsonb) from public, anon;
grant execute on function public.pilot_checklist_service(text,jsonb) to authenticated;

-- Keep the existing RPCs, signatures, privileges, audit, revision and retry checks.
-- Abort rather than edit functions changed by another release.
do $upgrade$
declare
  control text := pg_get_functiondef('public.pilot_receipt_controls(text,uuid,jsonb)'::regprocedure);
  docs text := pg_get_functiondef('public.pilot_documents(text,uuid,jsonb)'::regprocedure);
begin
  if md5(control)<>'2a89c6dffd738cd72de7a0dfddf5f8e5' or md5(docs)<>'268ee7c8ca88e5917802d08c9fb98974' then
    raise exception 'PILOT_RECEIPT_SOURCE_CHANGED';
  end if;
  control:=replace(control,$old$v_data=p_payload->'control';$old$,$new$v_data=p_payload->'control';
 IF v_data->>'workflow_version'='salle1' AND
  (dep<>'salle' OR v_doc.departments IS DISTINCT FROM ARRAY['salle']::text[]) THEN
  RAISE EXCEPTION 'SALLE_SCOPE' USING ERRCODE='42501';
 END IF;$new$);
  control:=replace(control,$old$'physical_reviewed',private.pilot_receipt_review_valid(item)$old$,
    $new$'article_received',CASE WHEN v_data->>'workflow_version'='salle1' THEN left(coalesce(item->>'article_received',''),8) ELSE '' END,'physical_reviewed',private.pilot_receipt_review_valid(item)$new$);
  control:=replace(control,$old$IF v_data->>'workflow_version'='guided1' AND EXISTS$old$,$new$IF v_data->>'workflow_version'='salle1' THEN
  IF dep<>'salle' OR v_doc.departments IS DISTINCT FROM ARRAY['salle']::text[]
     OR EXISTS(SELECT FROM jsonb_array_elements(v_data->'lines') l WHERE l->>'department' IS DISTINCT FROM 'salle') THEN
    RAISE EXCEPTION 'SALLE_SCOPE' USING ERRCODE='42501';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(v_data->'lines') WHERE value->>'type'='product' LOOP
    IF coalesce(item->>'article_received','') NOT IN ('yes','no') OR coalesce(item->>'packaging_intact','')<>''
       OR coalesce(item->>'temperature','')<>'' OR item->>'temperature_relevant'='true'
       OR (item->>'article_received'='no' AND NOT private.pilot_receipt_missing(item))
       OR (item->>'article_received'='yes' AND
         (coalesce(item->>'incident_kind','')<>'' OR item->>'quantity_diff'='true' OR coalesce(item->>'conformity','')<>''
          OR item->>'quantity_confirmed_same' IS DISTINCT FROM 'true'
          OR coalesce(item->>'received_quantity','') !~ '^[0-9]{1,7}([.,][0-9]{1,3})?$'
          OR coalesce(item->>'received_quantity','') ~ '^0+([.,]0+)?$')) THEN
      RAISE EXCEPTION 'ARTICLE_RECEIVED_REQUIRED' USING ERRCODE='23514';
    END IF;
  END LOOP;
 END IF;
 IF v_data->>'workflow_version' IN ('guided1','salle1') AND EXISTS$new$);
  control:=replace(control,$old$OR coalesce(item->>'conformity','') NOT IN ('yes','no') OR (item->>'temperature_relevant'$old$,
    $new$OR (coalesce(v_data->>'workflow_version','')<>'salle1' AND coalesce(item->>'conformity','') NOT IN ('yes','no')) OR (item->>'temperature_relevant'$new$);
  control:=replace(control,$old$IF NOT private.pilot_receipt_missing(item) AND coalesce(item->>'packaging_intact'$old$,
   $new$IF coalesce(v_data->>'workflow_version','')<>'salle1' AND NOT private.pilot_receipt_missing(item) AND coalesce(item->>'packaging_intact'$new$);
  docs:=replace(docs,$old$'progress_summary',(SELECT$old$,$new$'not_received',coalesce((SELECT jsonb_agg(l->>'description') FROM jsonb_array_elements(coalesce(d.receipt_draft->'lines',d.reading->'lines','[]')) l WHERE private.pilot_receipt_missing(l)),'[]'::jsonb),'progress_summary',(SELECT$new$);
  execute control;
  execute docs;
end
$upgrade$;
notify pgrst,'reload schema';
