'use strict';
const assert=require('node:assert/strict');
const ui=require('../stopflow-129-workspaces.js');
const guide=require('../stopflow-109-receipt-guide-model.js');
const model=require('../stopflow-105-receipt-state.js');
const docs=['complete','draft','legacy_received','awaiting_control','pdf_pending'].map((receipt_state,i)=>({id:i+1,phase:'draft',receipt_state,created_at:'2026-12-2'+i+'T10:00:00Z',document_number:'B'+(i+1)}));
const local=[{doc:docs[0],data:{number:'ancien'}},{doc:docs[1],data:{number:'N-100',lines:[{description:'Citron'}]}},{doc:{id:99},data:{}}];
const [drafts,closed]=ui.split(docs,local,guide);
assert.deepEqual(closed.map(x=>x.doc.id),[3,1]);
assert.deepEqual(drafts.map(x=>x.doc.id),[5,4,2]);
assert.deepEqual(drafts.filter(x=>model.deletable(x.doc)).map(x=>x.doc.id),[4,2]);
assert(closed.every(x=>!model.deletable(x.doc)&&!x.data));
assert(model.documentMatches(drafts[2].view,'citron'));
assert(model.documentMatches(drafts[2].view,'21/12/2026'));
assert(model.documentMatches(drafts[2].view,'N-100'));
assert(!model.documentMatches(closed[1].view,'ancien'));
const addr={key:'email',value:'new@example.invalid'};
assert.deepEqual(ui.different({email:'old@example.invalid',suggestions:[addr,{key:'order_email',value:'other'},{key:'email',value:'OLD@EXAMPLE.INVALID'}]}),[addr]);
// Archived suppliers are still present in the department history.
const vendorState={dep:'salle',vendorDetail:'old',context:{
 suppliers:[{id:'a',active:true,name:'Vin A'},{id:'old',active:false,name:'Archived'},{id:'b',active:true,name:'Vin B'}],
 products:[{id:'k',active:true,name:'Vin en fût de 25 L'},{id:'btl',active:true,name:'Vin rouge'}],
 offers:[{product_id:'k',supplier_id:'a',active:true},{product_id:'btl',supplier_id:'b',active:true},{product_id:'k',supplier_id:'b',active:false}]
}};
const cards=ui.vendors(vendorState,()=>'',{salle:'Salle'});
assert.equal(cards.match(/data-op="supplier-detail"/g).length,2);
assert(!cards.includes('Archived')&&!cards.includes('data-contact-card'));
assert.equal(vendorState.context.suppliers.length,3);
const marks=Array.from(cards.matchAll(/<svg class="sf129-illustration".*?<\/svg>/g),m=>m[0]);
assert.equal(marks.length,2);
assert.notEqual(marks[0],marks[1]);
const plans=usage=>ui.rooms({data:{rooms:[{id:'a',active:true,name:'A & B'}],tables:[],usage}},a=>a,()=>true);
assert(!plans(null).includes('archive-room'));assert(!plans({a:5}).includes('archive-room'));assert(plans({a:0}).includes('archive-room'));
assert(!ui.photoOK({size:0,type:'image/png'}));assert(!ui.photoOK({size:20971521,type:'image/jpeg'}));assert(!ui.photoOK({size:14,type:'image/svg+xml'}));
const s={fields:{main1:['Poisson'],main2:['Rôti']},editing:true,photos:{},pendingPhotos:{}};
assert.equal((ui.lunch(s).match(/capture="environment"/g)||[]).length,2);
assert.equal((ui.lunch(s).match(/class="sf129-add"/g)||[]).length,4);
(async()=>{
 const keys=['main1a','main1b','main2a','main2b'],actor=crypto.randomUUID();
 const files=keys.map((k,i)=>new File([new Uint8Array([0,2,i,254])],k+'.jpg',{type:'image/jpeg'}));
 keys.forEach((k,i)=>s.pendingPhotos[k]={file:files[i]});
 const calls=[];let lost=true;
 const storage={from(b){assert.equal(b,'stopflow-lunch-originals');return {async upload(path,file,opts){
  assert.equal(opts.upsert,false);assert(path.startsWith(actor+'/'));assert(files.includes(file));
  if(lost&&calls.length===1){lost=false;return {error:true};}
  calls.push(file);return {data:{path}};
 }}}};
 await assert.rejects(ui.uploadPhotos(s,actor,()=>actor,storage));
 await assert.rejects(ui.uploadPhotos(s,actor,()=>'another',storage));
 const result=await ui.uploadPhotos(s,actor,()=>actor,storage);
 assert.deepEqual(Object.keys(result),keys);assert.equal(new Set(Object.values(result)).size,4);
 assert.equal(calls.length,4);files.forEach((file,i)=>assert.strictEqual(calls[i],file));
 assert(!ui.lunch(s).includes('data-lunch-file'));
 console.log('PASS · piles et recherche, contacts, plans, quatre originaux, reprise et isolation');
})().catch(e=>{console.error(e);process.exitCode=1;});
