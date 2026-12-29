'use strict';
// Generate a transaction limited to temporary relations and functions. No production fixtures.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const migrate=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261229153000_stopflow_booking_followup.sql'),'utf8');
const sandbox=s=>s.replace(/\b(public|private|auth)\./g,'pg_temp.').replace(/^notify pgrst,.*$/gm,'');
const fixtures=`
create temp table profiles(id uuid primary key, prenom text, nom text, actif boolean);
create temp table reservation_establishments(id uuid primary key,active boolean, booking_timezone text);
create temp table reservation_memberships(establishment_id uuid,profile_id uuid,active boolean,can_view boolean,can_view_bookings boolean,can_manage_bookings boolean,can_manage_rooms boolean,can_manage_tables boolean,can_manage_layouts boolean);
create temp table reservation_booking_events(id bigint generated always as identity primary key, establishment_id uuid,booking_id uuid,action text,before_value jsonb,after_value jsonb,actor_id uuid,occurred_at timestamptz default now());
create temp table reservation_bookings(id uuid primary key,establishment_id uuid,room_id uuid,table_id uuid,member_table_ids uuid[],client_id uuid,
 contact_name text,contact_phone text,contact_email text,starts_at timestamptz,ends_at timestamptz,covers integer,note text,departure_explicit boolean,
 placement_state text,assignment_mode text,manual_decision uuid,invoice_payment boolean,restomax_client_ready boolean,version bigint default 1,
 source text default 'staff',status text default 'confirmed',presence_state text default 'expected',arrived_at timestamptz,departed_at timestamptz,
 arrived_by uuid,departed_by uuid,created_at timestamptz default now(),updated_at timestamptz,created_by uuid,updated_by uuid);
create temp table reservation_clients(id uuid default gen_random_uuid(),establishment_id uuid,phone text,name text,email text,unique(establishment_id,phone));
create temp table reservation_rooms(id uuid,establishment_id uuid,active boolean);
create temp table reservation_hidden_plans(room_id uuid);
create temp table reservation_manual_decisions(id uuid,est uuid,booking uuid,actor uuid,placement jsonb,evidence jsonb,created_at timestamptz);
create temp table reservation_service_requests(request_id uuid primary key,establishment_id uuid,actor uuid,kind text,payload jsonb,result jsonb,created_at timestamptz);
create function pg_temp.uid() returns uuid language sql stable as $$ select nullif(current_setting('sf_test.actor',true),'')::uuid $$;
create function pg_temp.pilot_account_active(u uuid) returns boolean language sql stable as $$ select exists(select from pg_temp.profiles where id=u and actif) $$;
create function pg_temp.booking_instant(t timestamp,z text) returns timestamptz language sql as $$select t at time zone z$$;
create function pg_temp.reservation_phone(t text) returns text language sql as $$select t$$;
create function pg_temp.reservation_choices(uuid,timestamp,timestamp,int,uuid) returns jsonb language sql as $$select '[]'::jsonb$$;
create function pg_temp.service_period(timestamp) returns text language sql as $$select 'soir'::text$$;
`;
// Reading the definitions of the installed RPCs avoids maintaining a second implementation.
// Only accept the named, reviewed functions. Never apply the resulting DDL outside pg_temp.
const names=['reservations_can','bookings_can','reservation_stamp','booking_event','reservations_service_confirm','reservations_service_presence','reservations_cancel_booking'];
const triggers=`
create trigger booking_b_stamp before insert or update on pg_temp.reservation_bookings for each row execute function pg_temp.reservation_stamp();
create trigger booking_event after insert or update on pg_temp.reservation_bookings for each row execute function pg_temp.booking_event();
`;
const cases=`
create temp table ok (item text);
create function pg_temp.verify(v boolean,t text) returns void language plpgsql as $$
begin if v is not true then raise exception 'Échec %',t;end if; insert into pg_temp.ok values(t);end $$;
do $scenario$
declare est uuid:=gen_random_uuid(); other_est uuid:=gen_random_uuid(); room uuid:=gen_random_uuid();
 tab uuid:=gen_random_uuid(); gen uuid:=gen_random_uuid(); first_id uuid:=gen_random_uuid(); second_id uuid:=gen_random_uuid();
 off_id uuid:=gen_random_uuid(); read_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); bid uuid:=gen_random_uuid();
 old_bid uuid:=gen_random_uuid(); args jsonb; h jsonb; r jsonb; candidate uuid;
begin
 insert into pg_temp.reservation_establishments values(est,true,'Europe/Brussels'),(other_est,true,'Europe/Brussels');
 insert into pg_temp.reservation_rooms values(room,est,true);
 insert into pg_temp.profiles values(tab,'Partagé','',true),(gen,'Service','',true),(first_id,'Alice','Exemple',true),
  (second_id,'Béa','Démo',true),(off_id,'Inactif','',false),(read_id,'Lecture','',true),(other_id,'Ailleurs','',true);
 insert into pg_temp.reservation_memberships select case when id=other_id then other_est else est end,id,true,true,true,id<>read_id from pg_temp.profiles;
 perform set_config('sf_test.actor',tab::text,true);
 insert into pg_temp.reservation_bookings(id,establishment_id,covers) values (old_bid,est,2);
 insert into pg_temp.reservation_operator_accounts(establishment_id,profile_id,kind) values(est,tab,'tablet'),(est,gen,'team');
 -- The old event predates author capture.
 delete from pg_temp.reservation_event_authors where event_id in (select id from pg_temp.reservation_booking_events where booking_id=old_bid);
 h:=pg_temp.reservations_service_history(est,old_bid);
 perform pg_temp.verify(h->0->>'author'='Tablette principale','ancienne tablette');
 h:=pg_temp.reservations_booking_context(est)->'attribution';
 perform pg_temp.verify(h->>'mode'='tablet' and jsonb_array_length(h->'people')=2 and h#>>'{people,0,name}'='Alice','liste restreinte');
 update pg_temp.profiles set prenom='Alice' where id=second_id;
 h:=pg_temp.reservations_booking_context(est)->'attribution';
 perform pg_temp.verify(h#>>'{people,0,name}' <> h#>>'{people,1,name}','homonymes');
 update pg_temp.profiles set prenom='Béa' where id=second_id;
 args:=jsonb_build_object('p_request',gen_random_uuid(),'p_payload',jsonb_build_object(
   'id',bid,'room',room,'mode','auto','name','SecretClient','note','SecretNote','covers',4,'start','2026-12-30T19:00','phone','SecretPhone','departure_explicit',false));
 foreach candidate in array array[null::uuid,tab,gen,read_id,other_id,off_id] loop
  begin
   perform pg_temp.reservations_tablet_action(est,candidate,'operation',args);
   raise exception 'Choix interdit accepté';
  exception when sqlstate '22023' then perform pg_temp.verify(sqlerrm='BOOKING_OPERATOR_INVALID','refus de profil');end;
 end loop;
 begin
  perform pg_temp.reservations_service_confirm(est,(args->>'p_request')::uuid,args->'p_payload');
  raise exception 'Ancienne page acceptée';
 exception when sqlstate '22023' then perform pg_temp.verify(sqlerrm='BOOKING_OPERATOR_REQUIRED','prénom exigé côté serveur');end;
 perform pg_temp.verify(not exists(select from pg_temp.reservation_bookings where id=bid),'aucune création partielle');
 r:=pg_temp.reservations_tablet_action(est,first_id,'operation',args);
 perform pg_temp.verify(r->>'version'='1' and r->>'created_by'=tab::text,'acteur réel conservé');
 perform pg_temp.verify(coalesce(current_setting('stopflow.booking_operator',true),'')='','choix réinitialisé');
 perform pg_temp.verify(pg_temp.reservations_tablet_action(est,first_id,'operation',args)=r,'rejeu identique');
 begin
  perform pg_temp.reservations_tablet_action(est,second_id,'operation',args);
  raise exception 'Auteur réécrit';
 exception when sqlstate '40001' then perform pg_temp.verify(sqlerrm='BOOKING_OPERATOR_CONFLICT','rejeu avec prénom différent');end;
 update pg_temp.profiles set prenom='Changé' where id=first_id;
 h:=pg_temp.reservations_service_history(est,bid);
 perform pg_temp.verify(jsonb_array_length(h)=1 and h->0->>'author'='Alice' and (h->0->>'declared')::boolean,'nom historique figé');
 perform pg_temp.verify(h::text not like '%Secret%' and h::text not like '%'||first_id::text||'%','projection minimale');
 update pg_temp.reservation_memberships set can_manage_bookings=false where profile_id=first_id;
 begin
  perform pg_temp.reservations_tablet_action(est,first_id,'operation',args);
  raise exception 'Droits non actualisés';
 exception when sqlstate '22023' then perform pg_temp.verify(true,'retrait du droit');end;
 perform set_config('sf_test.actor',second_id::text,true);
 h:=pg_temp.reservations_booking_context(est)->'attribution';
 perform pg_temp.verify(h->>'mode'='personal' and h->'people'='[]'::jsonb,'compte sans liste');
 begin
  perform pg_temp.reservations_tablet_action(est,first_id,'operation',args);
  raise exception 'Usurpation possible';
 exception when sqlstate '42501' then perform pg_temp.verify(true,'compte personnel sans délégation');end;
 perform pg_temp.reservations_service_confirm(est,gen_random_uuid(),(args->'p_payload')||jsonb_build_object(
  'version',1,'mode','keep','covers',6,'note','Secret2','operator_id',first_id));
 h:=pg_temp.reservations_service_history(est,bid);
 perform pg_temp.verify(h#>>'{0,author}'='Béa' and h#>>'{1,author}'='Alice' and h#>>'{0,via}'='personal','auteur automatique distinct');
 perform pg_temp.verify(h#>>'{0,before,covers}'='4' and h#>>'{0,after,covers}'='6' and h#>>'{0,note_changed}'='true' and h::text not like '%Secret%','quatre à six sans copie des notes');
 perform set_config('sf_test.actor',tab::text,true);
 r:=pg_temp.reservations_tablet_action(est,second_id,'presence',jsonb_build_object('p_request',gen_random_uuid(),'p_id',bid,'p_version',2,'p_state','arrived'));
 perform pg_temp.verify(r->>'presence_state'='arrived','arrivée tablette');
 args:=jsonb_build_object('p_id',bid,'p_expected_version',3);
 r:=pg_temp.reservations_tablet_action(est,second_id,'cancel',args);
 perform pg_temp.verify(pg_temp.reservations_tablet_action(est,second_id,'cancel',args)=r,'annulation idempotente');
 h:=pg_temp.reservations_service_history(est,bid);
 perform pg_temp.verify(h#>>'{0,after,status}'='cancelled' and jsonb_array_length(h)=4 and h#>>'{3,author}'='Alice','annulation et ordre stable');
 perform set_config('sf_test.actor',other_id::text,true);
 begin
  perform pg_temp.reservations_service_history(est,bid);
  raise exception 'Accès autre établissement';
 exception when sqlstate '42501' then perform pg_temp.verify(true,'autre établissement');end;
 begin
  perform pg_temp.reservations_service_history(other_est,bid);
  raise exception 'Accès autre réservation';
 exception when sqlstate '42501' then perform pg_temp.verify(true,'autre réservation');end;
 perform set_config('sf_test.actor',read_id::text,true);
 perform pg_temp.verify(jsonb_array_length(pg_temp.reservations_service_history(est,bid))=4,'lecture seule');
 perform set_config('sf_test.actor','',true);
 insert into pg_temp.reservation_bookings(id,establishment_id,source,covers) values(gen_random_uuid(),est,'web',3) returning id into old_bid;
 perform set_config('sf_test.actor',second_id::text,true);
 perform pg_temp.verify(pg_temp.reservations_service_history(est,old_bid)#>>'{0,via}'='web','réservation web préservée');
 insert into pg_temp.reservation_bookings(id,establishment_id,covers)
 values('5a434846-0001-8000-8000-000000000001',est,2) returning id into old_bid;
 update pg_temp.reservation_bookings set covers=5 where id=old_bid;
 h:=pg_temp.reservations_service_history(est,old_bid);
 perform pg_temp.verify(h#>>'{1,via}'='zenchef' and h#>>'{1,author}' is null and h#>>'{0,author}'='Béa','import puis modification humaine');
 perform set_config('sf_test.actor',gen::text,true);
 perform pg_temp.verify(pg_temp.reservations_booking_context(est)#>>'{attribution,mode}'='team','compte collectif distinct');
 update pg_temp.reservation_operator_accounts set enabled=false where profile_id=tab;
 perform set_config('sf_test.actor',tab::text,true);
 perform pg_temp.verify(pg_temp.reservations_booking_context(est)#>>'{attribution,people}'='[]','suspension du sélecteur');
 insert into pg_temp.reservation_bookings(id,establishment_id,covers) values(gen_random_uuid(),est,2) returning id into old_bid;
 update pg_temp.reservation_operator_accounts set enabled=true where profile_id=tab;
 perform pg_temp.verify(pg_temp.reservations_service_history(est,old_bid)#>>'{0,author}'='Tablette principale','ancienne interface sans fausse attribution');
 perform pg_temp.verify(pg_temp.reservations_service_history(est,bid)#>>'{3,author}'='Alice','réactivation sans perte');
end $scenario$;
select count(*) as passed from pg_temp.ok;
rollback;
`;
function generate(folder) {
 const definitions=names.map(n=>{
  const sql=fs.readFileSync(path.join(folder,n+'.sql'),'utf8');
  assert.match(sql,new RegExp('^CREATE OR REPLACE FUNCTION (?:public|private)\\.'+n+'\\('));
  assert.equal(sql.trim().split('$function$').length,3);
  assert.equal(sql.trim().split('$function$').at(-1).replace(';',''),'');
  assert.doesNotMatch(sql,/\b(?:execute|commit|rollback|dblink|http_post)\b/i);
  return sandbox(sql.trim().replace(/;$/,'')+';');
 }).join('\n');
 const all='begin;\n'+fixtures+definitions+triggers+sandbox(migrate)+cases;
 assert.doesNotMatch(all,/\b(?:public|private|auth)\.|\bnotify\b/i);
 return all;
}
if(require.main===module)process.stdout.write(generate(process.argv[2]));
module.exports=generate;
