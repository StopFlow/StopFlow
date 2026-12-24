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
   return Response.json(data.p_action==='access'?{allowed:true}:{[id]:{booking:'cancelled',state:'done',revision:2}})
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
 const conflict=async(url,p)=>{assert.match(url,/supabase/);assert.equal(JSON.parse(p.body).p_action,'save');return Response.json({conflict:true})}
 await assert.rejects(service.run(env,token,save,conflict),returns(409))
 await assert.rejects(service.run(env,token,{...save,state:'cancelled'},conflict),returns(400))
 await assert.rejects(service.run(env,token,{...save,memo:'a'.repeat(601)},conflict),returns(400))
})
test('Bruxelles, minuit et fenêtres de 1, 7 et 30 jours',()=>{
 const rows=['2026-12-23T23:01Z','2026-12-23T22:59Z','2026-12-17T23:00Z','2026-12-17T22:59Z','2026-11-24T23:00Z','2026-11-24T22:59Z'].map(at=>M.normalize({at}))
 assert.deepEqual([1,7,30].map(n=>M.records(rows,'2026-12-24',n).length),[1,3,5])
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
