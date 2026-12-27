'use strict';
// Entirely offline. Verify what may cross the provider boundary and the absence of publishing.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const voice=require('../lib/facebook-voice.cjs');
const {run}=require('../api/facebook-draft.js');
const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'pilot/stopflow-v1-20261117',STOPFLOW_SUPABASE_URL:target,
 OPENAI_API_KEY:'synthetic-only',STOPFLOW_AI_LEDGER_TOKEN:'x'.repeat(64),STOPFLOW_SUPABASE_PUBLIC_KEY:'synthetic-local'};
const job={consent:true,requestId:randomUUID(),ref:'b'.repeat(410),style:'naturel'};
const auth='Bearer synthetic.user.test';
let calls=0,writes=0,mode='';
const fake=async(url,options)=>{
 assert.equal(options.redirect,'error');assert.equal(options.method,'POST');
 const ask=JSON.parse(options.body);calls++;
 if(url===target+'/functions/v1/stopflow-facebook'){
  assert.equal(ask.action,'draft_claim');assert.equal(ask.ref,job.ref);assert.equal(options.headers.authorization,auth);
  assert(!options.body.includes('synthetic-only'));assert.equal(options.headers['x-stopflow-ledger'],env.STOPFLOW_AI_LEDGER_TOKEN);
  if(mode==='denied')return Response.json({error:'denied'},{status:403});
  if(mode==='limit')return Response.json({error:'ai_limit'});
  return Response.json({stage:'reserved',context:{tone:'déçu',tags:[mode==='wrong'?'unknown':'accueil','température des boissons'],raw:'DO_NOT_SEND'},warning:true,sign:true});
 }
 assert.equal(url,'https://api.openai.com/v1/responses');writes++;
 assert.equal(options.headers.authorization,'Bearer synthetic-only');assert(!options.headers['x-stopflow-ledger']);
 for(const v of [auth,job.ref,job.requestId,'DO_NOT_SEND','synthetic-local'])assert(!options.body.includes(v));
 assert.match(ask.input,/accueil/);assert.match(ask.input,/température des boissons/);assert.equal(ask.store,false);
 if(mode==='timeout')throw Error('interrupted');
 if(mode==='error')return Response.json({error:'DO_NOT_SEND'},{status:429});
 return Response.json({status:mode==='truncated'?'incomplete':'completed',output:[{role:'assistant',type:'message',content:[
   {type:'output_text',text:mode==='boilerplate'?'Nous sommes désolés pour votre retour.':mode==='bad'?'Nous vous offrons un repas gratuit.':'Nous sommes désolés pour cet accueil.'}
 ]}]});
};
(async()=>{
 const ask=(j=job,e=env,o=origin)=>run(j,auth,o,e,fake);
 for(const edit of [{variant:99},{variant:'test'},{variant:null},{raw:'client'},{consent:false},{style:'prompt'},{requestId:'bad'},{ref:'bad'}])assert.equal((await ask({...job,...edit})).http,400);
 assert.equal((await ask(job,env,'https://example.invalid')).http,403);
 assert.equal((await ask(job,{...env,VERCEL_ENV:'production'})).http,403);
 assert.equal((await ask(job,{...env,OPENAI_API_KEY:''})).data.error,'ai_disabled');
 assert.equal((await ask(job,{...env,STOPFLOW_FACEBOOK_AI:'disabled'})).data.error,'ai_disabled');
 assert.equal(calls,0);
 for(const s of ['denied','limit','wrong']){mode=s;assert((await ask()).data.error);assert.equal(writes,0)}
 for(const s of ['timeout','truncated','error','bad']){
  const n=writes;mode=s;assert.deepEqual((await ask()).data,{error:'ai_unavailable'});assert.equal(writes,n+1);
 }
 mode='';
 for(const style of ['naturel','court','posé']){
  const r=await ask({...job,style});assert(r.data.warning);
  assert.equal(r.data.draft,(style==='posé'?'Bonjour,\n\n':'')+'Nous sommes désolés pour cet accueil.\n\nL’équipe de L’Union');
 }

 mode='boilerplate';
 const beforeHouse=writes;
 const fallback=await ask({...job,style:'direction'});
 assert.equal(fallback.data.source,'maison');
 assert.equal(new Set([fallback.data.draft,...fallback.data.alternatives]).size,3);
 assert.equal(writes,beforeHouse+1);
 assert(!JSON.stringify(fallback.data).includes('DO_NOT_SEND'));
 mode='';
 const context={tone:'déçu',tags:['accueil','vin chaud'],points:['accueil peu aimable','tasse chaude, chocolat froid','vin chaud peu apprécié']};
 const g={context,formal:true,sign:true,prior:'NOT_FOR_MODEL'};
 const ask0=voice.request(g,'direction',0),ask1=voice.request(g,'direction',1);
 assert.match(ask0.instructions,/« je »/);assert.notEqual(ask0.instructions,ask1.instructions);
 assert.equal(ask0.store,false);assert(!JSON.stringify(ask0).includes('NOT_FOR_MODEL'));
 assert.match(ask0.input,/tasse chaude, chocolat froid/);assert.match(ask0.input,/vin chaud peu apprécié/);
 assert.throws(()=>voice.request({...g,context:{...context,points:['message libre']}},'posé',0));
 const accepted='Je vous présente mes excuses pour cet accueil. Je tiens à ce que chacun se sente bienvenu chez nous.\n\nMême dans une tasse chaude, un chocolat froid reste une déception. Je regrette également que le vin chaud ne vous ait pas plu.';
 assert.equal(voice.render(accepted,g,'direction',0).source,'ia');
 for(const bad of ['Nous sommes désolés pour votre retour.','Nous pouvons en parler plus calmement.',accepted+' Discutons plus calmement.',accepted+' La température des boissons était trop basse.',accepted+' Je suis désolé pour votre commentaire.','Nous prenons bonne note.']){
   const ans=voice.render(bad,g,'direction',0);
   assert.equal(ans.source,'maison');
   for(const t of ['Bonjour,','accueil','tasse','chocolat','vin chaud','Bien à vous','direction'])assert(ans.draft.includes(t),t);
   assert.doesNotMatch(ans.draft,/calmement|température des boissons|pour votre retour|auriez dû/i);
 }
 const praise=voice.render('Nous sommes désolés pour votre retour.',{...g,context:{tone:'satisfait',tags:['lunch'],points:['visites régulières','lunch apprécié']}},'direction',0);
 assert.match(praise.draft,/fidélité/);assert.match(praise.draft,/plat du jour/);assert.doesNotMatch(praise.draft,/désolé|en privé/);
 const short=voice.render('Nous sommes désolés pour votre retour.',{...g,sign:false},'court',0);
 assert(short.draft.split(/\s+/).length<=35);assert(!short.draft.includes('L’Union'));
 console.log('PASS quatre styles, distinction entre deux boissons, contrôle du ton et solution locale identifiée.');
 console.log('PASS IA simulée, consentement, confidentialité, refus, budget et absence de relance.');
})().catch(err=>{console.error(err.message);process.exitCode=1});
