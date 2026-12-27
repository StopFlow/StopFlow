'use strict';
// A synthetic writer, a fake ledger and a fake AI. The stub accepts no other route.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {run}=require('../api/facebook-draft.js');
const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'pilot/stopflow-v1-20261117',STOPFLOW_SUPABASE_URL:target,
 OPENAI_API_KEY:'synthetic-only',STOPFLOW_AI_LEDGER_TOKEN:'x'.repeat(64),STOPFLOW_SUPABASE_PUBLIC_KEY:'synthetic-local'};
const job={consent:true,requestId:randomUUID(),ref:'b'.repeat(410),operation:'proofread',text:'Nous somme ravis de votre visite !'};
const auth='Bearer synthetic.user.test';
let checks=0;
async function test(changes,suggestion,expected,mode='ok',calls=2){
 const input={...job,...changes};const log=[];
 const fake=async(url,o)=>{
  log.push([url,o]);if(log.length===1)return Response.json(mode==='blocked'?{error:'ai_limit'}:{stage:'reserved',private_note:'NE-PAS-TRANSMETTRE',warning:true});
  if(mode==='timeout')throw Error('offline');
  return Response.json({status:mode==='truncated'?'incomplete':'completed',output:[{role:'assistant',type:'message',content:[{type:'output_text',text:suggestion}]}]});
 };
 const {data}=await run(input,auth,origin,env,fake);
 assert.equal(log.length,calls);
 if(calls){
  assert.equal(log[0][0],target+'/functions/v1/stopflow-facebook');
  assert.deepEqual(JSON.parse(log[0][1].body),{action:'draft_claim',ref:job.ref,requestId:job.requestId,consent:true});
 }
 if(calls===2){
  const [url,o]=log[1];assert.equal(url,'https://api.openai.com/v1/responses');
  const body=JSON.parse(o.body);assert.equal(body.store,false);assert.equal(body.input,input.text);
  assert(!o.headers['x-stopflow-ledger']);assert.equal(o.headers.authorization,'Bearer synthetic-only');
  for(const item of ['NE-PAS-TRANSMETTRE',auth,job.ref,job.requestId,'synthetic-local'])assert(!o.body.includes(item));
 }
 if(expected==='valid')assert.deepEqual(data,{source:'correction',draft:suggestion,warning:true});
 else assert.deepEqual(data,{error:expected});
 checks++;
}
(async()=>{
 for(const bad of [{consent:false},{style:'court'},{operation:'rewrite'},{text:''},{text:'a'.repeat(1201)},{text:'test@exemple.be'},{text:'Bonjour 0498 12 34 56'},{text:'Test https://example.org'},{text:'<b>Oui</b>'},{review:'SECRET'},{text:'A\u0000B'}])await test(bad,'','invalid','ok',0);
 await test({},'','ai_limit','blocked',1);
 await test({},'','ai_unavailable','timeout');
 await test({},'Merci','correction_unsafe','truncated');
 for(const [text,s] of [
 [job.text,'Nous sommes ravis de votre visite !'],
 ['Merci, le plat étais à 31 €.\n\nLa direction','Merci, le plat était à 31 €.\n\nLa direction'],
 ['Merci pour ta visite 😊','Merci pour ta visite 😊'],
 ['Je suis désolé pour ce retar.','Je suis désolé pour ce retard.'],
 ['C’est gentil, a demain !','C’est gentil, à demain !'],
 ['Merci !','Merci !']])await test({text},s,'valid');
 for(const [text,s] of [
 ['Il était à 31 € hier.','Il était à 32 € hier.'],
 ['Je ne peux pas le confirmer.','Je peux le confirmer.'],
 ['Je le confirme.','Nous le confirmons.'],
 ['Voici notre lunch du jour.','Voici notre lunch du jour gratuit.'],
 [job.text,'Je vous rembourse le repas.'],
 [job.text,'Nous sommes ravis de votre visite ! 😊'],
 [job.text,'Nous sommes ravis de votre visite ! https://x.be'],
 [job.text,'Nous sommes ravis de votre visite ! Appelle le 0412121212'],
 [job.text,'']])await test({text},s,'correction_unsafe');
 console.log('PASS',checks,'scénarios de correction, accords, sens, données, limites, consentement et panne.');
})().catch(err=>{console.error(err);process.exitCode=1});
