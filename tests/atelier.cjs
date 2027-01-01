'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,actor}=require('./fixtures/recipe-db.cjs');
const M=require('../stopflow-137-recipes-model.js');
const {reconcile}=require('../stopflow-140-atelier.js');
test('Atelier • données fictives, aucune transmission',async t=>{
 const db=await setup();
 const call=async(action,id=null,data={},rev=0)=>(await db.db.query('select public.pilot_atelier($1,$2,$3,$4) v',[action,id,JSON.stringify(data),rev])).rows[0].v;
 const read=async()=>reconcile((await call('read')).rows);
 const owner=actor(1),client=actor(100),product=actor(101),order=actor(102),batch=actor(103),bl=actor(104);
 const date='2026-12-01',base=actor(200),parent=actor(201);
 const productData={name:'Fromage',retail:'16',pro:'14.30',reseller:'11',size:'8',recipe:parent,allergens:'Lait'};
 const line={product,qty:6,price:'14.30',version:1};
 const orderData={date,client,lines:[line]};
 try{
 await db.db.exec('reset role');
 await db.db.query('insert into private.pilot_owner_config values ($1,true,true)',[owner]);
 await db.use(1);
 await t.test('La carte ou les accès de cuisine seuls ne donnent aucun accès commercial',async()=>{
   await db.use(2,['chacroque.view','recipes.view','recipes.manage']);
   for(const action of ['read','groups','client'])await assert.rejects(call(action,client,{}),/ATELIER_DENIED/);
   await assert.rejects(db.db.query('select * from private.pilot_atelier'),/permission denied/);
   await db.use(1);
 });
 const child={title:'Base',servings:10,unit:'portion',notes:'',items:[{offer:actor(13),qty:1,unit:'kg'}],extra:2,workMinutes:30,hourlyRate:20};
 const dish={title:'Plat',servings:8,unit:'piece',notes:'',items:[{recipe:base,qty:5,unit:'portion'}],sale:3,extra:1};
 await t.test('Sous-recette, matières, frais, unités et cycles',async()=>{
   await db.save(base,0,child);await db.save(parent,0,dish);
   const book=await db.book(),idx=M.index(book);
   const cost=M.summary(dish,idx);
   assert.equal(cost.material,0.5);assert.equal(cost.total,7.5);assert.equal(cost.per,0.9375);
   assert.equal(M.history(dish,book,idx)[0].per,cost.per);
   assert.equal(M.summary(dish,idx,16).total,15);
   await assert.rejects(db.save(base,1,{...child,unit:'piece'}),/UNIT_IN_USE/);
   await assert.rejects(db.save(base,1,{...child,items:[{recipe:parent,unit:'piece',qty:1}]}),/CYCLE/);
   await db.save(base,1,{...child,title:'Base modifiée'});
   assert.equal((await db.book()).recipes.find(x=>x.id===parent).revision,2);
   await db.use(2,['recipes.view']);
   assert(!(await db.book()).offers.some(x=>'history' in x||'cost' in x));
   await db.use(1);
 });
 await t.test('Comparaisons enregistrées sans écriture sur les offres',async()=>{
   const items=[actor(11),actor(12)].map(offer=>({offer,size:1,unit:'kg',stamp:'version test'}));
   await call('group',actor(222),{name:'Groupe test',items});
   await assert.rejects(call('group',actor(223),{name:'Mix',items:[items[0],{...items[1],unit:'l'}]}),/GROUP/);
   assert.equal((await call('groups')).rows.length,1);
   assert.equal((await call('read')).rows.length,0);
 });
 await t.test('Création, contrôle du tarif et révision concurrente',async()=>{
   await call('client',client,{name:'Restaurant fictif',tier:'pro'});
   await call('product',product,productData);
   await assert.rejects(call('order',order,{...orderData,lines:[{...line,price:'1'}]}),/RATE/);
   await call('order',order,orderData);
   await assert.rejects(call('order',order,orderData),/CONFLICT/);
   await call('product',product,{...productData,pro:'15'},1);
   assert.equal((await read()).work[0].l.price,14.3);
   await assert.rejects(call('order',actor(555),orderData),/RATE/);
 });
 const make={parent:order,product,date,lot:'A1',qty:'6',allergens:'Lait'};
 await t.test('Production plafonnée, annulation et allergènes',async()=>{
   await assert.rejects(call('batch',batch,{...make,allergens:''}),/LOT/);
   await assert.rejects(call('batch',batch,{...make,qty:'7'}),/LIMIT/);
   await call('batch',batch,make);
   await assert.rejects(call('cancel',order,{},1),/STARTED/);
   await assert.rejects(call('batch',actor(205),make),/LIMIT/);
   assert.equal((await read()).work[0].left,0);
 });
 await t.test('Livraison de quatre sur six, doublons et restant',async()=>{
   const slip={parent:batch,qty:'4',date};
   await call('delivery',bl,slip);
   await assert.rejects(call('delivery',actor(106),slip),/LIMIT/);
   const db=await read();assert.equal(db.lots[0].left,2);assert.equal(db.slips[0].value,57.2);
   await call('billing',actor(110),{parent:bl});
   await assert.rejects(call('billing',actor(111),{parent:bl}),/DUPLICATE/);
   assert.equal((await read()).slips[0].bill.id,actor(110));
   await call('delivery',actor(106),{...slip,qty:'2'});
   assert.equal((await read()).lots[0].left,0);
 });
 await t.test('Brouillons, contrôle des champs et refus de publier',async()=>{
   await call('post',actor(300),{channel:'Instagram',format:'Story',time:'12:00',date,body:'Test'});
   await call('comment',actor(301),{channel:'Facebook',body:'Question',reply:'Réponse'});
   await assert.rejects(call('publish',actor(302),{}),/ACTION/);
   await assert.rejects(call('client',actor(400),{name:'Client',tier:'pro',foo:'test'}),/CLIENT/);
 });
 await t.test('Variations par service et actualisation des sous-recettes',async()=>{
   const moves=async dep=>(await db.db.query('select public.pilot_price_moves($1) items',[dep])).rows[0].items;
   await db.use(2,['recipes.view']);
   await assert.rejects(moves('cuisine'),/MOVES_DENIED/);
   await db.db.exec('reset role');
   await db.db.exec(`
    insert into public.pilot_trade_documents select
     ('00000000-0000-4000-8000-00000000026'||n)::uuid,supplier_id,departments,current_date-4+n,phase,kind,discarded_at,receipt_state
     from public.pilot_trade_documents,generate_series(1,2)n where id='${actor(20)}';
    insert into public.pilot_price_history select gen_random_uuid(),h.offer_id,d.id,d.document_date,h.pack_quantity,h.pack_unit,
     h.pack_price*case when d.document_date=current_date-3 then 1 when h.offer_id='${actor(12)}' then 0.9 else 1.1 end,h.basis,h.discount
     from public.pilot_price_history h cross join public.pilot_trade_documents d
     where h.document_id='${actor(20)}' and d.id<>'${actor(20)}'`);
   await db.use(1);
   const v=await moves('cuisine');
   assert.deepEqual(v.map(x=>Number(x.pct)).sort((a,b)=>a-b),[-10,10]);
   assert.deepEqual(await moves('salle'),[]);
   await assert.rejects(moves('nettoyage'),/MOVES_DENIED/);
   const b=await db.book(),idx=M.index(b),history=M.history(dish,b,idx);
   assert.equal(b.offers.find(x=>x.id===actor(13)).cost,5.5);
     assert.equal(M.summary(dish,idx).total,7.55);
     assert(history.some(row=>row.per===7.5/8));
     assert(history.some(row=>row.per===7.55/8));
 });
 }finally{await db.db.close();}
});

