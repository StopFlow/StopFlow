-- Pilot. Never infer a shared account from a name, role or device.
-- The operator registry is provisioned privately by immutable profile IDs.
set local lock_timeout = '3s';

create table private.reservation_operator_accounts (
 establishment_id uuid not null references public.reservation_establishments(id) on delete cascade,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('tablet','team')),
 -- Suspend selection during a rollback without losing the account's historical identity.
 enabled boolean not null default true,
 primary key (establishment_id,profile_id)
);
create unique index reservation_one_main_tablet on private.reservation_operator_accounts(establishment_id) where kind='tablet';

-- actor_id in the existing event remains the authenticated account.
-- The name is a snapshot, independent of later renames or changes in permissions.
create table private.reservation_event_authors (
 event_id bigint primary key references public.reservation_booking_events(id) on delete cascade,
 operator_id uuid not null,
 display_name text not null,
 channel text not null check (channel in ('tablet','personal','team'))
);
alter table private.reservation_operator_accounts enable row level security;
alter table private.reservation_event_authors enable row level security;
revoke all on private.reservation_operator_accounts, private.reservation_event_authors from public, anon, authenticated;
create index reservation_booking_events_lookup on public.reservation_booking_events(establishment_id,booking_id,id desc);

create function private.booking_staff(p_est uuid)
returns table (person uuid, label text)
language sql stable set search_path = '' as $$
 with eligible as (
  select p.id, btrim(p.prenom) as first_name, coalesce(nullif(btrim(p.nom),''),'') as last_name
  from public.reservation_memberships m
  join public.reservation_establishments e on e.id=m.establishment_id and e.active
  join public.profiles p on p.id=m.profile_id
  where m.establishment_id=p_est and m.active and m.can_view and m.can_view_bookings and m.can_manage_bookings
    and private.pilot_account_active(p.id) and nullif(btrim(p.prenom),'') is not null
    and not exists (select from private.reservation_operator_accounts a where a.profile_id=p.id and a.establishment_id=p_est)
 ), names as (
  select id, case when count(*) over (partition by lower(first_name))>1
                 then btrim(first_name||' '||last_name) else first_name end as display_name
  from eligible
 )
 select id, display_name || case when count(*) over (partition by lower(display_name))>1
          then ' · '||(row_number() over (partition by lower(display_name) order by id))::text else '' end
 from names;
$$;
revoke all on function private.booking_staff(uuid) from public,anon,authenticated;

-- Extend the current context without changing its signature or existing flags.
create or replace function public.reservations_booking_context(p_establishment_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 manager boolean;
 kind text;
 staff jsonb := '[]'::jsonb;
begin
 if not private.reservations_can(p_establishment_id,'view') then
  raise exception 'BOOKING_ACCESS_DENIED' using errcode='42501';
 end if;
 manager := private.bookings_can(p_establishment_id,'manage');
 select a.kind into kind from private.reservation_operator_accounts a
  where a.profile_id=auth.uid() and a.establishment_id=p_establishment_id and a.enabled;
 if manager and kind='tablet' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.person,'name',s.label) order by lower(s.label),s.person),'[]'::jsonb)
   into staff from private.booking_staff(p_establishment_id) s;
 end if;
 return jsonb_build_object(
   'timezone',(select booking_timezone from public.reservation_establishments where id=p_establishment_id),
   'can_view',private.bookings_can(p_establishment_id,'view'),'can_manage',manager,
   'attribution',jsonb_build_object('mode',coalesce(kind,'personal'),'people',staff));
end $$;
revoke all on function public.reservations_booking_context(uuid) from public,anon;
grant execute on function public.reservations_booking_context(uuid) to authenticated;

-- Every write path, including an old browser tab, reaches this trigger.
-- System imports and anonymous web bookings have no signed-in staff account.
create function private.booking_event_author() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 kind text;
 enabled boolean;
 who uuid := new.actor_id;
 label_at_event text;
begin
 if who is null then return new; end if;
 select a.kind,a.enabled into kind,enabled from private.reservation_operator_accounts a
 where a.establishment_id=new.establishment_id and a.profile_id=who;
 if kind='tablet' then
  if not enabled then return new; end if;
  who := nullif(current_setting('stopflow.booking_operator',true),'')::uuid;
  if who is null or new.actor_id is distinct from auth.uid() or not private.bookings_can(new.establishment_id,'manage') then
   raise exception 'BOOKING_OPERATOR_REQUIRED' using errcode='22023';
  end if;
  select s.label into label_at_event from private.booking_staff(new.establishment_id) s where s.person=who;
  if label_at_event is null then raise exception 'BOOKING_OPERATOR_INVALID' using errcode='22023'; end if;
 elsif kind='team' then
  label_at_event := 'Équipe';
 else
  select coalesce((select s.label from private.booking_staff(new.establishment_id) s where s.person=who),
    (select nullif(btrim(p.prenom),'') from public.profiles p where p.id=who),'Compte personnel') into label_at_event;
 end if;
 insert into private.reservation_event_authors(event_id,operator_id,display_name,channel)
 values(new.id,who,label_at_event,coalesce(kind,'personal'));
 return new;
end $$;
revoke all on function private.booking_event_author() from public,anon,authenticated;
create trigger reservation_capture_author after insert on public.reservation_booking_events
 for each row execute function private.booking_event_author();

