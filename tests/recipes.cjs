'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../stopflow-137-recipes-model.js');
const {setup,actor}=require('./fixtures/recipe-db.cjs');
const all={edit:true,cost:true,sale:true,margin:true};
function mousse(offers){
 const mk=(n,qty,unit,content,contentUnit)=>{const i=M.makeLine(offers.get(actor(n)));
 return Object.assign(i,{qty,unit},content?{content,contentUnit}:{})};
 return {title:'Mousse au chocolat',servings:40,unit:'portion',notes:'Mélanger délicatement.',
  items:[mk(11,800,'g','2,5','kg'),mk(12,20,'piece',30,'piece'),mk(13,200,'g'),mk(14,50,'cl')],
  extra:'4,8',sale:'5'};
}
test('PostgreSQL isolé • droits, fiches, pièces datées et calcul',async t=>{
 const {db,book,save,use}=await setup();
 t.after(()=>db.close());
 const read=async()=>new Map((await book()).offers.map(o=>[o.id,o]));
 const offers=await read(), r=mousse(offers), body=M.payload(r,offers,all);
 const write=(rev,changes)=>save(actor(50),rev,changes);
 const denied={code:'42501'};
 await t.test('40 mousses • sachet, boîte, g/kg, cl/l, remise déjà déduite',()=>{
  const cost=M.summary(r,offers);assert.deepEqual(cost.lines.map(i=>i.cost),[8,4,0.2,3]);
  assert.equal(cost.material,15.2);assert.equal(cost.total,20);assert.equal(cost.per,0.5);
  assert.equal(cost.margin,4.5);assert.equal(cost.ratio,7.6);
  assert.equal(M.search([...offers.values()],'oeufs')[0].id,actor(12));
  assert.equal(M.summary(r,offers,80).total,40);
  assert.equal(M.summary({...r,servings:36},offers).per,20/36);
  assert.equal(M.summary(r,offers,0).total,null);
  assert.equal(M.summary({...r,sale:''},offers).ratio,null);
  assert.equal(M.summary({...r,sale:0.25},offers).margin,-0.25);
 });
 await t.test('travail du lot • minutes cumulées, tarif décimal, marge et rendement simulé',()=>{
   const p={...r,workMinutes:'90',hourlyRate:'30,00'};
   const x=M.summary(p,offers),base=M.summary(r,offers),scaled=M.summary(p,offers,80);
   assert.equal(x.time,90);assert.equal(x.labour,45);assert.equal(x.total,65);assert.equal(x.per,1.625);
   assert.equal(x.ratio,base.ratio);assert.equal(x.margin,3.375);
   assert.equal(scaled.time,180);assert.equal(scaled.total,130);assert.equal(scaled.per,1.625);
   assert.equal(M.summary({...p,hourlyRate:'27,50'},offers).labour,41.25);
   assert.equal(M.summary({...p,workMinutes:0},offers).total,base.total);
   assert.equal(M.summary({...p,hourlyRate:''},offers).total,null);
   assert.equal(M.summary({...p,workMinutes:1},offers).labour,.5);
   for(const workMinutes of ['','-1','1,5','1h30',1000000])assert.throws(()=>M.payload({...p,workMinutes},offers,all));
   assert.equal(M.payload({...p,hourlyRate:''},offers,all).hourlyRate,null);
   assert.equal(M.summary({...p,hourlyRate:null},offers).margin,null);
   assert.equal(M.summary({...p,hourlyRate:null,workMinutes:0},offers).total,base.total);
   for(const hourlyRate of [0,-3,'30,888',1000001,'1e4'])assert.throws(()=>M.payload({...p,hourlyRate},offers,all));
   const tech=M.payload(p,offers,{edit:true});
   assert.equal(tech.workMinutes,90);assert(!('hourlyRate'in tech||'extra'in tech));
 });
 await t.test('valeurs invalides et conditionnement incertain',()=>{
  for(const qty of ['',0,-3,'2e3','1.4.2',Infinity])assert.throws(()=>M.payload({...r,items:[{...r.items[0],qty}]},offers,all));
  assert.throws(()=>M.payload({...r,sale:'-1'},offers,all));
  assert.throws(()=>M.payload({...r,items:[{...r.items[0],unit:'l'}]},offers,all));
  const o=offers.get(actor(11));assert.equal(M.line(M.makeLine(o),o).key,'pack');
  assert.equal(M.line(r.items[0],{...o,pack:2}).key,'changed');
  assert.equal(M.summary({...r,items:[{...r.items[0],offer:actor(16)}]},offers).total,null);
 });
 await t.test('administrateur • création et protection contre doublon',async()=>{
   assert.equal((await write(0,body)).revision,1);
   await assert.rejects(write(0,body),{code:'40001'});
   assert.equal((await book()).recipes.length,1);
 });
 await t.test('refus des champs et conversions falsifiés',async()=>{
  for(const changes of [{...body,cost:0},{...body,servings:0},{...body,servings:1.5},{sale:0},{extra:-1},
      ...[{unit:'l'},{qty:-1},{sourcePack:3},{content:0},{cost:3},{offer:actor(99)}].map(v=>({...body,items:[{...body.items[0],...v}]}))])
    await assert.rejects(write(1,changes));
 });
 await t.test('lecture • aucune donnée financière, aucun accès brut',async()=>{
   await use(2,['recipes.view']);
   const b=await book();assert.equal(b.offers.length,4);assert(!b.rights.edit);
   assert(!b.offers.some(o=>'cost'in o||'vendor'in o||'day'in o));
   assert(!('sale'in b.recipes[0]||'extra'in b.recipes[0]));
   await assert.rejects(write(1,body),denied);
   await assert.rejects(db.query('select * from private.pilot_recipes'),denied);
   await assert.rejects(db.query('select * from private.sf137_offers()'),denied);
 });
 await t.test('édition sans marge ni prix • conservation des montants privés',async()=>{
   await use(2,['recipes.view','recipes.manage']);
   const b=await book();assert.equal(b.offers.length,6);
   await assert.rejects(write(1,{sale:1}),denied);
   await assert.rejects(write(1,{extra:2}),denied);
   const payload=M.payload({...b.recipes[0],notes:'Autre préparation'},new Map(b.offers.map(o=>[o.id,o])),b.rights);
   assert.equal((await write(1,payload)).revision,2);
   await use(1);const rec=(await book()).recipes[0];assert.equal(rec.sale,5);assert.equal(rec.extra,4.8);
 });
 await t.test('tarif seul, conflit de révision et marges séparées',async()=>{
   await use(2,['recipes.view','recipes.sales']);
   assert(!('cost'in (await book()).offers[0]));
   await assert.rejects(write(1,{sale:6}),{code:'40001'});
   await assert.rejects(write(2,body),denied);
   assert.equal((await write(2,{sale:6})).revision,3);
   await use(2,['recipes.view','recipes.costs']);assert(!('sale'in (await book()).recipes[0]));
   await use(2,['recipes.view','recipes.costs','recipes.margin']);assert.equal((await book()).recipes[0].sale,6);
   await assert.rejects(write(3,{sale:5}),denied);
 });
 await t.test('accès retiré, compte inactif, accès marque seul, anonyme',async()=>{
   for(const [n,grants] of [[2,[]],[2,['chacroque.view']],[3,['recipes.view']],[0,[]]]){
     await use(n,grants);await assert.rejects(book(),denied);await assert.rejects(write(3,{sale:8}),denied);
   }
 });
 async function stage(n,date,kind,phase,receipt,price,basis='HT',discard=false){
   await db.exec('reset role');
   await db.query("insert into public.pilot_trade_documents values($1,$2,'{cuisine}',$3,$4,$5,$6,$7)",
     [actor(n),actor(10),date,phase,kind,discard?new Date().toISOString():null,receipt]);
   await db.query("insert into public.pilot_price_history values($1,$2,$3,$4,1,'piece',$5,$6,0)",
     [actor(n),actor(11),actor(n),date,price,basis]);await use(1);
   return (await read()).get(actor(11));
 }
 await t.test('bons réceptionnés, brouillons, pièces anciennes, vente inchangée',async()=>{
   assert.equal((await stage(30,'2026-12-10','delivery','draft','open',40)).cost,25);
   assert.equal((await stage(31,'2026-12-11','delivery','draft','complete',30)).cost,30);
   assert.equal((await stage(32,'2026-11-15','invoice','applied','complete',10)).cost,30);
   assert.equal((await stage(33,'2026-12-12','invoice','applied','complete',10,'HT',true)).cost,30);
   const a=(await book()).recipes[0];assert.equal(a.sale,6);assert.equal(M.summary(a,await read()).total,21.6);
 });
 await t.test('égalité sans source, prix TVAC ou absent • aucun faux total',async()=>{
   await stage(34,'2026-12-13','invoice','applied','complete',32);
   assert.equal((await stage(35,'2026-12-13','invoice','applied','complete',35)).issue,'conflict');
   await db.exec('reset role');await db.query('update public.pilot_product_offers set price_source=$1 where id=$2',[actor(35),actor(11)]);
   await use(1);assert.equal((await read()).get(actor(11)).cost,35);
   assert.equal((await stage(36,'2026-12-14','invoice','applied','complete',45,'TTC')).issue,'basis');
   assert.equal(M.summary(r,await read()).total,null);
 });
 await t.test('travail en base • durée accessible, tarif protégé et montants préservés',async()=>{
   await use(1);
   const id=actor(73),rec=async()=>(await book()).recipes.find(v=>v.id===id);
   await save(id,0,body);assert.equal((await rec()).workMinutes,0);assert.equal((await rec()).hourlyRate,null);
   for(const bad of [{workMinutes:-1},{workMinutes:null},{workMinutes:1.5},{workMinutes:1000000},
     {hourlyRate:0},{hourlyRate:9.999},{hourlyRate:-5},{hourlyRate:'30'},{labour:10}]){
     await assert.rejects(save(id,1,bad),{code:'22023'});
   }
   await save(id,1,{workMinutes:90,hourlyRate:29.25});
   for(const grants of [[],['recipes.sales'],['recipes.costs']]){
     await use(2,['recipes.view',...grants]);
     await assert.rejects(save(id,2,{workMinutes:20}),denied);
     await assert.rejects(save(id,2,{hourlyRate:1}),denied);
     assert.equal('hourlyRate' in (await rec()),grants.includes('recipes.costs'));
   }
   await use(2,['recipes.view','recipes.manage']);
   assert.equal((await rec()).workMinutes,90);assert(!('hourlyRate' in (await rec())));
   await assert.rejects(save(id,2,{hourlyRate:12}),denied);
   await save(id,2,{workMinutes:120});
   await use(1);assert.equal((await rec()).hourlyRate,29.25);assert.equal((await rec()).workMinutes,120);
   await save(id,3,{sale:6});await save(id,4,body);
   assert.equal((await rec()).hourlyRate,29.25);assert.equal((await rec()).workMinutes,120);
   assert.equal((await rec()).extra,4.8);
   await save(id,5,{hourlyRate:null});
   assert.equal((await rec()).hourlyRate,null);
   assert.equal((await rec()).workMinutes,120);
 });
 await t.test('les anciens droits restent valides et les nouvelles portées sont strictes',async()=>{
   await db.exec('reset role');
   assert.equal((await db.query("select count(*) n from public.profile_permissions where permission_key='checklists.run'")).rows[0].n,1);
   await assert.rejects(db.query("insert into public.profile_permissions values($1,'recipes.manage','cuisine')",[actor(2)]),{code:'23514'});
   await assert.rejects(db.query("insert into public.profile_permissions values($1,'unknown','global')",[actor(2)]),{code:'23514'});
 });
});
