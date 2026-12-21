-- Per-service coordinates only. These functions do not mutate bookings or the physical layout.
do $guard$
begin
 if md5(pg_get_functiondef('public.reservations_service_state(uuid,date)'::regprocedure)) <> '285f0d816e6353059f2010938b7beed2'
 then raise exception 'SERVICE_STATE_CHANGED'; end if;
end $guard$;
create table private.reservation_service_positions (
 establishment_id uuid not null, day date not null check (isfinite(day)),
 period text not null check (period in ('midi','soir')),
 room_id uuid not null, layout_id uuid not null, layout_version bigint not null,
 revision bigint not null check (revision>0), positions jsonb not null check(jsonb_typeof(positions)='array'),
 updated_by uuid not null, updated_at timestamptz not null default now(),
 primary key (establishment_id,day,period,room_id)
);
alter table private.reservation_service_positions enable row level security;
revoke all on private.reservation_service_positions from public,anon,authenticated;

-- Retain the existing access checks. Include both services in the same round trip.
CREATE OR REPLACE FUNCTION public.reservations_service_state(p_est uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT private.bookings_can(p_est,'view') THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('closures',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM public.reservation_service_closures c WHERE c.establishment_id=p_est AND p_day BETWEEN c.first_day AND c.last_day),'[]'::jsonb),
 'hidden_plans',coalesce((SELECT jsonb_agg(room_id) FROM private.reservation_hidden_plans WHERE establishment_id=p_est),'[]'::jsonb),'can_close',private.reservations_can(p_est,'rooms.manage'),
 'position_day',p_day,'service_positions',coalesce((select jsonb_agg(jsonb_build_object(
 'room_id',s.room_id,'layout_id',s.layout_id,'layout_version',s.layout_version,'period',s.period,'revision',s.revision,'positions',s.positions))
 from private.reservation_service_positions s where s.establishment_id=p_est and s.day=p_day),'[]'::jsonb));
END $function$;

create function private.write_service_positions(p_est uuid,p_day date,p_period text,p_room uuid,p_layout uuid,p_version bigint,p_revision bigint,p_positions jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $write$
declare
 actor uuid := auth.uid();
 l public.reservation_layouts;
 snapshot private.reservation_service_positions;
 pos jsonb; tid uuid; ids uuid[]:=array[]::uuid[]; x1 numeric; y1 numeric;
begin
 if actor is null or not coalesce(private.bookings_can(p_est,'view') and private.reservations_can(p_est,'layouts.manage'),false)
 then raise exception 'ACCESS_DENIED' using errcode='42501';end if;
 if p_day is null or not isfinite(p_day) or p_period is null or p_period not in ('midi','soir')
    or p_revision is null or p_revision<0 or jsonb_typeof(p_positions) is distinct from 'array'
    or octet_length(p_positions::text)>100000 or jsonb_array_length(p_positions)>500
 then raise exception 'INVALID_SERVICE_POSITIONS' using errcode='22023';end if;
 select * into l from public.reservation_layouts where id=p_layout and establishment_id=p_est and room_id=p_room and status='active' for share;
 if not found or p_version is distinct from l.version
    or not exists(select from public.reservation_rooms r where r.establishment_id=p_est and r.id=p_room and r.active)
    or exists(select from private.reservation_hidden_plans h where h.establishment_id=p_est and h.room_id=p_room)
 then raise exception 'BASE_PLAN_CHANGED' using errcode='40001'; end if;
 perform pg_advisory_xact_lock(hashtextextended('sf.positions:'||p_est::text||p_room::text||p_period||(p_day-date '2000-01-01')::text,0));
 select * into snapshot from private.reservation_service_positions
 where establishment_id=p_est and day=p_day and period=p_period and room_id=p_room for update;
 if coalesce(snapshot.revision,0)<>p_revision then
   if snapshot.layout_id=p_layout and snapshot.layout_version=p_version and snapshot.positions=p_positions
    then return jsonb_build_object('revision',snapshot.revision);end if;
   raise exception 'SERVICE_PLAN_CHANGED' using errcode='40001';
 end if;
 for pos in select value from jsonb_array_elements(p_positions) loop
   if jsonb_typeof(pos) is distinct from 'object' or jsonb_typeof(pos->'table_id') is distinct from 'string'
   or jsonb_typeof(pos->'x') is distinct from 'number' or jsonb_typeof(pos->'y') is distinct from 'number'
   or pos - 'x' - 'y' - 'table_id' <> '{}'::jsonb
   then raise exception 'INVALID_POSITION' using errcode='22023';end if;
   tid:=(pos->>'table_id')::uuid;x1:=(pos->>'x')::numeric;y1:=(pos->>'y')::numeric;
   if tid=any(ids) or x1<0 or y1<0 or not exists(
    select from public.reservation_layout_elements e join public.reservation_tables t on t.id=e.table_id and t.active
    where e.layout_id=p_layout and e.establishment_id=p_est and e.room_id=p_room and t.room_id=p_room and t.establishment_id=p_est
    and e.kind='table' and e.table_id=tid and e.x is not null and e.y is not null and x1+e.width<=l.width and y1+e.height<=l.height)
   then raise exception 'INVALID_TABLE_POSITION' using errcode='22023';end if;
   ids:=array_append(ids,tid);
 end loop;
 insert into private.reservation_service_positions(establishment_id,day,period,room_id,layout_id,layout_version,revision,positions,updated_by)
 values(p_est,p_day,p_period,p_room,p_layout,p_version,p_revision+1,p_positions,actor)
 on conflict (establishment_id,day,period,room_id) do update set
 layout_id=excluded.layout_id,layout_version=excluded.layout_version,revision=excluded.revision,
 positions=excluded.positions,updated_by=excluded.updated_by,updated_at=now();
 return jsonb_build_object('revision',p_revision+1);
end $write$;
revoke all on function private.write_service_positions(uuid,date,text,uuid,uuid,bigint,bigint,jsonb) from public,anon;
grant execute on function private.write_service_positions(uuid,date,text,uuid,uuid,bigint,bigint,jsonb) to authenticated;
create function public.reservations_service_positions_save(p_est uuid,p_day date,p_period text,p_room uuid,p_layout uuid,p_version bigint,p_revision bigint,p_positions jsonb)
returns jsonb language sql security invoker set search_path=''
as $rpc$ select private.write_service_positions(p_est,p_day,p_period,p_room,p_layout,p_version,p_revision,p_positions); $rpc$;
revoke all on function public.reservations_service_positions_save(uuid,date,text,uuid,uuid,bigint,bigint,jsonb) from public,anon;
grant execute on function public.reservations_service_positions_save(uuid,date,text,uuid,uuid,bigint,bigint,jsonb) to authenticated;
notify pgrst,'reload schema';
