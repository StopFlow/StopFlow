/* Photo + durable capture + associated versioned human control. No OCR or OneDrive call. */
(function(){'use strict';const O=window.stopflowOperationsModel,TARGET='https://mmrdpyhoawwoplbzqwag.supabase.co';let H;
const C={running:false,capture:null,picking:false,pendingPDF:null,objects:[],notice:null,pdfReceipts:new Map()};
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const captureKey=()=>`stopflow-receipt-capture:${H.S.actor}:${H.S.dep}`,pdfKey=()=>`stopflow-receipt-pdf:${H.S.actor}:${H.S.dep}`;
const uuid=()=>crypto.randomUUID(),same=(a,d)=>H.scopeStill(a,d);
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('stopflow-receipt-photos',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('PHOTO_RESCUE_UNAVAILABLE'));});}
async function photo(action,key,value){if(action==='put')value={bytes:await value.arrayBuffer(),name:value.name,type:value.type,lastModified:value.lastModified};const database=await db();try{const result=await new Promise((resolve,reject)=>{const t=database.transaction('photos',action==='get'?'readonly':'readwrite'),o=t.objectStore('photos'),r=action==='get'?o.get(key):action==='put'?o.put(value,key):o.delete(key);let result;r.onsuccess=()=>result=r.result;t.oncomplete=()=>resolve(result);t.onerror=()=>reject(Error('PHOTO_RESCUE_UNAVAILABLE'));t.onabort=()=>reject(Error('PHOTO_RESCUE_UNAVAILABLE'));});return action==='get'&&result?.bytes instanceof ArrayBuffer?new File([result.bytes],result.name,{type:result.type,lastModified:result.lastModified}):result;}finally{database.close();}}
async function hash(blob){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');}
function storeCapture(){if(C.capture)localStorage.setItem(captureKey(),JSON.stringify(C.capture));else localStorage.removeItem(captureKey());}
function forDocument(id=H.S.doc?.id){const old=new O.Intent(localStorage,pdfKey());if(old.current?.payload?.id){const key=pdfKey()+':'+old.current.payload.id,destination=new O.Intent(localStorage,key);if(destination.current&&destination.current.id!==old.current.id)throw Error('PDF_JOURNAL_COLLISION');destination.current=old.current;destination.save();old.clear();}const key=pdfKey()+':'+(id||'pending');if(!C.pdfReceipts.has(key))C.pdfReceipts.set(key,new O.Intent(localStorage,key));C.pendingPDF=C.pdfReceipts.get(key);}
function sync(){C.capture=JSON.parse(localStorage.getItem(captureKey())||'null');C.pdfReceipts.clear();forDocument();C.notice=null;C.picking=false;}
const scanPending='Analyse du bon en cours. Actualisez son état avant de le reprendre ou de le supprimer.';
const scanDiscarded='Ce brouillon a été mis à la corbeille. La photo est conservée. Vous pouvez scanner un autre bon.';
const scanUnknown='Impossible de vérifier ce bon. La photo reste en attente. Vérifiez la connexion et actualisez son état.';
// A hidden item, an empty list and an HTTP error are never proof of deletion.
// Check the original request, including the input identities before deduplication.
async function checkCapture(){
 const cap=C.capture;
 if(!cap||(!cap.started&&!cap.result))return 'idle';
 const {actor,department,request_id,payload}=cap;
 same(actor,department);
 const key=captureKey(),raw=localStorage.getItem(key);
 const stale=()=>C.capture!==cap||raw!==localStorage.getItem(key);
 if(raw!==JSON.stringify(cap)){H.status(scanUnknown,true);return 'changed';}
 let answer;
 try{
  answer=await H.api('capture_status',{id:payload.id,file_id:payload.file_id,sha256:payload.sha256},request_id);
 }catch{ /* Keep the pending photo until the pilot confirms its state. */ }
 same(actor,department);
 if(stale())return 'changed';
 if(!answer||answer.request_id!==request_id||!['discarded','available','scanning'].includes(answer.state)){
  // An unconfirmed registration is replayable only with its original intent.
  if(cap.stage==='selected'&&answer?.state==='unconfirmed')return 'idle';
  H.status(scanUnknown,true);return 'unknown';
 }
 const docId=cap.result?.document_id;
 const item=docId&&H.S.list.find(d=>d.id===docId);
 if(item)item.scan_in_progress=answer.state==='scanning';
 if(answer.state==='scanning'){
  H.status(scanPending);
  return 'scanning';
 }
 if(answer.state==='available')return 'available';
 // Retain the original in IndexedDB and a scoped reference, without duplicating
 // the contents of the receipt. Never touch other drafts or AI receipts.
 const parked=key+':discarded:'+request_id;
 const ref=JSON.stringify({blobKey:cap.blobKey,request_id,sha256:payload.sha256});
 try{
  const prior=localStorage.getItem(parked);
  if(prior!==null&&prior!==ref)throw Error('RECOVERY_CHANGED');
  localStorage.setItem(parked,ref);
  if(localStorage.getItem(parked)!==ref||stale())throw Error('RECOVERY_CHANGED');
  localStorage.removeItem(key);
 }catch{H.status('La photo reste en attente. Impossible de conserver sa copie locale.',true);return 'unknown';}
 C.capture=null;C.picking=false;
 if(item)H.S.list=H.S.list.filter(d=>d.id!==docId);
 const i=H.S.intent?.current;
 if(i?.id===request_id&&['control:capture','control:append'].includes(i.action))H.S.intent.clear();
 if(!H.S.doc&&window.stopflowReceiptReading)window.stopflowReceiptReading.home=true;
 H.status(scanDiscarded);
 return 'discarded';
}
async function rpc(action,payload={},request=null){H.verify();const {data,error}=await supabaseClient.rpc('pilot_receipt_controls',{p_action:action,p_request:request,p_payload:{department:H.S.dep,...payload}});if(error)throw error;return data;}
async function write(action,payload,request=uuid()){
 const S=H.S,a=S.actor,d=S.dep,epoch=S.epoch,i=S.intent;let intention;S.busy=true;H.render();
 try{intention=i.begin('control:'+action,{department:d,...structuredClone(payload)},request);const out=await rpc(action,intention.payload,intention.id);same(a,d);
 if(['start','save','correct'].includes(action)){const fresh=await H.api('read',{id:out.id});same(a,d);if(fresh.revision!==out.revision)throw Object.assign(Error('READ_CHANGED'),{code:'40001'});S.doc=fresh;if(epoch===S.epoch){H.currentData(fresh);S.dirty=false;localStorage.removeItem(H.key());}}
 i.clear();await H.refreshList();H.status('Enregistrement confirmé et relu.');return out;
 }catch(e){if(intention){if(['23505','22007','22008','23502','22003'].includes(e.code)&&!i.current?.uncertain)i.clear();else i.fail(e);}throw e;}finally{S.busy=false;H.render();}
}
async function select(file,mode='new',options={}){
 if(C.running||!file)return;C.running=true;H.render();const S=H.S,a=S.actor,d=S.dep;
 try{
 if(S.intent.current||C.pendingPDF.current)throw Error('RECONCILIATION_REQUIRED');
 if(!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type)||file.size<1||file.size>15728640)throw Object.assign(Error('FILE'),{code:'22023'});
 const quality=await window.stopflowReceiptReading?.quality(file);const sha=await hash(file);same(a,d);
 if(C.capture){if(C.capture.payload.sha256!==sha)throw Error('CAPTURE_ALREADY_PENDING');await photo('put',C.capture.blobKey,file);H.status('Photo retrouvée. Reprenez le même enregistrement.');return;}
 const id=mode==='append'?S.doc.id:uuid();const key=`${a}:${d}:${id}:${uuid()}`;
 // Persist the bytes before creating any server folder. No success claim if this rescue is refused.
 await photo('put',key,file);same(a,d);
 C.capture={quality,actor:a,department:d,mode,request_id:uuid(),start_id:uuid(),blobKey:key,stage:'selected',flow:mode==='append'?(options.read===false?'append-only':'append'):null,payload:{id,file_id:uuid(),version:mode==='append'?S.doc.revision:null,kind:C.intakeKind||'delivery',name:file.name,mime:file.type,bytes:file.size,sha256:sha}};storeCapture();C.picking=false;
 }finally{C.running=false;H.render();}
 if(mode==='append'&&!H.S.busy)await execute(options.read===false?'append-only':'append');
}
async function privateBytes(file){const r=await supabaseClient.storage.from('pilot-receipts-private').download(file.path);if(r.error)throw r.error;if(r.data.size!==file.bytes||await hash(r.data)!==file.sha256)throw Error('ORIGINAL_HASH_MISMATCH');return r.data;}
async function finishCapture(cap){
 same(cap.actor,cap.department);
 const key=captureKey();
 if(C.capture!==cap)return;
 // A newer photo in a second tab must keep its own pending receipt.
 const latest=JSON.parse(localStorage.getItem(key)||'null');
 if(latest?.request_id!==cap.request_id){C.capture=latest;return;}
 await photo('delete',cap.blobKey);
 same(cap.actor,cap.department);
 C.lastCapturedId=cap.result.document_id;C.picking=false;
 if(C.capture!==cap)return;
 const current=JSON.parse(localStorage.getItem(key)||'null');
 if(current?.request_id===cap.request_id){localStorage.removeItem(key);C.capture=null;}
 else C.capture=current;
}
async function execute(flow){
 if(C.running||H.S.busy||!C.capture||C.capture.quality?.accepted===false)return;C.running=true;H.render();const S=H.S,a=S.actor,d=S.dep,cap=C.capture;
 try{
 if(cap.actor!==a||cap.department!==d)throw Error('ACTOR_CHANGED');
 const resumeUploaded=cap.stage==='uploaded';
 if(!['idle','available'].includes(await checkCapture()))return;
 same(a,d);if(cap!==C.capture)return;
 cap.flow=cap.flow||flow;storeCapture();
 H.status('Enregistrement de l’original privé…');
 if(cap.stage==='selected'){
 if(!cap.started){if(S.dirty){if(!await stopflowDialogs.confirm('Enregistrer le brouillon actuel avant cette photo ?'))return;await H.save();}if(cap.mode==='append')cap.payload.version=S.doc.revision;cap.started=true;storeCapture();}
 const result=await write(cap.mode==='append'?'append':'capture',cap.payload,cap.request_id);same(a,d);cap.result=result;cap.stage='registered';storeCapture();
 }
 const file=cap.result.file,blob=resumeUploaded?null:await photo('get',cap.blobKey);same(a,d);
 if(blob){if(await hash(blob)!==file.sha256)throw Error('ORIGINAL_HASH_MISMATCH');const r=await Promise.race([supabaseClient.storage.from('pilot-receipts-private').upload(file.path,new Uint8Array(await blob.arrayBuffer()),{contentType:file.mime,upsert:false}),new Promise((_,reject)=>setTimeout(()=>reject(Error('ORIGINAL_UPLOAD_UNCONFIRMED')),30000))]);if(r.error){try{await privateBytes(file);}catch{throw r.error;}}}
 const privateOriginal=await privateBytes(file);same(a,d);
 if(resumeUploaded){
  const saved=window.stopflowReceiptState.drafts(localStorage,a,d).some(x=>x.doc.id===file.document_id);
  if(saved&&window.stopflowReceiptReading){
   // A previous manual edit wins over a fresh extraction. Use the existing
   // revision comparison and keep the draft until its owner confirms it.
   await window.stopflowReceiptReading.resume(file.document_id);
   same(a,d);
   if(S.doc?.id===file.document_id&&S.dirty)await finishCapture(cap);
   return;
  }
 }else{cap.stage='uploaded';storeCapture();}
 let fresh=await H.api('read',{id:cap.result.document_id});same(a,d);S.tab='receipt';H.currentData(fresh);S.dirty=false;if(file.mime.startsWith('image/')){if(S.objectUrl)URL.revokeObjectURL(S.objectUrl);S.objectUrl=URL.createObjectURL(privateOriginal);S.previewName=file.name;}
 if(window.stopflowReceiptReading&&['start','catalogue','append'].includes(cap.flow)){
  const reading=window.stopflowReceiptReading;
  if(resumeUploaded){reading.rotation=cap.rotation||0;reading.home=false;}
  const readable=cap.reading_engine==='ai'?await reading.readAll({engine:'ai',reuseOnly:resumeUploaded}):reading.effective();
  cap.reading_result=readable;
  if(cap.flow==='start'&&readable?.can_start===true&&S.doc.receipt_state==='awaiting_control')await reading.start();
  else if(cap.flow==='catalogue')reading.mode='catalogue';
  fresh=S.doc;
 }
 else if(cap.flow==='start'&&fresh.receipt_state==='awaiting_control'){
 if(!cap.start_payload){cap.start_payload={id:fresh.id,version:fresh.revision};storeCapture();}
 await write('start',cap.start_payload,cap.start_id);
 if(!S.data.lines.length)S.data.lines=[window.stopflowReceiptsModel.line(d)];
 }
 if(cap.flow==='only'){S.doc=null;S.data=null;S.tab='documents';await H.refreshList();H.status(fresh.receipt_state==='complete'?'Document déjà enregistré : son contrôle terminé est conservé. Aucun dossier en double.':'Original enregistré — À contrôler. La réception et sa fiche restent disponibles dans les documents enregistrés.');}
 else if(cap.reading_result)H.status(window.stopflowReceiptReading.readMessage(cap.reading_result),!cap.reading_result.can_start);
 else if(cap.flow==='append')H.status('Page ajoutée explicitement à ce document. Aucun autre dossier créé.');
 else if(fresh.receipt_state==='complete')H.status('Document déjà enregistré : fiche et contrôle terminé conservés, sans doublon.');else H.status('Document associé ouvert. Vérifiez les lignes proposées ; quantité reçue, température et conformité restent à renseigner. Le contrôle n’est pas terminé.');
 await finishCapture(cap);
 }catch(e){
  same(a,d);
  if(C.capture===cap&&cap.result&&(e?.code==='42501'||Number(e?.statusCode)===400)){
   const state=await checkCapture();
   if(state==='discarded'||state==='scanning'||state==='unknown')return;
  }
  H.status(message(e),true);throw e;
 }finally{C.running=false;H.render();}
}
function message(e){return ({PHOTO_RESCUE_UNAVAILABLE:'La photo ne peut pas être conservée dans ce navigateur. Aucun nouveau dossier n’est créé. Gardez cet onglet ouvert et réessayez.',CAPTURE_ALREADY_PENDING:'Une autre photo attend sa reprise. Reprenez-la avant de créer un nouveau dossier.',ORIGINAL_HASH_MISMATCH:'L’empreinte de l’original diffère. Aucun contrôle terminé n’est annoncé.',ORIGINAL_UPLOAD_UNCONFIRMED:'Transfert non confirmé. La photo et le dossier de reprise sont conservés ; reprenez le même enregistrement.',RECONCILIATION_REQUIRED:'Un envoi reste à vérifier. Reprenez-le avant une nouvelle intention.',CONTROL_PDF_UNCONFIRMED:'PDF non confirmé. Le brouillon, les originaux et le même identifiant d’envoi sont conservés.',ORIGINAL_IMAGE_UNREADABLE:'Photo non lisible pour le PDF. L’original et le brouillon sont conservés.',ORIGINAL_PDF_UNREADABLE:'PDF original illisible ou protégé. Le brouillon reste disponible.',CONTROL_PDF_SIZE_LIMIT:'Le bon dépasse la taille autorisée. Les originaux et la fiche sont conservés ; aucun contrôle terminé n’est annoncé.',ANNEX_PAGE_LIMIT:'Trop de pages pour ce bon. Les originaux et le brouillon sont conservés.',ORIGINAL_TOTAL_LIMIT:'Les originaux dépassent la taille du traitement. Ils restent conservés, sans contrôle déclaré terminé.'})[e?.status||e?.message]||H.errorText(e);}
function intake(){if(window.stopflowReceiptReading)return window.stopflowReceiptReading.intake();const cap=C.capture;return `<section class="sf102-intake"><h2>${cap?'Document sélectionné':'Photographier ou importer un document'}</h2><p>Chaque nouveau document possède sa réception et sa fiche. Les pages d’un même bon sont ajoutées uniquement avec « Ajouter une page à ce document ».</p>${cap?`<p><strong>${escape(cap.payload.name)}</strong> · ${Math.ceil(cap.payload.bytes/1024)} Ko</p><p>Photo conservée pour la reprise. Aucune reconnaissance automatique de produits.</p><div class="sf102-actions">${cap.flow?'<button type="button" class="btn primary" data-receipt="capture-resume">Reprendre le même enregistrement</button>':'<button type="button" class="btn ghost" data-receipt="capture-only">Enregistrer seulement</button><button type="button" class="btn primary" data-receipt="capture-ai">Scanner avec l’IA</button>'}${cap.stage==='selected'&&!H.S.intent.current?'<button type="button" class="btn ghost" data-receipt="capture-cancel">Annuler</button>':''}</div>`:`<label class="sf102-upload">Photo ou document PDF / image<input type="file" data-capture-file accept="application/pdf,image/jpeg,image/png,image/webp"></label><p>Un document à la fois, jusqu’à 15 Mo. Un PDF multipage reste un seul document.</p><button type="button" class="btn ghost" data-receipt="capture-cancel">Retour</button>`}</section>`;}
function controls(){const S=H.S,items=S.doc?.controls||[];return `<section class="sf102-control-history"><h2>Bons de contrôle et versions</h2>${items.filter(v=>v.status==='completed'||v.status==='legacy').map(v=>`<article><strong>Contrôle v${v.version}</strong><span>${escape(v.operator_label||'Opérateur enregistré')} · ${escape(v.completed_at?new Date(v.completed_at).toLocaleString('fr-BE'):'')}</span>${v.pdf_file_id?`<button type="button" class="btn ghost" data-receipt="control-open" data-id="${v.pdf_file_id}">Ouvrir le bon de contrôle v${v.version}</button>`:'<span>Contrôle antérieur conservé ; aucun PDF n’avait été produit.</span>'}<details><summary>Originaux associés (${v.originals.length})</summary>${v.originals.map(f=>`<button type="button" class="btn ghost" data-receipt="original" data-id="${f.id}">${escape(f.name)}</button>`).join('')}</details></article>`).join('')||'<p>Aucun bon terminé. Créer ou enregistrer une fiche ne termine pas le contrôle.</p>'}</section>`;}
async function saveControl(){if(C.pendingPDF.current)throw Error('RECONCILIATION_REQUIRED');const S=H.S,data=structuredClone(S.data);if(data.received_at&&!/[zZ]|[+-]\d\d:\d\d$/.test(data.received_at))data.received_at=new Date(data.received_at).toISOString();return write('save',{id:S.doc.id,version:S.doc.revision,control:data});}
function setNotice(text,action='control-finish',label='Réessayer',phase='error'){C.notice={document_id:H.S.doc?.id,text,action,label,phase};}
function finishState(){const s=H.S;if(s.intent?.current?.action==='reading:catalogue'&&!C.running)return {text:'Mémorisation à vérifier. Vos contrôles sont conservés.',action:'retry',label:'Reprendre le même envoi',phase:'uncertain'};if(C.running)return {text:C.notice?.text||'Enregistrement en cours…',label:'Enregistrement en cours…',action:'control-finish',phase:'running'};const n=C.notice?.document_id===s.doc?.id?C.notice:null;if(n?.phase==='fields'&&s.data?.workflow_version==='salle1')return null;if(n?.phase==='fields'){const p=window.stopflowReceiptGuideModel.problems(s.data.lines,s.context,s.data.supplier_id)[0];return p?{...n,text:p.name+' — '+p.label,action:'guide-required',label:'Renseigner',index:p.index,field:p.field}:null;}return n||((s.intent?.current||C.pendingPDF?.current)?{text:'Un enregistrement est à vérifier.',label:'Vérifier l’enregistrement',action:'control-finish',phase:'uncertain'}:null);}
function updateFinishUI(){const n=finishState(),status=document.querySelector('[data-control-status]'),button=document.querySelector('[data-control-primary]');if(!button)return;if(status){status.textContent=n?.text||'';status.hidden=!n?.text;}button.textContent=n?.label||(H.S.data?.workflow_version==='salle1'?'Enregistrer la réception':'Terminer la réception');button.dataset.receipt=n?.action||'control-finish';if(n?.index!==undefined)button.dataset.index=n.index;else delete button.dataset.index;if(n?.field)button.dataset.field=n.field;else delete button.dataset.field;button.onclick=()=>H.S.busy||C.running?undefined:window.stopflowReceiptSheet.action(button.dataset.receipt,button).then(handled=>handled||action(button.dataset.receipt,button)).catch(()=>{setNotice('Vérification indisponible. Vos saisies sont conservées.','control-finish','Vérifier');H.render();});}
async function pdfRequest(i,status=false){const auth=await supabaseClient.auth.getSession(),token=auth.data?.session?.access_token;if(!token)throw Error('CONTROL_PDF_UNCONFIRMED');const r=await fetch('/api/receipt-control-pdf',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({...i.payload,...(status?{action:'status'}:{})}),signal:AbortSignal.timeout(status?20000:60000)});let out;try{out=await r.json();}catch{throw Error('CONTROL_PDF_UNCONFIRMED');}if(!r.ok)throw Object.assign(Error(out.status||'CONTROL_PDF_UNCONFIRMED'),out);return out;}
async function generate(checkOnly=false){
 if(C.running||H.S.busy)return;forDocument();C.running=true;const S=H.S,a=S.actor,d=S.dep,receipt=C.pendingPDF,docID=S.doc?.id;let i,completion;const guided=['guided1','salle1'].includes(S.data?.workflow_version);
 const active=()=>{same(a,d);if(S.doc?.id!==docID)throw Error('DOCUMENT_CHANGED');};
 async function confirm(out){if(out.status!=='CONTROL_CONFIRMED')return false;active();const fresh=await H.api('read',{id:docID});active();const version=fresh.controls.find(v=>v.id===out.control_id&&v.status==='completed'&&v.pdf_file_id===out.pdf_file_id);if(!version)throw Error('CONTROL_PDF_UNCONFIRMED');receipt.clear();if(!S.dirty){H.currentData(fresh);localStorage.removeItem(H.key());}else{S.doc=fresh;H.touch();}completion={number:fresh.document_number||fresh.receipt_draft?.number||''};try{await H.refreshList();}catch{active();S.list=[fresh,...(S.list||[]).filter(d=>d.id!==fresh.id)];}return true;}
 try{
  setNotice('Vérification de l’enregistrement…','control-finish','Vérification…','running');H.render();
  window.stopflowReceiptReading?.detachSupplier();
  i=receipt.current;
  if(i){const status=await pdfRequest(i,true);active();if(await confirm(status))return;if(status.previous_attempt_obsolete){localStorage.setItem(receipt.key+':obsolete:'+i.id,JSON.stringify({...i,resolution:'source_changed'}));receipt.clear();i=null;}else if(checkOnly){setNotice(status.status==='CONTROL_PENDING'?'Le contrôle attend la fin de son enregistrement.':'Enregistrement non confirmé. Vos saisies sont conservées.','control-resume','Reprendre l’enregistrement','uncertain');return;}}
  if(!i){await window.stopflowReceiptReading?.reconcileSave();await window.stopflowReceiptReading?.refreshForFinish();active();if(!guided&&!await stopflowDialogs.confirm('Terminer le contrôle humain ?'))return;if(S.data?.workflow_version!=='salle1')window.stopflowReceiptSheet?.prepare();if(window.stopflowReceiptReading&&!await window.stopflowReceiptReading.beforeFinish()){if(S.data?.workflow_version==='salle1'){C.notice=null;H.render();return}const issue=window.stopflowReceiptGuideModel.problems(S.data.lines,S.context,S.data.supplier_id)[0];setNotice(issue?issue.name+' — '+issue.label:'Vérifiez les renseignements du bon.','guide-required','Renseigner','fields');return;}if(S.dirty)await H.save();active();if(S.dirty){setNotice('Vos dernières saisies restent à enregistrer.','control-finish','Réessayer');return;}/* Price publication is atomic after server-side finalization, never before it. */const id=uuid();i=receipt.begin('pdf',{department:d,id:docID,version:S.doc.revision,request_id:id},id);}
  setNotice('Enregistrement en cours…','control-finish','Enregistrement en cours…','running');H.render();const out=await pdfRequest(i);active();if(!await confirm(out))throw Error('CONTROL_PDF_UNCONFIRMED');
 }catch(e){
  C.diagnostic={step:e.step||'CLIENT_RECONCILIATION',code:/^[A-Z0-9_]{1,60}$/.test(e.code||e.message||'')?(e.code||e.message):'TRANSPORT_UNCONFIRMED',reason:e.reason||null};if(i&&receipt.current){receipt.current.diagnostic=C.diagnostic;receipt.save();}
  if(i){receipt.fail(e);setNotice('Vérification de l’enregistrement…','control-finish','Vérification…','running');H.render();try{if(await confirm(await pdfRequest(i,true)))return;}catch{} }
  if(e.message==='NEWER_DOCUMENT_REVIEW_REQUIRED'||e.code==='40001')setNotice('Une version plus récente doit être relue. Vos saisies sont conservées.','control-finish','Vérifier l’enregistrement','uncertain');
  else setNotice(i||S.intent?.current?'Enregistrement non confirmé. Vos saisies sont conservées.':'Enregistrement impossible. Vos saisies sont conservées.',i&&receipt.current?'control-check':'control-finish',i&&receipt.current?'Vérifier l’enregistrement':'Réessayer','uncertain');
 }finally{C.running=false;if(completion&&guided&&S.actor===a&&S.dep===d&&S.doc?.id===docID&&!S.dirty&&window.stopflowReceiptReading.enter()){S.tab='receipt';C.notice=null;H.status('✓ Bon '+completion.number+' enregistré');}H.render();}
}
async function openPDF(id){const S=H.S,a=S.actor,d=S.dep,file=S.doc.files.find(f=>f.id===id&&f.purpose==='control_pdf');if(!file)return;const popup=window.open('about:blank','_blank');try{const blob=await privateBytes(file);same(a,d);const url=URL.createObjectURL(blob);C.objects.push(url);if(popup)popup.location.href=url;H.status('Bon PDF prêt : consultation ou téléchargement demandé.');const n=document.querySelector('#sf102Receipts [data-receipt-status]'),link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';link.download=file.name;link.textContent='Télécharger le PDF dans Fichiers';n.append(link);}catch(e){popup?.close();throw e;}}
async function action(a,b){
 if(window.stopflowReceiptReading&&await window.stopflowReceiptReading.action(a,b))return true;
 if(a==='capture-new'||a==='new-delivery'||a==='new-invoice'){if(H.S.dirty){if(!await stopflowDialogs.confirm('Enregistrer le brouillon actuel avant un nouveau document ?'))return true;await H.save();}H.S.tab='receipt';C.picking=true;C.intakeKind=a==='new-invoice'?'invoice':'delivery';H.render();return true;}
 if(a==='capture-only'||a==='capture-resume'){await execute(a==='capture-only'?'only':'start');return true;}
 if(a==='capture-cancel'){if(C.capture){if(C.capture.stage!=='selected'||H.S.intent.current)return true;await photo('delete',C.capture.blobKey);C.capture=null;storeCapture();}C.picking=false;H.render();return true;}
 if(a==='control-start'||a==='control-correct'){if(a==='control-correct'&&!await stopflowDialogs.confirm('Créer une correction ? Les contrôles et PDF précédents seront conservés.'))return true;const local=H.S.dirty?structuredClone(H.S.data):null;await write(a==='control-start'?'start':'correct',{id:H.S.doc.id,version:H.S.doc.revision});if(local){H.S.data=local;H.touch();}if(a==='control-correct'&&H.S.doc.reading&&window.stopflowReceiptReading)await window.stopflowReceiptReading.save();if(!H.S.data.lines?.length)H.S.data.lines=[window.stopflowReceiptsModel.line(H.S.dep)];H.render();return true;}
 if(a==='control-finish'||a==='control-resume'||a==='control-retry'){await generate(false);return true;}if(a==='control-check'){await generate(true);return true;}if(a==='control-open'){await openPDF(b.dataset.id);return true;}
 return false;
}
function bind(h){H=h;return C;}
window.stopflowReceiptControl={host:()=>H,forDocument,finishState,updateFinishUI,photo,privateBytes,persistCapture:storeCapture,bind,sync,checkCapture,scanPending,scanDiscarded,select,execute,write,rpc,saveControl,action,intake,controls,message,state:C,hasPending:()=>Boolean(C.capture||C.pendingPDF?.current)};
})();
