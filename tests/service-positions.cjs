'use strict';
const assert=require('node:assert/strict');
const M=require('../stopflow-093-service-model.js'),P=require('../stopflow-126-service-layout.js');
const data=structuredClone(require('./fixtures/service-saved-plan.json').data);
const z=M.zones(data)[0],id=n=>z.tables.find(t=>t.label===String(n)).id,day='2026-12-23';
const row=(n,ids)=>({id:String(n),status:'confirmed',starts_at:day+'T12:00:00+01:00',member_table_ids:ids.map(id),covers:8});
const rows=[row(1,[2,3,4]),row(2,[1,7,8,9,10]),row(3,[30,31,32,33])];
const before=JSON.stringify({data,rows});
const plan=elements=>M.servicePlan({...z,elements},rows,day,'midi');
const base=M.serviceElements(z.elements),start=plan(base);
assert.equal(start.links.length,9);
assert(P.target(z,base,id(2),243,256,true).blocked);
assert(!P.target(z,base,id(2),128,412,true).blocked);
assert.equal(P.target(z,base,id(2),-10,250,false).x,0);
assert.equal(P.target(z,base,id(3),-10,250,false).x,14);
// The first row from the dining room feedback, with 5 and 6 already moved away.
const view={left:-117,top:-17,right:1217,bottom:677};
const placed=new Map([[id(5),{x:88,y:339}],[id(6),{x:305,y:335}]]);
const current=()=>M.serviceElements(P.apply(z,placed));
const group=[7,8,9,10,1];
for(const [i,n] of group.entries()){
 const q=P.target(z,current(),id(n),i?view.left+14+90*i:-500,-200,true,view);
 assert(!q.blocked);assert.equal(q.x,view.left+14+90*i);assert.equal(q.y,view.top+13);
 placed.set(id(n),{x:q.x,y:q.y});
}
const aligned=current();
assert.equal(plan(aligned).links.length,start.links.length);
assert.deepEqual(plan(aligned).assignments,start.assignments);
assert(P.target(z,aligned,id(1),430,60,false,view).blocked);
const one=aligned.find(e=>e.table_id===id(1));
assert(one.x+one.width<428);
const bounds=P.target(z,aligned,id(7),9999,9999,false,view);
assert.equal(bounds.x+68,view.right);assert.equal(bounds.y+67,view.bottom);
assert.equal(P.target(z,base,id(7),-9999,-9999,false,{left:-4000,top:-4000,right:4000,bottom:4000}).x,-z.width);
const record={room_id:z.room.id,period:'midi',layout_id:z.layout.id,layout_version:z.layout.version,revision:1,positions:[{table_id:id(2),x:128,y:412}]};
const state={position_day:day,service_positions:[record],hidden_plans:[]};
const S={key:'fixture',seq:1,period:'tous',day,est:z.room.establishment_id,plan:z.room.id,data,rows,tab:'service',access:{can_manage_layouts:true},bookingAccess:{can_view:true},serviceState:state};
let sent=[],conflict=true;
const controller=P.connect({S,M,current:()=>true,render:()=>{},refresh:async()=>{},ask:async()=>true,rpc:async(n,a)=>{sent.push({n,a});if(conflict)throw {code:'40001'};return {revision:2}}});
async function check(){
 assert.deepEqual(controller.decorate(z).elements,base);
 await controller.action('layout-open');assert(controller.choosing());assert(!controller.active());
 await controller.action('layout-midi');assert(controller.active());
 const redistributed=controller.decorate(z).elements,updated=plan(redistributed);
 assert.notDeepEqual(updated.links,start.links);assert.deepEqual(updated.assignments,start.assignments);
 assert.equal(updated.links.length,9);
 assert(!P.positions(z,{...record,layout_version:99}).size);
 await controller.action('layout-original');assert(controller.changed());assert.deepEqual(controller.decorate(z).elements,base);
 await controller.action('layout-undo');assert.deepEqual(controller.decorate(z).elements,redistributed);
 await controller.action('layout-original');await controller.action('layout-lock');
 assert(controller.active());assert.match(controller.hint(),/changé/);assert(!S.busy);
 await controller.action('layout-cancel');assert(!controller.active());assert.deepEqual(controller.decorate(z).elements,redistributed);
 S.period='soir';assert.deepEqual(controller.decorate(z).elements,base);
 S.period='midi';S.day='2026-12-24';assert.deepEqual(controller.decorate(z).elements,base);
 S.day=day;S.access.can_manage_layouts=false;await controller.action('layout-open');assert(!controller.active());
 S.access.can_manage_layouts=true;conflict=false;
 await controller.action('layout-open');await controller.action('layout-original');await controller.action('layout-lock');
 assert(!controller.active());assert.deepEqual(controller.decorate(z).elements,base);
 assert.equal(sent.length,2);
 for(const {n,a} of sent){
  assert.equal(n,'reservations_service_positions_save');assert.equal(a.p_revision,1);assert.equal(a.p_day,day);
  assert.deepEqual(a.p_positions,[]);assert.equal(a.p_period,'midi');
 }
 assert.equal(JSON.stringify({data,rows}),before);
 const extreme={...record,positions:P.entries(placed)};state.service_positions=[extreme];
 await controller.action('layout-open');
 const extended=controller.decorate(z);assert.deepEqual(extended.elements,aligned);
 assert(extended.frame.x<view.left&&extended.frame.y<view.top);await controller.action('layout-lock');
 assert.equal(sent.length,2);
 console.log('PASS · 4 bords, alignement 7/8/9/10/1, retrait, réouverture, 3 groupes, 9 cordons, accès, chevauchement, plan initial, conflit, séparation des services et des dates');
}
check().catch(err=>{console.error(err);process.exitCode=1});
