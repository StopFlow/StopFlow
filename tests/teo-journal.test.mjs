import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import * as M from '../teo/modele.mjs'
import service from '../lib/teo-journal.cjs'
const env={STOPFLOW_ENVIRONMENT:'development',STOPFLOW_SUPABASE_URL:'https://mmrdpyhoawwoplbzqwag.supabase.co',
 VERCEL_GIT_COMMIT_REF:'pilot/stopflow-v1-20261117',VERCEL_ENV:'preview',STOPFLOW_SUPABASE_PUBLIC_KEY:'public-fixture',
 VERCEL_PROJECT_ID:'fixture',STOPFLOW_VERCEL_PROJECT_ID:'fixture',SF_TEO_JOURNAL_ORIGIN:'https://fixture.vercel.app',
 SF_TEO_JOURNAL_SIGNING_KEY:randomBytes(32).toString('hex')}
const token='Bearer '+randomBytes(32).toString('hex')
const user={action:'list',source:'line'},id=crypto.randomUUID()
const returns=status=>e=>e.status===status
test('périmètre pilote et authentification avant lecture du fournisseur',async()=>{
 let read=0
 const mock=async url=>{read++;assert.match(url,/supabase/);return Response.json({allowed:false})}
 await assert.rejects(service.run({...env,VERCEL_ENV:'production'},token,user,mock),returns(503))
 await assert.rejects(service.run(env,'',user,mock),returns(401))
 await assert.rejects(service.run(env,token,{...user,source:'all'},mock),returns(400))
 await assert.rejects(service.run(env,token,user,mock),returns(403))
 assert.equal(read,1)
})
test('autorisation séparée, aucune clé, aucun jeton ni donnée superflue dans le résultat',async()=>{
 const entries=[{id,source:'line',at:new Date().toISOString(),secs:77,usd:0.23,kind:'table',status:'booked',
   confirmed:true,phone:'+32000000000',receipt:'private-reference',lines:[['hidden']],prompt:'sensitive'}]
 const request=async(url,p)=>{
  const data=JSON.parse(p.body)
  if(url.includes('supabase.co')){
   assert.equal(p.headers.authorization,token)
   return Response.json(data.p_action==='rights'?{owner:true}:{[id]:{booking:'cancelled',state:'done',revision:2}})
  }
  assert.ok(p.headers['x-sf-signature']);assert.ok(!p.headers.authorization);assert.equal(p.redirect,'error')
  return Response.json({rows:entries})
 }
 const out=await service.run(env,token,user,request),r=out.rows[0]
 assert.equal(r.status,'done');assert.equal(r.original,'cancelled');assert.equal(r.booked,false)
 assert.doesNotMatch(JSON.stringify(r),/private-reference|sensitive|hidden|32000000000/)
})
test('note, concurrent et état refusé',async()=>{
 const save={action:'save',revision:0,state:'done',id,memo:'fictif'}
 const conflict=async(url,p)=>{assert.match(url,/supabase/);if(JSON.parse(p.body).p_action==='rights')return Response.json({owner:true});assert.equal(JSON.parse(p.body).p_action,'save');return Response.json({conflict:true})}
 await assert.rejects(service.run(env,token,save,conflict),returns(409))
 await assert.rejects(service.run(env,token,{...save,state:'cancelled'},conflict),returns(400))
 await assert.rejects(service.run(env,token,{...save,memo:'a'.repeat(601)},conflict),returns(400))
})
test('Bruxelles, minuit et fenêtres de 1, 7 et 14 jours',()=>{
 const rows=['2026-12-23T23:01Z','2026-12-23T22:59Z','2026-12-17T23:00Z','2026-12-17T22:59Z','2026-12-10T23:00Z','2026-12-10T22:59Z'].map(at=>M.normalize({at}))
 assert.deepEqual([1,7,14].map(n=>M.records(rows,'2026-12-24',n).length),[1,3,5])
 assert.equal(M.localTime('2026-07-14T22:05:00Z').time,'00:05')
})
test('inconnus exclus des moyennes, zéro réel inclus, suivi distinct du résultat',()=>{
 const s=M.summary([{secs:80,usd:0.4,status:'done',booked:true,party:4},{secs:40,usd:0,status:'todo'},{secs:null,usd:null}])
 assert.deepEqual([s.avg,s.talk,s.cost,s.mean,s.priced,s.booked,s.guests,s.pending],[60,120,0.4,0.2,2,1,4,1])
 assert.equal(M.summary([]).cost,null);assert.equal(M.summary([]).avg,null)
})
test('essais locaux, fermeture et relais sans accès au journal',()=>{
 const s=M.defaults()
 assert.equal(M.route(s,'2026-12-24','11:00'),'holiday')
 assert.equal(M.route(s,'2026-12-31','15:12'),'holiday')
 assert.equal(M.route(s,'2026-12-26','11:00',true),'fallback')
 assert.equal(M.route(s,'2026-12-26','11:45'),'direct')
 assert.equal(M.route(s,'2026-12-26','15:00'),'team')
 assert.equal(M.route(s,'2026-12-26','16:00'),'direct')
 const v={date:'2026-12-26',when:'2026-12-27',time:'13:10',arrival:'19:00',party:4,known:'known',ok:true}
 assert.equal(M.simulate(s,{...v,party:21}).status,'todo')
 assert.equal(M.simulate(s,{...v,when:'2026-12-31'}).status,'closed')
 assert.equal(M.simulate(s,v).status,'booked')
 assert.ok(!('demos' in s))
})

