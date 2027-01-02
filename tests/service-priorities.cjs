'use strict';
// Aucune connexion au pilote. Comptages et droits fictifs sur PostgreSQL en mémoire.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,actor}=require('./fixtures/recipe-db.cjs');

test('À suivre • filtrage et date belge',async t=>{
 const {db,use}=await setup();t.after(()=>db.close());
 await require('./fixtures/priorities.cjs')(db);
 await db.exec(`
  insert into public.temperature_equipment values ('${actor(11)}','cuisine',true),('${actor(12)}','cuisine',true),('${actor(13)}','cuisine',false);
  insert into public.temperature_readings select '${actor(11)}','cuisine',now() from generate_series(1,180);
  insert into public.temperature_readings values ('${actor(12)}','cuisine',((now() at time zone 'Europe/Brussels')::date)::timestamp at time zone 'Europe/Brussels' - interval '1 second');
  insert into public.checklist_runs values ('${actor(2)}','cuisine','en_cours'),('${actor(2)}','salle','en_cours'),
    ('${actor(2)}','cuisine','terminee'),('${actor(1)}','cuisine','en_cours');
 `);
 const list=async()=>(await db.query('select public.pilot_service_priorities() as data')).rows[0].data;
 const grant=async(key,scope='cuisine')=>{
  await db.exec('reset role');await db.query('insert into public.profile_permissions values($1,$2,$3)',[actor(2),key,scope]);await use(2);
 };
 const record=async(kind,n,team,day,urgent=true)=>{
   const data={kind,id:actor(n),team,day,urgent,body:'Ne jamais exposer le contenu.'};
   if(kind==='repairs')Object.assign(data,{equipment:'Démo',location:'Cuisine'});
   await db.query("select public.pilot_journal('create',$1)",[data]);
 };
 await use(1);const day=(await list()).day;
 for(const [i,d] of ['cuisine','both','salle'].entries()){
   await record('journal',200+i,d,day);await record('repairs',300+i,d);
 }
 await record('repairs',350,'both',day,false);
 await record('journal',210,'both',new Date(Date.parse(day)+86400000).toISOString().slice(0,10));
 await db.exec(`reset role;
   update private.sf141_entries set state='done' where id='${actor(300)}';
   update private.sf141_entries set day=day-1 where id='${actor(200)}';
   insert into private.sf141_reads(entry,reader) values('${actor(200)}','${actor(2)}');
 `);
 let i=401;
 for(const [departments,owner,state,kind='delivery',deleted=false] of [
  [['cuisine'],2,'draft'],[['cuisine'],1,'pdf_pending'],[['salle'],1,'draft'],[['salle','cuisine'],2,'awaiting_control'],
  [['cuisine'],2,'draft','invoice'],[['cuisine'],2,'complete'],[['cuisine'],2,'legacy_received'],[['cuisine'],2,'draft','delivery',true]
 ])await db.query("insert into public.pilot_trade_documents(id,departments,author_id,phase,receipt_state,kind,discarded_at) values($1,$2,$3,'draft',$4,$5,$6)",
    [actor(i++),departments,actor(owner),state,kind,deleted?new Date().toISOString():null]);
 await t.test('Anonyme et compte inactif refusés',async()=>{
   for(const n of [null,3]){await use(n);await assert.rejects(list(),{code:'42501'});}
 });
 await t.test('Mes propres checklists uniquement, aucune divulgation des autres outils',async()=>{
   await use(2);assert.deepEqual(await list(),{day,checklists:{cuisine:1},deliveries:{}});
 });
 await t.test('Cuisine, urgences réelles, notes et bons de livraison uniquement dans le périmètre',async()=>{
   await grant('repairs.use');await grant('journal.use');await grant('inventory.use');
   assert.deepEqual(await list(),{day,checklists:{cuisine:1},notes:1,urgent:1,deliveries:{cuisine:1}});
   await grant('articles.manage');assert.deepEqual((await list()).deliveries,{cuisine:2});
 });
 await t.test('Deux services, bon commun et note commune comptés une seule fois',async()=>{
   for(const k of ['journal.use','repairs.use','inventory.use','checklists.run'])await grant(k,'salle');
   assert.deepEqual(await list(),{day,notes:2,urgent:2,checklists:{cuisine:1,salle:1},deliveries:{cuisine:3}});
   await use(1);const a=await list();
   assert.deepEqual(a,{day,notes:0,urgent:2,temperatures:1,checklists:{cuisine:1,salle:0},deliveries:{cuisine:3,salle:1}});
 });
 await t.test('Plus de 160 mesures, minuit à Bruxelles, appareil inactif et retrait des droits',async()=>{
   await grant('temperatures.readings.use');assert.equal((await list()).temperatures,1);
   await db.exec(`reset role;insert into public.temperature_readings values ('${actor(12)}','cuisine',now());
    delete from public.profile_permissions where profile_id='${actor(2)}' and permission_key='journal.use';`);
   await use(2);assert.equal((await list()).temperatures,0);assert(!('notes' in await list()));
 });
});
