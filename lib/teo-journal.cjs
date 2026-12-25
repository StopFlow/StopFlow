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
async function provider(env,q,request=fetch,practice=false) {
 const key=env.SF_TEO_JOURNAL_SIGNING_KEY, host=env.SF_TEO_JOURNAL_ORIGIN;
 if(!/^[a-f0-9]{64}$/.test(key||'')||!/^https:\/\/[a-z\d-]+\.vercel\.app$/.test(host||''))fail(503);
 const stamp=String(Date.now()), body=JSON.stringify(q);
 const signature=createHmac('sha256',key).update((practice?'teo-practice-v1.':'teo-v1.')+stamp+'.'+body).digest('hex');
 const r=await request(host+'/api/receptionist/teo-journal',{method:'POST',body,redirect:'error',
   headers:{'content-type':'application/json','x-sf-time':stamp,'x-sf-signature':signature,...(practice?{'x-sf-purpose':'practice'}:{})},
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
const switches=['journal','conversation','costs','training'];
const permissions=r=>{
 const owner=r?.owner===true,journal=owner||r?.journal===true;
 return {owner,journal,conversation:owner||(journal&&r?.conversation===true),costs:owner||(journal&&r?.costs===true),
  training:owner||r?.training===true,revision:Number.isSafeInteger(r?.revision)?r.revision:0};
};
function filterEntry(r,check,detail,p){
 const full=detail&&p.conversation;
 const item=merge(r,check,full);
 if(!p.costs)delete item.usd;
 if(p.owner)return item;
 // List data cannot contain a transcript, private notes or arbitrary provider summaries.
 delete item.revision;delete item.memo;delete item.changedAt;
 const clean=s=>String(s||'').replace(/\S+@\S+/g,'[e-mail masqué]').replace(/\+?\d(?:[ ()/.-]*\d){6,}/g,'[numéro masqué]');
 item.name=clean(item.name);
 const end=String(r.caller||'').match(/(\d{4})$/);
 item.caller=end?'••• •• '+end[1]:'';
 if(!full) {
   const reason=({table:'Demande de réservation',info:'Demande de renseignements',group:'Demande de groupe',change:'Demande de modification ou d’annulation'})[item.kind]||'Motif à vérifier';
   item.note=reason+(item.party?' pour '+Number(item.party)+' personnes':'')+'.'+(item.callback?' Rappel à vérifier.':'');
 }
 return item;
}
async function run(env,token,body,request=fetch){
 if(!enabled(env))fail(503);
 if(!/^Bearer [\w.-]{32,8192}$/.test(token||''))fail(401);
 const rpc=async(p_action,p_data={},legacy=false)=>{
   const r=await request(target+'/rest/v1/rpc/'+(legacy?'pilot_teo':'pilot_teo_v2'),{method:'POST',redirect:'error',cache:'no-store',
     headers:{'content-type':'application/json',apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,authorization:token},
     body:JSON.stringify({p_action,p_data}),signal:AbortSignal.timeout(6500)});
   if(!r.ok)fail(r.status===401?401:r.status===403?403:503);
   const answer=await r.json();
   if(answer?.conflict)fail(409);
   if(answer?.limited)fail(429);
   return answer;
 };
 const act=body?.action;
 if(!['rights','team','grant','summary','list','detail','save','practice','result','rate','exercises','review'].includes(act))fail(400);
 const detail=act==='detail',summary=act==='summary',read=detail||act==='list'||summary,source=body.source;
 if(summary&&(source!=='line'||body.cursor!=null))fail(400);
 if(read&&(!['line','web','exercise','candidate','legacy'].includes(source)||(detail&&!idRE.test(body.id))))fail(400);
 if(act==='save'){
   const {id,revision,state,memo}=body;
   if(!idRE.test(id)||!Number.isSafeInteger(revision)||revision<0||typeof memo!=='string'||memo.length>600||
     !['todo','done'].includes(state))fail(400);
 }
 const getRights=async()=>permissions(await rpc('rights'));
 const rights=await getRights();
 const same=async()=>{if(JSON.stringify(await getRights())!==JSON.stringify(rights))fail(403)};
 if(act==='rights')return rights;
 if(!rights.owner&&['team','grant','save','review'].includes(act))fail(403);
 if(act==='team')return rpc('team');
 if(act==='grant'){
   const {id,revision,journal,conversation,costs,training}=body;
   if(!idRE.test(id)||!Number.isSafeInteger(revision)||revision<0||switches.some(k=>typeof body[k]!=='boolean')||
      (!journal&&(conversation||costs)))fail(400);
   return rpc('grant',{id,revision,journal,conversation,costs,training});
 }
 if(act==='save'){
   const {id,revision,state,memo}=body;
   return rpc('save',{id,state,memo,revision},true);
 }
 if(read){
   if(!rights.journal||(!rights.owner&&source!=='line'))fail(403);
   const {from,to,clipped}=journalWindow(Date.now(),body.cursor);
   const result=await provider(env,{source,from,to,...(detail?{id:body.id}:{})},request);
   if(!Array.isArray(result.rows)||result.rows.length>60||result.rows.some(x=>x.source!==source||!idRE.test(x.id)||(detail&&x.id!==body.id)))fail(502);
   const checks=result.rows.length?await rpc('read',result.rows.map(({id,receipt})=>({id,receipt}))):{};
   await same();
   // The home screen needs a count only. Never return callers, costs or notes.
   if(summary)return {
     todo:result.rows.filter(r=>merge(r,checks[r.id],false).status==='todo').length,
     partial:Boolean(result.next||result.partial)
   };
   return {rows:result.rows.map(r=>filterEntry(r,checks[r.id],detail,rights)),next:result.next||null,partial:!!result.partial,
    clippedFrom:clipped?from:null};
 }
 if(!rights.training)fail(403);
 if(act==='exercises')return rpc('exercises');
 if(act==='practice'){
   if(body.consent!==true)fail(400);
   const {ticket}=await rpc('begin');
   if(!idRE.test(ticket))fail(503);
   const {channel,callId,proof}=await provider(env,{intent:'start',ticket},request,true);
   if(!idRE.test(callId)||channel!=='wss://api.vapi.ai/'+callId+'/transport'||!/^[a-f0-9]{64}$/.test(proof))fail(502);
   if((await rpc('link',{ticket,callId,proof}))?.ok!==true)fail(503);
   await same();
   return {ticket,channel};
 }
 const {ticket,feedback,rating,reviewed}=body;
 if(!idRE.test(ticket))fail(400);
 if(act==='result'){
   const {callId,proof}=await rpc('result',{ticket});
   if(!idRE.test(callId)||!/^[a-f0-9]{64}$/.test(proof))fail(403);
   const res=await provider(env,{intent:'result',ticket,callId,proof,costs:rights.costs},request,true);
   await same();
   return {ended:res.ended===true,lines:Array.isArray(res.lines)?res.lines:[],
    ...(rights.costs&&Number.isFinite(res.usd)?{usd:res.usd}:{})};
 }
 if(act==='rate'){
   if(!Number.isInteger(rating)||rating<1||rating>5||typeof feedback!=='string'||feedback.length>400)fail(400);
   return rpc('rate',{ticket,rating,feedback});
 }
 if(act==='review'&&typeof reviewed==='boolean')return rpc('review',{ticket,reviewed});
 fail(400);
}
module.exports={run,provider,enabled,journalWindow};
