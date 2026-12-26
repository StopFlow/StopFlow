-- L'Union pilot. Independent case register. No writes to existing business tables.
-- Only this module's RPC can write. No automatic import, billing or outbound delivery.
create table private.rc_grants(
 actor uuid primary key references public.profiles(id) on delete cascade,
 permissions text[] not null default '{}', rev int not null default 1);
create table private.rc_cases(
 id uuid primary key, seq bigint generated always as identity unique,
 kind text not null check(kind in ('booking','question','review','comment','complaint','praise')),
 channel text not null check(channel in ('direct','google','facebook','messenger','whatsapp','instagram','tripadvisor','outlook')),
 customer text not null check(length(customer) between 1 and 100),
 subject text not null check(length(subject) between 1 and 140),
 theme text not null check(theme in ('welcome','staff','wait','food','heat','portion','value','clean','service','order','booking','other')),
 priority boolean not null default false, sensitive boolean not null default false,
 rating int check(rating between 1 and 5), opinion text check(opinion in ('positive','mixed','negative')),
 responsible uuid references public.profiles(id) on delete set null,
 status text not null default 'open' check(status in ('open','waiting','closed')),
 due timestamptz, created_at timestamptz not null default now(), changed_at timestamptz not null default now(),
 last_in timestamptz not null default now(), first_reply timestamptz, closed_at timestamptz,
 rev int not null default 1, draft text not null default '' check(length(draft)<=4000),
 stage text not null default 'none' check(stage in ('none','draft','review','approved')),
 approved_by uuid, approved_at timestamptz,
 client_id uuid references public.reservation_clients(id) on delete set null,
 request jsonb, created_by uuid not null);
create index rc_cases_recent on private.rc_cases(changed_at desc);
create index rc_cases_assignee on private.rc_cases(responsible,status);
create index rc_cases_client on private.rc_cases(client_id) where client_id is not null;
create table private.rc_entries(
 id bigint generated always as identity primary key, dossier uuid not null references private.rc_cases(id),
 actor uuid not null, kind text not null check(kind in ('in','out','note','praise','gift')),
 body text not null check(length(body) between 1 and 4000), amount int check(amount between 1 and 100000),
 created_at timestamptz not null default now());
create index rc_entries_idx on private.rc_entries(dossier,id);
create table private.rc_tasks(
 id uuid primary key default gen_random_uuid(), dossier uuid not null references private.rc_cases(id),
 title text not null check(length(title) between 1 and 240), responsible uuid not null references public.profiles(id),
 due timestamptz not null, done_at timestamptz, result text check(length(result) between 1 and 600));
create index rc_tasks_case on private.rc_tasks(dossier,due);
create index rc_tasks_actor on private.rc_tasks(responsible,due) where done_at is null;
create table private.rc_seen(
 actor uuid not null references public.profiles(id) on delete cascade,
 dossier uuid not null references private.rc_cases(id), seen_at timestamptz not null, primary key(actor,dossier));
create index rc_seen_case on private.rc_seen(dossier);
create table private.rc_log(
 id bigint generated always as identity primary key, at timestamptz not null default now(),
 actor uuid not null, action text not null, dossier uuid, target uuid, rev int);
create index rc_log_case on private.rc_log(dossier,id desc);
create table private.rc_config(
 singleton boolean primary key default true check(singleton), rev int not null default 1,
 instructions text not null check(length(instructions) between 1 and 4000),
 cap_cents int not null default 500 check(cap_cents between 0 and 500),
 warn int not null default 75 check(warn between 1 and 100));
insert into private.rc_config(instructions) values
 ('Vouvoyer le client et rester naturel. Reconnaître le désagrément. Ne promettre ni place, ni geste commercial. Ne jamais citer un collègue ou une note interne en public. Signer L’équipe de L’Union.');
do $init$
declare t text;
begin
 foreach t in array array['rc_grants','rc_cases','rc_entries','rc_tasks','rc_seen','rc_log','rc_config'] loop
  execute format('alter table private.%I enable row level security',t);
  execute format('revoke all on private.%I from public, anon, authenticated, service_role',t);
 end loop;
end $init$;

create function private.rc_cap(p_role text) returns text[]
language sql immutable set search_path='' as $$
 select case p_role
 when 'admin' then array['access','booking','reply','complaints','reviews','publish','gift','stats','cost','instructions','connections']
 when 'responsable' then array['access','booking','reply','complaints','reviews','gift']
 when 'employe' then array['access','booking','reply']
 else '{}'::text[] end
