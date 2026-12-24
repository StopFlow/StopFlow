// Standalone offline fixture. Requires @electric-sql/pglite in a disposable test directory.
import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
const venue='a42003e4-355c-5106-aff1-a61653a79beb',ids=Array.from({length:6},()=>crypto.randomUUID())
const [owner,staff,chef,other,viewer,admin2]=ids
const sql=f=>fs.readFileSync(new URL('../docs/pilot/'+f+'.sql',import.meta.url),'utf8')
await db.exec(`
create role anon;create role authenticated;create schema auth;create schema private;create schema sf_voice;
grant usage on schema private to authenticated;
create table public.profiles(id uuid primary key,prenom text,nom text,role text,actif bool,departement text);
create table private.pilot_owner_config(owner_id uuid,establishment_id uuid,activation_complete bool);
create table public.reservation_memberships(profile_id uuid,establishment_id uuid,active bool,can_view_bookings bool,can_manage_bookings bool);
create table public.reservation_bookings(id uuid,establishment_id uuid,status text,covers int,starts_at timestamptz,contact_name text);
create table sf_voice.requests(call_key text,booking_id uuid);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.actor',true),'')::uuid $$;
create function private.pilot_account_active(p_user uuid) returns bool language sql stable security definer as $$select exists(select from public.profiles where id=p_user and actif)$$;
create function private.is_admin() returns bool language sql stable security definer as $$ select exists(select from public.profiles where id=auth.uid() and role='admin' and actif)$$;
insert into private.pilot_owner_config values ('${owner}','${venue}',true);
${ids.map((id,i)=>`insert into public.profiles values ('${id}','Essai','${i}','${[0,5].includes(i)?'admin':'employe'}',true,'salle');
insert into public.reservation_memberships values ('${id}','${i===3?crypto.randomUUID():venue}',true,${i!==2},true);`).join('\n')}
${sql('teo-journal')}
${sql('teo-access')}`)
const as=async(id,role='authenticated')=>db.exec(`reset role;set role ${role};set app.actor='${id}'`)
const rpc=async(action,data={},v='pilot_teo_v2')=>(await db.query('select public.'+v+'($1,$2::jsonb) as res',[action,JSON.stringify(data)])).rows[0].res
const deny=f=>assert.rejects(f,e=>e.code==='42501')
const basic={id:staff,revision:0,training:false,costs:false,journal:true,conversation:false}
await as(owner,'anon');await deny(rpc('rights'))
await as(other);await deny(rpc('rights'))
await as(owner);assert.ok((await rpc('rights')).owner);assert.ok((await rpc('access',{},'pilot_teo')).allowed);assert.equal((await rpc('team')).members.length,4)
await deny(rpc('grant',{...basic,id:owner}));await deny(rpc('grant',{...basic,id:chef}));await deny(rpc('grant',{...basic,id:other}))
assert.equal((await rpc('grant',basic)).revision,1);assert.ok((await rpc('grant',basic)).conflict)
await rpc('grant',{...basic,id:chef,journal:false,training:true})
const call=crypto.randomUUID()
await rpc('save',{revision:0,id:call,state:'done',memo:'confidentiel'},'pilot_teo')
await as(staff);assert.deepEqual(await rpc('rights'),{owner:false,conversation:false,costs:false,journal:true,training:false,revision:1})
const read=await rpc('read',[{id:call}]);assert.deepEqual(read[call],{state:'done'})
for(const act of ['team','begin','exercises','grant','rate','result','review','link'])await deny(rpc(act,basic))
for(const act of ['access','read','save'])await deny(rpc(act,{},'pilot_teo'))
await deny(db.query('select * from sf_voice.teo_grants'))
await as(admin2);assert.equal((await rpc('rights')).owner,false);await deny(rpc('access',{},'pilot_teo'))
await as(chef);assert.equal((await rpc('rights')).training,true);await deny(rpc('read',[]))
const {ticket}=await rpc('begin');assert.ok(ticket);assert.equal((await rpc('begin')).limited,true)
await rpc('link',{ticket,callId:crypto.randomUUID(),proof:'f'.repeat(64)})
await rpc('rate',{ticket,rating:3,feedback:'test'})
assert.equal((await rpc('exercises')).sessions[0].rating,3)
await deny(rpc('review',{ticket,reviewed:true}))
await as(owner)
assert.ok((await rpc('result',{ticket})).proof);await rpc('review',{ticket,reviewed:true});assert.ok((await rpc('exercises')).sessions[0].reviewed)
await rpc('grant',{...basic,id:viewer,training:true,conversation:true,costs:true})
await as(viewer);assert.ok((await rpc('rights')).costs);await deny(rpc('rate',{ticket,rating:2,feedback:''}));await deny(rpc('result',{ticket}))
assert.equal((await rpc('exercises')).sessions.length,0)
await db.exec(`reset role;update public.profiles set actif=false where id='${viewer}'`);await as(viewer);await deny(rpc('rights'))
await as(owner);await rpc('grant',{...basic,revision:1,journal:false})
await as(staff);await deny(rpc('read',[]))
await db.exec(`reset role; insert into sf_voice.teo_exercises(profile_id) select '${chef}' from generate_series(1,9)`)
await as(owner);assert.ok((await rpc('begin')).limited)
console.log('PASS SQL • rôles, cloisonnement, ancien pilote, retraits, notes, quotas, droits concurrents')
await db.close()
