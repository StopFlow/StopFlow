'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,actor}=require('./fixtures/recipe-db.cjs');
const {server,suggestion,result}=require('./fixtures/recipe-server.cjs');
const {parse}=require('../server/recipe-correction.cjs');
const {render}=require('../server/recipe-pdf.cjs');
const {PDFDocument}=require('pdf-lib');
const r={title:'Crème d’essai',servings:40,unit:'portion',notes:'Fouetter la crème.',
 items:[{offer:actor(14),qty:50,unit:'cl'},{offer:actor(13),qty:200,unit:'g'}]};
test('Correction • refus des changements de quantités, signes, températures et durées',()=>{
 const original='1. cuire 15 min à 165°C\n2. garder à -18 °C';
 const steps=['Cuire 15 min à 165 °C.','Garder à −18 °C.'];
 assert.deepEqual(parse(suggestion(steps),original),steps);
 for(const text of ['15 h à 165 °C, -18 °C','15 min à 165 °C, 18 °C','15 min à 165 °C, -19 °C',
   '15 min à 168 °C, -18 °C','15 min à 165 °C, -18 °C et 3 œufs','165 °C, 15 min, -18 °C']){
   assert.throws(()=>parse(suggestion([text]),original));
 }
 assert.throws(()=>parse(suggestion(['Mélanger 1,5 kg.']),'Mélanger 1,5 g.'));
 assert.throws(()=>parse(suggestion(['Une étape\nDeux']),'Une étape'));
 assert.throws(()=>parse(suggestion(['a'.repeat(8001)]),'Une étape'));
 assert.throws(()=>parse({...suggestion(steps),status:'incomplete'},original));
});
test('A4 • plusieurs pages, accents, poids, long texte et aucun champ éditable',async()=>{
 const data={...r,revision:1,updated:'01/01/2027',notes:'Mélanger les œufs à 25 °C. '.repeat(240),
  items:Array.from({length:100},(_,k)=>({label:'Œufs • crème ½ l – '+k+'x'.repeat(150),qty:.000001,unit:'kg'}))};
 const file=await render(data);
 const pdf=await PDFDocument.load(file);
 assert(pdf.getPageCount()>4);assert(!pdf.catalog.get(require('pdf-lib').PDFName.of('AcroForm')));
 assert(file.length<1048576);
});
test('Serveur avec PostgreSQL isolé • sessions, fiches, corrections et autorisations',async t=>{
 const {db,use,save,book}=await setup();t.after(()=>db.close());
 const s=server(db);
 const id=actor(55),get={id,action:'pdf',revision:1};
 const ai={id:actor(65),action:'correct',text:'faire fondre le chocolat incorporer delicatement la creme',consent:true};
 const code=async(...args)=>(await s.run(...args)).http;
 await save(id,0,{...r,sale:5,extra:3,workMinutes:90,hourlyRate:28.5});
 let pdf;
 await t.test('refus sans authentification, preuve ou consentement',async()=>{
   assert.equal(await code(ai,''),403);
   assert.equal(await code(ai,undefined,{STOPFLOW_AI_LEDGER_TOKEN:'y'.repeat(64)}),403);
   assert.equal(await code(ai,undefined,{VERCEL_ENV:'production'}),403);
   assert.equal(await code({...ai,consent:false}),400);
   assert.equal(await code({...ai,text:'x'.repeat(8001)}),400);
   assert.equal(await code({...ai,price:10}),400);
   assert.equal(await code({...get,content:'faux document'}),400);
   assert.equal(s.calls.length,0);
 });
 await t.test('consultation • refus d’ajout, de modification et d’IA même par appel direct',async()=>{
   await use(2,['recipes.view']);
   for(const [key,n] of [[id,1],[actor(70),0]])await assert.rejects(save(key,n,r),{code:'42501'});
   assert.equal(await code(ai),403);
   await assert.rejects(db.query('select * from private.pilot_recipe_pdfs'),{code:'42501'});
   await assert.rejects(db.query('select * from private.pilot_recipe_corrections'),{code:'42501'});
   await assert.rejects(db.query("select public.pilot_recipe_sheet('cache',$1,1,'{}',null)",[id]),{code:'42501'});
   assert.equal(s.calls.length,0);
 });
 await t.test('le PDF est construit uniquement sur les données techniques, puis conservé',async()=>{
   pdf=(await s.run(get)).file;
   assert.equal(pdf.toString('ascii',0,5),'%PDF-');
   assert.equal((await PDFDocument.load(pdf)).getPageCount(),1);
   const item=s.snapshots[0];assert.equal(item.workMinutes,90);assert(!('hourlyRate' in item));
   assert.deepEqual(item.items,[{label:'Crème 35 %',qty:50,unit:'cl'},{label:'Sucre',qty:200,unit:'g'}]);
   assert.deepEqual(Object.keys(item).sort(),['items','notes','revision','servings','title','unit','updated','workMinutes']);
   assert.deepEqual((await s.run(get)).file,pdf);assert.equal(s.snapshots.length,1);
   await use(2,['recipes.view','recipes.sales']);
   assert.equal(await code(ai),403);
   await assert.rejects(save(id,1,r),{code:'42501'});
 });
 await t.test('sans consultation, compte inactif ou accès retiré • PDF inaccessible même en cache',async()=>{
   for(const [n,grants] of [[2,[]],[2,['recipes.manage']],[3,['recipes.view','recipes.manage']],[0,[]]]){
     await use(n,grants);assert.equal(await code(ai),403);assert.equal(await code(get),403);
   }
 });
 await t.test('édition • seule la préparation est envoyée, la proposition ne modifie rien',async()=>{
   await use(2,['recipes.view','recipes.manage']);
   assert.deepEqual((await s.run(ai)).data.steps,result);
   assert.equal((await book()).recipes[0].notes,r.notes);
   assert.equal(s.calls[0].store,false);
   assert.deepEqual(JSON.parse(s.calls[0].input),{preparation:ai.text});
   assert.equal(await code(ai),409);assert.equal(s.calls.length,1);
   s.respond=()=>Response.json(suggestion(['Mettre 60 g de crème.']));
   assert.equal((await s.run({...ai,id:actor(66)})).data.safeCode,'PROPOSAL_REFUSED');
   s.respond=()=>{throw Error('Échec simulé');};
   assert.equal(await code({...ai,id:actor(67)}),409);
   assert.equal(s.calls.length,3);assert.equal((await book()).recipes[0].notes,r.notes);
 });
 await t.test('correction manuelle après génération • nouvelle fiche, ancien PDF inaccessible',async()=>{
   const revised={...r,notes:'Monter la crème.\n\nDresser dans les verrines.'};
   await save(id,1,revised);
   assert.equal(await code(get),409);
   assert.deepEqual((await s.run({...get,action:'prepare',revision:2})).data,{ready:true});
   const file=(await s.run({...get,revision:2})).file;
   assert.notDeepEqual(file,pdf);assert.equal(s.snapshots[1].notes,revised.notes);
   await use(1);const original=(await book()).recipes[0];assert.equal(original.sale,5);assert.equal(original.extra,3);
   await db.exec('reset role');
   const stored=(await db.query('select revision,content from private.pilot_recipe_pdfs')).rows;
   assert.equal(stored.length,1);assert.equal(stored[0].revision,2);assert.deepEqual(Buffer.from(stored[0].content),file);
   const logs=(await db.query('select * from private.pilot_recipe_corrections order by id')).rows;
   assert.deepEqual(logs.map(row=>row.state),['completed','uncertain','uncertain']);
   assert(!JSON.stringify(logs).includes('chocolat'));
   await db.exec('update private.pilot_recipe_corrections set estimated_microusd=200000');
   await use(1);assert.equal(await code({...ai,id:actor(76)}),429);assert.equal(s.calls.length,3);
 });
});
