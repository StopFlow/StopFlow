// Disposable PostgreSQL on loopback only. No Supabase connection or real Google request.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const postgres=require('postgres');
const {randomUUID}=require('node:crypto');
assert.equal(process.env.STOPFLOW_RC_LOCAL_TEST,'1');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGPORT,'55321');
assert.equal(process.env.PGUSER,'fixture');
const options={host:'127.0.0.1',port:55321,user:'fixture',prepare:false,max:1,onnotice:()=>{}};
const database='oauth_'+randomUUID().replaceAll('-','');
const admin=postgres({...options,database:'postgres'});
const migrations=path.join(__dirname,'..','supabase','migrations');
function migration(suffix){
  const files=fs.readdirSync(migrations).filter(f=>f.endsWith('_stopflow_google_'+suffix+'.sql'));
  assert.equal(files.length,1);
  return fs.readFileSync(path.join(migrations,files[0]),'utf8');
}
async function run(sql,other){
  const {fixture,catalogue}=await import('./google-fixture.mjs');
  const {store}=await import('../supabase/functions/_shared/rc-google-store.mjs');
  const f=fixture(), db=store(sql), parallel=store(other);
  f.d.db=()=>db;f.reviews=catalogue(55);
  await sql.unsafe(`
    create schema private;
    create schema auth;
    create table auth.users(id uuid primary key);
    create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
    create table private.managers(id uuid primary key);
    create function private.rc_rights(u uuid) returns text[] language sql stable as $$
      select case when exists(select 1 from private.managers where id=u)
      then array['connections','reviews']::text[] else '{}'::text[] end $$;
  `);
  for(const name of ['trial','connection'])await sql.unsafe(migration(name));
  const [meta]=await sql`select relrowsecurity,relpersistence from pg_class where oid='private.rc_google_connection'::regclass`;
  assert.ok(meta.relrowsecurity&&meta.relpersistence==='p');
  const [policy]=await sql`select polpermissive,pg_get_expr(polqual,polrelid) as filter
    from pg_policy where polrelid='private.rc_google_connection'::regclass`;
  assert.equal(policy.polpermissive,false);assert.equal(policy.filter,'false');
  for(const role of ['anon','authenticated','service_role']){
    const [r]=await sql`select has_table_privilege(${role}, 'private.rc_google_connection','SELECT,INSERT,UPDATE,DELETE') as allowed`;
    assert.equal(r.allowed,false);
  }
  const who={actor:f.actor,session:f.session}, stranger={actor:randomUUID(),session:randomUUID()};
  for(const x of [who,stranger]){
    await sql`insert into auth.users values (${x.actor})`;
    await sql`insert into private.managers values (${x.actor})`;
    await sql`insert into auth.sessions values (${x.session},${x.actor},null)`;
  }
  const {attempt}=await f.start('link');
  assert.equal((await f.back()).status,303);
  assert.equal((await f.act('finish',attempt)).stage,'confirm');
  assert.equal(await db.link(who),undefined);
  assert.equal((await f.act('confirm',attempt)).renewable,true);
  const original=await db.link(who);
  assert.equal(original.attempt,attempt);assert.doesNotMatch(original.sealed,/fixture-|Grand-Place/);
  assert.equal(await db.load(who),undefined);
  assert.equal(await db.link(stranger),undefined);
  assert.equal(await db.disconnect(stranger,attempt),false);
  assert.equal(await db.disconnect(who,'0'.repeat(64)),false);
  const next={actor:f.actor,session:randomUUID()};
  await sql`delete from auth.sessions where id=${f.session}`;
  assert.equal(await db.link(who),undefined);
  await sql`insert into auth.sessions values (${next.session},${f.actor},null)`;
  f.claims.session_id=next.session;
  const now=Date.now;
  try{
    Date.now=()=>now()+86400000;
    assert.equal((await f.act('status')).renewable,true);
    assert.equal(f.calls.length,3);
    f.onRenew=()=>new Promise(resolve=>setTimeout(resolve,70));
    let count=0;
    f.d.db=()=>++count%2?db:parallel;
    const pages=await Promise.all([f.act('history',attempt),f.act('history',attempt)]);
    for(const page of pages)assert.equal(page.preview?.items.length,50);
    assert.equal(f.calls.filter(c=>c.init.body?.get('grant_type')==='refresh_token').length,1);
    const rotated=await db.link(next);
    assert.notEqual(rotated.sealed,original.sealed);
    assert.equal(await db.disconnect(next,attempt,original.sealed),false);
    await sql`delete from private.managers where id=${f.actor}`;
    assert.equal(await db.link(next),undefined);
    assert.equal((await f.send({action:'status'})).status,403);
    await sql`insert into private.managers values (${f.actor})`;
    assert.equal((await f.act('unlink',attempt)).stage,'ready');
    assert.equal(await db.link(next),undefined);
    assert.equal(await db.rotate(next,attempt,async()=>original.sealed),false);
  }finally{Date.now=now}
  f.d.db=()=>db;
  const reconnect=await f.start('link');await f.back();await f.act('finish',reconnect.attempt);
  assert.equal((await f.act('confirm',reconnect.attempt)).renewable,true);
  await sql`delete from auth.users where id=${f.actor}`;
  assert.equal((await sql`select 1 from private.rc_google_connection`).length,0);
  console.log('PASS PostgreSQL: private grant, confirmation, new session, concurrent rotation, access loss, disconnect, account deletion');
}
(async()=>{
  let sql,other;
  try {
    await admin`create database ${admin(database)}`;
    sql=postgres({...options,database});other=postgres({...options,database});
    await run(sql,other);
  }finally{
    await Promise.all([sql?.end(),other?.end()]);
    if(sql)await admin`drop database ${admin(database)}`;
    await admin.end();
  }
})().catch(err=>{console.error(err);process.exitCode=1});
