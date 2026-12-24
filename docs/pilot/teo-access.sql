-- StopFlow preview only. Existing staff receive no new access.
create table sf_voice.teo_grants (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  journal boolean not null default false,
  conversation boolean not null default false,
  costs boolean not null default false,
  training boolean not null default false,
  revision integer not null check (revision>0),
  changed_at timestamptz not null default now(), changed_by uuid not null,
  check(journal or not (conversation or costs))
);
create table sf_voice.teo_exercises (
  ticket uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  initiated timestamptz not null default now(),
  call_id uuid unique, proof text,
  rating smallint check (rating between 1 and 5),
  feedback text not null default '' check (char_length(feedback)<=400),
  reviewed boolean not null default false,
  check ((call_id is null)=(proof is null))
);
create index teo_exercises_started on sf_voice.teo_exercises(initiated desc);
create index teo_exercises_actor on sf_voice.teo_exercises(profile_id,initiated desc);
alter table sf_voice.teo_grants enable row level security;
alter table sf_voice.teo_exercises enable row level security;
revoke all on sf_voice.teo_grants, sf_voice.teo_exercises from public, anon, authenticated;

create function private.teo_owner() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.is_admin() and exists (
 select from private.pilot_owner_config c join public.reservation_memberships m
 on c.owner_id=m.profile_id and c.establishment_id=m.establishment_id
 where c.activation_complete and c.owner_id=auth.uid() and c.establishment_id='a42003e4-355c-5106-aff1-a61653a79beb'
 and m.active and m.can_view_bookings and m.can_manage_bookings)
