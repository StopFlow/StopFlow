'use strict';
// Run with STOPFLOW_RECOVERY_ONLY=1 node tests/receipt-ai-browser.cjs.
// Full app, synthetic employee, local provider fixture. No live service requests.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
module.exports=async({page,http,idle,checks,actor,json,aiCount})=>{
 const key='stopflow-receipt-capture:'+actor+':salle';
 const btn=a=>page.locator('#sf102Receipts [data-receipt="'+a+'"]');
 const status=()=>page.locator('[data-receipt-status]').innerText();
 const local=k=>page.evaluate(k=>localStorage.getItem(k),k);
 const image=await require('sharp')(Buffer.from(require('./receipt-ai-fixture.cjs').svg())).png().toBuffer();
 let cap,before,uploads=0,deletes=0,state='available',verifyCount=0;
 const calls=[];
 await page.setViewportSize({width:390,height:844});
 await page.route('**/storage/v1/object/**',route=>{
  if(route.request().method()==='POST')uploads++;
  return route.fallback();
 });
 await page.route('**/api/document-ai',async route=>{
  const body=route.request().postDataJSON();calls.push(body);
  if(body.confirm_paid_scan&&!cap){
   cap=JSON.parse(await local(key));
   before=structuredClone(http.docs.get(cap.result.document_id));
  }
  return route.fallback();
 });
 await page.route('**/rpc/pilot_documents',async route=>{
  if(route.request().method()!=='POST')return route.fallback();
  const {p_action:a,p_payload:p,p_request:r}=route.request().postDataJSON();
  if(a==='capture_status'){
   verifyCount++;
   const valid=r===cap.request_id&&p.department==='salle'&&p.id===cap.payload.id&&p.file_id===cap.payload.file_id&&p.sha256===cap.payload.sha256;
   if(!valid||state==='forbidden')return json(route,{code:'42501',message:'RECEIPT_ACCESS'},403);
   if(state==='offline')return route.abort();
   return json(route,{request_id:state==='mismatch'?randomUUID():r,state:state==='mismatch'?'discarded':state});
  }
  if(a==='delete_draft'){
   deletes++;
   if(state==='scanning')return json(route,{code:'23514',message:'DRAFT_SCAN_RUNNING'},400);
   throw Error('Unexpected successful delete');
  }
  if(a==='read'&&!http.docs.has(p.id))return json(route,{code:'42501',message:'DOCUMENT_ACCESS'},403);
  return route.fallback();
 });
 const reopen=async()=>{
  await page.reload();
  await page.waitForFunction(()=>window.stopflowAuthStatus?.().ready);
  await page.locator('#app[data-sf80-startup-ready="1"]').waitFor({state:'visible'});
  await page.locator('#sf70Home [data-quick="receipt:salle"]').tap();
  await page.locator('#sf102Receipts .sf129-lobby').waitFor();
  await idle();
 };
 const importFile=async buffer=>{
  await page.locator('[data-guide-capture=import]').setInputFiles({name:'fictif.png',mimeType:'image/png',buffer});
  await btn('capture-ai').waitFor();await idle();
 };
 await importFile(image);
 await btn('capture-ai').tap();
 await page.waitForFunction(()=>stopflowReceipts.state.doc?.receipt_state==='draft');await idle();
 assert.equal(aiCount(),1);assert.equal(uploads,1);assert.equal(cap.stage,'uploaded');
 assert.equal(cap.department,'salle');
 checks.push('SCAN_INITIAL_FICTIF_SALLE');
 const did=cap.result.document_id;
 // Replay a page interrupted between upload and provider response.
 const restore=async()=>{
  http.docs.set(did,structuredClone(before));
  await page.evaluate(async({key,cap,image})=>{
   const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
   await stopflowReceiptControl.photo('put',cap.blobKey,new File([bytes],'fictif.png',{type:'image/png'}));
   localStorage.setItem(key,JSON.stringify(cap));
  },{key,cap,image:image.toString('base64')});
 };
 await restore();state='scanning';http.docs.get(did).scan_in_progress=true;
 await reopen();await btn('guide-check-scan').waitFor();
 assert.equal(await btn('guide-delete-draft').count(),0);
 await btn('guide-check-scan').tap();await idle();
 assert.match(await status(),/en cours/);assert.equal(deletes,0);
 checks.push('PROTECTION_APRES_RECHARGEMENT');
 state='available';http.docs.get(did).scan_in_progress=false;
 await btn('guide-check-scan').tap();await btn('guide-delete-draft').waitFor();await idle();
 // Another device starts a scan after this page has rendered the delete button.
 state='scanning';await btn('guide-delete-draft').tap();
 await page.locator('[data-dialog-accept]').tap();await btn('guide-check-scan').waitFor();await idle();
 assert.match(await status(),/en cours/);assert.equal(deletes,1);
 assert.equal(await page.evaluate(()=>stopflowReceipts.state.intent.current),null);
 checks.push('CORBEILLE_REFUSEE_SI_SCAN_CONCURRENT');
 state='available';await btn('guide-check-scan').tap();await idle();
 await btn('resume-capture').tap();await page.waitForFunction(()=>stopflowReceipts.state.doc?.receipt_state==='draft');await idle();
 assert.equal(aiCount(),1);assert.equal(uploads,1);assert.equal(await local(key),null);
 const reused=calls.filter(b=>b.action==='reuse');
 assert.equal(reused.length,1);assert(!reused[0].confirm_paid_scan&&!reused[0].confirm_paid_retry);
 assert.equal(await page.evaluate(()=>stopflowReceipts.state.data.lines.length),30);
 checks.push('RESULTAT_IA_REPRIS_SANS_RENVOI_NI_APPEL_PAYANT');
 // Local manual work is not replaced even when a provider result is available.
 const manual=await page.evaluate(()=>{
  const h=stopflowReceiptControl.host();
  h.S.data.observations='Correction manuelle fictive';
  h.touch();
  return h.key();
 });
 await restore();await reopen();
 await btn('resume-capture').tap();await idle();
 assert.equal(await page.evaluate(()=>stopflowReceipts.state.data?.observations),'Correction manuelle fictive');
 assert.equal(await page.evaluate(()=>stopflowReceipts.state.dirty),true);
 assert.equal(await local(key),null);assert(await local(manual));
 assert.equal(calls.filter(b=>b.action==='reuse').length,1);
 checks.push('SAISIE_LOCALE_PRIORITAIRE_AUCUNE_RELECTURE');
 await restore();http.docs.delete(did);
 const other=key.replace(/:salle$/,':cuisine');
 await page.evaluate(k=>localStorage.setItem(k,'{"witness":true}'),other);
 const original=await local(key);
 for(const test of ['offline','forbidden','mismatch']){
  state=test;const n=verifyCount;
  await reopen();await page.waitForFunction(()=>stopflowReceipts.state.message.includes('Impossible de vérifier'));
  assert(verifyCount>n);assert.equal(await local(key),original);
  assert.equal(uploads,1);assert.equal(aiCount(),1);
  checks.push('COPIE_GARDEE_'+test.toUpperCase());
 }
 state='discarded';await reopen();
 await page.waitForFunction(()=>stopflowReceipts.state.message.includes('corbeille'));
 assert.equal(await local(key),null);assert.equal(await local(other),'{"witness":true}');
 assert(await local(manual));
 const rescue=JSON.parse(await local(key+':discarded:'+cap.request_id));
 assert.equal(rescue.blobKey,cap.blobKey);
 assert.equal(await page.evaluate(async k=>(await stopflowReceiptControl.photo('get',k)).size,rescue.blobKey),image.length);
 assert.equal(await btn('resume-capture').count(),0);assert.doesNotMatch(await status(),/non autorisé/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 checks.push('CORBEILLE_CONFIRMEE_PHOTO_CONSERVEE_AUTRE_SERVICE_INTACT');
 const next=await require('sharp')(image).resize({width:1500}).png().toBuffer();
 await importFile(next);
 const selected=JSON.parse(await local(key));assert.notEqual(selected.request_id,cap.request_id);
 assert.equal(selected.stage,'selected');assert.equal(uploads,1);assert.equal(aiCount(),1);
 assert.equal(calls.filter(b=>b.confirm_paid_scan||b.confirm_paid_retry).length,1);
 checks.push('NOUVEAU_BON_POSSIBLE_SANS_AUTRE_APPEL');
};
