'use strict';
// A virtual clock and a synthetic service. Never opens a real database connection.
const assert=require('node:assert/strict');
const M=require('../stopflow-093-service-model.js'),P=require('../stopflow-126-service-layout.js');
const Sync=require('../stopflow-128-service-sync.js');
const data=structuredClone(require('./fixtures/service-saved-plan.json').data);
const z=M.zones(data)[0],tid=z.tables.find(t=>t.label==='2').id,day='2026-12-23';
const row=(revision=1,x=128,period='midi')=>({room_id:z.room.id,period,layout_id:z.layout.id,layout_version:z.layout.version,
 revision,positions:x===null?[]:[{table_id:tid,x,y:412}]});
const reply=(...records)=>({position_day:day,service_positions:records,hidden_plans:[],closures:['unchanged']});
const original=JSON.stringify(data);
function device(){
 const tasks=new Map(),env=new EventTarget(),doc=new EventTarget();
 let now=0,id=0,painted=0,reads=0,writes=0,confirm=false,refreshes=0,visible=true,dialog=false;
 Object.assign(env,{document:doc,navigator:{onLine:true},Date:{now:()=>now},setTimeout(fn,delay){tasks.set(++id,{fn,at:now+delay});return id},clearTimeout(i){tasks.delete(i)}});
 doc.hidden=false;doc.querySelector=()=>dialog;
 const line={},lock={},floor={getClientRects:()=>visible?[{}]:[]};
 const rootNode=()=>({querySelector:s=>s==='.sf126-save'?lock:s==='.sf93-drag-hint'?line:floor});
 const S={key:'fixture',seq:1,readSeq:2,period:'midi',day,est:z.room.establishment_id,plan:z.room.id,data,rows:[],tab:'service',
  access:{can_manage_layouts:true},bookingAccess:{can_view:true},serviceState:reply(),search:'essai',planZoom:2};
 const current=k=>k===S.key&&k==='fixture';
 let read=async()=>reply();
 const rpc=async(n,a,signal)=>{
  if(n==='reservations_service_positions_save'){writes++;throw {code:'40001'}}
  assert.equal(n,'reservations_service_state');
  assert.deepEqual(a,{p_est:S.est,p_day:S.day});reads++;return read(signal);
 };
 const layout=P.connect({S,M,rootNode,rpc,current,render(){},refresh:async()=>{refreshes++},ask:async()=>confirm});
 const sync=Sync.connect({env,S,rootNode,rpc,current,layout,redraw(){painted++},onBlocks(){painted++}});
 async function tick(ms=4000){
  now+=ms;
  for(const [key,t] of [...tasks])if(t.at<=now&&tasks.has(key)){tasks.delete(key);await t.fn()}
 }
 function pointer(type){
  env.closest=()=>true;
  env.dispatchEvent(Object.assign(new Event(type),{pointerId:6}));
 }
 sync.start();sync.start();
 return {S,env,doc,tasks,sync,layout,line,lock,tick,pointer,get stats(){return [reads,painted,writes,refreshes]},
  wake(){sync.wake();return tick(0)},reply(...r){read=async()=>reply(...r)},reader(fn){read=fn},
  confirm(){confirm=true},visible(b){visible=b},dialog(b){dialog=b},
  x(){return layout.decorate(z).elements.find(t=>t.table_id===tid).x}};
}
async function run(){
 const peer=device(),blocks=[{table_id:tid,period:'midi',revision:1,blocked:true}];
 peer.reader(async()=>({...reply(),block_services:['midi','soir'],table_blocks:blocks}));
 await peer.tick();await peer.tick();
 assert.deepEqual(peer.stats,[2,1,0,0]);assert.deepEqual(peer.S.serviceState.table_blocks,blocks);
 peer.S.form={};peer.reader(async()=>({...reply(),block_services:['soir'],table_blocks:[]}));
 await peer.tick();assert.deepEqual(peer.stats,[2,1,0,0]);
 peer.S.form=null;await peer.tick();assert.deepEqual(peer.stats,[3,2,0,0]);
 assert.deepEqual(peer.S.serviceState.table_blocks,[]);peer.sync.stop();
 const d=device(),{S,sync,layout,doc,env,tick}=d;
 const initial=d.x();
 assert.equal(d.tasks.size,1);
 d.reply(row());await tick(3999);assert.equal(d.x(),initial);await tick(1);
 assert.equal(d.x(),128);assert.equal(S.search,'essai');assert.equal(S.planZoom,2);
 await tick();d.reply();await tick();assert.equal(d.x(),128);assert.deepEqual(d.stats,[3,1,0,0]);
 d.reply(row(2,144,'soir'));await tick();assert.equal(d.x(),128);assert.equal(d.stats[1],1);
 S.period='soir';assert.equal(d.x(),144);S.period='tous';assert.equal(d.x(),initial);
 d.reply(row(3,146,'soir'));await tick();assert.match(layout.hint(),/Midi ou Soir/);
 S.period='midi';d.reply(row(2,163));await tick();assert.equal(d.x(),163);
 d.reply(row(1,111));await tick();assert.equal(d.x(),163);
 d.reply(row(3,null));await tick();assert.equal(d.x(),initial);
 assert.throws(()=>Sync.changes(S,reply(row(4),row(5))));
 assert.throws(()=>Sync.changes(S,{...reply(row(4)),position_day:'2026-12-24'}));
 assert.throws(()=>Sync.changes(S,reply({...row(4),positions:[...row().positions,...row().positions]})));
 assert.throws(()=>Sync.changes(S,reply({...row(4),positions:[{table_id:'foreign',x:10,y:12}]})));
 assert.equal(Sync.changes(S,reply({...row(4),layout_version:99})).reload,true);
 assert.equal(Sync.changes(S,{...reply(row(4)),hidden_plans:[S.plan]}).records,null);
 const before=d.stats;d.reply(row(4,190));
 for(const k of ['loading','busy','pending','physicalIntent','editor','form','placement','closureForm']){
  S[k]=true;await tick();S[k]=null;
 }
 S.tab='clients';await tick();S.tab='service';
 S.bookingAccess.can_view=false;await tick();S.bookingAccess.can_view=true;
 d.visible(false);await tick();d.visible(true);d.dialog(true);await tick();d.dialog(false);
 d.pointer('pointerdown');await tick();d.pointer('pointerup');await d.wake();
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));await tick();assert.equal(d.tasks.size,0);
 assert.deepEqual(d.stats,before);doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));await tick(0);
 assert.equal(d.x(),190);
 env.navigator.onLine=false;await tick();assert.match(d.line.textContent,/Hors ligne/);
 d.reply(row(5,210));env.navigator.onLine=true;env.dispatchEvent(new Event('online'));await tick(0);
 assert.equal(d.x(),210);assert.doesNotMatch(layout.hint(),/Hors ligne/);
 d.reader(async()=>{throw Error('network')});await tick();const count=d.stats[0];await tick();assert.equal(d.stats[0],count);
 await tick();assert.match(layout.hint(),/interrompue/);d.reply(row(6,215));await d.wake();
 assert.equal(d.x(),215);assert.deepEqual(S.serviceState.closures,['unchanged']);
 await layout.action('layout-open');await layout.action('layout-original');
 assert.equal(d.x(),initial);d.reply(row(7,220));await tick();
 assert(layout.changed());assert.equal(d.x(),initial);assert.equal(d.lock.disabled,true);
 assert.match(d.line.textContent,/changé ailleurs/);await layout.action('layout-lock');assert.equal(d.stats[2],0);
 await layout.action('layout-cancel');assert(layout.active());d.confirm();await layout.action('layout-cancel');
 assert(!layout.active());assert.equal(d.x(),220);assert.equal(d.stats[3],1);
 await layout.action('layout-open');await layout.action('layout-original');d.reply(row(8,null));await tick();
 assert(!layout.changed());await layout.action('layout-lock');assert.equal(d.stats[2],0);assert(!layout.active());
 sync.stop();assert.equal(d.tasks.size,0);
 for(const mutate of [s=>s.seq++,s=>s.readSeq++,s=>s.day='2026-12-24',s=>s.key='other',s=>s.serviceState=reply(),s=>s.busy=true,s=>s.form={}]){
  const c=device();let finish;c.reader(()=>new Promise(r=>{finish=r}));
  const request=c.tick();await c.wake();assert.equal(c.stats[0],1);mutate(c.S);finish(reply(row()));
  await request;assert.equal(c.stats[1],0);assert.equal(c.S.serviceState.service_positions.length,0);c.sync.stop();
 }
 const late=device();let finish;
 late.reader(()=>new Promise(r=>{finish=r}));const request=late.tick();
 late.S.serviceState.service_positions=[row(9,240)];finish(reply(row(8)));await request;
 assert.equal(late.x(),240);assert.equal(late.stats[1],0);late.sync.stop();
 const slow=device();let aborted=false;
 slow.reader(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('timeout'))})));
 const stale=slow.tick();await slow.tick(12000);await stale;assert(aborted);slow.sync.stop();
 const viewer=device();viewer.S.access.can_manage_layouts=false;viewer.reply(row());await viewer.tick();
 assert.equal(viewer.x(),128);assert.equal(viewer.layout.controls(),'');viewer.sync.stop();
 assert.equal(JSON.stringify(data),original);
 console.log('PASS · service, lecture seule, vue Tous, restauration, retard, sessions, permissions, brouillon, conflit, gestes, veille et reprise réseau');
}
run().catch(e=>{console.error(e);process.exitCode=1});
