-- Pilote · occupation sans fiche client. La date et le service restent immuables.
-- La publication de la migration se fait dans une seule transaction.
create table private.reservation_service_blocks (
  establishment_id uuid not null,
  day date not null,
  period text not null check(period in ('midi','soir')),
  room_id uuid not null,
  table_id uuid not null,
  revision bigint not null check(revision>0),
  blocked boolean not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (establishment_id,day,period,table_id),
  foreign key (establishment_id,room_id,table_id)
    references public.reservation_tables(establishment_id,room_id,id) on delete cascade
);
create index reservation_service_blocks_table on private.reservation_service_blocks(establishment_id,room_id,table_id);
alter table private.reservation_service_blocks enable row level security;
revoke all on private.reservation_service_blocks from public,anon,authenticated;

-- Même limite que le carnet de L’Union. Aucun programmateur ni écriture de fin de service.
create function private.service_block_period(p_day date,p_period text,p_now timestamptz)
returns boolean language sql stable set search_path='' as $fn$
 select p_day=(p_now at time zone 'Europe/Brussels')::date and
 (p_period='soir' or (p_period='midi' and private.service_period(p_now at time zone 'Europe/Brussels')='midi'))
$fn$;
revoke all on function private.service_block_period(date,text,timestamptz) from public,anon,authenticated;

create function private.service_blocked(p_est uuid,p_day date,p_period text,p_ids uuid[])
returns boolean language sql stable set search_path='' as $fn$
 select private.service_block_period(p_day,p_period,statement_timestamp()) and exists (
   select from private.reservation_service_blocks s
    where s.establishment_id=p_est and s.day=p_day and s.period=p_period and s.blocked and s.table_id=any(p_ids))
$fn$;
revoke all on function private.service_blocked(uuid,date,text,uuid[]) from public,anon,authenticated;

-- Dernier contrôle, y compris pour un placement manuel, un groupe ou une autre origine.
create function private.reject_blocked_allocation() returns trigger
language plpgsql security definer set search_path='' as $fn$
begin
 perform pg_advisory_xact_lock(hashtextextended('service-est:'||new.establishment_id::text,0));
 if private.service_blocked(new.establishment_id,new.service_day,new.service,array[new.table_id]) then
   raise exception 'SERVICE_TABLE_BLOCKED' using errcode='23P01';
 end if;
 return new;
end $fn$;
revoke all on function private.reject_blocked_allocation() from public,anon,authenticated;
create trigger reservation_require_free_table before insert or update on public.reservation_booking_allocations
for each row execute function private.reject_blocked_allocation();

