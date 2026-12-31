// Entirely synthetic. No network, stored secrets, metered calls or customer data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {schedule,dispatch,similar,timelines} from '../supabase/functions/_shared/rc-outbox.mjs';
import {deliveries} from '../supabase/functions/_shared/rc-delivery.mjs';
import {fixture} from './google-fixture.mjs';
import {replies} from './google-reply-fixture.mjs';
import clock from '../lib/rc-clock.cjs';
import writer from '../lib/rc-voice.cjs';
import api from '../api/facebook-draft.js';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'pilot/stopflow-v1-20261117',STOPFLOW_SUPABASE_URL:'https://mmrdpyhoawwoplbzqwag.supabase.co',
 OPENAI_API_KEY:'synthetic-only',STOPFLOW_AI_LEDGER_TOKEN:'x'.repeat(64),STOPFLOW_SUPABASE_PUBLIC_KEY:'synthetic-local'};
const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app',auth='Bearer synthetic.user.test';
const sql=async()=>[{}],fb={hash:async()=> 'a'.repeat(64),seal:async(k,l,v)=>v,unseal:async(k,l,v)=>v};
const request=(...items)=>({confirmed:true,spacing:5,items});
async function example(){
 const f=replies(fixture());f.reviews.reviews[1].starRating='TWO';await f.connect('link');
 const who={actor:f.actor,session:f.session,canPublish:true},svc=deliveries({fb,sql,google:f.d});
 const x=(await f.act('history')).preview.items[1],t={channel:'google',ref:x.ref,text:'Merci beaucoup',approved:true,attempt:f.grant.attempt};
 const prepare=x=>svc.prepare(who,x);
 await assert.rejects(schedule(request(t),prepare,()=>{}),/sensitive/);
 const [job]=await schedule(request({...t,care:true}),prepare,rows=>rows);
 assert.equal(f.writes.length,0);
 assert.ok(!job.payload.includes('Très bon lunch'));
 return {f,job:{...job,expires:new Date(Date.now()+3600000)},svc};
}
test('Google • the exact approval runs once and is tied to the review revision',async()=>{
 const {job,f,svc}=await example();
 assert.equal(await svc.deliver(job),'published');
 assert.equal(await svc.deliver(job),'changed');
 assert.equal(f.writes.length,1);assert.equal(f.writes[0].comment,'Merci beaucoup');
});
test('Google • edit, lost rights or changed account cancel the write',async()=>{
 for(const alter of [f=>f.reviews.reviews[1].comment='Avis changé',f=>f.live=false,f=>f.grant.attempt='1'.repeat(64)]){
  const {job,f,svc}=await example();alter(f);
  assert.notEqual(await svc.deliver(job).catch(()=>null),'published');
  assert.equal(f.writes.length,0);
 }
});
test('Facebook • reject a relink, retain the exact approved message, no write on prepare',async()=>{
 let link='page1',writes=[];
 const mock={...fb,enabled:true,secret:'synthetic',link:async()=>link,
  reply:async(sql,w,s,fetcher,task)=>{
   if(task.action==='reply_review')return {stage:'review',ticket:JSON.stringify({can:true,check:'clear',target:'t',important:true,until:Date.now()+1e5})};
   writes.push(task.message);return {state:'published'};
  }};
 const svc=deliveries({fb:mock,sql}),who={actor:'test',session:'session'};
 const t={channel:'facebook',ref:'r'.repeat(60),approved:true,text:'Merci pour ce retour !'};
 await assert.rejects(schedule(request(t),x=>svc.prepare(who,x),()=>{}),/sensitive/);
 const job=await svc.prepare(who,t);job.expires=new Date(Date.now()+1e6);
 link='page2';await assert.rejects(svc.deliver(job),/denied/);assert.equal(writes.length,0);
 link='page1';assert.equal(await svc.deliver(job),'published');assert.deepEqual(writes,[t.text]);
});
test('Batch • no inferred approvals, duplicate text or duplicate review',async()=>{
 const row={text:'Merci à vous',channel:'google',ref:'a'.repeat(80),approved:true};
 const bad=[request({...row,approved:false}),request(row,{...row,ref:'b'.repeat(80)}),request(row,{...row,text:'Bon retour'}),{...request(row),confirmed:false},{...request(row),spacing:1},request(...Array(11).fill(row))];
 let n=0;
 for(const r of bad)await assert.rejects(schedule(r,()=>n++,()=>n++));
 assert.equal(n,0);assert.ok(similar('Merci À VOUS.','merci a vous'));
 assert.ok(similar('Merci pour cette belle visite avec votre famille.','Merci pour cette belle visite avec votre famille !'));
});
test('Worker • expiry, quota and uncertain results pause the rest, no retry',async()=>{
 for(const [reason,expected] of [['quota','quota'],['timeout','uncertain'],['gone','expired'],['stale','changed']]){
  let count=0;let done;
  await dispatch({take:async()=>({expires:new Date(Date.now()+(reason==='gone'?-1:10000))}),
   deliver:async()=>{count++;throw Error(reason)},finish:async(j,v,p)=>{done=[v,p]}},'0'.repeat(64));
  assert.deepEqual(done,[expected,true]);assert.equal(count,reason==='gone'?0:1);
 }
 const rows=timelines(Array(3).fill({state:'waiting',spacing:5,due:1000}),60000,0);
 assert.equal(+new Date(rows[2].due),660000);
});
test('Clock • check-only signals, out-of-origin requests, forged jobs and spacing',async()=>{
 let signals=[],calls=[];
 const send=async(topic,v,o)=>{signals.push({v,o});return {messageId:'demo'}};
 const req=async(url,o)=>{calls.push(JSON.parse(o.body));return Response.json(url.endsWith('-clock')?{ok:true,next:300}:{stage:calls.at(-1).action==='preflight'?'ready':'queued'})};
 const plan=(action,source=origin,env2=env)=>clock.plan({action,confirmed:true},auth,source,env2,send,req);
 assert.equal((await plan('schedule','wrong')).error,'denied');
 assert.equal((await plan('resume',origin,{...env,VERCEL_ENV:'production'})).error,'denied');
 assert.equal(signals.length,0);assert.equal(calls.length,0);
 assert.equal((await plan('probe')).stage,'testing');assert.equal(signals[0].o.delaySeconds,0);
 await clock.wake({...signals[0].v,check:false},env,send,req);assert.equal(calls.length,1);
 await clock.wake(signals[0].v,env,send,req);assert.equal(calls.length,2);assert.equal(signals.length,1);
 assert.equal((await plan('schedule')).stage,'queued');
 await clock.wake(signals[1].v,env,send,req);
 assert.deepEqual(signals.map(s=>s.o.delaySeconds),[0,100,300]);assert.deepEqual(Object.keys(signals[1].v).sort(),['check','id','sig']);
});
test('Writer • simulated examples share the meter, exclude staff notes and respect voice',async()=>{
 const voice={version:2,identity:'Direction',person:'nous',address:'vous',tone:'chaleureux',words:65,lang:'auto',emoji:'jamais',sign:'Quentin',avoid:'ressenti,malentendu',favor:'merci',prompt:'Une seule excuse.',internal:'STAFF_ONLY'};
 const v=writer.profile(voice);assert.equal(v.internal,undefined);assert.equal(writer.finish('Votre ressenti',v),null);
 for(const sample of ['slow','happy','stars']){
  let calls=0;
  const r=await api.run({style:'direction',requestId:crypto.randomUUID(),consent:true,writing:{voice,sample,ordinal:1,intent:'short',language:'nl'}},auth,origin,env,async(url,o)=>{
   calls++;assert.ok(!o.body.includes('STAFF_ONLY'));
   if(url.endsWith('stopflow-replies')){assert.equal(JSON.parse(o.body).action,'sample');return Response.json({stage:'reserved'})}
   const b=JSON.parse(o.body);assert.ok(b.instructions.includes('néerlandais'));assert.ok(b.input.includes('Une seule excuse.'));
   return Response.json({status:'completed',output:[{role:'assistant',type:'message',content:[{type:'output_text',text:'Bedankt voor uw bezoek.'}]}]});
  });
  assert.equal(r.data.draft,'Bedankt voor uw bezoek.\n\nQuentin');assert.equal(calls,2);
 }
});