test('Formats explicites et prix contradictoires',()=>{
 const F=require('../stopflow-140-formats.js');
 assert.deepEqual(F.hint('Bouteilles 6 × 75 cl'),{size:4.5,unit:'l'});
 assert.deepEqual(F.hint('Chocolat 2,5 kg'),{size:2.5,unit:'kg'});
 assert.deepEqual(F.hint('Boîte 24 pcs'),{size:24,unit:'piece'});
 for(const key of ['1/2 bouteille','2 x 6 x 75 cl','3 kg ou 5 kg','200 g x 6','500-600 g','Chocolat noir 70 %'])assert.equal(F.hint(key),null);
 const entry=['2026-12-01',null,10,1,'piece','HT',0,'invoice','applied'];
 const a={live:true,oid:'1',currency:'EUR',q:1,u:'piece',h:[entry]};
 assert.deepEqual(F.latest(a,'2026-12-31'),{day:entry[0],cost:10});
 assert.equal(F.latest(a,'2026-11-30'),null);
 a.h.push(entry.map((v,k)=>k===2?11:v));
 assert.equal(F.latest(a,'2026-12-31'),null);
});

test('Le nom de la marque élargit la recherche sans réunir les codes ou variétés',()=>{
 const F=require('../stopflow-140-formats.js');
 const a='CALLEBAUT 823-E1 CALLETS 2,5 kg',b='CHOCOLAT 823 CALLEBAUT 2.5kg';
 assert.equal(F.chocolate(a).code,'823');
 assert.equal(F.chocolate(b).code,'823');
 assert.equal(F.distinction([a,b]),'');
 assert.equal(F.chocolate('CALLEBAUT FONDANT 500 g').code,'');
 assert.equal(F.hint('CALLEBAUT 2,5K'),null);
 assert.match(F.distinction([a,'Callebaut 999']),/Codes/);
 assert.match(F.distinction(['Chocolat noir 54,5 %','Callebaut noir 70%']),/Pourcentages/);
 assert.match(F.distinction(['Chocolat fondant','Callebaut blanc']),/types/);
 assert.deepEqual(M.search([{label:a,active:true}],'chocolat').map(x=>x.label),[a]);
});
