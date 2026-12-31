'use strict';
// Print an isolated PostgreSQL test script for an existing StopFlow development schema.
// No account, no JWT, no service data. All objects and writes are transaction-local.
// Run in a single session. Use ON_ERROR_STOP if invoking psql.
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..','supabase','migrations',f),'utf8');
const sql=read('20261231145000_stopflow_service_table_blocks.sql');
const tables=['private.reservation_service_requests','private.reservation_operator_accounts','private.reservation_hidden_plans',
 'private.reservation_service_positions','public.reservation_booking_allocations','public.reservation_bookings',
 'public.reservation_establishments','public.reservation_rooms','public.reservation_tables',
 'public.reservation_table_groups','public.reservation_service_closures'];
const copies=tables.map(t=>'create temp table '+t.split('.')[1]+' as select * from '+t+' with no data;').join('\n');
const underTest=sql.replaceAll('auth.uid()','pg_temp.fixture_actor()')
 .replace(/\b(public|private)\./g,'pg_temp.')
 .replace('create table pg_temp.reservation_service_blocks','create temp table reservation_service_blocks')
 .replace(/^(revoke|grant) .+$/gmi,'');
if(/\b(public|private|auth)\./i.test(underTest))throw Error('Non-isolated fixture');
const script=`begin;
${copies}
alter table pg_temp.reservation_tables add unique(establishment_id,room_id,id);
create temp table test_context (actor uuid,person uuid,manager boolean);
insert into pg_temp.test_context values (gen_random_uuid(),gen_random_uuid(),true);
create function pg_temp.fixture_actor() returns uuid language sql as $$ select actor from pg_temp.test_context $$;
create function pg_temp.bookings_can(uuid,text) returns boolean language sql as $$ select manager from pg_temp.test_context $$;
create function pg_temp.reservations_can(uuid,text) returns boolean language sql as $$ select false $$;
create function pg_temp.booking_staff(uuid) returns table(person uuid) language sql as $$ select person from pg_temp.test_context $$;
create function pg_temp.service_period(timestamp) returns text language sql as $$ select private.service_period($1) $$;
create function pg_temp.booking_instant(timestamp,text) returns timestamptz language sql as $$ select $1 at time zone $2 $$;
create function pg_temp.service_closed(uuid,timestamptz) returns boolean language sql as $$
 select exists(select from pg_temp.reservation_service_closures where establishment_id=$1 and active
 and ($2 at time zone 'Europe/Brussels')::date between first_day and last_day
 and service in ('tous',pg_temp.service_period($2 at time zone 'Europe/Brussels'))) $$;
${underTest}
do $test$
declare
 est uuid:=gen_random_uuid();room uuid:=gen_random_uuid();seat uuid:=gen_random_uuid();other uuid:=gen_random_uuid();
 today date:=(clock_timestamp() at time zone 'Europe/Brussels')::date;
 staff uuid:=(select person from pg_temp.test_context);req uuid:=gen_random_uuid();bk uuid:=gen_random_uuid();
 a jsonb;b jsonb;
begin
 -- Boundary checks independent of test clock. Includes daylight saving time.
 if not pg_temp.service_block_period('2026-07-04','midi','2026-07-04 14:29:59+00')
  or pg_temp.service_block_period('2026-07-04','midi','2026-07-04 14:30+00')
  or pg_temp.service_block_period('2026-12-29','soir','2026-12-29 23:00+00')
  or not pg_temp.service_block_period('2026-12-29','soir','2026-12-29 22:59:59+00')
 then raise exception 'Incorrect service boundary';end if;
 insert into pg_temp.reservation_establishments(id,booking_timezone,active) values(est,'Europe/Brussels',true);
 insert into pg_temp.reservation_rooms(establishment_id,id,active) values(est,room,true);
 insert into pg_temp.reservation_tables(establishment_id,room_id,id,active,capacity,label)
  values(est,room,seat,true,4,'5'),(est,room,other,true,4,'6');
 insert into pg_temp.reservation_table_groups(establishment_id,room_id,id,active,table_ids,name)
  values(est,room,gen_random_uuid(),true,array[seat,other],'Test');
 update pg_temp.test_context set manager=false;
 begin
  perform pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0);
  raise exception 'Managed without permission';
 exception when insufficient_privilege then null;end;
 update pg_temp.test_context set manager=true;
 begin
  perform pg_temp.reservations_service_block(est,req,today+1,'soir',room,seat,true,0);
  raise exception 'Blocked tomorrow';
 exception when check_violation then if sqlerrm<>'SERVICE_BLOCK_TODAY_ONLY' then raise;end if;end;
 begin
  perform pg_temp.reservations_service_block(est,req,today-1,'soir',room,seat,true,0);
  raise exception 'Blocked yesterday';
 exception when check_violation then if sqlerrm<>'SERVICE_BLOCK_TODAY_ONLY' then raise;end if;end;
 insert into pg_temp.reservation_service_closures(establishment_id,active,first_day,last_day,service)
  values(est,true,today,today,'soir');
 begin
  perform pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0);
  raise exception 'Blocked a closed service';
 exception when check_violation then if sqlerrm<>'SERVICE_CLOSED' then raise;end if;end;
 update pg_temp.reservation_service_closures set active=false where establishment_id=est;
 insert into pg_temp.reservation_operator_accounts(establishment_id,profile_id,kind,enabled)
  values(est,pg_temp.fixture_actor(),'tablet',true);
 begin
  perform pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0);
  raise exception 'Missing operator';
 exception when invalid_parameter_value then if sqlerrm<>'BOOKING_OPERATOR_REQUIRED' then raise;end if;end;
 begin
  perform pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0,gen_random_uuid());
  raise exception 'Invalid operator';
 exception when invalid_parameter_value then if sqlerrm<>'BOOKING_OPERATOR_INVALID' then raise;end if;end;
 if pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0,staff,true) is not null then
  raise exception 'Unexpected receipt'; end if;
 a:=pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0,staff);
 if a->>'revision' is distinct from '1' or a->>'blocked' is distinct from 'true'
  or a is distinct from pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0,staff,true)
  or a is distinct from pg_temp.reservations_service_block(est,req,today,'soir',room,seat,true,0,staff)
  or (select count(*) from pg_temp.reservation_service_requests)<>1
  or exists(select from pg_temp.reservation_bookings) then raise exception 'Incorrect receipt or extra write';end if;
 begin
  perform pg_temp.reservations_service_block(est,gen_random_uuid(),today,'soir',room,seat,true,0,staff);
  raise exception 'Accepted stale version';
 exception when serialization_failure then if sqlerrm<>'SERVICE_BLOCK_CHANGED' then raise;end if;end;
 b:=pg_temp.reservations_service_state(est,today);
 if b#>>'{table_blocks,0,table_id}' is distinct from seat::text
  or pg_temp.reservations_service_state(est,today+1)->'block_services'<>'[]'::jsonb then raise exception 'Wrong state';end if;
 b:=pg_temp.reservations_service_available(est,today+time '19:00',null,2);
 if jsonb_array_length(b)<>1 or b#>>'{0,id}' is distinct from other::text
  or jsonb_array_length(pg_temp.reservations_service_available(est,today+time '12:00',null,2))<>3
  or jsonb_array_length(pg_temp.reservations_service_available(est,today+1+time '19:00',null,2))<>3
 then raise exception 'Blocked table/group leaked or affected another period';end if;
 begin
  perform pg_temp.reservations_service_preview(est,jsonb_build_object('id',bk,'room',room,'ids',array[other,seat],
   'start',today+time '19:00','covers',2));
  raise exception 'Allowed blocked manual group';
 exception when exclusion_violation then if sqlerrm<>'SERVICE_TABLE_BLOCKED' then raise;end if;end;
 begin
  insert into pg_temp.reservation_booking_allocations(establishment_id,table_id,service_day,service)
   values(est,seat,today,'soir');
  raise exception 'Final allocation was not protected';
 exception when exclusion_violation then if sqlerrm<>'SERVICE_TABLE_BLOCKED' then raise;end if;end;
 update pg_temp.reservation_operator_accounts set enabled=false where establishment_id=est;
 a:=pg_temp.reservations_service_block(est,gen_random_uuid(),today,'soir',room,seat,false,1);
 if a->>'blocked' is distinct from 'false' or a->>'revision' is distinct from '2'
  or jsonb_array_length(pg_temp.reservations_service_available(est,today+time '19:00',null,2))<>3 then
  raise exception 'Table not released'; end if;
 insert into pg_temp.reservation_booking_allocations(establishment_id,table_id,service_day,service)
  values(est,seat,today,'soir');
 begin
  perform pg_temp.reservations_service_block(est,gen_random_uuid(),today,'soir',room,seat,true,2);
  raise exception 'Overrode existing booking';
 exception when exclusion_violation then if sqlerrm<>'TABLE_ALREADY_ASSIGNED' then raise;end if;end;
 insert into pg_temp.reservation_bookings(id,version,establishment_id,status,presence_state,starts_at)
  values(bk,1,est,'confirmed','expected',(today+time '19:00') at time zone 'Europe/Brussels');
 a:=pg_temp.reservations_service_presence(est,gen_random_uuid(),bk,1,'arrived');
 if a->>'arrived_at' is null then raise exception 'Arrival failed';end if;
 a:=pg_temp.reservations_service_presence(est,gen_random_uuid(),bk,1,'expected');
 if a->>'arrived_at' is not null or a->>'arrived_by' is not null then raise exception 'Undo failed';end if;
 a:=pg_temp.reservations_service_presence(est,gen_random_uuid(),bk,1,'arrived');
 a:=pg_temp.reservations_service_presence(est,gen_random_uuid(),bk,1,'departed');
 if a->>'departed_at' is null then raise exception 'Departure failed';end if;
end $test$;
select 'isolated service tests passed' as result;
rollback;`;
process.stdout.write(script);
