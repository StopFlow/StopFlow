/* Explicit paid scan only; no provider key or ledger credential reaches the browser. */
(function(){'use strict';
 const H=()=>stopflowReceiptControl.host(),S=()=>H().S,flights=new Map(),attempts=new Map(),statusFlights=new Map();let dialogOpen=false,lastScope='';
 const unavailable = 'Le scan IA est indisponible. Votre bon est conservé. Réessayez plus tard.';
 const text = {
  AI_SAVED_RESULT_ABSENT: 'Aucune lecture enregistrée pour cette orientation. Pour relire le bon, touchez « Scanner à nouveau ».',
  AI_NOT_CONFIGURED: unavailable,
  AI_BUDGET_EXHAUSTED: 'Crédits insuffisants pour un nouveau scan IA. Votre bon et vos saisies sont conservés.',
  AI_DOCUMENT_LIMIT: unavailable,
  AI_PROVIDER_HTTP_401: unavailable,
  AI_RESULT_UNCERTAIN: 'Une analyse a déjà été lancée. Touchez « Actualiser l’état » pour vérifier son résultat.',
  AI_IMAGE_REQUIRED: 'Format non pris en charge : utilisez une photo PNG/JPEG/WebP ou un PDF.',
  AI_PDF_PAGE_LIMIT: 'Le scan IA accepte au maximum 20 pages par PDF.',
  AI_PDF_ROTATION: 'Utilisez le PDF dans son orientation originale ou importez une photo de la page.',
  AI_OUTPUT_INCOMPLETE: 'La lecture IA est incomplète. Le bon et les saisies sont conservés.',
  AI_OUTPUT_INVALID: 'La réponse IA n’est pas exploitable. Le bon et vos contrôles sont conservés.'
 };
 const message=code=>text[code]||'Le résultat du scan reste à vérifier. Vos saisies sont conservées.';
 const storageKey=(file,rotation)=>'stopflow-receipt-ai:'+S().actor+':'+S().dep+':'+S().doc.id+':'+file.id+':'+file.sha256+':'+rotation;
 async function extract(file,rotation,force,reuseOnly=false){
  const h=H(),s=S(),actor=s.actor,dep=s.dep,doc=s.doc.id,key=storageKey(file,rotation);if(flights.has(key))return flights.get(key);
  const task=(async()=>{let entry;try{entry=JSON.parse(localStorage.getItem(key)||'null');}catch{throw Object.assign(Error('AI_LOCAL_RECEIPT_INVALID'),{safeCode:'AI_LOCAL_RECEIPT_INVALID'});}
   // Resuming a previously uploaded original must never authorize a provider call.
   // Use a fresh read-only lookup, even if a previous paid retry is journalled.
   if(reuseOnly){
    const auth=await supabaseClient.auth.getSession(),token=auth.data?.session?.access_token;
    if(!token)throw Error('AUTH_REQUIRED');
    h.scopeStill(actor,dep);
    if(s.doc?.id!==doc)throw Error('DOCUMENT_CHANGED');
    const response=await fetch('/api/document-ai',{method:'POST',
     headers:{'content-type':'application/json',authorization:'Bearer '+token},
     body:JSON.stringify({action:'reuse',department:dep,id:file.id,request_id:crypto.randomUUID(),rotation}),
     signal:AbortSignal.timeout(20000)});
    const out=await response.json();
    h.scopeStill(actor,dep);
    if(s.doc?.id!==doc)throw Error('DOCUMENT_CHANGED');
    if(!response.ok||!out.cached||!out.scan_id)throw Object.assign(Error('AI_REUSE'),{safeCode:out.safeCode||'AI_RESULT_UNCERTAIN'});
    attempts.set(key,{data:{id:out.scan_id,state:'completed'},time:Date.now()});
    if(entry&&localStorage.getItem(key)===JSON.stringify(entry)&&(!entry.scan_id||entry.scan_id===out.scan_id)){
     entry.scan_id=out.scan_id;localStorage.setItem(key,JSON.stringify(entry));
    }
    return out;
   }
   if(!entry||force&&entry.applied){entry={request_id:crypto.randomUUID(),force:false,mode:force?'reuse':'paid',applied:false};localStorage.setItem(key,JSON.stringify(entry));}
   if(!entry.mode){entry.mode=entry.retry_of?'paid':'reuse';if(!entry.retry_of)entry.force=false;localStorage.setItem(key,JSON.stringify(entry));}
   // A previous free lookup with no result is not an uncertain paid request.
   if(!force&&entry.mode==='reuse'&&!entry.scan_id&&!entry.retry_of){entry.mode='paid';entry.force=false;localStorage.setItem(key,JSON.stringify(entry));}
   const auth=await supabaseClient.auth.getSession(),token=auth.data?.session?.access_token;if(!token)throw Error('AUTH_REQUIRED');h.scopeStill(actor,dep);
   const response=await fetch('/api/document-ai',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({...(entry.mode==='reuse'?{action:'reuse'}:{confirm_paid_scan:true}),department:dep,id:file.id,request_id:entry.request_id,rotation,force:entry.force,...(entry.retry_of?{retry_of:entry.retry_of,confirm_paid_retry:true}:{})}),signal:AbortSignal.timeout(140000)});const out=await response.json();h.scopeStill(actor,dep);if(s.doc?.id!==doc)throw Error('DOCUMENT_CHANGED');if(out.attempt){entry.attempt=out.attempt;attempts.set(key,{data:out.attempt,time:Date.now()});}if(out.scan_id)entry.scan_id=out.scan_id;localStorage.setItem(key,JSON.stringify(entry));if(!response.ok)throw Object.assign(Error(out.safeCode||'AI_UNAVAILABLE'),{safeCode:out.safeCode||'AI_UNAVAILABLE',attempt:out.attempt});attempts.set(key,{data:{id:out.scan_id,state:'completed',input_tokens:out.usage?.input_tokens,output_tokens:out.usage?.output_tokens,estimated_microusd:out.usage?.estimated_microusd},time:Date.now()});
   entry.scan_id=out.scan_id;localStorage.setItem(key,JSON.stringify(entry));return out;
  })();flights.set(key,task);try{return await task;}finally{flights.delete(key);}
 }
 function currentFile(){const s=S(),r=stopflowReceiptReading;return s.doc?.files?.find(f=>f.id===r.fileId&&f.purpose==='original')||s.doc?.files?.find(f=>f.purpose==='original');}
 function current(){const f=currentFile();return f?{file:f,rotation:S().data?.orientations?.[f.id]??stopflowReceiptReading.rotation??0}:null;}
 function paintAttempt(){const old=document.querySelector('#sf102Receipts [data-ai-attempt]');if(!old)return;const t=document.createElement('template');t.innerHTML=attemptPanel();const next=t.content.firstElementChild;if(!next)return;old.replaceWith(next);next.querySelectorAll('[data-receipt]').forEach(b=>{b.disabled=S().busy||stopflowReceiptReading.reading||stopflowReceiptControl.state.running;b.onclick=()=>void action(b.dataset.receipt).catch(()=>H().status('État IA indisponible. Vos saisies restent conservées.',true));});}
 async function fetchAttempt(force=false){const c=current();if(!c)return;const s=S(),actor=s.actor,dep=s.dep,doc=s.doc.id,key=storageKey(c.file,c.rotation),cached=attempts.get(key);if(!force&&cached&&Date.now()-cached.time<15000)return cached.data;if(statusFlights.has(key))return statusFlights.get(key);
 const job=(async()=>{const auth=await supabaseClient.auth.getSession(),token=auth.data?.session?.access_token;if(!token)return;H().scopeStill(actor,dep);const r=await fetch('/api/document-ai',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({action:'status',department:dep,id:c.file.id,request_id:crypto.randomUUID(),rotation:c.rotation}),signal:AbortSignal.timeout(15000)});const out=await r.json();H().scopeStill(actor,dep);if(s.doc?.id!==doc)return;if(!r.ok)throw Error('AI_STATUS_UNAVAILABLE');attempts.set(key,{data:out.attempt,time:Date.now()});paintAttempt();return out.attempt;})().catch(()=>{if(s.actor===actor&&s.dep===dep&&s.doc?.id===doc){attempts.set(key,{error:true,time:Date.now()});paintAttempt();}}).finally(()=>statusFlights.delete(key));statusFlights.set(key,job);return job;}
 function attemptPanel(){const c=current();if(!c)return '';const entry=attempts.get(storageKey(c.file,c.rotation));if(!entry)return '<div data-ai-attempt class="sf113-ai-attempt">Lecture de l’état du dernier scan IA…</div>';if(entry.error)return '<div data-ai-attempt class="sf113-ai-attempt">État IA indisponible. Aucune nouvelle analyse lancée.<button type="button" class="btn ghost" data-receipt="ai-status">Actualiser l’état</button></div>';const a=entry.data;if(!a)return '<div data-ai-attempt></div>';if(a.state==='completed')return '<span data-ai-attempt hidden></span>';const esc=H().esc,date=a.created_at?new Date(a.created_at).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'}):'heure non disponible';
 const admin=typeof isAdmin==='function'&&isAdmin();
 const detail=admin ? a.safe_code : a.safe_code && message(a.safe_code);
 const diag=admin&&a.diagnostic;
 return `<section data-ai-attempt class="sf113-ai-attempt" role="status"><strong>${a.state==='reserved'?'Scan en cours — résultat attendu':'Tentative sans fiche exploitable'}</strong><p>${esc(date)}${detail?' · '+esc(detail):''}</p>${diag?`<p>Diagnostic : ${esc(diag.stage)}${diag.row?' · ligne '+Number(diag.row):''} · ${esc(diag.field)} (${esc(diag.reason)})</p>`:''}<p>La photo et vos saisies sont conservées. Aucun nouvel appel automatique.</p><button type="button" class="btn ghost" data-receipt="ai-status">Actualiser l’état</button></section>`;
 }
 function bindUI(n){const s=S(),scope=s.actor+':'+s.dep+':'+s.doc?.id;if(scope!==lastScope){lastScope=scope;attempts.clear();}if(n.querySelector('[data-ai-attempt]')&&!s.busy&&!stopflowReceiptReading.reading&&!stopflowReceiptControl.state.running)void fetchAttempt();}
 async function retry(){if(dialogOpen||S().busy||stopflowReceiptReading.reading||stopflowReceiptControl.state.running)return;const s=S();if(s.intent?.current){H().status('Réconciliez l’envoi en attente avant une nouvelle analyse.',true);return;}dialogOpen=true;try{const c=current();if(!c)return;const actor=s.actor,dep=s.dep,doc=s.doc.id,key=storageKey(c.file,c.rotation),a=await fetchAttempt(true);if(a&&(a.state==='reserved'||a.superseded_by)){H().status('Scan en cours : aucun nouvel appel lancé.');return;}
 const accepted=await stopflowDialogs.confirm('Scanner à nouveau ce bon avec l’IA ? Votre photo et vos saisies seront conservées.');H().scopeStill(actor,dep);if(s.doc?.id!==doc||!accepted||['complete','legacy_received'].includes(s.doc.receipt_state))return;
 if(s.dirty&&Array.isArray(s.data?.lines)){await stopflowReceiptReading.save();H().scopeStill(actor,dep);if(s.doc?.id!==doc||currentFile()?.id!==c.file.id)return;}
 const entry={request_id:crypto.randomUUID(),force:Boolean(a),mode:'paid',applied:false,...(a?{retry_of:a.id}:{})};localStorage.setItem(key,JSON.stringify(entry));
 const out=await stopflowReceiptReading.readAll({engine:'ai',force:true,onlyFile:c.file.id});if(out.can_start&&s.doc.receipt_state==='awaiting_control')await stopflowReceiptReading.start();
 }finally{dialogOpen=false;}}
 function applied(){const s=S();for(const p of s.data.pages||[]){if(!p.ai_scan_id)continue;const f=s.doc.files.find(f=>f.id===p.file_id);if(!f)continue;const key=storageKey(f,p.rotation||0);try{const e=JSON.parse(localStorage.getItem(key)||'null');if(e?.scan_id===p.ai_scan_id){e.applied=true;localStorage.setItem(key,JSON.stringify(e));}}catch{}}}
 async function action(a){const h=H(),s=S();if(a==='ai-status'){await fetchAttempt(true);return true;}if(a==='ai-retry'){await retry();return true;}if(a==='capture-ai'){if(stopflowReceiptControl.state.capture){stopflowReceiptControl.state.capture.reading_engine='ai';stopflowReceiptControl.persistCapture();await stopflowReceiptControl.execute('start');}return true;}if(a==='ai-scan'){if(s.busy||stopflowReceiptReading.reading||stopflowReceiptControl.state.running)return true;const out=await stopflowReceiptReading.readAll({engine:'ai'});if(out.can_start&&s.doc.receipt_state==='awaiting_control')await stopflowReceiptReading.start();return true;}if(a==='ai-report'){await report();return true;}return false;}
 const reportState={loading:false,data:null,error:''};
 async function report(){reportState.loading=true;reportState.error='';reportState.data=null;H().render();try{const r=await supabaseClient.rpc('pilot_ai_scans',{p_action:'report',p_request:null,p_payload:{},p_server_token:null});if(r.error)throw r.error;reportState.data=r.data;}catch{reportState.error='Suivi IA inaccessible : un compte administrateur autorisé est nécessaire.';}finally{reportState.loading=false;H().render();drawAdmin();}}
 function balance(d){
  const money=n=>Number(n).toLocaleString('fr-BE',{minimumFractionDigits:2,maximumFractionDigits:4})+' $ US';
  const used=Number(d.committed_usd);
  if(d.max_usd==null)return 'Montant engagé ou réservé · '+money(used)+'. Les crédits sont gérés chez le fournisseur IA.';
  const left=Math.max(0,Number(d.max_usd)-used);
  return 'Crédits du pilote · '+money(left)+' disponibles sur '+money(d.max_usd)+' · '+money(used)+' engagés ou réservés.'+
    (d.reservation_usd>0?' Il faut '+money(d.reservation_usd)+' de crédit disponible pour démarrer une analyse.':'');
 }
 function panel(){if(typeof isAdmin!=='function'||!isAdmin())return '';const esc=H().esc,d=reportState.data;return `<details class="sf113-ai-admin"><summary>Administration · Scan IA</summary><button type="button" class="btn ghost" data-receipt="ai-report">Actualiser les scans et le budget</button><p>${reportState.loading?'Lecture du suivi…':esc(reportState.error||'Le nombre de bons est illimité. Une analyse à vérifier conserve sa réservation de crédit.')}</p>${d?`<p><b>${Number(d.documents)} bons · ${d.scans} scans</b> · ${d.input_tokens} tokens connus entrants + ${d.output_tokens} sortants · coût estimé ${Number(d.estimated_usd).toFixed(4)} $ US</p><p data-ai-balance>${esc(balance(d))}</p><div class="sf113-ai-costs">${d.by_document.map(x=>`<article><b>${esc(x.number||'Bon sans numéro')}</b><span>${x.scans} scan(s) · ${x.input_tokens} + ${x.output_tokens} tokens connus · ${Number(x.estimated_usd).toFixed(4)} $ estimés${x.uncertain?' · '+x.uncertain+' analyse(s) à vérifier, budget réservé':''}</span></article>`).join('')}</div>`:''}</details>`;}
 function drawAdmin(){const n=document.getElementById('sf113AISettings');if(!n)return;const open=n.querySelector('details')?.open;n.innerHTML=panel();if(open&&n.querySelector('details'))n.querySelector('details').open=true;n.querySelector('[data-receipt=ai-report]')?.addEventListener('click',()=>void report());}
 function attachAdmin(){const parent=document.getElementById('settings'),old=document.getElementById('sf113AISettings'),admin=typeof isAdmin==='function'&&isAdmin();if(!admin){old?.remove();return;}if(parent&&!old){const n=document.createElement('section');n.id='sf113AISettings';parent.append(n);drawAdmin();}}
 new MutationObserver(attachAdmin).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});attachAdmin();
 window.stopflowReceiptAI={extract,applied,action,message,panel,attemptPanel,bindUI};
})();
