'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setup,actor}=require('./fixtures/recipe-db.cjs');

test('Transmissions entre équipes et gestion des réparations en PostgreSQL isolé',async t=>{
 const {db,use}=await setup();
 t.after(()=>db.close());
 const rpc=async(action,kind,data={})=>(await db.query('select public.pilot_journal($1,$2) data',
   [action,JSON.stringify({...data,kind})])).rows[0].data;
 const book=data=>rpc('list','journal',data);
 const create=data=>rpc('create','journal',data);
 const repairs=data=>rpc('list','repairs',data);
 const denied=p=>assert.rejects(p,{code:'42501'});
 const {today}=await book();
 const date=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
 const both={id:actor(110),team:'both',day:today,body:'Préparer les tables.',urgent:true};
 const bad={...both,id:actor(111)};
 const panne={id:actor(200),team:'salle',equipment:'Moulin',location:'Bar',body:'Intermittent'};
 await t.test('Aucune attribution automatique au collaborateur, aucun accès direct ou anonyme',async()=>{
   await use(2);await denied(book());await denied(create(both));await denied(repairs());
   await use(1);
   for(const table of ['entries','events','reads'])await denied(db.query('select * from private.sf141_'+table));
   await use(null);await denied(book());
   await db.exec('reset role');
   await db.query("insert into public.profiles values ($1,'employe',true)",[actor(4)]);
   for(const [n,key,scope] of [[2,'journal.use','cuisine'],[3,'journal.use','cuisine'],[4,'journal.use','salle'],[4,'repairs.use','salle']]){
     await db.query('insert into public.profile_permissions values($1,$2,$3)',[actor(n),key,scope]);
   }
   for(const scope of ['global','nettoyage'])await assert.rejects(db.query("insert into public.profile_permissions values($1,'journal.use',$2)",[actor(2),scope]),{code:'23514'});
   await use(3);await denied(book());
 });
 await t.test('Destinataires, isolation des notes, refus des entrées invalides et double envoi',async()=>{
   await use(2);
   await denied(create({...bad,team:'salle'}));
   for(const data of [{body:' \n '},{body:'a'.repeat(2001)},{day:date(-1)},{day:null}])
     await assert.rejects(create({...bad,...data}),{code:'22023'});
   await create(both);await create(both);
   await assert.rejects(create({...both,body:'autre'}),{code:'40001'});
   await create({...bad,team:'cuisine'});assert.equal((await book()).total,2);
   await use(4);
   const v=await book();assert.equal(v.total,1);assert.equal(v.unread,1);
   assert.equal(v.rows[0].id,both.id);assert.equal(v.rows[0].reads.length,0);assert(!JSON.stringify(v).includes(actor(2)));
   await denied(rpc('read','journal',bad));
   await denied(rpc('change','journal',{...bad,revision:1,state:'done'}));
   await denied(book({team:'cuisine'}));
 });
 await t.test('Lu par personne, clôture commune, conflit de révision et réouverture',async()=>{
   await rpc('read','journal',both);await rpc('read','journal',both);
   const v=await book();assert.equal(v.rows[0].reads.length,1);assert.equal(v.unread,0);assert.equal(v.active,1);
   await use(1);assert.equal((await book({filter:'unread'})).total,2);
   const close={id:both.id,revision:1,state:'done'};
   await rpc('change','journal',close);await assert.rejects(rpc('change','journal',close),{code:'40001'});
   await use(2);assert.equal((await book({filter:'closed'})).total,1);
   await rpc('change','journal',{...close,state:'open',revision:2});
   assert.equal((await book()).active,2);
 });
 await t.test('Date belge, demain, après-demain et maintien des notes en retard',async()=>{
   for(const n of [1,2])await create({...both,day:date(n),id:actor(111+n),shift:'lunch'});
   assert.equal((await book()).future,2);
   assert.equal((await book({filter:'day',day:date(2)})).rows[0].shift,'lunch');
   await db.exec("reset role; update private.sf141_entries set day=day-1 where day<=(now() at time zone 'Europe/Brussels')::date");
   await use(4);assert.equal((await book()).active,1);
   await use(1);assert.equal((await book({filter:'future'})).total,2);
 });
 await t.test('Consultation, signalement et suivi des pannes restent distincts',async()=>{
   await use(4);
   await rpc('create','repairs',panne);
   assert.equal((await book()).repairs,1);
   const progress={id:panne.id,state:'progress',revision:1,comment:'Pièce en commande',handler:'Atelier',due:date(2)};
   await denied(rpc('change','repairs',progress));await denied(rpc('read','journal',panne));
   await use(2);assert.equal((await book()).repairs,0);await denied(repairs());await denied(rpc('history','repairs',panne));
   await db.exec('reset role');
   await db.query("insert into public.profile_permissions values($1,'repairs.manage','salle')",[actor(4)]);
   await use(4);await assert.rejects(rpc('change','repairs',{...progress,comment:'  '}),{code:'22023'});
   await rpc('change','repairs',progress);assert.equal((await repairs()).progress,1);
   const current=(await repairs()).rows[0];assert.equal(current.due,date(2));assert.equal(current.handler,'Atelier');
   await rpc('change','repairs',{...progress,state:'done',revision:2,comment:'Pièce remplacée'});
   assert.equal((await book()).repairs,0);
   assert.equal((await repairs({filter:'closed'})).rows[0].due,null);
   await rpc('change','repairs',{...progress,state:'open',revision:3,comment:'Nouvel arrêt'});
   assert.equal((await book()).repairs,1);
   const {events}=await rpc('history','repairs',panne);
   assert.deepEqual(events.map(x=>x.state),['open','done','progress']);
   assert(!JSON.stringify(events).includes(actor(4)));
 });
 await t.test('Pagination sans doublons, retrait du droit en cours de session',async()=>{
   for(let i=0;i<32;i++)await create({...both,id:actor(300+i)});
   const a=await book(),b=await book({page:1});
   assert.equal(a.rows.length,30);
   assert.equal(new Set([...a.rows,...b.rows].map(x=>x.id)).size,a.total);
   await db.exec('reset role');
   await db.query("delete from public.profile_permissions where profile_id=$1 and permission_key='journal.use'",[actor(4)]);
   await use(4);await denied(book());await denied(rpc('read','journal',both));assert.equal((await repairs()).total,1);
 });
});
