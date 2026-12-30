'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {model,report,period,fold,matches}=require('../stopflow-136-purchases.js')
const asof='2026-12-30'
const line=(day,price,qty=1,no=day,kind='invoice',phase='applied',basis='HT',unit='kg',pack=1)=>
 [day,no,price,pack,unit,basis,qty,kind,phase,false,'doc-'+no]
const start=line('2026-01-03',10,3),finish=line('2026-12-20',12,4)
function offer(id,h=[start,finish],credit=[],v='a',dep='cuisine',ref='shared'){
 return [id,'Article '+id,dep,'kg',null,v,ref,'kg',1,12,finish[0],'HT','Libellé conservé',null,h,v+id,true,'EUR',null,credit]
}
function build(...rows){
 const vendors=['a','b'].map(id=>[id,'Société '+id,true,['cuisine','salle'],true,'Contact école'])
 return model({asof,services:['cuisine','salle'],vendors,rows})
}
test('Recherche, références identiques et offres multiples sans rapprochement implicite',()=>{
 const b=build(offer('x'),offer('x',undefined,[],'b'),offer('y'))
 assert(matches('ECOLE societe x',b.articles[0].key))
 assert(matches('CO2',fold('CO₂ pour la salle')))
 assert(!matches('société absente',b.articles[0].key))
 assert.equal(b.articles[0].peers.length,2)
 assert.equal(b.articles[2].peers.length,1)
 assert.equal(b.articles[0].shared,true)
 assert.equal(b.vendors[0].bills.length,2)
 assert.equal(b.vendors[1].list.length,1)
})
test('Dates civiles, année bissextile et bornes réelles de la comparaison',()=>{
 assert.equal(period('2024-02-29').start,'2023-03-01')
 assert.throws(()=>period('2026-02-29'))
 assert.deepEqual(period(asof),{start:'2025-12-31',day:asof,early:'2026-01-29',late:'2026-12-01',vol:'2026-01-01'})
 for(const h of [[start],[line('2026-01-30',10),finish],[start,line('2026-11-30',12)],[start,line('2026-12-31',12)],[line(null,10),finish],[line('2025-12-30',10),finish]]){
  assert.equal(report(build(offer('x',h)),asof).entries.length,0)
 }
})
test('Les bons validés figurent sur le graphique. Seules les factures comparables alimentent le bilan',()=>{
 const draft=line(asof,30,1,'d','delivery','draft')
 draft[9]=true
 const h=[start,line('2026-12-05',20,1,'a','delivery'),line('2026-12-12',20,1,'b','invoice','applied','TTC'),
  line('2026-12-18',1,1,'c','invoice','applied','HT','piece'),line('2026-12-20',40,1,'g','invoice','applied','HT','kg',4),draft]
 const b=build(offer('x',h))
 assert.equal(b.articles[0].draft,true)
 assert.equal(b.articles[0].trend.length,2)
 assert.equal(b.articles[0].bill.length,1)
 assert.equal(b.articles[0].h.length,6)
 assert.equal(report(b,asof).entries.length,0)
})
test('Les retours identifiés réduisent le surcoût au prix retourné et le volume simulé',()=>{
 const credit=[['2026-12-23','ret',1,12,1,'kg','credit']]
 const b=build(offer('x',[start,finish],credit),offer('y',[start,line(finish[0],8)],[],'b','salle'))
 const r=report(b,asof,'cuisine')
 assert.equal(r.invoiced,1)
 assert.equal(r.up[0].pct,20)
 assert.equal(r.up[0].qty,6)
 assert.equal(r.total('obs'),6)
 assert.equal(r.total('sim'),12)
 assert.equal(report(b,asof,'salle').down.length,1)
 assert.equal(report(b,asof,'salle').total('obs'),null)
})
test('Tarif contradictoire à une borne exclu. Doublons et quantités manquantes ne valent jamais zéro',()=>{
 const a=offer('a',[start,finish,line(finish[0],13)])
 const b=offer('b',[start,finish,finish]),c=offer('c',[start,line(finish[0],13,null)])
 const bb=build(a,b,c),r=report(bb,asof)
 assert(bb.articles[0].amb)
 assert(bb.articles[1].dup&&!bb.articles[1].amb)
 assert.equal(r.entries.length,2)
 assert.equal(r.priced.length,0)
 assert.equal(r.total('sim'),null)
})
test('Les montants des vingt hausses sont limités à la même sélection',()=>{
 const rows=Array.from({length:24},(_,i)=>offer('p'+i,[start,line(finish[0],10+i)]))
 const b=build(...rows),r=report(b,asof)
 assert.equal(r.up.length,23)
 assert.equal(r.flat.length,1)
 assert.equal(r.top.length,20)
 assert.equal(r.priced[19].delta,4)
 assert.equal(r.total('obs'),270)
 assert.equal(r.total('sim'),4*270)
})

