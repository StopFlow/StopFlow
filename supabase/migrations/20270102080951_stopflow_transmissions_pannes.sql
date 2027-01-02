-- Carnet commun et pannes. Aucun compte modifié, aucune attribution de droit.
do $$
declare prior text;
begin
 if (select md5(prosrc) from pg_proc where oid='private.is_known_permission_key(text)'::regprocedure)
      is distinct from '21484d8a31ee74008cf72f98c4af283d'
 or (select md5(prosrc) from pg_proc where oid='private.is_valid_permission_scope(text,text)'::regprocedure)
      is distinct from '49d9ed7e7ee99f0c448d568fc32f35e5' then
   raise exception 'Vérifier la version des autorisations avant migration';
 end if;
 select pg_get_expr(conbin,conrelid) into strict prior from pg_constraint
 where conrelid='public.profile_permissions'::regclass and conname='profile_permissions_key_scope_check';
 execute format('alter table public.profile_permissions add constraint profile_permissions_journal_scope
   check ((%s) or (scope in (''cuisine'',''salle'') and permission_key=any(%L::text[])))',
   prior,array['journal.use','repairs.use','repairs.manage']);
 alter table public.profile_permissions drop constraint profile_permissions_key_scope_check;
 alter table public.profile_permissions rename constraint profile_permissions_journal_scope to profile_permissions_key_scope_check;
end
$$;