$$;
revoke all on function private.teo_owner() from public, anon, authenticated;
-- Previously released pilots treat 'allowed' as full access, including cost. Keep that contract owner-only.
create function private.teo_owner_journal(p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $teo$
declare
  actor uuid:=auth.uid();
  entry sf_voice.followups;
  venue constant uuid:='a42003e4-355c-5106-aff1-a61653a79beb';
  outdata jsonb;
  rev integer;
begin
  if actor is null or not private.teo_owner() or not exists (
    select from public.reservation_memberships m where m.profile_id=actor and m.active
      and m.establishment_id=venue and m.can_view_bookings and m.can_manage_bookings
  ) then raise insufficient_privilege; end if;
  if p_action='access' then return jsonb_build_object('allowed',true); end if;
  if p_action='read' and jsonb_typeof(p_data)='array' and jsonb_array_length(p_data)<=64 then
    -- A receipt is internal. Do not return the fingerprint, contact details or booking id.
    select coalesce(jsonb_object_agg(c.id::text, jsonb_strip_nulls(jsonb_build_object(
      'state',f.state,'revision',f.revision,'memo',f.memo,'changedAt',f.changed_at,
      'booking',b.status,'covers',b.covers,'start',b.starts_at,'customer',left(b.contact_name,74)
    ))),'{}'::jsonb) into outdata
    from jsonb_to_recordset(p_data) as c(id uuid,receipt text)
    left join sf_voice.followups f on f.call_id=c.id
    left join sf_voice.requests q on q.call_key=c.receipt and length(c.receipt)=64
    left join public.reservation_bookings b on b.id=q.booking_id and b.establishment_id=venue
    where c.id is not null and (f.call_id is not null or b.id is not null);
    return outdata;
  end if;
  if p_action='save' and jsonb_typeof(p_data)='object' and p_data->>'state' in ('done','todo')
    and p_data->>'revision' ~ '^[0-9]{1,9}$' and char_length(coalesce(p_data->>'memo',''))<=600 then
    rev:=(p_data->>'revision')::integer;
    if rev=0 then
      insert into sf_voice.followups(call_id,state,memo,changed_by,revision)
        values((p_data->>'id')::uuid,p_data->>'state',trim(coalesce(p_data->>'memo','')),actor,1)
        on conflict (call_id) do nothing returning * into entry;
    else
      update sf_voice.followups set state=p_data->>'state',memo=trim(coalesce(p_data->>'memo','')),
        changed_by=actor,changed_at=clock_timestamp(),revision=revision+1
        where call_id=(p_data->>'id')::uuid and revision=rev returning * into entry;
    end if;
    if entry.call_id is null then return '{"conflict":true}'::jsonb; end if;
    return jsonb_build_object('state',entry.state,'memo',entry.memo,'revision',entry.revision,'changedAt',entry.changed_at);
  end if;
  raise invalid_parameter_value;
end;
$teo$;
revoke all on function private.teo_owner_journal(text,jsonb) from public, anon, authenticated;
grant execute on function private.teo_owner_journal(text,jsonb) to authenticated;
create or replace function public.pilot_teo(p_action text,p_data jsonb default '{}'::jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select private.teo_owner_journal(p_action,p_data)
$$;
revoke all on function public.pilot_teo(text,jsonb) from public, anon, authenticated;
grant execute on function public.pilot_teo(text,jsonb) to authenticated;

create function private.teo_control(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  venue constant uuid:='a42003e4-355c-5106-aff1-a61653a79beb';
  actor uuid:=auth.uid();
  isowner boolean;
  canbook boolean;
  mayread boolean;
  maytrain boolean;
  g sf_voice.teo_grants;
  dest uuid;
  ans jsonb;
  rev integer;
  tid uuid;
begin
  if actor is null or private.pilot_account_active(actor) is not true then raise insufficient_privilege; end if;
  select m.can_view_bookings into canbook from public.reservation_memberships m
    where m.profile_id=actor and m.active and m.establishment_id=venue;
  if not found then raise insufficient_privilege; end if;
  isowner:=private.teo_owner() is true;
  select * into g from sf_voice.teo_grants where profile_id=actor;
  mayread:=isowner or (canbook is true and g.journal is true);
  maytrain:=isowner or g.training is true;
  if p_action='rights' then
    return jsonb_build_object('owner',isowner,'journal',mayread,'training',maytrain,
      'conversation',isowner or (mayread and g.conversation is true),
      'costs',isowner or (mayread and g.costs is true),'revision',coalesce(g.revision,0));
  end if;
  if p_action='team' and isowner then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'name',trim(concat(p.prenom,' ',p.nom)), 'department',p.departement,'eligible',m.can_view_bookings is true,
      'journal',a.journal is true,'conversation',a.conversation is true,'costs',a.costs is true,
      'training',a.training is true,'revision',coalesce(a.revision,0),'changedAt',a.changed_at)
      order by p.prenom,p.nom,p.id),'[]'::jsonb) into ans
      from public.profiles p join public.reservation_memberships m on m.profile_id=p.id
      left join sf_voice.teo_grants a on a.profile_id=p.id
      where p.id<>actor and m.establishment_id=venue and m.active and private.pilot_account_active(p.id);
    return jsonb_build_object('members',ans);
  end if;
  if p_action='grant' and isowner then
    dest:=(p_data->>'id')::uuid;
    if dest is null or dest=actor or private.pilot_account_active(dest) is not true then raise insufficient_privilege; end if;
    if jsonb_typeof(p_data) is distinct from 'object' or exists(select from unnest(array['journal','conversation','costs','training']) as k where jsonb_typeof(p_data->k) is distinct from 'boolean')
       or (p_data->>'revision' ~ '^[0-9]{1,9}$') is not true then raise invalid_parameter_value; end if;
    select m.can_view_bookings into canbook from public.reservation_memberships m
      where m.establishment_id=venue and m.profile_id=dest and m.active;
    if not found or (canbook is not true and (p_data->>'journal')::boolean) then raise insufficient_privilege; end if;
    rev:=(p_data->>'revision')::int;
    perform pg_advisory_xact_lock(hashtextextended('teo-access:'||dest::text,0));
    if coalesce((select revision from sf_voice.teo_grants where profile_id=dest),0)<>rev then
       return '{"conflict":true}'::jsonb;
    end if;
    insert into sf_voice.teo_grants(profile_id,journal,conversation,costs,training,revision,changed_by)
      values(dest,(p_data->>'journal')::boolean,(p_data->>'conversation')::boolean,(p_data->>'costs')::boolean,
      (p_data->>'training')::boolean,rev+1,actor)
      on conflict(profile_id) do update set journal=excluded.journal,conversation=excluded.conversation,costs=excluded.costs,
       training=excluded.training,revision=excluded.revision,changed_at=clock_timestamp(),changed_by=actor;
    return jsonb_build_object('revision',rev+1);
  end if;
  -- Only minimal operational data for delegated readers. No notes, phone numbers or credentials.
  if p_action='read' and mayread and jsonb_typeof(p_data)='array' and jsonb_array_length(p_data)<=64 then
    if isowner then return public.pilot_teo('read',p_data); end if;
    select coalesce(jsonb_object_agg(c.id::text, jsonb_strip_nulls(jsonb_build_object(
      'state',f.state,'booking',b.status,'covers',b.covers,'start',b.starts_at,'customer',left(b.contact_name,74)
    ))),'{}'::jsonb) into ans
    from jsonb_to_recordset(p_data) c(id uuid,receipt text)
    left join sf_voice.followups f on f.call_id=c.id
    left join sf_voice.requests q on q.call_key=c.receipt and length(c.receipt)=64
    left join public.reservation_bookings b on b.id=q.booking_id and b.establishment_id=venue
    where c.id is not null and (f.call_id is not null or b.id is not null);
    return ans;
  end if;
  if not maytrain then raise insufficient_privilege; end if;
  if p_action='begin' then
    -- Atomic quota, charged against attempts even if a provider times out. Never retry a paid start.
    perform pg_advisory_xact_lock(hashtextextended('teo-exercise:'||venue::text,0));
    if exists(select from sf_voice.teo_exercises where profile_id=actor and initiated>now()-interval '3 minutes')
        or (select count(*) from sf_voice.teo_exercises where initiated>=
          (date_trunc('day',now() at time zone 'Europe/Brussels') at time zone 'Europe/Brussels'))>=10 then
      return '{"limited":true}'::jsonb;
    end if;
    insert into sf_voice.teo_exercises(profile_id) values(actor) returning ticket into tid;
    return jsonb_build_object('ticket',tid);
  end if;
  if p_action='exercises' then
    select coalesce(jsonb_agg(x order by x.at desc),'[]'::jsonb) into ans from (
      select e.ticket,e.initiated as at,e.rating,e.feedback,e.reviewed,e.profile_id=actor as mine,
       trim(concat(p.prenom,' ',p.nom)) as author
       from sf_voice.teo_exercises e join public.profiles p on e.profile_id=p.id
       where (isowner or e.profile_id=actor) and e.call_id is not null
       order by e.initiated desc limit 60) x;
    return jsonb_build_object('sessions',ans);
  end if;
  tid:=(p_data->>'ticket')::uuid;
  if p_action='link' and (p_data->>'proof') ~ '^[0-9a-f]{64}$' and p_data->>'callId' is not null then
    update sf_voice.teo_exercises set call_id=(p_data->>'callId')::uuid,proof=p_data->>'proof'
    where ticket=tid and profile_id=actor and call_id is null and initiated>now()-interval '60 seconds';
  elsif p_action='result' then
    select jsonb_build_object('callId',call_id,'proof',proof) into ans from sf_voice.teo_exercises
     where ticket=tid and (isowner or profile_id=actor) and call_id is not null;
    if found then return ans; end if;
  elsif p_action='rate' and (p_data->>'rating') ~ '^[1-5]$' and jsonb_typeof(p_data->'feedback')='string' then
    update sf_voice.teo_exercises set rating=(p_data->>'rating')::int,feedback=trim(p_data->>'feedback'),reviewed=false
      where profile_id=actor and ticket=tid and call_id is not null;
  elsif p_action='review' and isowner and jsonb_typeof(p_data->'reviewed')='boolean' then
    update sf_voice.teo_exercises set reviewed=(p_data->>'reviewed')::boolean
      where ticket=tid and rating is not null;
  else raise insufficient_privilege; end if;
  if not found then raise insufficient_privilege; end if;
  return '{"ok":true}'::jsonb;
end;
$$;
revoke all on function private.teo_control(text,jsonb) from public, anon, authenticated;
grant execute on function private.teo_control(text,jsonb) to authenticated;
create function public.pilot_teo_v2(p_action text,p_data jsonb default '{}'::jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select private.teo_control(p_action,p_data)
$$;
revoke all on function public.pilot_teo_v2(text,jsonb) from public,anon,authenticated;
grant execute on function public.pilot_teo_v2(text,jsonb) to authenticated;
notify pgrst,'reload schema';