// Exercise the browser controller with explicit server replies, without real accounts or a network.
function reader(){
 const vm=require('node:vm'),fs=require('node:fs')
 const c={clock:0,window:{}}
 vm.runInNewContext('Date.now=()=>clock;\n'+fs.readFileSync(require.resolve('../stopflow-136-purchases.js'),'utf8'),c)
 const op={actor:'A',dep:'cuisine',tab:'articles'}
 const log=[],requests=[]
 const driver=c.window.stopflowPurchases.create({
  op,actor:()=>op.actor,allowed:()=>true,
  read(previous){return new Promise(finish=>requests.push({previous,finish}))},
  refresh(){log.push('render')},restore(){log.push('fallback')}
 })
 const next=()=>new Promise(resolve=>setImmediate(resolve))
 const visit=async(force=false)=>{driver.reset(force);driver.prepare();driver.prepare();await next();return requests[requests.length-1]}
 const reply=async(request,stamp='one',services=['cuisine'])=>{
  request.finish({data:{stamp,book:{services,asof,vendors:[],rows:[]}}})
  await next()
 }
 return {driver,log,requests,visit,reply,next,op,c}
}
test('Achats · une seule lecture et confirmation obligatoire à chaque retour, même en mémoire',async()=>{
 const {log,requests,visit,reply,next,c}=reader()
 const first=await visit()
 assert.equal(first.previous,null)
 assert.equal(requests.length,1)
 await reply(first)
 const second=await visit()
 assert.equal(second.previous,'one')
 assert.deepEqual(log,['render'])
 second.finish({data:{unchanged:true,stamp:'one'}})
 await next()
 assert.deepEqual(log,['render','render'])
 const changed=await visit()
 await reply(changed,'two')
 const fresh=await visit()
 assert.equal(fresh.previous,'two')
 await reply(fresh,'two')
 c.clock=180001
 const expired=await visit()
 assert.equal(expired.previous,null)
 await reply(expired)
 assert.equal((await visit(true)).previous,null)
})
test('Achats · refus, réponse incohérente et service manquant ne réaffichent aucun résultat antérieur',async()=>{
 for(const bad of [{error:{code:'42501'}},{data:{unchanged:true,stamp:'wrong'}},{data:{book:{asof,services:['salle'],rows:[],vendors:[]},stamp:'new'}}]){
  const {driver,log,visit,reply,next}=reader()
  await reply(await visit())
  const again=await visit()
  again.finish(bad)
  await next()
  assert.equal(driver.failed,true)
  assert.deepEqual(log,['render','fallback'])
  assert.equal((await visit()).previous,null)
 }
})
test('Achats · changement de profil, réponse tardive et brouillon',async()=>{
 const {driver,log,op,visit,reply}=reader()
 await reply(await visit())
 const old=await visit()
 op.actor='B'
 const active=await visit()
 assert.equal(active.previous,null)
 await reply(old,'late')
 assert.deepEqual(log,['render'])
 await reply(active,'current')
 assert.deepEqual(log,['render','render'])
 op.dep='salle'
 assert.equal((await visit()).previous,null)
 op.form={kind:'product'}
 driver.reset()
 assert.equal(driver.prepare(),false)
})
