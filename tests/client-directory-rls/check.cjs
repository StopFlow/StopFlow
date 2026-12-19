// Exécuter uniquement dans PGlite en mémoire. Aucun accès réseau, aucune base existante.
const {PGlite}=require('@electric-sql/pglite');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const db=new PGlite();
const sql=async(q,values)=> (await db.query(q,values)).rows;
const asUser=async i=>{await db.exec("reset role; set role authenticated;");await sql("select set_config('fixture.uid',md5('user'||$1)::uuid::text,false)",[String(i)]);};
const search=async(query='',order='asc',offset=0,est=1)=>(await sql("select public.reservations_client_directory(md5('est'||$1)::uuid,$2,$3,$4) as result",[String(est),query,order,offset]))[0].result;
async function rights(){
  for(const [i,n] of [[1,1],[2,1],[3,0],[4,0],[5,0],[6,0],[7,0],[8,0],[9,2],[10,0]]){
    await asUser(i);
    const rows=await sql('select count(*)::int as n from public.reservation_clients');
    assert.equal(rows[0].n,n,'profil '+i);
    for(const e of [1,2,3]){
      if((i===1&&e===1)||(i===2&&e===2)||(i===9&&e!==3))assert.equal((await search('','asc',0,e)).total,1);
      else await assert.rejects(search('','asc',0,e),{code:'42501'});
    }
  }
  await asUser(1);
  await assert.rejects(sql("update public.reservation_clients set name='test' where false"),{code:'42501'});
  await db.exec("reset role;set role anon");
  await assert.rejects(search(),{code:'42501'});
  await db.exec("reset role");
}
async function test(){
  await db.exec(src('setup.sql'));
  await db.exec('begin;'+src('../../supabase/migrations/20261219225822_stopflow_reservation_directory.sql')+'commit;');
  await rights();
  console.log('Initial : 10 profils, 3 établissements, lecture et refus conformes');
  await db.exec('begin;'+src('../../supabase/migrations/20261219235407_stopflow_directory_access_plan.sql')+'commit;');
  await rights();
  console.log('Après : mêmes accès, refus anonyme et écriture directe interdite');
  await db.exec(`insert into public.reservation_clients(id,establishment_id,name,phone)
    select md5('more'||i)::uuid,md5('est1')::uuid,case when i=101 then 'Émile Essai' else 'Test '||i end,
    '+32471'||lpad(i::text,6,'0') from generate_series(1,4248) i;`);
  await asUser(1);
  const plan=JSON.stringify(await sql('explain (format json) select id,name,phone,created_at from public.reservation_clients'));
  assert.match(plan,/InitPlan/);
  const top=JSON.parse(plan)[0]['QUERY PLAN'][0].Plan;
  assert.equal(top['Relation Name'],'reservation_clients');
  assert.doesNotMatch(top.Filter||'',/bookings_can|pilot_account_active/);
  assert.match(plan,/bookings_can/);
  for(const order of ['asc','desc','newest','oldest']){
    for(const off of [0,50,4200]){
      const r=await search('',order,off);
      assert.equal(r.total,4249);assert.equal(r.items.length,off===4200?49:50);
      assert.ok(r.items.every(c=>!Object.hasOwn(c,'email')));
    }
  }
  for(const q of ['emile','0471 00 01 01','+32471000101','0032471000101']){
    const r=await search(q);
    assert.equal(r.total,1);assert.equal(r.items[0].name,'Émile Essai');
  }
  await asUser(2);assert.equal((await search('','asc',0,2)).total,1);
  await assert.rejects(search('emile'),{code:'42501'});
  await db.exec("reset role;update public.reservation_memberships set active=false where profile_id=md5('user1')::uuid");
  await asUser(1);await assert.rejects(search(),{code:'42501'});
  console.log('4 249 fiches, quatre tris, pagination, recherche, isolation et retrait de droit OK');
}
test().catch(err=>{console.error(err.message,err.code,err.where,err.stack?.split('\n').slice(-4));process.exitCode=1;}).finally(()=>db.close());
