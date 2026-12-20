'use strict';
// Synthetic layout only. No database or browser required.
const test=require('node:test'), assert=require('node:assert/strict');
const M=require('../stopflow-093-service-model.js');
const day='2026-12-20';
const row=(id,ids,extra={})=>({id,contact_name:'Même nom',member_table_ids:ids,status:'confirmed',
 starts_at:day+'T12:00:00+01:00',...extra});
const makeZone=(positions=[0,125,250,375])=>({
 tables:positions.map((_,i)=>({id:i+1,shape:'square'})),
 elements:positions.map((x,i)=>({kind:'table',table_id:i+1,x,y:0,width:82,height:80,rotation:0}))
});
const plan=(rows,service='tous',z=makeZone())=>M.servicePlan(z,rows,day,service);
const pairs=p=>p.links.map(l=>[l.from,l.to]);
test('Une réservation manuelle suit ses tables voisines, indépendamment de l’ordre reçu',()=>{
 const rows=[row('a',[4,3,1,2])],z=makeZone(),copy=structuredClone({rows,z});
 const p=plan(rows,'midi',z);
 assert.deepEqual(pairs(p),[[1,2],[2,3],[3,4]]);
 assert.equal(new Set(p.links.map(l=>l.tone)).size,1);
 assert.deepEqual({rows,z},copy);
});
test('Deux fiches de même nom et deux tables libres ne créent aucun jumelage',()=>{
 const p=plan([row('a',[1]),row('b',[2]),row('c',[]),row('d',[1,1])]);
 assert.deepEqual(p.links,[]);
 assert.equal(p.assignments.get(1).length,2);
});
test('La limite belge de 16 h 30 sépare les groupes et une table peut servir deux fois',()=>{
 const rows=[row('soir',[2,3],{starts_at:day+'T15:30:00Z'}),row('midi',[1,2],{starts_at:day+'T15:29:00Z'})];
 const both=plan(rows);
 assert.deepEqual(pairs(both),[[1,2],[2,3]]);
 assert.notEqual(both.links[0].tone,both.links[1].tone);
 assert.deepEqual(both.assignments.get(2).map(b=>b.id),['midi','soir']);
 assert.deepEqual(pairs(plan(rows,'midi')),[[1,2]]);
 assert.deepEqual(plan(rows,'soir').links,[both.links[1]]);
});
test('Une arrivée conserve la corde, un départ ou une annulation la retire',()=>{
 const rows=[row('a',[1,2],{presence_state:'arrived'}),row('b',[2,3],{status:'cancelled'}),
  row('c',[3,4],{presence_state:'departed'}),row('d',[1,4],{starts_at:'2026-12-20T23:10:00Z'})];
 assert.deepEqual(pairs(plan(rows)),[[1,2]]);
 rows[0].presence_state='departed';
 assert.deepEqual(plan(rows).links,[]);
});
test('Le plan exclut les tables absentes, non positionnées ou archivées',()=>{
 const z=makeZone();z.tables.pop();z.elements[2].x=null;
 assert.deepEqual(pairs(plan([row('a',[1,2,3,4,5])],'tous',z)),[[1,2]]);
 assert.deepEqual(plan([row('a',[1,3,4,5])],'tous',z).links,[]);
});
test('Le tracé contourne une table tierce au lieu de la faire passer pour un membre',()=>{
 const p=plan([row('a',[1,3])]);
 assert.deepEqual(pairs(p),[[1,3]]);
 assert(p.links[0].points.some(pt=>pt.y<0||pt.y>80));
 assert.equal(p.assignments.get(2).length,0);
});
test('Une boucle latérale garde le lien visible entre deux tables serrées',()=>{
 const p=plan([row('a',[1,2])],'tous',makeZone([0,89]));
 assert(p.links[0].points.some(pt=>pt.y<0||pt.y>80));
});
test('Les attaches suivent les tables rondes et pivotées',()=>{
 const z=makeZone([0,150]);
 z.tables[0].shape='round';z.elements[0].width=100;z.elements[1].rotation=90;
 const [start,end]=plan([row('a',[1,2])],'midi',z).links[0].points;
 assert.equal(start.x,100);assert.equal(end.x,151);
});