-- Keep the existing RPCs, versions, idempotency keys, shared-table confirmations,
-- capacity checks and locking. The operator is local to this one transaction.
create function private.booking_tablet_action(p_est uuid, p_operator uuid, p_action text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 result jsonb;
 saved_operator uuid;
 prior text := current_setting('stopflow.booking_operator',true);
begin
 if not private.bookings_can(p_est,'manage') or not exists (
  select from private.reservation_operator_accounts a where a.establishment_id=p_est and a.profile_id=auth.uid() and a.kind='tablet' and a.enabled
 ) then raise exception 'BOOKING_ACCESS_DENIED' using errcode='42501'; end if;
 if not exists (select from private.booking_staff(p_est) s where s.person=p_operator) then
  raise exception 'BOOKING_OPERATOR_INVALID' using errcode='22023';
 end if;
 perform set_config('stopflow.booking_operator',p_operator::text,true);
 case p_action
  when 'operation' then
   result := public.reservations_service_confirm(p_est,(p_args->>'p_request')::uuid,p_args->'p_payload');
  when 'presence' then
   result := public.reservations_service_presence(p_est,(p_args->>'p_request')::uuid,
            (p_args->>'p_id')::uuid,(p_args->>'p_version')::bigint,p_args->>'p_state');
  when 'cancel' then
   result := public.reservations_cancel_booking(p_est,(p_args->>'p_id')::uuid,(p_args->>'p_expected_version')::bigint);
  else raise exception 'BOOKING_ACTION_INVALID' using errcode='22023';
 end case;
 perform set_config('stopflow.booking_operator',coalesce(prior,''),true);
 -- Replaying the same request cannot change the declared person.
 select a.operator_id into saved_operator
 from public.reservation_booking_events e join private.reservation_event_authors a on a.event_id=e.id
 where e.establishment_id=p_est and e.booking_id=(result->>'id')::uuid
   and e.actor_id=auth.uid() and e.after_value->>'version'=result->>'version'
 order by e.id desc limit 1;
 if saved_operator is distinct from p_operator then
  raise exception 'BOOKING_OPERATOR_CONFLICT' using errcode='40001';
 end if;
 return result;
end $$;

create function public.reservations_tablet_action(p_est uuid,p_operator uuid,p_action text,p_args jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.booking_tablet_action(p_est,p_operator,p_action,p_args);
$$;
revoke all on function public.reservations_tablet_action(uuid,uuid,text,jsonb),private.booking_tablet_action(uuid,uuid,text,jsonb)
 from public,anon;
grant execute on function public.reservations_tablet_action(uuid,uuid,text,jsonb),private.booking_tablet_action(uuid,uuid,text,jsonb)
 to authenticated;

-- Whitelist fields for the UI. No snapshots of guest details or note text leave this RPC.
create function private.booking_visible_state(v jsonb)
returns jsonb language sql immutable strict set search_path='' as $$
 select jsonb_build_object(
   'covers', v->'covers', 'status', v->'status', 'presence_state',v->'presence_state',
   'starts_at',v->'starts_at','ends_at',v->'ends_at','departure_explicit',v->'departure_explicit',
   'room_id',v->'room_id','table_id',v->'table_id','member_table_ids',v->'member_table_ids',
   'invoice_payment',v->'invoice_payment','restomax_client_ready',v->'restomax_client_ready');
$$;
revoke all on function private.booking_visible_state(jsonb) from public,anon,authenticated;

create function private.booking_history(p_est uuid,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not private.bookings_can(p_est,'view') or not exists (
    select from public.reservation_bookings b where b.establishment_id=p_est and b.id=p_id
 ) then raise exception 'BOOKING_ACCESS_DENIED' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'created',e.action='INSERT','at',e.occurred_at,
   'author',case when origin.channel is null then coalesce(a.display_name,
     case c.kind when 'tablet' then 'Tablette principale' when 'team' then 'Équipe'
     else nullif(btrim(p.prenom),'') end) end,
   'via',coalesce(origin.channel,a.channel,c.kind,case when e.actor_id is not null then 'personal' else 'unknown' end),
   'declared',origin.channel is null and coalesce(a.channel='tablet',false),
   'before',private.booking_visible_state(e.before_value),
   'after',private.booking_visible_state(e.after_value),
   'note_changed',e.action='UPDATE' and coalesce(e.before_value->>'note','')<>coalesce(e.after_value->>'note',''),
   'contact_changed',e.action='UPDATE' and exists (
    select from unnest(array['contact_name','contact_email','contact_phone','client_id']) k
      where coalesce(e.before_value->>k,'')<>coalesce(e.after_value->>k,''))
 ) order by e.id desc),'[]'::jsonb) into result
 from public.reservation_booking_events e
 -- Imports may have run through a signed-in account. Keep the known source for
 -- the creation only. A later update belongs to its own authenticated operator.
 cross join lateral (select case
   when e.action='INSERT' and e.booking_id::text like '5a434846-0001-8000-8000-%' then 'zenchef'
   when e.action='INSERT' and e.after_value->>'source'='web' then 'web'
  end as channel) origin
 left join private.reservation_event_authors a on a.event_id=e.id
 left join private.reservation_operator_accounts c on c.establishment_id=e.establishment_id and c.profile_id=e.actor_id
 left join public.profiles p on p.id=e.actor_id
 where e.establishment_id=p_est and e.booking_id=p_id;
 return result;
end $$;
create function public.reservations_service_history(p_est uuid,p_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select private.booking_history(p_est,p_id);
$$;
revoke all on function public.reservations_service_history(uuid,uuid),private.booking_history(uuid,uuid) from public,anon;
grant execute on function public.reservations_service_history(uuid,uuid),private.booking_history(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
