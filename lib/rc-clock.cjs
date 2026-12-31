'use strict';
const {randomUUID,createHmac,timingSafeEqual}=require('node:crypto');
const origin='https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const endpoint='https://mmrdpyhoawwoplbzqwag.supabase.co/functions/v1/stopflow-replies';
const topic='stopflow-pilot-replies';
const enabled=e=>e.VERCEL_ENV==='preview'&&e.VERCEL_GIT_COMMIT_REF==='pilot/stopflow-v1-20261117'&&
  e.STOPFLOW_SUPABASE_URL+'/functions/v1/stopflow-replies'===endpoint&&!!e.STOPFLOW_SUPABASE_PUBLIC_KEY&&/^[\w-]{64}$/.test(e.STOPFLOW_AI_LEDGER_TOKEN||'');
const proof=(e,id,check)=>createHmac('sha256',e.STOPFLOW_AI_LEDGER_TOKEN).update('rc-clock/v1/'+id+'/'+check).digest('hex');
async function signal(send,env,seconds,check=false){
 const id=randomUUID(),sig=proof(env,id,check);
 const out=await send(topic,{id,check,sig},{delaySeconds:seconds,retentionSeconds:Math.max(900,seconds+600),idempotencyKey:id});
 if(!out?.messageId)throw Error('queue');
}
async function wake(input,env,send,request=fetch){
 if(!enabled(env)||typeof input?.id!=='string'||input.id.length!==36||typeof input.check!=='boolean'||!/^[a-f0-9]{64}$/.test(input.sig||''))return;
 if(!timingSafeEqual(Buffer.from(proof(env,input.id,input.check)),Buffer.from(input.sig)))return;
 const r=await request(endpoint+'-clock',{method:'POST',redirect:'error',signal:AbortSignal.timeout(75000),
  headers:{'content-type':'application/json','x-stopflow-ledger':env.STOPFLOW_AI_LEDGER_TOKEN,'x-clock-check':input.check?'yes':'no'},body:'{}'});
 if(!r.ok)throw Error('clock');
 const result=await r.json();
 if(!result.ok)throw Error('clock');
 if(!input.check&&Number.isSafeInteger(result.next)&&result.next>=1&&result.next<=43210)
  await signal(send,env,result.next);
}
async function plan(input,auth,source,env,send,request=fetch){
 if(!enabled(env)||source!==origin||!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth||'')||auth.length>10000)return {error:'denied'};
 if(!['probe','schedule','resume'].includes(input?.action)||JSON.stringify(input).length>63000)return {error:'invalid'};
 if(input.action!=='probe'&&input.confirmed!==true)return {error:'invalid'};
 const invoke=async task=>{
  const r=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(85000),
   headers:{'content-type':'application/json',origin,authorization:auth,apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,'x-stopflow-ledger':env.STOPFLOW_AI_LEDGER_TOKEN},body:JSON.stringify(task)});
  if(!r.ok)return {error:r.status===403?'denied':'check'};
  return r.json();
 };
 const check=await invoke({action:'preflight'});
 if(check.stage!=='ready')return {error:'denied'};
 // Set the wake-up first. An unavailable queue cannot leave behind a new approval.
 try{await signal(send,env,input.action==='probe'?0:100,input.action==='probe')}catch{return {error:'unavailable'}}
 if(input.action==='probe')return {stage:'testing'};
 return invoke(input);
}
module.exports={plan,wake};
