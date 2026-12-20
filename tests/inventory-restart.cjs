'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const M=require('../stopflow-121-inventory-model.js'),O=require('../stopflow-100-operations-model.js');
const source=fs.readFileSync(require.resolve('../stopflow-121-inventory.js'),'utf8');
const inventory={products:[1,2,3].map(id=>({id:'p'+id,name:'Article test '+id,unit:'piece',target:0,active:true})),offers:[1,2,3].map(id=>({product_id:'p'+id,id:'o'+id,supplier_id:'s',supplier_reference:'00'+id,active:true})),suppliers:[{id:'s',name:'Test',active:true}],origins:{p1:'manual',p2:'manual',p3:'receipt'},inventories:[],packs:[],targets:[],groups:[]};
inventory.lists=[{id:'F',title:'Frigo fictif',items:M.references(inventory),revision:1}];
class Element{
 constructor(){this.nodes={};this.dataset={};this.classList={contains:()=>false,toggle(){}}}
 set innerHTML(t){this.html=t;this.nodes={};}
 get innerHTML(){return this.html||''}
 querySelector(sel){return this.nodes[sel]??=(new Element())}
 querySelectorAll(sel){if(sel==='[data-inv]')return []; if(sel.startsWith('[data-count-stock]'))return [...this.innerHTML.matchAll(/data-count-stock="([^"]+)"/g)].map(([,id])=>{let it=this.querySelector('stock-'+id);it.dataset.countStock=id;return it});return []}
 showModal(){}close(){this.onclose()}remove(){}focus(){this.focused=true}scrollIntoView(){}
}
function memory(){let db=new Map();return {db,getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}}
async function boot(storage,dep='cuisine',actor='a'){
 const pageEl=new Element(),db={},rpcLog=[],prompts=[];let modal=null;
 const w={stopflowInventoryModel:M,stopflowOperationsModel:O,stopflowOperations:{open(){},hasDraft(){return false},state:{}},stopflow070CardNavigation:{hasPermission:p=>p==='inventory.use'},stopflowEnvironment:{supabaseUrl:source.match(/supabaseUrl!=='([^']+)'/)[1]},addEventListener(){}};
 const env={window:w,localStorage:storage,crypto,structuredClone,setTimeout,session:{id:actor,authMode:'supabase'},page(){},document:{body:{append(el){modal=el;el.remove=()=>{modal=null}}},createElement(){return new Element()},getElementById(id){return id==='sf121Dialog'?modal:pageEl}},stopflowDialogs:{async confirm(t){prompts.push(t);return true}},supabaseClient:{async rpc(_,req){
 let {p_action:a,p_payload:p}=req;rpcLog.push(a);
 if(a==='context'||a==='catalogue')return {data:structuredClone(inventory)};
 if(a==='save'){db[p.id]={id:p.id,phase:'draft',revision:(p.version||0)+1,payload:{format:'inventory-reference-v1',mode:p.mode,lines:p.lines}};return {data:structuredClone(db[p.id])}}
 if(a==='read')return {data:structuredClone(db[p.id])};
 throw Error(a)
 }}};
 vm.runInNewContext(source.replace('window.stopflowInventory={','window.stopflowInventory={action,choose,'),env);
 const api=w.stopflowInventory;await api.open(dep);const act=(a,id)=>api.action(a,{dataset:{id}});
 return {api,act,pageEl,rpcLog,prompts,async item(n,v){api.choose(api.state.refs[n].key);modal.querySelector('[data-new-quantity]').value=v;await modal.querySelector('[data-modal-save]').onclick()},async free(){await act('start');await act('free')},async list(){await act('start');await act('lists');await act('use-list','F')}}
}
// Real module, isolated storage shared across fresh VM contexts. No network.
(async()=>{
 for(const dep of ['cuisine','salle']){
  const mem=memory(),a=await boot(mem,dep);await a.list();
  const inputs=a.pageEl.querySelectorAll('[data-count-stock]');
  for(const [i,n] of ['7','0','3,5'].entries()){inputs[i].value=n;inputs[i].oninput()}
  const first=a.api.state.id;
  const b=await boot(mem,dep);assert(b.pageEl.innerHTML.includes('data-inv="local-resume"'));
  await b.free();await b.item(1,'2');const second=b.api.state.id;
  const stranger=await boot(mem,dep,'other'),other=await boot(mem,dep==='salle'?'cuisine':'salle');
  for(const v of [stranger,other])assert(!/local-resume|archived-resume/.test(v.pageEl.innerHTML));
  const c=await boot(mem,dep);
  await c.act('archived-resume',first);
  assert.equal(c.api.state.lines.map(l=>l.stock).join('|'),'7|0|3,5');
  assert.equal(c.api.state.list.title,'Frigo fictif');
  await c.act('home');assert.equal((c.pageEl.innerHTML.match(/data-inv="archived-resume"/g)||[]).length,1);
  await c.act('archived-resume',second);assert.equal(c.api.state.lines[0].stock,'2');
  await c.act('save');
  const d=await boot(mem,dep);assert(!d.pageEl.innerHTML.includes(second));
  await d.act('archived-resume',first);
  assert.equal(d.api.state.lines[2].stock,'3,5');
  const before=JSON.stringify([...mem.db]),e=await boot(mem,dep);
  mem.setItem=()=>{throw Error('QUOTA')};await e.list();
  assert.equal(JSON.stringify([...mem.db]),before);
  assert(e.api.state.error&&e.api.state.message.includes('brouillon'));assert.notEqual(e.api.state.view,'count');
  const fresh=memory(),f=await boot(fresh,dep);await f.free();await f.item(0,'13');
  const g=await boot(fresh,dep);await g.list();
  const j=await boot(fresh,dep);await j.act('archived-resume',f.api.state.id);assert.equal(j.api.state.lines[0].stock,'13');
  await j.act('home');await j.free();assert.equal(j.prompts.length,1);
 }
 console.log('PASS · cuisine + salle, redémarrage, comptage libre et liste, alternance, sauvegarde, isolation, stockage plein');
})().catch(err=>{console.error(err);process.exitCode=1});