-- Le reçu conserve le compte connecté et, pour la tablette, le collaborateur déclaré.
create function private.service_table_block(
 p_est uuid,p_request uuid,p_day date,p_period text,p_room uuid,p_table uuid,
 p_blocked boolean,p_revision bigint,p_operator uuid,p_check boolean
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 v_actor uuid:=auth.uid();
 v_kind text;
 v_operator uuid;
 v_prior private.reservation_service_requests;
 v_row private.reservation_service_blocks;
 v_payload jsonb;
 v_result jsonb;
begin
 if v_actor is null or private.bookings_can(p_est,'manage') is not true then
  raise exception 'ACCESS_DENIED' using errcode='42501';
 end if;
 if p_request is null or p_day is null or p_period is null or p_period not in ('midi','soir') or
    p_blocked is null or p_table is null or p_room is null or p_revision is null or p_revision<0 or p_check is null then
  raise exception 'SERVICE_BLOCK_INVALID' using errcode='22023';
 end if;
 v_payload:=jsonb_build_object('day',p_day,'period',p_period,'room_id',p_room,'table_id',p_table,
           'blocked',p_blocked,'revision',p_revision,'operator',p_operator);
 perform pg_advisory_xact_lock(hashtextextended('service-est:'||p_est::text,0));
 perform pg_advisory_xact_lock(hashtextextended('service-request:'||p_request::text,0));
 select * into v_prior from private.reservation_service_requests where request_id=p_request;
 if found then
   if v_prior.establishment_id<>p_est or v_prior.actor is distinct from v_actor or v_prior.kind<>'table-block'
       or v_prior.payload is distinct from v_payload then
     raise exception 'REQUEST_IDENTITY_CONFLICT' using errcode='40001';
   end if;
   return v_prior.result;
 end if;
 if p_check then return null; end if;
 select a.kind into v_kind from private.reservation_operator_accounts a
   where a.establishment_id=p_est and a.profile_id=v_actor and a.enabled;
 if v_kind='tablet' then
   if p_operator is null then raise exception 'BOOKING_OPERATOR_REQUIRED' using errcode='22023'; end if;
   select s.person into v_operator from private.booking_staff(p_est) s where s.person=p_operator;
   if v_operator is null then raise exception 'BOOKING_OPERATOR_INVALID' using errcode='22023'; end if;
 elsif p_operator is not null then
   raise exception 'BOOKING_OPERATOR_INVALID' using errcode='22023';
 end if;
 perform 1 from public.reservation_tables t
 join public.reservation_rooms r on r.id=t.room_id and r.establishment_id=t.establishment_id
 join public.reservation_establishments e on e.id=t.establishment_id
 where t.id=p_table and t.establishment_id=p_est and t.room_id=p_room and t.active and r.active and e.active
   and e.booking_timezone='Europe/Brussels'
   and not exists(select from private.reservation_hidden_plans h where h.room_id=r.id)
 for share of t,r;
 if not found then raise exception 'PLAN_NOT_CURRENT' using errcode='22023'; end if;
 select * into v_row from private.reservation_service_blocks
   where establishment_id=p_est and day=p_day and period=p_period and table_id=p_table for update;
 if coalesce(v_row.revision,0)<>p_revision or coalesce(v_row.blocked,false)=p_blocked then
   raise exception 'SERVICE_BLOCK_CHANGED' using errcode='40001';
 end if;
 if not private.service_block_period(p_day,p_period,clock_timestamp()) then
   raise exception 'SERVICE_BLOCK_TODAY_ONLY' using errcode='23514';
 end if;
 if p_blocked then
   if private.service_closed(p_est,(p_day+case when p_period='midi' then time '12:00' else time '19:00' end) at time zone 'Europe/Brussels') then
     raise exception 'SERVICE_CLOSED' using errcode='23514';
   end if;
   if exists(select from public.reservation_booking_allocations a
     where a.establishment_id=p_est and a.service_day=p_day and a.service=p_period and a.table_id=p_table)
     or exists(select from public.reservation_bookings b where b.establishment_id=p_est and b.status='confirmed'
       and b.presence_state<>'departed' and p_table=any(coalesce(b.member_table_ids,array[b.table_id]))
       and (b.starts_at at time zone 'Europe/Brussels')::date=p_day
       and private.service_period(b.starts_at at time zone 'Europe/Brussels')=p_period) then
     raise exception 'TABLE_ALREADY_ASSIGNED' using errcode='23P01';
   end if;
 end if;
 insert into private.reservation_service_blocks(establishment_id,day,period,table_id,room_id,revision,blocked)
 values (p_est,p_day,p_period,p_table,p_room,p_revision+1,p_blocked)
 on conflict (establishment_id,day,period,table_id) do update
 set revision=excluded.revision,blocked=excluded.blocked,room_id=excluded.room_id,updated_at=clock_timestamp()
 returning * into v_row;
 v_result:=to_jsonb(v_row);
 insert into private.reservation_service_requests(request_id,establishment_id,actor,kind,payload,result,created_at)
 values(p_request,p_est,v_actor,'table-block',v_payload,v_result,clock_timestamp());
 return v_result;
end $fn$;
create function public.reservations_service_block(
 p_est uuid,p_request uuid,p_day date,p_period text,p_room uuid,p_table uuid,
 p_blocked boolean,p_revision bigint,p_operator uuid default null,p_check boolean default false
) returns jsonb language sql security invoker set search_path='' as $fn$
 select private.service_table_block(p_est,p_request,p_day,p_period,p_room,p_table,p_blocked,p_revision,p_operator,p_check)
$fn$;
revoke all on function private.service_table_block(uuid,uuid,date,text,uuid,uuid,boolean,bigint,uuid,boolean) from public,anon,authenticated;
revoke all on function public.reservations_service_block(uuid,uuid,date,text,uuid,uuid,boolean,bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function private.service_table_block(uuid,uuid,date,text,uuid,uuid,boolean,bigint,uuid,boolean) to authenticated;
grant execute on function public.reservations_service_block(uuid,uuid,date,text,uuid,uuid,boolean,bigint,uuid,boolean) to authenticated;

-- Conserver les contrats, privilèges et contrôles historiques.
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
 'block_services',coalesce((select jsonb_agg(k order by k) from unnest(array['midi','soir']) k
   where private.service_block_period(p_day,k,statement_timestamp())),'[]'::jsonb),
 'table_blocks',coalesce((select jsonb_agg(jsonb_build_object('period',b.period,'table_id',b.table_id,
   'room_id',b.room_id,'revision',b.revision,'blocked',b.blocked) order by b.period,b.table_id)
   from private.reservation_service_blocks b where b.establishment_id=p_est and b.day=p_day
   and private.service_block_period(p_day,b.period,statement_timestamp())),'[]'::jsonb),
 'position_day',p_day,'service_positions',coalesce((select jsonb_agg(jsonb_build_object(
 'room_id',s.room_id,'layout_id',s.layout_id,'layout_version',s.layout_version,'period',s.period,'revision',s.revision,'positions',s.positions))
 from private.reservation_service_positions s where s.establishment_id=p_est and s.day=p_day),'[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION private.reservation_choices(p_est uuid, p_start timestamp without time zone, p_end timestamp without time zone, p_covers integer, p_exclude uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE lo timestamptz;hi timestamptz;zone text;
BEGIN
 SELECT booking_timezone INTO zone FROM public.reservation_establishments WHERE id=p_est;
 lo:=private.booking_instant(p_start,zone);hi:=CASE WHEN p_end IS NULL THEN NULL ELSE private.booking_instant(p_end,zone) END;
 IF (hi IS NOT NULL AND hi<=lo) OR p_covers IS NULL OR p_covers NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'SLOT_INVALID' USING ERRCODE='22023';END IF;
 RETURN coalesce((WITH choices AS (
  SELECT t.id,'table'::text kind,t.room_id,t.label name,ARRAY[t.id] ids,t.capacity::bigint seats FROM public.reservation_tables t WHERE t.establishment_id=p_est AND t.active
  UNION ALL
  SELECT g.id,'group',g.room_id,g.name,g.table_ids,(SELECT sum(t.capacity) FROM public.reservation_tables t WHERE t.id=ANY(g.table_ids)) FROM public.reservation_table_groups g WHERE g.establishment_id=p_est AND g.active
 ) SELECT jsonb_agg(to_jsonb(c) ORDER BY cardinality(c.ids),c.seats,c.name,c.id) FROM choices c JOIN public.reservation_rooms r ON r.id=c.room_id AND r.establishment_id=p_est AND r.active
 WHERE NOT EXISTS(SELECT FROM private.reservation_hidden_plans hp WHERE hp.room_id=c.room_id) AND NOT private.service_blocked(p_est,p_start::date,private.service_period(p_start),c.ids)
 AND c.seats>=p_covers AND (SELECT count(*) FROM public.reservation_tables t WHERE t.id=ANY(c.ids) AND t.establishment_id=p_est AND t.room_id=c.room_id AND t.active)=cardinality(c.ids)
 AND NOT EXISTS(SELECT FROM public.reservation_bookings b WHERE b.establishment_id=p_est AND b.id IS DISTINCT FROM p_exclude AND b.status='confirmed' AND b.presence_state<>'departed' AND coalesce(b.member_table_ids,ARRAY[b.table_id])&&c.ids AND (b.starts_at AT TIME ZONE zone)::date=(lo AT TIME ZONE zone)::date AND private.service_period(b.starts_at AT TIME ZONE zone)=private.service_period(lo AT TIME ZONE zone))),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.reservations_service_available(p_est uuid, p_start timestamp without time zone, p_end timestamp without time zone, p_covers integer, p_exclude uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;b public.reservation_bookings;zone text;
BEGIN
 IF NOT private.bookings_can(p_est,'view') THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 IF p_exclude IS NOT NULL AND NOT EXISTS(SELECT FROM public.reservation_bookings WHERE id=p_exclude AND establishment_id=p_est) THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 SELECT booking_timezone INTO zone FROM public.reservation_establishments WHERE id=p_est;
 result:=private.reservation_choices(p_est,p_start,p_end,p_covers,p_exclude);
 IF p_exclude IS NOT NULL THEN
  SELECT * INTO b FROM public.reservation_bookings WHERE id=p_exclude AND establishment_id=p_est AND status='confirmed' AND presence_state<>'departed';
  IF FOUND AND NOT private.service_blocked(p_est,p_start::date,private.service_period(p_start),coalesce(b.member_table_ids,ARRAY[b.table_id]))
   AND (SELECT sum(capacity) FROM public.reservation_tables WHERE id=ANY(coalesce(b.member_table_ids,ARRAY[b.table_id])) AND active)>=p_covers AND NOT EXISTS(SELECT FROM public.reservation_booking_allocations a WHERE a.table_id=ANY(coalesce(b.member_table_ids,ARRAY[b.table_id])) AND a.booking_id<>p_exclude AND a.service_day=p_start::date AND a.service=private.service_period(p_start)) THEN
   result:=result||jsonb_build_array(jsonb_build_object('id',b.id,'kind','booking','room_id',b.room_id,'name','Attribution actuelle','ids',coalesce(b.member_table_ids,ARRAY[b.table_id]),'seats',(SELECT sum(capacity) FROM public.reservation_tables WHERE id=ANY(coalesce(b.member_table_ids,ARRAY[b.table_id])))));
  END IF;
 END IF;RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.reservations_service_preview(p_est uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE ids uuid[]; evidence jsonb;old public.reservation_bookings; zone text; lo timestamptz;hi timestamptz;
BEGIN
 IF NOT private.bookings_can(p_est,'manage') THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 SELECT coalesce(array_agg(x::uuid ORDER BY x::uuid),ARRAY[]::uuid[]) INTO ids FROM jsonb_array_elements_text(p_payload->'ids') x;
 IF cardinality(ids) NOT BETWEEN 1 AND 20 OR cardinality(ids)<>(SELECT count(DISTINCT x) FROM unnest(ids) x) OR (SELECT count(*) FROM public.reservation_tables WHERE id=ANY(ids) AND establishment_id=p_est AND room_id=(p_payload->>'room')::uuid AND active)<>cardinality(ids) THEN RAISE EXCEPTION 'PLACEMENT_INVALID' USING ERRCODE='22023';END IF;
 SELECT * INTO old FROM public.reservation_bookings WHERE id=(p_payload->>'id')::uuid;
 IF old.id IS NOT NULL AND old.establishment_id<>p_est THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 IF (p_payload->>'id')::uuid IS NULL OR (old.id IS NULL AND (p_payload->>'version') IS NOT NULL) THEN RAISE EXCEPTION 'BOOKING_VERSION_CONFLICT' USING ERRCODE='40001';END IF;
 IF NOT EXISTS(SELECT FROM public.reservation_rooms WHERE id=(p_payload->>'room')::uuid AND establishment_id=p_est AND active) OR EXISTS(SELECT FROM private.reservation_hidden_plans WHERE room_id=(p_payload->>'room')::uuid) THEN RAISE EXCEPTION 'PLAN_NOT_CURRENT' USING ERRCODE='22023';END IF;
 IF old.id IS NOT NULL AND old.version IS DISTINCT FROM (p_payload->>'version')::bigint THEN RAISE EXCEPTION 'BOOKING_VERSION_CONFLICT' USING ERRCODE='40001';END IF;
 IF old.presence_state='departed' OR old.status<>'confirmed' THEN RAISE EXCEPTION 'BOOKING_NOT_OCCUPYING' USING ERRCODE='23514';END IF;
 SELECT booking_timezone INTO zone FROM public.reservation_establishments WHERE id=p_est;
 lo:=private.booking_instant((p_payload->>'start')::timestamp,zone);hi:=CASE WHEN coalesce((p_payload->>'departure_explicit')::boolean,false) THEN private.booking_instant((p_payload->>'end')::timestamp,zone) WHEN NOT old.departure_explicit AND old.starts_at=lo THEN old.ends_at ELSE NULL END;
 IF lo IS NULL OR (p_payload->>'covers')::integer IS NULL OR (p_payload->>'covers')::integer NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'PLACEMENT_INVALID' USING ERRCODE='22023';END IF;
 IF hi IS NOT NULL AND hi<=lo THEN RAISE EXCEPTION 'SLOT_INVALID' USING ERRCODE='22023';END IF;
 IF private.service_blocked(p_est,(lo AT TIME ZONE zone)::date,private.service_period(lo AT TIME ZONE zone),ids) THEN
  RAISE EXCEPTION 'SERVICE_TABLE_BLOCKED' USING ERRCODE='23P01';
 END IF;
 evidence:=private.service_evidence(p_est,(p_payload->>'id')::uuid,(p_payload->>'room')::uuid,ids,lo,hi,(p_payload->>'covers')::integer);
 IF NOT coalesce((p_payload->>'departure_explicit')::boolean,false) THEN evidence:=jsonb_set(evidence,'{reservations}',coalesce((SELECT jsonb_agg(x||jsonb_build_object('overlap',NULL)) FROM jsonb_array_elements(evidence->'reservations') x),'[]'::jsonb));END IF;
 RETURN evidence||jsonb_build_object('token',md5(evidence::text));
END $function$;

CREATE OR REPLACE FUNCTION public.reservations_service_presence(p_est uuid, p_request uuid, p_id uuid, p_version bigint, p_state text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r private.reservation_service_requests;b public.reservation_bookings;payload jsonb:=jsonb_build_object('id',p_id,'version',p_version,'state',p_state);
BEGIN
 IF NOT private.bookings_can(p_est,'manage') THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 IF p_request IS NULL OR p_id IS NULL OR p_state NOT IN ('arrived','departed','expected') OR p_state IS NULL THEN RAISE EXCEPTION 'PRESENCE_INVALID' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('service-est:'||p_est::text,0));PERFORM pg_advisory_xact_lock(hashtextextended('service-request:'||p_request::text,0));
 SELECT * INTO r FROM private.reservation_service_requests WHERE request_id=p_request;
 IF FOUND THEN IF r.establishment_id<>p_est OR r.actor IS DISTINCT FROM auth.uid() OR r.kind<>'presence' OR r.payload IS DISTINCT FROM payload THEN RAISE EXCEPTION 'REQUEST_IDENTITY_CONFLICT' USING ERRCODE='40001';END IF;RETURN r.result;END IF;
 SELECT * INTO b FROM public.reservation_bookings WHERE id=p_id AND establishment_id=p_est FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'ACCESS_DENIED' USING ERRCODE='42501';END IF;
 IF b.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'BOOKING_VERSION_CONFLICT' USING ERRCODE='40001';END IF;
 IF p_state IN ('expected','arrived') AND (b.starts_at AT TIME ZONE 'Europe/Brussels')::date IS DISTINCT FROM
    (clock_timestamp() AT TIME ZONE 'Europe/Brussels')::date THEN
   RAISE EXCEPTION 'ARRIVAL_TODAY_ONLY' USING ERRCODE='23514';
 END IF;
 IF (p_state='expected' AND b.presence_state<>'arrived') OR b.status<>'confirmed' OR b.presence_state='departed' OR (p_state='arrived' AND b.presence_state<>'expected') THEN RAISE EXCEPTION 'PRESENCE_TRANSITION_INVALID' USING ERRCODE='23514';END IF;
 UPDATE public.reservation_bookings SET presence_state=p_state,
 arrived_at=CASE WHEN p_state='arrived' THEN clock_timestamp() WHEN p_state='expected' THEN NULL ELSE arrived_at END,
 arrived_by=CASE WHEN p_state='arrived' THEN auth.uid() WHEN p_state='expected' THEN NULL ELSE arrived_by END,
 departed_at=CASE WHEN p_state='departed' THEN clock_timestamp() ELSE departed_at END,
 departed_by=CASE WHEN p_state='departed' THEN auth.uid() ELSE departed_by END WHERE id=p_id RETURNING * INTO b;
 INSERT INTO private.reservation_service_requests VALUES(p_request,p_est,auth.uid(),'presence',payload,to_jsonb(b),clock_timestamp());RETURN to_jsonb(b);
END $function$;
