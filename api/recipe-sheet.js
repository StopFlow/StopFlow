'use strict';
const ai=require('../server/recipe-correction.cjs');
const {render}=require('../server/recipe-pdf.cjs');
const target='https://mmrdpyhoawwoplbzqwag.supabase.co';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail=(http,safeCode)=>({http,data:{safeCode}});
async function read(r,max){
 let length=0;const chunks=[];
 for await(const part of r.body){
   length+=part.length;
   if(length>max)throw Error('LIMIT');
   chunks.push(Buffer.from(part));
 }
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function run(b,authorization,env,fetcher=fetch){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='pilot/stopflow-v1-20261117'||env.STOPFLOW_SUPABASE_URL!==target)return fail(403,'PILOT_REQUIRED');
 if(!/^Bearer [A-Za-z0-9_.-]{40,8192}$/.test(authorization||''))return fail(403,'AUTH_REQUIRED');
 const correct=b?.action==='correct';
 const fields=correct?['action','id','text','consent']:['action','id','revision'];
 if(typeof b?.id!=='string'||!uuid.test(b.id)||Object.keys(b).some(k=>!fields.includes(k)))return fail(400,'REQUEST');
 if(correct){
   if(b.consent!==true||typeof b.text!=='string'||!b.text.trim()||b.text.length>8000)return fail(400,'REQUEST');
 }else if(!['pdf','prepare'].includes(b.action)||!Number.isSafeInteger(b.revision)||b.revision<1)return fail(400,'REQUEST');
 if(!env.STOPFLOW_SUPABASE_PUBLIC_KEY||!env.STOPFLOW_AI_LEDGER_TOKEN||(correct&&!env.OPENAI_API_KEY))return fail(503,'CONFIG');
 const rpc=async(action,data={})=>{
   const r=await fetcher(target+'/rest/v1/rpc/pilot_recipe_sheet',{
     method:'POST',headers:{apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,authorization,'content-type':'application/json'},
     body:JSON.stringify({p_action:action,p_id:b.id,p_revision:b.revision??null,p_data:data,p_server_token:env.STOPFLOW_AI_LEDGER_TOKEN}),
     redirect:'error',signal:AbortSignal.timeout(11000)
   });
   if(!r.ok){
     const code=(await read(r,8192).catch(()=>({}))).code;
     if(code==='40001')throw fail(409,'RELOAD');
     if(code==='54000')throw fail(429,'AI_LIMIT');
     if(code==='42501'||[401,403].includes(r.status))throw fail(403,'ACCESS');
     throw fail(503,'UNAVAILABLE');
   }
   return read(r,1800000);
 };
 try{
   if(!correct){
     // Jamais de texte, de montants ou de fichier soumis par le navigateur.
     let current=await rpc('sheet');
     if(current.sheet){
       const file=await render(current.sheet);
       current=await rpc('cache',{content:file.toString('base64')});
     }
     if(!current.content)return fail(503,'UNAVAILABLE');
     if(b.action==='prepare')return {http:200,data:{ready:true}};
     return {http:200,file:Buffer.from(current.content,'base64')};
   }
   if((await rpc('reserve')).claimed!==true)return fail(409,'ALREADY_REQUESTED');
   let usage={};
   try{
     const r=await fetcher('https://api.openai.com/v1/responses',{
       method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json','X-Client-Request-Id':b.id},
       body:JSON.stringify(ai.instructions(b.text)),redirect:'error',signal:AbortSignal.timeout(45000)
     });
     if(!r.ok)throw Error('AI');
     const raw=await read(r,125000);
     const {input_tokens,output_tokens}=raw.usage||{};
     if(!Number.isSafeInteger(input_tokens)||!Number.isSafeInteger(output_tokens))throw Error('USAGE');
     usage={input_tokens,output_tokens};
     const steps=ai.parse(raw,b.text);
     if((await rpc('complete',usage)).confirmed!==true)throw Error('LEDGER');
     return {http:200,data:{steps}};
   }catch(e){
     await rpc('uncertain',usage).catch(()=>{});
     return fail(409,e.safeCode==='PROPOSAL_REFUSED'?'PROPOSAL_REFUSED':'AI_UNAVAILABLE');
   }
 }catch(e){return e?.http&&e.data?.safeCode?e:fail(503,'UNAVAILABLE');}
}
async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST')return res.status(405).json({safeCode:'POST_REQUIRED'});
 const result=await run(req.body,req.headers.authorization,process.env);
 if(result.file){
   res.setHeader('Content-Type','application/pdf');
   res.setHeader('Content-Disposition','attachment; filename="fiche-recette.pdf"');
   return res.status(200).send(result.file);
 }
 return res.status(result.http).json(result.data);
}
module.exports=handler;module.exports.run=run;