$$;
revoke all on function private.rc_cap(text) from public,anon,authenticated;

create function private.rc_rights(p_id uuid) returns text[]
language sql stable set search_path='' as $$
 select coalesce((select case when p.role='admin' then private.rc_cap(p.role)
   when 'access'=any(g.permissions) then array(select k from unnest(private.rc_cap(p.role)) k where k=any(g.permissions) order by k)
   else '{}'::text[] end
 from public.profiles p left join private.rc_grants g on g.actor=p.id
 where p.id=p_id and private.pilot_account_active(p.id)), '{}'::text[])
$$;
revoke all on function private.rc_rights(uuid) from public,anon,authenticated;
create function private.rc_visible(p private.rc_cases, rights text[], manager boolean) returns boolean
language sql immutable set search_path='' as $$
 select 'access'=any(rights) and
 case when p.sensitive or p.kind='complaint' then manager and 'complaints'=any(rights) and (p.kind<>'booking' or 'booking'=any(rights))
 when p.kind='booking' then 'booking'=any(rights)
 when p.kind in ('comment','review','praise') then manager and 'reviews'=any(rights)
 else 'reply'=any(rights) and (manager or p.channel not in ('google','facebook','tripadvisor')) end
$$;
revoke all on function private.rc_visible(private.rc_cases,text[],boolean) from public,anon,authenticated;
create function private.rc_home() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); r text[]:=private.rc_rights(u);
begin
 if not ('access'=any(r)) then return jsonb_build_object('access',false); end if;
 return (select jsonb_build_object('access',true,'pending',count(*) filter(where status='open'),
 'urgent',count(*) filter(where priority and status<>'closed')) from private.rc_cases c
 where private.rc_visible(c,r,private.is_responsible_or_admin()));
end $$;
revoke all on function private.rc_home() from public,anon;
grant execute on function private.rc_home() to authenticated;
create view public.pilot_relation_home with (security_invoker=true) as select private.rc_home() as summary;
revoke all on public.pilot_relation_home from public,anon,authenticated;
grant select on public.pilot_relation_home to authenticated;

