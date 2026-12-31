'use strict';
// A draft can never publish. Only the authenticated pilot grants a metered
// generation. Meta credentials, private notes and raw reviews stay out of this API.
const TARGET = 'https://mmrdpyhoawwoplbzqwag.supabase.co';
const BRANCH = 'pilot/stopflow-v1-20261117';
const ORIGIN = 'https://stopflow-app-git-pilot-stopflow-v1-20261117-stopflow.vercel.app';
const {request,render,styles}=require('../lib/facebook-voice.cjs');
const correct=require('../lib/facebook-proofread.cjs');
const writer=require('../lib/rc-voice.cjs');
const fail = (error,http=200) => ({http,data:{error}});
function readDraft(response,proofread){
 if(response?.status!=='completed'||!Array.isArray(response.output))return null;
 const messages=response.output.filter(x=>x.type==='message'&&x.role==='assistant');
 if(messages.length!==1||!Array.isArray(messages[0].content)||messages[0].content.length!==1)return null;
 const bit=messages[0].content[0];
 if(bit.type!=='output_text'||typeof bit.text!=='string')return null;
 if(proofread)return bit.text;
 const s=bit.text.trim().replace(/\s*\n*L[’']équipe de L[’']Union[.!]?\s*$/i,'').trim();
 if(s.length<8||s.length>950||/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069<>@€\[\]]|https?:|www\.|\d{3}|rembours|geste commercial|offrons|gratuit|garantiss|offrirons/iu.test(s))return null;
 return s;
}
async function bounded(r,limit) {
 if(!r.ok||!r.body)throw Error('upstream');
 let size=0;const chunks=[];
 for await(const b of r.body){size+=b.length;if(size>limit)throw Error('size');chunks.push(Buffer.from(b));}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function run(input,auth,origin,env,fetcher=fetch){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==BRANCH||env.STOPFLOW_SUPABASE_URL!==TARGET||origin!==ORIGIN||
    !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth||'')||auth.length>10000)return fail('denied',403);
 // The shared pilot endpoint routes only two explicit, independent kinds of grants.
 let intent='normal',language='fr',ordinal=0,sample=null,voice=null;
 if(input&&Object.hasOwn(input,'writing')){
  const {writing:w,...rest}=input;
  if(!w||!Object.hasOwn(writer.intents,w.intent)||!Object.hasOwn(writer.languages,w.language)||!Number.isInteger(w.ordinal)||w.ordinal<0||w.ordinal>9||rest.operation)return fail('invalid',400);
  intent=w.intent;language=w.language;ordinal=w.ordinal;
  if(w.sample){
   if(!Object.hasOwn(writer.fixtures,w.sample)||!(voice=writer.profile(w.voice))||rest.ref||rest.channel)return fail('invalid',400);
   sample=w.sample;rest.ref='A'.repeat(48);
  }
  input=rest;
 }
 const google=input?.channel==='google';
 let attempt;
 if(google){
  if(env.STOPFLOW_GOOGLE_TRIAL!=='1023816634048'||env.STOPFLOW_GOOGLE_AI==='disabled')return fail('ai_disabled');
  if(typeof input.attempt!=='string'||!/^[a-f0-9]{64}$/.test(input.attempt))return fail('invalid',400);
  const {channel,attempt:grantId,...task}=input;
  attempt=grantId;input=task;
 }
 const proofread=input?.operation==='proofread';
 const keys=input&&Object.keys(input).sort().join(',');
 if(!input||(proofread?(keys!=='consent,operation,ref,requestId,text'||!correct.eligible(input.text)):
    (!['consent,ref,requestId,style','consent,ref,requestId,style,variant'].includes(keys)||!styles.has(input.style)))||
    (Object.hasOwn(input,'variant')&&![0,1,2].includes(input.variant))||input.consent!==true||
    typeof input.ref!=='string'||!/^[A-Za-z0-9+/=]{40,1600}$/.test(input.ref)||typeof input.requestId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestId))return fail('invalid',400);
 if(!env.OPENAI_API_KEY||!env.STOPFLOW_AI_LEDGER_TOKEN||!env.STOPFLOW_SUPABASE_PUBLIC_KEY||(!google&&env.STOPFLOW_FACEBOOK_AI==='disabled'))return fail('ai_disabled');
 try{
  const permission=await fetcher(TARGET+(sample?'/functions/v1/stopflow-replies':google?'/functions/v1/stopflow-google':'/functions/v1/stopflow-facebook'),{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{authorization:auth,apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,'content-type':'application/json',origin:ORIGIN,'x-stopflow-ledger':env.STOPFLOW_AI_LEDGER_TOKEN},
   body:JSON.stringify(sample?{action:'sample',requestId:input.requestId,consent:true}:{action:'draft_claim',...(google?{attempt}:{}),ref:input.ref,requestId:input.requestId,consent:true}),
  });
  if([401,403].includes(permission.status))return fail('denied',403);
  const grant=await bounded(permission,18000);
  if(grant.stage!=='reserved')return fail(['ai_limit','ai_used','stale','denied','engagement'].includes(grant.error)?grant.error:'ai_disabled');
  if(sample)Object.assign(grant,{context:writer.fixtures[sample],rating:sample==='slow'?2:5,noComment:sample==='stars'});
  if(!sample&&grant.writing&&!proofread){
    try{voice=writer.profile(JSON.parse(grant.writing))}catch{}
    if(!voice)return fail('ai_unavailable');
  }
  const variant=input.variant??0;
  const body=proofread?correct.request(input.text):request(grant,input.style,variant);
  if((google||sample)&&!proofread){
    body.instructions=body.instructions.replace('réponse Facebook','réponse à un avis Google');
    if(Number.isInteger(grant.rating)&&grant.rating>=1&&grant.rating<=5)body.input+=' Note sur cinq : '+grant.rating+'.';
    if(grant.noComment===true)body.input+=' Note seule. Ne cite aucun détail du repas. Une à deux phrases suffisent.';
  }
  if(!proofread)writer.tune(body,voice,intent,language,ordinal);
  const r=await fetcher('https://api.openai.com/v1/responses',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(28000),
    headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json'},
    body:JSON.stringify(body),
  });
  const text=readDraft(await bounded(r,50000),proofread);
  const draft=text&&(proofread?correct.proposal(input.text,text):voice?writer.finish(text,voice,language):render(text,grant,input.style,variant));
  if(proofread&&!draft)return fail('correction_unsafe');
  if(!draft)return fail('ai_unavailable');
  return {http:200,data:{...draft,warning:grant.warning===true}};
 }catch{return fail('ai_unavailable')}
}
async function handler(req,res) {
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST'||!/^application\/json(?:$|;)/i.test(req.headers['content-type']||''))return res.status(405).json({error:'invalid'});
 const r=await run(req.body,req.headers.authorization,req.headers.origin,process.env);
 return res.status(r.http).json(r.data);
}
module.exports=handler;
module.exports.run=run;
