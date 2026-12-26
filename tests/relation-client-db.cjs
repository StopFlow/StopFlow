'use strict';
// Disposable PostgreSQL instance only. No Supabase connection or real accounts.
if(process.env.STOPFLOW_RC_LOCAL_TEST!=='1'||!process.env.PGPORT||!process.env.PGUSER)throw Error('Local test instance not configured');
const {Client}=require('pg'),fs=require('fs'),{randomUUID:uuid}=require('node:crypto'),assert=require('node:assert/strict');
const cfg={user:process.env.PGUSER,database:'postgres',host:'127.0.0.1',port:Number(process.env.PGPORT)};
const migration=fs.readFileSync(__dirname+'/../supabase/migrations/20261226102740_stopflow_relation_client.sql','utf8');
const actors=['99999999-1111-4111-8111-111111111111',uuid(),uuid(),uuid()], [a,m,e,i]=actors;
async function setup(){
 let c=new Client(cfg); await c.connect();let db='rc_'+uuid().replaceAll('-','');for(let role of ['anon','authenticated','service_role'])await c.query('create role '+role+' nologin').catch(e=>{if(e.code!=='42710')throw e});
 await c.query('create database '+db);await c.end(); c=new Client({...cfg,database:db});await c.connect();
 await c.query(`create schema auth;
 create schema private;
 grant usage on schema private to authenticated; create function auth.uid() returns uuid language sql stable as $$ select current_setting('mock.actor')::uuid $$;
 create table public.profiles(id uuid primary key,prenom text,nom text,role text,actif bool);
 create table public.reservation_clients(id uuid primary key,establishment_id uuid,name text,phone text,email text);
 create table public.reservation_bookings(id uuid primary key,establishment_id uuid,client_id uuid,table_id uuid,starts_at timestamptz,covers int,status text,presence_state text);
 create table public.reservation_tables(id uuid,establishment_id uuid,label text);
 create function private.pilot_account_active(p_user uuid) returns bool language sql stable as $$select exists(select from public.profiles where id=p_user and actif)$$;
 create function private.is_admin() returns bool language sql stable as $$select role='admin' from public.profiles where id=auth.uid()$$;
 create function private.is_responsible_or_admin() returns bool language sql stable as $$select role in ('admin','responsable') from public.profiles where id=auth.uid()$$;
 create function private.bookings_can(uuid,text) returns bool language sql stable as $$select private.is_admin()$$;`);
 for(let j=0;j<4;j++)await c.query('insert into public.profiles values ($1,$2,$3,$4,$5)',[actors[j],['Direction','Sam','Alex','Inactif'][j],'Test',['admin','responsable','employe','admin'][j],j<3]);
 await c.query("insert into reservation_clients values(gen_random_uuid(),gen_random_uuid(),'Test Un','+32000000000',null)");
 await c.query(migration);await c.query('set role authenticated');
 const set=async u=>{await c.query("select set_config('mock.actor',$1,false)",[u])};await set(a);
 const rpc=async (action,p={})=>(await c.query('select public.pilot_relation($1,$2) r',[action,p])).rows[0].r;
 const home=async()=> (await c.query('select * from public.pilot_relation_home')).rows;
 const dispose=async()=>{
  await c.end();const control=new Client(cfg);await control.connect();
  try{await control.query('drop database '+db)}finally{await control.end()}
 };
 return {rpc,set,c,home,actors,dispose,db};
}
async function run(){
 const {rpc,set,c,home,dispose,db}=await setup();
 try{
 const refuse=async cb=>assert.rejects(cb,/RC_DENIED|RC_INVALID|RC_CONFLICT|RC_PENDING|permission denied|RC_ASSIGNEE/);
 assert.equal((await home())[0].summary.pending,0);await refuse(()=>c.query('select * from private.rc_cases'));
 const g=(actor,rev,rights,role=actor===m?'responsable':'employe')=>rpc('grant',{actor,role,rev,rights});
 await g(m,0,['access','reviews','booking','complaints','reply']);await g(e,0,['access','booking']);await refuse(()=>g(e,1,['access','complaints']));await refuse(()=>g(m,1,['access','publish']));
 let rc={id:uuid(),kind:'review',customer:'Client Test',channel:'google',subject:'Essai',theme:'wait',body:'Retour reçu',rating:null,opinion:'negative'},res={...rc,id:uuid(),kind:'booking',channel:'messenger',rating:null,opinion:null};
 await rpc('create',rc);await rpc('create',res);let x=await rpc('detail',rc);assert(x.priority&&x.sensitive);
 let next=async (action,p={})=>{let r=await rpc(action,{id:x.id,rev:x.rev,...p});x.rev=r.rev;return r};await next('note',{body:'privé'});await next('task',{body:'vérifier',responsible:m,due:new Date()});
 await refuse(()=>next('close'));await set(i);await refuse(()=>rpc('access'));await set(e);assert.equal((await rpc('list')).cases.length,1);await refuse(()=>rpc('detail',rc));await refuse(()=>rpc('team'));await refuse(()=>rpc('draft',{id:res.id,rev:1,body:'test'}));await refuse(()=>rpc('journal'));
 await set(m);await refuse(()=>next('gift',{body:'non',amount:5}));await next('draft',{body:'Merci !'});await next('submit');await refuse(()=>next('approve',{body:'Merci !'}));await refuse(()=>rpc('note',{id:x.id,rev:1,body:'test'}));
 await set(a);await refuse(()=>next('approve',{body:'autre'}));await next('approve',{body:'Merci !'});await next('in',{body:'suite'});await refuse(()=>next('record',{confirmed:true}));await next('approve',{body:'Merci !'});await next('record',{confirmed:true});await next('gift',{amount:200,body:'deux cafés'});x=await rpc('detail',rc);
 await next('done',{task:x.tasks[0].id,body:'corrigé'});let [client]=await rpc('match',{id:x.id,rev:x.rev,name:'Test Un',phone:'+32000000000'});await next('link',{...client,id:x.id,client:client.id,confirmed:true});assert((await rpc('detail',x)).client);await set(m);assert(!(await rpc('detail',x)).client);await set(a);
 await next('unlink');await next('close');await next('reopen');await next('request',{request:{covers:2,day:'2027-01-03',time:'19:30'}});await next('wait',{due:new Date()});let rev=x.rev;
 // Two operators editing the same revision. The second commit must be refused.
 const other=new Client({...cfg,database:db});await other.connect();
 try{
  await other.query('set role authenticated');
  await other.query("select set_config('mock.actor',$1,false)",[m]);
  await c.query('begin');
  await next('note',{body:'mesure'});
  const conflict=assert.rejects(other.query("select public.pilot_relation('note',$1)",[{id:x.id,rev,body:'ancienne version'}]),/RC_CONFLICT/);
  await c.query('commit');await conflict;
 }finally{await other.end()}
 await rpc('config',{...await rpc('settings'),cap_cents:400});assert.equal((await rpc('settings')).cap_cents,400);assert((await rpc('journal')).length>8);
 const q={...res,id:uuid(),kind:'question'};
 await rpc('create',q);
 await rpc('note',{id:q.id,rev:1,body:'réservé au suivi'});
 await g(e,1,['access','booking','reply']);await set(e);
 assert.equal((await rpc('detail',{id:q.id})).entries.length,1);
 await rpc('draft',{id:q.id,rev:2,body:'merci'});
 await refuse(()=>rpc('flag',{id:q.id,rev:3}));
 await set(a);await rpc('flag',{id:q.id,rev:3});
 await set(e);await refuse(()=>rpc('detail',{id:q.id}));await set(a);
 await refuse(()=>rpc('request',{id:x.id,rev:x.rev,request:{day:'2027-01-03',time:'19:15',covers:3}}));
 await refuse(()=>rpc('create',{...rc,id:uuid(),rating:5}));
 await refuse(()=>rpc('create',{...rc,id:uuid(),channel:'google',rating:1}));
 await g(e,2,[]);await set(e);assert.equal((await home())[0].summary.access,false);await refuse(()=>rpc('access'));console.log('PASS SQL:',x.rev,'versions, logs, 4 profils, contrôle des refus et des changements de droits');
 }finally{await dispose()}
}
module.exports={setup};if(require.main===module)run().catch(e=>{console.error(e);process.exit(1)});