test('les périodes respectent la limite Vapi, même quand les horloges changent',async()=>{
 const dec=Date.parse('2026-12-24T12:15:00Z');
 assert.equal(service.journalWindow(dec).from,'2026-12-10T23:00:00.000Z');
 assert.equal(service.journalWindow(Date.parse('2026-07-14T08:00:00Z')).from,'2026-06-30T22:00:00.000Z');
 assert.equal(service.journalWindow(Date.parse('2026-10-25T22:40:00Z')).clipped,true);
 assert.equal(service.journalWindow(Date.parse('2026-03-29T21:59:59Z')).clipped,false);
 assert.throws(()=>service.journalWindow(dec,'2026-11-18T21:00:00Z'),returns(400));
 assert.throws(()=>service.journalWindow(dec,'2026-12-24T12:20:00Z'),returns(400));
 const req=async(url,p)=>{
  const payload=JSON.parse(p.body)
  if(url.includes('supabase.co'))return Response.json({owner:true})
  const start=Date.parse(payload.from);
  assert.ok(Date.now()-start<14*86400000&&start<Date.now()-12*86400000)
  assert.equal(payload.source,'legacy')
  return Response.json({rows:[]})
 }
 assert.deepEqual((await service.run(env,token,{...user,source:'legacy'},req)).rows,[])
})
test('un suivi ne masque pas une annulation, un rappel ou une création à rapprocher',async()=>{
 let check={},callback=false
 const req=async(url,p)=>{
  if(url.includes('supabase.co'))return Response.json(JSON.parse(p.body).p_action==='rights'?{owner:true}:{[id]:check})
  return Response.json({rows:[{id,source:'line',status:'booked',kind:'table',confirmed:true,callback,at:new Date().toISOString(),party:3}]})
 }
 const read=async()=> (await service.run(env,token,user,req)).rows[0]
 const missing=await read()
 assert.equal(missing.booked,false);assert.equal(missing.status,'todo')
 assert.equal(M.matchesOutcome(missing,'reported'),true)
 assert.equal(M.summary([missing]).reported,1)
 check={booking:'confirmed',covers:3};callback=true
 const live=await read();assert.equal(live.status,'todo');assert.equal(live.booked,true)
 assert.equal(M.summary([live]).guests,3)
 check={booking:'cancelled',state:'done'}
 const cancelled=await read()
 assert.ok(M.matchesOutcome(cancelled,'cancelled')&&M.matchesOutcome(cancelled,'done'))
 assert.equal(M.matchesOutcome(cancelled,'booked'),false)
 assert.equal(M.summary([cancelled]).booked,0)
 const cleaned=M.listEntry({...cancelled,lines:['private'],phone:'private'})
 assert.deepEqual(cleaned,cancelled)
})
test('durée moyenne à la seconde sans arrondir chaque ligne, coûts incomplets et zéro',()=>{
 const r=M.summary([{secs:40.9,usd:.106},{secs:69.6,usd:.1545},{secs:null,usd:null}])
 assert.equal(r.avg,55);assert.equal(r.talk,111);assert.equal(r.priced,2)
 assert.equal(r.cost,.2605);assert.equal(M.duration(59.99),'01:00')
 assert.equal(M.duration(null),'—')
})
test('lecture seule, frais et conversation sont filtrés séparément avant livraison',async()=>{
 const rights={journal:true}, detail={action:'detail',source:'line',id,costs:true,owner:true}
 let hits=0
 const mock=async(url,p)=>{
  const data=JSON.parse(p.body)
  if(url.includes('supabase'))return Response.json(data.p_action==='rights'?rights:{[id]:{memo:'privé',booking:'confirmed',covers:3}})
  hits++
  return Response.json({rows:[{source:'line',id,kind:'table',status:'booked',phone:'+32000000000',usd:0.65,caller:'+32000000000',note:'libre 32000000000',lines:[['Client','conversation']],name:'Test'}]})
 }
 const ask=async body=>service.run(env,token,body,mock)
 for(const q of [{...user,source:'web'}, {...user,source:'exercise'}, {action:'save',id,state:'done',memo:'',revision:0},
  {action:'team'},{action:'grant'},{action:'review'},{action:'practice',consent:true},{action:'result'},{action:'rate'},{action:'exercises'}])await assert.rejects(ask(q),returns(403))
 assert.equal(hits,0)
 for(const q of [user,detail]){
  const r=(await ask(q)).rows[0];assert.equal(r.booked,true);assert.equal(r.caller,'••• •• 0000')
  assert.doesNotMatch(JSON.stringify(r),/32000000000|privé|libre|conversation|usd|0\.65|phone|lines|memo/)
 }
 rights.conversation=true
 assert.equal((await ask(detail)).rows[0].phone,'+32000000000')
 assert.ok(!('usd' in (await ask(detail)).rows[0]))
 rights.conversation=false;rights.costs=true
 const r=(await ask(detail)).rows[0];assert.equal(r.usd,.65);assert.ok(!r.phone&&!r.lines)
 rights.journal=false
 await assert.rejects(ask(user),returns(403))
})
test('un retrait pendant la lecture empêche la livraison et les droits les plus larges restent explicites',async()=>{
 let allowed=true
 const mock=async url=>{
   if(url.includes('supabase'))return Response.json({journal:allowed})
   allowed=false
   return Response.json({rows:[]})
 }
 await assert.rejects(service.run(env,token,user,mock),returns(403))
 const admin=async()=>Response.json({owner:true})
 await assert.rejects(service.run(env,token,{action:'grant',id,revision:0,conversation:false,costs:true,training:true,journal:false},admin),returns(400))
})
test('entraînement sans lecture client, consentement, quota et budget masqué',async()=>{
 const ticket=crypto.randomUUID(),proof='b'.repeat(64),channel='wss://api.vapi.ai/'+id+'/transport'
 let limited=false,starts=0
 const request=async(url,p)=>{
  const q=JSON.parse(p.body)
  if(url.includes('supabase'))return Response.json(({rights:{training:true},begin:limited?{limited:true}:{ticket},link:{ok:true},result:{callId:id,proof}})[q.p_action])
  assert.equal(p.headers['x-sf-purpose'],'practice')
  if(q.intent==='start'){starts++;assert.deepEqual(q,{intent:'start',ticket});return Response.json({callId:id,proof,channel,usd:200})}
  return Response.json({ended:true,lines:[],usd:30})
 }
 const ask=body=>service.run(env,token,body,request)
 await assert.rejects(ask(user),returns(403))
 await assert.rejects(ask({action:'practice'}),returns(400))
 assert.deepEqual(await ask({action:'practice',consent:true,customer:'x'}),{ticket,channel})
 limited=true
 await assert.rejects(ask({action:'practice',consent:true}),returns(429))
 assert.equal(starts,1)
 assert.deepEqual(await ask({action:'result',ticket,costs:true}),{ended:true,lines:[]})
})
test('accueil sans donnée de contact, conversation ni coût, soumis au droit journal',async()=>{
 const action={action:'summary',source:'line'}
 let journal=false,reads=0
 const mock=async(url,p)=>{
  if(url.includes('supabase.co')){
   if(JSON.parse(p.body).p_action==='rights')return Response.json({owner:false,journal})
   return Response.json({[id]:{state:'done'}})
  }
  reads++
  return Response.json({rows:[id,crypto.randomUUID()].map(id=>({
   id,source:'line',at:new Date().toISOString(),callback:true,caller:'privé',note:'confidentielle',usd:0.3
  })),next:'later'})
 }
 await assert.rejects(service.run(env,token,action,mock),returns(403))
 assert.equal(reads,0)
 journal=true
 await assert.rejects(service.run(env,token,{...action,source:'web'},mock),returns(400))
 assert.deepEqual(await service.run(env,token,action,mock),{todo:1,partial:true})
 assert.equal(reads,1)
})
