'use strict';
// Same disposable loopback test harness and synthetic accounts as the client module.
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{randomUUID:uuid}=require('node:crypto');
const {setup}=require('./relation-client-db.cjs');
const dir=path.join(__dirname,'../supabase/migrations');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
async function exercise(){
 const db=await setup();
 const {c,set,actors:[admin,kitchen,floor,disabled]}=db;
 const rpc=async(action,p={},id=uuid())=>(await c.query('select public.pilot_feedback($1,$2,$3) r',[action,id,p])).rows[0].r;
 const team={view:'team'},mine={view:'mine'};
 try{
  await c.query(`reset role;
   create table public.pilot_ideas(id uuid primary key,author_id uuid not null references public.profiles(id),
    title text not null, description text not null,category text not null,priority text not null,created_at timestamptz not null default now());
   alter table public.pilot_ideas enable row level security;
   grant usage on schema auth to authenticated;
   grant select on public.pilot_ideas to authenticated;
   alter function private.is_admin() security definer;
   create policy pilot_ideas_own_read on public.pilot_ideas for select to authenticated using(author_id=auth.uid());
   create function private.has_permission(text,text) returns boolean language sql stable security definer as $f$
     select exists(select from public.profiles where id=auth.uid() and role in ('admin','responsable')) $f$;`);
  await c.query(read('20261207090617_pilot_feedback.sql'));
  await c.query('set role authenticated');await set(kitchen);
  const old=await rpc('create',{type:'idea',title:'Rangement',description:'Revoir le local',module:'cuisine'});
  const mig=read(fs.readdirSync(dir).find(f=>f.endsWith('_stopflow_pilot_feedback_team.sql')));
  // Upgrade a pre-existing update recorded privately.
  await c.query('reset role;begin;'+mig.slice(0,mig.indexOf('ALTER TABLE private.pilot_feedback_updates ADD COLUMN'))+'commit;');
  await c.query("insert into private.pilot_feedback_updates(request_id,feedback_id,revision,status,reply) values($1,$2,2,'Nouveau','Ancienne note réservée')",[uuid(),old.id]);
  await c.query('update public.pilot_ideas set revision=2 where id=$1',[old.id]);
  await c.query('begin;'+mig+'commit;set role authenticated;');
  await set(floor);
  const b=await rpc('create',{type:'bug',description:'Scanner à relancer',module:'salle',context:{module:'salle',screen:'receipt',action:'open-document'}});
  A.equal((await rpc('list',team)).items.length,2);
  A.equal((await rpc('list',mine)).items.length,1);
  A.equal((await rpc('list',{...team,limit:1})).has_more,true);
  A.equal((await rpc('list',{...team,type:'idea'})).items[0].reply_count,0);
  A.equal((await rpc('read',{...team,id:old.id})).updates.length,0);
  await A.rejects(rpc('create',{type:'idea',title:'Test',description:'test'}),{code:'42501'});
  await set(kitchen);
  A.equal((await rpc('read',{...mine,id:old.id})).updates[0].reply,'Ancienne note réservée');
  A.equal((await rpc('list')).items.length,1);
  const other=await rpc('read',{...team,id:b.id});
  for(const key of ['author_id','updated_by','context','revision'])A(!Object.hasOwn(other,key));
  A.equal(other.description,'Scanner à relancer');
  A.equal((await c.query('select id from public.pilot_ideas where id=$1',[b.id])).rowCount,0);
  await A.rejects(rpc('read',{id:b.id}),{code:'42501'});
  await A.rejects(rpc('read',{id:b.id,...mine}),{code:'42501'});
  const answer={id:b.id,revision:1,status:'Traité',reply:'Correction disponible test@example.invalid',audience:'team'};
  await A.rejects(rpc('status',answer),{code:'42501'});
  await set(admin);
  await A.rejects(rpc('status',{...answer,audience:'other'}),{code:'22023'});
  const id=uuid();const result=await rpc('status',answer,id);
  A.deepEqual(await rpc('status',answer,id),result);
  await A.rejects(rpc('status',{...answer,audience:'author'},id),{code:'40001'});
  await A.rejects(rpc('status',answer),{code:'40001'});
  await rpc('status',{id:b.id,revision:2,status:'Traité',reply:'Détail réservé'});
  A.equal((await rpc('read',{...team,id:b.id})).context.action,'open-document');
  await set(floor);
  A.equal((await rpc('read',{...mine,id:b.id})).updates.length,2);
  await set(kitchen);
  const fixed=await rpc('read',{...team,id:b.id});
  A.equal(fixed.status,'Traité');A.equal(fixed.updates.length,1);
  A.equal(fixed.updates[0].reply,'Correction disponible [e-mail retiré]');
  A.equal(fixed.updates[0].team_reply,true);
  const treated=await rpc('list',{...team,status:'Traité',module:'salle'});
  A.equal(treated.items.length,1);A.equal(treated.items[0].reply_count,1);
  A(!JSON.stringify(treated).includes(floor));A(!JSON.stringify(fixed).includes('réservé'));
  await set(disabled);
  for(const action of ['list','read'])await A.rejects(rpc(action,{...team,id:b.id}),{code:'42501'});
  console.log('PASS tableau partagé, comptes actifs, ancien suivi privé, réponse collective, refus, doublon et filtres');
 }finally{await db.dispose()}
}
exercise().catch(e=>{console.error(e.message,e.where);process.exitCode=1});
