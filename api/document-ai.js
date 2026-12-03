'use strict';
const crypto=require('node:crypto'),A=require('../server/document-ai.cjs');
const TARGET='https://mmrdpyhoawwoplbzqwag.supabase.co',BRANCH='pilot/stopflow-v1-20261117';
async function bounded(r,limit,binary=false){let n=0;const chunks=[];for await(const b of r.body){n+=b.length;if(n>limit)throw A.error('AI_SIZE_LIMIT');chunks.push(Buffer.from(b));}const bytes=Buffer.concat(chunks);return binary?bytes:JSON.parse(bytes.toString('utf8'));}
async function run(body,authorization,env,fetcher=fetch){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!==BRANCH||env.STOPFLOW_SUPABASE_URL!==TARGET||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.STOPFLOW_SUPABASE_PUBLIC_KEY||''))return {http:403,data:{safeCode:'PILOT_REQUIRED'}};
 if(!/^Bearer [A-Za-z0-9_.-]{40,8192}$/.test(authorization||'')||!['cuisine','salle'].includes(body?.department))return {http:400,data:{safeCode:'AI_REQUEST_REFUSED'}};
 const headers={apikey:env.STOPFLOW_SUPABASE_PUBLIC_KEY,authorization,'content-type':'application/json'};
 const rpc=async(action,payload,server=false)=>{const r=await fetcher(TARGET+'/rest/v1/rpc/pilot_ai_scans',{method:'POST',headers,body:JSON.stringify({p_action:action,p_request:body.request_id||null,p_payload:{department:body.department,...payload},p_server_token:server?env.STOPFLOW_AI_LEDGER_TOKEN:null}),redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok){const out=await bounded(r,4000);const code=['AI_BUDGET_EXHAUSTED','AI_DOCUMENT_LIMIT','AI_SCAN_ACCESS','AI_INTENTION_CHANGED','AI_SERVER_REQUIRED','AI_RETRY_CONFIRMATION_REQUIRED','AI_RETRY_NOT_ALLOWED'].includes(out.message)?out.message:'AI_LEDGER_REFUSED';throw A.error(code,action==='usage'?'LEDGER_USAGE':action==='complete'?'LEDGER_COMPLETE':'REQUEST');}return bounded(r,450000);};
 if(body.action!==undefined&&!['report','status','reuse'].includes(body.action))return {http:400,data:{safeCode:'AI_REQUEST_REFUSED'}};
 if(body.action==='report')return {http:200,data:await rpc('report',{})};
 if(!/^[a-f0-9-]{36}$/.test(body.id||'')||!/^[a-f0-9-]{36}$/.test(body.request_id||'')||![0,90,180,270].includes(body.rotation??0))return {http:400,data:{safeCode:'AI_REQUEST_REFUSED'}};
 // A missing key never consumes a reservation or downloads a private original.
 if(!env.STOPFLOW_AI_LEDGER_TOKEN)return {http:503,data:{safeCode:'AI_NOT_CONFIGURED',draft_preserved:true}};
 const meta=await fetcher(TARGET+'/rest/v1/rpc/pilot_documents',{method:'POST',headers,body:JSON.stringify({p_action:'file_info',p_request:null,p_payload:{department:body.department,id:body.id}}),redirect:'error',signal:AbortSignal.timeout(8000)});if(!meta.ok)return {http:403,data:{safeCode:'DOCUMENT_ACCESS_REFUSED'}};
 const file=await bounded(meta,5000);if(file.purpose!=='original'||!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.mime)||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(file.path)||file.bytes<1||file.bytes>15728640)throw A.error('AI_IMAGE_REQUIRED');
 const rotation=body.rotation||0,fp=A.fingerprint(file,rotation),payload={id:file.document_id,file_id:file.id,sha256:file.sha256,rotation,fingerprint:fp,model:A.MODEL,force:body.force===true,...(body.retry_of?{retry_of:body.retry_of,retry_confirmed:body.confirm_paid_retry===true}:{})};
 if(body.force===true&&!body.retry_of)return {http:400,data:{safeCode:'AI_RETRY_CONFIRMATION_REQUIRED'}};
 if(body.retry_of&&(!/^[a-f0-9-]{36}$/.test(body.retry_of)||body.confirm_paid_retry!==true))return {http:400,data:{safeCode:'AI_RETRY_CONFIRMATION_REQUIRED'}};
 if(body.action==='status'){const out=await rpc('status',payload,true);if(out.job){const {result,...attempt}=out.job;return {http:200,data:{attempt}};}return {http:200,data:{attempt:null}};}
 const blocked=j=>({http:409,data:{safeCode:j.safe_code||'AI_RESULT_UNCERTAIN',scan_id:j.id,attempt:((({result,...safe})=>safe)(j)),draft_preserved:true,automatic_retry:false}});
 const prior=await rpc('lookup',payload,true);if(prior.job){if(prior.job.state==='completed')return {http:200,data:{...prior.job.result,cached:true,scan_id:prior.job.id}};return blocked(prior.job);}
 if(body.action==='reuse')return {http:404,data:{safeCode:'AI_SAVED_RESULT_ABSENT',draft_preserved:true,automatic_retry:false}};
 if(!body.retry_of&&body.confirm_paid_scan!==true)return {http:400,data:{safeCode:'AI_RETRY_CONFIRMATION_REQUIRED',draft_preserved:true}};
 if(!env.OPENAI_API_KEY)return {http:503,data:{safeCode:'AI_NOT_CONFIGURED',draft_preserved:true}};
 const r=await fetcher(TARGET+'/storage/v1/object/authenticated/pilot-receipts-private/'+file.path,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw A.error('AI_ORIGINAL_UNAVAILABLE');const bytes=await bounded(r,15728640,true);if(bytes.length!==file.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==file.sha256)throw A.error('ORIGINAL_HASH_MISMATCH');
 let image;if(file.mime==='application/pdf'){if(rotation!==0)throw A.error('AI_PDF_ROTATION');const pdf=await (await import('unpdf')).getDocumentProxy(new Uint8Array(bytes));try{if(pdf.numPages>20)throw A.error('AI_PDF_PAGE_LIMIT');}finally{await pdf.destroy();}image={data:bytes,info:{pdf:true,width:0,height:0}};}else image=await require('../server/document-ai-image.cjs').prepare(bytes,rotation);
 const claim=await rpc('reserve',payload,true);if(!claim.claimed){const j=claim.job;return j.state==='completed'?{http:200,data:{...j.result,cached:true,scan_id:j.id}}:blocked(j);}
 // Exactly ONE provider POST. A timeout/rejection is never automatically retried.
 let measured,stage='PROVIDER_HTTP';
 try{
  const response=await fetcher('https://api.openai.com/v1/responses',{method:'POST',headers:{authorization:'Bearer '+env.OPENAI_API_KEY,'content-type':'application/json','X-Client-Request-Id':claim.job.id},body:JSON.stringify(A.request(image.data,file.mime==='application/pdf'?'application/pdf':'image/jpeg',image.details||[])),redirect:'error',signal:AbortSignal.timeout(100000)});
  if(!response.ok)throw A.error('AI_PROVIDER_HTTP_'+response.status,stage,null,'response','REFUSED');
  stage='PROVIDER_BODY';const raw=await bounded(response,600000);
  // Meter before validating extracted fields. A malformed box/article must not erase usage.
  stage='USAGE';measured=A.usage(raw.usage);
  stage='LEDGER_USAGE';await rpc('usage',{...payload,scan_id:claim.job.id,usage:measured},true);
  stage='RESPONSE_ENVELOPE';const parsed=A.parseResponse(raw,{width:image.info.width,height:image.info.height,rotation,pdf:image.info.pdf});parsed.scan_id=claim.job.id;if(image.audit)parsed.image_preparation=image.audit;
  stage='LEDGER_COMPLETE';await rpc('complete',{...payload,scan_id:claim.job.id,result:parsed,usage:measured},true);return {http:200,data:parsed};
 }catch(e){
  const diag=e.diagnostic||A.diagnostic(stage,null,'response','TRANSPORT'),safe=e.safeCode||'AI_RESULT_UNCERTAIN';
  await rpc('uncertain',{...payload,scan_id:claim.job.id,safe_code:safe,diagnostic:diag,...(measured?{usage:measured}:{})},true).catch(()=>{});
  let observed;try{observed=(await rpc('status',payload,true)).job;}catch{}
  if(observed?.state==='completed'&&observed.result)return {http:200,data:{...observed.result,cached:true,scan_id:observed.id}};
  // Only structural references. Never output the response, article, image, token or exception message.
  console.warn(JSON.stringify({event:'RECEIPT_AI_VALIDATION',scan_id:claim.job.id,safe_code:safe,diagnostic:diag}));
  const attempt=observed||{...claim.job,state:'uncertain',safe_code:safe,diagnostic:diag,input_tokens:measured?.input_tokens??null,output_tokens:measured?.output_tokens??null,estimated_microusd:measured?.estimated_microusd??null,reserved_microusd:A.RESERVE};
  return {http:409,data:{safeCode:safe,scan_id:claim.job.id,attempt,draft_preserved:true,automatic_retry:false}};
 }
}
async function handler(req,res){res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');if(req.method!=='POST')return res.status(405).json({safeCode:'METHOD_REFUSED'});try{const out=await run(req.body,req.headers.authorization,process.env);res.status(out.http).json(out.data);}catch(e){const safe=e.safeCode||'AI_UNAVAILABLE';res.status(safe==='AI_SCAN_ACCESS'?403:safe.startsWith('AI_BUDGET')?429:503).json({safeCode:safe,draft_preserved:true});}}
module.exports=handler;module.exports.run=run;