CREATE OR REPLACE FUNCTION private.is_known_permission_key(p_permission_key text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(p_permission_key in (
    'journal.use','repairs.use','repairs.manage',
    'inventory.use','history.view','checklists.run',
    'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
    'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage',
    'recipes.view','recipes.manage','recipes.costs','recipes.margin','recipes.sales','chacroque.view',
    'ideas.share','orders.manage','checklists.review','checklists.templates.manage',
    'alerts.view','banners.manage','suppliers.manage','articles.manage','settings.manage'
  ),false);
$function$;

CREATE OR REPLACE FUNCTION private.is_valid_permission_scope(p_permission_key text, p_scope text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when p_permission_key in ('journal.use','repairs.use','repairs.manage') then p_scope in ('cuisine','salle')
    when p_permission_key in ('recipes.view','recipes.manage','recipes.costs','recipes.margin','recipes.sales','chacroque.view',
    'ideas.share','banners.manage','settings.manage') then p_scope='global'
    when p_permission_key in (
      'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
      'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage'
    ) then p_scope='cuisine'
    when p_permission_key in (
      'inventory.use','history.view','checklists.run','orders.manage',
      'checklists.review','checklists.templates.manage','alerts.view',
      'suppliers.manage','articles.manage'
    ) then private.is_operational_department(p_scope)
    else false
  end;
$function$;

create table private.sf141_entries (
 id uuid primary key,
 kind text not null check (kind in ('journal','repairs')),
 team text not null check (team in ('cuisine','salle','both')),
 day date not null check (isfinite(day)),
 shift text not null check (shift in ('day','lunch','dinner')),
 urgent boolean not null,
 body text not null check (length(body) between 1 and 2000),
 equipment text not null check (length(equipment)<=100),
 location text not null check (length(location)<=100),
 state text not null default 'open' check (state in ('open','progress','done')),
 handler text not null default '' check (length(handler)<=100),
 due date check (isfinite(due)),
 revision int not null default 1,
 author uuid not null,
 created timestamptz not null default now(),
 updated timestamptz not null default now(),
 check (case when kind='repairs' then equipment<>'' and location<>'' and shift='day'
        else equipment='' and location='' and handler='' and due is null and state<>'progress' end)
);
create index sf141_queue on private.sf141_entries(kind,state,day,team);
create table private.sf141_reads (
 entry uuid references private.sf141_entries not null,
 reader uuid not null,
 viewed timestamptz not null default now(),
 primary key(entry,reader)
);
create table private.sf141_events (
 entry uuid references private.sf141_entries not null,
 revision int not null,
 by_user uuid not null,
 happened timestamptz not null default now(),
 state text not null,
 handler text not null,
 due date,
 comment text not null check (length(comment)<=1000),
 primary key(entry,revision)
);
alter table private.sf141_entries enable row level security;
alter table private.sf141_reads enable row level security;
alter table private.sf141_events enable row level security;
-- Ces tables restent inaccessibles directement, y compris si un droit est ajouté ultérieurement.
create policy sf141_no_direct on private.sf141_entries as restrictive for all to public using(false) with check(false);
create policy sf141_no_direct on private.sf141_reads as restrictive for all to public using(false) with check(false);
create policy sf141_no_direct on private.sf141_events as restrictive for all to public using(false) with check(false);
revoke all on private.sf141_entries,private.sf141_reads,private.sf141_events from public,anon,authenticated;

-- Une signature lisible, sans identifiant de connexion ni adresse e-mail.
create function private.sf141_signature(person uuid) returns text language sql stable security invoker set search_path=''
as $$
 select coalesce((select nullif(btrim(concat_ws(' ',nullif(btrim(to_jsonb(p)->>'prenom'),''),
   nullif(left(btrim(to_jsonb(p)->>'nom'),1),'')||'.')),'') from public.profiles p where p.id=person),'Équipe')
$$;
revoke all on function private.sf141_signature(uuid) from public,anon,authenticated;

create function private.sf141_journal(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 me uuid:=auth.uid();
 today date:=(now() at time zone 'Europe/Brussels')::date;
 kind_in text:=p_data->>'kind';
 team_in text:=p_data->>'team';
 eid uuid;
 entry_row private.sf141_entries;
 teams text[]:='{}';
 managers text[]:='{}';
 repairs text[]:='{}';
 dep text;
 destination date;
 filter_in text:=p_data->>'filter';
 page_no int;
 body_in text:=btrim(p_data->>'body',E' \r\n\t');
 urgent_in boolean:=coalesce((p_data->>'urgent')::boolean,false);
 eq text:=btrim(coalesce(p_data->>'equipment',''),E' \r\n\t');
 place text:=btrim(coalesce(p_data->>'location',''),E' \r\n\t');
 shift_in text:=coalesce(p_data->>'shift','day');
 next_state text:=p_data->>'state';
 details text:=btrim(coalesce(p_data->>'comment',''),E' \r\n\t');
 next_due date;
 assigned text:=btrim(coalesce(p_data->>'handler',''),E' \r\n\t');
 answer jsonb;
begin
 if me is null or kind_in is null or kind_in not in ('journal','repairs')
 or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>24000
 then raise exception 'Accès refusé' using errcode='42501';end if;
 foreach dep in array array['cuisine','salle'] loop
   if private.has_permission(kind_in||'.use',dep) then teams:=array_append(teams,dep);end if;
   if private.has_permission('repairs.use',dep) then
     repairs:=array_append(repairs,dep);
     if private.has_permission('repairs.manage',dep) then managers:=array_append(managers,dep);end if;
   end if;
 end loop;
 if cardinality(teams)=0 then raise exception 'Accès refusé' using errcode='42501';end if;
 teams:=array_append(teams,'both');
 if cardinality(repairs)>0 then repairs:=array_append(repairs,'both');end if;
 if cardinality(managers)>0 then managers:=array_append(managers,'both');end if;
 if p_action='list' then
   filter_in:=coalesce(filter_in,'active');
   page_no:=coalesce((p_data->>'page')::int,0);
   if team_in is not null and team_in<>all(teams) then raise exception 'Accès refusé' using errcode='42501';end if;
   if filter_in not in ('active','future','closed','day','unread','progress','open')
     or page_no not between 0 and 100000 then
     raise exception 'Filtre incorrect' using errcode='22023';
   end if;
   if filter_in='day' then destination:=(p_data->>'day')::date;end if;
   -- Un seul enregistrement pour les deux services. Les pannes restent dans leur propre file.
   with selected as (
    select e.*,exists(select from private.sf141_reads r where r.entry=e.id and r.reader=me) as seen
    from private.sf141_entries e where kind=kind_in and team=any(teams)
      and (team_in is null or team=team_in)
   ), queue as (
    select * from selected where case filter_in
       when 'closed' then state='done'
       when 'day' then day=destination and state<>'done'
       when 'future' then day>today and state<>'done'
       when 'unread' then not seen and day<=today and state<>'done'
       when 'progress' then state='progress'
       when 'open' then state='open'
       else state<>'done' and day<=today end
   ), part as (
    select * from queue order by
      case when filter_in='closed' then updated end desc,
      case when filter_in='future' then day end,
      urgent desc, case when kind_in='repairs' then due end nulls last,
      day,created desc,id limit 30 offset (page_no*30)
   )
   select jsonb_build_object('today',today,'teams',teams,
     'total',(select count(*) from queue),
     'active',count(*) filter(where state<>'done' and day<=today),
     'unread',count(*) filter(where state<>'done' and not seen and day<=today),
     'future',count(*) filter(where state<>'done' and day>today),
     'open',count(*) filter(where state='open'),
     'progress',count(*) filter(where state='progress'),
     'repairs',(select count(*) from private.sf141_entries e where e.kind='repairs' and e.state<>'done' and e.team=any(repairs)),
     'rows',coalesce((select jsonb_agg((to_jsonb(t)-'author')||jsonb_build_object(
        'signature',private.sf141_signature(t.author),'manage',t.kind='repairs' and t.team=any(managers),
        'reads',case when kind_in='journal' then (select coalesce(jsonb_agg(private.sf141_signature(r.reader) order by r.viewed),'[]')
        from private.sf141_reads r where r.entry=t.id and r.reader<>t.author) end,
        'last',(select jsonb_build_object('signature',private.sf141_signature(v.by_user),'comment',v.comment)
          from private.sf141_events v where v.entry=t.id order by v.revision desc limit 1)
      )) from part t),'[]')
    ) into answer from selected;
   return answer;
 end if;
 eid:=(p_data->>'id')::uuid;
 if eid is null then raise exception 'Référence absente' using errcode='22023';end if;
 if p_action='create' then
   if team_in is null or team_in<>all(teams) then raise exception 'Accès refusé' using errcode='42501';end if;
   destination:=case when kind_in='journal' then (p_data->>'day')::date else today end;
   if destination is null or destination<today or destination>date '9999-12-31' or body_in is null or body_in=''
      or length(body_in)>2000 or (kind_in='repairs' and (eq='' or place=''))
   then raise exception 'Vérifiez la date et les champs' using errcode='22023';end if;
   insert into private.sf141_entries(id,kind,team,day,shift,urgent,body,equipment,location,author)
    values(eid,kind_in,team_in,destination,shift_in,urgent_in,body_in,eq,place,me)
    on conflict(id) do nothing;
   if not found and not exists(select from private.sf141_entries e
       where e.id=eid and e.author=me and e.team=team_in and e.kind=kind_in and e.day=destination
        and e.urgent=urgent_in and e.shift=shift_in and e.body=body_in and e.equipment=eq and e.location=place) then
     raise exception 'Référence déjà utilisée' using errcode='40001';
   end if;
   if kind_in='journal' then
     insert into private.sf141_reads(entry,reader) values(eid,me) on conflict do nothing;
   end if;
   return jsonb_build_object('id',eid,'today',today);
 end if;
 select * into entry_row from private.sf141_entries e where e.id=eid and e.kind=kind_in and e.team=any(teams)
 for update;
 if not found then raise exception 'Accès refusé' using errcode='42501';end if;
 if p_action='read' and kind_in='journal' then
   insert into private.sf141_reads(entry,reader) values(eid,me) on conflict do nothing;
 elsif p_action='history' and kind_in='repairs' then
   select coalesce(jsonb_agg(jsonb_build_object('signature',private.sf141_signature(v.by_user),
     'state',v.state,'at',v.happened,'handler',v.handler,'due',v.due,'comment',v.comment) order by v.revision desc),'[]')
     into answer from private.sf141_events v where v.entry=eid;
   return jsonb_build_object('events',answer);
 elsif p_action='change' then
   if kind_in='repairs' and entry_row.team<>all(managers) then
     raise exception 'Gestion des pannes requise' using errcode='42501';
   end if;
   if entry_row.revision is distinct from (p_data->>'revision')::int then
     raise exception 'Cette fiche a changé' using errcode='40001';
   end if;
   if next_state is null or not (
      (entry_row.state='done' and next_state='open')
      or (entry_row.state<>'done' and next_state='done')
      or (entry_row.state<>'done' and kind_in='repairs' and next_state='progress')
   ) then raise exception 'Transition incorrecte' using errcode='22023';end if;
   if kind_in='repairs' then
     if details='' then raise exception 'Précisez le suivi' using errcode='22023';end if;
     if next_state<>'done' then
       next_due:=nullif(p_data->>'due','')::date;
       if next_due<entry_row.day or next_due>date '9999-12-31' then raise exception 'Échéance incorrecte' using errcode='22023';end if;
     end if;
   else
     assigned:='';details:='';
   end if;
   update private.sf141_entries set state=next_state,handler=assigned,due=next_due,updated=now(),revision=revision+1
     where id=eid returning * into entry_row;
   insert into private.sf141_events(entry,revision,by_user,state,handler,due,comment)
     values(eid,entry_row.revision,me,next_state,assigned,next_due,details);
 else raise exception 'Opération inconnue' using errcode='22023';end if;
 return jsonb_build_object('id',eid);
end
$$;
revoke all on function private.sf141_journal(text,jsonb) from public,anon,authenticated;
grant execute on function private.sf141_journal(text,jsonb) to authenticated;
create function public.pilot_journal(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path=''
 as $$select private.sf141_journal(p_action,p_data)$$;
revoke all on function public.pilot_journal(text,jsonb) from public,anon,authenticated;
grant execute on function public.pilot_journal(text,jsonb) to authenticated;
