'use strict';
const {createHmac}=require('node:crypto');
const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
const branch='pilot/stopflow-v1-20261117';
const idRE=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function fail(status){throw Object.assign(new Error('TEO_JOURNAL'),{status});}
// Vapi checks the lower bound even for a short page. Use 14 civil days
// including today in Brussels. A change to winter time can add one hour.
const dayMs=86400000;
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'});
const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Brussels',hour:'2-digit',hourCycle:'h23'});
function journalWindow(now=Date.now(),before){
 const to=before?Date.parse(before):now;
 const firstDay=Date.parse(calendar.format(now)+'T00:00:00Z')-13*dayMs;
 // At UTC midnight the Brussels offset is the same as at local midnight.
 const start=firstDay-Number(hour.format(firstDay))*3600000;
 const from=Math.max(start,now-14*dayMs+120000);
 if(!Number.isFinite(to)||to>now||to<=from)fail(400);
 return {from:new Date(from).toISOString(),to:new Date(to).toISOString(),clipped:from>start};
}
function enabled(env){
 return env.VERCEL_ENV==='preview' && env.VERCEL_GIT_COMMIT_REF===branch &&
  env.STOPFLOW_ENVIRONMENT==='development' && env.STOPFLOW_SUPABASE_URL===target &&
  env.STOPFLOW_SUPABASE_PUBLIC_KEY && env.VERCEL_PROJECT_ID && env.VERCEL_PROJECT_ID===env.STOPFLOW_VERCEL_PROJECT_ID;
}
async function provider(env,q,request=fetch) {
 const key=env.SF_TEO_JOURNAL_SIGNING_KEY, host=env.SF_TEO_JOURNAL_ORIGIN;
 if(!/^[a-f0-9]{64}$/.test(key||'')||!/^https:\/\/[a-z\d-]+\.vercel\.app$/.test(host||''))fail(503);
 const stamp=String(Date.now()), body=JSON.stringify(q);
 const signature=createHmac('sha256',key).update('teo-v1.'+stamp+'.'+body).digest('hex');
 const r=await request(host+'/api/receptionist/teo-journal',{method:'POST',body,redirect:'error',
   headers:{'content-type':'application/json','x-sf-time':stamp,'x-sf-signature':signature},
   signal:AbortSignal.timeout(18500),cache:'no-store'});
 if(!r.ok)fail([404,429].includes(r.status)?r.status:502);
 return r.json();
}
function merge(r,check,detail) {
 const cancelled=check?.booking==='cancelled';
 // A successful creation in Vapi can since have been cancelled in StopFlow.
 // Without a matching receipt on the line, keep it in the review queue.
 const verified=cancelled||check?.booking==='confirmed';
 const reported=r.source==='line'&&r.confirmed===true&&!verified;
 const booked=check?.booking==='confirmed'||(r.source!=='line'&&!cancelled&&r.confirmed===true);
 const original=cancelled?'cancelled':booked?'booked':reported?'reported':r.status;
 const finish=check?.state==='done'||check?.state==='todo'?check.state:
  reported||r.callback===true?'todo':original;
 // Allowlisted data only. No raw tools, customer records, receipt hashes, or assistant prompts.
 return {id:r.id,at:r.at,source:r.source,kind:booked||cancelled?'table':r.kind,secs:r.secs,usd:r.usd,
   name:check?.customer||r.name||'',caller:r.caller,note:r.note,original,booked,status:finish,
   party:check?.covers||r.party,bookingAt:check?.start||null,verified,callback:r.callback===true,
   revision:check?.revision||0,memo:check?.memo||'',changedAt:check?.changedAt||null,
   ...(detail?{phone:r.phone,lines:r.lines}:{})};
}
async function run(env,token,body,request=fetch){
 if(!enabled(env))fail(503);
 if(!/^Bearer [\w.-]{32,8192}$/.test(token||''))fail(401);
 const rpc=async(p_action,p_data={})=>{
   const r=await request(target+'/rest/v1/rpc/pilot_teo',{method:'POST',redirect:'error',cache:'no-store',
     headers:{'content-type':'application/json',apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,authorization:token},
     body:JSON.stringify({p_action,p_data}),signal:AbortSignal.timeout(6500)});
   if(!r.ok)fail(r.status===401?401:r.status===403?403:503);
   return r.json();
 };
 if(!body || !['list','detail','save'].includes(body.action))fail(400);
 if(body.action==='save'){
   const {id,revision,state,memo}=body;
   if(!idRE.test(id)||!Number.isSafeInteger(revision)||revision<0||typeof memo!=='string'||memo.length>600||
     !['todo','done'].includes(state))fail(400);
   const answer=await rpc('save',{id,state,memo,revision});
   if(answer?.conflict)fail(409);
   return answer;
 }
 const source=body.source,detail=body.action==='detail',now=Date.now();
 if(!['line','web','exercise','candidate','legacy'].includes(source)||(detail&&!idRE.test(body.id)))fail(400);
 const {from,to,clipped}=journalWindow(now,body.cursor);
 if((await rpc('access'))?.allowed!==true)fail(403);
 const result=await provider(env,{source,from,to,
    ...(detail?{id:body.id}:{})},request);
 if(!Array.isArray(result.rows)||result.rows.length>60||result.rows.some(x=>x.source!==source||!idRE.test(x.id)||(detail&&x.id!==body.id)))fail(502);
 const checks=result.rows.length?await rpc('read',result.rows.map(({id,receipt})=>({id,receipt}))):{};
 return {rows:result.rows.map(r=>merge(r,checks[r.id],detail)),next:result.next||null,partial:!!result.partial,
  clippedFrom:clipped?from:null};
}
module.exports={run,provider,enabled,journalWindow};
