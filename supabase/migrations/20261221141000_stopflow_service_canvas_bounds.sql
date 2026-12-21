-- Let a service use the visible space outside the physical room.
-- Keep a finite margin of one room on each side, without rewriting saved coordinates.
create or replace function private.write_service_positions(p_est uuid,p_day date,p_period text,p_room uuid,p_layout uuid,p_version bigint,p_revision bigint,p_positions jsonb)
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
   if tid=any(ids) or x1 < -l.width or y1 < -l.height or not exists(
    select from public.reservation_layout_elements e join public.reservation_tables t on t.id=e.table_id and t.active
    where e.layout_id=p_layout and e.establishment_id=p_est and e.room_id=p_room and t.room_id=p_room and t.establishment_id=p_est
    and e.kind='table' and e.table_id=tid and e.x is not null and e.y is not null and x1+e.width <= 2*l.width and y1+e.height <= 2*l.height)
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