create function private.rc_run(p_action text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $rc$
declare
 u uuid:=auth.uid(); rights text[]:=private.rc_rights(u);
 admin boolean:=private.is_admin(); manager boolean:=private.is_responsible_or_admin();
 target uuid; rr text[]; level text; idc uuid; c private.rc_cases; summary jsonb;
 rows_out jsonb; team jsonb; who uuid; client public.reservation_clients;
 public_reply boolean; can_draft boolean; body text; j jsonb; v int;
begin
 if u is null or not ('access'=any(rights)) then raise exception 'RC_DENIED' using errcode='42501';end if;
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>26000 then raise exception 'RC_INVALID';end if;
 if p_action='access' then
  return jsonb_build_object('rights',rights,'admin',admin,'manager',manager,'actor',u);
 end if;
 if p_action='list' then
  select coalesce(jsonb_agg(x order by x.changed_at desc),'[]') into rows_out from (
   select c1.id,c1.seq,c1.kind,c1.channel,c1.customer,c1.subject,c1.theme,c1.priority,c1.sensitive,
   c1.rating,c1.opinion,c1.status,c1.due,c1.created_at,c1.changed_at,c1.first_reply,c1.closed_at,c1.last_in,c1.rev,
   case when manager then c1.stage else 'none' end stage,
   manager and exists(select from private.rc_entries e where e.dossier=c1.id and e.kind='praise') as has_praise,
   c1.responsible,coalesce(s.seen_at<c1.last_in,true) unread,
   (select left(e.body,120) from private.rc_entries e where e.dossier=c1.id and e.kind in ('in','out') order by e.id desc limit 1) preview,
   (select min(t.due) from private.rc_tasks t where t.dossier=c1.id and t.done_at is null and manager) task_due
   from private.rc_cases c1 left join private.rc_seen s on s.dossier=c1.id and s.actor=u
   where private.rc_visible(c1,rights,manager)
   order by c1.changed_at desc limit 501 offset least(100000,greatest(0,(p->>'offset')::int))) x;
  if manager then
   select coalesce(jsonb_agg(jsonb_build_object('id',p1.id,'name',concat_ws(' ',p1.prenom,p1.nom)) order by p1.prenom),'[]')
   into team from public.profiles p1 where p1.role in ('responsable','admin') and 'access'=any(private.rc_rights(p1.id));
  end if;
  return jsonb_build_object('cases',rows_out,'team',coalesce(team,'[]'::jsonb));
 end if;
 if p_action in ('team','grant','settings','config','journal') then
  if not admin then raise exception 'RC_DENIED' using errcode='42501';end if;
  if p_action='team' then
   return (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',concat_ws(' ',a.prenom,a.nom),
   'role',a.role,'cap',private.rc_cap(a.role),'rights',private.rc_rights(a.id),'rev',coalesce(g.rev,0))
   order by a.prenom,a.nom),'[]') from public.profiles a left join private.rc_grants g on a.id=g.actor
   where private.pilot_account_active(a.id) and a.role in ('admin','responsable','employe'));
  elsif p_action='grant' then
   target:=(p->>'actor')::uuid;
   select role into level from public.profiles a where a.id=target and private.pilot_account_active(a.id) for update;
   if level is null or level not in ('responsable','employe') or level is distinct from p->>'role' or jsonb_typeof(p->'rights') is distinct from 'array' then raise exception 'RC_DENIED' using errcode='42501';end if;
   rr:=array(select distinct jsonb_array_elements_text(p->'rights'));
   if not rr<@private.rc_cap(level) or (cardinality(rr)>0 and not 'access'=any(rr))
     or (level='employe' and 'reply'=any(rr) and not 'booking'=any(rr)) then raise exception 'RC_DENIED' using errcode='42501';end if;
   if coalesce((select rev from private.rc_grants where actor=target),0) is distinct from (p->>'rev')::int then raise exception 'RC_CONFLICT';end if;
   insert into private.rc_grants(actor,permissions) values(target,rr)
    on conflict(actor) do update set permissions=excluded.permissions,rev=private.rc_grants.rev+1 returning rev into v;
   insert into private.rc_log(actor,action,target,rev) values(u,'grant',target,v);
  elsif p_action='config' then
   update private.rc_config set rev=rev+1,instructions=btrim(p->>'instructions'),cap_cents=(p->>'cap_cents')::int,warn=(p->>'warn')::int
    where singleton and rev=(p->>'rev')::int returning rev into v;
   if not found then raise exception 'RC_CONFLICT';end if;
   insert into private.rc_log(actor,action,rev) values(u,'config',v);
  elsif p_action='settings' then return (select to_jsonb(cfg)-'singleton' from private.rc_config cfg where singleton);
  else return (select coalesce(jsonb_agg(x order by x.id desc),'[]') from (
   select l.id,l.at,l.action,l.rev,l.target,c1.seq,concat_ws(' ',a.prenom,a.nom) as author,
   concat_ws(' ',t.prenom,t.nom) as affected from private.rc_log l
   left join public.profiles a on a.id=l.actor left join public.profiles t on t.id=l.target
   left join private.rc_cases c1 on c1.id=l.dossier order by l.id desc limit 300) x);
  end if;
  return jsonb_build_object('ok',true);
 end if;
 idc:=(p->>'id')::uuid; body:=nullif(btrim(p->>'body'),'');
 if p_action='create' then
  if p->>'channel'<>'direct' and p->>'rating' is not null then raise exception 'RC_INVALID';end if;
  if not manager then raise exception 'RC_DENIED' using errcode='42501';end if;
  insert into private.rc_cases(id,kind,customer,subject,channel,theme,sensitive,priority,rating,opinion,responsible,created_by,due)
  values(idc,p->>'kind',btrim(p->>'customer'),btrim(p->>'subject'),p->>'channel',p->>'theme',
   (p->>'kind'='complaint' or coalesce((p->>'sensitive')::boolean,false) or p->>'opinion'='negative' or coalesce((p->>'rating')::int,5)<3) is true,
   coalesce((p->>'priority')::boolean,false) or coalesce(p->>'opinion'='negative',false) or coalesce((p->>'rating')::int,5)<3,
   (p->>'rating')::int,p->>'opinion',u,u,(p->>'due')::timestamptz)
  returning * into c;
  if not private.rc_visible(c,rights,manager) then raise exception 'RC_DENIED' using errcode='42501';end if;
  insert into private.rc_entries(dossier,actor,kind,body) values(idc,u,'in',body);
 else
  select * into c from private.rc_cases d where d.id=idc for update;
  if not found or not private.rc_visible(c,rights,manager) then raise exception 'RC_DENIED' using errcode='42501';end if;
  public_reply:=c.kind in ('review','comment') or c.channel in ('facebook','google','tripadvisor');
  can_draft:=case when public_reply then manager and 'reviews'=any(rights) else 'reply'=any(rights) end;
  if p_action='detail' then
   insert into private.rc_seen(actor,dossier,seen_at) values(u,idc,clock_timestamp()) on conflict(actor,dossier) do update set seen_at=excluded.seen_at;
   insert into private.rc_log(actor,action,dossier,rev) values(u,'view',idc,c.rev);
   summary:=to_jsonb(c)-array['approved_by','client_id','created_by','draft','request','stage'];
   summary:=summary||jsonb_build_object('public',public_reply,'canDraft',can_draft,'canRecord',c.approved_by=u,
    'stage',case when manager or can_draft then c.stage else 'none' end,
    'draft',case when manager or can_draft then c.draft else '' end,'request',case when 'booking'=any(rights) and (manager or c.kind='booking') then c.request end,
    'entries',(select coalesce(jsonb_agg(jsonb_build_object('kind',e.kind,'body',e.body,'at',e.created_at,'amount',e.amount,
     'author',case when manager then a.prenom end) order by e.id),'[]')
     from private.rc_entries e left join public.profiles a on a.id=e.actor
     where e.dossier=idc and (manager or e.kind in ('in','out'))),
    'tasks',(select coalesce(jsonb_agg(t order by t.due),'[]') from private.rc_tasks t where t.dossier=idc and manager));
   if manager and 'booking'=any(rights) and c.client_id is not null then
    select * into client from public.reservation_clients x where x.id=c.client_id;
    if found and private.bookings_can(client.establishment_id,'view') then
     summary:=summary||jsonb_build_object('client',jsonb_build_object('name',client.name,'email',client.email,'phone',client.phone,
      'visits',(select coalesce(jsonb_agg(z order by z.starts_at desc),'[]') from (
       select b.starts_at,b.covers,b.status,b.presence_state,t.label from public.reservation_bookings b
       left join public.reservation_tables t on t.id=b.table_id and t.establishment_id=b.establishment_id
       where b.client_id=client.id and b.establishment_id=client.establishment_id order by b.starts_at desc limit 50) z),
      'previous',(select coalesce(jsonb_agg(z order by z.created_at desc),'[]') from (
       select d.id,d.seq,d.subject,d.created_at,d.sensitive,
        (select coalesce(sum(e.amount),0) from private.rc_entries e where e.dossier=d.id and e.kind='gift') gift
       from private.rc_cases d where d.client_id=client.id and private.rc_visible(d,rights,manager)
       order by d.created_at desc limit 40) z)));
    end if;
   end if;
   return summary;
  end if;
  if c.rev is distinct from (p->>'rev')::int then raise exception 'RC_CONFLICT';end if;
  if c.status='closed' and p_action<>'reopen' then raise exception 'RC_CLOSED';end if;
  if p_action in ('draft','submit','approve','record') then
   if not can_draft then raise exception 'RC_DENIED' using errcode='42501'; end if;
   if p_action='draft' then
    c.draft:=coalesce(body,''); c.stage:=case when body is null then 'none' else 'draft' end;
    c.approved_at:=null;c.approved_by:=null;
   elsif p_action='submit' and c.draft<>'' and c.stage='draft' then
    c.stage:='review';
   elsif p_action='approve' and c.stage in ('review','draft') and body=c.draft and c.draft<>'' then
    if public_reply and not admin then raise exception 'RC_DENIED' using errcode='42501';end if;
    c.stage:='approved';c.approved_by:=u;c.approved_at:=now();
   elsif p_action='record' and c.stage='approved' and c.approved_by=u and p->>'confirmed'='true' then
    if public_reply and not admin then raise exception 'RC_DENIED' using errcode='42501';end if;
    insert into private.rc_entries(dossier,actor,kind,body) values(idc,u,'out',c.draft);
    c.draft:='';c.stage:='none';c.approved_at:=null;c.approved_by:=null;
    c.first_reply:=coalesce(c.first_reply,now());c.status:='waiting';
   else raise exception 'RC_INVALID';end if;
  elsif not manager then raise exception 'RC_DENIED' using errcode='42501';
  elsif p_action in ('in','note','gift','praise') then
   if p_action='gift' and (not 'gift'=any(rights) or (p->>'amount')::int is null) then raise exception 'RC_DENIED' using errcode='42501';end if;
   insert into private.rc_entries(dossier,actor,kind,body,amount) values(idc,u,p_action,body,case when p_action='gift' then (p->>'amount')::int end);
   if p_action='in' then c.status:='open';c.last_in:=now();
    if c.stage<>'none' then c.stage:='draft';c.approved_at:=null;c.approved_by:=null;end if;
   end if;
  elsif p_action in ('assign','task') then
   who:=(p->>'responsible')::uuid;
   if not exists(select from public.profiles a where a.id=who and a.role in ('admin','responsable') and private.rc_visible(c,private.rc_rights(who),true))
    then raise exception 'RC_ASSIGNEE';end if;
   if p_action='task' then
    insert into private.rc_tasks(dossier,title,responsible,due) values(idc,body,who,(p->>'due')::timestamptz);
   else
    c.responsible:=who;c.priority:=(p->>'priority')::boolean;c.due:=(p->>'due')::timestamptz;c.theme:=p->>'theme';
   end if;
  elsif p_action='done' then
   update private.rc_tasks set done_at=now(),result=body where dossier=idc and id=(p->>'task')::uuid and done_at is null and body is not null;
   if not found then raise exception 'RC_INVALID';end if;
  elsif p_action='flag' and 'complaints'=any(rights) then
   c.sensitive:=true;c.priority:=true;c.status:='open';c.responsible:=u;
   if c.stage<>'none' then c.stage:='draft';c.approved_at:=null;c.approved_by:=null;end if;
  elsif p_action='request' and 'booking'=any(rights) then
   j:=p->'request';
   if jsonb_typeof(j) is distinct from 'object' or coalesce((j->>'covers')::int,0) not between 1 and 300
    or coalesce(j->>'time','')!~'^(0[89]|1[0-9]|2[0-2]):(00|30)$' or coalesce(j->>'day','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or length(j::text)>2500 then raise exception 'RC_INVALID';end if;
   c.request:=jsonb_build_object('day',(j->>'day')::date,'time',j->>'time','covers',(j->>'covers')::int,
    'name',left(j->>'name',100),'phone',left(j->>'phone',40),'note',left(j->>'note',700));
  elsif p_action='match' and 'booking'=any(rights) then
   if coalesce(length(regexp_replace(p->>'phone','[^0-9]','','g')),0)<8 or char_length(coalesce(btrim(p->>'name'),''))<3 then raise exception 'RC_INVALID';end if;
   return (select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'phone',x.phone)),'[]')
     from public.reservation_clients x where private.bookings_can(x.establishment_id,'view')
     and lower(btrim(x.name))=lower(btrim(p->>'name')) and regexp_replace(x.phone,'[^0-9]','','g')=regexp_replace(p->>'phone','[^0-9]','','g'));
  elsif p_action='link' and 'booking'=any(rights) and p->>'confirmed'='true' then
   select * into client from public.reservation_clients x where x.id=(p->>'client')::uuid and private.bookings_can(x.establishment_id,'view')
    and x.name=p->>'name' and x.phone=p->>'phone' and length(regexp_replace(x.phone,'[^0-9]','','g'))>=8;
   if not found then raise exception 'RC_DENIED' using errcode='42501';end if;
   c.client_id:=client.id;
  elsif p_action='unlink' and 'booking'=any(rights) then c.client_id:=null;
  elsif p_action='wait' then c.status:='waiting';c.due:=(p->>'due')::timestamptz;
  elsif p_action='reopen' then c.status:='open';c.closed_at:=null;
  elsif p_action='close' then
   if c.stage<>'none' or exists(select from private.rc_tasks t where t.dossier=idc and t.done_at is null) then raise exception 'RC_PENDING';end if;
   c.status:='closed';c.closed_at:=now();c.priority:=false;c.due:=null;
  else raise exception 'RC_DENIED' using errcode='42501';end if;
  update private.rc_cases set status=c.status,due=c.due,priority=c.priority,sensitive=c.sensitive,
    responsible=c.responsible,theme=c.theme,rev=rev+1,changed_at=now(),last_in=c.last_in,closed_at=c.closed_at,
    first_reply=c.first_reply,request=c.request,draft=c.draft,stage=c.stage,approved_by=c.approved_by,approved_at=c.approved_at,client_id=c.client_id
    where id=idc returning rev into c.rev;
 end if;
 insert into private.rc_log(actor,action,dossier,rev) values(u,p_action,idc,c.rev);
 return jsonb_build_object('id',idc,'rev',c.rev);
end $rc$;
revoke all on function private.rc_run(text,jsonb) from public,anon;
grant execute on function private.rc_run(text,jsonb) to authenticated;
create function public.pilot_relation(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select private.rc_run(p_action,p_data)$$;
revoke all on function public.pilot_relation(text,jsonb) from public,anon;
grant execute on function public.pilot_relation(text,jsonb) to authenticated;

