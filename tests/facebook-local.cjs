'use strict';
// Reuse the disposable Relation client fixtures. Never run on a hosted database.
const {setup}=require('./relation-client-db.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {spawnSync}=require('node:child_process');
(async()=>{
 const {db,c,actors,dispose,rpc,set}=await setup();
 try{
  const owner=await rpc('access');
  assert(owner.admin&&owner.rights.includes('connections'));
  await rpc('grant',{actor:actors[1],role:'responsable',rev:0,rights:['access','reviews','booking','complaints','reply']});
  await set(actors[1]);
  const manager=await rpc('access');
  assert(!manager.admin&&!manager.rights.includes('connections'));
  await c.query('reset role;create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);');
  const folder=__dirname+'/../supabase/migrations/';
  const files=fs.readdirSync(folder).filter(n=>n.endsWith('_stopflow_facebook_lecture.sql'));
  assert.equal(files.length,1);
  await c.query(fs.readFileSync(folder+files[0],'utf8'));
  const replies=fs.readdirSync(folder).filter(n=>n.endsWith('_stopflow_facebook_reponses.sql'));
  assert.equal(replies.length,1);
  await c.query(fs.readFileSync(folder+replies[0],'utf8'));
  const checks=fs.readdirSync(folder).filter(n=>n.endsWith('_stopflow_facebook_fils.sql'));
  assert.equal(checks.length,1);
  await c.query(fs.readFileSync(folder+checks[0],'utf8'));
  const drafts=fs.readdirSync(folder).filter(n=>n.endsWith('_stopflow_facebook_brouillons.sql'));
  assert.equal(drafts.length,1);
  await c.query(fs.readFileSync(folder+drafts[0],'utf8'));
  await c.query("create table private.pilot_ai_budget(id boolean primary key,server_token_hash bytea);insert into private.pilot_ai_budget values(true,sha256(convert_to(repeat('a',64),'UTF8')));");
  const sessions=[...actors,actors[0]].map(()=>randomUUID());
  for(let n=0;n<sessions.length;n++)await c.query('insert into auth.sessions values ($1,$2,null)',[sessions[n],actors[n]||actors[0]]);
  await c.query("insert into private.rc_fb_config (app_id,config_id,expected_name) values ('123456','654321','Bistro Démo')");
  for(const name of ['rc_fb_config','rc_fb_pending','rc_fb_links','rc_fb_replies','rc_fb_overview','rc_fb_ai_slots']){
   assert.equal((await c.query("select relrowsecurity from pg_class where oid=$1::regclass",['private.'+name])).rows[0].relrowsecurity,true);
   for(const role of ['anon','authenticated','service_role']){
    const ok=await c.query("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as allowed",[role,'private.'+name]);
    assert.equal(ok.rows[0].allowed,false);
   }
  }
  const proc=spawnSync('deno',['run','--no-config','--node-modules-dir=manual','--allow-net=127.0.0.1:'+process.env.PGPORT,
   '--allow-env','--allow-read',__dirname+'/facebook-integration.ts',db,JSON.stringify({actors,sessions,owner,manager})],{stdio:'inherit'});
  if(proc.error)throw proc.error;
  assert.equal(proc.status,0);
  for (const table of ['private.rc_fb_pending','private.rc_fb_links','private.rc_cases']){
   assert.equal((await c.query('select 1 from '+table)).rowCount,0);
  }
  console.log('PASS Facebook SQL, droits, sessions, lecture seule et déconnexion.');
 } finally{await dispose()}
})().catch(err=>{console.error(err);process.exitCode=1});
