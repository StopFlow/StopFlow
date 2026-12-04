'use strict';
const A=require('../server/menu-titles.cjs');const TARGET='https://mmrdpyhoawwoplbzqwag.supabase.co';
async function bounded(r,max){let n=0,parts=[];for await(const b of r.body){n+=b.length;if(n>max)throw A.fail('MENU_AI_SIZE');parts.push(Buffer.from(b));}return JSON.parse(Buffer.concat(parts).toString());}
async function run(body,authorization,env,fetcher=fetch){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='pilot/stopflow-v1-20261117'||env.STOPFLOW_SUPABASE_URL!==TARGET)return {http:403,data:{safeCode:'PILOT_REQUIRED'}};
 if(!/^Bearer [A-Za-z0-9_.-]{40,8192}$/.test(authorization||''))return {http:403,data:{safeCode:'MENU_AI_AUTH'}};A.validate(body);
 if(!env.OPENAI_API_KEY||!env.STOPFLOW_AI_LEDGER_TOKEN)return {http:503,data:{safeCode:'MENU_AI_NOT_CONFIGURED'}};
 const headers={apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,authorization,'content-type':'application/json'};
 const rpc=async(action,more={})=>{const r=await fetcher(TARGET+'/rest/v1/rpc/pilot_menu_ai',{method:'POST',headers,body:JSON.stringify({p_action:action,p_request:body.request_id,p_payload:{kind:body.kind,fields:body.fields,...more},p_server_token:env.STOPFLOW_AI_LEDGER_TOKEN}),redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw A.fail('MENU_AI_LEDGER_REFUSED');return bounded(r,30000);};
 const claim=await rpc('reserve');if(!claim.claimed)return claim.state==='completed'?{http:200,data:{suggestions:claim.result,cached:true}}:{http:409,data:{safeCode:'MENU_AI_PENDING',automatic_retry:false}};
 let usage=null;try{const r=await fetcher('https://api.openai.com/v1/responses',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json','X-Client-Request-Id':body.request_id},body:JSON.stringify(A.request(body.fields)),redirect:'error',signal:AbortSignal.timeout(45000)});if(!r.ok)throw A.fail('MENU_AI_PROVIDER');const raw=await bounded(r,60000);if(Number.isSafeInteger(raw.usage?.input_tokens)&&Number.isSafeInteger(raw.usage?.output_tokens))usage=raw.usage;const suggestions=A.parse(raw,body.fields);await rpc('complete',{result:suggestions,usage});return {http:200,data:{suggestions}};}catch(e){await rpc('uncertain',{usage}).catch(()=>{});return {http:409,data:{safeCode:e.safeCode||'MENU_AI_UNCERTAIN',automatic_retry:false}};}
}
async function handler(req,res){res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).json({safeCode:'METHOD_REFUSED'});try{const r=await run(req.body,req.headers.authorization,process.env);res.status(r.http).json(r.data);}catch(e){res.status(503).json({safeCode:e.safeCode||'MENU_AI_UNAVAILABLE'});}}
module.exports=handler;module.exports.run=run;
